import type {
  HubAttachmentItem,
  LiveJobpackReport,
} from "@/app/api/attachment/hub/route";
import { getAttachmentUrl } from "@/utils/attachment-utils";
import { processAttachmentUrl } from "@/utils/storage";
import JSZip from "jszip";
import { saveAs } from "file-saver";

export type { HubAttachmentItem, LiveJobpackReport };

export type CategoryTab =
  | "ALL"
  | "REPORT"
  | "PHOTO"
  | "VIDEO"
  | "DRAWING"
  | "DOCUMENT";

export type SourceGroupFilter = "ALL" | "inspection" | "platform" | "component";

export type ViewMode = "list" | "grid";

export type SortOption =
  | "date_desc"
  | "date_asc"
  | "filename_asc"
  | "filename_desc"
  | "file_type"
  | "structure_asc"
  | "structure_desc"
  | "jobpack"
  | "jobpack_desc"
  | "inspection_task"
  | "inspection_task_desc"
  | "component_code"
  | "qid"
  | "qid_desc"
  | "source_asc"
  | "source_desc";

export interface PlatformOption {
  plat_id: number;
  title: string;
  ptype?: string | null;
  pfield?: string | null;
  field_name?: string | null;
}

export interface JobpackSummary {
  id: number | null;
  name: string;
  latestDate: string;
  count: number;
  anomalyCount: number;
}

export const SORT_OPTIONS: { value: SortOption; label: string }[] = [
  { value: "date_desc", label: "Date (Newest First)" },
  { value: "date_asc", label: "Date (Oldest First)" },
  { value: "filename_asc", label: "Filename (A–Z)" },
  { value: "filename_desc", label: "Filename (Z–A)" },
  { value: "file_type", label: "File Type" },
  { value: "structure_asc", label: "Structure (A–Z)" },
  { value: "structure_desc", label: "Structure (Z–A)" },
  { value: "jobpack", label: "Jobpack / SOW (A–Z)" },
  { value: "jobpack_desc", label: "Jobpack / SOW (Z–A)" },
  { value: "inspection_task", label: "Inspection Task (A–Z)" },
  { value: "inspection_task_desc", label: "Inspection Task (Z–A)" },
  { value: "component_code", label: "Component Code" },
  { value: "qid", label: "QID (A–Z)" },
  { value: "qid_desc", label: "QID (Z–A)" },
  { value: "source_asc", label: "Source (A–Z)" },
  { value: "source_desc", label: "Source (Z–A)" },
];

export function isSafePreviewUrl(url: string | null | undefined): boolean {
  if (!url || typeof url !== "string") return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) return true;
  if (trimmed.startsWith("blob:")) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export function sanitizeDownloadFileName(name: string): string {
  const base = String(name || "attachment").split(/[/\\]/).pop() || "attachment";
  const cleaned = base
    .replace(/\.\.+/g, "_")
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, "_")
    .trim();
  return cleaned || "attachment";
}

export function resolveFileDownloadUrl(item: HubAttachmentItem): string {
  const publicUrl = getAttachmentUrl(item);
  const { fileUrl: rawFileUrl } = processAttachmentUrl(item as any);
  const candidate = publicUrl || rawFileUrl || "";
  return isSafePreviewUrl(candidate) ? candidate : "";
}

export function resolveActualFileName(item: HubAttachmentItem): string {
  const m = item.meta || {};
  const raw = m.original_file_name || item.name || item.title || "attachment";
  if (raw.includes(".")) return raw;
  const pathStr = item.path || "";
  if (pathStr) {
    const clean = pathStr.split("?")[0].split("#")[0];
    const seg = clean.split(/[/\\]/).pop();
    if (seg && seg.includes(".")) return seg;
  }
  if (item.file_ext) return `${raw}.${item.file_ext.toLowerCase()}`;
  return raw;
}

export function isPdfFile(item: HubAttachmentItem): boolean {
  const ext = (item.file_ext || "").toUpperCase();
  const mime = (item.mime_type || "").toLowerCase();
  const name = resolveActualFileName(item).toLowerCase();
  return ext === "PDF" || mime.includes("pdf") || name.endsWith(".pdf");
}

export function isPreviewableDrawing(item: HubAttachmentItem): boolean {
  if (item.category !== "DRAWING") return false;
  const ext = (item.file_ext || "").toUpperCase();
  const mime = (item.mime_type || "").toLowerCase();
  return (
    ["PDF", "PNG", "JPG", "JPEG", "WEBP", "SVG", "BMP", "GIF"].includes(ext) ||
    mime.startsWith("image/") ||
    mime.includes("pdf")
  );
}

export function getDisplayDate(item: HubAttachmentItem): string | null {
  return item.inspection_date || item.cr_date || item.created_at || null;
}

export async function downloadSingleFile(item: HubAttachmentItem): Promise<void> {
  const url = resolveFileDownloadUrl(item);
  if (!url) throw new Error("Download URL not found for this attachment.");
  const saveName = sanitizeDownloadFileName(resolveActualFileName(item));
  const downloadUrl = url.includes("/api/attachment/")
    ? `${url}${url.includes("?") ? "&" : "?"}download=true`
    : url;

  const res = await fetch(downloadUrl);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const blob = await res.blob();
  saveAs(blob, saveName);
}

export async function downloadBulkZip(
  items: HubAttachmentItem[],
  zipName: string,
  onProgress?: (completed: number, total: number, currentName: string) => void
): Promise<{ succeeded: number; failed: number }> {
  const zip = new JSZip();
  const usedNames = new Map<string, number>();
  let succeeded = 0;
  let failed = 0;

  const makeUniqueName = (base: string): string => {
    const clean = sanitizeDownloadFileName(base);
    const count = usedNames.get(clean) || 0;
    usedNames.set(clean, count + 1);
    if (count === 0) return clean;
    const dot = clean.lastIndexOf(".");
    if (dot > 0) {
      return `${clean.slice(0, dot)} (${count})${clean.slice(dot)}`;
    }
    return `${clean} (${count})`;
  };

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const fileName = resolveActualFileName(item);
    onProgress?.(i, items.length, fileName);

    try {
      const url = resolveFileDownloadUrl(item);
      if (!url) {
        failed += 1;
        continue;
      }
      const downloadUrl = url.includes("/api/attachment/")
        ? `${url}${url.includes("?") ? "&" : "?"}download=true`
        : url;

      const res = await fetch(downloadUrl);
      if (!res.ok) {
        failed += 1;
        continue;
      }
      const blob = await res.blob();
      const folder = item.structure_name
        ? item.structure_name.replace(/[<>:"/\\|?*]/g, "_")
        : "Unassigned";
      const subFolder = item.category || "FILES";
      zip.file(`${folder}/${subFolder}/${makeUniqueName(fileName)}`, blob);
      succeeded += 1;
    } catch {
      failed += 1;
    }
  }

  onProgress?.(items.length, items.length, "Creating ZIP archive...");
  const zipBlob = await zip.generateAsync({ type: "blob" });
  saveAs(zipBlob, zipName);
  return { succeeded, failed };
}
