import Link from "next/link";
import { notFound } from "next/navigation";
import { requireOrgContext } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";
import { STATUS_BADGE_CLASS, STATUS_DOT_CLASS, STATUS_LABEL } from "@/lib/compliance";
import { fleetAssetDueDates, fleetAssetStatus } from "@/lib/safety";

export default async function WorkerFleetAssetPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireOrgContext(["worker"]);
  const supabase = await createClient();

  const { data: asset } = await supabase
    .from("fleet_assets")
    .select("id, asset_type, name, registration_number, mot_due, service_due, insurance_due, tax_due, inspection_due")
    .eq("org_id", ctx.organisation.id)
    .eq("assigned_to", ctx.profile.id)
    .eq("id", id)
    .single();

  if (!asset) notFound();

  const status = fleetAssetStatus(asset);
  const dueDates = fleetAssetDueDates(asset);

  const [{ data: templates }, { data: completed }] = await Promise.all([
    supabase.from("checklist_templates").select("id, name").eq("org_id", ctx.organisation.id).eq("is_active", true).order("name"),
    supabase
      .from("checklist_submissions")
      .select("id, submitted_at, checklist_templates(name)")
      .eq("asset_id", id)
      .order("submitted_at", { ascending: false }),
  ]);

  return (
    <main className="mx-auto max-w-lg space-y-4 px-4 py-6">
      <Link href="/worker/fleet" className="text-sm text-blue-700 hover:underline">
        ← My vehicles &amp; equipment
      </Link>

      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex items-center justify-between">
          <h1 className="text-lg font-semibold text-slate-900">{asset.name}</h1>
          <span className={`flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_BADGE_CLASS[status]}`}>
            <span className={`h-2 w-2 rounded-full ${STATUS_DOT_CLASS[status]}`} />
            {STATUS_LABEL[status]}
          </span>
        </div>
        {asset.registration_number && <p className="text-sm text-slate-500">{asset.registration_number}</p>}
        <div className="mt-2 flex flex-wrap gap-2">
          {dueDates.map((d) => (
            <span key={d.label} className="rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-600">
              {d.label}: {d.date ?? "not set"}
            </span>
          ))}
        </div>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-slate-900">Checklists</h2>
        {templates?.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">No checklists set up yet.</p>
        ) : (
          <ul className="mt-2 space-y-2">
            {templates?.map((t) => (
              <li key={t.id}>
                <Link
                  href={`/worker/fleet/${id}/checklist/${t.id}`}
                  className="block rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-blue-700 hover:border-blue-300"
                >
                  Fill in: {t.name}
                </Link>
              </li>
            ))}
          </ul>
        )}
        {completed && completed.length > 0 && (
          <div className="mt-3 border-t border-slate-100 pt-3">
            <p className="text-xs font-medium text-slate-500">Already completed</p>
            <ul className="mt-1 space-y-1">
              {completed.map((c) => (
                <li key={c.id} className="text-xs text-slate-500">
                  {(c.checklist_templates as unknown as { name: string } | null)?.name ?? "—"} ·{" "}
                  {new Date(c.submitted_at).toLocaleString("en-GB")}
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </main>
  );
}
