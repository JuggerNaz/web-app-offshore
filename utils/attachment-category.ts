/**
 * Helpers for classifying and identifying attachments across the two backing
 * stores used by the app:
 *   - `attachment` rows (numeric ids)
 *   - `insp_media` rows captured live in the inspection workspace
 *     (ids surfaced as `m-<id>`, `media-<id>` or `media-anom-<id>`)
 */

export type AttachmentCategory = "PHOTO" | "VIDEO" | "DOCUMENT" | "OTHER";

export const ATTACHMENT_CATEGORY_LABELS: Record<AttachmentCategory, string> = {
  PHOTO: "Photos",
  VIDEO: "Videos",
  DOCUMENT: "Documents",
  OTHER: "Other",
};

const IMAGE_EXT = ["jpg", "jpeg", "png", "gif", "webp", "bmp", "svg", "heic"];
const VIDEO_EXT = ["mp4", "mov", "webm", "mkv", "avi", "wmv", "m4v", "flv", "asf"];
const DOC_EXT = ["pdf", "doc", "docx", "xls", "xlsx", "csv", "ppt", "pptx", "txt", "rtf", "odt"];

export function getAttachmentCategory(att: any): AttachmentCategory {
  const meta = (att?.meta && typeof att.meta === "object" ? att.meta : {}) as any;

  const explicit = String(meta.type || "").toUpperCase();
  if (explicit === "PHOTO" || explicit === "IMAGE") return "PHOTO";
  if (explicit === "VIDEO") return "VIDEO";
  if (explicit === "DOCUMENT" || explicit === "FILE") return "DOCUMENT";

  const mime = String(meta.file_type || meta.mime || "").toLowerCase();
  if (mime.startsWith("image/")) return "PHOTO";
  if (mime.startsWith("video/")) return "VIDEO";
  if (mime.includes("pdf") || mime.includes("document") || mime.includes("sheet") || mime.startsWith("text/")) {
    return "DOCUMENT";
  }

  const candidate = String(meta.original_file_name || att?.name || att?.path || "")
    .split("?")[0]
    .split(".")
    .pop()
    ?.toLowerCase();
  if (candidate) {
    if (IMAGE_EXT.includes(candidate)) return "PHOTO";
    if (VIDEO_EXT.includes(candidate)) return "VIDEO";
    if (DOC_EXT.includes(candidate)) return "DOCUMENT";
  }

  return "OTHER";
}

export type DetailedAttachmentCategory =
  | "REPORT"
  | "PHOTO"
  | "VIDEO"
  | "DRAWING"
  | "DOCUMENT";

export const DETAILED_CATEGORY_LABELS: Record<DetailedAttachmentCategory, string> = {
  REPORT: "Reports",
  PHOTO: "Photos",
  VIDEO: "Videos",
  DRAWING: "Drawings",
  DOCUMENT: "Documents",
};

const DRAWING_EXT = [
  "dwg",
  "dxf",
  "step",
  "stp",
  "iges",
  "igs",
  "stl",
  "obj",
  "glb",
  "gltf",
  "vsd",
  "vsdx",
  "ai",
  "eps",
  "cdr",
];

const REPORT_KEYWORDS = [
  "report",
  "exec summary",
  "executive summary",
  "anomaly report",
  "defect report",
  "inspection report",
  "sow",
  "datasheet",
  "certificate",
  "cert",
  "final report",
  "summary",
  "log report",
  "rpt",
];

const DRAWING_KEYWORDS = [
  "drawing",
  "dwg",
  "general arrangement",
  "p&id",
  "isometric",
  "elevation",
  "framing plan",
  "framing",
  "schematic",
  "layout",
  "blueprint",
  "cad",
  "plan view",
  "face view",
  "sketch",
];

export function getDetailedAttachmentCategory(att: any): DetailedAttachmentCategory {
  const meta = (att?.meta && typeof att.meta === "object" ? att.meta : {}) as any;

  // Live generated reports are always REPORT
  if (att?.origin === "LIVE" || att?.is_live_report) return "REPORT";

  const explicit = String(meta.category || meta.type || "").toUpperCase();
  if (explicit === "REPORT") return "REPORT";
  if (explicit === "DRAWING" || explicit === "CAD") return "DRAWING";
  if (explicit === "PHOTO" || explicit === "IMAGE") return "PHOTO";
  if (explicit === "VIDEO") return "VIDEO";

  const rawFileName = String(meta.original_file_name || att?.name || att?.path || "");
  const cleanPath = rawFileName.split("?")[0].split("#")[0];
  const ext = cleanPath.includes(".") ? cleanPath.split(".").pop()?.toLowerCase() || "" : "";
  const mime = String(meta.file_type || meta.mime || "").toLowerCase();

  // Check video first (strong mime/ext signal)
  if (mime.startsWith("video/") || (ext && VIDEO_EXT.includes(ext))) {
    return "VIDEO";
  }

  // Check CAD / drawing extensions
  if (ext && DRAWING_EXT.includes(ext)) {
    return "DRAWING";
  }

  const haystack = [
    att?.name,
    meta.title,
    meta.description,
    meta.original_file_name,
    meta.document_type,
    att?.source_type,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  // Drawings can also be PDF/PNG/SVG when titled/named as drawings
  const isDrawingByKeyword =
    DRAWING_KEYWORDS.some((kw) => haystack.includes(kw)) ||
    /\bga[-_\s]/.test(haystack) ||
    /\bpid[-_\s]/.test(haystack);

  // Check photo (unless explicitly labeled as a drawing PDF; raster drawings still show nicely as drawings)
  if (mime.startsWith("image/") || (ext && IMAGE_EXT.includes(ext))) {
    if (isDrawingByKeyword && ext === "svg") return "DRAWING";
    if (meta.is_drawing || String(meta.tag || "").toLowerCase() === "drawing") return "DRAWING";
    return "PHOTO";
  }

  if (isDrawingByKeyword) {
    return "DRAWING";
  }

  // Check reports (PDFs / docs matching report keywords or anomaly report metadata)
  const isReportByKeyword =
    REPORT_KEYWORDS.some((kw) => haystack.includes(kw)) ||
    Boolean(meta.is_report) ||
    Boolean(meta.report_type);

  if (
    isReportByKeyword ||
    (ext === "pdf" && (att?.anomaly_ref_no || att?.sow_report_no))
  ) {
    return "REPORT";
  }

  if (
    mime.includes("pdf") ||
    mime.includes("document") ||
    mime.includes("sheet") ||
    mime.startsWith("text/") ||
    (ext && DOC_EXT.includes(ext))
  ) {
    return "DOCUMENT";
  }

  return "DOCUMENT";
}

const MEDIA_ID_RE = /^(?:m|media)-(?:anom-)?(\d+)$/;

/** Returns the numeric `insp_media.media_id` for media-style ids, otherwise null. */
export function parseMediaId(id: unknown): number | null {
  const match = String(id ?? "").match(MEDIA_ID_RE);
  return match ? Number(match[1]) : null;
}

export function isMediaAttachment(att: any): boolean {
  return parseMediaId(att?.id) !== null || !!att?.meta?.is_insp_media;
}
