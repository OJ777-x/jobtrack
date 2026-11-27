import Link from "next/link";
import { requireOrgContext } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";
import { jobTypeLabel } from "@/lib/job-helpers";

const STATUS_STYLES: Record<string, string> = {
  new: "bg-slate-100 text-slate-700",
  quoted: "bg-amber-100 text-amber-800",
  approved: "bg-emerald-100 text-emerald-800",
  rejected: "bg-red-100 text-red-700",
  converted: "bg-blue-100 text-blue-700",
};

const STATUS_OPTIONS = ["new", "quoted", "approved", "rejected", "converted"];

export default async function EnquiriesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; type?: string; status?: string }>;
}) {
  const ctx = await requireOrgContext(["manager"]);
  const { labels, config } = { labels: ctx.template.config.labels, config: ctx.template.config };
  const { q, type, status } = await searchParams;
  const supabase = await createClient();

  let query = supabase
    .from("enquiries")
    .select("id, job_type, status, created_at, customer_id, customers(name)")
    .eq("org_id", ctx.organisation.id);

  if (type) query = query.eq("job_type", type);
  if (status) query = query.eq("status", status);

  const search = q?.trim().replace(/[,()%]/g, "");
  if (search) {
    const { data: matchingCustomers } = await supabase
      .from("customers")
      .select("id")
      .eq("org_id", ctx.organisation.id)
      .ilike("name", `%${search}%`);
    const customerIds = (matchingCustomers ?? []).map((c) => c.id);
    const orParts = [`description.ilike.%${search}%`];
    if (customerIds.length > 0) orParts.push(`customer_id.in.(${customerIds.join(",")})`);
    query = query.or(orParts.join(","));
  }

  const { data: enquiries } = await query.order("created_at", { ascending: false });

  const hasFilters = Boolean(q || type || status);

  return (
    <main className="mx-auto max-w-4xl space-y-6 px-6 py-8">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold text-slate-900">{labels.enquiries}</h1>
        <Link
          href="/manager/enquiries/new"
          className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
        >
          New {labels.enquiry.toLowerCase()}
        </Link>
      </div>

      <form className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex-1">
          <label className="block text-xs font-medium text-slate-600">Search</label>
          <input
            name="q"
            defaultValue={q ?? ""}
            placeholder={`Search by ${labels.customer.toLowerCase()} or description...`}
            className="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600">{labels.job} type</label>
          <select name="type" defaultValue={type ?? ""} className="mt-1 rounded-md border border-slate-300 px-3 py-1.5 text-sm">
            <option value="">All</option>
            {config.jobTypes.map((jt) => (
              <option key={jt.key} value={jt.key}>
                {jt.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600">Status</label>
          <select name="status" defaultValue={status ?? ""} className="mt-1 rounded-md border border-slate-300 px-3 py-1.5 text-sm">
            <option value="">All</option>
            {STATUS_OPTIONS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
        <button type="submit" className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-700">
          Filter
        </button>
        {hasFilters && (
          <Link href="/manager/enquiries" className="text-xs text-slate-500 hover:underline">
            Clear filters
          </Link>
        )}
      </form>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {!enquiries || enquiries.length === 0 ? (
          <p className="p-6 text-sm text-slate-500">
            {hasFilters ? `No ${labels.enquiries.toLowerCase()} match.` : `No ${labels.enquiries.toLowerCase()} yet.`}
          </p>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs font-medium uppercase text-slate-500">
              <tr>
                <th className="px-4 py-2">{labels.customer}</th>
                <th className="px-4 py-2">{labels.job} type</th>
                <th className="px-4 py-2">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {enquiries.map((e) => (
                <tr key={e.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3">
                    <Link href={`/manager/enquiries/${e.id}`} className="font-medium text-blue-700 hover:underline">
                      {(e.customers as unknown as { name: string } | null)?.name ?? "—"}
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-slate-600">{jobTypeLabel(config, e.job_type)}</td>
                  <td className="px-4 py-3">
                    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_STYLES[e.status] ?? ""}`}>
                      {e.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </main>
  );
}
