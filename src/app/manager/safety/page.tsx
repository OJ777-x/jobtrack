import Link from "next/link";
import { requireOrgContext } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";
import { ConfirmDeleteButton } from "@/components/ConfirmDeleteButton";
import {
  STATUS_BADGE_CLASS,
  STATUS_LABEL,
  REPORT_TYPE_BADGE_CLASS,
  REPORT_TYPE_LABEL,
  type ReportType,
} from "@/lib/safety";
import {
  createChecklistTemplate,
  deleteChecklistTemplate,
  resolveChecklistAction,
  resolveIncidentReport,
  submitIncidentReport,
} from "./actions";

export default async function SafetyPage() {
  const ctx = await requireOrgContext(["manager"]);
  const { labels } = ctx.template.config;
  const supabase = await createClient();

  const [{ data: templates }, { data: questions }, { data: submissions }, { data: actions }, { data: incidents }, { data: jobs }] =
    await Promise.all([
      supabase.from("checklist_templates").select("id, name, description, is_active").eq("org_id", ctx.organisation.id).order("created_at"),
      supabase.from("checklist_template_questions").select("template_id").eq("org_id", ctx.organisation.id),
      supabase
        .from("checklist_submissions")
        .select("id, submitted_at, checklist_templates(name), jobs(reference_number), fleet_assets(name, registration_number), profiles(display_name)")
        .eq("org_id", ctx.organisation.id)
        .order("submitted_at", { ascending: false })
        .limit(15),
      supabase
        .from("checklist_actions")
        .select("id, description, status, job_id, asset_id, created_at, jobs(reference_number), fleet_assets(name)")
        .eq("org_id", ctx.organisation.id)
        .order("created_at", { ascending: false }),
      supabase
        .from("incident_reports")
        .select(
          "id, report_type, description, status, occurred_at, resolution_note, jobs(reference_number), profiles!incident_reports_reported_by_fkey(display_name)"
        )
        .eq("org_id", ctx.organisation.id)
        .order("occurred_at", { ascending: false }),
      supabase.from("jobs").select("id, reference_number").eq("org_id", ctx.organisation.id).order("reference_number"),
    ]);

  const questionCountByTemplate = new Map<string, number>();
  for (const q of questions ?? []) {
    questionCountByTemplate.set(q.template_id, (questionCountByTemplate.get(q.template_id) ?? 0) + 1);
  }

  const openActions = (actions ?? []).filter((a) => a.status === "open");

  return (
    <main className="mx-auto max-w-5xl space-y-6 px-6 py-8">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Health &amp; Safety</h1>
        <p className="text-sm text-slate-500">
          Checklists, failed items and incident/near-miss reports for every {labels.job.toLowerCase()}, vehicle and piece of equipment.
        </p>
      </div>

      {openActions.length > 0 && (
        <section className="rounded-xl border border-red-200 bg-red-50 p-6">
          <h2 className="text-sm font-semibold text-slate-900">Open actions from failed checklist items ({openActions.length})</h2>
          <div className="mt-3 space-y-2">
            {openActions.map((a) => (
              <div key={a.id} className="rounded-lg border border-red-200 bg-white p-3 text-sm">
                <div className="flex items-center justify-between">
                  <p className="font-medium text-slate-800">{a.description}</p>
                  <Link
                    href={a.job_id ? `/manager/jobs/${a.job_id}` : `/manager/fleet/${a.asset_id}`}
                    className="text-xs font-medium text-blue-700 hover:underline"
                  >
                    {a.job_id
                      ? (a.jobs as unknown as { reference_number: string } | null)?.reference_number ?? "View job"
                      : (a.fleet_assets as unknown as { name: string } | null)?.name ?? "View vehicle"}
                  </Link>
                </div>
                <form action={resolveChecklistAction.bind(null, a.id)} className="mt-2 flex items-center gap-2">
                  <input name="resolution_note" placeholder="How was this fixed? (optional)" className="flex-1 rounded-md border border-slate-300 px-2 py-1 text-xs" />
                  <button type="submit" className="text-xs font-medium text-emerald-700 hover:underline">
                    Mark resolved
                  </button>
                </form>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">Checklist templates</h2>
        </div>
        <div className="mt-3 space-y-2">
          {templates?.length === 0 && <p className="text-sm text-slate-400">No checklist templates yet — add one below.</p>}
          {templates?.map((t) => (
            <div key={t.id} className="flex items-center justify-between rounded-lg border border-slate-100 p-3">
              <div>
                <Link href={`/manager/safety/templates/${t.id}`} className="font-medium text-blue-700 hover:underline">
                  {t.name}
                </Link>
                <p className="text-xs text-slate-400">
                  {questionCountByTemplate.get(t.id) ?? 0} question{(questionCountByTemplate.get(t.id) ?? 0) === 1 ? "" : "s"}
                  {!t.is_active && " · inactive"}
                </p>
              </div>
              <ConfirmDeleteButton onDelete={deleteChecklistTemplate.bind(null, t.id)} confirmMessage={`Delete the "${t.name}" checklist template? This can't be undone.`} />
            </div>
          ))}
        </div>
        <form action={createChecklistTemplate} className="mt-4 flex flex-wrap items-end gap-2 border-t border-slate-100 pt-4">
          <input name="name" placeholder="New template name, e.g. Daily Vehicle Walkaround" required className="flex-1 rounded-md border border-slate-300 px-3 py-1.5 text-sm" />
          <input name="description" placeholder="Description (optional)" className="flex-1 rounded-md border border-slate-300 px-3 py-1.5 text-sm" />
          <button type="submit" className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-700">
            + Add template
          </button>
        </form>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <h2 className="text-sm font-semibold text-slate-900">Recent checklist submissions</h2>
        {submissions?.length === 0 ? (
          <p className="mt-2 text-sm text-slate-400">No checklists completed yet.</p>
        ) : (
          <div className="mt-3 space-y-2">
            {submissions?.map((s) => (
              <Link
                key={s.id}
                href={`/manager/safety/checklists/${s.id}`}
                className="flex items-center justify-between rounded-lg border border-slate-100 p-3 text-sm hover:border-slate-300"
              >
                <div>
                  <p className="font-medium text-slate-800">
                    {(s.checklist_templates as unknown as { name: string } | null)?.name ?? "—"}
                  </p>
                  <p className="text-xs text-slate-400">
                    {(s.jobs as unknown as { reference_number: string } | null)?.reference_number ??
                      (s.fleet_assets as unknown as { name: string } | null)?.name ??
                      "—"}{" "}
                    · {(s.profiles as unknown as { display_name: string } | null)?.display_name ?? "—"} ·{" "}
                    {new Date(s.submitted_at).toLocaleString("en-GB")}
                  </p>
                </div>
                <span className="text-xs font-medium text-blue-700">View →</span>
              </Link>
            ))}
          </div>
        )}
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <h2 className="text-sm font-semibold text-slate-900">Incident &amp; near-miss reports</h2>
        <div className="mt-3 space-y-2">
          {incidents?.length === 0 && <p className="text-sm text-slate-400">No reports yet.</p>}
          {incidents?.map((i) => {
            const reportType = i.report_type as ReportType;
            return (
              <div key={i.id} className="rounded-lg border border-slate-100 p-3 text-sm">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${REPORT_TYPE_BADGE_CLASS[reportType]}`}>
                      {REPORT_TYPE_LABEL[reportType]}
                    </span>
                    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_BADGE_CLASS[i.status as "open" | "resolved"]}`}>
                      {STATUS_LABEL[i.status as "open" | "resolved"]}
                    </span>
                  </div>
                  <span className="text-xs text-slate-400">{new Date(i.occurred_at).toLocaleString("en-GB")}</span>
                </div>
                <p className="mt-1 text-slate-700">{i.description}</p>
                <p className="mt-1 text-xs text-slate-400">
                  {(i.jobs as unknown as { reference_number: string } | null)?.reference_number ?? "No job linked"} ·{" "}
                  Reported by {(i.profiles as unknown as { display_name: string } | null)?.display_name ?? "—"}
                </p>
                {i.status === "resolved" && i.resolution_note && (
                  <p className="mt-1 text-xs text-emerald-700">Resolved: {i.resolution_note}</p>
                )}
                {i.status === "open" && (
                  <form action={resolveIncidentReport.bind(null, i.id)} className="mt-2 flex items-center gap-2">
                    <input name="resolution_note" placeholder="Resolution notes" className="flex-1 rounded-md border border-slate-300 px-2 py-1 text-xs" />
                    <button type="submit" className="text-xs font-medium text-emerald-700 hover:underline">
                      Mark resolved
                    </button>
                  </form>
                )}
              </div>
            );
          })}
        </div>

        <form action={submitIncidentReport} className="mt-4 space-y-2 border-t border-slate-100 pt-4">
          <p className="text-xs font-semibold text-slate-600">Report an incident or near miss</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <select name="report_type" className="rounded-md border border-slate-300 px-2 py-1.5 text-sm">
              <option value="near_miss">Near miss</option>
              <option value="incident">Incident</option>
            </select>
            <select name="job_id" className="rounded-md border border-slate-300 px-2 py-1.5 text-sm">
              <option value="">No job linked</option>
              {jobs?.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.reference_number}
                </option>
              ))}
            </select>
            <input name="occurred_at" type="datetime-local" className="rounded-md border border-slate-300 px-2 py-1.5 text-sm" />
            <input name="photos" type="file" accept="image/*" multiple className="col-span-2 text-xs sm:col-span-1" />
          </div>
          <textarea name="description" rows={2} placeholder="What happened?" required className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
          <button type="submit" className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700">
            Submit report
          </button>
        </form>
      </section>
    </main>
  );
}
