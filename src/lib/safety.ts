import { certificateStatus, worstStatus, type ComplianceStatus } from "./compliance";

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

export type FleetAssetType = "vehicle" | "equipment";

export type FleetAssetForStatus = {
  asset_type: FleetAssetType;
  mot_due: string | null;
  service_due: string | null;
  insurance_due: string | null;
  tax_due: string | null;
  inspection_due: string | null;
};

// Which due dates matter depends on the asset type — a drill has no MOT,
// a van's PAT/inspection date is optional. Each date's own green/amber/red
// is worked out with the exact same rule as a certificate's expiry
// (see lib/compliance.ts's certificateStatus) — a blank date counts as
// fine until someone sets it, same as a certificate with no expiry.
export function fleetAssetDueDates(asset: FleetAssetForStatus): { label: string; date: string | null }[] {
  if (asset.asset_type === "vehicle") {
    return [
      { label: "MOT", date: asset.mot_due },
      { label: "Service", date: asset.service_due },
      { label: "Insurance", date: asset.insurance_due },
      { label: "Tax", date: asset.tax_due },
    ];
  }
  return [{ label: "Inspection / PAT test", date: asset.inspection_due }];
}

export function fleetAssetStatus(asset: FleetAssetForStatus): ComplianceStatus {
  return worstStatus(fleetAssetDueDates(asset).map((d) => certificateStatus(d.date)));
}
