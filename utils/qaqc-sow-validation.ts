export type SowIssueType =
  | "SOW Status Mismatch"
  | "Missing from SOW"
  | "Completed SOW Without Records"
  | "Pending SOW Task (No Record)"
  | "Missing QID / SOW Info";

export interface SowValidationIssue {
  id: string;
  issueType: SowIssueType;
  componentId: number | null;
  componentQid: string;
  inspectionCode: string;
  inspectionName: string;
  sowItemId: number | null;
  sowStatus: string;
  sowCount: number;
  sowLastDate: string | null;
  expectedStatus: string;
  actualCount: number;
  actualLastDate: string | null;
  details: string;
  sowItem?: any;
  matchedRecords: any[];
  componentInfo?: any;
}

export function computeEffectiveInspectionStatus(records: any[]): "pending" | "completed" | "incomplete" {
  if (!records || records.length === 0) return "pending";
  const hasIncomplete = records.some(
    (r) => String(r.status || "").toUpperCase() === "INCOMPLETE"
  );
  return hasIncomplete ? "incomplete" : "completed";
}

export function getLatestInspectionDate(records: any[]): string | null {
  if (!records || records.length === 0) return null;
  const dates = records
    .map((r) => (r.inspection_date ? String(r.inspection_date).slice(0, 10) : ""))
    .filter(Boolean)
    .sort((a, b) => b.localeCompare(a));
  return dates[0] || null;
}

