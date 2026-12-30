"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { createClient } from "@/utils/supabase/client";
import { analyzeSentence } from "@/utils/qaqc-spell-grammar";
import { getMissingRequiredFields, isEligibleForRequiredFieldCheck } from "@/utils/qaqc-required-fields";
import { validateAnomalies } from "@/utils/qaqc-anomaly-validation";
import { detectDuplicatesAndInconsistencies } from "@/utils/qaqc-duplicate-inconsistent";
import { validateVideoLogs } from "@/utils/qaqc-video-log";
import { validateDiveMovements } from "@/utils/qaqc-dive-movements";
import { validateSowAndTasks } from "@/utils/qaqc-sow-validation";
import { normalizeExsumSections, validateExecutiveSummary } from "@/utils/qaqc-executive-summary";
import { QaqcCountsMap, QaqcSectionId, stripRecordIds } from "./qaqc-types";

const INITIAL_COUNTS: QaqcCountsMap = {
  spellcheck: null,
  inventory: null,
  attachments: null,
  association: null,
  cp: null,
  findings: null,
  required_fields: null,
  anomalies: null,
  duplicates: null,
  video_logs: null,
  dive_movements: null,
  sow_validation: null,
  seabed: null,
  exsum: null,
};

const REQUIRED_ATTACHMENT_CODES = ["BB", "FD", "BL", "CL", "CG", "CU", "SG", "CF", "FV", "WP", "RG", "GP"];
const SECONDARY_ASSOC_CODES = ["CL", "SW", "WN", "CG", "CGF", "CF"];
const CP_KEYS = ["cp_reading", "cp_rdg", "CP Rdg (mV)", "cp_reading_mv", "cp"];

function getComponentNodes(c: any): { sNode: string; fNode: string } {
  let sNode = "";
  let fNode = "";
  if (c.metadata && typeof c.metadata === "object") {
    sNode = String(c.metadata.s_node ?? c.metadata.start_node ?? "").trim();
    fNode = String(c.metadata.f_node ?? c.metadata.end_node ?? "").trim();
  }
  if (!sNode && c.s_node) sNode = String(c.s_node).trim();
  if (!fNode && c.f_node) fNode = String(c.f_node).trim();
  if ((!sNode || !fNode) && c.id_no) {
    const match = String(c.id_no).match(/^[A-Za-z]+\/([^-/]+)-([^/]+)/);
    if (match) {
      if (!sNode) sNode = match[1].trim();
      if (!fNode) fNode = match[2].trim();
    }
  }
  return {
    sNode: sNode.replace(/^0+/, "") || sNode,
    fNode: fNode.replace(/^0+/, "") || fNode,
  };
}

function getComponentElevations(c: any): { elv1: number | null; elv2: number | null; hasElevations: boolean } {
  let e1 = c.elv_1 ?? c.metadata?.elv_1 ?? c.elevation_1 ?? c.metadata?.elevation_1 ?? c.start_elevation ?? c.metadata?.start_elevation ?? null;
  let e2 = c.elv_2 ?? c.metadata?.elv_2 ?? c.elevation_2 ?? c.metadata?.elevation_2 ?? c.end_elevation ?? c.metadata?.end_elevation ?? null;
  if ((e1 === null || e1 === undefined || e1 === "") && c.metadata?.elevation) {
    const parts = String(c.metadata.elevation).split(/[,-]/);
    if (parts.length === 2) {
      e1 = parts[0].trim();
      e2 = parts[1].trim();
    }
  }
  const num1 = e1 !== null && e1 !== undefined && e1 !== "" && !isNaN(Number(e1)) ? Number(e1) : null;
  const num2 = e2 !== null && e2 !== undefined && e2 !== "" && !isNaN(Number(e2)) ? Number(e2) : null;
  return { elv1: num1, elv2: num2, hasElevations: num1 !== null && num2 !== null };
}

