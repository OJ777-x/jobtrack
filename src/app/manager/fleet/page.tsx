import Link from "next/link";
import { requireOrgContext } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";
import { ConfirmDeleteButton } from "@/components/ConfirmDeleteButton";
import { STATUS_BADGE_CLASS, STATUS_DOT_CLASS, STATUS_LABEL } from "@/lib/compliance";
import { fleetAssetStatus } from "@/lib/safety";
import { createFleetAsset, deleteFleetAsset } from "./actions";

export default async function FleetPage() {
  const ctx = await requireOrgContext(["manager"]);
  const supabase = await createClient();

  const [{ data: assets }, { data: staff }] = await Promise.all([
    supabase
      .from("fleet_assets")
      .select("id, asset_type, name, registration_number, is_active, assigned_to, mot_due, service_due, insurance_due, tax_due, inspection_due, profiles(display_name)")
      .eq("org_id", ctx.organisation.id)
      .order("name"),
    supabase.from("profiles").select("id, display_name").eq("org_id", ctx.organisation.id).in("role", ["manager", "worker"]).order("display_name"),
  ]);

  const vehicles = (assets ?? []).filter((a) => a.asset_type === "vehicle");
  const equipment = (assets ?? []).filter((a) => a.asset_type === "equipment");

  function AssetRow({ asset }: { asset: NonNullable<typeof assets>[number] }) {
    const status = fleetAssetStatus(asset);
    const assignedTo = asset.profiles as unknown as { display_name: string } | null;
    return (
      <div className="flex items-center justify-between rounded-lg border border-slate-100 p-3">
        <div>
          <Link href={`/manager/fleet/${asset.id}`} className="font-medium text-blue-700 hover:underline">
            {asset.name}
            {asset.registration_number && <span className="text-slate-400"> · {asset.registration_number}</span>}
          </Link>
          <p className="text-xs text-slate-400">
            {assignedTo ? `Assigned to ${assignedTo.display_name}` : "Unassigned"}
            {!asset.is_active && " · inactive"}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span className={`flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_BADGE_CLASS[status]}`}>
            <span className={`h-2 w-2 rounded-full ${STATUS_DOT_CLASS[status]}`} />
            {STATUS_LABEL[status]}
          </span>
          <ConfirmDeleteButton onDelete={deleteFleetAsset.bind(null, asset.id)} confirmMessage={`Remove "${asset.name}"? This can't be undone.`} />
        </div>
      </div>
    );
  }

  return (
    <main className="mx-auto max-w-4xl space-y-6 px-6 py-8">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Vehicles &amp; Equipment</h1>
        <p className="text-sm text-slate-500">MOT, service, insurance, tax and inspection dates — with the same expiry alerts as Compliance.</p>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <h2 className="text-sm font-semibold text-slate-900">Vehicles</h2>
        <div className="mt-3 space-y-2">
          {vehicles.length === 0 && <p className="text-sm text-slate-400">No vehicles registered yet.</p>}
          {vehicles.map((a) => (
            <AssetRow key={a.id} asset={a} />
          ))}
        </div>
        <form action={createFleetAsset} className="mt-4 grid grid-cols-2 gap-2 border-t border-slate-100 pt-4 sm:grid-cols-4">
          <input type="hidden" name="asset_type" value="vehicle" />
          <input name="name" placeholder="Name, e.g. Transit Van 1" required className="rounded-md border border-slate-300 px-3 py-1.5 text-sm" />
          <input name="registration_number" placeholder="Registration" className="rounded-md border border-slate-300 px-3 py-1.5 text-sm" />
          <select name="assigned_to" className="rounded-md border border-slate-300 px-3 py-1.5 text-sm">
            <option value="">Unassigned</option>
            {staff?.map((s) => (
              <option key={s.id} value={s.id}>
                {s.display_name}
              </option>
            ))}
          </select>
          <button type="submit" className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-700">
            + Add vehicle
          </button>
        </form>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <h2 className="text-sm font-semibold text-slate-900">Equipment</h2>
        <div className="mt-3 space-y-2">
          {equipment.length === 0 && <p className="text-sm text-slate-400">No equipment registered yet.</p>}
          {equipment.map((a) => (
            <AssetRow key={a.id} asset={a} />
          ))}
        </div>
        <form action={createFleetAsset} className="mt-4 grid grid-cols-2 gap-2 border-t border-slate-100 pt-4 sm:grid-cols-4">
          <input type="hidden" name="asset_type" value="equipment" />
          <input name="name" placeholder="Name, e.g. SDS Drill #2" required className="rounded-md border border-slate-300 px-3 py-1.5 text-sm" />
          <input name="registration_number" placeholder="Asset tag / serial" className="rounded-md border border-slate-300 px-3 py-1.5 text-sm" />
          <select name="assigned_to" className="rounded-md border border-slate-300 px-3 py-1.5 text-sm">
            <option value="">Unassigned</option>
            {staff?.map((s) => (
              <option key={s.id} value={s.id}>
                {s.display_name}
              </option>
            ))}
          </select>
          <button type="submit" className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-700">
            + Add equipment
          </button>
        </form>
      </section>
    </main>
  );
}
