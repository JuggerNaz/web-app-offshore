"use client";

import { useEffect, useRef, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  AlertTriangle,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Compass,
  Download,
  ExternalLink,
  FileBarChart2,
  FileText,
  Film,
  HardDrive,
  Image as ImageIcon,
  Layers,
  Loader2,
  Printer,
  Radio,
  RefreshCw,
  RotateCw,
  Tag,
  X,
  ZoomIn,
  ZoomOut,
  Box,
  Folder,
  ClipboardList,
  Database,
} from "lucide-react";
import { format } from "date-fns";
import { cn } from "@/lib/utils";
import { formatBytes } from "@/utils/storage";
import {
  getDisplayDate,
  isPdfFile,
  isPreviewableDrawing,
  isSafePreviewUrl,
  resolveActualFileName,
  resolveFileDownloadUrl,
  sanitizeDownloadFileName,
  type HubAttachmentItem,
  type LiveJobpackReport,
} from "./types";

interface FilePreviewModalProps {
  open: boolean;
  onClose: () => void;
  item: HubAttachmentItem | null;
  items?: HubAttachmentItem[];
  onSelectItem?: (item: HubAttachmentItem) => void;
  onDownload?: (item: HubAttachmentItem) => void;
  onEdit?: (item: HubAttachmentItem) => void;
  onPrintLiveAnomaly?: (item: HubAttachmentItem) => void;
}