function countInventoryMismatches(platformData: any, activeComps: any[]): number {
  if (!platformData && activeComps.length === 0) return 0;
  const getCode = (c: any) => (c.code || "").toUpperCase().trim();

  const conductorsComps = activeComps.filter((c) => getCode(c) === "CD");
  const internalPilesComps = activeComps.filter((c) => {
    if (getCode(c) !== "PL") return false;
    const { sNode, fNode } = getComponentNodes(c);
    if (sNode && fNode) return sNode === fNode;
    const ptyp = String(c.metadata?.pile_typ || c.metadata?.pile_type || "").toLowerCase();
    return ptyp.includes("int") || ptyp.includes("main");
  });
  const skirtPilesComps = activeComps.filter((c) => {
    if (getCode(c) !== "PL") return false;
    const { sNode, fNode } = getComponentNodes(c);
    if (sNode && fNode) return sNode !== fNode;
    const ptyp = String(c.metadata?.pile_typ || c.metadata?.pile_type || "").toLowerCase();
    return ptyp.includes("skirt") || ptyp.includes("skt");
  });
  const explicitSlots = activeComps.filter((c) => ["SL", "CSL", "SLOT"].includes(getCode(c)));
  const slotComps =
    explicitSlots.length > 0
      ? explicitSlots
      : conductorsComps.filter((c) => c.metadata?.slot || c.metadata?.slot_no || c.metadata?.cslot);
  const blComps = activeComps.filter((c) => getCode(c) === "BL");
  const fdComps = activeComps.filter((c) => getCode(c) === "FD");
  const boatlandingComps = blComps.length > 0 ? blComps : fdComps;

  const risersComps = activeComps.filter((c) => {
    if (c.associated_comp_id || c.metadata?.associated_comp_id) return false;
    if (getCode(c) !== "RS") return false;
    const qid = String(c.q_id || c.qid || "").trim().toUpperCase();
    if (!qid.startsWith("R")) return false;
    const text = `${c.q_id || ""} ${c.id_no || ""} ${c.name || ""} ${c.metadata?.description || ""}`.toLowerCase();
    if (/(terminator|termination|-term|guide|clamp|bracket|supp|support)/.test(text)) return false;
    const { elv1, elv2, hasElevations } = getComponentElevations(c);
    if (hasElevations && elv1 !== null && elv2 !== null && elv1 === elv2) return false;
    return true;
  });

  const sumpsComps = activeComps.filter((c) => {
    if (c.associated_comp_id || c.metadata?.associated_comp_id) return false;
    const code = getCode(c);
    const qid = String(c.q_id || c.qid || "").trim().toUpperCase();
    const text = `${c.q_id || ""} ${c.id_no || ""} ${c.name || ""} ${c.metadata?.description || ""}`.toLowerCase();
    if (/(terminator|termination|-term|guide|clamp|bracket|supp)/.test(text)) return false;
    const { elv1, elv2, hasElevations } = getComponentElevations(c);
    if (hasElevations && elv1 !== null && elv2 !== null && elv1 === elv2) return false;
    if (code === "CS" && qid.startsWith("CS-S")) return true;
    if (code === "SM" || (code === "CS" && String(c.metadata?.csum_typ || "").toLowerCase().includes("sump"))) return true;
    return false;
  });

  const caissonsComps = activeComps.filter((c) => {
    if (getCode(c) !== "CS") return false;
    if (c.associated_comp_id || c.metadata?.associated_comp_id) return false;
    const qid = String(c.q_id || c.qid || "").trim().toUpperCase();
    if (qid.startsWith("CS-S") || !qid.startsWith("CS-C")) return false;
    if (String(c.metadata?.csum_typ || "").toLowerCase().includes("sump")) return false;
    const { elv1, elv2, hasElevations } = getComponentElevations(c);
    if (hasElevations && elv1 !== null && elv2 !== null && elv1 === elv2) return false;
    const text = `${c.q_id || ""} ${c.id_no || ""} ${c.name || ""} ${c.metadata?.description || ""} ${c.metadata?.csum_typ || ""}`.toLowerCase();
    if (/(terminator|termination|-term|guide|clamp|bracket|supp|support)/.test(text)) return false;
    return true;
  });

  const anodesComps = activeComps.filter((c) => getCode(c) === "AN");
  const cranesComps = activeComps.filter((c) => getCode(c) === "CR");
  const legsComps = activeComps.filter((c) => getCode(c) === "LG");

  const specs = [
    { id: "conductors", specField: "conduct", count: conductorsComps.length },
    { id: "internal_piles", specField: "pileint", count: internalPilesComps.length },
    { id: "slots", specField: "cslot", count: slotComps.length },
    { id: "boatlanding", specField: "fender", count: boatlandingComps.length },
    { id: "risers", specField: "riser", count: risersComps.length },
    { id: "sumps", specField: "sump", count: sumpsComps.length },
    { id: "skirt_piles", specField: "pileskt", count: skirtPilesComps.length },
    { id: "caissons", specField: "caisson", count: caissonsComps.length },
    { id: "anodes", specField: "an_qty", count: anodesComps.length },
    { id: "cranes", specField: "crane", count: cranesComps.length },
    { id: "legs", specField: "plegs", count: legsComps.length },
  ];

  let mismatches = 0;
  for (const s of specs) {
    let rawSpecVal: any = platformData ? platformData[s.specField] : undefined;
    if (s.id === "slots" && rawSpecVal === undefined && platformData) {
      rawSpecVal = platformData["cslot"];
    }
    const isNaSpec =
      rawSpecVal === "N/A" ||
      rawSpecVal === "n/a" ||
      (s.id === "slots" && (rawSpecVal === undefined || rawSpecVal === null));
    if (!isNaSpec) {
      const specCount = Number(rawSpecVal) || 0;
      if (specCount !== s.count) mismatches++;
    }
  }
  return mismatches;
}

