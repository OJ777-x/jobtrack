"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireOrgContext } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";

async function logSafetyAction(orgId: string, actorId: string, actionType: string, detail: string) {
  const supabase = await createClient();
  await supabase.from("safety_audit_log").insert({ org_id: orgId, actor_id: actorId, action_type: actionType, detail });
}

function dateOrNull(formData: FormData, field: string): string | null {
  return String(formData.get(field) || "") || null;
}

export async function createFleetAsset(formData: FormData) {
  const ctx = await requireOrgContext(["manager"]);
  const supabase = await createClient();

  const assetType = String(formData.get("asset_type") || "vehicle");
  const name = String(formData.get("name") || "").trim();
  if (!name) return;

  const { data, error } = await supabase
    .from("fleet_assets")
    .insert({
      org_id: ctx.organisation.id,
      asset_type: assetType,
      name,
      registration_number: String(formData.get("registration_number") || "").trim() || null,
      assigned_to: String(formData.get("assigned_to") || "") || null,
      mot_due: dateOrNull(formData, "mot_due"),
      service_due: dateOrNull(formData, "service_due"),
      insurance_due: dateOrNull(formData, "insurance_due"),
      tax_due: dateOrNull(formData, "tax_due"),
      inspection_due: dateOrNull(formData, "inspection_due"),
    })
    .select("id")
    .single();

  if (error || !data) {
    revalidatePath("/manager/fleet");
    return;
  }

  await logSafetyAction(ctx.organisation.id, ctx.profile.id, "create_fleet_asset", `Registered ${assetType} "${name}"`);

  revalidatePath("/manager/fleet");
  redirect(`/manager/fleet/${data.id}`);
}

export async function updateFleetAsset(assetId: string, formData: FormData) {
  const ctx = await requireOrgContext(["manager"]);
  const supabase = await createClient();

  const name = String(formData.get("name") || "").trim();
  if (!name) return;

  await supabase
    .from("fleet_assets")
    .update({
      name,
      registration_number: String(formData.get("registration_number") || "").trim() || null,
      assigned_to: String(formData.get("assigned_to") || "") || null,
      mot_due: dateOrNull(formData, "mot_due"),
      service_due: dateOrNull(formData, "service_due"),
      insurance_due: dateOrNull(formData, "insurance_due"),
      tax_due: dateOrNull(formData, "tax_due"),
      inspection_due: dateOrNull(formData, "inspection_due"),
    })
    .eq("id", assetId);

  await logSafetyAction(ctx.organisation.id, ctx.profile.id, "update_fleet_asset", `Updated "${name}"`);

  revalidatePath("/manager/fleet");
  revalidatePath(`/manager/fleet/${assetId}`);
}

export async function setAssetActive(assetId: string, isActive: boolean) {
  await requireOrgContext(["manager"]);
  const supabase = await createClient();
  await supabase.from("fleet_assets").update({ is_active: isActive }).eq("id", assetId);
  revalidatePath("/manager/fleet");
  revalidatePath(`/manager/fleet/${assetId}`);
}

export async function deleteFleetAsset(assetId: string) {
  const ctx = await requireOrgContext(["manager"]);
  const supabase = await createClient();
  await supabase.from("fleet_assets").delete().eq("id", assetId);
  await logSafetyAction(ctx.organisation.id, ctx.profile.id, "delete_fleet_asset", "Removed a vehicle/equipment record");
  revalidatePath("/manager/fleet");
}
