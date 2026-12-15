import { resolveInspectionSchemaFields } from "@/utils/qaqc-required-fields";

export type DuplicateIssueCategory =
  | "Duplicate Record"
  | "Duplicate Anomaly"
  | "Data / Attachment Inconsistency";

export interface DuplicateInconsistentGroup {
  id: string;
  componentId: number | string;
  componentQid: string;
  category: DuplicateIssueCategory;
  title: string;
  details: string;
  records: any[];
  anomalies: any[];
  attachmentCount: number;
  rovJobId?: number | null;
  diveJobId?: number | null;
}

function extractFinding(rec: any): string {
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

function normalizeText(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

const EXCLUDED_COMPARE_KEYS = new Set([
  "dive_no",
  "dive_id",
  "dive_job_id",
  "deployment_no",
  "rov_job_id",
  "tape_no",
  "tape_id",
  "chapter_no",
  "chapter",
  "counter",
  "tape_count_no",
  "inspection_date",
  "inspection_time",
  "insp_id",
  "inspno",
  "comp_id",
  "component_id",
  "str_id",
  "structure_id",
  "fields",
  "component_overrides",
  "meta_timecode",
]);

function normalizeFieldValue(val: any): any {
  if (val === null || val === undefined || val === "") return "";
  if (typeof val === "string") return val.trim().toLowerCase();
  if (Array.isArray(val)) return val.map(normalizeFieldValue);
  if (typeof val === "object") {
    const out: Record<string, any> = {};
    Object.keys(val)
      .sort()
      .forEach((k) => {
        out[k] = normalizeFieldValue(val[k]);
      });
    return out;
  }
  return val;
}

function buildInspectionFieldSignature(rec: any, compCode?: string): string {
  const iData = rec?.inspection_data || {};
  const typeObj = Array.isArray(rec?.inspection_type) ? rec.inspection_type[0] : rec?.inspection_type;
  const schemaFields = resolveInspectionSchemaFields(typeObj, iData, compCode);

  const payload: Record<string, any> = {};

  // 1. Include all schema fields (including component_overrides)
  schemaFields.forEach((f: any) => {
    const key = f?.name;
    if (!key || EXCLUDED_COMPARE_KEYS.has(key)) return;
    payload[key] = normalizeFieldValue(iData[key] ?? iData[f.label]);
  });

  // 2. Also include ALL other recorded keys in inspection_data (e.g. elevations, depth, remarks, etc.)
  Object.keys(iData)
    .sort()
    .forEach((k) => {
      if (EXCLUDED_COMPARE_KEYS.has(k) || k.endsWith("_unit") || k in payload) return;
      const normVal = normalizeFieldValue(iData[k]);
      if (normVal !== "") {
        payload[k] = normVal;
      }
    });

  payload.__findings = normalizeText(extractFinding(rec));
  return JSON.stringify(payload);
}

/**
 * Analyzes inspection records, anomalies, and attachments for a report
 * and detects per-component duplicates and data/attachment inconsistencies.
 */
export function detectDuplicatesAndInconsistencies(
  records: any[],
  anomalies: any[],
  attachments: any[]
): DuplicateInconsistentGroup[] {
  const groups: DuplicateInconsistentGroup[] = [];
  if (!Array.isArray(records) || records.length === 0) return groups;

  // Index attachments by source_type + source_id
  const inspAttachmentCount = new Map<string, number>();
  const anomAttachmentCount = new Map<string, number>();

  for (const att of attachments || []) {
    const type = String(att.source_type || "").toUpperCase();
    const sid = String(att.source_id || "");
    if (!sid) continue;
    if (type === "INSPECTION") {
      inspAttachmentCount.set(sid, (inspAttachmentCount.get(sid) || 0) + 1);
    } else if (type === "ANOMALY") {
      anomAttachmentCount.set(sid, (anomAttachmentCount.get(sid) || 0) + 1);
    }
  }

  // Group records by component
  const recsByComp = new Map<string, any[]>();
  for (const rec of records) {
    const compObj = Array.isArray(rec.component) ? rec.component[0] : rec.component;
    const compKey = String(rec.component_id || compObj?.q_id || `rec-${rec.insp_id}`);
    if (!recsByComp.has(compKey)) recsByComp.set(compKey, []);
    recsByComp.get(compKey)!.push(rec);
  }

  // Group anomalies by component (via parent record's component_id)
  const recById = new Map<string, any>();
  for (const rec of records) recById.set(String(rec.insp_id), rec);

  const anomsByComp = new Map<string, any[]>();
  for (const anom of anomalies || []) {
    const parent = recById.get(String(anom.inspection_id)) || (Array.isArray(anom.insp_records) ? anom.insp_records[0] : anom.insp_records);
    const compKey = String(parent?.component_id || parent?.component?.q_id || "");
    if (!compKey) continue;
    if (!anomsByComp.has(compKey)) anomsByComp.set(compKey, []);
    anomsByComp.get(compKey)!.push(anom);
  }

  // Evaluate each component
  recsByComp.forEach((compRecs, compKey) => {
    const firstComp = Array.isArray(compRecs[0]?.component) ? compRecs[0].component[0] : compRecs[0]?.component;
    const compQid = firstComp?.q_id || firstComp?.id_no || `COMP #${compKey}`;
    const compAnoms = anomsByComp.get(compKey) || [];

    const totalCompAttachments =
      compRecs.reduce((acc, r) => acc + (inspAttachmentCount.get(String(r.insp_id)) || 0), 0) +
      compAnoms.reduce((acc, a) => acc + (anomAttachmentCount.get(String(a.anomaly_id)) || 0), 0);

    // 1. Duplicate Inspection Records (same component + same inspection_type + same mode + identical field values excluding dive/tape/chapter)
    const byTypeModeValues = new Map<string, any[]>();
    for (const r of compRecs) {
      const typeObj = Array.isArray(r.inspection_type) ? r.inspection_type[0] : r.inspection_type;
      const typeKey = String(r.inspection_type_id || typeObj?.code || r.inspection_type_code || "UNK");
      const modeKey = r.rov_job_id ? "ROV" : r.dive_job_id ? "DIVING" : "NA";
      const fieldSig = buildInspectionFieldSignature(r, firstComp?.code);
      const k = `${typeKey}::${modeKey}::${fieldSig}`;
      if (!byTypeModeValues.has(k)) byTypeModeValues.set(k, []);
      byTypeModeValues.get(k)!.push(r);
    }

    let dupIndex = 0;
    byTypeModeValues.forEach((dupRecs) => {
      if (dupRecs.length > 1) {
        dupIndex++;
        const typeObj = Array.isArray(dupRecs[0].inspection_type) ? dupRecs[0].inspection_type[0] : dupRecs[0].inspection_type;
        const typeName = typeObj?.name || typeObj?.code || dupRecs[0].inspection_type_code || "Inspection";
        groups.push({
          id: `dup-rec-${compKey}-${dupIndex}`,
          componentId: compKey,
          componentQid: compQid,
          category: "Duplicate Record",
          title: `${dupRecs.length}x identical ${typeName} records`,
          details: `Component ${compQid} has ${dupRecs.length} ${typeName} records with identical inspection field values (excluding Dive/Tape/Chapter).`,
          records: dupRecs,
          anomalies: [],
          attachmentCount: totalCompAttachments,
          rovJobId: dupRecs[0].rov_job_id,
          diveJobId: dupRecs[0].dive_job_id,
        });
      }
    });

    // 2. Duplicate Anomaly Entries on same component
    if (compAnoms.length > 1) {
      const byAnomSig = new Map<string, any[]>();
      for (const a of compAnoms) {
        const descNorm = normalizeText(String(a.defect_description || ""));
        const sig = descNorm.length >= 6
          ? `desc:${descNorm}`
          : `type:${String(a.defect_category_code || "")}:${String(a.defect_type_code || "")}`;
        if (sig === "type::") continue;
        if (!byAnomSig.has(sig)) byAnomSig.set(sig, []);
        byAnomSig.get(sig)!.push(a);
      }

      byAnomSig.forEach((dupAnoms, sig) => {
        if (dupAnoms.length > 1) {
          groups.push({
            id: `dup-anom-${compKey}-${sig.slice(0, 24)}`,
            componentId: compKey,
            componentQid: compQid,
            category: "Duplicate Anomaly",
            title: `${dupAnoms.length} duplicate anomaly entries`,
            details: `Component ${compQid} has ${dupAnoms.length} matching anomaly entries (${dupAnoms.map((a) => a.anomaly_ref_no || `#${a.anomaly_id}`).join(", ")}).`,
            records: compRecs.filter((r) => dupAnoms.some((a) => String(a.inspection_id) === String(r.insp_id))),
            anomalies: dupAnoms,
            attachmentCount: totalCompAttachments,
            rovJobId: compRecs[0].rov_job_id,
            diveJobId: compRecs[0].dive_job_id,
          });
        }
      });
    }

    // 4. Data & Attachment Inconsistencies for same component
    // 4a. Anomaly flagged on record, but 0 attachments on that record & its anomalies
    const anomRecsWithoutMedia = compRecs.filter((r) => {
      if (!r.has_anomaly) return false;
      const rAtts = inspAttachmentCount.get(String(r.insp_id)) || 0;
      const linkedAnomAtts = compAnoms
        .filter((a) => String(a.inspection_id) === String(r.insp_id))
        .reduce((acc, a) => acc + (anomAttachmentCount.get(String(a.anomaly_id)) || 0), 0);
      return rAtts + linkedAnomAtts === 0;
    });

    if (anomRecsWithoutMedia.length > 0) {
      groups.push({
        id: `incon-anom-media-${compKey}`,
        componentId: compKey,
        componentQid: compQid,
        category: "Data / Attachment Inconsistency",
        title: `Anomaly flagged with 0 attachments`,
        details: `${anomRecsWithoutMedia.length} anomaly-flagged inspection record(s) on ${compQid} have no supporting photo/video attachments.`,
        records: anomRecsWithoutMedia,
        anomalies: compAnoms,
        attachmentCount: 0,
        rovJobId: anomRecsWithoutMedia[0].rov_job_id,
        diveJobId: anomRecsWithoutMedia[0].dive_job_id,
      });
    }

    // 4b. Conflicting CP readings (> 200 mV spread) on the same component
    const cpValues: Array<{ rec: any; val: number }> = [];
    for (const r of compRecs) {
      const iData = r.inspection_data || {};
      const rawCp = iData.cp_rdg ?? iData.cp_reading ?? iData["CP Rdg (mV)"] ?? iData.cp_reading_mv;
      if (rawCp !== undefined && rawCp !== null && rawCp !== "") {
        const num = parseFloat(String(rawCp));
        if (!isNaN(num)) cpValues.push({ rec: r, val: num });
      }
    }
    if (cpValues.length > 1) {
      const minCp = Math.min(...cpValues.map((c) => c.val));
      const maxCp = Math.max(...cpValues.map((c) => c.val));
      if (maxCp - minCp > 200) {
        groups.push({
          id: `incon-cp-spread-${compKey}`,
          componentId: compKey,
          componentQid: compQid,
          category: "Data / Attachment Inconsistency",
          title: `Conflicting CP readings (${minCp} to ${maxCp} mV)`,
          details: `CP readings on ${compQid} vary by ${Math.round(maxCp - minCp)} mV across ${cpValues.length} inspection records.`,
          records: cpValues.map((c) => c.rec),
          anomalies: [],
          attachmentCount: totalCompAttachments,
          rovJobId: cpValues[0].rec.rov_job_id,
          diveJobId: cpValues[0].rec.dive_job_id,
        });
      }
    }
  });

  return groups;
}