export type QaqcSectionTokensMap = Record<QaqcSectionId, string[] | null>;

const INITIAL_TOKENS: QaqcSectionTokensMap = {
  spellcheck: null,
  inventory: null,
  attachments: null,
  association: null,
  cp: null,
  findings: null,
  required_fields: null,
  anomalies: null,
  duplicates: null,
  video_logs: null,
  dive_movements: null,
  sow_validation: null,
  seabed: null,
  exsum: null,
};

/**
 * Sections where global item/QID text search is applicable.
 * Inventory Check compares aggregate platform-level counts (Spec vs DB), not individual items.
 */
export const GLOBAL_SEARCH_APPLICABLE: Record<QaqcSectionId, boolean> = {
  spellcheck: true,
  inventory: false,
  attachments: true,
  association: true,
  cp: true,
  findings: true,
  required_fields: true,
  anomalies: true,
  duplicates: true,
  video_logs: true,
  dive_movements: true,
  sow_validation: true,
  seabed: true,
  exsum: true,
};

function buildRecordToken(rec: any, extra: (string | number | null | undefined)[] = []): string {
  const comp = Array.isArray(rec?.component) ? rec.component[0] : rec?.component;
  const iType = Array.isArray(rec?.inspection_type) ? rec.inspection_type[0] : rec?.inspection_type;
  const iData = rec?.inspection_data || {};
  return [
    comp?.q_id,
    comp?.code,
    iType?.name,
    iType?.code,
    rec?.inspection_type_code,
    rec?.description,
    iData.findings,
    iData.finding,
    iData.observation,
    iData.remarks,
    iData.overall_condition,
    iData.component_condition,
    iData.description,
    iData.debris_type,
    iData.debris_material,
    iData.debris,
    ...extra,
  ]
    .filter((v) => v !== undefined && v !== null && String(v).trim() !== "")
    .map((v) => String(v).toLowerCase())
    .join(" ");
}

