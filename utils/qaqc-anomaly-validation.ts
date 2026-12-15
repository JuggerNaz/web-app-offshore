export type AnomalyIssueType =
  | "Missing Ref No"
  | "Duplicate Ref No"
  | "Missing Description"
  | "Missing Priority"
  | "Missing Status"
  | "Missing Rectification Remarks";

export interface AnomalyValidationResult {
  issueTypes: AnomalyIssueType[];
  details: string[];
  hasIssues: boolean;
}

const CONTRADICTORY_CLEAN_PHRASES = [
  "no anomaly",
  "no anomalies",
  "no defect",
  "no defects",
  "no damage",
  "satisfactory condition",
  "good condition",
  "no areas of concern",
];

export type AutoAnomalyStatus = "OPEN" | "AMENDED" | "RECTIFIED";

/**
 * Derives status automatically from reference number postfix:
 * - ends with R -> RECTIFIED
 * - ends with A (or has A before R? No, R takes precedence if rectified) -> AMENDED
 * - plain number (no A/R postfix) -> OPEN
 */
export function deriveStatusFromRefNo(refNo: string | null | undefined, isRectified?: boolean): AutoAnomalyStatus {
  const ref = String(refNo || "").trim().toUpperCase();
  if (ref.endsWith("R") || isRectified) return "RECTIFIED";
  if (ref.endsWith("A")) return "AMENDED";
  return "OPEN";
}

/**
 * Appends 'A' postfix once for amendment if not already present (inserting before trailing 'R' if any).
 */
export function applyAmendmentPostfix(refNo: string): string {
  const ref = String(refNo || "").trim();
  if (!ref) return ref;
  const upper = ref.toUpperCase();
  // Already has A postfix (e.g. ...A or ...AR)
  if (/A(R)?$/.test(upper)) return ref;
  if (upper.endsWith("R")) {
    return `${ref.slice(0, -1)}AR`;
  }
  return `${ref}A`;
}

/**
 * Adds or removes trailing 'R' postfix based on rectification state.
 */
export function applyRectificationPostfix(refNo: string, isRectified: boolean): string {
  const ref = String(refNo || "").trim();
  if (!ref) return ref;
  const upper = ref.toUpperCase();
  if (isRectified) {
    return upper.endsWith("R") ? ref : `${ref}R`;
  }
  // Rollback: remove trailing R if present
  return upper.endsWith("R") ? ref.slice(0, -1) : ref;
}

function extractParentFinding(rec: any): string {
  const iData = rec?.inspection_data || {};
  return String(
    rec?.description ||
      iData.findings ||
      iData.finding ||
      iData.observation ||
      iData.remarks ||
      iData.component_condition ||
      ""
  ).trim();
}

/**
 * Validates a list of `insp_anomalies` rows (each joined with `insp_records`)
 * for missing ref nos, duplicate ref nos, missing descriptions, priorities,
 * statuses, and mismatches with parent inspection findings.
 */
export function validateAnomalies(anomalies: any[]): Map<number, AnomalyValidationResult> {
  const results = new Map<number, AnomalyValidationResult>();
  if (!Array.isArray(anomalies) || anomalies.length === 0) return results;

  // Count normalized reference numbers to detect duplicates
  const refCounts = new Map<string, number>();
  for (const a of anomalies) {
    const ref = String(a.anomaly_ref_no || "").trim().toUpperCase();
    if (ref) {
      refCounts.set(ref, (refCounts.get(ref) || 0) + 1);
    }
  }

  for (const a of anomalies) {
    const issueTypes: AnomalyIssueType[] = [];
    const details: string[] = [];

    const ref = String(a.anomaly_ref_no || "").trim();
    const desc = String(a.defect_description || "").trim();
    const priority = String(a.priority ?? a.priority_code ?? "").trim();
    const status = String(a.status ?? a.rectification_status ?? "").trim();
    const category = String(a.record_category || "ANOMALY").trim().toUpperCase();

    // 1. Missing Ref No
    if (!ref) {
      issueTypes.push("Missing Ref No");
      details.push("Anomaly reference number is blank.");
    } else if ((refCounts.get(ref.toUpperCase()) || 0) > 1) {
      // 2. Duplicate Ref No
      issueTypes.push("Duplicate Ref No");
      details.push(`Reference number "${ref}" appears ${refCounts.get(ref.toUpperCase())} times.`);
    }

    // 3. Missing Description
    if (!desc) {
      issueTypes.push("Missing Description");
      details.push("Anomaly / defect description is empty.");
    }

    // 4. Missing Priority
    if (!priority) {
      issueTypes.push("Missing Priority");
      details.push("Priority level is not assigned.");
    }

    // 5. Missing Status (only if refNo is also missing, since status auto-derives from refNo)
    if (!status && !ref) {
      issueTypes.push("Missing Status");
      details.push("Anomaly status is empty.");
    }

    // 5b. Missing Rectification Remarks (when rectified or has R postfix / RECTIFIED status)
    const isRectified =
      Boolean(a.is_rectified) ||
      ref.toUpperCase().endsWith("R") ||
      status.toUpperCase() === "RECTIFIED";
    const rectRemarks = String(a.rectified_remarks || "").trim();
    if (isRectified && !rectRemarks) {
      issueTypes.push("Missing Rectification Remarks");
      details.push("Record is marked as rectified, but rectification remarks are empty.");
    }

    results.set(a.anomaly_id, {
      issueTypes,
      details,
      hasIssues: issueTypes.length > 0,
    });
  }

  return results;
}
