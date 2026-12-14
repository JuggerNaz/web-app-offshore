"use client";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Camera, Video, Paperclip } from "lucide-react";
import { AttachmentSection } from "@/components/component/attachment-section";

interface EvidenceViewerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  item: any | null;
  viewMode: "anomalies" | "findings";
  qid?: string;
}

export function EvidenceViewerDialog({
  open,
  onOpenChange,
  item,
  viewMode,
  qid,
}: EvidenceViewerDialogProps) {
  if (!item) return null;

  const isAnomaly = viewMode === "anomalies";
  const refNo = item.anomaly_ref_no || `${isAnomaly ? "ANOM" : "FIND"}-${item.anomaly_id}`;
  const sourceId = item.anomaly_id;
  const inspectionId = item.inspection?.insp_id || item.inspection_id || item.insp_id;
  const counts = item.evidence_counts || { photos: 0, videos: 0, total: 0 };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="bg-card text-foreground border-border max-w-4xl max-h-[88vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
            <div>
              <DialogTitle className="flex items-center gap-2 text-lg font-bold">
                <Paperclip className="h-5 w-5 text-primary" />
                Evidence &amp; Attachments Viewer
              </DialogTitle>
              <DialogDescription className="text-muted-foreground mt-1 flex flex-wrap items-center gap-2">
                <span className="font-mono font-semibold text-foreground">{refNo}</span>
                {qid && (
                  <>
                    <span>•</span>
                    <span className="font-mono text-xs">QID: {qid}</span>
                  </>
                )}
              </DialogDescription>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant="secondary" className="gap-1.5 font-mono text-xs">
                <Camera className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                {counts.photos} Photos
              </Badge>
              <Badge variant="secondary" className="gap-1.5 font-mono text-xs">
                <Video className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" />
                {counts.videos} Videos
              </Badge>
            </div>
          </div>
        </DialogHeader>

        <div className="pt-2">
          <AttachmentSection
            sourceId={sourceId}
            sourceType="anomaly"
            inspectionId={inspectionId}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}