export function useQaqcSummary(
  jobpackId: string,
  structureId: string,
  sowId: string,
  reportNo: string,
  globalSearch: string = ""
) {
  const [counts, setCounts] = useState<QaqcCountsMap>(INITIAL_COUNTS);
  const [tokensMap, setTokensMap] = useState<QaqcSectionTokensMap>(INITIAL_TOKENS);
  const [loadingCounts, setLoadingCounts] = useState(false);

  const updateCount = useCallback((section: QaqcSectionId, count: number) => {
    setCounts((prev) => (prev[section] === count ? prev : { ...prev, [section]: count }));
  }, []);

  const fetchAllCounts = useCallback(async () => {
    if (!jobpackId || !structureId || !sowId || !reportNo) {
      setCounts(INITIAL_COUNTS);
      setTokensMap(INITIAL_TOKENS);
      return;
    }

    setLoadingCounts(true);
    const supabase = createClient();
    const cleanStructId = String(structureId).replace(/^(platform|pipeline)-/, "").trim();

    try {
      // Fetch shared insp_records once for SpellCheck, CP, EmptyFindings, Seabed, Association
      const [inspRes, anomRes, platRes, compRes, diveRes, rovRes, exsumRes] = await Promise.all([
        supabase
          .from("insp_records")
          .select(`
            insp_id,
            component_id,
            description,
            inspection_data,
            inspection_type_id,
            inspection_type_code,
            status,
            has_anomaly,
            rov_job_id,
            dive_job_id,
            tape_id,
            tape_count_no,
            inspection_date,
            inspection_time,
            inspection_type:inspection_type_id (name, code, default_properties),
            component:component_id (id, q_id, code, metadata)
          `)
          .eq("jobpack_id", jobpackId)
          .eq("structure_id", structureId)
          .eq("sow_report_no", reportNo),

        supabase
          .from("insp_anomalies")
          .select(`
            *,
            insp_records!inner (
              insp_id,
              jobpack_id,
              structure_id,
              sow_report_no,
              description,
              has_anomaly,
              inspection_data,
              inspection_type_code,
              inspection_type:inspection_type_id (name, code),
              component:component_id (id, q_id, code, metadata)
            )
          `)
          .eq("insp_records.jobpack_id", jobpackId)
          .eq("insp_records.structure_id", structureId)
          .eq("insp_records.sow_report_no", reportNo),

        supabase
          .from("platform")
          .select("*")
          .eq("plat_id", Number(cleanStructId))
          .single(),

        fetch(`/api/structure-components?structure_id=${cleanStructId}`)
          .then((r) => (r.ok ? r.json() : { data: [] }))
          .catch(() => ({ data: [] })),

        supabase
          .from("insp_dive_jobs")
          .select("dive_job_id, dive_no, dive_type, dive_date, start_time, end_time")
          .eq("jobpack_id", jobpackId)
          .eq("structure_id", structureId),

        supabase
          .from("insp_rov_jobs")
          .select("rov_job_id, deployment_no, deployment_date, start_time, end_time")
          .eq("jobpack_id", jobpackId)
          .eq("structure_id", structureId),

        fetch(
          `/api/executive-summary?jobpack_id=${encodeURIComponent(jobpackId)}&structure_id=${encodeURIComponent(cleanStructId)}&sow_report_no=${encodeURIComponent(reportNo)}`
        )
          .then((r) => (r.ok ? r.json() : { data: null }))
          .catch(() => ({ data: null })),
      ]);

      if (inspRes.error) console.error("QA-QC summary insp_records error:", inspRes.error);
      if (anomRes.error) console.error("QA-QC summary insp_anomalies error:", anomRes.error);

      const records = inspRes.data || [];
      const anomalies = anomRes.data || [];
      const exsumRecord = exsumRes?.data || null;

      // 1. Spell & Grammar count & tokens
      const spellTokens: string[] = [];
      for (const rec of records) {
        const iData = rec.inspection_data || {};
        const findings =
          rec.description ||
          iData.findings ||
          iData.finding ||
          iData.observation ||
          iData.remarks ||
          iData.overall_condition ||
          iData.component_condition ||
          iData.description ||
          "";
        if (findings && analyzeSentence(findings).hasIssues) {
          spellTokens.push(buildRecordToken(rec, [findings]));
        }
      }
      // Include Executive Summary (EXSUM) TOC sections in Spell & Grammar count & tokens
      if (exsumRecord?.sections) {
        const exsumSections = normalizeExsumSections(exsumRecord.sections);
        for (const sec of exsumSections) {
          if (sec.plainText && analyzeSentence(sec.plainText).hasIssues) {
            spellTokens.push(
              `exsum executive summary ${sec.id} ${sec.title} ${sec.plainText}`.toLowerCase()
            );
          }
        }
      }
      const spellCount = spellTokens.length;

      // 2. CP Reading count & tokens
      const cpTokens: string[] = [];
      for (const rec of records) {
        const iData = rec.inspection_data || {};
        let cp: any = null;
        for (const key of CP_KEYS) {
          if (iData[key] !== undefined && iData[key] !== null && iData[key] !== "") {
            cp = iData[key];
            break;
          }
        }
        const findings = iData.findings || iData.finding || iData.observation || iData.component_condition || rec.description || "";
        if (cp && !cp.toString().startsWith("-") && !isNaN(parseFloat(cp)) && parseFloat(cp) > 0) {
          cpTokens.push(buildRecordToken(rec, [cp, findings]));
        } else if (!cp && findings.toLowerCase().includes("cp") && rec.status !== "INCOMPLETE") {
          cpTokens.push(buildRecordToken(rec, [findings]));
        }
      }
      const cpCount = cpTokens.length;

      // 3. Empty Findings count & tokens
      const emptyTokens: string[] = [];
      for (const rec of records) {
        if (rec.status !== "COMPLETED") continue;
        const iData = rec.inspection_data || {};
        const findings = iData.findings || iData.finding || iData.observation || iData.component_condition || "";
        if (String(findings).trim() === "") emptyTokens.push(buildRecordToken(rec));
      }
      const emptyCount = emptyTokens.length;

      // 3b. Missing Required Fields count & tokens
      const requiredFieldsTokens: string[] = [];
      for (const rec of records) {
        if (isEligibleForRequiredFieldCheck(rec)) {
          const missing = getMissingRequiredFields(rec);
          if (missing.length > 0) {
            requiredFieldsTokens.push(
              buildRecordToken(rec, missing.flatMap((m) => [m.name, m.label]))
            );
          }
        }
      }
      const requiredFieldsCount = requiredFieldsTokens.length;

      // 3c. Anomaly Validation count & tokens
      const anomalyValidationMap = validateAnomalies(anomalies);
      const anomalyTokens: string[] = [];
      for (const a of anomalies) {
        const res = anomalyValidationMap.get(a.anomaly_id);
        if (res?.hasIssues) {
          const parentRec = Array.isArray(a.insp_records) ? a.insp_records[0] : a.insp_records;
          anomalyTokens.push(
            buildRecordToken(parentRec, [
              a.anomaly_ref_no,
              a.ref_no,
              a.defect_description,
              a.description,
              a.priority,
              a.status,
              a.rectification_remarks,
              ...(res.issueTypes || []),
              ...(res.details || []).map((d: string) => stripRecordIds(d)),
            ])
          );
        }
      }
      const anomalyValidationCount = anomalyTokens.length;

      // 4. Seabed Survey count & tokens
      const seabedTokens: string[] = [];
      for (const rec of records) {
        if (!["SB", "SS", "SBS"].includes(rec.inspection_type_code)) continue;
        const d = rec.inspection_data || {};
        const debrisType = d.debris_type || d.debris_material || d.debris;
        if (!debrisType || String(debrisType).trim() === "") {
          seabedTokens.push(buildRecordToken(rec));
        }
      }
      const seabedCount = seabedTokens.length;

      // 5. Component Association count & tokens
      const unlinkedMap = new Map<any, string>();
      for (const rec of records) {
        const comp = (rec as any).component;
        if (!comp) continue;
        if (!SECONDARY_ASSOC_CODES.includes(comp.code)) continue;
        if (!comp.metadata?.associated_comp_id) {
          const existing = unlinkedMap.get(comp.id) || "";
          unlinkedMap.set(comp.id, `${existing} ${buildRecordToken(rec)}`);
        }
      }
      const assocTokens = Array.from(unlinkedMap.values());
      const assocCount = assocTokens.length;

      // 6. Missing Attachments count
      const completedRecords = records.filter((r) => r.status === "COMPLETED");
      const anomalyIds = anomalies.map((a) => a.anomaly_id).filter(Boolean);
      const inspectionIds = Array.from(
        new Set([
          ...anomalies.map((a) => a.inspection_id).filter(Boolean),
          ...completedRecords.map((r) => r.insp_id).filter(Boolean),
        ])
      );

      const filterParts: string[] = [];
      if (anomalyIds.length > 0) filterParts.push(`and(source_type.ilike.anomaly,source_id.in.(${anomalyIds.join(",")}))`);
      if (inspectionIds.length > 0) filterParts.push(`and(source_type.ilike.inspection,source_id.in.(${inspectionIds.join(",")}))`);

      let attachments: any[] = [];
      if (filterParts.length > 0) {
        const { data: attData } = await supabase
          .from("attachment")
          .select("source_id, source_type, meta, name, path")
          .or(filterParts.join(","));
        attachments = attData || [];
      }

      const isMissingMedia = (rec: any, isAnomaly: boolean) => {
        const aId = isAnomaly ? String(rec.anomaly_id) : null;
        const iId = String(rec.inspection_id || rec.insp_id);
        const recAtts = attachments.filter((att) => {
          const type = att.source_type?.toUpperCase();
          const sid = String(att.source_id);
          return (isAnomaly && type === "ANOMALY" && sid === aId) || (type === "INSPECTION" && sid === iId);
        });
        const checkMedia = (regex: RegExp, mimePrefix: string) =>
          recAtts.some((att) => {
            const meta = att.meta as any;
            const type = (meta?.file_type || meta?.type || meta?.mime || "").toLowerCase();
            const name = (att.name || "").toLowerCase();
            const path = (meta?.file_path || "").toLowerCase();
            const url = (meta?.file_url || att.path || "").toLowerCase();
            return type.startsWith(mimePrefix) || regex.test(name) || regex.test(path) || regex.test(url);
          });
        const hasImage = checkMedia(/\.(jpg|jpeg|png|gif|webp|bmp|tif|tiff)$/i, "image/");
        const hasVideo = checkMedia(/\.(mp4|mov|avi|wmv|mkv|flv|webm|m4v)$/i, "video/");
        return !hasImage || !hasVideo;
      };

      const attachTokens: string[] = [];
      for (const a of anomalies) {
        if (isMissingMedia(a, true)) {
          const parentRec = Array.isArray(a.insp_records) ? a.insp_records[0] : a.insp_records;
          attachTokens.push(
            buildRecordToken(parentRec, [a.anomaly_ref_no, a.ref_no, a.defect_description, a.description])
          );
        }
      }
      const anomalyInspIds = new Set(anomalies.map((a) => a.inspection_id).filter(Boolean));
      for (const r of completedRecords) {
        const compCode = (r as any).component?.code;
        if (compCode && REQUIRED_ATTACHMENT_CODES.includes(compCode) && !anomalyInspIds.has(r.insp_id)) {
          if (isMissingMedia(r, false)) attachTokens.push(buildRecordToken(r));
        }
      }
      const attachCount = attachTokens.length;

      // 7. Duplicate & Inconsistent Data Detection count & tokens
      const duplicateGroups = detectDuplicatesAndInconsistencies(records, anomalies, attachments);
      const duplicateTokens = duplicateGroups.map((g: any) =>
        [g.componentQid, g.issueType, stripRecordIds(g.details), g.category, g.anomalyRefNo]
          .filter(Boolean)
          .join(" ")
          .toLowerCase()
      );
      const duplicatesCount = duplicateGroups.length;

      // 7b. Video Log Validation count (ROV & Diving)
      const diveJobs = diveRes.data || [];
      const rovJobs = rovRes.data || [];
      const diveIds = Array.from(new Set([...diveJobs.map((d: any) => d.dive_job_id), ...records.map((r: any) => r.dive_job_id)].filter(Boolean)));
      const rovIds = Array.from(new Set([...rovJobs.map((r: any) => r.rov_job_id), ...records.map((r: any) => r.rov_job_id)].filter(Boolean)));
      const tapeFilters: string[] = [];
      if (diveIds.length > 0) tapeFilters.push(`dive_job_id.in.(${diveIds.join(",")})`);
      if (rovIds.length > 0) tapeFilters.push(`rov_job_id.in.(${rovIds.join(",")})`);

      let tapes: any[] = [];
      if (tapeFilters.length > 0) {
        const { data: tapeData } = await supabase
          .from("insp_video_tapes")
          .select("tape_id, tape_no, chapter_no, dive_job_id, rov_job_id")
          .or(tapeFilters.join(","));
        tapes = tapeData || [];
      }
      const tapeIds = Array.from(new Set([...tapes.map((t: any) => t.tape_id), ...records.map((r: any) => r.tape_id)].filter(Boolean)));
      let videoLogs: any[] = [];
      if (tapeIds.length > 0) {
        const { data: logData } = await supabase
          .from("insp_video_logs")
          .select("*")
          .in("tape_id", tapeIds);
        videoLogs = logData || [];
      }
      const videoLogIssues = validateVideoLogs({ records, diveJobs, rovJobs, tapes, videoLogs });
      const videoLogTokens = videoLogIssues.map((iss: any) =>
        [iss.mode, iss.jobNo, iss.tapeNo, iss.componentQid, iss.issueType, stripRecordIds(iss.details)]
          .filter(Boolean)
          .join(" ")
          .toLowerCase()
      );
      const videoLogsCount = videoLogIssues.length;

      // 7c. ROV & Diver Movement Validation count & tokens
      const [diveMovRes, rovMovRes, sowItemsRes] = await Promise.all([
        diveIds.length > 0
          ? supabase.from("insp_dive_movements").select("*").in("dive_job_id", diveIds)
          : Promise.resolve({ data: [] }),
        rovIds.length > 0
          ? supabase.from("insp_rov_movements").select("*").in("rov_job_id", rovIds)
          : Promise.resolve({ data: [] }),
        supabase.from("u_sow_items").select("*").eq("sow_id", Number(sowId)),
      ]);
      const diveMovementIssues = validateDiveMovements({
        records,
        diveJobs,
        rovJobs,
        diveMovements: diveMovRes.data || [],
        rovMovements: rovMovRes.data || [],
      });
      const diveMovementTokens = diveMovementIssues.map((iss: any) =>
        [iss.mode, iss.jobNo, iss.componentQid, iss.worksiteWindowLabel, iss.issueType, stripRecordIds(iss.details), iss.diveCategory]
          .filter(Boolean)
          .join(" ")
          .toLowerCase()
      );
      const diveMovementsCount = diveMovementIssues.length;

      const rawCompsForSow = Array.isArray(compRes?.data) ? compRes.data : [];
      const sowValidationIssues = validateSowAndTasks({
        sowItems: sowItemsRes.data || [],
        records,
        components: rawCompsForSow,
        reportNo,
      });
      const sowValidationTokens = sowValidationIssues.map((iss: any) =>
        [
          iss.componentQid,
          iss.sowItem?.component_qid,
          iss.sowItem?.component_type,
          iss.componentInfo?.q_id,
          iss.componentInfo?.code,
          iss.issueType,
          stripRecordIds(iss.details),
          iss.expectedStatus,
          iss.currentStatus,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase()
      );
      const sowValidationCount = sowValidationIssues.length;

      // 8. Inventory Checking mismatches
      const rawComps = Array.isArray(compRes?.data) ? compRes.data : [];
      const activeComps = rawComps.filter((c: any) => {
        if (c.is_deleted === true || c.is_archived === true || c.archived === true) return false;
        const meta = c.metadata || {};
        if (meta.is_deleted === true || meta.deleted === true || meta.del === true) return false;
        if (meta.is_archived === true || meta.archived === true || meta.archive === true) return false;
        return true;
      });
      const inventoryCount = countInventoryMismatches(platRes.data || null, activeComps);

      // 9. Executive Summary (EXSUM) quality check
      const exsumIssues = validateExecutiveSummary({
        exsumRecord,
        records,
        anomalies,
        sowItems: sowItemsRes.data || [],
        reportNo,
      });
      const exsumTokens = exsumIssues.map((iss) =>
        `exsum executive summary ${iss.sectionId} ${iss.sectionTitle} ${iss.issueType} ${iss.details} ${iss.snippet || ""}`.toLowerCase()
      );
      const exsumCount = exsumIssues.length;

      setTokensMap({
        spellcheck: spellTokens,
        inventory: null,
        attachments: attachTokens,
        association: assocTokens,
        cp: cpTokens,
        findings: emptyTokens,
        required_fields: requiredFieldsTokens,
        anomalies: anomalyTokens,
        duplicates: duplicateTokens,
        video_logs: videoLogTokens,
        dive_movements: diveMovementTokens,
        sow_validation: sowValidationTokens,
        seabed: seabedTokens,
        exsum: exsumTokens,
      });

      setCounts({
        spellcheck: spellCount,
        inventory: inventoryCount,
        attachments: attachCount,
        association: assocCount,
        cp: cpCount,
        findings: emptyCount,
        required_fields: requiredFieldsCount,
        anomalies: anomalyValidationCount,
        duplicates: duplicatesCount,
        video_logs: videoLogsCount,
        dive_movements: diveMovementsCount,
        sow_validation: sowValidationCount,
        seabed: seabedCount,
        exsum: exsumCount,
      });
    } catch (err) {
      console.error("Error computing QA-QC summary counts:", err);
    } finally {
      setLoadingCounts(false);
    }
  }, [jobpackId, structureId, sowId, reportNo]);

  useEffect(() => {
    fetchAllCounts();
  }, [fetchAllCounts]);

  const effectiveCounts = useMemo<QaqcCountsMap>(() => {
    const q = globalSearch.trim().toLowerCase();
    if (!q) return counts;

    const next = { ...counts };
    (Object.keys(GLOBAL_SEARCH_APPLICABLE) as QaqcSectionId[]).forEach((sectionId) => {
      if (!GLOBAL_SEARCH_APPLICABLE[sectionId]) {
        next[sectionId] = null;
        return;
      }
      const tokens = tokensMap[sectionId];
      if (tokens === null) {
        next[sectionId] = counts[sectionId] === null ? null : 0;
        return;
      }
      next[sectionId] = tokens.filter((t) => t.includes(q)).length;
    });
    return next;
  }, [counts, tokensMap, globalSearch]);

  return {
    counts: effectiveCounts,
    rawCounts: counts,
    loadingCounts,
    updateCount,
    refreshSummary: fetchAllCounts,
  };
}
