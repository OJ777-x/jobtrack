import Link from "next/link";
import { notFound } from "next/navigation";
import { requireOrgContext } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";
import { ConfirmDeleteButton } from "@/components/ConfirmDeleteButton";
import { QUESTION_TYPE_LABEL, type QuestionType } from "@/lib/safety";
import { addTemplateQuestion, deleteTemplateQuestion, setTemplateActive } from "../../actions";

export default async function ChecklistTemplatePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireOrgContext(["manager"]);
  const supabase = await createClient();

  const { data: template } = await supabase
    .from("checklist_templates")
    .select("id, name, description, is_active")
    .eq("org_id", ctx.organisation.id)
    .eq("id", id)
    .single();

  if (!template) notFound();

  const { data: questions } = await supabase
    .from("checklist_template_questions")
    .select("id, question_text, question_type, fail_value, is_required")
    .eq("template_id", id)
    .order("position");

  return (
    <main className="mx-auto max-w-2xl space-y-4 px-6 py-8">
      <Link href="/manager/safety" className="text-sm text-blue-700 hover:underline">
        ← Health &amp; Safety
      </Link>

      <div className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex items-center justify-between">
          <h1 className="text-lg font-semibold text-slate-900">{template.name}</h1>
          <form action={setTemplateActive.bind(null, template.id, !template.is_active)}>
            <button type="submit" className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50">
              {template.is_active ? "Deactivate" : "Activate"}
            </button>
          </form>
        </div>
        {template.description && <p className="mt-1 text-sm text-slate-500">{template.description}</p>}
        {!template.is_active && (
          <p className="mt-2 text-xs font-medium text-amber-700">Inactive — workers won&rsquo;t be offered this checklist on a job.</p>
        )}
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <h2 className="text-sm font-semibold text-slate-900">Questions</h2>
        {questions?.length === 0 ? (
          <p className="mt-2 text-sm text-slate-400">No questions yet — add the first one below.</p>
        ) : (
          <ol className="mt-3 space-y-2">
            {questions?.map((q, i) => (
              <li key={q.id} className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 p-3 text-sm">
                <div>
                  <p className="font-medium text-slate-800">
                    {i + 1}. {q.question_text}
                  </p>
                  <p className="text-xs text-slate-400">
                    {QUESTION_TYPE_LABEL[q.question_type as QuestionType]}
                    {q.question_type === "yes_no" && ` · fails on "${q.fail_value}"`}
                    {q.is_required && " · required"}
                  </p>
                </div>
                <ConfirmDeleteButton
                  onDelete={deleteTemplateQuestion.bind(null, template.id, q.id)}
                  confirmMessage="Remove this question from the checklist?"
                />
              </li>
            ))}
          </ol>
        )}

        <form action={addTemplateQuestion.bind(null, template.id)} className="mt-4 space-y-2 border-t border-slate-100 pt-4">
          <input name="question_text" placeholder="Question, e.g. Is the ladder free of visible damage?" required className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
          <div className="flex flex-wrap items-center gap-2">
            <select name="question_type" className="rounded-md border border-slate-300 px-3 py-2 text-sm">
              <option value="yes_no">Yes / No</option>
              <option value="text">Short text</option>
              <option value="photo">Photo</option>
              <option value="signature">Signature</option>
            </select>
            <select name="fail_value" className="rounded-md border border-slate-300 px-3 py-2 text-sm">
              <option value="no">Fails if answered &ldquo;No&rdquo;</option>
              <option value="yes">Fails if answered &ldquo;Yes&rdquo;</option>
            </select>
            <label className="flex items-center gap-1.5 text-xs text-slate-600">
              <input type="checkbox" name="is_required" defaultChecked /> Required
            </label>
            <button type="submit" className="rounded-md bg-slate-900 px-3 py-2 text-xs font-medium text-white hover:bg-slate-700">
              + Add question
            </button>
          </div>
          <p className="text-xs text-slate-400">The &ldquo;Fails if&rdquo; choice only applies to Yes / No questions — it&rsquo;s ignored for the others.</p>
        </form>
      </section>
    </main>
  );
}
