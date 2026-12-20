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
  Clock,
  Wand2,
  Save,
  Loader2,
  AlertTriangle,
  CheckCircle2,
  Navigation,
  Plus,
  Trash2,
  Undo2,
  GripVertical,
  ArrowUp,
  ArrowDown,
  GitBranch,
  MapPin,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { parseClientDate } from "@/utils/client-date";
import {
  MovementValidationIssue,
  extractWorksiteWindows,
  getStandardMovementOptions,
  isWorksiteStartMovement,
  isWorksiteEndMovement,
} from "@/utils/qaqc-dive-movements";
import { InspectionModeBadge } from "./InspectionModeBadge";

interface WorksiteTimeFixDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  issue: MovementValidationIssue | null;
  jobRecords?: any[];
  allJobs?: Array<{ id: number; mode: "ROV" | "Diving"; label: string; date: string }>;
  onSaved: () => void;
}

interface TreeMovementItem {
  localKey: string;
  movement_id: number | null;
  movement_type: string;
  time_local: string; // DD-MM-YYYY HH:MM:SS
  originalType: string;
  originalTimeLocal: string;
  originalTimeRaw: string;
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

function formatTsToLocal(ts: string | null | undefined): string {
  if (!ts) return "";
  const d = parseClientDate(ts);
  if (isNaN(d.getTime())) return String(ts);
  return formatDateObjToLocal(d);
}

function parseLocalToDate(localStr: string): Date | null {
  const m = String(localStr || "").trim().match(/^(\d{1,2})-(\d{1,2})-(\d{4})\s+(\d{1,2}):(\d{2}):(\d{2})$/);
  if (!m) return null;
  const [, dd, mm, yyyy, hh, min, ss] = m;
  const d = new Date(Number(yyyy), Number(mm) - 1, Number(dd), Number(hh), Number(min), Number(ss));
  return isNaN(d.getTime()) ? null : d;
}

function formatDateToYYYYMMDD(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function formatDateToHHMMSS(d: Date): string {
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}:${String(d.getSeconds()).padStart(2, "0")}`;
}

function parseInspToLocal(rec: any): string {
  const dateStr = rec?.inspection_date ? String(rec.inspection_date).trim() : "";
  const timeStr = rec?.inspection_time ? String(rec.inspection_time).trim() : "";
  const dMatch = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})/);
  const tMatch = timeStr.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (dMatch && tMatch) {
    return `${dMatch[3]}-${dMatch[2]}-${dMatch[1]} ${String(tMatch[1]).padStart(2, "0")}:${tMatch[2]}:${tMatch[3] || "00"}`;
  }
  if (dMatch) return `${dMatch[3]}-${dMatch[2]}-${dMatch[1]} 00:00:00`;
  return "";
}

export function WorksiteTimeFixDialog({
  open,
  onOpenChange,
  issue,
  jobRecords = [],
  allJobs = [],
  onSaved,
}: WorksiteTimeFixDialogProps) {
  const supabase = createClient();

  const [movements, setMovements] = useState<TreeMovementItem[]>([]);
  const [deletedMovs, setDeletedMovs] = useState<TreeMovementItem[]>([]);
  const [targetInspLocal, setTargetInspLocal] = useState("");
  const [targetJobKey, setTargetJobKey] = useState(""); // e.g. "ROV:12" or "Diving:5"
  const [syncVideoLog, setSyncVideoLog] = useState(true);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const movementOptions = useMemo(
    () => getStandardMovementOptions(issue?.diveCategory || "ROV"),
    [issue?.diveCategory]
  );

  useEffect(() => {
    if (!open || !issue) return;
    setDeletedMovs([]);

    const sortedMovs = [...(issue.jobMovements || [])].sort((a, b) => {
      const da = parseClientDate(a.movement_time).getTime() || 0;
      const db = parseClientDate(b.movement_time).getTime() || 0;
      return da - db;
    });

    setMovements(
      sortedMovs.map((m: any) => {
        const localStr = formatTsToLocal(m.movement_time);
        return {
          localKey: `mov-${m.movement_id}`,
          movement_id: m.movement_id,
          movement_type: m.movement_type,
          time_local: localStr,
          originalType: m.movement_type,
          originalTimeLocal: localStr,
          originalTimeRaw: m.movement_time || "",
        };
      })
    );

    const currLocal = parseInspToLocal(issue.rawRecord) || issue.timestamp;
    setTargetInspLocal(currLocal);

    const jId = issue.rovJobId || issue.diveJobId;
    setTargetJobKey(jId ? `${issue.mode}:${jId}` : "");
  }, [open, issue]);

  // Live worksite windows from current edited movements
  const liveWindows = useMemo(() => {
    if (!issue) return [];
    const pseudo = movements.map((m, idx) => ({
      movement_id: m.movement_id ?? -(idx + 1),
      movement_type: m.movement_type,
      movement_time: (parseLocalToDate(m.time_local) || new Date()).toISOString(),
    }));
    return extractWorksiteWindows(pseudo, issue.diveCategory);
  }, [movements, issue]);

  const targetInspDateObj = useMemo(() => parseLocalToDate(targetInspLocal), [targetInspLocal]);

  const isTargetInsideWorksite = useMemo(() => {
    if (!targetInspDateObj || liveWindows.length === 0) return false;
    const ep = targetInspDateObj.getTime();
    return liveWindows.some((w) => (w.endEpoch !== null ? ep >= w.startEpoch && ep <= w.endEpoch : ep >= w.startEpoch));
  }, [targetInspDateObj, liveWindows]);

  // Sibling inspections for this job (excluding the target inspection being fixed)
  const siblingInspections = useMemo(() => {
    if (!issue) return [];
    return (jobRecords || [])
      .filter((r) => Number(r.insp_id) !== Number(issue.inspId))
      .map((r) => {
        const local = parseInspToLocal(r);
        const d = parseLocalToDate(local);
        const qid = (Array.isArray(r.component) ? r.component[0]?.q_id : r.component?.q_id) || `Insp #${r.insp_id}`;
        return { insp_id: r.insp_id, qid, local, epoch: d ? d.getTime() : 0 };
      })
      .sort((a, b) => a.epoch - b.epoch);
  }, [jobRecords, issue]);

  // Gap diagnostic explanation
  const discrepancyNote = useMemo(() => {
    if (!targetInspDateObj || liveWindows.length === 0) return null;
    const ep = targetInspDateObj.getTime();
    const w = liveWindows[0];
    const diffMs = ep < w.startEpoch ? w.startEpoch - ep : w.endEpoch && ep > w.endEpoch ? ep - w.endEpoch : 0;
    if (diffMs === 0) return null;
    const totalMin = Math.round(diffMs / 60000);
    const hours = Math.floor(totalMin / 60);
    const mins = totalMin % 60;
    const days = Math.floor(hours / 24);
    const remHours = hours % 24;
    const span =
      days > 0
        ? `${days}d ${remHours}h ${mins}m`
        : hours > 0
        ? `${hours}h ${mins}m`
        : `${mins}m`;
    const side = ep < w.startEpoch ? "before" : "after";
    return `Recorded ${span} ${side} the worksite window. This happens if either the movement log date/time, the inspection date/time, or the assigned Dive/ROV job was entered incorrectly.`;
  }, [targetInspDateObj, liveWindows]);

  if (!issue) return null;

  const moveMovement = (fromIdx: number, toIdx: number) => {
    if (fromIdx === toIdx || toIdx < 0 || toIdx >= movements.length) return;
    setMovements((prev) => {
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);

      const prevM = toIdx > 0 ? next[toIdx - 1] : null;
      const nextM = toIdx < next.length - 1 ? next[toIdx + 1] : null;
      const prevD = prevM ? parseLocalToDate(prevM.time_local) : null;
      const nextD = nextM ? parseLocalToDate(nextM.time_local) : null;
      let recD: Date | null = null;
      if (prevD && nextD) recD = new Date(Math.round((prevD.getTime() + nextD.getTime()) / 2));
      else if (prevD) recD = new Date(prevD.getTime() + 60000);
      else if (nextD) recD = new Date(nextD.getTime() - 60000);

      if (recD) next[toIdx] = { ...moved, time_local: formatDateObjToLocal(recD) };
      return next;
    });
  };

  const insertMovementAt = (idx: number, defaultType?: string) => {
    const prevM = idx > 0 ? movements[idx - 1] : null;
    const nextM = idx < movements.length ? movements[idx] : null;
    const prevD = prevM ? parseLocalToDate(prevM.time_local) : null;
    const nextD = nextM ? parseLocalToDate(nextM.time_local) : null;

    let dt = new Date();
    if (prevD && nextD) dt = new Date(Math.round((prevD.getTime() + nextD.getTime()) / 2));
    else if (prevD) dt = new Date(prevD.getTime() + 60000);
    else if (nextD) dt = new Date(nextD.getTime() - 60000);

    const newItem: TreeMovementItem = {
      localKey: `new-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      movement_id: null,
      movement_type: defaultType || movementOptions[Math.min(idx, movementOptions.length - 1)] || movementOptions[0],
      time_local: formatDateObjToLocal(dt),
      originalType: "",
      originalTimeLocal: "",
      originalTimeRaw: "",
    };

    setMovements((prev) => {
      const next = [...prev];
      next.splice(idx, 0, newItem);
      return next;
    });
  };

  const deleteMovement = (item: TreeMovementItem) => {
    setMovements((prev) => prev.filter((m) => m.localKey !== item.localKey));
    if (item.movement_id !== null) setDeletedMovs((prev) => [...prev, item]);
  };

  const undoDeleteMovement = (item: TreeMovementItem) => {
    setDeletedMovs((prev) => prev.filter((d) => d.localKey !== item.localKey));
    setMovements((prev) => [...prev, item]);
  };

  const placeInspectionBetween = (startEpoch: number, endEpoch: number | null) => {
    const targetEp = endEpoch !== null ? Math.round((startEpoch + endEpoch) / 2) : startEpoch + 15000;
    const localStr = formatDateObjToLocal(new Date(targetEp));
    setTargetInspLocal(localStr);
    toast.info(`Placed Insp #${issue.inspId} inside worksite at ${localStr}`);
  };

  const handleSave = async () => {
    if (!issue.inspId) return;
    const parsedTarget = parseLocalToDate(targetInspLocal);
    if (!parsedTarget) {
      toast.error("Please enter a valid Inspection timestamp (DD-MM-YYYY HH:MM:SS)");
      return;
    }

    setIsSaving(true);
    const table = issue.mode === "ROV" ? "insp_rov_movements" : "insp_dive_movements";
    const fkCol = issue.mode === "ROV" ? "rov_job_id" : "dive_job_id";
    const jobId = issue.rovJobId || issue.diveJobId;

    try {
      // 1. Save any deleted movements
      if (deletedMovs.length > 0) {
        const delIds = deletedMovs.map((d) => d.movement_id).filter(Boolean);
        if (delIds.length > 0) {
          const { error } = await supabase.from(table).delete().in("movement_id", delIds);
          if (error) throw error;
        }
      }

      // 2. Insert any new movements
      const newMovs = movements.filter((m) => m.movement_id === null);
      if (newMovs.length > 0 && jobId) {
        const { error } = await supabase.from(table).insert(
          newMovs.map((m) => ({
            [fkCol]: jobId,
            movement_type: m.movement_type,
            movement_time: (parseLocalToDate(m.time_local) || new Date()).toISOString(),
          }))
        );
        if (error) throw error;
      }

      // 3. Update any modified existing movements
      const changedMovs = movements.filter(
        (m) =>
          m.movement_id !== null &&
          (m.movement_type !== m.originalType || m.time_local !== m.originalTimeLocal)
      );
      for (const m of changedMovs) {
        const { error } = await supabase
          .from(table)
          .update({
            movement_type: m.movement_type,
            movement_time: (parseLocalToDate(m.time_local) || new Date()).toISOString(),
          })
          .eq("movement_id", m.movement_id);
        if (error) throw error;
      }

      // 4. Update the inspection record's date, time, and/or job assignment
      const inspUpdate: Record<string, any> = {
        inspection_date: formatDateToYYYYMMDD(parsedTarget),
        inspection_time: formatDateToHHMMSS(parsedTarget),
      };
      if (targetJobKey) {
        const [newMode, newIdStr] = targetJobKey.split(":");
        const newId = Number(newIdStr);
        if (newMode === "ROV") {
          inspUpdate.rov_job_id = newId;
          inspUpdate.dive_job_id = null;
        } else if (newMode === "Diving") {
          inspUpdate.dive_job_id = newId;
          inspUpdate.rov_job_id = null;
        }
      }

      const { error: inspErr } = await supabase
        .from("insp_records")
        .update(inspUpdate)
        .eq("insp_id", issue.inspId);
      if (inspErr) throw inspErr;

      if (syncVideoLog) {
        await supabase
          .from("insp_video_logs")
          .update({ event_time: parsedTarget.toISOString() })
          .eq("inspection_id", issue.inspId);
      }

      toast.success(`Saved timeline & worksite time for Insp #${issue.inspId}`);
      onSaved();
      onOpenChange(false);
    } catch (err: any) {
      toast.error(err?.message || "Failed to save changes");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[980px] max-h-[92vh] flex flex-col p-0 rounded-2xl overflow-hidden">
        <DialogHeader className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/80 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
            <div>
              <DialogTitle className="flex items-center gap-2 text-base sm:text-lg font-bold">
                <GitBranch className="h-5 w-5 text-amber-600 dark:text-amber-400" />
                <span>Diving / ROV Timeline Tree & Worksite Placement</span>
                <InspectionModeBadge
                  rovJobId={issue.mode === "ROV" ? 1 : null}
                  diveJobId={issue.mode === "Diving" ? 1 : null}
                />
              </DialogTitle>
              <DialogDescription className="text-xs mt-0.5">
                Inspect the full movement tree, drag/insert/edit/delete movements, or place Insp #{issue.inspId} directly inside the active worksite window.
              </DialogDescription>
            </div>
            <Badge
              variant="outline"
              className={cn(
                "text-xs font-bold",
                isTargetInsideWorksite
                  ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300"
                  : "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300"
              )}
            >
              {isTargetInsideWorksite ? "Inside Worksite Window" : "Outside Worksite Window"}
            </Badge>
          </div>
        </DialogHeader>

        {/* Inspection Target Bar */}
        <div className="px-6 py-3 border-b border-slate-200 dark:border-slate-800 bg-amber-50/60 dark:bg-amber-950/20 space-y-2 shrink-0">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
            <div>
              <span className="text-[10px] font-bold uppercase text-slate-500">Target Inspection Record</span>
              <div className="font-mono text-xs font-bold text-blue-700 dark:text-blue-300 mt-1">
                {issue.componentQid} (#{issue.inspId}) • Original: {issue.timestamp}
              </div>
            </div>

            <div>
              <label className="text-[10px] font-bold uppercase text-slate-500">
                Inspection Date & Time (DD-MM-YYYY HH:MM:SS)
              </label>
              <div className="flex items-center gap-1.5 mt-1">
                <Input
                  value={targetInspLocal}
                  onChange={(e) => setTargetInspLocal(e.target.value)}
                  className={cn(
                    "h-8 text-xs font-mono rounded-lg bg-white dark:bg-slate-900",
                    !isTargetInsideWorksite && "border-rose-400 dark:border-rose-700"
                  )}
                />
                {issue.recommendedDate && issue.recommendedTime && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const [y, m, d] = issue.recommendedDate!.split("-");
                      setTargetInspLocal(`${d}-${m}-${y} ${issue.recommendedTime}`);
                    }}
                    title="Auto-snap into worksite window"
                    className="h-8 px-2.5 text-[11px] font-bold gap-1 rounded-lg border-blue-300 text-blue-700 bg-white hover:bg-blue-50 dark:bg-slate-900 dark:text-blue-300"
                  >
                    <Wand2 className="h-3 w-3" /> Auto
                  </Button>
                )}
              </div>
            </div>

            <div>
              <label className="text-[10px] font-bold uppercase text-slate-500">Assigned Dive / ROV Job</label>
              <Select value={targetJobKey} onValueChange={setTargetJobKey}>
                <SelectTrigger className="h-8 mt-1 text-xs font-mono rounded-lg bg-white dark:bg-slate-900">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {allJobs.map((j) => (
                    <SelectItem key={`${j.mode}:${j.id}`} value={`${j.mode}:${j.id}`} className="text-xs font-mono">
                      [{j.mode}] {j.label} ({j.date})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {discrepancyNote && (
            <div className="flex items-start gap-1.5 text-[11px] text-rose-700 dark:text-rose-300 font-medium">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
              <span>{discrepancyNote}</span>
            </div>
          )}
        </div>

        {deletedMovs.length > 0 && (
          <div className="px-6 py-2 border-b border-rose-200 dark:border-rose-900/60 bg-rose-50/80 dark:bg-rose-950/30 flex flex-wrap items-center gap-2 text-xs text-rose-700 dark:text-rose-300 shrink-0">
            <Trash2 className="h-3.5 w-3.5" />
            <span className="font-semibold">{deletedMovs.length} movement(s) marked for deletion:</span>
            {deletedMovs.map((d) => (
              <button
                key={d.localKey}
                type="button"
                onClick={() => undoDeleteMovement(d)}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white dark:bg-slate-900 border border-rose-200 text-[11px] font-semibold"
              >
                {d.movement_type} <Undo2 className="h-3 w-3" />
              </button>
            ))}
          </div>
        )}

        {/* Tree View Timeline */}
        <ScrollArea className="flex-1 px-6 py-4 overflow-y-auto">
          <div className="space-y-3">
            {/* Root Job Node */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/60 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Navigation className="h-4 w-4 text-purple-600 dark:text-purple-400" />
                <span className="font-mono text-xs font-bold text-slate-900 dark:text-white">
                  {issue.jobNo} ({issue.diveCategory})
                </span>
                <Badge variant="secondary" className="text-[10px]">
                  {movements.length} movements • {siblingInspections.length + 1} inspections
                </Badge>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => insertMovementAt(movements.length)}
                className="h-7 px-2.5 text-[11px] font-semibold gap-1 rounded-lg border-emerald-200 text-emerald-700 dark:border-emerald-800 dark:text-emerald-300"
              >
                <Plus className="h-3 w-3" /> Add Movement
              </Button>
            </div>

            {/* Tree Children */}
            <div className="pl-5 border-l-2 border-purple-200 dark:border-purple-900/60 ml-3 space-y-2">
              {movements.map((mov, idx) => {
                const isStart = isWorksiteStartMovement(mov.movement_type, issue.diveCategory);
                const isEnd = isWorksiteEndMovement(mov.movement_type, issue.diveCategory);
                const movDate = parseLocalToDate(mov.time_local);
                const nextMov = idx < movements.length - 1 ? movements[idx + 1] : null;
                const nextMovDate = nextMov ? parseLocalToDate(nextMov.time_local) : null;

                // Show sibling inspections that fall between this movement and next movement
                const movEpoch = movDate ? movDate.getTime() : 0;
                const nextEpoch = nextMovDate ? nextMovDate.getTime() : Infinity;
                const nestedInsps = siblingInspections.filter((si) => si.epoch >= movEpoch && si.epoch < nextEpoch);
                const isTargetInThisGap =
                  targetInspDateObj &&
                  targetInspDateObj.getTime() >= movEpoch &&
                  targetInspDateObj.getTime() < nextEpoch;

                return (
                  <React.Fragment key={mov.localKey}>
                    {/* If target inspection is BEFORE the very first movement */}
                    {idx === 0 && targetInspDateObj && targetInspDateObj.getTime() < movEpoch && (
                      <div className="rounded-xl border-2 border-rose-400 bg-rose-50/80 dark:bg-rose-950/30 p-2.5 flex items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2">
                          <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0" />
                          <span className="font-mono font-bold text-rose-700 dark:text-rose-300">
                            Insp #{issue.inspId} ({issue.componentQid})
                          </span>
                          <span className="font-mono text-[11px] text-rose-600">{targetInspLocal}</span>
                          <Badge className="bg-rose-600 text-white text-[10px]">Before Deployment</Badge>
                        </div>
                      </div>
                    )}

                    {/* Movement Node */}
                    <div
                      draggable
                      onDragStart={() => setDragIndex(idx)}
                      onDragOver={(e) => {
                        e.preventDefault();
                        setDragOverIndex(idx);
                      }}
                      onDragLeave={() => setDragOverIndex(null)}
                      onDrop={() => {
                        if (dragIndex !== null && dragIndex !== idx) moveMovement(dragIndex, idx);
                        setDragIndex(null);
                        setDragOverIndex(null);
                      }}
                      className={cn(
                        "rounded-xl border p-2.5 transition-all flex flex-wrap items-center justify-between gap-2",
                        isStart
                          ? "border-emerald-300 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-950/25"
                          : isEnd
                          ? "border-amber-300 dark:border-amber-800 bg-amber-50/50 dark:bg-amber-950/20"
                          : "border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900",
                        dragOverIndex === idx && "border-blue-500 ring-2 ring-blue-400/50"
                      )}
                    >
                      <div className="flex items-center gap-2 flex-wrap">
                        <GripVertical className="h-4 w-4 text-slate-400 cursor-grab shrink-0" />
                        <Badge variant="secondary" className="font-mono text-[10px] px-1.5 py-0 h-4">
                          #{idx + 1}
                        </Badge>
                        <Select
                          value={mov.movement_type}
                          onValueChange={(v) =>
                            setMovements((prev) =>
                              prev.map((x) => (x.localKey === mov.localKey ? { ...x, movement_type: v } : x))
                            )
                          }
                        >
                          <SelectTrigger className="h-7.5 w-[200px] text-xs font-semibold rounded-lg bg-white dark:bg-slate-950">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {movementOptions.map((opt) => (
                              <SelectItem key={opt} value={opt} className="text-xs">
                                {opt}
                              </SelectItem>
                            ))}
                            {!movementOptions.includes(mov.movement_type) && (
                              <SelectItem value={mov.movement_type} className="text-xs">
                                {mov.movement_type}
                              </SelectItem>
                            )}
                          </SelectContent>
                        </Select>
                        {isStart && (
                          <Badge className="bg-emerald-600 text-white text-[10px]">Worksite Start</Badge>
                        )}
                        {isEnd && (
                          <Badge className="bg-amber-600 text-white text-[10px]">Worksite End</Badge>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap">
                        <Clock className="h-3 w-3 text-slate-400" />
                        <Input
                          value={mov.time_local}
                          onChange={(e) =>
                            setMovements((prev) =>
                              prev.map((x) => (x.localKey === mov.localKey ? { ...x, time_local: e.target.value } : x))
                            )
                          }
                          className="h-7.5 w-[158px] text-[11px] font-mono rounded-lg bg-white dark:bg-slate-950"
                        />
                        <div className="flex items-center border border-slate-200 dark:border-slate-700 rounded-lg overflow-hidden bg-slate-50 dark:bg-slate-800">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => moveMovement(idx, idx - 1)}
                            className="p-1.5 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-30"
                            title="Move Up"
                          >
                            <ArrowUp className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === movements.length - 1}
                            onClick={() => moveMovement(idx, idx + 1)}
                            className="p-1.5 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-30"
                            title="Move Down"
                          >
                            <ArrowDown className="h-3 w-3" />
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => insertMovementAt(idx + 1)}
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                          title="Insert movement after this"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteMovement(mov)}
                          className="p-1.5 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 text-rose-600 dark:text-rose-400"
                          title="Delete movement"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>

                    {/* Place Inspection Here slot inside Worksite Window */}
                    {isStart && movDate && (
                      <div className="ml-6 space-y-1.5">
                        <button
                          type="button"
                          onClick={() => placeInspectionBetween(movEpoch, nextMovDate ? nextEpoch : null)}
                          className="w-full py-1.5 px-3 rounded-lg border border-dashed border-emerald-400 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold flex items-center justify-center gap-1.5 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 transition-colors"
                        >
                          <MapPin className="h-3.5 w-3.5" />
                          Place Insp #{issue.inspId} Here (Inside Worksite Window)
                        </button>
                      </div>
                    )}

                    {/* Nested Inspection Records in this time slice */}
                    {(nestedInsps.length > 0 || isTargetInThisGap) && (
                      <div className="ml-6 pl-3 border-l border-dashed border-slate-300 dark:border-slate-700 space-y-1">
                        {nestedInsps.map((si) => (
                          <div
                            key={si.insp_id}
                            className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 px-3 py-1.5 flex items-center justify-between text-[11px]"
                          >
                            <span className="font-mono font-semibold text-blue-600 dark:text-blue-400">
                              Insp #{si.insp_id} ({si.qid})
                            </span>
                            <span className="font-mono text-slate-500">{si.local}</span>
                          </div>
                        ))}
                        {isTargetInThisGap && (
                          <div
                            className={cn(
                              "rounded-lg border-2 px-3 py-1.5 flex items-center justify-between text-xs",
                              isTargetInsideWorksite
                                ? "border-emerald-400 bg-emerald-50/80 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200"
                                : "border-rose-400 bg-rose-50/80 dark:bg-rose-950/30 text-rose-800 dark:text-rose-200"
                            )}
                          >
                            <div className="flex items-center gap-1.5 font-mono font-bold">
                              {isTargetInsideWorksite ? (
                                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                              ) : (
                                <AlertTriangle className="h-3.5 w-3.5 text-rose-600" />
                              )}
                              <span>
                                Insp #{issue.inspId} ({issue.componentQid})
                              </span>
                            </div>
                            <span className="font-mono text-[11px] font-bold">{targetInspLocal}</span>
                          </div>
                        )}
                      </div>
                    )}
                  </React.Fragment>
                );
              })}
            </div>
          </div>
        </ScrollArea>

        <DialogFooter className="px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/80 flex-col sm:flex-row sm:justify-between gap-2 shrink-0">
          <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={syncVideoLog}
              onChange={(e) => setSyncVideoLog(e.target.checked)}
              className="rounded"
            />
            Sync linked Video Log timestamp (if present)
          </label>
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isSaving} className="rounded-xl text-xs">
              Cancel
            </Button>
            <Button
              onClick={handleSave}
              disabled={isSaving}
              className="bg-amber-600 hover:bg-amber-700 text-white gap-1.5 rounded-xl text-xs font-bold"
            >
              {isSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              Save Timeline & Worksite Time
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
