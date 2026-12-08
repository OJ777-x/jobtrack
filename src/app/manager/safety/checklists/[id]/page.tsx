import Link from "next/link";
import { notFound } from "next/navigation";
import { requireOrgContext } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";
import { PrintButton } from "@/components/PrintButton";
import { QUESTION_TYPE_LABEL, type QuestionType } from "@/lib/safety";
import { getSafetyFileUrl } from "../../actions";

export default async function ChecklistSubmissionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireOrgContext(["manager"]);
  const supabase = await createClient();

  const { data: submission } = await supabase
    .from("checklist_submissions")
    .select(
      "id, template_id, submitted_at, checklist_templates(name, description), jobs(reference_number), fleet_assets(name, registration_number), profiles(display_name)"
    )
    .eq("org_id", ctx.organisation.id)
    .eq("id", id)
    .single();

  if (!submission) notFound();

  const template = submission.checklist_templates as unknown as { name: string; description: string | null } | null;
  const job = submission.jobs as unknown as { reference_number: string } | null;
  const asset = submission.fleet_assets as unknown as { name: string; registration_number: string | null } | null;
  const submittedBy = submission.profiles as unknown as { display_name: string } | null;

  const [{ data: questions }, { data: answers }] = await Promise.all([
    supabase
      .from("checklist_template_questions")
      .select("id, position, question_text, question_type")
      .eq("template_id", submission.template_id)
      .order("position"),
    supabase.from("checklist_answers").select("id, question_id, answer_yes_no, answer_text, file_path, signature_name, is_fail").eq("submission_id", id),
  ]);

  const answerByQuestion = new Map((answers ?? []).map((a) => [a.question_id, a]));
  const relevantQuestions = (questions ?? [])
    .filter((q) => answerByQuestion.has(q.id))
    .sort((a, b) => a.position - b.position);

  const fileUrlByAnswerId = new Map<string, string | null>();
  for (const a of answers ?? []) {
    if (a.file_path) fileUrlByAnswerId.set(a.id, await getSafetyFileUrl(a.file_path));
  }

  return (
    <main className="mx-auto max-w-2xl space-y-4 px-6 py-8 print:px-0">
      <div className="flex items-center justify-between print:hidden">
        <Link href="/manager/safety" className="text-sm text-blue-700 hover:underline">
          ← Health &amp; Safety
        </Link>
        <PrintButton />
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-6 print:rounded-none print:border-none">
        <h1 className="text-lg font-semibold text-slate-900">{template?.name ?? "Checklist"}</h1>
        {template?.description && <p className="text-sm text-slate-500">{template.description}</p>}
        <p className="mt-2 text-sm text-slate-600">
          {job?.reference_number ?? (asset ? `${asset.name}${asset.registration_number ? ` (${asset.registration_number})` : ""}` : "—")} ·
          Completed by {submittedBy?.display_name ?? "—"} on {new Date(submission.submitted_at).toLocaleString("en-GB")}
        </p>
      </div>

      <div className="space-y-2">
        {relevantQuestions.map((q, i) => {
          const a = answerByQuestion.get(q.id)!;
          return (
            <div
              key={q.id}
              className={`rounded-lg border p-4 text-sm ${a.is_fail ? "border-red-300 bg-red-50" : "border-slate-200 bg-white"}`}
            >
              <p className="font-medium text-slate-800">
                {i + 1}. {q.question_text}
              </p>
              <p className="mt-1 text-xs text-slate-400">{QUESTION_TYPE_LABEL[q.question_type as QuestionType]}</p>
              <div className="mt-2">
                {q.question_type === "yes_no" && (
                  <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${a.is_fail ? "bg-red-100 text-red-700" : "bg-emerald-100 text-emerald-800"}`}>
                    {a.answer_yes_no === "yes" ? "Yes" : a.answer_yes_no === "no" ? "No" : "No answer given"}
                  </span>
                )}
                {q.question_type === "text" && <p className="text-slate-700">{a.answer_text || "No answer given"}</p>}
                {(q.question_type === "photo" || q.question_type === "signature") && (
                  <>
                    {fileUrlByAnswerId.get(a.id) ? (
                      // eslint-disable-next-line @next/next/no-img-element -- signed URL, not worth next/image setup for a demo
                      <img src={fileUrlByAnswerId.get(a.id)!} alt="" className="h-24 rounded-md border border-slate-200 object-contain" />
                    ) : (
                      <p className="text-slate-400">No file provided</p>
                    )}
                    {q.question_type === "signature" && a.signature_name && (
                      <p className="mt-1 text-xs text-slate-500">Signed by: {a.signature_name}</p>
                    )}
                  </>
                )}
              </div>
              {a.is_fail && <p className="mt-2 text-xs font-semibold text-red-700">⚠ Failed — raised as an action</p>}
            </div>
          );
        })}
      </div>
    </main>
  );
}
