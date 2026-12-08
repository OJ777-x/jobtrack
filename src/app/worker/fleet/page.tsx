import Link from "next/link";
import { requireOrgContext } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";
import { STATUS_BADGE_CLASS, STATUS_DOT_CLASS, STATUS_LABEL } from "@/lib/compliance";
import { fleetAssetStatus } from "@/lib/safety";

export default async function WorkerFleetPage() {
  const ctx = await requireOrgContext(["worker"]);
  const supabase = await createClient();

  const { data: assets } = await supabase
    .from("fleet_assets")
    .select("id, asset_type, name, registration_number, mot_due, service_due, insurance_due, tax_due, inspection_due")
    .eq("org_id", ctx.organisation.id)
    .eq("assigned_to", ctx.profile.id)
    .eq("is_active", true)
    .order("name");

  return (
    <main className="mx-auto max-w-lg space-y-4 px-4 py-6">
      <Link href="/worker" className="text-sm text-blue-700 hover:underline">
        ← My jobs
      </Link>

      <div>
        <h1 className="text-lg font-semibold text-slate-900">My vehicles &amp; equipment</h1>
        <p className="text-sm text-slate-500">Do your daily walkaround check from here.</p>
      </div>

      {assets?.length === 0 ? (
        <p className="text-sm text-slate-500">Nothing&rsquo;s assigned to you yet.</p>
      ) : (
        <div className="space-y-2">
          {assets?.map((a) => {
            const status = fleetAssetStatus(a);
            return (
              <Link
                key={a.id}
                href={`/worker/fleet/${a.id}`}
                className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
              >
                <div>
                  <p className="font-medium text-slate-800">{a.name}</p>
                  {a.registration_number && <p className="text-xs text-slate-400">{a.registration_number}</p>}
                </div>
                <span className={`flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_BADGE_CLASS[status]}`}>
                  <span className={`h-2 w-2 rounded-full ${STATUS_DOT_CLASS[status]}`} />
                  {STATUS_LABEL[status]}
                </span>
              </Link>
            );
          })}
        </div>
      )}
    </main>
  );
}