export function validateSowAndTasks(params: {
  sowItems: any[];
  records: any[];
  components: any[];
  reportNo?: string;
}): SowValidationIssue[] {
  const { sowItems, records, components, reportNo } = params;
  const issues: SowValidationIssue[] = [];

  const compMap = new Map<number, any>();
  (components || []).forEach((c) => {
    if (c.id !== undefined && c.id !== null) compMap.set(Number(c.id), c);
  });

  // Scope SOW items to the selected reportNo (if report_number is set on items)
  const scopedSowItems = (sowItems || []).filter((item) => {
    if (!reportNo || !item.report_number) return true;
    return String(item.report_number).trim() === String(reportNo).trim();
  });

  // Group inspection records by component_id + inspection_type_code (uppercased)
  const recsByKey = new Map<string, any[]>();
  (records || []).forEach((r) => {
    const cId = Number(r.component_id || 0);
    const code = String(r.inspection_type_code || "").trim().toUpperCase();
    const key = `${cId}::${code}`;
    if (!recsByKey.has(key)) recsByKey.set(key, []);
    recsByKey.get(key)!.push(r);
  });

  const matchedRecordKeys = new Set<string>();

  // 1. Check every SOW item against actual inspection records & component master
  for (const item of scopedSowItems) {
    const cId = Number(item.component_id || 0);
    const code = String(item.inspection_code || "").trim().toUpperCase();
    const key = `${cId}::${code}`;
    matchedRecordKeys.add(key);

    const matched = recsByKey.get(key) || [];
    const comp = compMap.get(cId) || null;
    const resolvedQid =
      String(item.component_qid || comp?.q_id || "").trim() || `Comp #${cId}`;
    const sowStatus = String(item.status || "pending").trim().toLowerCase();
    const sowCount = Number(item.inspection_count || 0);
    const actualCount = matched.length;
    const expectedStatus = computeEffectiveInspectionStatus(matched);
    const actualLastDate = getLatestInspectionDate(matched);
    const normalizedSowLastDate = item.last_inspection_date
      ? String(item.last_inspection_date).slice(0, 10)
      : null;

    // 1a. Missing QID / SOW Info (blank component_qid or missing status or deleted component)
    if (!item.component_qid || String(item.component_qid).trim() === "" || !item.status) {
      issues.push({
        id: `sow-info-${item.id}`,
        issueType: "Missing QID / SOW Info",
        componentId: cId || null,
        componentQid: resolvedQid,
        inspectionCode: code,
        inspectionName: item.inspection_name || code,
        sowItemId: item.id,
        sowStatus: item.status || "(Blank)",
        sowCount,
        sowLastDate: item.last_inspection_date || null,
        expectedStatus,
        actualCount,
        actualLastDate,
        details: !item.component_qid
          ? `SOW item #${item.id} (${code}) is missing component QID.${comp?.q_id ? ` Master component QID is "${comp.q_id}".` : ""}`
          : `SOW item #${item.id} (${resolvedQid} • ${code}) is missing a SOW status.`,
        sowItem: item,
        matchedRecords: matched,
        componentInfo: comp,
      });
      continue;
    }

    // 1b. SOW has 0 inspection records
    if (actualCount === 0) {
      if (sowStatus !== "pending" || sowCount > 0) {
        issues.push({
          id: `sow-norec-marked-${item.id}`,
          issueType: "Completed SOW Without Records",
          componentId: cId || null,
          componentQid: resolvedQid,
          inspectionCode: code,
          inspectionName: item.inspection_name || code,
          sowItemId: item.id,
          sowStatus,
          sowCount,
          sowLastDate: item.last_inspection_date || null,
          expectedStatus: "pending",
          actualCount: 0,
          actualLastDate: null,
          details: `SOW shows status "${sowStatus}" (count: ${sowCount}), but 0 inspection records exist for ${resolvedQid} (${code}).`,
          sowItem: item,
          matchedRecords: [],
          componentInfo: comp,
        });
      } else {
        issues.push({
          id: `sow-pending-${item.id}`,
          issueType: "Pending SOW Task (No Record)",
          componentId: cId || null,
          componentQid: resolvedQid,
          inspectionCode: code,
          inspectionName: item.inspection_name || code,
          sowItemId: item.id,
          sowStatus,
          sowCount,
          sowLastDate: item.last_inspection_date || null,
          expectedStatus: "pending",
          actualCount: 0,
          actualLastDate: null,
          details: `Assigned SOW task ${resolvedQid} (${code}) is still "pending" with no inspection record recorded yet.`,
          sowItem: item,
          matchedRecords: [],
          componentInfo: comp,
        });
      }
      continue;
    }

    // 1c. Inspection records exist -> verify SOW status & count match
    const statusMismatch = sowStatus !== expectedStatus;
    const countMismatch = sowCount !== actualCount;
    const dateMismatch = Boolean(actualLastDate && normalizedSowLastDate !== actualLastDate);

    if (statusMismatch || countMismatch || dateMismatch) {
      const reasons: string[] = [];
      if (statusMismatch) {
        reasons.push(`SOW status is "${sowStatus}" but inspection records indicate "${expectedStatus}"`);
      }
      if (countMismatch) {
        reasons.push(`SOW count is ${sowCount} vs ${actualCount} actual record(s)`);
      }
      if (dateMismatch) {
        reasons.push(`last date is ${normalizedSowLastDate || "blank"} vs ${actualLastDate}`);
      }

      issues.push({
        id: `sow-mismatch-${item.id}`,
        issueType: "SOW Status Mismatch",
        componentId: cId || null,
        componentQid: resolvedQid,
        inspectionCode: code,
        inspectionName: item.inspection_name || code,
        sowItemId: item.id,
        sowStatus,
        sowCount,
        sowLastDate: normalizedSowLastDate,
        expectedStatus,
        actualCount,
        actualLastDate,
        details: `${reasons.join("; ")}.`,
        sowItem: item,
        matchedRecords: matched,
        componentInfo: comp,
      });
    }
  }

  // 2. Check for Inspection Records that have NO corresponding SOW item
  recsByKey.forEach((matched, key) => {
    if (matchedRecordKeys.has(key)) return;
    const sample = matched[0];
    const cId = Number(sample.component_id || 0);
    const code = String(sample.inspection_type_code || "").trim().toUpperCase();
    const comp = compMap.get(cId) || (Array.isArray(sample.component) ? sample.component[0] : sample.component) || null;
    const qid = comp?.q_id || `Comp #${cId}`;
    const expectedStatus = computeEffectiveInspectionStatus(matched);
    const actualLastDate = getLatestInspectionDate(matched);

    issues.push({
      id: `sow-missing-item-${cId}-${code}`,
      issueType: "Missing from SOW",
      componentId: cId || null,
      componentQid: qid,
      inspectionCode: code,
      inspectionName: sample.inspection_type?.name || code,
      sowItemId: null,
      sowStatus: "Not in SOW",
      sowCount: 0,
      sowLastDate: null,
      expectedStatus,
      actualCount: matched.length,
      actualLastDate,
      details: `${matched.length} inspection record(s) (${expectedStatus}) exist for ${qid} (${code}), but this task is not registered in the SOW.`,
      sowItem: null,
      matchedRecords: matched,
      componentInfo: comp,
    });
  });

  return issues;
}
