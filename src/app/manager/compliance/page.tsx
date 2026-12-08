import Link from "next/link";
import { requireOrgContext } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";
import { computePersonCertStatuses, overallFromStatusMap, STATUS_LABEL, STATUS_BADGE_CLASS, STATUS_DOT_CLASS } from "@/lib/compliance";
import { fleetAssetStatus } from "@/lib/safety";
import { addCertificateType, reviewCertificate, submitCertificate } from "./actions";

export default async function CompliancePage() {
  const ctx = await requireOrgContext(["manager"]);
  const { labels } = ctx.template.config;
  const supabase = await createClient();

  const [{ data: staff }, { data: certTypes }, { data: allCerts }, { data: pendingCerts }, { data: fleetAssets }] = await Promise.all([
    supabase.from("profiles").select("id, display_name, role").eq("org_id", ctx.organisation.id).in("role", ["manager", "worker"]).order("display_name"),
    supabase.from("certificate_types").select("id, key, label, category").eq("org_id", ctx.organisation.id).order("category").order("label"),
    supabase
      .from("certificates")
      .select("profile_id, certificate_type_id, status, expiry_date, created_at")
      .eq("org_id", ctx.organisation.id),
    supabase
      .from("certificates")
      .select("id, profile_id, certificate_type_id, certificate_number, issue_date, expiry_date, document_path, created_at, profiles!certificates_profile_id_fkey(display_name)")
      .eq("org_id", ctx.organisation.id)
      .eq("status", "pending")
      .order("created_at"),
    supabase
      .from("fleet_assets")
      .select("id, asset_type, name, registration_number, is_active, mot_due, service_due, insurance_due, tax_due, inspection_due")
      .eq("org_id", ctx.organisation.id)
      .eq("is_active", true)
      .order("name"),
  ]);

  const rows = (staff ?? []).map((person) => {
    const personRecords = (allCerts ?? []).filter((c) => c.profile_id === person.id);
    const statusByType = computePersonCertStatuses(certTypes ?? [], personRecords);
    const visibleTypes = (certTypes ?? []).filter((ct) => statusByType.get(ct.id) !== null);
    return { person, statusByType, visibleTypes, overall: overallFromStatusMap(statusByType) };
  });

  return (
    <main className="mx-auto max-w-5xl space-y-6 px-6 py-8">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Compliance &amp; Safety</h1>
        <p className="text-sm text-slate-500">
          Right to work, driving licences and training certificates for every {labels.manager.toLowerCase()}/{labels.worker.toLowerCase()}.
        </p>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <h2 className="text-sm font-semibold text-slate-900">Status by person</h2>
        <div className="mt-4 space-y-4">
          {rows.map(({ person, statusByType, visibleTypes, overall }) => (
            <div key={person.id} className="rounded-lg border border-slate-100 p-4">
              <div className="flex items-center justify-between">
                <Link href={`/manager/compliance/${person.id}`} className="font-medium text-blue-700 hover:underline">
                  {person.display_name}
                </Link>
                <span className={`flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_BADGE_CLASS[overall]}`}>
                  <span className={`h-2 w-2 rounded-full ${STATUS_DOT_CLASS[overall]}`} />
                  {STATUS_LABEL[overall]}
                </span>
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                {visibleTypes.length === 0 ? (
                  <span className="text-xs text-slate-400">No certificates recorded yet.</span>
                ) : (
                  visibleTypes.map((ct) => {
                    const status = statusByType.get(ct.id)!;
                    return (
                      <span key={ct.id} className={`rounded-full px-2 py-0.5 text-xs ${STATUS_BADGE_CLASS[status]}`}>
                        {ct.label}
                      </span>
                    );
                  })
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">Vehicles &amp; equipment</h2>
          <Link href="/manager/fleet" className="text-xs font-medium text-blue-700 hover:underline">
            Manage fleet →
          </Link>
        </div>
        <div className="mt-3 space-y-2">
          {fleetAssets?.length === 0 ? (
            <p className="text-sm text-slate-400">No vehicles or equipment registered yet.</p>
          ) : (
            fleetAssets?.map((a) => {
              const status = fleetAssetStatus(a);
              return (
                <Link
                  key={a.id}
                  href={`/manager/fleet/${a.id}`}
                  className="flex items-center justify-between rounded-lg border border-slate-100 p-3 text-sm hover:border-slate-300"
                >
                  <span className="font-medium text-slate-800">
                    {a.name}
                    {a.registration_number && <span className="text-slate-400"> · {a.registration_number}</span>}
                  </span>
                  <span className={`flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_BADGE_CLASS[status]}`}>
                    <span className={`h-2 w-2 rounded-full ${STATUS_DOT_CLASS[status]}`} />
                    {STATUS_LABEL[status]}
                  </span>
                </Link>
              );
            })
          )}
        </div>
      </section>

      {pendingCerts && pendingCerts.length > 0 && (
        <section className="rounded-xl border border-amber-200 bg-amber-50 p-6">
          <h2 className="text-sm font-semibold text-slate-900">Awaiting your approval ({pendingCerts.length})</h2>
          <div className="mt-3 space-y-3">
            {pendingCerts.map((c) => {
              const certType = certTypes?.find((ct) => ct.id === c.certificate_type_id);
              const submitterName = (c.profiles as unknown as { display_name: string } | null)?.display_name ?? "—";
              return (
                <div key={c.id} className="rounded-lg border border-amber-200 bg-white p-3 text-sm">
                  <p className="font-medium text-slate-800">
                    {submitterName} — {certType?.label ?? "—"}
                  </p>
                  <p className="text-xs text-slate-500">
                    {c.certificate_number ? `No. ${c.certificate_number} · ` : ""}
                    {c.issue_date ? `Issued ${c.issue_date} · ` : ""}
                    {c.expiry_date ? `Expires ${c.expiry_date}` : "No expiry given"}
                    {c.document_path ? " · document attached" : " · no document attached"}
                  </p>
                  <div className="mt-2 flex items-center gap-3">
                    <form action={reviewCertificate.bind(null, c.id, "approved")}>
                      <button type="submit" className="text-xs font-medium text-emerald-700 hover:underline">
                        Approve
                      </button>
                    </form>
                    <form action={reviewCertificate.bind(null, c.id, "rejected")} className="flex items-center gap-2">
                      <input name="review_note" placeholder="Reason (optional)" className="rounded-md border border-slate-300 px-2 py-1 text-xs" />
                      <button type="submit" className="text-xs font-medium text-red-600 hover:underline">
                        Reject
                      </button>
                    </form>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <h2 className="text-sm font-semibold text-slate-900">Record a certificate directly</h2>
        <p className="mb-3 text-xs text-slate-500">
          Entered by a {labels.manager.toLowerCase()} — goes straight to approved, no review step needed.
        </p>
        <form action={submitCertificate} className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <select name="profile_id" required className="rounded-md border border-slate-300 px-3 py-2 text-sm">
            <option value="">Person…</option>
            {staff?.map((s) => (
              <option key={s.id} value={s.id}>
                {s.display_name}
              </option>
            ))}
          </select>
          <select name="certificate_type_id" required className="rounded-md border border-slate-300 px-3 py-2 text-sm">
            <option value="">Certificate type…</option>
            {certTypes?.map((ct) => (
              <option key={ct.id} value={ct.id}>
                {ct.label}
              </option>
            ))}
          </select>
          <input name="issue_date" type="date" placeholder="Issue date" className="rounded-md border border-slate-300 px-3 py-2 text-sm" />
          <input name="expiry_date" type="date" placeholder="Expiry date" className="rounded-md border border-slate-300 px-3 py-2 text-sm" />
          <input name="certificate_number" placeholder="Certificate number" className="col-span-2 rounded-md border border-slate-300 px-3 py-2 text-sm" />
          <input name="document" type="file" className="col-span-2 text-sm" />
          <button type="submit" className="col-span-2 rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700 sm:col-span-4">
            Save certificate
          </button>
        </form>
      </section>

      <section className="rounded-xl border border-dashed border-slate-300 bg-white p-6">
        <h2 className="text-sm font-semibold text-slate-900">Certificate types</h2>
        <p className="mb-3 text-xs text-slate-500">
          &ldquo;Right to work&rdquo; and &ldquo;driving licence&rdquo; are built in. These training certificates come
          from the active template — add more of your own below.
        </p>
        <div className="mb-3 flex flex-wrap gap-2">
          {certTypes?.map((ct) => (
            <span key={ct.id} className="rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-600">
              {ct.label}
            </span>
          ))}
        </div>
        <form action={addCertificateType} className="flex flex-wrap items-end gap-2">
          <input name="label" placeholder="New certificate type, e.g. Confined Space Entry" className="flex-1 rounded-md border border-slate-300 px-3 py-1.5 text-sm" />
          <input type="hidden" name="category" value="training" />
          <button type="submit" className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-700">
            + Add type
          </button>
        </form>
      </section>
    </main>
  );
}
