export type QuestionType = "yes_no" | "text" | "photo" | "signature";

export const QUESTION_TYPE_LABEL: Record<QuestionType, string> = {
  yes_no: "Yes / No",
  text: "Short text",
  photo: "Photo",
  signature: "Signature",
};

// A yes_no question fails when its answer matches the question's configured
// fail_value (almost always "no" — e.g. "Is the ladder free of damage?").
// Other question types never auto-fail; a missing required answer is caught
// at submit time, not treated as a safety fail here.
export function isFailingAnswer(
  questionType: QuestionType,
  failValue: string | null,
  answerYesNo: string | null
): boolean {
  if (questionType !== "yes_no") return false;
  if (!failValue || !answerYesNo) return false;
  return answerYesNo === failValue;
}

export type OpenResolvedStatus = "open" | "resolved";

export const STATUS_BADGE_CLASS: Record<OpenResolvedStatus, string> = {
  open: "bg-red-100 text-red-700",
  resolved: "bg-emerald-100 text-emerald-800",
};

export const STATUS_LABEL: Record<OpenResolvedStatus, string> = {
  open: "Open",
  resolved: "Resolved",
};

export type ReportType = "near_miss" | "incident";

export const REPORT_TYPE_LABEL: Record<ReportType, string> = {
  near_miss: "Near miss",
  incident: "Incident",
};

export const REPORT_TYPE_BADGE_CLASS: Record<ReportType, string> = {
  near_miss: "bg-amber-100 text-amber-800",
  incident: "bg-red-100 text-red-700",
};
