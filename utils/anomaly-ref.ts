export type AnomalyRecordCategory = "ANOMALY" | "FINDING";

/**
 * Removes all whitespace from an anomaly / finding reference number.
 * e.g. "2026 / BODP-A / A-013" -> "2026/BODP-A/A-013"
 */
export function stripRefSpaces(ref: string | null | undefined): string {
  return String(ref ?? "").replace(/\s+/g, "");
}

/**
 * Builds a canonical space-free anomaly / finding reference number.
 * e.g. "2026/BODP-A/A-013" or "2026/BODP-A/A-013R"
 */
export function buildAnomalyRefNo(params: {
  year?: number | string;
  structureLabel?: string | null;
  prefix: "A" | "F";
  seq: number;
  isRectified?: boolean;
}): string {
  const year = String(params.year ?? new Date().getFullYear()).trim();
  const cleanStruct = stripRefSpaces(params.structureLabel || "REF") || "REF";
  const seqStr = Math.max(1, Math.floor(params.seq)).toString().padStart(3, "0");
  const base = `${year}/${cleanStruct}/${params.prefix}-${seqStr}`;
  return params.isRectified ? `${base}R` : base;
}

/**
 * Normalizes a reference number for duplicate/sequence comparison:
 * removes all spaces, uppercases, and strips trailing status postfix (A/R)
 * after the digits (e.g. "2026 / BODP-A / A-013R" -> "2026/BODP-A/A-013").
 */
export function normalizeBaseRefKey(ref: string | null | undefined): string {
  const compact = stripRefSpaces(ref).toUpperCase();
  if (!compact) return "";
  const match = compact.match(/^(.*?[AF]-\d+)[AR]?$/);
  if (match) return match[1];
  return compact.replace(/[AR]$/, "");
}

/**
 * Determines whether a row belongs to ANOMALY or FINDING,
 * supporting both legacy spaced ("/ A-", "/ F-") and new space-free ("/A-", "/F-") formats.
 */
export function resolveAnomalyCategory(row: {
  record_category?: string | null;
  anomaly_ref_no?: string | null;
}): AnomalyRecordCategory {
  const cat = String(row.record_category || "").toUpperCase();
  if (cat === "FINDING") return "FINDING";
  if (cat === "ANOMALY") return "ANOMALY";
  const compact = stripRefSpaces(row.anomaly_ref_no).toUpperCase();
  if (/(?:^|\/|-)F-\d+/.test(compact) || /\d+FR?$/.test(compact)) {
    return "FINDING";
  }
  return "ANOMALY";
}

/**
 * Extracts the numeric sequence from a reference string for a given prefix ("A" or "F"),
 * falling back to 0 if not found.
 */
export function extractSeqFromRef(
  ref: string | null | undefined,
  prefix: "A" | "F"
): number {
  const compact = stripRefSpaces(ref).toUpperCase();
  if (!compact) return 0;
  const regex = new RegExp(`(?:^|/|-)${prefix}-(\\d+)`);
  const match = compact.match(regex);
  if (!match) return 0;
  const num = parseInt(match[1], 10);
  return Number.isFinite(num) && num > 0 ? num : 0;
}

/**
 * Computes the highest existing sequence number for a category across all rows,
 * considering both the numeric sequence_no column and the number parsed from anomaly_ref_no.
 */
export function getMaxSequenceForCategory(
  rows: Array<{
    sequence_no?: number | null;
    anomaly_ref_no?: string | null;
    record_category?: string | null;
  }>,
  category: AnomalyRecordCategory
): number {
  const prefix: "A" | "F" = category === "FINDING" ? "F" : "A";
  let maxSeq = 0;

  for (const row of rows) {
    if (resolveAnomalyCategory(row) !== category) continue;
    const dbSeq = Number(row.sequence_no) || 0;
    const refSeq = extractSeqFromRef(row.anomaly_ref_no, prefix);
    const candidate = Math.max(dbSeq, refSeq);
    if (candidate > maxSeq) maxSeq = candidate;
  }

  return maxSeq;
}

/**
 * Resolves a unique, space-free anomaly/finding reference number against existing rows.
 * If preferredRef is empty or collides with any existing row, it auto-increments to maxSeq + 1
 * and returns `autoCorrected: true`.
 */
export function resolveUniqueAnomalyRef(params: {
  existingRows: Array<{
    anomaly_id?: number;
    inspection_id?: number;
    sequence_no?: number | null;
    anomaly_ref_no?: string | null;
    record_category?: string | null;
  }>;
  preferredRef?: string | null;
  category: AnomalyRecordCategory;
  year?: number | string;
  structureLabel?: string | null;
  isRectified?: boolean;
  excludeAnomalyId?: number | null;
  excludeInspectionId?: number | null;
}): {
  referenceNo: string;
  sequenceNo: number;
  autoCorrected: boolean;
} {
  const prefix: "A" | "F" = params.category === "FINDING" ? "F" : "A";
  const otherRows = params.existingRows.filter((r) => {
    if (
      params.excludeAnomalyId != null &&
      Number(r.anomaly_id) === Number(params.excludeAnomalyId)
    ) {
      return false;
    }
    if (
      params.excludeInspectionId != null &&
      Number(r.inspection_id) === Number(params.excludeInspectionId)
    ) {
      return false;
    }
    return true;
  });

  const takenKeys = new Set<string>();
  const takenExact = new Set<string>();
  for (const r of otherRows) {
    const compact = stripRefSpaces(r.anomaly_ref_no).toUpperCase();
    if (compact) takenExact.add(compact);
    const baseKey = normalizeBaseRefKey(r.anomaly_ref_no);
    if (baseKey) takenKeys.add(baseKey);
  }

  const maxSeq = getMaxSequenceForCategory(otherRows, params.category);
  const cleanedPreferred = stripRefSpaces(params.preferredRef);
  const preferredBaseKey = normalizeBaseRefKey(cleanedPreferred);
  const preferredExact = cleanedPreferred.toUpperCase();

  const hasPreferred = cleanedPreferred.length > 0;
  const preferredMatchesCategory = hasPreferred
    ? resolveAnomalyCategory({
        record_category: null,
        anomaly_ref_no: cleanedPreferred,
      }) === params.category
    : false;
  const isPreferredDuplicate =
    hasPreferred &&
    (takenExact.has(preferredExact) ||
      (preferredBaseKey.length > 0 && takenKeys.has(preferredBaseKey)));

  if (hasPreferred && preferredMatchesCategory && !isPreferredDuplicate) {
    const preferredSeq = extractSeqFromRef(cleanedPreferred, prefix);
    return {
      referenceNo: cleanedPreferred,
      sequenceNo: preferredSeq > 0 ? preferredSeq : maxSeq + 1,
      autoCorrected: false,
    };
  }

  let nextSeq = maxSeq + 1;
  let candidate = buildAnomalyRefNo({
    year: params.year,
    structureLabel: params.structureLabel,
    prefix,
    seq: nextSeq,
    isRectified: params.isRectified,
  });

  // Extra safety loop in case of non-contiguous or oddly formatted existing refs
  while (
    takenExact.has(candidate.toUpperCase()) ||
    takenKeys.has(normalizeBaseRefKey(candidate))
  ) {
    nextSeq += 1;
    candidate = buildAnomalyRefNo({
      year: params.year,
      structureLabel: params.structureLabel,
      prefix,
      seq: nextSeq,
      isRectified: params.isRectified,
    });
  }

  return {
    referenceNo: candidate,
    sequenceNo: nextSeq,
    autoCorrected: isPreferredDuplicate || (hasPreferred && !preferredMatchesCategory),
  };
}
