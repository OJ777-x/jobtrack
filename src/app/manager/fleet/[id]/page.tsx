import Link from "next/link";
import { notFound } from "next/navigation";
import { requireOrgContext } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";
import { STATUS_BADGE_CLASS, STATUS_DOT_CLASS, STATUS_LABEL } from "@/lib/compliance";
import { fleetAssetDueDates, fleetAssetStatus } from "@/lib/safety";
import { setAssetActive, updateFleetAsset } from "../actions";

export default async function FleetAssetPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireOrgContext(["manager"]);
  const supabase = await createClient();

  const [{ data: asset }, { data: staff }] = await Promise.all([
    supabase
      .from("fleet_assets")
      .select("id, asset_type, name, registration_number, is_active, assigned_to, mot_due, service_due, insurance_due, tax_due, inspection_due")
      .eq("org_id", ctx.organisation.id)
      .eq("id", id)
      .single(),
    supabase.from("profiles").select("id, display_name").eq("org_id", ctx.organisation.id).in("role", ["manager", "worker"]).order("display_name"),
  ]);

  if (!asset) notFound();

  const status = fleetAssetStatus(asset);
  const dueDates = fleetAssetDueDates(asset);

  const { data: submissions } = await supabase
    .from("checklist_submissions")
    .select("id, submitted_at, checklist_templates(name), profiles(display_name)")
    .eq("asset_id", id)
    .order("submitted_at", { ascending: false });

  return (
    <main className="mx-auto max-w-2xl space-y-4 px-6 py-8">
      <Link href="/manager/fleet" className="text-sm text-blue-700 hover:underline">
        ← Vehicles &amp; Equipment
      </Link>

      <div className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex items-center justify-between">
          <h1 className="text-lg font-semibold text-slate-900">{asset.name}</h1>
          <span className={`flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_BADGE_CLASS[status]}`}>
            <span className={`h-2 w-2 rounded-full ${STATUS_DOT_CLASS[status]}`} />
            {STATUS_LABEL[status]}
          </span>
        </div>
        <div className="mt-1 flex items-center gap-2">
          <p className="text-sm text-slate-500 capitalize">{asset.asset_type}</p>
          <form action={setAssetActive.bind(null, asset.id, !asset.is_active)}>
            <button type="submit" className="text-xs font-medium text-slate-500 hover:underline">
              {asset.is_active ? "Mark out of service" : "Mark back in service"}
            </button>
          </form>
        </div>
        {!asset.is_active && <p className="mt-1 text-xs font-medium text-amber-700">Out of service — won&rsquo;t be offered to drivers.</p>}

        <form action={updateFleetAsset.bind(null, asset.id)} className="mt-4 space-y-3 border-t border-slate-100 pt-4">
          <div className="grid grid-cols-2 gap-2">
            <label className="text-xs text-slate-500">
              Name
              <input name="name" defaultValue={asset.name} required className="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm" />
            </label>
            <label className="text-xs text-slate-500">
              {asset.asset_type === "vehicle" ? "Registration" : "Asset tag / serial"}
              <input name="registration_number" defaultValue={asset.registration_number ?? ""} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm" />
            </label>
          </div>
          <label className="block text-xs text-slate-500">
            Assigned to
            <select name="assigned_to" defaultValue={asset.assigned_to ?? ""} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm">
              <option value="">Unassigned</option>
              {staff?.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.display_name}
                </option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-2">
            {asset.asset_type === "vehicle" ? (
              <>
                <label className="text-xs text-slate-500">
                  MOT due
                  <input type="date" name="mot_due" defaultValue={asset.mot_due ?? ""} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm" />
                </label>
                <label className="text-xs text-slate-500">
                  Service due
                  <input type="date" name="service_due" defaultValue={asset.service_due ?? ""} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm" />
                </label>
                <label className="text-xs text-slate-500">
                  Insurance due
                  <input type="date" name="insurance_due" defaultValue={asset.insurance_due ?? ""} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm" />
                </label>
                <label className="text-xs text-slate-500">
                  Tax due
                  <input type="date" name="tax_due" defaultValue={asset.tax_due ?? ""} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm" />
                </label>
              </>
            ) : (
              <label className="text-xs text-slate-500">
                Inspection / PAT due
                <input type="date" name="inspection_due" defaultValue={asset.inspection_due ?? ""} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm" />
              </label>
            )}
          </div>
          <button type="submit" className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700">
            Save
          </button>
        </form>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-6">
        <h2 className="text-sm font-semibold text-slate-900">Dates at a glance</h2>
        <div className="mt-2 flex flex-wrap gap-2">
          {dueDates.map((d) => (
            <span key={d.label} className="rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-600">
              {d.label}: {d.date ?? "not set"}
            </span>
          ))}
        </div>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <h2 className="text-sm font-semibold text-slate-900">Walkaround / inspection history</h2>
        {submissions?.length === 0 ? (
          <p className="mt-2 text-sm text-slate-400">No checklists completed against this {asset.asset_type} yet.</p>
        ) : (
          <div className="mt-3 space-y-2">
            {submissions?.map((s) => (
              <Link
                key={s.id}
                href={`/manager/safety/checklists/${s.id}`}
                className="flex items-center justify-between rounded-lg border border-slate-100 p-3 text-sm hover:border-slate-300"
              >
                <div>
                  <p className="font-medium text-slate-800">{(s.checklist_templates as unknown as { name: string } | null)?.name ?? "—"}</p>
                  <p className="text-xs text-slate-400">
                    {(s.profiles as unknown as { display_name: string } | null)?.display_name ?? "—"} ·{" "}
                    {new Date(s.submitted_at).toLocaleString("en-GB")}
                  </p>
                </div>
                <span className="text-xs font-medium text-blue-700">View →</span>
              </Link>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
