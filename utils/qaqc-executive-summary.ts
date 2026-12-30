import {
  EXECUTIVE_SUMMARY_TOC,
  isItemMatchingSection,
  normalizeSectionId,
} from "@/app/dashboard/reports/executive-summary/constants";

export type ExsumIssueType =
  | "Missing Executive Summary"
  | "Empty Key Section"
  | "Empty Applicable Section"
  | "Too Brief / Incomplete Text"
  | "Unresolved Placeholder"
  | "Outdated Summary"
  | "Report / Year Mismatch";

export type ExsumSeverity = "Critical" | "Warning";

export interface NormalizedExsumSection {
  id: string;
  title: string;
  html: string;
  plainText: string;
}

export interface ExsumValidationIssue {
  id: string;
  sectionId: string;
  sectionTitle: string;
  issueType: ExsumIssueType;
  severity: ExsumSeverity;
  details: string;
  snippet?: string;
  currentText?: string;
}

export function stripHtmlToText(html: string | null | undefined): string {
  if (!html) return "";
  return String(html)
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:p|div|li|tr|h[1-6])>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim();
}

export function normalizeExsumSections(rawSections: any): NormalizedExsumSection[] {
  const byId = new Map<string, { title?: string; content: string }>();

  if (Array.isArray(rawSections)) {
    for (const s of rawSections) {
      if (!s) continue;
      const canonId = normalizeSectionId(s.id || s.section_id || s.title);
      if (!canonId) continue;
      const content = String(s.content ?? s.findings ?? s.text ?? "");
      byId.set(canonId, { title: s.title, content });
    }
  } else if (rawSections && typeof rawSections === "object") {
    for (const [k, v] of Object.entries(rawSections)) {
      const canonId = normalizeSectionId(k);
      if (!canonId) continue;
      const content =
        typeof v === "string"
          ? v
          : String((v as any)?.content ?? (v as any)?.findings ?? (v as any)?.text ?? "");
      byId.set(canonId, { content });
    }
  }

  return EXECUTIVE_SUMMARY_TOC.map((toc) => {
    const entry = byId.get(toc.id);
    const html = entry?.content || "";
    return {
      id: toc.id,
      title: toc.title,
      html,
      plainText: stripHtmlToText(html),
    };
  });
}

function normalizeRecordForSectionMatch(rec: any) {
  const comp = Array.isArray(rec?.component) ? rec.component[0] : rec?.component;
  const iType = Array.isArray(rec?.inspection_type) ? rec.inspection_type[0] : rec?.inspection_type;
  const iData = rec?.inspection_data || {};
  return {
    component_code: comp?.code || rec?.component_code || "",
    component_type: comp?.code || rec?.component_type || "",
    qid: comp?.q_id || rec?.component_qid || "",
    inspection_type_code: rec?.inspection_type_code || iType?.code || "",
    inspection_type_name: iType?.name || rec?.inspection_type_name || "",
    inspection_type: iType,
    description: rec?.description || iData?.findings || iData?.observation || "",
    elevation: iData?.elevation ?? iData?.elev ?? iData?.el ?? comp?.metadata?.elevation ?? null,
    zone: iData?.zone || iData?.elevation_zone || iData?.location || "",
    inspection_data: iData,
  };
}

function normalizeAnomalyForSectionMatch(anom: any) {
  const parent = Array.isArray(anom?.insp_records) ? anom.insp_records[0] : anom?.insp_records;
  const base = normalizeRecordForSectionMatch(parent || {});
  return {
    ...base,
    defect_type_code: anom?.defect_type_code || anom?.defect_type || "",
    defect_category_code: anom?.defect_category_code || anom?.defect_category || "",
    defect_description: anom?.defect_description || anom?.description || base.description,
  };
}

const PLACEHOLDER_REGEX = /\{\{[^}]+\}\}|\[(?:TBD|TODO|INSERT[^\]]*|TBC|UPDATE[^\]]*|NAME|DATE|XXX+)\]/gi;
const BARE_TODO_REGEX = /\b(?:TBD|TODO|XXX)\b/g;

export interface ValidateExsumInput {
  exsumRecord: any | null;
  records?: any[];
  anomalies?: any[];
  sowItems?: any[];
  reportNo?: string;
}

