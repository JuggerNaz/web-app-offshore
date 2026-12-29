export type QaqcSectionId =
  | "spellcheck"
  | "inventory"
  | "attachments"
  | "association"
  | "cp"
  | "findings"
  | "required_fields"
  | "anomalies"
  | "duplicates"
  | "video_logs"
  | "dive_movements"
  | "sow_validation"
  | "seabed"
  | "exsum";

export type QaqcPriority = "Critical" | "Warning" | "Suggestion";

export interface QaqcSectionProps {
  jobpackId: string;
  structureId: string;
  sowId: string;
  reportNo: string;
  onCountChange?: (section: QaqcSectionId, count: number) => void;
  globalSearch?: string;
}

export type QaqcCountsMap = Record<QaqcSectionId, number | null>;

/**
 * Strips internal numeric ID references (e.g. "Inspection #186123", "Record #123", "#186123")
 * from details text so user searches don't falsely match database IDs.
 */
export function stripRecordIds(text: string | null | undefined): string {
  if (!text) return "";
  return String(text).replace(
    /(?:\b(?:inspection|insp|record|rec|anomaly|anom|movement|mov|log|tape|job|comp|component|rov|dive)\s+)?#\d+\b/gi,
    ""
  );
}
