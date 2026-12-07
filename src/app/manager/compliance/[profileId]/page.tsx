import Link from "next/link";
import { notFound } from "next/navigation";
import { requireOrgContext } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";
import { certificateStatus, STATUS_BADGE_CLASS, STATUS_LABEL } from "@/lib/compliance";
import { getComplianceDocUrl, reviewCertificate } from "../actions";

export default async function WorkerCompliancePage({ params }: { params: Promise<{ profileId: string }> }) {
  const { profileId } = await params;
  const ctx = await requireOrgContext(["manager"]);
  const supabase = await createClient();

  const { data: person } = await supabase
    .from("profiles")
    .select("id, display_name, role")
    .eq("org_id", ctx.organisation.id)
    .eq("id", profileId)
    .single();

  if (!person) notFound();

  const { data: certTypes } = await supabase.from("certificate_types").select("id, label, category").eq("org_id", ctx.organisation.id);

  const { data: history } = await supabase
    .from("certificates")
    .select("id, certificate_type_id, certificate_number, issue_date, expiry_date, details, document_path, status, review_note, created_at")
    .eq("profile_id", profileId)
    .order("created_at", { ascending: false });

  const withUrls = await Promise.all(
    (history ?? []).map(async (c) => ({ ...c, url: c.document_path ? await getComplianceDocUrl(c.document_path) : null }))
  );

  return (
    <main className="mx-auto max-w-3xl space-y-6 px-6 py-8">
      <div>
        <Link href="/manager/compliance" className="text-sm text-blue-700 hover:underline">
          ← Compliance &amp; Safety
        </Link>
        <h1 className="mt-1 text-xl font-semibold text-slate-900">{person.display_name}</h1>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <h2 className="text-sm font-semibold text-slate-900">Full history</h2>
        {withUrls.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">No certificates recorded yet.</p>
        ) : (
          <ul className="mt-3 space-y-3">
            {withUrls.map((c) => {
              const certType = certTypes?.find((ct) => ct.id === c.certificate_type_id);
              const liveStatus = c.status === "approved" ? certificateStatus(c.expiry_date) : null;
              return (
                <li key={c.id} className="rounded-lg border border-slate-100 p-3 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-slate-800">{certType?.label ?? "—"}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                        c.status === "pending"
                          ? "bg-amber-100 text-amber-800"
                          : c.status === "rejected"
                            ? "bg-red-100 text-red-700"
                            : STATUS_BADGE_CLASS[liveStatus ?? "green"]
                      }`}
                    >
                      {c.status === "approved" ? STATUS_LABEL[liveStatus ?? "green"] : c.status}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    {c.certificate_number ? `No. ${c.certificate_number} · ` : ""}
                    {c.issue_date ? `Issued ${c.issue_date} · ` : ""}
                    {c.expiry_date ? `Expires ${c.expiry_date}` : "No expiry"}
                  </p>
                  {c.details && Object.keys(c.details as object).length > 0 && (
                    <p className="mt-1 text-xs text-slate-500">
                      {Object.entries(c.details as Record<string, string>)
                        .map(([k, v]) => `${k.replace(/_/g, " ")}: ${v}`)
                        .join(" · ")}
                    </p>
                  )}
                  {c.url && (
                    <a href={c.url} target="_blank" rel="noreferrer" className="mt-1 inline-block text-xs text-blue-700 hover:underline">
                      View document
                    </a>
                  )}
                  {c.review_note && <p className="mt-1 text-xs text-slate-400">Review note: {c.review_note}</p>}
                  {c.status === "pending" && (
                    <div className="mt-2 flex items-center gap-3">
                      <form action={reviewCertificate.bind(null, c.id, "approved")}>
                        <button type="submit" className="text-xs font-medium text-emerald-700 hover:underline">
                          Approve
                        </button>
                      </form>
                      <form action={reviewCertificate.bind(null, c.id, "rejected")} className="flex items-center gap-2">
                        <input name="review_note" placeholder="Reason" className="rounded-md border border-slate-300 px-2 py-1 text-xs" />
                        <button type="submit" className="text-xs font-medium text-red-600 hover:underline">
                          Reject
                        </button>
                      </form>
                    </div>
                  )}
                  <p className="mt-1 text-xs text-slate-400">Submitted {new Date(c.created_at).toLocaleDateString("en-GB")}</p>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </main>
  );
}
