"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireOrgContext } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";

export async function createCustomer(formData: FormData) {
  const ctx = await requireOrgContext(["manager"]);
  const supabase = await createClient();

  const name = String(formData.get("name") || "").trim();
  const email = String(formData.get("email") || "").trim() || null;
  const phone = String(formData.get("phone") || "").trim() || null;
  const notes = String(formData.get("notes") || "").trim() || null;

  if (!name) {
    redirect(`/manager/customers/new?error=${encodeURIComponent("Name is required")}`);
  }

  const { data: customer, error } = await supabase
    .from("customers")
    .insert({ org_id: ctx.organisation.id, name, email, phone, notes })
    .select("id")
    .single();

  if (error) {
    redirect(`/manager/customers/new?error=${encodeURIComponent(error.message)}`);
  }

  const addressLine1 = String(formData.get("address_line1") || "").trim();
  if (addressLine1) {
    await supabase.from("sites").insert({
      org_id: ctx.organisation.id,
      customer_id: customer.id,
      address_line1: addressLine1,
      address_line2: String(formData.get("address_line2") || "").trim() || null,
      city: String(formData.get("city") || "").trim() || null,
      postcode: String(formData.get("postcode") || "").trim() || null,
    });
  }

  revalidatePath("/manager/customers");
  redirect(`/manager/customers/${customer.id}`);
}

export async function addContact(customerId: string, formData: FormData) {
  const ctx = await requireOrgContext(["manager"]);
  const supabase = await createClient();

  const name = String(formData.get("name") || "").trim();
  if (!name) return;

  await supabase.from("contacts").insert({
    org_id: ctx.organisation.id,
    customer_id: customerId,
    name,
    email: String(formData.get("email") || "").trim() || null,
    phone: String(formData.get("phone") || "").trim() || null,
    role_title: String(formData.get("role_title") || "").trim() || null,
  });

  revalidatePath(`/manager/customers/${customerId}`);
}

export async function addSite(customerId: string, formData: FormData) {
  const ctx = await requireOrgContext(["manager"]);
  const supabase = await createClient();

  const addressLine1 = String(formData.get("address_line1") || "").trim();
  if (!addressLine1) return;

  await supabase.from("sites").insert({
    org_id: ctx.organisation.id,
    customer_id: customerId,
    address_line1: addressLine1,
    address_line2: String(formData.get("address_line2") || "").trim() || null,
    city: String(formData.get("city") || "").trim() || null,
    postcode: String(formData.get("postcode") || "").trim() || null,
  });

  revalidatePath(`/manager/customers/${customerId}`);
}

export async function updateContact(contactId: string, customerId: string, formData: FormData) {
  await requireOrgContext(["manager"]);
  const supabase = await createClient();

  const name = String(formData.get("name") || "").trim();
  if (!name) return;

  await supabase
    .from("contacts")
    .update({
      name,
      role_title: String(formData.get("role_title") || "").trim() || null,
      email: String(formData.get("email") || "").trim() || null,
      phone: String(formData.get("phone") || "").trim() || null,
    })
    .eq("id", contactId);

  revalidatePath(`/manager/customers/${customerId}`);
}

export async function deleteContact(contactId: string, customerId: string) {
  await requireOrgContext(["manager"]);
  const supabase = await createClient();
  await supabase.from("contacts").delete().eq("id", contactId);
  revalidatePath(`/manager/customers/${customerId}`);
}

export async function updateSite(siteId: string, customerId: string, formData: FormData) {
  await requireOrgContext(["manager"]);
  const supabase = await createClient();

  const addressLine1 = String(formData.get("address_line1") || "").trim();
  if (!addressLine1) return;

  await supabase
    .from("sites")
    .update({
      address_line1: addressLine1,
      address_line2: String(formData.get("address_line2") || "").trim() || null,
      city: String(formData.get("city") || "").trim() || null,
      postcode: String(formData.get("postcode") || "").trim() || null,
    })
    .eq("id", siteId);

  revalidatePath(`/manager/customers/${customerId}`);
}

export async function deleteSite(siteId: string, customerId: string) {
  await requireOrgContext(["manager"]);
  const supabase = await createClient();
  await supabase.from("sites").delete().eq("id", siteId);
  revalidatePath(`/manager/customers/${customerId}`);
}

// Deleting a customer cascades (at the database level) to their sites,
// contacts, enquiries, quotes and jobs — and each job's own tasks, notes,
// photos, stage history and parts-awaited rows. We clean up the actual
// storage files first since a DB cascade can't reach into Supabase Storage.
export async function deleteCustomer(customerId: string) {
  await requireOrgContext(["manager"]);
  const supabase = await createClient();

  const { data: jobs } = await supabase.from("jobs").select("id").eq("customer_id", customerId);
  const jobIds = (jobs ?? []).map((j) => j.id);
  if (jobIds.length > 0) {
    const { data: photos } = await supabase.from("job_photos").select("storage_path").in("job_id", jobIds);
    const paths = (photos ?? []).map((p) => p.storage_path);
    if (paths.length > 0) await supabase.storage.from("job-photos").remove(paths);
  }

  await supabase.from("customers").delete().eq("id", customerId);
  revalidatePath("/manager/customers");
  redirect("/manager/customers");
}