export function FilePreviewModal({
  open,
  onClose,
  item,
  items = [],
  onSelectItem,
  onDownload,
  onEdit,
  onPrintLiveAnomaly,
}: FilePreviewModalProps) {
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);

  useEffect(() => {
    setZoom(1);
    setRotation(0);
  }, [item?.id]);

  const currentIdx = item ? items.findIndex((i) => String(i.id) === String(item.id)) : -1;
  const hasPrev = currentIdx > 0;
  const hasNext = currentIdx >= 0 && currentIdx < items.length - 1;

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft" && hasPrev && onSelectItem) {
        onSelectItem(items[currentIdx - 1]);
      } else if (e.key === "ArrowRight" && hasNext && onSelectItem) {
        onSelectItem(items[currentIdx + 1]);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, hasPrev, hasNext, currentIdx, items, onSelectItem]);

  if (!item) return null;

  const fileUrl = resolveFileDownloadUrl(item);
  const fileName = resolveActualFileName(item);
  const isPhoto = item.category === "PHOTO";
  const isVideo = item.category === "VIDEO";
  const isPdf = isPdfFile(item);
  const isDrawingImg =
    item.category === "DRAWING" &&
    isPreviewableDrawing(item) &&
    !isPdf;
  const canZoom = isPhoto || isDrawingImg;
  const displayDate = getDisplayDate(item);

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-[95vw] w-[1240px] h-[90vh] p-0 gap-0 overflow-hidden bg-slate-950 border-slate-800 flex flex-col">
        {/* Top bar */}
        <DialogHeader className="px-4 py-3 border-b border-slate-800 bg-slate-900/95 flex-row items-center justify-between space-y-0 shrink-0">
          <div className="flex items-center gap-3 min-w-0 pr-8">
            <div className="h-9 w-9 rounded-lg bg-slate-800 flex items-center justify-center shrink-0">
              {item.category === "PHOTO" ? (
                <ImageIcon className="h-4 w-4 text-blue-400" />
              ) : item.category === "VIDEO" ? (
                <Film className="h-4 w-4 text-violet-400" />
              ) : item.category === "REPORT" ? (
                <FileBarChart2 className="h-4 w-4 text-emerald-400" />
              ) : item.category === "DRAWING" ? (
                <Compass className="h-4 w-4 text-amber-400" />
              ) : (
                <FileText className="h-4 w-4 text-sky-400" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <DialogTitle className="text-sm font-bold text-white truncate max-w-[460px]">
                  {item.title || fileName}
                </DialogTitle>
                <span className="inline-flex items-center gap-1 rounded-full bg-blue-500/20 border border-blue-500/30 px-2 py-0.5 text-[10px] font-bold text-blue-300 shrink-0">
                  <Database className="h-2.5 w-2.5" />
                  STORED FILE
                </span>
              </div>
              <p className="text-[11px] text-slate-400 font-mono truncate">
                {fileName}
                {currentIdx >= 0 && items.length > 1
                  ? ` • ${currentIdx + 1} of ${items.length}`
                  : ""}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0 mr-8">
            {canZoom && (
              <div className="flex items-center gap-0.5 mr-2 bg-slate-800 rounded-lg p-0.5 border border-slate-700">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 text-slate-300 hover:text-white"
                  onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))}
                  title="Zoom out"
                >
                  <ZoomOut className="h-3.5 w-3.5" />
                </Button>
                <span className="text-[10px] font-mono text-slate-300 w-10 text-center">
                  {Math.round(zoom * 100)}%
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 text-slate-300 hover:text-white"
                  onClick={() => setZoom((z) => Math.min(4, z + 0.25))}
                  title="Zoom in"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 text-slate-300 hover:text-white"
                  onClick={() => setRotation((r) => (r + 90) % 360)}
                  title="Rotate 90°"
                >
                  <RotateCw className="h-3.5 w-3.5" />
                </Button>
              </div>
            )}

            {item.has_anomaly && item.anomaly_id && onPrintLiveAnomaly && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => onPrintLiveAnomaly(item)}
                className="h-8 text-xs border-emerald-500/40 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20"
              >
                <Printer className="h-3.5 w-3.5 mr-1.5" />
                Live Report
              </Button>
            )}

            {onDownload && (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => onDownload(item)}
                className="h-8 text-xs bg-slate-800 text-slate-100 hover:bg-slate-700 border border-slate-700"
              >
                <Download className="h-3.5 w-3.5 mr-1.5" />
                Download
              </Button>
            )}

            {fileUrl && (
              <Button
                type="button"
                size="icon"
                variant="ghost"
                onClick={() => window.open(fileUrl, "_blank", "noopener,noreferrer")}
                className="h-8 w-8 text-slate-300 hover:text-white"
                title="Open in new tab"
              >
                <ExternalLink className="h-4 w-4" />
              </Button>
            )}
          </div>
        </DialogHeader>

        {/* Body: Preview Canvas + Details Sidebar */}
        <div className="flex-1 flex min-h-0 overflow-hidden">
          {/* Preview Canvas */}
          <div className="flex-1 relative flex items-center justify-center bg-slate-950 overflow-auto">
            {hasPrev && onSelectItem && (
              <button
                type="button"
                onClick={() => onSelectItem(items[currentIdx - 1])}
                className="absolute left-3 z-10 h-10 w-10 rounded-full bg-slate-900/80 hover:bg-slate-800 border border-slate-700 text-white flex items-center justify-center transition-all shadow-lg"
                title="Previous file (←)"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
            )}
            {hasNext && onSelectItem && (
              <button
                type="button"
                onClick={() => onSelectItem(items[currentIdx + 1])}
                className="absolute right-3 z-10 h-10 w-10 rounded-full bg-slate-900/80 hover:bg-slate-800 border border-slate-700 text-white flex items-center justify-center transition-all shadow-lg"
                title="Next file (→)"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            )}

            {!fileUrl ? (
              <div className="flex flex-col items-center gap-3 text-slate-500">
                <AlertTriangle className="h-12 w-12 opacity-50" />
                <p className="text-sm font-semibold">No preview URL available</p>
              </div>
            ) : canZoom ? (
              <div className="w-full h-full flex items-center justify-center p-6 overflow-auto">
                <img
                  src={fileUrl}
                  alt={fileName}
                  style={{
                    transform: `scale(${zoom}) rotate(${rotation}deg)`,
                    transition: "transform 180ms ease",
                  }}
                  className="max-h-full max-w-full object-contain rounded-lg shadow-2xl select-none"
                />
              </div>
            ) : isVideo ? (
              <div className="w-full h-full flex items-center justify-center p-6 bg-black">
                <video
                  key={fileUrl}
                  src={fileUrl}
                  controls
                  autoPlay={false}
                  className="max-h-full max-w-full rounded-lg shadow-2xl bg-black"
                />
              </div>
            ) : isPdf ? (
              <iframe
                key={fileUrl}
                src={fileUrl}
                title={fileName}
                className="w-full h-full bg-white border-0"
              />
            ) : (
              <div className="flex flex-col items-center justify-center gap-4 text-center p-10 max-w-md">
                <div className="h-20 w-20 rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-center text-amber-400 shadow-inner">
                  {item.category === "DRAWING" ? (
                    <Compass className="h-10 w-10" />
                  ) : (
                    <FileText className="h-10 w-10 text-sky-400" />
                  )}
                </div>
                <div>
                  <p className="text-base font-bold text-white">{fileName}</p>
                  <p className="text-xs text-slate-400 mt-1">
                    {item.file_ext ? `${item.file_ext} file` : "Document"} preview isn&apos;t supported directly in browser. You can open or download the original file below.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {onDownload && (
                    <Button size="sm" onClick={() => onDownload(item)} className="bg-blue-600 hover:bg-blue-700 text-white">
                      <Download className="h-4 w-4 mr-1.5" />
                      Download Original
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="outline"
                    className="border-slate-700 text-slate-200 hover:bg-slate-800"
                    onClick={() => window.open(fileUrl, "_blank", "noopener,noreferrer")}
                  >
                    <ExternalLink className="h-4 w-4 mr-1.5" />
                    Open External
                  </Button>
                </div>
              </div>
            )}
          </div>

          {/* Metadata Sidebar */}
          <div className="w-72 shrink-0 border-l border-slate-800 bg-slate-900/90 overflow-y-auto p-4 space-y-4 hidden md:block">
            <div>
              <p className="text-[10px] font-black uppercase tracking-wider text-slate-500 mb-2">
                File Details
              </p>
              <div className="space-y-2.5 text-xs">
                <MetaRow icon={Tag} label="Category" value={item.category} />
                <MetaRow icon={Layers} label="Structure" value={item.structure_name || "—"} />
                <MetaRow icon={Folder} label="Jobpack" value={item.jobpack_name || "Unassigned"} />
                <MetaRow icon={Box} label="Component QID" value={item.component_q_id || "—"} mono />
                {item.component_code && (
                  <MetaRow icon={Box} label="Component Code" value={item.component_code} mono />
                )}
                <MetaRow icon={ClipboardList} label="Inspection Task" value={item.inspection_type_name || "—"} />
                {item.anomaly_ref_no && (
                  <MetaRow icon={AlertTriangle} label="Anomaly Ref" value={item.anomaly_ref_no} highlight />
                )}
                {item.sow_report_no && (
                  <MetaRow icon={FileBarChart2} label="SOW Report No" value={item.sow_report_no} mono />
                )}
                <MetaRow
                  icon={Calendar}
                  label="Date"
                  value={displayDate ? format(new Date(displayDate), "dd MMM yyyy") : "—"}
                />
                <MetaRow
                  icon={HardDrive}
                  label="Size / Type"
                  value={`${item.file_size > 0 ? formatBytes(item.file_size) : "—"} ${item.file_ext ? `• ${item.file_ext}` : ""}`}
                />
                <MetaRow icon={Radio} label="Source Device" value={item.device_source} />
              </div>
            </div>

            {item.description && (
              <div className="pt-3 border-t border-slate-800">
                <p className="text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1.5">
                  Details / Description
                </p>
                <p className="text-xs text-slate-300 leading-relaxed whitespace-pre-wrap">
                  {item.description}
                </p>
              </div>
            )}

            <div className="pt-3 border-t border-slate-800 flex flex-col gap-2">
              {onEdit && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="w-full border-slate-700 text-slate-200 hover:bg-slate-800 text-xs"
                  onClick={() => {
                    onClose();
                    onEdit(item);
                  }}
                >
                  Edit Attachment Metadata
                </Button>
              )}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function MetaRow({
  icon: Icon,
  label,
  value,
  mono,
  highlight,
}: {
  icon: any;
  label: string;
  value: string;
  mono?: boolean;
  highlight?: boolean;
}) {
  return (
    <div className="flex items-start gap-2.5 p-2 rounded-lg bg-slate-950/60 border border-slate-800/80">
      <Icon className={cn("h-3.5 w-3.5 mt-0.5 shrink-0", highlight ? "text-red-400" : "text-slate-400")} />
      <div className="min-w-0">
        <p className="text-[10px] text-slate-500 font-semibold">{label}</p>
        <p
          className={cn(
            "text-xs font-medium break-words",
            highlight ? "text-red-300 font-bold" : "text-slate-200",
            mono && "font-mono"
          )}
        >
          {value}
        </p>
      </div>
    </div>
  );
}

// ─── Live Anomaly Report Preview & Print Modal ───────────────────────────────

interface LiveReportPreviewModalProps {
  open: boolean;
  onClose: () => void;
  report: LiveJobpackReport | null;
  blobUrl: string | null;
  isGenerating: boolean;
  error: string | null;
  onRegenerate: () => void;
}

export function LiveReportPreviewModal({
  open,
  onClose,
  report,
  blobUrl,
  isGenerating,
  error,
  onRegenerate,
}: LiveReportPreviewModalProps) {
  const iframeRef = useRef<HTMLIFrameElement>(null);

  const handlePrint = () => {
    if (iframeRef.current?.contentWindow) {
      iframeRef.current.contentWindow.focus();
      iframeRef.current.contentWindow.print();
    } else if (blobUrl && isSafePreviewUrl(blobUrl)) {
      const w = window.open(blobUrl, "_blank", "noopener,noreferrer");
      w?.focus();
    }
  };

  const handleDownloadPdf = () => {
    if (!blobUrl || !report || !isSafePreviewUrl(blobUrl)) return;
    const a = document.createElement("a");
    a.href = blobUrl;
    const safeName = sanitizeDownloadFileName(
      `${report.jobpack_name}_${report.structure_name}_Live_Anomaly_Report.pdf`.replace(/\s+/g, "_")
    );
    a.download = safeName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-[95vw] w-[1180px] h-[90vh] p-0 gap-0 overflow-hidden bg-slate-950 border-slate-800 flex flex-col">
        <DialogHeader className="px-5 py-3.5 border-b border-emerald-500/30 bg-gradient-to-r from-emerald-950 via-slate-900 to-slate-900 flex-row items-center justify-between space-y-0 shrink-0">
          <div className="flex items-center gap-3 min-w-0 pr-6">
            <div className="h-9 w-9 rounded-lg bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400 shrink-0">
              <Radio className="h-4 w-4 animate-pulse" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <DialogTitle className="text-sm font-bold text-white truncate">
                  {report?.title || "Live Anomaly Report"}
                </DialogTitle>
                <Badge className="bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-[10px] font-black uppercase tracking-wider shrink-0">
                  LIVE — NOT SAVED COPY
                </Badge>
              </div>
              <p className="text-[11px] text-emerald-200/70 truncate">
                Generated directly from live inspection & anomaly database
                {report ? ` • ${report.structure_name} • ${report.anomaly_count} anomalies` : ""}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 mr-8 shrink-0">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isGenerating}
              onClick={onRegenerate}
              className="h-8 text-xs border-slate-700 text-slate-200 hover:bg-slate-800"
            >
              <RefreshCw className={cn("h-3.5 w-3.5 mr-1.5", isGenerating && "animate-spin")} />
              Refresh Live
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={!blobUrl || isGenerating}
              onClick={handleDownloadPdf}
              variant="secondary"
              className="h-8 text-xs bg-slate-800 text-slate-100 hover:bg-slate-700 border border-slate-700"
            >
              <Download className="h-3.5 w-3.5 mr-1.5" />
              Save PDF
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={!blobUrl || isGenerating}
              onClick={handlePrint}
              className="h-8 text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
            >
              <Printer className="h-3.5 w-3.5 mr-1.5" />
              Print Live Report
            </Button>
          </div>
        </DialogHeader>

        <div className="flex-1 relative bg-slate-900 flex items-center justify-center overflow-hidden">
          {isGenerating ? (
            <div className="flex flex-col items-center gap-4 text-center p-8">
              <div className="relative">
                <div className="h-16 w-16 rounded-full border-4 border-emerald-500/20 border-t-emerald-500 animate-spin" />
                <FileBarChart2 className="h-6 w-6 text-emerald-400 absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2" />
              </div>
              <div>
                <p className="text-sm font-bold text-white">
                  Generating Live Anomaly Report...
                </p>
                <p className="text-xs text-slate-400 mt-1 max-w-sm">
                  Pulling real-time anomaly data, photos, and metadata for{" "}
                  <span className="text-emerald-400 font-semibold">{report?.jobpack_name}</span>.
                </p>
              </div>
            </div>
          ) : error ? (
            <div className="flex flex-col items-center gap-3 text-center p-8 max-w-md">
              <AlertTriangle className="h-12 w-12 text-amber-400" />
              <p className="text-sm font-bold text-white">Unable to generate live report</p>
              <p className="text-xs text-slate-400">{error}</p>
              <Button size="sm" onClick={onRegenerate} className="bg-emerald-600 hover:bg-emerald-700 text-white">
                Try Again
              </Button>
            </div>
          ) : blobUrl ? (
            <iframe
              ref={iframeRef}
              src={blobUrl}
              title="Live Anomaly Report PDF Preview"
              className="w-full h-full bg-white border-0"
            />
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
