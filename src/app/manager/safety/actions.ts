"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireOrgContext } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isFailingAnswer, type QuestionType } from "@/lib/safety";

async function logSafetyAction(orgId: string, actorId: string, actionType: string, detail: string) {
  const supabase = await createClient();
  await supabase.from("safety_audit_log").insert({ org_id: orgId, actor_id: actorId, action_type: actionType, detail });
}

function safeFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9.\-_]/g, "_");
}

// Decodes a "data:image/png;base64,...." string (from the signature pad)
// into a Buffer ready to upload to Storage.
function decodeDataUrl(dataUrl: string): { buffer: Buffer; contentType: string } | null {
  const match = /^data:(.+);base64,(.+)$/.exec(dataUrl);
  if (!match) return null;
  return { buffer: Buffer.from(match[2], "base64"), contentType: match[1] };
}

// ============================================================================
// CHECKLIST TEMPLATES (manager only)
// ============================================================================

export async function createChecklistTemplate(formData: FormData) {
  const ctx = await requireOrgContext(["manager"]);
  const supabase = await createClient();

  const name = String(formData.get("name") || "").trim();
  if (!name) return;
  const description = String(formData.get("description") || "").trim() || null;

  const { data, error } = await supabase
    .from("checklist_templates")
    .insert({ org_id: ctx.organisation.id, name, description, created_by: ctx.profile.id })
    .select("id")
    .single();

  if (error || !data) {
    revalidatePath("/manager/safety");
    return;
  }

  await logSafetyAction(ctx.organisation.id, ctx.profile.id, "create_checklist_template", `Created checklist template "${name}"`);

  revalidatePath("/manager/safety");
  redirect(`/manager/safety/templates/${data.id}`);
}

export async function setTemplateActive(templateId: string, isActive: boolean) {
  await requireOrgContext(["manager"]);
  const supabase = await createClient();
  await supabase.from("checklist_templates").update({ is_active: isActive }).eq("id", templateId);
  revalidatePath("/manager/safety");
  revalidatePath(`/manager/safety/templates/${templateId}`);
}

export async function deleteChecklistTemplate(templateId: string) {
  const ctx = await requireOrgContext(["manager"]);
  const supabase = await createClient();
  await supabase.from("checklist_templates").delete().eq("id", templateId);
  await logSafetyAction(ctx.organisation.id, ctx.profile.id, "delete_checklist_template", "Deleted a checklist template");
  revalidatePath("/manager/safety");
}

export async function addTemplateQuestion(templateId: string, formData: FormData) {
  const ctx = await requireOrgContext(["manager"]);
  const supabase = await createClient();

  const questionText = String(formData.get("question_text") || "").trim();
  const questionType = String(formData.get("question_type") || "yes_no") as QuestionType;
  if (!questionText) return;

  const failValue = questionType === "yes_no" ? String(formData.get("fail_value") || "no") : null;
  const isRequired = formData.get("is_required") === "on";

  const { count } = await supabase
    .from("checklist_template_questions")
    .select("id", { count: "exact", head: true })
    .eq("template_id", templateId);

  await supabase.from("checklist_template_questions").insert({
    org_id: ctx.organisation.id,
    template_id: templateId,
    position: count ?? 0,
    question_text: questionText,
    question_type: questionType,
    fail_value: failValue,
    is_required: isRequired,
  });

  revalidatePath(`/manager/safety/templates/${templateId}`);
}

export async function deleteTemplateQuestion(templateId: string, questionId: string) {
  await requireOrgContext(["manager"]);
  const supabase = await createClient();
  await supabase.from("checklist_template_questions").delete().eq("id", questionId);
  revalidatePath(`/manager/safety/templates/${templateId}`);
}

// ============================================================================
// CHECKLIST SUBMISSIONS (manager or worker, against a job OR a vehicle/
// equipment asset — exactly one of the two is ever set)
// ============================================================================

export type ChecklistTarget = { jobId: string | null; assetId: string | null };

