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
  | "seabed";

export type QaqcPriority = "Critical" | "Warning" | "Suggestion";

export interface QaqcSectionProps {
  jobpackId: string;
  structureId: string;
  sowId: string;
  reportNo: string;
  onCountChange?: (section: QaqcSectionId, count: number) => void;
}

export type QaqcCountsMap = Record<QaqcSectionId, number | null>;
