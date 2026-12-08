import Link from "next/link";
import { requireOrgContext } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";
import { STATUS_BADGE_CLASS, STATUS_LABEL, REPORT_TYPE_BADGE_CLASS, REPORT_TYPE_LABEL, type ReportType } from "@/lib/safety";
import { submitIncidentReport } from "@/app/manager/safety/actions";

export default async function WorkerIncidentsPage() {
  const ctx = await requireOrgContext(["worker"]);
  const supabase = await createClient();

  const [{ data: jobs }, { data: myReports }] = await Promise.all([
    supabase.from("jobs").select("id, reference_number").eq("org_id", ctx.organisation.id).eq("owner_id", ctx.profile.id).order("reference_number"),
    supabase
      .from("incident_reports")
      .select("id, report_type, description, status, occurred_at, resolution_note, jobs(reference_number)")
      .eq("reported_by", ctx.profile.id)
      .order("occurred_at", { ascending: false }),
  ]);

  return (
    <main className="mx-auto max-w-lg space-y-4 px-4 py-6">
      <Link href="/worker" className="text-sm text-blue-700 hover:underline">
        ← My jobs
      </Link>

      <div>
        <h1 className="text-lg font-semibold text-slate-900">Report an incident or near miss</h1>
        <p className="text-sm text-slate-500">This goes straight to your manager.</p>
      </div>

      <form action={submitIncidentReport} className="space-y-2 rounded-xl border border-slate-200 bg-white p-4">
        <select name="report_type" className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm">
          <option value="near_miss">Near miss</option>
          <option value="incident">Incident</option>
        </select>
        <select name="job_id" className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm">
          <option value="">No job linked</option>
          {jobs?.map((j) => (
            <option key={j.id} value={j.id}>
              {j.reference_number}
            </option>
          ))}
        </select>
        <input name="occurred_at" type="datetime-local" className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
        <textarea name="description" rows={3} placeholder="What happened?" required className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
        <input type="file" name="photos" accept="image/*" capture="environment" multiple className="w-full text-sm" />
        <button type="submit" className="w-full rounded-md bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-700">
          Submit report
        </button>
      </form>

      <section>
        <h2 className="text-sm font-semibold text-slate-900">My past reports</h2>
        {myReports?.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">You haven&rsquo;t reported anything yet.</p>
        ) : (
          <div className="mt-2 space-y-2">
            {myReports?.map((r) => {
              const reportType = r.report_type as ReportType;
              return (
                <div key={r.id} className="rounded-lg border border-slate-200 bg-white p-3 text-sm">
                  <div className="flex items-center gap-2">
                    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${REPORT_TYPE_BADGE_CLASS[reportType]}`}>
                      {REPORT_TYPE_LABEL[reportType]}
                    </span>
                    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_BADGE_CLASS[r.status as "open" | "resolved"]}`}>
                      {STATUS_LABEL[r.status as "open" | "resolved"]}
                    </span>
                  </div>
                  <p className="mt-1 text-slate-700">{r.description}</p>
                  <p className="mt-1 text-xs text-slate-400">
                    {(r.jobs as unknown as { reference_number: string } | null)?.reference_number ?? "No job linked"} ·{" "}
                    {new Date(r.occurred_at).toLocaleString("en-GB")}
                  </p>
                  {r.status === "resolved" && r.resolution_note && (
                    <p className="mt-1 text-xs text-emerald-700">Resolved: {r.resolution_note}</p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}