export async function submitChecklist(templateId: string, target: ChecklistTarget, formData: FormData) {
  const ctx = await requireOrgContext(["manager", "worker"]);
  const supabase = await createClient();

  const { data: template } = await supabase
    .from("checklist_templates")
    .select("name")
    .eq("id", templateId)
    .single();

  const { data: questions } = await supabase
    .from("checklist_template_questions")
    .select("id, question_text, question_type, fail_value")
    .eq("template_id", templateId)
    .order("position");

  if (!template || !questions || questions.length === 0) return;

  const { data: submission, error: submissionError } = await supabase
    .from("checklist_submissions")
    .insert({
      org_id: ctx.organisation.id,
      template_id: templateId,
      job_id: target.jobId,
      asset_id: target.assetId,
      submitted_by: ctx.profile.id,
    })
    .select("id")
    .single();

  if (submissionError || !submission) return;

  // Every object in this batch insert must have the exact same set of keys —
  // PostgREST sends NULL for a key omitted on one row if another row in the
  // same batch supplies it, which would otherwise silently violate a
  // not-null constraint or just lose data.
  const answerRows: {
    org_id: string;
    submission_id: string;
    question_id: string;
    answer_yes_no: string | null;
    answer_text: string | null;
    file_path: string | null;
    signature_name: string | null;
    is_fail: boolean;
  }[] = [];

  for (const q of questions) {
    let answerYesNo: string | null = null;
    let answerText: string | null = null;
    let filePath: string | null = null;
    let signatureName: string | null = null;

    if (q.question_type === "yes_no") {
      answerYesNo = String(formData.get(`answer_${q.id}`) || "") || null;
    } else if (q.question_type === "text") {
      answerText = String(formData.get(`answer_${q.id}`) || "").trim() || null;
    } else if (q.question_type === "photo") {
      const file = formData.get(`photo_${q.id}`);
      if (file instanceof File && file.size > 0) {
        const path = `${ctx.organisation.id}/checklists/${submission.id}/${q.id}-${Date.now()}-${safeFileName(file.name)}`;
        const { error: uploadError } = await supabase.storage.from("safety-docs").upload(path, file, {
          contentType: file.type || "application/octet-stream",
        });
        if (!uploadError) filePath = path;
      }
    } else if (q.question_type === "signature") {
      signatureName = String(formData.get(`signature_name_${q.id}`) || "").trim() || null;
      const dataUrl = String(formData.get(`signature_data_${q.id}`) || "");
      const decoded = dataUrl ? decodeDataUrl(dataUrl) : null;
      if (decoded) {
        const path = `${ctx.organisation.id}/checklists/${submission.id}/${q.id}-${Date.now()}-signature.png`;
        const { error: uploadError } = await supabase.storage
          .from("safety-docs")
          .upload(path, decoded.buffer, { contentType: decoded.contentType });
        if (!uploadError) filePath = path;
      }
    }

    const isFail = isFailingAnswer(q.question_type as QuestionType, q.fail_value, answerYesNo);

    answerRows.push({
      org_id: ctx.organisation.id,
      submission_id: submission.id,
      question_id: q.id,
      answer_yes_no: answerYesNo,
      answer_text: answerText,
      file_path: filePath,
      signature_name: signatureName,
      is_fail: isFail,
    });
  }

  const { data: insertedAnswers, error: answersError } = await supabase
    .from("checklist_answers")
    .insert(answerRows)
    .select("id, question_id, is_fail");

  if (!answersError && insertedAnswers) {
    const failingActions = insertedAnswers
      .filter((a) => a.is_fail)
      .map((a) => {
        const question = questions.find((q) => q.id === a.question_id);
        return {
          org_id: ctx.organisation.id,
          submission_id: submission.id,
          answer_id: a.id,
          job_id: target.jobId,
          asset_id: target.assetId,
          description: `Failed: ${question?.question_text ?? "checklist item"}`,
          status: "open" as const,
        };
      });

    if (failingActions.length > 0) {
      await supabase.from("checklist_actions").insert(failingActions);
    }
  }

  await logSafetyAction(
    ctx.organisation.id,
    ctx.profile.id,
    "submit_checklist",
    `Completed checklist "${template.name}"`
  );

  revalidatePath("/manager/safety");
  if (target.jobId) {
    revalidatePath(`/manager/jobs/${target.jobId}`);
    revalidatePath(`/worker/jobs/${target.jobId}`);
    redirect(`/worker/jobs/${target.jobId}`);
  } else {
    revalidatePath(`/manager/fleet/${target.assetId}`);
    revalidatePath(`/worker/fleet/${target.assetId}`);
    redirect(`/worker/fleet/${target.assetId}`);
  }
}

