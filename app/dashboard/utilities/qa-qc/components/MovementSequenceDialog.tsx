"use client";

import React, { useState, useEffect, useMemo } from "react";
import { createClient } from "@/utils/supabase/client";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  GripVertical,
  ArrowUp,
  ArrowDown,
  ArrowUpToLine,
  ArrowDownToLine,
  Plus,
  Trash2,
  Undo2,
  Wand2,
  Save,
  Loader2,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Navigation,
  ArrowUpDown,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { parseClientDate } from "@/utils/client-date";
import {
  analyzeMovementSequence,
  extractWorksiteWindows,
  getStandardMovementOptions,
} from "@/utils/qaqc-dive-movements";
import { InspectionModeBadge } from "./InspectionModeBadge";

interface MovementSequenceDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: "ROV" | "Diving";
  diveCategory: "ROV" | "Air" | "Bell";
  jobId: number | null;
  jobNo: string;
  jobInfo?: any;
  focusMovementId?: number | null;
  onSaved: () => void;
}

interface EditableMovementNode {
  localKey: string;
  movement_id: number | null; // null = newly inserted
  movement_type: string;
  movement_time_local: string; // DD-MM-YYYY HH:MM:SS
  depth_meters: string;
  remarks: string;
  originalType: string;
  originalTimeLocal: string;
  originalTimeRaw: string;
  originalDepth: string;
  originalRemarks: string;
}

function formatToLocalDDMMYYYYHHMMSS(ts: string | null | undefined): string {
  if (!ts) return "";
  const d = parseClientDate(ts);
  if (isNaN(d.getTime())) return String(ts);
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, "0");
  const min = String(d.getMinutes()).padStart(2, "0");
  const ss = String(d.getSeconds()).padStart(2, "0");
  return `${dd}-${mm}-${yyyy} ${hh}:${min}:${ss}`;
}

function formatDateObjToLocal(d: Date): string {
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, "0");
  const min = String(d.getMinutes()).padStart(2, "0");
  const ss = String(d.getSeconds()).padStart(2, "0");
  return `${dd}-${mm}-${yyyy} ${hh}:${min}:${ss}`;
}

function parseLocalToDate(localStr: string): Date | null {
  const m = String(localStr || "").trim().match(/^(\d{1,2})-(\d{1,2})-(\d{4})\s+(\d{1,2}):(\d{2}):(\d{2})$/);
  if (!m) return null;
  const [, dd, mm, yyyy, hh, min, ss] = m;
  const d = new Date(Number(yyyy), Number(mm) - 1, Number(dd), Number(hh), Number(min), Number(ss));
  return isNaN(d.getTime()) ? null : d;
}

function parseLocalToUtcIso(localStr: string, fallbackRaw: string): string {
  const d = parseLocalToDate(localStr);
  return d ? d.toISOString() : fallbackRaw || new Date().toISOString();
}

