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
  GripVertical,
  ArrowUp,
  ArrowDown,
  ArrowUpToLine,
  ArrowDownToLine,
  Wand2,
  Save,
  Loader2,
  AlertTriangle,
  CheckCircle2,
  Film,
  FolderTree,
  Clock,
  GitBranch,
  ArrowUpDown,
  Trash2,
  Undo2,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { parseClientDate } from "@/utils/client-date";
import { InspectionModeBadge } from "./InspectionModeBadge";

interface VideoLogSequenceDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tapeId: number | null;
  tapeNo: string;
  chapterNo?: string;
  jobNo: string;
  mode: "ROV" | "Diving";
  timeline: string;
  focusVideoLogId?: number | null;
  onSaved: () => void;
}

interface EditableLogNode {
  video_log_id: number;
  tape_id: number;
  chapter_no: string;
  job_no: string;
  inspection_id: number | null;
  event_type: string;
  event_time_local: string; // DD-MM-YYYY HH:MM:SS
  tape_counter_start: number | null;
  tape_counter_end: number | null;
  counter_start_str: string; // HH:MM:SS
  remarks: string | null;
  componentQid: string | null;
  inspTime: string | null;
  originalEventTimeLocal: string;
  originalEventTimeRaw: string;
  originalCounterStart: number | null;
  originalCounterEnd: number | null;
}

function formatDateToLocalDDMMYYYYHHMMSS(ts: string | null | undefined): string {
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

function parseLocalDDMMYYYYHHMMSStoDate(localStr: string): Date | null {
  const m = String(localStr || "").trim().match(/^(\d{1,2})-(\d{1,2})-(\d{4})\s+(\d{1,2}):(\d{2}):(\d{2})$/);
  if (!m) return null;
  const [, dd, mm, yyyy, hh, min, ss] = m;
  const d = new Date(Number(yyyy), Number(mm) - 1, Number(dd), Number(hh), Number(min), Number(ss));
  return isNaN(d.getTime()) ? null : d;
}

function formatDateObjToLocalDDMMYYYYHHMMSS(d: Date): string {
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, "0");
  const min = String(d.getMinutes()).padStart(2, "0");
  const ss = String(d.getSeconds()).padStart(2, "0");
  return `${dd}-${mm}-${yyyy} ${hh}:${min}:${ss}`;
}

function parseLocalDDMMYYYYHHMMSStoUtcIso(localStr: string, fallbackRaw: string): string {
  const localDate = parseLocalDDMMYYYYHHMMSStoDate(localStr);
  if (!localDate) return fallbackRaw || localStr;
  return localDate.toISOString();
}

function parseTimeToSeconds(ts: string): number | null {
  const m = String(ts || "").match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (!m) return null;
  return parseInt(m[1], 10) * 3600 + parseInt(m[2], 10) * 60 + (m[3] ? parseInt(m[3], 10) : 0);
}

