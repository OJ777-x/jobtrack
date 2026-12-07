import { todayKey, daysFromNowKey } from "./time";

export type ComplianceStatus = "green" | "amber" | "red";

const AMBER_WINDOW_DAYS = 30;

// A single approved certificate's status, based purely on its expiry date.
// No expiry date at all (e.g. a permanent right-to-work document) is green.
export function certificateStatus(expiryDate: string | null): ComplianceStatus {
  if (!expiryDate) return "green";
  const today = todayKey();
  if (expiryDate < today) return "red";
  if (expiryDate <= daysFromNowKey(AMBER_WINDOW_DAYS)) return "amber";
  return "green";
}

// Worst-of across a set of statuses — used both for "a worker's overall
// status" and "does this worker satisfy everything a job requires".
export function worstStatus(statuses: ComplianceStatus[]): ComplianceStatus {
  if (statuses.includes("red")) return "red";
  if (statuses.includes("amber")) return "amber";
  return "green";
}

export const STATUS_LABEL: Record<ComplianceStatus, string> = {
  green: "All valid",
  amber: "Expiring soon",
  red: "Expired or missing",
};

export const STATUS_DOT_CLASS: Record<ComplianceStatus, string> = {
  green: "bg-emerald-500",
  amber: "bg-amber-500",
  red: "bg-red-500",
};

export const STATUS_BADGE_CLASS: Record<ComplianceStatus, string> = {
  green: "bg-emerald-100 text-emerald-800",
  amber: "bg-amber-100 text-amber-800",
  red: "bg-red-100 text-red-700",
};

export type CertRecordForStatus = {
  certificate_type_id: string;
  status: "pending" | "approved" | "rejected";
  expiry_date: string | null;
  created_at: string;
};

export type CertTypeForStatus = { id: string; category: string };

// Works out one person's status per certificate type, from their full
// history (any status, not just approved). A training certificate nobody's
// ever submitted for this person isn't "missing" — it's "not applicable" —
// so it returns null and gets left out of their overall score entirely.
// Only "right to work" and "driving licence" are universal (apply to
// everyone regardless of history); genuinely missing-when-relevant is red.
export function computePersonCertStatuses(
  types: CertTypeForStatus[],
  records: CertRecordForStatus[]
): Map<string, ComplianceStatus | null> {
  const byType = new Map<string, CertRecordForStatus[]>();
  for (const r of records) {
    const list = byType.get(r.certificate_type_id) ?? [];
    list.push(r);
    byType.set(r.certificate_type_id, list);
  }

  const result = new Map<string, ComplianceStatus | null>();
  for (const t of types) {
    const recs = byType.get(t.id) ?? [];
    const isUniversal = t.category === "right_to_work" || t.category === "driving_licence";

    if (recs.length === 0 && !isUniversal) {
      result.set(t.id, null); // not applicable — never touched, not a universal requirement
      continue;
    }

    const mostRecentApproved = recs
      .filter((r) => r.status === "approved")
      .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];

    if (mostRecentApproved) {
      result.set(t.id, certificateStatus(mostRecentApproved.expiry_date));
    } else if (recs.some((r) => r.status === "pending")) {
      result.set(t.id, "amber"); // submitted, awaiting review
    } else {
      result.set(t.id, "red"); // universal-and-missing, or only ever rejected
    }
  }
  return result;
}

export function overallFromStatusMap(statuses: Map<string, ComplianceStatus | null>): ComplianceStatus {
  const relevant = Array.from(statuses.values()).filter((s): s is ComplianceStatus => s !== null);
  return worstStatus(relevant);
}