export function MovementSequenceDialog({
  open,
  onOpenChange,
  mode,
  diveCategory,
  jobId,
  jobNo,
  jobInfo,
  focusMovementId,
  onSaved,
}: MovementSequenceDialogProps) {
  const supabase = createClient();
  const [loading, setLoading] = useState(false);
  const [nodes, setNodes] = useState<EditableMovementNode[]>([]);
  const [deletedNodes, setDeletedNodes] = useState<EditableMovementNode[]>([]);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [jobInspWindow, setJobInspWindow] = useState<{ count: number; minTime: string; maxTime: string } | null>(null);

  const movementOptions = useMemo(() => getStandardMovementOptions(diveCategory), [diveCategory]);

  useEffect(() => {
    if (open && jobId) {
      loadMovements(jobId);
    }
  }, [open, jobId, mode]);

  const loadMovements = async (targetJobId: number) => {
    setLoading(true);
    setDeletedNodes([]);
    try {
      const table = mode === "ROV" ? "insp_rov_movements" : "insp_dive_movements";
      const fkCol = mode === "ROV" ? "rov_job_id" : "dive_job_id";

      const [movRes, recRes] = await Promise.all([
        supabase.from(table).select("*").eq(fkCol, targetJobId),
        supabase
          .from("insp_records")
          .select("insp_id, inspection_date, inspection_time")
          .eq(fkCol, targetJobId),
      ]);

      if (movRes.error) throw movRes.error;

      const sorted = [...(movRes.data || [])].sort((a, b) => {
        const da = parseClientDate(a.movement_time).getTime() || 0;
        const db = parseClientDate(b.movement_time).getTime() || 0;
        if (da !== db) return da - db;
        return Number(a.movement_id) - Number(b.movement_id);
      });

      const built: EditableMovementNode[] = sorted.map((m: any) => {
        const localStr = formatToLocalDDMMYYYYHHMMSS(m.movement_time);
        const depthStr = m.depth_meters !== null && m.depth_meters !== undefined ? String(m.depth_meters) : "";
        const remStr = m.remarks || "";
        return {
          localKey: `mov-${m.movement_id}`,
          movement_id: m.movement_id,
          movement_type: m.movement_type || movementOptions[0],
          movement_time_local: localStr,
          depth_meters: depthStr,
          remarks: remStr,
          originalType: m.movement_type || movementOptions[0],
          originalTimeLocal: localStr,
          originalTimeRaw: m.movement_time || "",
          originalDepth: depthStr,
          originalRemarks: remStr,
        };
      });
      setNodes(built);

      const recs = recRes.data || [];
      if (recs.length > 0) {
        const times = recs
          .map((r: any) => `${r.inspection_date || ""} ${r.inspection_time || ""}`.trim())
          .filter(Boolean)
          .sort();
        setJobInspWindow({
          count: recs.length,
          minTime: times[0] || "—",
          maxTime: times[times.length - 1] || "—",
        });
      } else {
        setJobInspWindow(null);
      }
    } catch (err: any) {
      console.error("Failed to load movements:", err);
      toast.error(err?.message || "Failed to load movement logs");
    } finally {
      setLoading(false);
    }
  };

  // Run sequence & worksite diagnostics live on current edited nodes
  const diagnostics = useMemo(() => {
    const pseudoMovs = nodes.map((n, idx) => ({
      movement_id: n.movement_id ?? -(idx + 1),
      movement_type: n.movement_type,
      movement_time: parseLocalToUtcIso(n.movement_time_local, n.originalTimeRaw),
    }));
    const seqMap = analyzeMovementSequence(pseudoMovs, diveCategory);
    const windows = extractWorksiteWindows(pseudoMovs, diveCategory);
    return { seqMap, windows, pseudoMovs };
  }, [nodes, diveCategory]);

  const errorCount = useMemo(() => {
    let c = 0;
    diagnostics.seqMap.forEach((v) => {
      if (v.hasError) c++;
    });
    return c;
  }, [diagnostics]);

  const moveNode = (fromIdx: number, toIdx: number) => {
    if (fromIdx === toIdx || toIdx < 0 || toIdx >= nodes.length) return;
    setNodes((prev) => {
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);

      const prevNode = toIdx > 0 ? next[toIdx - 1] : null;
      const nextNode = toIdx < next.length - 1 ? next[toIdx + 1] : null;
      const prevD = prevNode ? parseLocalToDate(prevNode.movement_time_local) : null;
      const nextD = nextNode ? parseLocalToDate(nextNode.movement_time_local) : null;

      let recDate: Date | null = null;
      if (prevD && nextD) {
        recDate = new Date(Math.round((prevD.getTime() + nextD.getTime()) / 2));
      } else if (prevD) {
        recDate = new Date(prevD.getTime() + 60000);
      } else if (nextD) {
        recDate = new Date(nextD.getTime() - 60000);
      }

      if (recDate) {
        next[toIdx] = { ...moved, movement_time_local: formatDateObjToLocal(recDate) };
        toast.info(`Moved "${moved.movement_type}" → adjusted timestamp to ${next[toIdx].movement_time_local}`);
      }
      return next;
    });
  };

  const insertMovementAt = (insertIdx: number, suggestedType?: string) => {
    const prevNode = insertIdx > 0 ? nodes[insertIdx - 1] : null;
    const nextNode = insertIdx < nodes.length ? nodes[insertIdx] : null;
    const prevD = prevNode ? parseLocalToDate(prevNode.movement_time_local) : null;
    const nextD = nextNode ? parseLocalToDate(nextNode.movement_time_local) : null;

    let targetDate = new Date();
    if (prevD && nextD) {
      targetDate = new Date(Math.round((prevD.getTime() + nextD.getTime()) / 2));
    } else if (prevD) {
      targetDate = new Date(prevD.getTime() + 60000);
    } else if (nextD) {
      targetDate = new Date(nextD.getTime() - 60000);
    } else if (jobInfo?.deployment_date || jobInfo?.dive_date) {
      const baseD = parseClientDate(jobInfo.deployment_date || jobInfo.dive_date);
      if (!isNaN(baseD.getTime())) targetDate = baseD;
    }

    const defaultType =
      suggestedType ||
      movementOptions[Math.min(insertIdx, movementOptions.length - 1)] ||
      movementOptions[0];

    const newNode: EditableMovementNode = {
      localKey: `new-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      movement_id: null,
      movement_type: defaultType,
      movement_time_local: formatDateObjToLocal(targetDate),
      depth_meters: "",
      remarks: "",
      originalType: "",
      originalTimeLocal: "",
      originalTimeRaw: "",
      originalDepth: "",
      originalRemarks: "",
    };

    setNodes((prev) => {
      const next = [...prev];
      next.splice(insertIdx, 0, newNode);
      return next;
    });
    toast.success(`Inserted "${defaultType}" at #${insertIdx + 1}`);
  };

  const handleGenerateStandardSequence = () => {
    const baseDateStr = jobInfo?.deployment_date || jobInfo?.dive_date || new Date().toISOString();
    const baseDate = parseClientDate(baseDateStr);
    const startRef = !isNaN(baseDate.getTime()) ? new Date(baseDate) : new Date();

    if (jobInfo?.start_time) {
      const m = String(jobInfo.start_time).match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/);
      if (m) startRef.setHours(Number(m[1]), Number(m[2]), Number(m[3] || 0), 0);
    }

    const template =
      diveCategory === "ROV"
        ? ["Rov Launched", "Rov at the Worksite", "Rov Leaving the Worksite", "Rov Recovered"]
        : diveCategory === "Bell"
        ? ["Left Surface", "Bell at Working Depth", "Diver Locked Out", "Diver Locked In", "Bell Left Bottom", "Bell on Surface"]
        : ["Left Surface", "Diver at Worksite", "Diver Left Worksite", "Arrived Surface"];

    const generated: EditableMovementNode[] = template.map((t, i) => {
      const dt = new Date(startRef.getTime() + i * 15 * 60000);
      return {
        localKey: `gen-${Date.now()}-${i}`,
        movement_id: null,
        movement_type: t,
        movement_time_local: formatDateObjToLocal(dt),
        depth_meters: "",
        remarks: "Generated via QA-QC",
        originalType: "",
        originalTimeLocal: "",
        originalTimeRaw: "",
        originalDepth: "",
        originalRemarks: "",
      };
    });

    setNodes(generated);
    toast.success(`Generated ${generated.length} standard ${diveCategory} movement steps. Adjust timestamps if needed, then Save.`);
  };

  const handleSortByTime = () => {
    setNodes((prev) =>
      [...prev].sort((a, b) => {
        const da = parseLocalToDate(a.movement_time_local)?.getTime() || 0;
        const db = parseLocalToDate(b.movement_time_local)?.getTime() || 0;
        return da - db;
      })
    );
    toast.success("Sorted movements chronologically");
  };

  const handleDeleteNode = (node: EditableMovementNode) => {
    setNodes((prev) => prev.filter((n) => n.localKey !== node.localKey));
    if (node.movement_id !== null) {
      setDeletedNodes((prev) => [...prev, node]);
    }
    toast.info(`Removed "${node.movement_type}". Click Save to apply.`);
  };

  const handleUndoDelete = (node: EditableMovementNode) => {
    setDeletedNodes((prev) => prev.filter((d) => d.localKey !== node.localKey));
    setNodes((prev) => [...prev, node]);
  };

  const updateNode = (localKey: string, patch: Partial<EditableMovementNode>) => {
    setNodes((prev) => prev.map((n) => (n.localKey === localKey ? { ...n, ...patch } : n)));
  };

  const handleSave = async () => {
    if (!jobId) return;
    setIsSaving(true);
    const table = mode === "ROV" ? "insp_rov_movements" : "insp_dive_movements";
    const fkCol = mode === "ROV" ? "rov_job_id" : "dive_job_id";

    try {
      // 1. Delete removed rows
      if (deletedNodes.length > 0) {
        const delIds = deletedNodes.map((d) => d.movement_id).filter(Boolean);
        if (delIds.length > 0) {
          const { error: delErr } = await supabase.from(table).delete().in("movement_id", delIds);
          if (delErr) throw delErr;
        }
      }

      // 2. Insert new rows
      const newNodes = nodes.filter((n) => n.movement_id === null);
      if (newNodes.length > 0) {
        const inserts = newNodes.map((n) => ({
          [fkCol]: jobId,
          movement_type: n.movement_type,
          movement_time: parseLocalToUtcIso(n.movement_time_local, ""),
          depth_meters: n.depth_meters.trim() ? Number(n.depth_meters) : null,
          remarks: n.remarks.trim() || null,
        }));
        const { error: insErr } = await supabase.from(table).insert(inserts);
        if (insErr) throw insErr;
      }

      // 3. Update changed existing rows
      const changedExisting = nodes.filter(
        (n) =>
          n.movement_id !== null &&
          (n.movement_type !== n.originalType ||
            n.movement_time_local !== n.originalTimeLocal ||
            n.depth_meters !== n.originalDepth ||
            n.remarks !== n.originalRemarks)
      );
      for (const n of changedExisting) {
        const { error: updErr } = await supabase
          .from(table)
          .update({
            movement_type: n.movement_type,
            movement_time: parseLocalToUtcIso(n.movement_time_local, n.originalTimeRaw),
            depth_meters: n.depth_meters.trim() ? Number(n.depth_meters) : null,
            remarks: n.remarks.trim() || null,
          })
          .eq("movement_id", n.movement_id);
        if (updErr) throw updErr;
      }

      toast.success(
        `Saved movement timeline (${newNodes.length} added, ${changedExisting.length} updated, ${deletedNodes.length} deleted)`
      );
      onSaved();
      onOpenChange(false);
    } catch (err: any) {
      console.error("Failed to save movements:", err);
      toast.error(err?.message || "Failed to save movement changes");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[960px] max-h-[92vh] flex flex-col p-0 rounded-2xl overflow-hidden">
        <DialogHeader className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/80 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
            <div>
              <DialogTitle className="flex items-center gap-2 text-base sm:text-lg font-bold">
                <Navigation className="h-5 w-5 text-amber-600 dark:text-amber-400" />
                <span>Movement Sequence & Worksite Timeline — {jobNo}</span>
                <InspectionModeBadge rovJobId={mode === "ROV" ? 1 : null} diveJobId={mode === "Diving" ? 1 : null} />
                <Badge variant="outline" className="text-[10px] font-mono">
                  {diveCategory}
                </Badge>
              </DialogTitle>
              <DialogDescription className="text-xs mt-0.5">
                Reorder, insert missing steps, edit timestamps, or delete wrong movement entries. Worksite window is computed live.
              </DialogDescription>
            </div>
            <Badge
              variant="outline"
              className={cn(
                "text-xs font-bold",
                errorCount === 0 && diagnostics.windows.length > 0
                  ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300"
                  : "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300"
              )}
            >
              {errorCount > 0
                ? `${errorCount} Sequence Issue(s)`
                : diagnostics.windows.length === 0
                ? "No Worksite Window"
                : `${diagnostics.windows.length} Worksite Window(s)`}
            </Badge>
          </div>
        </DialogHeader>

        {/* Action Toolbar */}
        <div className="px-6 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => insertMovementAt(nodes.length)}
              disabled={loading}
              className="h-8 rounded-lg text-xs font-semibold gap-1.5 border-emerald-200 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-800 dark:text-emerald-300 dark:hover:bg-emerald-950/40"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Movement Step
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleSortByTime}
              disabled={loading || nodes.length < 2}
              className="h-8 rounded-lg text-xs font-semibold gap-1.5 border-blue-200 text-blue-700 hover:bg-blue-50 dark:border-blue-800 dark:text-blue-300 dark:hover:bg-blue-950/40"
            >
              <ArrowUpDown className="h-3.5 w-3.5" />
              Sort Chronologically
            </Button>
            {nodes.length === 0 && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleGenerateStandardSequence}
                disabled={loading}
                className="h-8 rounded-lg text-xs font-semibold gap-1.5 border-amber-200 text-amber-700 hover:bg-amber-50 dark:border-amber-800 dark:text-amber-300 dark:hover:bg-amber-950/40"
              >
                <Wand2 className="h-3.5 w-3.5" />
                Generate Standard {diveCategory} Sequence
              </Button>
            )}
          </div>

          {jobInspWindow && (
            <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
              Inspections ({jobInspWindow.count}): <strong className="text-slate-700 dark:text-slate-200">{jobInspWindow.minTime}</strong> →{" "}
              <strong className="text-slate-700 dark:text-slate-200">{jobInspWindow.maxTime}</strong>
            </div>
          )}
        </div>

        {/* Deleted Undo Banner */}
        {deletedNodes.length > 0 && (
          <div className="px-6 py-2 border-b border-rose-200 dark:border-rose-900/60 bg-rose-50/80 dark:bg-rose-950/30 flex flex-wrap items-center gap-2 text-xs text-rose-700 dark:text-rose-300 shrink-0">
            <Trash2 className="h-3.5 w-3.5 shrink-0" />
            <span className="font-semibold">{deletedNodes.length} movement(s) marked for deletion:</span>
            {deletedNodes.map((dn) => (
              <button
                key={dn.localKey}
                type="button"
                onClick={() => handleUndoDelete(dn)}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800 text-[11px] font-semibold hover:bg-rose-100"
              >
                <span>{dn.movement_type}</span>
                <Undo2 className="h-3 w-3" />
              </button>
            ))}
          </div>
        )}

        <ScrollArea className="flex-1 px-6 py-4 overflow-y-auto">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-16 gap-2">
              <Loader2 className="h-7 w-7 animate-spin text-amber-600" />
              <p className="text-xs text-slate-500">Loading movement timeline...</p>
            </div>
          ) : nodes.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center space-y-3">
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                No movement logs recorded for {jobNo}.
              </p>
              <p className="text-xs text-slate-500">
                Click &quot;Generate Standard {diveCategory} Sequence&quot; or &quot;Add Movement Step&quot; above to build the timeline.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {/* Worksite Window Preview Strip */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/60 px-3.5 py-2 flex flex-wrap items-center gap-2 text-xs">
                <span className="font-bold text-slate-700 dark:text-slate-200">Detected Worksite Window(s):</span>
                {diagnostics.windows.length === 0 ? (
                  <Badge className="bg-rose-600 text-white text-[10px]">None — Add At Worksite / Leaving Worksite</Badge>
                ) : (
                  diagnostics.windows.map((w, i) => (
                    <Badge
                      key={i}
                      variant="outline"
                      className="bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 font-mono text-[10px]"
                    >
                      {w.startLabel} → {w.endLabel}
                    </Badge>
                  ))
                )}
              </div>

              {nodes.map((node, idx) => {
                const pseudoId = node.movement_id ?? -(idx + 1);
                const diag = diagnostics.seqMap.get(pseudoId);
                const isFocused = focusMovementId && node.movement_id === focusMovementId;

                return (
                  <React.Fragment key={node.localKey}>
                    {diag?.suggestedInsertBefore && (
                      <div className="flex justify-center py-0.5">
                        <button
                          type="button"
                          onClick={() => insertMovementAt(idx, diag.suggestedInsertBefore)}
                          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-dashed border-amber-400 bg-amber-50/80 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 text-[11px] font-semibold hover:bg-amber-100 transition-colors"
                        >
                          <Plus className="h-3 w-3" />
                          Insert Missing Step Here: &quot;{diag.suggestedInsertBefore}&quot;
                        </button>
                      </div>
                    )}

                    <div
                      draggable
                      onDragStart={() => setDragIndex(idx)}
                      onDragOver={(e) => {
                        e.preventDefault();
                        setDragOverIndex(idx);
                      }}
                      onDragLeave={() => setDragOverIndex(null)}
                      onDrop={() => {
                        if (dragIndex !== null && dragIndex !== idx) {
                          moveNode(dragIndex, idx);
                        }
                        setDragIndex(null);
                        setDragOverIndex(null);
                      }}
                      className={cn(
                        "rounded-xl border p-3 transition-all",
                        diag?.hasError
                          ? "border-rose-300 dark:border-rose-800 bg-rose-50/60 dark:bg-rose-950/25"
                          : "border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900",
                        isFocused && "ring-2 ring-amber-500",
                        dragOverIndex === idx && "border-blue-500 ring-2 ring-blue-400/50"
                      )}
                    >
                      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
                        {/* Left: Handle + Order + Movement Type */}
                        <div className="flex items-start gap-2.5 min-w-0 flex-1">
                          <div className="cursor-grab active:cursor-grabbing text-slate-400 hover:text-slate-600 pt-1.5 shrink-0">
                            <GripVertical className="h-4 w-4" />
                          </div>

                          <div className="space-y-1.5 min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <Badge variant="secondary" className="font-mono text-[10px] px-1.5 py-0 h-4">
                                #{idx + 1}
                              </Badge>
                              <span className="font-mono text-[11px] text-slate-500">
                                {node.movement_id ? `Mov #${node.movement_id}` : "NEW"}
                              </span>

                              <Select
                                value={node.movement_type}
                                onValueChange={(v) => updateNode(node.localKey, { movement_type: v })}
                              >
                                <SelectTrigger className="h-7.5 w-[210px] text-xs font-semibold rounded-lg">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  {movementOptions.map((opt) => (
                                    <SelectItem key={opt} value={opt} className="text-xs">
                                      {opt}
                                    </SelectItem>
                                  ))}
                                  {!movementOptions.includes(node.movement_type) && (
                                    <SelectItem value={node.movement_type} className="text-xs">
                                      {node.movement_type}
                                    </SelectItem>
                                  )}
                                </SelectContent>
                              </Select>

                              {diag?.hasError ? (
                                <Badge className="bg-rose-600 text-white text-[10px] gap-1">
                                  <AlertTriangle className="h-3 w-3" /> Sequence Error
                                </Badge>
                              ) : (
                                <Badge
                                  variant="outline"
                                  className="text-emerald-600 border-emerald-200 bg-emerald-50 dark:bg-emerald-950/40 dark:text-emerald-300 text-[10px] gap-1"
                                >
                                  <CheckCircle2 className="h-3 w-3" /> OK
                                </Badge>
                              )}
                            </div>

                            {diag?.hasError && (
                              <div className="text-[11px] text-rose-700 dark:text-rose-300 font-medium space-y-0.5">
                                {diag.reasons.map((r, rIdx) => (
                                  <p key={rIdx}>• {r}</p>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Right: Timestamp + Depth + Reorder + Delete */}
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <div className="flex items-center gap-1">
                            <Clock className="h-3 w-3 text-slate-400" />
                            <Input
                              value={node.movement_time_local}
                              onChange={(e) => updateNode(node.localKey, { movement_time_local: e.target.value })}
                              placeholder="DD-MM-YYYY HH:MM:SS"
                              className="h-7.5 w-[160px] text-[11px] font-mono rounded-lg"
                              title="Timestamp (DD-MM-YYYY HH:MM:SS)"
                            />
                          </div>

                          <Input
                            value={node.depth_meters}
                            onChange={(e) => updateNode(node.localKey, { depth_meters: e.target.value })}
                            placeholder="Depth(m)"
                            className="h-7.5 w-[72px] text-[11px] font-mono rounded-lg"
                            title="Depth (m)"
                          />

                          <div className="flex items-center border border-slate-200 dark:border-slate-700 rounded-lg overflow-hidden bg-slate-50 dark:bg-slate-800">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => moveNode(idx, 0)}
                              title="Move to Top"
                              className="p-1.5 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-30"
                            >
                              <ArrowUpToLine className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => moveNode(idx, idx - 1)}
                              title="Move Up"
                              className="p-1.5 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-30"
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === nodes.length - 1}
                              onClick={() => moveNode(idx, idx + 1)}
                              title="Move Down"
                              className="p-1.5 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-30"
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === nodes.length - 1}
                              onClick={() => moveNode(idx, nodes.length - 1)}
                              title="Move to Bottom"
                              className="p-1.5 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-30"
                            >
                              <ArrowDownToLine className="h-3.5 w-3.5" />
                            </button>
                          </div>

                          <button
                            type="button"
                            onClick={() => insertMovementAt(idx + 1)}
                            title="Insert movement after this step"
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDeleteNode(node)}
                            title="Delete wrongly entered movement"
                            className="p-1.5 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-900/50 transition-colors"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </React.Fragment>
                );
              })}
            </div>
          )}
        </ScrollArea>

        <DialogFooter className="px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/80 shrink-0">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isSaving} className="rounded-xl text-xs">
            Cancel
          </Button>
          <Button
            onClick={handleSave}
            disabled={isSaving || loading}
            className="bg-amber-600 hover:bg-amber-700 text-white gap-1.5 rounded-xl text-xs font-bold"
          >
            {isSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            Save Movement Timeline
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
