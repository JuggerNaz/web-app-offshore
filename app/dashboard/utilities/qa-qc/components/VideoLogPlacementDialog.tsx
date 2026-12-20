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
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Link2,
  PlusCircle,
  Loader2,
  Film,
  Clock,
  CheckCircle2,
  Wand2,
  ArrowDown,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { parseClientDate } from "@/utils/client-date";
import { VideoLogIssue } from "@/utils/qaqc-video-log";
import { InspectionModeBadge } from "./InspectionModeBadge";

interface VideoLogPlacementDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  issue: VideoLogIssue | null;
  tapes: any[];
  onSaved: () => void;
}

function formatLocalDDMMYYYYHHMMSS(ts: string | null | undefined): string {
  if (!ts) return "—";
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

function formatCounterHHMMSS(sec: number | null | undefined): string {
  if (sec === null || sec === undefined || isNaN(Number(sec))) return "00:00:00";
  const clamped = Math.max(0, Math.floor(Number(sec)));
  const h = Math.floor(clamped / 3600);
  const m = Math.floor((clamped % 3600) / 60);
  const s = clamped % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function parseCounterHHMMSS(str: string): number | null {
  const clean = str.trim();
  if (!clean) return null;
  if (/^\d+$/.test(clean)) return parseInt(clean, 10);
  const m = clean.match(/^(\d{1,2}):(\d{1,2}):(\d{1,2})$/);
  if (m) return parseInt(m[1], 10) * 3600 + parseInt(m[2], 10) * 60 + parseInt(m[3], 10);
  return null;
}

export function VideoLogPlacementDialog({
  open,
  onOpenChange,
  issue,
  tapes,
  onSaved,
}: VideoLogPlacementDialogProps) {
  const [selectedTapeId, setSelectedTapeId] = useState<string>("");
  const [allTapes, setAllTapes] = useState<any[]>(tapes);
  const [showCreateTape, setShowCreateTape] = useState(false);
  const [newTapeNo, setNewTapeNo] = useState("");
  const [newChapterNo, setNewChapterNo] = useState("");
  const [isCreatingTape, setIsCreatingTape] = useState(false);
  const [tapeLogs, setTapeLogs] = useState<any[]>([]);
  const [tapeInspCounters, setTapeInspCounters] = useState<Array<{ insp_id: number; counter: number }>>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);

  // Placement state: insertAfterIndex (-1 = top, or index in tapeLogs)
  const [insertAfterIndex, setInsertAfterIndex] = useState<number>(-1);
  const [customDateTime, setCustomDateTime] = useState<string>(""); // DD-MM-YYYY HH:MM:SS
  const [customCounterStr, setCustomCounterStr] = useState<string>("");
  const [isSaving, setIsSaving] = useState(false);

  const supabase = createClient();

  const actualCounterDisplay = useMemo(() => {
    const raw = issue?.rawRecord?.tape_count_no ?? issue?.rawRecord?.inspection_data?.counter;
    if (raw === null || raw === undefined || String(raw).trim() === "") {
      return { isEmpty: true, text: "Empty / Blank", seconds: null as number | null };
    }
    const str = String(raw).trim();
    if (/^\d+$/.test(str)) {
      const sec = parseInt(str, 10);
      return { isEmpty: false, text: `${formatCounterHHMMSS(sec)} (${str}s)`, seconds: sec };
    }
    const parsed = parseCounterHHMMSS(str);
    return { isEmpty: false, text: str, seconds: parsed };
  }, [issue]);

  useEffect(() => {
    setAllTapes(tapes);
  }, [tapes]);

  const availableTapes = useMemo(() => {
    if (!issue) return [];
    const sameJob: any[] = [];
    const otherJobs: any[] = [];
    allTapes.forEach((t) => {
      const isSame =
        (issue.rovJobId && Number(t.rov_job_id) === Number(issue.rovJobId)) ||
        (issue.diveJobId && Number(t.dive_job_id) === Number(issue.diveJobId));
      if (isSame) sameJob.push({ ...t, _isSameJob: true });
      else otherJobs.push({ ...t, _isSameJob: false });
    });
    const sortFn = (a: any, b: any) => {
      const tCmp = String(a.tape_no || "").localeCompare(String(b.tape_no || ""), undefined, { numeric: true });
      if (tCmp !== 0) return tCmp;
      return String(a.chapter_no || "").localeCompare(String(b.chapter_no || ""), undefined, { numeric: true });
    };
    return [...sameJob.sort(sortFn), ...otherJobs.sort(sortFn)];
  }, [issue, allTapes]);

  const isCurrentTapeMissing = useMemo(() => {
    if (!issue) return false;
    const recTapeId = issue.rawRecord?.tape_id;
    if (!recTapeId) return true;
    return !allTapes.some((t) => Number(t.tape_id) === Number(recTapeId));
  }, [issue, allTapes]);

  useEffect(() => {
    if (open && issue) {
      const recTapeId = issue.rawRecord?.tape_id ? String(issue.rawRecord.tape_id) : "";
      const existsInList = recTapeId && availableTapes.some((t) => String(t.tape_id) === recTapeId);
      const initialTapeId = existsInList
        ? recTapeId
        : availableTapes[0]?.tape_id
        ? String(availableTapes[0].tape_id)
        : "";
      setSelectedTapeId(initialTapeId);
      setShowCreateTape(false);
      setNewTapeNo(issue.tapeNo && issue.tapeNo !== "Unassigned" ? issue.tapeNo : "");
      setNewChapterNo(issue.chapterNo && issue.chapterNo !== "—" ? issue.chapterNo : "1");
      setCustomDateTime(issue.timestamp && issue.timestamp !== "No Timestamp" ? issue.timestamp : "");
      const rawCtr = issue.rawRecord?.tape_count_no;
      setCustomCounterStr(
        rawCtr && !isNaN(Number(rawCtr)) ? formatCounterHHMMSS(Number(rawCtr)) : ""
      );
    }
  }, [open, issue]);

  const handleCreateTape = async () => {
    if (!newTapeNo.trim()) {
      toast.error("Please enter a Tape No.");
      return;
    }
    setIsCreatingTape(true);
    try {
      const insertPayload: Record<string, any> = {
        tape_no: newTapeNo.trim(),
        chapter_no: newChapterNo.trim() || "1",
        status: "ACTIVE",
      };
      if (issue?.rovJobId) insertPayload.rov_job_id = Number(issue.rovJobId);
      if (issue?.diveJobId) insertPayload.dive_job_id = Number(issue.diveJobId);

      const { data: created, error } = await supabase
        .from("insp_video_tapes")
        .insert(insertPayload)
        .select("tape_id, tape_no, chapter_no, dive_job_id, rov_job_id")
        .single();

      if (error) throw error;

      setAllTapes((prev) => [...prev, created]);
      setSelectedTapeId(String(created.tape_id));
      setShowCreateTape(false);
      toast.success(`Created ${created.tape_no} (Ch ${created.chapter_no})`);
    } catch (err: any) {
      console.error("Create tape error:", err);
      toast.error(err?.message || "Failed to create tape / chapter");
    } finally {
      setIsCreatingTape(false);
    }
  };

  useEffect(() => {
    if (open && selectedTapeId) {
      loadLogsForTape(Number(selectedTapeId));
    } else {
      setTapeLogs([]);
    }
  }, [open, selectedTapeId]);

  // Track which slots (afterIdx) are actively recording (not paused / ended / before NEW_LOG_START)
  const slotValidity = useMemo(() => {
    const map = new Map<number, { allowed: boolean; reason?: string }>();
    if (tapeLogs.length === 0) {
      map.set(-1, { allowed: true });
      return map;
    }
    const firstEv = String(tapeLogs[0]?.event_type || "").toUpperCase();
    map.set(-1, {
      allowed: firstEv !== "NEW_LOG_START" && firstEv !== "START",
      reason: firstEv === "NEW_LOG_START" || firstEv === "START" ? "Cannot place before NEW_LOG_START" : undefined,
    });

    let isRecording = true;
    let stateLabel = "";
    tapeLogs.forEach((log, idx) => {
      const ev = String(log.event_type || "").toUpperCase();
      if (ev === "PAUSE") {
        isRecording = false;
        stateLabel = "Video is PAUSED between PAUSE and RESUME";
      } else if (ev === "END") {
        isRecording = false;
        stateLabel = "Video has ENDED";
      } else if (ev === "RESUME" || ev === "NEW_LOG_START" || ev === "START" || ev === "CHAPTER_START") {
        isRecording = true;
        stateLabel = "";
      }
      map.set(idx, { allowed: isRecording, reason: stateLabel || undefined });
    });
    return map;
  }, [tapeLogs]);

  // All occupied counters (in seconds) on this tape/chapter from both video logs and other inspection records
  const occupiedCounters = useMemo(() => {
    const map = new Map<number, string>();
    tapeLogs.forEach((l) => {
      if (l.tape_counter_start !== null && l.tape_counter_start !== undefined) {
        const sec = Number(l.tape_counter_start);
        if (!isNaN(sec) && !map.has(sec)) {
          map.set(sec, `Log #${l.video_log_id}${l.inspection_id ? ` (Insp #${l.inspection_id})` : ""}`);
        }
      }
    });
    tapeInspCounters.forEach((r) => {
      if (r.insp_id !== issue?.inspId && !map.has(r.counter)) {
        map.set(r.counter, `Insp #${r.insp_id}`);
      }
    });
    return map;
  }, [tapeLogs, tapeInspCounters, issue?.inspId]);

  const counterConflict = useMemo(() => {
    const sec = parseCounterHHMMSS(customCounterStr);
    if (sec === null) return null;
    const owner = occupiedCounters.get(sec);
    return owner ? { sec, owner } : null;
  }, [customCounterStr, occupiedCounters]);

  const loadLogsForTape = async (tId: number) => {
    setLoadingLogs(true);
    try {
      const [logsRes, recsRes] = await Promise.all([
        supabase.from("insp_video_logs").select("*").eq("tape_id", tId),
        supabase.from("insp_records").select("insp_id, tape_count_no").eq("tape_id", tId),
      ]);
      if (logsRes.error) throw logsRes.error;

      const sorted = [...(logsRes.data || [])].sort((a, b) =>
        String(a.event_time || "").localeCompare(String(b.event_time || ""))
      );
      setTapeLogs(sorted);

      const inspCtrs: Array<{ insp_id: number; counter: number }> = [];
      (recsRes.data || []).forEach((r: any) => {
        const parsed = r.tape_count_no ? parseCounterHHMMSS(String(r.tape_count_no)) : null;
        if (parsed !== null) inspCtrs.push({ insp_id: Number(r.insp_id), counter: parsed });
      });
      setTapeInspCounters(inspCtrs);

      // Build local occupied set for immediate counter recommendation
      const usedSet = new Set<number>();
      sorted.forEach((l) => {
        if (l.tape_counter_start !== null && l.tape_counter_start !== undefined) usedSet.add(Number(l.tape_counter_start));
      });
      inspCtrs.forEach((r) => {
        if (r.insp_id !== issue?.inspId) usedSet.add(r.counter);
      });

      // Determine allowed recording slots
      const isSlotAllowed = (idx: number): boolean => {
        if (sorted.length === 0) return true;
        if (idx === -1) {
          const firstEv = String(sorted[0]?.event_type || "").toUpperCase();
          return firstEv !== "NEW_LOG_START" && firstEv !== "START";
        }
        let recState = true;
        for (let i = 0; i <= idx; i++) {
          const ev = String(sorted[i]?.event_type || "").toUpperCase();
          if (ev === "PAUSE" || ev === "END") recState = false;
          else if (ev === "RESUME" || ev === "NEW_LOG_START" || ev === "START" || ev === "CHAPTER_START") recState = true;
        }
        return recState;
      };

      // Auto-pick best chronological & allowed (non-paused) slot based on inspection timestamp
      let bestIdx = -1;
      if (sorted.length > 0) {
        const recDateStr = issue?.rawRecord?.inspection_date || "";
        const recTimeStr = issue?.rawRecord?.inspection_time || "";
        const recLocalGuess = recDateStr && recTimeStr ? new Date(`${recDateStr}T${recTimeStr}`).getTime() : null;

        let candidateIdx = 0;
        if (recLocalGuess && !isNaN(recLocalGuess)) {
          for (let i = 0; i < sorted.length; i++) {
            const logMs = parseClientDate(sorted[i].event_time).getTime();
            if (logMs <= recLocalGuess) candidateIdx = i;
          }
        }

        // If candidateIdx is paused/ended, find nearest allowed slot
        if (isSlotAllowed(candidateIdx)) {
          bestIdx = candidateIdx;
        } else {
          const allowedIndices = sorted.map((_, i) => i).filter((i) => isSlotAllowed(i));
          bestIdx = allowedIndices.length > 0 ? allowedIndices[allowedIndices.length - 1] : 0;
        }
      }

      setInsertAfterIndex(bestIdx);
      computeRecommendedForSlot(bestIdx, sorted, usedSet);
    } catch (err) {
      console.error("Failed to load tape logs:", err);
    } finally {
      setLoadingLogs(false);
    }
  };

  const computeRecommendedForSlot = (
    afterIdx: number,
    logsList: any[] = tapeLogs,
    externalUsedSet?: Set<number>
  ) => {
    const used = externalUsedSet || new Set(occupiedCounters.keys());
    const prevLog = afterIdx >= 0 ? logsList[afterIdx] : null;
    const nextLog = afterIdx + 1 < logsList.length ? logsList[afterIdx + 1] : null;
    const prevC = prevLog?.tape_counter_end ?? prevLog?.tape_counter_start ?? null;
    const nextC = nextLog?.tape_counter_start ?? null;

    // 1. Recommended Counter (unique, non-conflicting)
    let recSec = 0;
    if (prevC !== null && nextC !== null && Number(nextC) > Number(prevC)) {
      recSec = Math.round((Number(prevC) + Number(nextC)) / 2);
    } else if (prevC !== null) {
      recSec = Number(prevC) + 5;
    } else if (nextC !== null) {
      recSec = Math.max(0, Number(nextC) - 5);
    }

    if (used.has(recSec)) {
      const upperBound = nextC !== null ? Number(nextC) : recSec + 3600;
      const lowerBound = prevC !== null ? Number(prevC) + 1 : 0;
      let found: number | null = null;
      for (let candidate = Math.max(lowerBound, recSec + 1); candidate < upperBound; candidate++) {
        if (!used.has(candidate)) {
          found = candidate;
          break;
        }
      }
      if (found === null) {
        for (let candidate = recSec - 1; candidate >= lowerBound; candidate--) {
          if (!used.has(candidate)) {
            found = candidate;
            break;
          }
        }
      }
      if (found !== null) recSec = found;
    }
    setCustomCounterStr(formatCounterHHMMSS(recSec));

    // 2. Recommended Date & Time (DD-MM-YYYY HH:MM:SS) from slot neighbors
    const prevMs = prevLog?.event_time ? parseClientDate(prevLog.event_time).getTime() : null;
    const nextMs = nextLog?.event_time ? parseClientDate(nextLog.event_time).getTime() : null;
    let targetMs: number | null = null;
    if (prevMs !== null && nextMs !== null && nextMs >= prevMs) {
      targetMs = Math.round((prevMs + nextMs) / 2);
    } else if (prevMs !== null) {
      targetMs = prevMs + 5000;
    } else if (nextMs !== null) {
      targetMs = nextMs - 5000;
    }

    if (targetMs !== null && !isNaN(targetMs)) {
      setCustomDateTime(formatLocalDDMMYYYYHHMMSS(new Date(targetMs)));
    }
  };

  const handleSelectSlot = (afterIdx: number) => {
    const valid = slotValidity.get(afterIdx);
    if (valid && !valid.allowed) {
      toast.warning(valid.reason || "Cannot place inspection in this slot");
      return;
    }
    setInsertAfterIndex(afterIdx);
    computeRecommendedForSlot(afterIdx);
  };

  const handleLinkToExistingLog = async (log: any) => {
    if (!issue?.inspId || !selectedTapeId) return;
    setIsSaving(true);
    try {
      const { error: logErr } = await supabase
        .from("insp_video_logs")
        .update({ inspection_id: issue.inspId })
        .eq("video_log_id", log.video_log_id);
      if (logErr) throw logErr;

      const { error: recErr } = await supabase
        .from("insp_records")
        .update({ tape_id: Number(selectedTapeId) })
        .eq("insp_id", issue.inspId);
      if (recErr) throw recErr;

      toast.success(`Linked Inspection #${issue.inspId} to Video Log #${log.video_log_id}`);
      onSaved();
      onOpenChange(false);
    } catch (err: any) {
      toast.error(err?.message || "Failed to link to existing video log");
    } finally {
      setIsSaving(false);
    }
  };

  const handleInsertAndLink = async () => {
    if (!issue?.inspId || !selectedTapeId) {
      toast.error("Please select a Tape / Chapter first");
      return;
    }
    const valid = slotValidity.get(insertAfterIndex);
    if (valid && !valid.allowed) {
      toast.error(valid.reason || "Cannot place inspection while video is paused or ended");
      return;
    }
    if (counterConflict) {
      toast.error(`Counter ${customCounterStr} conflicts with ${counterConflict.owner}. Please use a unique counter.`);
      return;
    }

    setIsSaving(true);
    try {
      // Parse customDateTime (DD-MM-YYYY HH:MM:SS) to ISO + inspection_date/inspection_time
      const prevLog = insertAfterIndex >= 0 ? tapeLogs[insertAfterIndex] : null;
      const nextLog = insertAfterIndex + 1 < tapeLogs.length ? tapeLogs[insertAfterIndex + 1] : null;

      let eventTimeIso = new Date().toISOString();
      let newInspDate: string | null = null;
      let newInspTime: string | null = null;

      const dtMatch = String(customDateTime || "").trim().match(/^(\d{1,2})-(\d{1,2})-(\d{4})\s+(\d{1,2}):(\d{2}):(\d{2})$/);
      if (dtMatch) {
        const [, dd, mm, yyyy, hh, min, ss] = dtMatch;
        const localDt = new Date(Number(yyyy), Number(mm) - 1, Number(dd), Number(hh), Number(min), Number(ss));
        if (!isNaN(localDt.getTime())) {
          eventTimeIso = localDt.toISOString();
          newInspDate = `${yyyy}-${mm.padStart(2, "0")}-${dd.padStart(2, "0")}`;
          newInspTime = `${hh.padStart(2, "0")}:${min}:${ss}`;
        }
      } else if (prevLog?.event_time) {
        eventTimeIso = new Date(parseClientDate(prevLog.event_time).getTime() + 5000).toISOString();
      } else if (nextLog?.event_time) {
        eventTimeIso = new Date(parseClientDate(nextLog.event_time).getTime() - 5000).toISOString();
      }

      const counterSec = parseCounterHHMMSS(customCounterStr);

      const { error: insErr } = await supabase.from("insp_video_logs").insert({
        tape_id: Number(selectedTapeId),
        inspection_id: issue.inspId,
        event_type: "INSPECTION",
        event_time: eventTimeIso,
        tape_counter_start: counterSec,
        remarks: `Linked ${issue.componentQid} via QA-QC`,
      });
      if (insErr) throw insErr;

      const selectedTapeObj = allTapes.find((t) => Number(t.tape_id) === Number(selectedTapeId));
      const recUpdate: Record<string, any> = { tape_id: Number(selectedTapeId) };
      if (newInspDate) recUpdate.inspection_date = newInspDate;
      if (newInspTime) recUpdate.inspection_time = newInspTime;
      if (counterSec !== null) recUpdate.tape_count_no = String(counterSec);
      // If user chose a tape from a different Dive/ROV job, sync job ID on the record too
      if (selectedTapeObj?.rov_job_id) recUpdate.rov_job_id = Number(selectedTapeObj.rov_job_id);
      if (selectedTapeObj?.dive_job_id) recUpdate.dive_job_id = Number(selectedTapeObj.dive_job_id);

      const { error: recErr } = await supabase
        .from("insp_records")
        .update(recUpdate)
        .eq("insp_id", issue.inspId);
      if (recErr) throw recErr;

      toast.success(`Placed & linked Inspection #${issue.inspId} into video log`);
      onSaved();
      onOpenChange(false);
    } catch (err: any) {
      console.error("Insert video log error:", err);
      toast.error(err?.message || "Failed to place inspection into video log");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[820px] max-h-[90vh] flex flex-col p-0 rounded-2xl overflow-hidden">
        <DialogHeader className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/80 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
            <div>
              <DialogTitle className="flex items-center gap-2 text-base sm:text-lg font-bold">
                <Link2 className="h-5 w-5 text-amber-600 dark:text-amber-400" />
                <span>Place & Link Inspection in Video Log</span>
                {issue && (
                  <InspectionModeBadge
                    rovJobId={issue.mode === "ROV" ? 1 : null}
                    diveJobId={issue.mode === "Diving" ? 1 : null}
                  />
                )}
              </DialogTitle>
              <DialogDescription className="text-xs mt-0.5">
                Select the target Tape/Chapter, then either link to an existing video log or pick where to insert this inspection in the timeline.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="px-6 py-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 space-y-3 shrink-0">
          {/* Unlinked Inspection Summary */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 p-3 rounded-xl bg-amber-50/60 dark:bg-amber-950/20 border border-amber-200/80 dark:border-amber-900/60 text-xs">
            <div>
              <span className="text-[10px] uppercase font-bold text-slate-400">Component / Insp</span>
              <p className="font-mono font-bold text-blue-600 dark:text-blue-400">
                {issue?.componentQid} (#{issue?.inspId})
              </p>
            </div>
            <div>
              <span className="text-[10px] uppercase font-bold text-slate-400">Dive / ROV No</span>
              <p className="font-mono font-bold">{issue?.jobNo}</p>
            </div>
            <div>
              <span className="text-[10px] uppercase font-bold text-slate-400">Inspection Time</span>
              <p className="font-mono font-semibold">{issue?.timestamp || "—"}</p>
            </div>
            <div>
              <span className="text-[10px] uppercase font-bold text-slate-400">Actual Counter</span>
              <p
                className={cn(
                  "font-mono font-bold",
                  actualCounterDisplay.isEmpty
                    ? "text-rose-600 dark:text-rose-400 italic"
                    : "text-slate-900 dark:text-slate-100"
                )}
              >
                {actualCounterDisplay.text}
              </p>
            </div>
            <div>
              <span className="text-[10px] uppercase font-bold text-slate-400">Current Tape / Ch</span>
              <p className="font-mono font-semibold">
                {issue?.tapeNo} (Ch {issue?.chapterNo})
              </p>
            </div>
          </div>

          {/* Missing / Non-existent Tape Warning & Create New Tape/Chapter */}
          {(isCurrentTapeMissing || showCreateTape) && (
            <div className="p-3 rounded-xl border border-rose-200 dark:border-rose-800/80 bg-rose-50/60 dark:bg-rose-950/25 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-rose-700 dark:text-rose-300">
                  {isCurrentTapeMissing
                    ? `Recorded Tape/Chapter (${issue?.tapeNo} • Ch ${issue?.chapterNo}) is missing or not found under ${issue?.jobNo}. Select an existing tape below or create it:`
                    : "Create New Tape / Chapter"}
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setShowCreateTape((v) => !v)}
                  className="h-7 px-2.5 text-[11px] font-bold rounded-lg border-rose-300 text-rose-700 bg-white dark:bg-slate-900 dark:border-rose-700 dark:text-rose-300"
                >
                  {showCreateTape ? "Cancel" : "+ Create New Tape / Chapter"}
                </Button>
              </div>
              {showCreateTape && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                  <Input
                    value={newTapeNo}
                    onChange={(e) => setNewTapeNo(e.target.value)}
                    placeholder="Tape No (e.g. AM26-016-02/BODP-A/V010R)"
                    className="h-8 text-xs font-mono bg-white dark:bg-slate-900 rounded-lg"
                  />
                  <Input
                    value={newChapterNo}
                    onChange={(e) => setNewChapterNo(e.target.value)}
                    placeholder="Chapter No (e.g. 9)"
                    className="h-8 text-xs font-mono bg-white dark:bg-slate-900 rounded-lg"
                  />
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleCreateTape}
                    disabled={isCreatingTape}
                    className="h-8 text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white rounded-lg"
                  >
                    {isCreatingTape ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" /> : null}
                    Create Tape & Select
                  </Button>
                </div>
              )}
            </div>
          )}

          {/* Tape / Chapter Selector + Time & Counter */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <Label className="text-[11px] font-bold">Target Tape & Chapter</Label>
                {!isCurrentTapeMissing && !showCreateTape && (
                  <button
                    type="button"
                    onClick={() => setShowCreateTape(true)}
                    className="text-[10px] font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    + New Tape/Ch
                  </button>
                )}
              </div>
              <Select value={selectedTapeId} onValueChange={setSelectedTapeId}>
                <SelectTrigger className="h-8.5 text-xs rounded-xl font-mono">
                  <SelectValue placeholder="Select Tape & Chapter..." />
                </SelectTrigger>
                <SelectContent>
                  {availableTapes.map((t) => (
                    <SelectItem key={t.tape_id} value={String(t.tape_id)}>
                      {t.tape_no} {t.chapter_no ? `• Ch ${t.chapter_no}` : ""} {!t._isSameJob ? "(Other Job)" : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label className="text-[11px] font-bold">Date & Time (DD-MM-YYYY HH:MM:SS)</Label>
              <Input
                value={customDateTime}
                onChange={(e) => setCustomDateTime(e.target.value)}
                placeholder="DD-MM-YYYY HH:MM:SS"
                className="h-8.5 text-xs font-mono rounded-xl"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <Label className="text-[11px] font-bold">Recommended Counter (HH:MM:SS)</Label>
                {!actualCounterDisplay.isEmpty && actualCounterDisplay.seconds !== null && (
                  <button
                    type="button"
                    onClick={() => setCustomCounterStr(formatCounterHHMMSS(actualCounterDisplay.seconds))}
                    className="text-[10px] font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    Use Actual
                  </button>
                )}
              </div>
              <Input
                value={customCounterStr}
                onChange={(e) => setCustomCounterStr(e.target.value)}
                placeholder="HH:MM:SS"
                className={cn(
                  "h-8.5 text-xs font-mono rounded-xl",
                  counterConflict && "border-rose-500 ring-1 ring-rose-400"
                )}
              />
              {counterConflict && (
                <p className="text-[10px] font-semibold text-rose-600 dark:text-rose-400">
                  Conflicts with {counterConflict.owner}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Visual Timeline of Logs on Selected Tape/Chapter */}
        <ScrollArea className="flex-1 px-6 py-4 overflow-y-auto">
          {loadingLogs ? (
            <div className="flex flex-col items-center justify-center py-12 gap-2">
              <Loader2 className="h-6 w-6 animate-spin text-amber-600" />
              <p className="text-xs text-slate-500">Loading video logs for selected tape/chapter...</p>
            </div>
          ) : tapeLogs.length === 0 ? (
            <div className="p-6 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-center space-y-2">
              <Film className="h-7 w-7 mx-auto text-slate-400" />
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                No video logs exist yet on this Tape / Chapter.
              </p>
              <p className="text-[11px] text-slate-500">
                Click <strong>Place & Link Here</strong> below to create the first inspection video log entry.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-[11px] text-slate-500 mb-1">
                <span className="font-bold uppercase tracking-wider">
                  Video Log Timeline ({tapeLogs.length} entries)
                </span>
                <span>Click &ldquo;Insert Here&rdquo; between logs or &ldquo;Link to This Log&rdquo;</span>
              </div>

              {/* Insert at Top Option (only if allowed) */}
              {slotValidity.get(-1)?.allowed && (
                insertAfterIndex === -1 ? (
                  <PlacementPreviewCard
                    componentQid={issue?.componentQid || ""}
                    inspId={issue?.inspId}
                    time={customDateTime}
                    counter={customCounterStr}
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => handleSelectSlot(-1)}
                    className="w-full py-1 rounded-lg border border-dashed border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-400 hover:text-amber-600 hover:border-amber-300 transition-colors flex items-center justify-center gap-1"
                  >
                    <PlusCircle className="h-3 w-3" /> Place at Top
                  </button>
                )
              )}

              {tapeLogs.map((log, idx) => {
                const evUpper = String(log.event_type || "").toUpperCase();
                const isControlEvent = ["NEW_LOG_START", "START", "CHAPTER_START", "PAUSE", "RESUME", "END"].includes(evUpper);
                const slotCheck = slotValidity.get(idx);

                return (
                  <React.Fragment key={log.video_log_id}>
                    <div className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <Badge variant="secondary" className="font-mono text-[10px]">
                          #{idx + 1}
                        </Badge>
                        <span className="font-mono text-xs font-bold">Log #{log.video_log_id}</span>
                        <Badge variant="outline" className="text-[10px] font-bold uppercase">
                          {log.event_type}
                        </Badge>
                        <span className="text-[11px] font-mono text-slate-500 flex items-center gap-1">
                          <Clock className="h-3 w-3" /> {formatLocalDDMMYYYYHHMMSS(log.event_time)}
                        </span>
                        <Badge variant="secondary" className="font-mono text-[10px]">
                          Ctr {formatCounterHHMMSS(log.tape_counter_start)}
                        </Badge>
                        {log.inspection_id && (
                          <Badge className="bg-blue-50 text-blue-700 border border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 text-[10px] font-mono">
                            Insp #{log.inspection_id}
                          </Badge>
                        )}
                      </div>

                      {!log.inspection_id && !isControlEvent && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={isSaving}
                          onClick={() => handleLinkToExistingLog(log)}
                          className="h-7 px-2.5 text-[11px] font-semibold rounded-lg border-blue-200 text-blue-700 hover:bg-blue-50 dark:border-blue-800 dark:text-blue-300 gap-1"
                        >
                          <Link2 className="h-3 w-3" /> Link to This Log
                        </Button>
                      )}
                    </div>

                    {insertAfterIndex === idx ? (
                      <PlacementPreviewCard
                        componentQid={issue?.componentQid || ""}
                        inspId={issue?.inspId}
                        time={customDateTime}
                        counter={customCounterStr}
                      />
                    ) : slotCheck?.allowed ? (
                      <button
                        type="button"
                        onClick={() => handleSelectSlot(idx)}
                        className="w-full py-1 rounded-lg border border-dashed border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-400 hover:text-amber-600 hover:border-amber-300 transition-colors flex items-center justify-center gap-1"
                      >
                        <PlusCircle className="h-3 w-3" /> Insert Here (After Log #{log.video_log_id})
                      </button>
                    ) : (
                      <div className="w-full py-1 px-2 rounded-lg bg-slate-100/70 dark:bg-slate-900/50 text-[10px] font-medium text-slate-400 text-center italic">
                        {slotCheck?.reason || "Recording paused / ended"}
                      </div>
                    )}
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
            onClick={handleInsertAndLink}
            disabled={isSaving || !selectedTapeId || Boolean(counterConflict) || slotValidity.get(insertAfterIndex)?.allowed === false}
            className="bg-amber-600 hover:bg-amber-700 text-white gap-1.5 rounded-xl text-xs font-bold"
          >
            {isSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
            Place & Link Here
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PlacementPreviewCard({
  componentQid,
  inspId,
  time,
  counter,
}: {
  componentQid: string;
  inspId?: number | null;
  time: string;
  counter: string;
}) {
  return (
    <div className="p-2.5 rounded-xl border-2 border-amber-400 dark:border-amber-600 bg-amber-50/80 dark:bg-amber-950/40 flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-2">
        <ArrowDown className="h-3.5 w-3.5 text-amber-600" />
        <Badge className="bg-amber-600 text-white text-[10px] font-bold">NEW LOG PLACEMENT</Badge>
        <span className="font-mono text-xs font-bold text-slate-900 dark:text-white">
          {componentQid} (#{inspId})
        </span>
      </div>
      <div className="flex items-center gap-2 font-mono text-[11px] text-amber-900 dark:text-amber-200">
        <span>Time: <strong>{time || "Auto"}</strong></span>
        <span>•</span>
        <span>Counter: <strong>{counter || "00:00:00"}</strong></span>
      </div>
    </div>
  );
}
