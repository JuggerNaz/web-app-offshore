"use client";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import {
  Download,
  Edit3,
  Eye,
  MoreHorizontal,
  Printer,
  Trash2,
} from "lucide-react";
import type { HubAttachmentItem } from "./types";

interface AttachmentActionMenuProps {
  item: HubAttachmentItem;
  onView: (item: HubAttachmentItem) => void;
  onDownload: (item: HubAttachmentItem) => void;
  onEdit: (item: HubAttachmentItem) => void;
  onDelete: (item: HubAttachmentItem) => void;
  onPrintLiveAnomaly?: (item: HubAttachmentItem) => void;
  compact?: boolean;
}

export function AttachmentActionMenu({
  item,
  onView,
  onDownload,
  onEdit,
  onDelete,
  onPrintLiveAnomaly,
  compact,
}: AttachmentActionMenuProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={(e) => e.stopPropagation()}
          className={
            compact
              ? "h-7 w-7 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 dark:hover:text-white"
              : "h-8 w-8 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 dark:hover:text-white"
          }
          title="More actions"
        >
          <MoreHorizontal className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-52 rounded-xl border-slate-200 dark:border-slate-800 shadow-lg"
        onClick={(e) => e.stopPropagation()}
      >
        {item.is_live_report ? (
          <DropdownMenuItem
            onClick={() => onPrintLiveAnomaly?.(item)}
            className="gap-2 cursor-pointer text-xs font-semibold text-emerald-700 dark:text-emerald-400"
          >
            <Printer className="h-3.5 w-3.5" />
            View &amp; Print Live Report
          </DropdownMenuItem>
        ) : (
          <>
            <DropdownMenuItem
              onClick={() => onView(item)}
              className="gap-2 cursor-pointer text-xs font-medium"
            >
              <Eye className="h-3.5 w-3.5 text-blue-500" />
              View / Preview
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => onDownload(item)}
              className="gap-2 cursor-pointer text-xs font-medium"
            >
              <Download className="h-3.5 w-3.5 text-emerald-500" />
              Download
            </DropdownMenuItem>
            {item.has_anomaly && item.anomaly_id && onPrintLiveAnomaly && (
              <DropdownMenuItem
                onClick={() => onPrintLiveAnomaly(item)}
                className="gap-2 cursor-pointer text-xs font-medium text-emerald-700 dark:text-emerald-400"
              >
                <Printer className="h-3.5 w-3.5" />
                Print Live Anomaly Report
              </DropdownMenuItem>
            )}
            <DropdownMenuItem
              onClick={() => onEdit(item)}
              className="gap-2 cursor-pointer text-xs font-medium"
            >
              <Edit3 className="h-3.5 w-3.5 text-amber-500" />
              Edit Details
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={() => onDelete(item)}
              className="gap-2 cursor-pointer text-xs font-medium text-red-600 focus:text-red-600 focus:bg-red-50 dark:focus:bg-red-950/40"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
