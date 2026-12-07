import { requireOrgContext } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";
import { computePersonCertStatuses, STATUS_BADGE_CLASS, STATUS_DOT_CLASS, STATUS_LABEL } from "@/lib/compliance";
import { submitCertificate } from "@/app/manager/compliance/actions";

export default async function WorkerCompliancePage() {
  const ctx = await requireOrgContext(["worker"]);
  const supabase = await createClient();

  const [{ data: certTypes }, { data: certs }] = await Promise.all([
    supabase.from("certificate_types").select("id, label, category").eq("org_id", ctx.organisation.id).order("category").order("label"),
    supabase
      .from("certificates")
      .select("certificate_type_id, status, expiry_date, created_at")
      .eq("profile_id", ctx.profile.id),
  ]);

  const statusByType = computePersonCertStatuses(certTypes ?? [], certs ?? []);
  const pendingTypeIds = new Set((certs ?? []).filter((c) => c.status === "pending").map((c) => c.certificate_type_id));

  return (
    <main className="mx-auto max-w-lg space-y-4 px-4 py-6">
      <div>
        <h1 className="text-lg font-semibold text-slate-900">My compliance</h1>
        <p className="text-sm text-slate-500">Your certificates and licences. Upload a renewal any time — your manager approves it.</p>
      </div>

      <div className="space-y-3">
        {certTypes?.map((ct) => {
          const status = statusByType.get(ct.id);
          const isPending = pendingTypeIds.has(ct.id);
          return (
            <details key={ct.id} className="rounded-xl border border-slate-200 bg-white">
              <summary className="flex cursor-pointer items-center justify-between gap-2 p-4">
                <span className="text-sm font-medium text-slate-800">{ct.label}</span>
                {!status ? (
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-500">Not recorded</span>
                ) : (
                  <span className={`flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_BADGE_CLASS[status]}`}>
                    <span className={`h-2 w-2 rounded-full ${STATUS_DOT_CLASS[status]}`} />
                    {isPending && status === "amber" ? "Pending review" : STATUS_LABEL[status]}
                  </span>
                )}
              </summary>
              <form action={submitCertificate} className="space-y-2 border-t border-slate-100 p-4">
                <input type="hidden" name="certificate_type_id" value={ct.id} />
                <div className="grid grid-cols-2 gap-2">
                  <input name="issue_date" type="date" className="rounded-md border border-slate-300 px-2 py-1.5 text-sm" />
                  <input name="expiry_date" type="date" className="rounded-md border border-slate-300 px-2 py-1.5 text-sm" />
                </div>
                <input name="certificate_number" placeholder="Certificate number (optional)" className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm" />
                {ct.category === "driving_licence" && (
                  <div className="grid grid-cols-2 gap-2">
                    <input name="details_categories" placeholder="Categories, e.g. B, C1" className="rounded-md border border-slate-300 px-2 py-1.5 text-sm" />
                    <input name="details_points" type="number" placeholder="Points" className="rounded-md border border-slate-300 px-2 py-1.5 text-sm" />
                  </div>
                )}
                {ct.category === "right_to_work" && (
                  <input name="details_document_type" placeholder="Document type, e.g. Passport, BRP, Visa" className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm" />
                )}
                <input name="document" type="file" className="w-full text-sm" />
                <button type="submit" className="w-full rounded-md bg-slate-900 px-3 py-2 text-xs font-medium text-white hover:bg-slate-700">
                  Submit for review
                </button>
              </form>
            </details>
          );
        })}
      </div>
    </main>
  );
}