export function validateExecutiveSummary({
  exsumRecord,
  records = [],
  anomalies = [],
  sowItems = [],
  reportNo = "",
}: ValidateExsumInput): ExsumValidationIssue[] {
  const issues: ExsumValidationIssue[] = [];

  if (!exsumRecord) {
    issues.push({
      id: "exsum-missing-record",
      sectionId: "all",
      sectionTitle: "Executive Summary (EXSUM)",
      issueType: "Missing Executive Summary",
      severity: "Critical",
      details: reportNo
        ? `No saved Executive Summary found for report "${reportNo}".`
        : "No saved Executive Summary found for this inspection context.",
    });
    return issues;
  }

  const sections = normalizeExsumSections(exsumRecord.sections);
  const sectionsById = new Map(sections.map((s) => [s.id, s]));

  // 1. Critical key section checks
  const intro = sectionsById.get("intro");
  if (!intro || intro.plainText.length < 15) {
    issues.push({
      id: "exsum-empty-intro",
      sectionId: "intro",
      sectionTitle: intro?.title || "Introduction",
      issueType: "Empty Key Section",
      severity: "Critical",
      details: "Introduction section is empty or too brief to finalize.",
      currentText: intro?.plainText || "",
    });
  }

  const anomalySec = sectionsById.get("anomaly_finding");
  if (anomalies.length > 0 && (!anomalySec || anomalySec.plainText.length === 0)) {
    issues.push({
      id: "exsum-empty-anomaly",
      sectionId: "anomaly_finding",
      sectionTitle: anomalySec?.title || "Anomaly & Findings Summary",
      issueType: "Empty Key Section",
      severity: "Critical",
      details: `Report has ${anomalies.length} anomaly record${anomalies.length === 1 ? "" : "s"}, but the Anomaly & Findings Summary section is empty.`,
      currentText: "",
    });
  }

  const incompleteRecords = records.filter(
    (r) => String(r?.status || "").toUpperCase() === "INCOMPLETE"
  );
  const outstandingSow = sowItems.filter((item) => {
    const st = String(item?.status || "pending").toLowerCase();
    return st === "pending" || st === "incomplete" || st === "not started" || st === "not_started";
  });
  const incompleteSec = sectionsById.get("incomplete");
  if (
    (incompleteRecords.length > 0 || outstandingSow.length > 0) &&
    (!incompleteSec || incompleteSec.plainText.length === 0)
  ) {
    const parts: string[] = [];
    if (incompleteRecords.length > 0) {
      parts.push(`${incompleteRecords.length} incomplete inspection record${incompleteRecords.length === 1 ? "" : "s"}`);
    }
    if (outstandingSow.length > 0) {
      parts.push(`${outstandingSow.length} outstanding/pending SOW item${outstandingSow.length === 1 ? "" : "s"}`);
    }
    issues.push({
      id: "exsum-empty-incomplete",
      sectionId: "incomplete",
      sectionTitle: incompleteSec?.title || "Incomplete Scope Summary",
      issueType: "Empty Key Section",
      severity: "Warning",
      details: `Report has ${parts.join(" and ")}, but the Incomplete Scope Summary section is empty.`,
      currentText: "",
    });
  }

  // Normalize records & anomalies once for TOC section matching
  const normRecords = records.map(normalizeRecordForSectionMatch);
  const normAnomalies = anomalies.map(normalizeAnomalyForSectionMatch);

  // 2. Per-TOC checks across all 30 TOC items
  const currentYear = String(new Date().getFullYear());
  const reportYearMatch =
    String(reportNo || "").match(/\b(20\d{2})\b/) ||
    String(reportNo || "").match(/^[A-Za-z]+(\d{2})-/);
  const expectedYear = reportYearMatch
    ? reportYearMatch[1].length === 2
      ? `20${reportYearMatch[1]}`
      : reportYearMatch[1]
    : currentYear;

  const SPECIAL_KEY_IDS = new Set(["intro", "anomaly_finding", "incomplete"]);

  for (const sec of sections) {
    // 2a. Check if this task/discipline TOC section has matching data in the report
    if (!SPECIAL_KEY_IDS.has(sec.id)) {
      const matchedRecCount = normRecords.filter((item) => isItemMatchingSection(item, sec.id)).length;
      const matchedAnomCount = normAnomalies.filter((item) => isItemMatchingSection(item, sec.id)).length;
      const hasData = matchedRecCount > 0 || matchedAnomCount > 0;

      if (hasData && sec.plainText.length === 0) {
        const parts: string[] = [];
        if (matchedRecCount > 0) parts.push(`${matchedRecCount} inspection record${matchedRecCount === 1 ? "" : "s"}`);
        if (matchedAnomCount > 0) parts.push(`${matchedAnomCount} anomaly record${matchedAnomCount === 1 ? "" : "s"}`);

        issues.push({
          id: `exsum-empty-toc-${sec.id}`,
          sectionId: sec.id,
          sectionTitle: sec.title,
          issueType: "Empty Applicable Section",
          severity: matchedAnomCount > 0 ? "Critical" : "Warning",
          details: `This report contains ${parts.join(" and ")} for ${sec.title}, but the TOC section is blank.`,
          currentText: "",
        });
        continue;
      }

      if (hasData && sec.plainText.length > 0 && sec.plainText.length < 20) {
        issues.push({
          id: `exsum-brief-toc-${sec.id}`,
          sectionId: sec.id,
          sectionTitle: sec.title,
          issueType: "Too Brief / Incomplete Text",
          severity: "Warning",
          details: `Content is very brief (${sec.plainText.length} chars) for a section with ${matchedRecCount} record(s). Confirm if summary text is complete.`,
          snippet: sec.plainText,
          currentText: sec.plainText,
        });
      }
    }

    if (!sec.plainText) continue;

    // 2b. Unresolved template variables / placeholders
    const matches = new Set<string>();
    const m1 = sec.plainText.match(PLACEHOLDER_REGEX);
    if (m1) m1.forEach((m) => matches.add(m));
    const m2 = sec.plainText.match(BARE_TODO_REGEX);
    if (m2) m2.forEach((m) => matches.add(m));

    if (matches.size > 0) {
      const list = Array.from(matches).slice(0, 5).join(", ");
      issues.push({
        id: `exsum-placeholder-${sec.id}`,
        sectionId: sec.id,
        sectionTitle: sec.title,
        issueType: "Unresolved Placeholder",
        severity: "Critical",
        details: `Contains unresolved template variable(s) or placeholder(s): ${list}.`,
        snippet: sec.plainText.slice(0, 180),
        currentText: sec.plainText,
      });
    }

    // 2c. Report number / stale year reference (in Introduction)
    if (sec.id === "intro" && reportNo) {
      const yearMatches: string[] = sec.plainText.match(/\b(20\d{2})\b/g) || [];
      const wrongYears = Array.from(new Set(yearMatches)).filter((y) => {
        const diff = Number(expectedYear) - Number(y);
        return diff >= 2;
      });
      if (wrongYears.length > 0 && !yearMatches.includes(expectedYear)) {
        issues.push({
          id: `exsum-year-${sec.id}`,
          sectionId: sec.id,
          sectionTitle: sec.title,
          issueType: "Report / Year Mismatch",
          severity: "Warning",
          details: `Introduction references year ${wrongYears.join(", ")} instead of ${expectedYear}. Verify if text was imported from an older report.`,
          snippet: sec.plainText.slice(0, 180),
          currentText: sec.plainText,
        });
      }
    }
  }

  // 3. Stale summary vs. latest inspection record timestamp
  const exsumUpdated = exsumRecord.updated_at || exsumRecord.created_at;
  if (exsumUpdated) {
    const exsumTime = new Date(exsumUpdated).getTime();
    if (!isNaN(exsumTime)) {
      let latestRecTime = 0;
      for (const r of records) {
        const t = new Date(r.updated_at || r.created_at || 0).getTime();
        if (!isNaN(t) && t > latestRecTime) latestRecTime = t;
      }
      for (const a of anomalies) {
        const t = new Date(a.updated_at || a.created_at || 0).getTime();
        if (!isNaN(t) && t > latestRecTime) latestRecTime = t;
      }
      if (latestRecTime > exsumTime + 60_000) {
        issues.push({
          id: "exsum-outdated",
          sectionId: "all",
          sectionTitle: "Executive Summary (EXSUM)",
          issueType: "Outdated Summary",
          severity: "Warning",
          details: `Summary was last saved on ${new Date(exsumTime).toLocaleDateString()}, before the latest inspection/anomaly update on ${new Date(latestRecTime).toLocaleDateString()}.`,
        });
      }
    }
  }

  return issues;
}