function formatSecondsToHHMMSS(totalSec: number | null | undefined): string {
  if (totalSec === null || totalSec === undefined || isNaN(Number(totalSec))) return "";
  const clamped = Math.max(0, Math.floor(Number(totalSec)));
  const h = Math.floor(clamped / 3600);
  const m = Math.floor((clamped % 3600) / 60);
  const s = clamped % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function parseCounterInputToSeconds(str: string): number | null {
  const clean = str.trim();
  if (!clean) return null;
  if (/^\d+$/.test(clean)) return parseInt(clean, 10);
  const m = clean.match(/^(\d{1,2}):(\d{1,2}):(\d{1,2})$/);
  if (m) {
    return parseInt(m[1], 10) * 3600 + parseInt(m[2], 10) * 60 + parseInt(m[3], 10);
  }
  return null;
}

function replaceTimeInLocalDDMMYYYY(localStr: string, newHHMMSS: string): string {
  if (!localStr) return newHHMMSS;
  if (/\d{2}:\d{2}:\d{2}/.test(localStr)) {
    return localStr.replace(/\d{2}:\d{2}:\d{2}/, newHHMMSS);
  }
  return `${localStr.split(" ")[0] || ""} ${newHHMMSS}`.trim();
}

export function VideoLogSequenceDialog({
  open,
  onOpenChange,
  tapeId,
  tapeNo,
  chapterNo,
  jobNo,
  mode,
  timeline,
  focusVideoLogId,
  onSaved,
}: VideoLogSequenceDialogProps) {
  const [loading, setLoading] = useState(false);
  const [nodes, setNodes] = useState<EditableLogNode[]>([]);
  const [chapterGroups, setChapterGroups] = useState<Array<{ tape_id: number; chapter_no: string; job_no: string; startTime: string; endTime: string }>>([]);
  const [selectedChapterTapeId, setSelectedChapterTapeId] = useState<number | "ALL">("ALL");
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [syncLinkedInspTime, setSyncLinkedInspTime] = useState(true);
  const [deletedLogs, setDeletedLogs] = useState<EditableLogNode[]>([]);

  const supabase = createClient();

  useEffect(() => {
    if (open && (tapeId || tapeNo)) {
      loadTapeTree(tapeId, tapeNo);
    }
  }, [open, tapeId, tapeNo]);

  const loadTapeTree = async (tId: number | null, tNo: string) => {
    setLoading(true);
    setDeletedLogs([]);
    try {
      // Load all chapter rows sharing this tape_no (across Dive/ROV jobs) or fallback to tape_id
      let tapeRows: any[] = [];
      if (tNo && tNo !== "No Tape" && tNo !== "Unassigned" && !tNo.startsWith("TAPE #")) {
        const { data: siblingTapes } = await supabase
          .from("insp_video_tapes")
          .select("tape_id, tape_no, chapter_no, dive_job_id, rov_job_id")
          .eq("tape_no", tNo);
        tapeRows = siblingTapes || [];
      }
      if (tapeRows.length === 0 && tId) {
        const { data: singleTape } = await supabase
          .from("insp_video_tapes")
          .select("tape_id, tape_no, chapter_no, dive_job_id, rov_job_id")
          .eq("tape_id", tId);
        tapeRows = singleTape || [];
      }

      // Resolve job numbers & timelines for all chapters on this tape_no
      const diveIds = Array.from(new Set(tapeRows.map((t) => t.dive_job_id).filter(Boolean)));
      const rovIds = Array.from(new Set(tapeRows.map((t) => t.rov_job_id).filter(Boolean)));
      const [diveJobsRes, rovJobsRes] = await Promise.all([
        diveIds.length > 0
          ? supabase.from("insp_dive_jobs").select("dive_job_id, dive_no, start_time, end_time").in("dive_job_id", diveIds)
          : Promise.resolve({ data: [] }),
        rovIds.length > 0
          ? supabase.from("insp_rov_jobs").select("rov_job_id, deployment_no, start_time, end_time").in("rov_job_id", rovIds)
          : Promise.resolve({ data: [] }),
      ]);

      const diveMap = new Map<number, any>((diveJobsRes.data || []).map((d: any) => [Number(d.dive_job_id), d]));
      const rovMap = new Map<number, any>((rovJobsRes.data || []).map((r: any) => [Number(r.rov_job_id), r]));

      const sortedTapes = [...tapeRows].sort((a, b) =>
        String(a.chapter_no || "").localeCompare(String(b.chapter_no || ""), undefined, { numeric: true })
      );

      const tapeMetaMap = new Map<number, { chapter_no: string; job_no: string; timeline: string }>();
      const builtChapters = sortedTapes.map((t) => {
        const job = t.rov_job_id ? rovMap.get(Number(t.rov_job_id)) : diveMap.get(Number(t.dive_job_id));
        const jNo = t.rov_job_id
          ? job?.deployment_no || `ROV #${t.rov_job_id}`
          : t.dive_job_id
          ? job?.dive_no || `DIVE #${t.dive_job_id}`
          : jobNo;
        const ch = String(t.chapter_no || chapterNo || "1");
        const meta = {
          tape_id: t.tape_id,
          chapter_no: ch,
          job_no: jNo,
          startTime: job?.start_time || "—",
          endTime: job?.end_time || "Not Set",
        };
        tapeMetaMap.set(Number(t.tape_id), {
          chapter_no: ch,
          job_no: jNo,
          timeline: `${meta.startTime} - ${meta.endTime}`,
        });
        return meta;
      });
      setChapterGroups(builtChapters);
      setSelectedChapterTapeId("ALL");

      const allTapeIds = sortedTapes.map((t) => t.tape_id).filter(Boolean);
      const targetIds = allTapeIds.length > 0 ? allTapeIds : tId ? [tId] : [];
      if (targetIds.length === 0) {
        setNodes([]);
        return;
      }

      const { data: logData, error } = await supabase
        .from("insp_video_logs")
        .select("*")
        .in("tape_id", targetIds);

      if (error) throw error;

      const sortedLogs = [...(logData || [])].sort((a, b) => {
        const chA = tapeMetaMap.get(Number(a.tape_id))?.chapter_no || "";
        const chB = tapeMetaMap.get(Number(b.tape_id))?.chapter_no || "";
        const chCmp = chA.localeCompare(chB, undefined, { numeric: true });
        if (chCmp !== 0) return chCmp;
        return String(a.event_time || "").localeCompare(String(b.event_time || ""));
      });

      const inspIds = Array.from(new Set(sortedLogs.map((l) => l.inspection_id).filter(Boolean)));
      let recMap = new Map<number, any>();
      if (inspIds.length > 0) {
        const { data: recs } = await supabase
          .from("insp_records")
          .select("insp_id, inspection_time, component:component_id(q_id)")
          .in("insp_id", inspIds);
        (recs || []).forEach((r: any) => recMap.set(Number(r.insp_id), r));
      }

      const built: EditableLogNode[] = sortedLogs.map((l: any) => {
        const rec = l.inspection_id ? recMap.get(Number(l.inspection_id)) : null;
        const comp = rec ? (Array.isArray(rec.component) ? rec.component[0] : rec.component) : null;
        const localStr = formatDateToLocalDDMMYYYYHHMMSS(l.event_time);
        const cStart = l.tape_counter_start !== null ? Number(l.tape_counter_start) : null;
        const cEnd = l.tape_counter_end !== null ? Number(l.tape_counter_end) : null;
        const tMeta = tapeMetaMap.get(Number(l.tape_id));
        return {
          video_log_id: l.video_log_id,
          tape_id: l.tape_id,
          chapter_no: tMeta?.chapter_no || chapterNo || "1",
          job_no: tMeta?.job_no || jobNo,
          inspection_id: l.inspection_id,
          event_type: l.event_type || "EVENT",
          event_time_local: localStr,
          tape_counter_start: cStart,
          tape_counter_end: cEnd,
          counter_start_str: cStart !== null ? formatSecondsToHHMMSS(cStart) : "",
          remarks: l.remarks || null,
          componentQid: comp?.q_id || null,
          inspTime: rec?.inspection_time || null,
          originalEventTimeLocal: localStr,
          originalEventTimeRaw: l.event_time || "",
          originalCounterStart: cStart,
          originalCounterEnd: cEnd,
        };
      });

      setNodes(built);
    } catch (err) {
      console.error("Error loading tape tree:", err);
      toast.error("Failed to load video log sequence for this tape");
    } finally {
      setLoading(false);
    }
  };

  // Analyze each node per tape_id (Chapter) for sequence jumps, full date+time reversals & counter recommendations
  const nodeDiagnostics = useMemo(() => {
    const diag = new Map<
      number,
      { hasError: boolean; reasons: string[]; recommendedCounter: number | null; chapterNum: string }
    >();

    // Track state independently per tape_id (each chapter has its own counter & timeline)
    const stateByTape = new Map<
      number,
      { prevCounter: number | null; prevEpoch: number | null; prevTimeLabel: string; prevId: number | null; prevEventUpper: string }
    >();

    nodes.forEach((n, idx) => {
      const reasons: string[] = [];
      const currStart = n.tape_counter_start;
      const currDate = parseLocalDDMMYYYYHHMMSStoDate(n.event_time_local);
      const currEpoch = currDate ? currDate.getTime() : null;
      const evUpper = String(n.event_type || "").toUpperCase();

      const tState = stateByTape.get(n.tape_id) || {
        prevCounter: null,
        prevEpoch: null,
        prevTimeLabel: "",
        prevId: null,
        prevEventUpper: "",
      };

      const isNewChapter =
        evUpper === "NEW_LOG_START" ||
        evUpper === "CHAPTER_START" ||
        evUpper === "START" ||
        tState.prevEventUpper === "END";

      if (isNewChapter) {
        tState.prevCounter = null;
      }

      if (currStart !== null && n.tape_counter_end !== null && n.tape_counter_end < currStart) {
        reasons.push(`Counter end (${formatSecondsToHHMMSS(n.tape_counter_end)}) < start (${formatSecondsToHHMMSS(currStart)})`);
      }

      if (evUpper === "NEW_LOG_START" && currStart !== null && currStart !== 0) {
        reasons.push(`NEW_LOG_START should always start at 00:00:00 (currently ${formatSecondsToHHMMSS(currStart)})`);
      } else if (!isNewChapter && currStart !== null && tState.prevCounter !== null && currStart < tState.prevCounter) {
        reasons.push(`Counter jumped backward (${formatSecondsToHHMMSS(tState.prevCounter)} → ${formatSecondsToHHMMSS(currStart)}) after log #${tState.prevId}`);
      }

      if (currEpoch !== null && tState.prevEpoch !== null && currEpoch < tState.prevEpoch) {
        reasons.push(`Timestamp (${n.event_time_local}) is earlier than previous log #${tState.prevId} (${tState.prevTimeLabel})`);
      }

      // Compute recommended counter based on date & time relative to neighboring logs in same chapter
      let recommendedCounter: number | null = null;
      if (reasons.length > 0) {
        if (evUpper === "NEW_LOG_START") {
          recommendedCounter = 0;
        } else {
          const sameChapterNodes = nodes.filter((x) => x.tape_id === n.tape_id);
          const posInChapter = sameChapterNodes.findIndex((x) => x.video_log_id === n.video_log_id);
          const prevNode = posInChapter > 0 ? sameChapterNodes[posInChapter - 1] : null;
          const nextNode = posInChapter < sameChapterNodes.length - 1 ? sameChapterNodes[posInChapter + 1] : null;
          const prevDate = prevNode ? parseLocalDDMMYYYYHHMMSStoDate(prevNode.event_time_local) : null;
          const nextDate = nextNode ? parseLocalDDMMYYYYHHMMSStoDate(nextNode.event_time_local) : null;
          const prevC = prevNode?.tape_counter_end ?? prevNode?.tape_counter_start ?? null;
          const nextC = nextNode?.tape_counter_start ?? null;

          if (
            currDate &&
            prevDate &&
            nextDate &&
            prevC !== null &&
            nextC !== null &&
            nextDate.getTime() > prevDate.getTime() &&
            nextC >= prevC
          ) {
            const ratio = Math.min(
              1,
              Math.max(0, (currDate.getTime() - prevDate.getTime()) / (nextDate.getTime() - prevDate.getTime()))
            );
            recommendedCounter = Math.round(prevC + ratio * (nextC - prevC));
          } else if (currDate && prevDate && prevC !== null) {
            const elapsedSec = Math.round((currDate.getTime() - prevDate.getTime()) / 1000);
            recommendedCounter = elapsedSec > 0 ? prevC + elapsedSec : prevC + 5;
          } else if (nextC !== null) {
            recommendedCounter = Math.max(0, nextC - 5);
          }
        }
      }

      diag.set(n.video_log_id, { hasError: reasons.length > 0, reasons, recommendedCounter, chapterNum: n.chapter_no });

      if (n.tape_counter_end !== null) tState.prevCounter = n.tape_counter_end;
      else if (currStart !== null) tState.prevCounter = currStart;
      if (currEpoch !== null) {
        tState.prevEpoch = currEpoch;
        tState.prevTimeLabel = n.event_time_local;
      }
      tState.prevId = n.video_log_id;
      tState.prevEventUpper = evUpper;
      stateByTape.set(n.tape_id, tState);
    });

    return diag;
  }, [nodes]);

  const maxCounter = useMemo(() => {
    let max = 1;
    nodes.forEach((n) => {
      if (n.tape_counter_start !== null && n.tape_counter_start > max) max = n.tape_counter_start;
      if (n.tape_counter_end !== null && n.tape_counter_end > max) max = n.tape_counter_end;
    });
    return max;
  }, [nodes]);

  const totalErrorCount = useMemo(() => {
    let c = 0;
    nodeDiagnostics.forEach((d) => {
      if (d.hasError) c++;
    });
    return c;
  }, [nodeDiagnostics]);

  const moveNode = (fromIdx: number, toIdx: number) => {
    if (fromIdx === toIdx || toIdx < 0 || toIdx >= nodes.length) return;
    setNodes((prev) => {
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);

      // Auto-adjust date, time & counter for the moved node based on its new neighbors in the same chapter
      const sameChapter = next.filter((n) => n.tape_id === moved.tape_id);
      const pos = sameChapter.findIndex((n) => n.video_log_id === moved.video_log_id);
      const prevNeighbor = pos > 0 ? sameChapter[pos - 1] : null;
      const nextNeighbor = pos < sameChapter.length - 1 ? sameChapter[pos + 1] : null;

      const prevDate = prevNeighbor ? parseLocalDDMMYYYYHHMMSStoDate(prevNeighbor.event_time_local) : null;
      const nextDate = nextNeighbor ? parseLocalDDMMYYYYHHMMSStoDate(nextNeighbor.event_time_local) : null;
      const prevC = prevNeighbor?.tape_counter_end ?? prevNeighbor?.tape_counter_start ?? null;
      const nextC = nextNeighbor?.tape_counter_start ?? null;

      let recDate: Date | null = null;
      if (prevDate && nextDate) {
        recDate = new Date(Math.round((prevDate.getTime() + nextDate.getTime()) / 2));
      } else if (prevDate) {
        recDate = new Date(prevDate.getTime() + 5000);
      } else if (nextDate) {
        recDate = new Date(nextDate.getTime() - 5000);
      }

      let recCounter: number | null = moved.tape_counter_start;
      if (String(moved.event_type || "").toUpperCase() === "NEW_LOG_START") {
        recCounter = 0;
      } else if (prevC !== null && nextC !== null && nextC >= prevC) {
        recCounter = Math.round((prevC + nextC) / 2);
      } else if (prevC !== null) {
        recCounter = prevC + 5;
      } else if (nextC !== null) {
        recCounter = Math.max(0, nextC - 5);
      }

      const globalIdx = next.findIndex((n) => n.video_log_id === moved.video_log_id);
      const updatedMoved: EditableLogNode = {
        ...moved,
        event_time_local: recDate ? formatDateObjToLocalDDMMYYYYHHMMSS(recDate) : moved.event_time_local,
        tape_counter_start: recCounter,
        counter_start_str: recCounter !== null ? formatSecondsToHHMMSS(recCounter) : moved.counter_start_str,
      };
      next[globalIdx] = updatedMoved;

      toast.info(
        `Moved Log #${moved.video_log_id} → Recommended ${updatedMoved.event_time_local} | Counter ${updatedMoved.counter_start_str || "—"}`
      );
      return next;
    });
  };

  const handleSortByCounterAndAdjust = () => {
    setNodes((prev) => {
      const sorted = [...prev].sort((a, b) => {
        const cA = a.tape_counter_start ?? Number.MAX_SAFE_INTEGER;
        const cB = b.tape_counter_start ?? Number.MAX_SAFE_INTEGER;
        if (cA !== cB) return cA - cB;
        return String(a.event_time_local).localeCompare(String(b.event_time_local));
      });

      // Auto-adjust timestamps monotonically based on previous log and linked inspection time
      let lastSec = parseTimeToSeconds(timeline.split("-")[0]) ?? parseTimeToSeconds(sorted[0]?.event_time_local) ?? 0;
      return sorted.map((n, idx) => {
        const inspSec = n.inspTime ? parseTimeToSeconds(n.inspTime) : null;
        const currSec = parseTimeToSeconds(n.event_time_local);
        let targetSec = currSec ?? lastSec;

        if (idx === 0) {
          targetSec = currSec ?? inspSec ?? lastSec;
        } else {
          if (inspSec !== null && inspSec >= lastSec) {
            targetSec = inspSec;
          } else if (targetSec <= lastSec) {
            targetSec = lastSec + 5;
          }
        }
        lastSec = targetSec;
        return {
          ...n,
          event_time_local: replaceTimeInLocalDDMMYYYY(n.event_time_local, formatSecondsToHHMMSS(targetSec)),
        };
      });
    });
    toast.success("Sorted by counter & auto-adjusted timeline sequentially");
  };

  const handleAutoAdjustTimelineFromOrder = () => {
    setNodes((prev) => {
      if (prev.length === 0) return prev;
      let lastSec = parseTimeToSeconds(prev[0].event_time_local) ?? parseTimeToSeconds(timeline.split("-")[0]) ?? 0;
      let lastCounter = prev[0].tape_counter_start ?? 0;

      return prev.map((n, idx) => {
        if (idx === 0) {
          lastCounter = n.tape_counter_end ?? n.tape_counter_start ?? lastCounter;
          return n;
        }

        const currSec = parseTimeToSeconds(n.event_time_local);
        const inspSec = n.inspTime ? parseTimeToSeconds(n.inspTime) : null;
        let nextSec = currSec ?? lastSec + 5;

        if (inspSec !== null && inspSec > lastSec) {
          nextSec = inspSec;
        } else if (nextSec <= lastSec) {
          nextSec = lastSec + 5;
        }
        lastSec = nextSec;

        let nextCounterStart = n.tape_counter_start;
        if (nextCounterStart !== null && nextCounterStart < lastCounter) {
          nextCounterStart = lastCounter + 1;
        }
        let nextCounterEnd = n.tape_counter_end;
        if (nextCounterEnd !== null && nextCounterStart !== null && nextCounterEnd < nextCounterStart) {
          nextCounterEnd = nextCounterStart;
        }
        lastCounter = nextCounterEnd ?? nextCounterStart ?? lastCounter;

        return {
          ...n,
          event_time_local: replaceTimeInLocalDDMMYYYY(n.event_time_local, formatSecondsToHHMMSS(nextSec)),
          tape_counter_start: nextCounterStart,
          tape_counter_end: nextCounterEnd,
          counter_start_str: nextCounterStart !== null ? formatSecondsToHHMMSS(nextCounterStart) : "",
        };
      });
    });
    toast.success("Auto-adjusted timeline & counters based on current tree order");
  };

  const updateNodeField = (videoLogId: number, field: keyof EditableLogNode, value: any) => {
    setNodes((prev) =>
      prev.map((n) => (n.video_log_id === videoLogId ? { ...n, [field]: value } : n))
    );
  };

  const handleDeleteNode = (node: EditableLogNode) => {
    setNodes((prev) => prev.filter((n) => n.video_log_id !== node.video_log_id));
    setDeletedLogs((prev) => [...prev, node]);
    toast.info(
      node.inspection_id
        ? `Log #${node.video_log_id} (linked to Insp #${node.inspection_id}) marked for deletion. Click Save to apply.`
        : `Log #${node.video_log_id} marked for deletion. Click Save to apply.`
    );
  };

  const handleUndoDelete = (videoLogId: number) => {
    const target = deletedLogs.find((d) => d.video_log_id === videoLogId);
    if (!target) return;
    setDeletedLogs((prev) => prev.filter((d) => d.video_log_id !== videoLogId));
    setNodes((prev) => [...prev, target]);
  };

  const handleSave = async () => {
    const changed = nodes.filter(
      (n) =>
        n.event_time_local !== n.originalEventTimeLocal ||
        n.tape_counter_start !== n.originalCounterStart ||
        n.tape_counter_end !== n.originalCounterEnd
    );

    if (changed.length === 0 && deletedLogs.length === 0) {
      toast.info("No changes to save");
      onOpenChange(false);
      return;
    }

    setIsSaving(true);
    try {
      if (deletedLogs.length > 0) {
        const deleteIds = deletedLogs.map((d) => d.video_log_id);
        const { error: delError } = await supabase
          .from("insp_video_logs")
          .delete()
          .in("video_log_id", deleteIds);
        if (delError) throw delError;
      }

      for (const n of changed) {
        const utcIso = parseLocalDDMMYYYYHHMMSStoUtcIso(n.event_time_local, n.originalEventTimeRaw);
        const { error } = await supabase
          .from("insp_video_logs")
          .update({
            event_time: utcIso,
            tape_counter_start: n.tape_counter_start,
            tape_counter_end: n.tape_counter_end,
          })
          .eq("video_log_id", n.video_log_id);
        if (error) throw error;

        if (syncLinkedInspTime && n.inspection_id && n.event_time_local !== n.originalEventTimeLocal) {
          const hhmmssMatch = String(n.event_time_local).match(/(\d{2}:\d{2}:\d{2})/);
          if (hhmmssMatch) {
            await supabase
              .from("insp_records")
              .update({ inspection_time: hhmmssMatch[1] })
              .eq("insp_id", n.inspection_id);
          }
        }
      }

      const summaryParts: string[] = [];
      if (changed.length > 0) summaryParts.push(`updated ${changed.length} log(s)`);
      if (deletedLogs.length > 0) summaryParts.push(`deleted ${deletedLogs.length} log(s)`);
      toast.success(`Saved changes (${summaryParts.join(", ")})`);
      onSaved();
      onOpenChange(false);
    } catch (err: any) {
      console.error("Failed to save sequence:", err);
      toast.error(err?.message || "Failed to save video log updates");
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
                <FolderTree className="h-5 w-5 text-amber-600 dark:text-amber-400" />
                <span>Video Log Sequence & Timeline Tree</span>
                <InspectionModeBadge rovJobId={mode === "ROV" ? 1 : null} diveJobId={mode === "Diving" ? 1 : null} />
              </DialogTitle>
              <DialogDescription className="text-xs mt-0.5">
                Drag logs to reorder (or move Top/Bottom), inspect why counters/timestamps jumped, and auto-adjust the timeline.
              </DialogDescription>
            </div>
            <Badge
              variant="outline"
              className={cn(
                "text-xs font-bold",
                totalErrorCount === 0
                  ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300"
                  : "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300"
              )}
            >
              {totalErrorCount === 0 ? "Sequence Clean" : `${totalErrorCount} Sequence Issue(s)`}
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
              onClick={handleSortByCounterAndAdjust}
              disabled={loading || nodes.length === 0}
              className="h-8 rounded-lg text-xs font-semibold gap-1.5 border-blue-200 text-blue-700 hover:bg-blue-50 dark:border-blue-800 dark:text-blue-300 dark:hover:bg-blue-950/40"
            >
              <ArrowUpDown className="h-3.5 w-3.5" />
              Sort by Counter & Adjust Timeline
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleAutoAdjustTimelineFromOrder}
              disabled={loading || nodes.length === 0}
              className="h-8 rounded-lg text-xs font-semibold gap-1.5 border-amber-200 text-amber-700 hover:bg-amber-50 dark:border-amber-800 dark:text-amber-300 dark:hover:bg-amber-950/40"
            >
              <Wand2 className="h-3.5 w-3.5" />
              Auto-Adjust Timeline from Order
            </Button>
          </div>

          <label className="flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={syncLinkedInspTime}
              onChange={(e) => setSyncLinkedInspTime(e.target.checked)}
              className="rounded"
            />
            Sync linked inspection times
          </label>
        </div>

        {deletedLogs.length > 0 && (
          <div className="px-6 py-2 border-b border-rose-200 dark:border-rose-900/60 bg-rose-50/80 dark:bg-rose-950/30 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-rose-700 dark:text-rose-300">
              <Trash2 className="h-3.5 w-3.5 shrink-0" />
              <span className="font-semibold">
                {deletedLogs.length} log(s) marked for deletion (will be removed on Save):
              </span>
              {deletedLogs.map((dl) => (
                <button
                  key={dl.video_log_id}
                  type="button"
                  onClick={() => handleUndoDelete(dl.video_log_id)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800 text-[11px] font-mono font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/50 transition-colors"
                  title="Undo delete"
                >
                  <span>Log #{dl.video_log_id}</span>
                  <Undo2 className="h-3 w-3" />
                </button>
              ))}
            </div>
          </div>
        )}

        <ScrollArea className="flex-1 px-6 py-4 overflow-y-auto">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-16 gap-2">
              <Loader2 className="h-7 w-7 animate-spin text-amber-600" />
              <p className="text-xs text-slate-500">Loading video log tree...</p>
            </div>
          ) : (
            <div className="space-y-3">
              {/* Tree Root: Tape No -> Chapters (Dive / ROV No) */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/60 p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Film className="h-4 w-4 text-purple-600 dark:text-purple-400" />
                    <span className="font-mono text-xs font-bold text-slate-900 dark:text-white">
                      Tape: {tapeNo}
                    </span>
                    <Badge variant="secondary" className="text-[10px]">
                      {chapterGroups.length || 1} Chapter(s) • {nodes.length} logs
                    </Badge>
                  </div>
                </div>
                {chapterGroups.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    {chapterGroups.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setSelectedChapterTapeId("ALL")}
                        className={cn(
                          "px-2.5 py-1 rounded-lg text-[10px] font-bold border transition-colors",
                          selectedChapterTapeId === "ALL"
                            ? "bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900"
                            : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700"
                        )}
                      >
                        All Chapters
                      </button>
                    )}
                    {chapterGroups.map((cg) => {
                      const chNodes = nodes.filter((n) => n.tape_id === cg.tape_id);
                      const counters = chNodes
                        .map((n) => n.tape_counter_start)
                        .filter((c): c is number => c !== null);
                      const minC = counters.length > 0 ? formatSecondsToHHMMSS(Math.min(...counters)) : "—";
                      const maxC = counters.length > 0 ? formatSecondsToHHMMSS(Math.max(...counters)) : "—";
                      const isSelected = selectedChapterTapeId === cg.tape_id;
                      const isFocusTape = Number(cg.tape_id) === Number(tapeId);

                      return (
                        <button
                          key={cg.tape_id}
                          type="button"
                          onClick={() =>
                            setSelectedChapterTapeId(isSelected ? "ALL" : cg.tape_id)
                          }
                          title={`Job Start: ${cg.startTime} | Job End: ${cg.endTime} | Counter Range: ${minC} → ${maxC}`}
                          className={cn(
                            "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[10px] font-mono border transition-colors",
                            isSelected
                              ? "bg-purple-600 text-white border-purple-600 font-bold"
                              : isFocusTape
                              ? "bg-purple-50 text-purple-700 border-purple-300 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-700 font-bold"
                              : "bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                          )}
                        >
                          <GitBranch className="h-3 w-3 shrink-0" />
                          <span>Ch {cg.chapter_no} • {cg.job_no}</span>
                          <span className="opacity-90 font-semibold">
                            | Ctr {minC}→{maxC}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Separate Chapter Blocks (From Start → End) */}
              <div className="space-y-4">
                {(chapterGroups.length > 0
                  ? chapterGroups.filter(
                      (cg) => selectedChapterTapeId === "ALL" || cg.tape_id === selectedChapterTapeId
                    )
                  : [{ tape_id: tapeId || 0, chapter_no: chapterNo || "1", job_no: jobNo, startTime: "—", endTime: "Not Set" }]
                ).map((cg) => {
                  const chapterEntries = nodes
                    .map((n, globalIdx) => ({ node: n, globalIdx }))
                    .filter((item) => item.node.tape_id === cg.tape_id);

                  if (chapterEntries.length === 0) return null;

                  const firstTime = chapterEntries[0]?.node.event_time_local || "—";
                  const lastTime = chapterEntries[chapterEntries.length - 1]?.node.event_time_local || "—";
                  const counters = chapterEntries
                    .map((e) => e.node.tape_counter_start)
                    .filter((c): c is number => c !== null);
                  const minC = counters.length > 0 ? formatSecondsToHHMMSS(Math.min(...counters)) : "—";
                  const maxC = counters.length > 0 ? formatSecondsToHHMMSS(Math.max(...counters)) : "—";
                  const chErrorCount = chapterEntries.filter(
                    (e) => nodeDiagnostics.get(e.node.video_log_id)?.hasError
                  ).length;
                  const firstGlobalIdx = chapterEntries[0].globalIdx;
                  const lastGlobalIdx = chapterEntries[chapterEntries.length - 1].globalIdx;

                  return (
                    <div
                      key={cg.tape_id}
                      className={cn(
                        "rounded-2xl border overflow-hidden",
                        chErrorCount > 0
                          ? "border-rose-200 dark:border-rose-900/70 bg-rose-50/20 dark:bg-rose-950/10"
                          : "border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900/30"
                      )}
                    >
                      {/* Chapter Block Header with Start -> End */}
                      <div className="px-4 py-2.5 border-b border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge className="bg-purple-600 text-white font-mono text-xs font-bold">
                            Chapter {cg.chapter_no}
                          </Badge>
                          <span className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100">
                            {cg.job_no}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                          <span className="text-slate-500 dark:text-slate-400">
                            From <strong className="text-slate-800 dark:text-slate-200">{firstTime}</strong> →{" "}
                            <strong className="text-slate-800 dark:text-slate-200">{lastTime}</strong>
                          </span>
                          <Badge variant="secondary" className="text-[10px] font-mono">
                            Ctr {minC} → {maxC}
                          </Badge>
                          {chErrorCount > 0 ? (
                            <Badge className="bg-rose-600 text-white text-[10px]">
                              {chErrorCount} Issue(s)
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="text-emerald-600 border-emerald-200 bg-emerald-50 dark:bg-emerald-950/40 dark:text-emerald-300 text-[10px]">
                              Clean ({chapterEntries.length} logs)
                            </Badge>
                          )}
                        </div>
                      </div>

                      {/* Chapter Logs */}
                      <div className="p-3 pl-5 border-l-2 border-purple-200 dark:border-purple-900/60 ml-3 my-1 space-y-2">
                        {chapterEntries.map(({ node, globalIdx }, posInChapter) => {
                          const diag = nodeDiagnostics.get(node.video_log_id);
                          const isFocused = focusVideoLogId === node.video_log_id;
                          const counterPct =
                            node.tape_counter_start !== null
                              ? Math.min(100, Math.max(4, Math.round((node.tape_counter_start / maxCounter) * 100)))
                              : 0;

                          return (
                            <div
                              key={node.video_log_id}
                              draggable
                              onDragStart={() => setDragIndex(globalIdx)}
                              onDragOver={(e) => {
                                e.preventDefault();
                                setDragOverIndex(globalIdx);
                              }}
                              onDragLeave={() => setDragOverIndex(null)}
                              onDrop={() => {
                                if (dragIndex !== null && dragIndex !== globalIdx && nodes[dragIndex]?.tape_id === node.tape_id) {
                                  moveNode(dragIndex, globalIdx);
                                }
                                setDragIndex(null);
                                setDragOverIndex(null);
                              }}
                              className={cn(
                                "relative rounded-xl border p-3 transition-all",
                                diag?.hasError
                                  ? "border-rose-300 dark:border-rose-800 bg-rose-50/60 dark:bg-rose-950/25"
                                  : "border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900",
                                isFocused && "ring-2 ring-amber-500",
                                dragOverIndex === globalIdx && "border-blue-500 ring-2 ring-blue-400/50"
                              )}
                            >
                              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                                {/* Left: Drag Handle + Order + Event Info */}
                                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                                  <div className="cursor-grab active:cursor-grabbing text-slate-400 hover:text-slate-600 pt-1 shrink-0" title="Drag to reorder within chapter">
                                    <GripVertical className="h-4 w-4" />
                                  </div>

                                  <div className="space-y-1.5 min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <Badge variant="secondary" className="font-mono text-[10px] px-1.5 py-0 h-4">
                                        #{posInChapter + 1}
                                      </Badge>
                                      <span className="font-mono text-xs font-bold text-slate-800 dark:text-slate-200">
                                        Log #{node.video_log_id}
                                      </span>
                                      <Badge variant="outline" className="text-[10px] font-bold uppercase">
                                        {node.event_type}
                                      </Badge>
                                      {node.inspection_id && (
                                        <Badge className="bg-blue-50 text-blue-700 border border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 text-[10px] font-mono">
                                          Insp #{node.inspection_id} {node.componentQid ? `(${node.componentQid})` : ""}
                                        </Badge>
                                      )}
                                      {diag?.hasError ? (
                                        <Badge className="bg-rose-600 text-white text-[10px] gap-1">
                                          <AlertTriangle className="h-3 w-3" /> Jump / Sequence Error
                                        </Badge>
                                      ) : (
                                        <Badge variant="outline" className="text-emerald-600 border-emerald-200 bg-emerald-50 dark:bg-emerald-950/40 dark:text-emerald-300 text-[10px] gap-1">
                                          <CheckCircle2 className="h-3 w-3" /> OK
                                        </Badge>
                                      )}
                                    </div>

                                    {/* Graphical Counter Timeline Bar */}
                                    <div className="flex items-center gap-2">
                                      <div className="flex-1 h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                                        <div
                                          className={cn(
                                            "h-full rounded-full transition-all",
                                            diag?.hasError ? "bg-rose-500" : "bg-blue-500"
                                          )}
                                          style={{ width: `${counterPct}%` }}
                                        />
                                      </div>
                                      <span className="text-[10px] font-mono text-slate-500 w-36 text-right shrink-0">
                                        {node.tape_counter_start !== null ? formatSecondsToHHMMSS(node.tape_counter_start) : "—"} →{" "}
                                        {node.tape_counter_end !== null ? formatSecondsToHHMMSS(node.tape_counter_end) : "—"}
                                      </span>
                                    </div>

                                    {/* Error Explanation & Recommended Counter Suggestion */}
                                    {diag?.hasError && (
                                      <div className="text-[11px] text-rose-700 dark:text-rose-300 font-medium space-y-1">
                                        {diag.reasons.map((r, i) => (
                                          <p key={i}>• {r}</p>
                                        ))}
                                        {diag.recommendedCounter !== null && (
                                          <div className="flex flex-wrap items-center gap-2 pt-0.5">
                                            <span className="text-[11px] font-semibold text-blue-700 dark:text-blue-300">
                                              Recommended Counter (based on timestamp):{" "}
                                              <code className="font-mono font-bold">
                                                {formatSecondsToHHMMSS(diag.recommendedCounter)}
                                              </code>
                                            </span>
                                            <Button
                                              type="button"
                                              size="sm"
                                              variant="outline"
                                              onClick={() => {
                                                const recVal = diag.recommendedCounter!;
                                                updateNodeField(node.video_log_id, "tape_counter_start", recVal);
                                                updateNodeField(
                                                  node.video_log_id,
                                                  "counter_start_str",
                                                  formatSecondsToHHMMSS(recVal)
                                                );
                                              }}
                                              className="h-6 px-2 text-[10px] font-bold rounded-md border-blue-300 text-blue-700 bg-blue-50 hover:bg-blue-100 dark:border-blue-700 dark:text-blue-300 dark:bg-blue-950/60"
                                            >
                                              Apply {formatSecondsToHHMMSS(diag.recommendedCounter)}
                                            </Button>
                                          </div>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                </div>

                                {/* Right: Inline Local Timestamp (DD-MM-YYYY HH:MM:SS) & Counter (HH:MM:SS) + Reorder within Chapter */}
                                <div className="flex flex-wrap items-center gap-2 shrink-0">
                                  <div className="flex items-center gap-1">
                                    <Clock className="h-3 w-3 text-slate-400" />
                                    <Input
                                      value={node.event_time_local}
                                      onChange={(e) => updateNodeField(node.video_log_id, "event_time_local", e.target.value)}
                                      placeholder="DD-MM-YYYY HH:MM:SS"
                                      className="h-7.5 w-[160px] text-[11px] font-mono rounded-lg"
                                      title="Local Timestamp (DD-MM-YYYY HH:MM:SS)"
                                    />
                                  </div>

                                  <Input
                                    type="text"
                                    value={node.counter_start_str}
                                    onChange={(e) => {
                                      const raw = e.target.value;
                                      updateNodeField(node.video_log_id, "counter_start_str", raw);
                                      const parsed = parseCounterInputToSeconds(raw);
                                      if (parsed !== null || raw.trim() === "") {
                                        updateNodeField(node.video_log_id, "tape_counter_start", parsed);
                                      }
                                    }}
                                    placeholder="HH:MM:SS"
                                    className="h-7.5 w-[84px] text-[11px] font-mono rounded-lg"
                                    title="Tape Counter (HH:MM:SS)"
                                  />

                                  <div className="flex items-center border border-slate-200 dark:border-slate-700 rounded-lg overflow-hidden bg-slate-50 dark:bg-slate-800">
                                    <button
                                      type="button"
                                      disabled={posInChapter === 0}
                                      onClick={() => moveNode(globalIdx, firstGlobalIdx)}
                                      title="Move to Top of Chapter"
                                      className="p-1.5 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-30"
                                    >
                                      <ArrowUpToLine className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={posInChapter === 0}
                                      onClick={() => moveNode(globalIdx, globalIdx - 1)}
                                      title="Move Up"
                                      className="p-1.5 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-30"
                                    >
                                      <ArrowUp className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={posInChapter === chapterEntries.length - 1}
                                      onClick={() => moveNode(globalIdx, globalIdx + 1)}
                                      title="Move Down"
                                      className="p-1.5 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-30"
                                    >
                                      <ArrowDown className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={posInChapter === chapterEntries.length - 1}
                                      onClick={() => moveNode(globalIdx, lastGlobalIdx)}
                                      title="Move to Bottom of Chapter"
                                      className="p-1.5 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-30"
                                    >
                                      <ArrowDownToLine className="h-3.5 w-3.5" />
                                    </button>
                                  </div>

                                  <button
                                    type="button"
                                    onClick={() => handleDeleteNode(node)}
                                    title={
                                      node.inspection_id
                                        ? `Delete Log #${node.video_log_id} (linked to Insp #${node.inspection_id})`
                                        : `Delete wrongly entered Log #${node.video_log_id}`
                                    }
                                    className="p-1.5 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-900/50 transition-colors"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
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
            Save Sequence & Timeline
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