// Looks up the action's own job/asset first rather than trusting a
// client-passed id, so the right pages get revalidated either way.
export async function resolveChecklistAction(actionId: string, formData: FormData) {
  const ctx = await requireOrgContext(["manager"]);
  const supabase = await createClient();

  const resolutionNote = String(formData.get("resolution_note") || "").trim() || null;

  const { data: action } = await supabase.from("checklist_actions").select("job_id, asset_id").eq("id", actionId).single();

  await supabase
    .from("checklist_actions")
    .update({ status: "resolved", resolved_by: ctx.profile.id, resolved_at: new Date().toISOString(), resolution_note: resolutionNote })
    .eq("id", actionId);

  await logSafetyAction(ctx.organisation.id, ctx.profile.id, "resolve_checklist_action", "Resolved a failed checklist item");

  revalidatePath("/manager/safety");
  if (action?.job_id) revalidatePath(`/manager/jobs/${action.job_id}`);
  if (action?.asset_id) revalidatePath(`/manager/fleet/${action.asset_id}`);
}

// ============================================================================
// INCIDENT / NEAR-MISS REPORTS
// ============================================================================

export async function submitIncidentReport(formData: FormData) {
  const ctx = await requireOrgContext(["manager", "worker"]);
  const supabase = await createClient();

  const reportType = String(formData.get("report_type") || "near_miss");
  const description = String(formData.get("description") || "").trim();
  if (!description) return;

  const jobId = String(formData.get("job_id") || "") || null;
  const occurredAtRaw = String(formData.get("occurred_at") || "");
  const occurredAt = occurredAtRaw ? new Date(occurredAtRaw).toISOString() : new Date().toISOString();

  const { data: incident, error } = await supabase
    .from("incident_reports")
    .insert({
      org_id: ctx.organisation.id,
      job_id: jobId,
      reported_by: ctx.profile.id,
      report_type: reportType,
      occurred_at: occurredAt,
      description,
    })
    .select("id")
    .single();

  if (error || !incident) return;

  const files = formData.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0);
  for (const file of files) {
    const path = `${ctx.organisation.id}/incidents/${incident.id}/${Date.now()}-${safeFileName(file.name)}`;
    const { error: uploadError } = await supabase.storage.from("safety-docs").upload(path, file, {
      contentType: file.type || "application/octet-stream",
    });
    if (!uploadError) {
      await supabase.from("incident_report_photos").insert({ org_id: ctx.organisation.id, incident_id: incident.id, file_path: path });
    }
  }

  await logSafetyAction(
    ctx.organisation.id,
    ctx.profile.id,
    "submit_incident_report",
    `Reported a ${reportType === "incident" ? "safety incident" : "near miss"}`
  );

  revalidatePath("/manager/safety");
  revalidatePath("/worker/incidents");
}

export async function resolveIncidentReport(incidentId: string, formData: FormData) {
  const ctx = await requireOrgContext(["manager"]);
  const supabase = await createClient();

  const resolutionNote = String(formData.get("resolution_note") || "").trim() || null;

  await supabase
    .from("incident_reports")
    .update({ status: "resolved", resolved_by: ctx.profile.id, resolved_at: new Date().toISOString(), resolution_note: resolutionNote })
    .eq("id", incidentId);

  await logSafetyAction(ctx.organisation.id, ctx.profile.id, "resolve_incident_report", "Resolved an incident/near-miss report");

  revalidatePath("/manager/safety");
  revalidatePath("/worker/incidents");
}

// Server-only: short-lived signed URL for a private safety document (checklist
// photo/signature, or incident photo).
export async function getSafetyFileUrl(storagePath: string): Promise<string | null> {
  const admin = createAdminClient();
  const { data, error } = await admin.storage.from("safety-docs").createSignedUrl(storagePath, 60 * 10);
  if (error) return null;
  return data.signedUrl;
}
