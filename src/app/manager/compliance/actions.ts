"use server";

import { revalidatePath } from "next/cache";
import { requireOrgContext } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

async function logComplianceAction(orgId: string, actorId: string, actionType: string, detail: string) {
  const supabase = await createClient();
  await supabase.from("compliance_audit_log").insert({ org_id: orgId, actor_id: actorId, action_type: actionType, detail });
}

export async function addCertificateType(formData: FormData) {
  const ctx = await requireOrgContext(["manager"]);
  const supabase = await createClient();

  const label = String(formData.get("label") || "").trim();
  if (!label) return;
  const category = String(formData.get("category") || "training");
  const key = label.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");

  const { error } = await supabase
    .from("certificate_types")
    .insert({ org_id: ctx.organisation.id, key, label, category });

  if (!error) {
    await logComplianceAction(ctx.organisation.id, ctx.profile.id, "add_certificate_type", `Added certificate type "${label}"`);
  }

  revalidatePath("/manager/compliance");
}

// Used by both: a worker uploading their own renewal (forced to their own
// profile, always lands as "pending") and a manager entering/recording a
// certificate directly on someone's behalf (goes straight to "approved" —
// the manager IS the approval, no point making them approve their own entry).
export async function submitCertificate(formData: FormData) {
  const ctx = await requireOrgContext(["manager", "worker"]);
  const supabase = await createClient();

  const isManager = ctx.profile.role === "manager";
  const targetProfileId = isManager ? String(formData.get("profile_id") || "") : ctx.profile.id;
  const certificateTypeId = String(formData.get("certificate_type_id") || "");
  if (!targetProfileId || !certificateTypeId) return;

  const certificateNumber = String(formData.get("certificate_number") || "").trim() || null;
  const issueDate = String(formData.get("issue_date") || "") || null;
  const expiryDate = String(formData.get("expiry_date") || "") || null;
  const categories = String(formData.get("details_categories") || "").trim();
  const pointsRaw = String(formData.get("details_points") || "").trim();
  const documentType = String(formData.get("details_document_type") || "").trim();

  const details: Record<string, string | number> = {};
  if (categories) details.categories = categories;
  if (pointsRaw) details.points = Number(pointsRaw) || 0;
  if (documentType) details.document_type = documentType;

  let documentPath: string | null = null;
  const file = formData.get("document");
  if (file instanceof File && file.size > 0) {
    const safeName = file.name.replace(/[^a-zA-Z0-9.\-_]/g, "_");
    const path = `${ctx.organisation.id}/${targetProfileId}/${Date.now()}-${safeName}`;
    const { error: uploadError } = await supabase.storage.from("compliance-docs").upload(path, file, {
      contentType: file.type || "application/octet-stream",
    });
    if (!uploadError) documentPath = path;
  }

  const status = isManager ? "approved" : "pending";

  const { error } = await supabase.from("certificates").insert({
    org_id: ctx.organisation.id,
    profile_id: targetProfileId,
    certificate_type_id: certificateTypeId,
    certificate_number: certificateNumber,
    issue_date: issueDate,
    expiry_date: expiryDate,
    details,
    document_path: documentPath,
    status,
    submitted_by: ctx.profile.id,
    reviewed_by: isManager ? ctx.profile.id : null,
    reviewed_at: isManager ? new Date().toISOString() : null,
  });

  if (!error) {
    await logComplianceAction(
      ctx.organisation.id,
      ctx.profile.id,
      isManager ? "record_certificate" : "submit_certificate",
      isManager ? "Recorded a certificate (auto-approved)" : "Submitted a certificate for review"
    );
  }

  revalidatePath("/manager/compliance");
  revalidatePath("/worker/compliance");
}

export async function reviewCertificate(certificateId: string, decision: "approved" | "rejected", formData: FormData) {
  const ctx = await requireOrgContext(["manager"]);
  const supabase = await createClient();

  const reviewNote = String(formData.get("review_note") || "").trim() || null;

  const { error } = await supabase
    .from("certificates")
    .update({ status: decision, reviewed_by: ctx.profile.id, reviewed_at: new Date().toISOString(), review_note: reviewNote })
    .eq("id", certificateId);

  if (!error) {
    await logComplianceAction(ctx.organisation.id, ctx.profile.id, `certificate_${decision}`, `Certificate ${decision}${reviewNote ? ` — ${reviewNote}` : ""}`);
  }

  revalidatePath("/manager/compliance");
  revalidatePath("/worker/compliance");
}

export async function setJobRequiredCertificates(jobId: string, formData: FormData) {
  const ctx = await requireOrgContext(["manager"]);
  const supabase = await createClient();

  const selectedIds = formData.getAll("certificate_type_id").map(String);

  await supabase.from("job_required_certificate_types").delete().eq("job_id", jobId);
  if (selectedIds.length > 0) {
    await supabase.from("job_required_certificate_types").insert(
      selectedIds.map((certificate_type_id) => ({ org_id: ctx.organisation.id, job_id: jobId, certificate_type_id }))
    );
  }

  await logComplianceAction(ctx.organisation.id, ctx.profile.id, "set_job_required_certificates", `Set ${selectedIds.length} required certificate(s) on a job`);

  revalidatePath(`/manager/jobs/${jobId}`);
}

// Server-only: short-lived signed URL for a private compliance document.
export async function getComplianceDocUrl(storagePath: string): Promise<string | null> {
  const admin = createAdminClient();
  const { data, error } = await admin.storage.from("compliance-docs").createSignedUrl(storagePath, 60 * 10);
  if (error) return null;
  return data.signedUrl;
}
