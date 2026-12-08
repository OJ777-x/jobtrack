import Link from "next/link";
import { notFound } from "next/navigation";
import { requireOrgContext } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";
import { SignaturePad } from "@/components/SignaturePad";
import { submitChecklist } from "@/app/manager/safety/actions";

export default async function FillChecklistPage({ params }: { params: Promise<{ id: string; templateId: string }> }) {
  const { id, templateId } = await params;
  const ctx = await requireOrgContext(["worker"]);
  const supabase = await createClient();

  const { data: job } = await supabase
    .from("jobs")
    .select("id, reference_number")
    .eq("org_id", ctx.organisation.id)
    .eq("owner_id", ctx.profile.id)
    .eq("id", id)
    .single();

  const { data: template } = await supabase
    .from("checklist_templates")
    .select("id, name, description")
    .eq("org_id", ctx.organisation.id)
    .eq("id", templateId)
    .single();

  if (!job || !template) notFound();

  const { data: questions } = await supabase
    .from("checklist_template_questions")
    .select("id, question_text, question_type, is_required")
    .eq("template_id", templateId)
    .order("position");

  const submitAction = submitChecklist.bind(null, templateId, { jobId: id, assetId: null });

  return (
    <main className="mx-auto max-w-lg space-y-4 px-4 py-6">
      <Link href={`/worker/jobs/${id}`} className="text-sm text-blue-700 hover:underline">
        ← {job.reference_number}
      </Link>

      <div>
        <h1 className="text-lg font-semibold text-slate-900">{template.name}</h1>
        {template.description && <p className="text-sm text-slate-500">{template.description}</p>}
      </div>

      <form action={submitAction} className="space-y-3">
        {questions?.map((q, i) => (
          <div key={q.id} className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-sm font-medium text-slate-800">
              {i + 1}. {q.question_text}
              {q.is_required && <span className="text-red-500"> *</span>}
            </p>
            <div className="mt-2">
              {q.question_type === "yes_no" && (
                <div className="flex gap-4">
                  <label className="flex items-center gap-1.5 text-sm">
                    <input type="radio" name={`answer_${q.id}`} value="yes" required={q.is_required} /> Yes
                  </label>
                  <label className="flex items-center gap-1.5 text-sm">
                    <input type="radio" name={`answer_${q.id}`} value="no" required={q.is_required} /> No
                  </label>
                </div>
              )}
              {q.question_type === "text" && (
                <input name={`answer_${q.id}`} required={q.is_required} className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
              )}
              {q.question_type === "photo" && (
                <input type="file" name={`photo_${q.id}`} accept="image/*" capture="environment" required={q.is_required} className="w-full text-sm" />
              )}
              {q.question_type === "signature" && (
                <div className="space-y-2">
                  <input
                    name={`signature_name_${q.id}`}
                    placeholder="Your full name"
                    required={q.is_required}
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                  />
                  <SignaturePad dataFieldName={`signature_data_${q.id}`} />
                </div>
              )}
            </div>
          </div>
        ))}

        <button type="submit" className="w-full rounded-xl bg-blue-600 px-4 py-4 text-base font-semibold text-white shadow-sm hover:bg-blue-700">
          Submit checklist
        </button>
      </form>
    </main>
  );
}
