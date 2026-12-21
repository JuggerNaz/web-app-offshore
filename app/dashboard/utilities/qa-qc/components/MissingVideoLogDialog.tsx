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
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  Video,
  AlertTriangle,
  CheckCircle2,
  Plus,
  Wand2,
  Loader2,
  Clock,
  Film,
  Link2,
  Save,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { parseClientDate } from "@/utils/client-date";
import { VideoLogIssue } from "@/utils/qaqc-video-log";
import { InspectionModeBadge } from "./InspectionModeBadge";

interface MissingVideoLogDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  issue: VideoLogIssue | null;
  allTapes: any[];
  onPlaceSingleRecord: (recordIssue: VideoLogIssue) => void;
  onSaved: () => void;
}

function formatDateDDMMYYYY(dateStr: string | null | undefined): string {
  if (!dateStr) return "—";
  const m = String(dateStr).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  const d = parseClientDate(dateStr);
  if (isNaN(d.getTime())) return String(dateStr);
  return `${String(d.getDate()).padStart(2, "0")}-${String(d.getMonth() + 1).padStart(2, "0")}-${d.getFullYear()}`;
}

function normalizeHHMMSS(timeStr: string | null | undefined): string {
  if (!timeStr) return "";
  const m = String(timeStr).match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (!m) return "";
  return `${String(m[1]).padStart(2, "0")}:${m[2]}:${m[3] || "00"}`;
}

function parseTimeToSeconds(timeStr: string | null | undefined): number | null {
  const norm = normalizeHHMMSS(timeStr);
  if (!norm) return null;
  const [h, m, s] = norm.split(":").map(Number);
  return h * 3600 + m * 60 + s;
}

function formatSecondsToHHMMSS(sec: number | null | undefined): string {
  if (sec === null || sec === undefined || isNaN(Number(sec))) return "—";
  const clamped = Math.max(0, Math.floor(Number(sec)));
  const h = Math.floor(clamped / 3600);
  const m = Math.floor((clamped % 3600) / 60);
  const s = clamped % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function parseCounterToSeconds(val: any): number | null {
  if (val === null || val === undefined || val === "") return null;
  const str = String(val).trim();
  if (/^\d+$/.test(str)) return parseInt(str, 10);
  return parseTimeToSeconds(str);
}

function buildUtcIsoFromDateAndTime(dateStr: string | null | undefined, hhmmss: string): string {
  const today = new Date();
  const y = today.getFullYear();
  const mo = today.getMonth();
  const da = today.getDate();

  let year = y;
  let month = mo;
  let day = da;

  if (dateStr) {
    const isoMatch = String(dateStr).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (isoMatch) {
      year = Number(isoMatch[1]);
      month = Number(isoMatch[2]) - 1;
      day = Number(isoMatch[3]);
    } else {
      const d = parseClientDate(dateStr);
      if (!isNaN(d.getTime())) {
        year = d.getFullYear();
        month = d.getMonth();
        day = d.getDate();
      }
    }
  }

  const [hh, mm, ss] = (normalizeHHMMSS(hhmmss) || "00:00:00").split(":").map(Number);
  return new Date(year, month, day, hh || 0, mm || 0, ss || 0).toISOString();
}

export function MissingVideoLogDialog({
  open,
  onOpenChange,
  issue,
  allTapes,
  onPlaceSingleRecord,
  onSaved,
}: MissingVideoLogDialogProps) {
  const supabase = createClient();

  const [localTapes, setLocalTapes] = useState<any[]>([]);
  const [selectedTapeId, setSelectedTapeId] = useState<string>("");
  const [includeStartLog, setIncludeStartLog] = useState(true);
  const [includeEndLog, setIncludeEndLog] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);

  // Job timeline editing
  const [jobStartTime, setJobStartTime] = useState("");
  const [jobEndTime, setJobEndTime] = useState("");
  const [isSavingJobTime, setIsSavingJobTime] = useState(false);

  // Inline create tape
  const [showCreateTape, setShowCreateTape] = useState(false);
  const [newTapeNo, setNewTapeNo] = useState("");
  const [newChapterNo, setNewChapterNo] = useState("1");
  const [isCreatingTape, setIsCreatingTape] = useState(false);

  useEffect(() => {
    setLocalTapes(allTapes || []);
  }, [allTapes]);

  useEffect(() => {
    if (!open || !issue) return;
    const jobTapes = (issue.jobTapes || []).length > 0
      ? issue.jobTapes!
      : (allTapes || []).filter((t) =>
          issue.rovJobId
            ? Number(t.rov_job_id) === Number(issue.rovJobId)
            : issue.diveJobId
            ? Number(t.dive_job_id) === Number(issue.diveJobId)
            : false
        );

    setSelectedTapeId(jobTapes[0]?.tape_id ? String(jobTapes[0].tape_id) : "");
    setJobStartTime(normalizeHHMMSS(issue.jobInfo?.start_time) || "");
    setJobEndTime(normalizeHHMMSS(issue.jobInfo?.end_time) || "");
    setShowCreateTape(jobTapes.length === 0);
    setNewTapeNo(`${issue.jobNo || "TAPE"}/V001R`);
    setNewChapterNo("1");
  }, [open, issue, allTapes]);

  const tapeMap = useMemo(() => {
    const m = new Map<number, any>();
    localTapes.forEach((t) => m.set(Number(t.tape_id), t));
    return m;
  }, [localTapes]);

  const jobTapes = useMemo(() => {
    if (!issue) return [];
    return localTapes.filter((t) =>
      issue.rovJobId
        ? Number(t.rov_job_id) === Number(issue.rovJobId)
        : issue.diveJobId
        ? Number(t.dive_job_id) === Number(issue.diveJobId)
        : false
    );
  }, [localTapes, issue]);

  const sortedRecords = useMemo(() => {
    const recs = [...(issue?.jobRecords || [])];
    return recs.sort((a, b) => {
      const da = `${a.inspection_date || ""} ${normalizeHHMMSS(a.inspection_time) || ""}`;
      const db = `${b.inspection_date || ""} ${normalizeHHMMSS(b.inspection_time) || ""}`;
      return da.localeCompare(db);
    });
  }, [issue]);

  const missingBreakdown = useMemo(() => {
    if (!issue) return { items: [] as string[], recMissingTape: 0, recMissingCounter: 0, recMissingTime: 0 };
    const items: string[] = [];
    items.push(`0 video log entries exist in insp_video_logs for ${issue.jobNo} (${sortedRecords.length} inspection record(s) need log entries).`);
    if (jobTapes.length === 0) {
      items.push("No Video Tape / Chapter is registered for this Dive/ROV job in insp_video_tapes.");
    }
    if (!normalizeHHMMSS(issue.jobInfo?.start_time)) {
      items.push("Job Start Time is not set.");
    }
    if (!normalizeHHMMSS(issue.jobInfo?.end_time)) {
      items.push("Job End Time is not set.");
    }

    let recMissingTape = 0;
    let recMissingCounter = 0;
    let recMissingTime = 0;
    sortedRecords.forEach((r) => {
      if (!r.tape_id || !tapeMap.has(Number(r.tape_id))) recMissingTape++;
      if (parseCounterToSeconds(r.tape_count_no) === null) recMissingCounter++;
      if (!normalizeHHMMSS(r.inspection_time)) recMissingTime++;
    });

    if (recMissingTape > 0) items.push(`${recMissingTape} record(s) have a missing or invalid Tape/Chapter link.`);
    if (recMissingCounter > 0) items.push(`${recMissingCounter} record(s) are missing a Tape Counter No.`);
    if (recMissingTime > 0) items.push(`${recMissingTime} record(s) are missing an Inspection Time.`);

    return { items, recMissingTape, recMissingCounter, recMissingTime };
  }, [issue, sortedRecords, jobTapes, tapeMap]);

  if (!issue) return null;

  const handleSaveJobTimeline = async () => {
    setIsSavingJobTime(true);
    try {
      const payload: Record<string, any> = {
        start_time: jobStartTime.trim() || null,
        end_time: jobEndTime.trim() || null,
      };
      if (issue.rovJobId) {
        const { error } = await supabase.from("insp_rov_jobs").update(payload).eq("rov_job_id", issue.rovJobId);
        if (error) throw error;
      } else if (issue.diveJobId) {
        const { error } = await supabase.from("insp_dive_jobs").update(payload).eq("dive_job_id", issue.diveJobId);
        if (error) throw error;
      }
      toast.success("Updated job start/end timeline");
      onSaved();
    } catch (err: any) {
      toast.error(err?.message || "Failed to update job timeline");
    } finally {
      setIsSavingJobTime(false);
    }
  };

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
      if (issue.rovJobId) insertPayload.rov_job_id = issue.rovJobId;
      if (issue.diveJobId) insertPayload.dive_job_id = issue.diveJobId;

      const { data: created, error } = await supabase
        .from("insp_video_tapes")
        .insert(insertPayload)
        .select("*")
        .single();
      if (error) throw error;

      setLocalTapes((prev) => [...prev, created]);
      setSelectedTapeId(String(created.tape_id));
      setShowCreateTape(false);
      toast.success(`Created Tape ${created.tape_no} (Ch ${created.chapter_no})`);
    } catch (err: any) {
      toast.error(err?.message || "Failed to create tape");
    } finally {
      setIsCreatingTape(false);
    }
  };

  const handleAutoGenerateAll = async () => {
    if (!selectedTapeId) {
      toast.error("Please select or create a Target Tape & Chapter first");
      return;
    }
    if (sortedRecords.length === 0) {
      toast.error("No inspection records found for this job");
      return;
    }

    setIsGenerating(true);
    try {
      const targetTapeId = Number(selectedTapeId);
      const jobDate = issue.jobInfo?.deployment_date || issue.jobInfo?.dive_date || sortedRecords[0]?.inspection_date;
      const baseStartTime =
        normalizeHHMMSS(jobStartTime) ||
        normalizeHHMMSS(sortedRecords[0]?.inspection_time) ||
        "00:00:00";
      const baseStartSec = parseTimeToSeconds(baseStartTime) ?? 0;

      const logsToInsert: any[] = [];
      let lastAssignedCounter = 0;

      if (includeStartLog) {
        logsToInsert.push({
          tape_id: targetTapeId,
          event_type: "NEW_LOG_START",
          event_time: buildUtcIsoFromDateAndTime(jobDate, baseStartTime),
          tape_counter_start: 0,
          remarks: `Auto-generated start log for ${issue.jobNo}`,
        });
      }

      const usedCounters = new Set<number>();
      for (const rec of sortedRecords) {
        const recTime = normalizeHHMMSS(rec.inspection_time) || baseStartTime;
        const recSec = parseTimeToSeconds(recTime) ?? baseStartSec;
        const existingCounter = parseCounterToSeconds(rec.tape_count_no);

        let counterSec =
          existingCounter !== null
            ? existingCounter
            : Math.max(0, recSec >= baseStartSec ? recSec - baseStartSec : lastAssignedCounter + 10);

        // Avoid counter collision with previous records
        while (usedCounters.has(counterSec) || counterSec <= lastAssignedCounter) {
          counterSec = Math.max(counterSec + 1, lastAssignedCounter + 5);
        }
        usedCounters.add(counterSec);
        lastAssignedCounter = counterSec;

        logsToInsert.push({
          tape_id: targetTapeId,
          inspection_id: rec.insp_id,
          event_type: "INSPECTION",
          event_time: buildUtcIsoFromDateAndTime(rec.inspection_date || jobDate, recTime),
          tape_counter_start: counterSec,
          remarks: `Auto-logged via QA-QC for ${rec.component?.q_id || `Insp #${rec.insp_id}`}`,
        });

        // Sync tape_id & tape_count_no on insp_records if missing
        const recUpdate: Record<string, any> = {};
        if (!rec.tape_id || Number(rec.tape_id) !== targetTapeId) recUpdate.tape_id = targetTapeId;
        if (existingCounter === null) recUpdate.tape_count_no = formatSecondsToHHMMSS(counterSec);
        if (Object.keys(recUpdate).length > 0) {
          await supabase.from("insp_records").update(recUpdate).eq("insp_id", rec.insp_id);
        }
      }

      if (includeEndLog) {
        const lastRec = sortedRecords[sortedRecords.length - 1];
        const endTime = normalizeHHMMSS(jobEndTime) || normalizeHHMMSS(lastRec?.inspection_time) || baseStartTime;
        logsToInsert.push({
          tape_id: targetTapeId,
          event_type: "END",
          event_time: buildUtcIsoFromDateAndTime(lastRec?.inspection_date || jobDate, endTime),
          tape_counter_start: lastAssignedCounter + 5,
          remarks: `Auto-generated end log for ${issue.jobNo}`,
        });
      }

      const { error } = await supabase.from("insp_video_logs").insert(logsToInsert);
      if (error) throw error;

      toast.success(`Generated ${logsToInsert.length} video log entry(s) for ${issue.jobNo}`);
      onSaved();
      onOpenChange(false);
    } catch (err: any) {
      console.error("Auto-generate video logs failed:", err);
      toast.error(err?.message || "Failed to generate video logs");
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[960px] max-h-[92vh] flex flex-col p-0 rounded-2xl overflow-hidden">
        <DialogHeader className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/80 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
            <div>
              <DialogTitle className="flex items-center gap-2 text-base sm:text-lg font-bold">
                <Video className="h-5 w-5 text-amber-600 dark:text-amber-400" />
                <span>Missing Video Log Details & Fix — {issue.jobNo}</span>
                <InspectionModeBadge
                  rovJobId={issue.mode === "ROV" ? 1 : null}
                  diveJobId={issue.mode === "Diving" ? 1 : null}
                />
              </DialogTitle>
              <DialogDescription className="text-xs mt-0.5">
                Review what information is missing, inspect all {sortedRecords.length} record(s) under this job, and auto-generate or link video logs.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <ScrollArea className="flex-1 px-6 py-4 overflow-y-auto">
          <div className="space-y-4">
            {/* 1. What Info is Missing */}
            <div className="rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50/70 dark:bg-rose-950/25 p-3.5 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-rose-800 dark:text-rose-300">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>What Information Is Missing</span>
              </div>
              <ul className="space-y-1 text-xs text-rose-700 dark:text-rose-300 pl-5 list-disc">
                {missingBreakdown.items.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>

            {/* 2. Job Timeline & Tape Configuration */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {/* Job Start/End Time */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5 text-blue-600" />
                    Job Timeline ({formatDateDDMMYYYY(issue.timestamp)})
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={isSavingJobTime}
                    onClick={handleSaveJobTimeline}
                    className="h-7 px-2.5 text-[11px] font-semibold gap-1 rounded-lg"
                  >
                    {isSavingJobTime ? <Loader2 className="h-3 w-3 animate-spin" /> : <Save className="h-3 w-3" />}
                    Save Times
                  </Button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10px] font-bold uppercase text-slate-500">Start Time (HH:MM:SS)</label>
                    <Input
                      value={jobStartTime}
                      onChange={(e) => setJobStartTime(e.target.value)}
                      placeholder="HH:MM:SS"
                      className="h-8 mt-1 text-xs font-mono rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold uppercase text-slate-500">
                      End Time {!jobEndTime && <span className="text-rose-600">(Missing)</span>}
                    </label>
                    <Input
                      value={jobEndTime}
                      onChange={(e) => setJobEndTime(e.target.value)}
                      placeholder="HH:MM:SS"
                      className={cn(
                        "h-8 mt-1 text-xs font-mono rounded-lg",
                        !jobEndTime && "border-rose-300 dark:border-rose-800"
                      )}
                    />
                  </div>
                </div>
              </div>

              {/* Target Tape & Chapter */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                    <Film className="h-3.5 w-3.5 text-purple-600" />
                    Target Tape & Chapter
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowCreateTape((v) => !v)}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:underline dark:text-blue-400"
                  >
                    <Plus className="h-3 w-3" /> {showCreateTape ? "Cancel" : "New Tape / Ch"}
                  </button>
                </div>

                {showCreateTape ? (
                  <div className="flex items-end gap-2">
                    <div className="flex-1">
                      <label className="text-[10px] font-bold uppercase text-slate-500">Tape No</label>
                      <Input
                        value={newTapeNo}
                        onChange={(e) => setNewTapeNo(e.target.value)}
                        className="h-8 mt-1 text-xs font-mono rounded-lg"
                      />
                    </div>
                    <div className="w-20">
                      <label className="text-[10px] font-bold uppercase text-slate-500">Ch</label>
                      <Input
                        value={newChapterNo}
                        onChange={(e) => setNewChapterNo(e.target.value)}
                        className="h-8 mt-1 text-xs font-mono rounded-lg"
                      />
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      disabled={isCreatingTape}
                      onClick={handleCreateTape}
                      className="h-8 rounded-lg text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white"
                    >
                      {isCreatingTape ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Create"}
                    </Button>
                  </div>
                ) : (
                  <Select value={selectedTapeId} onValueChange={setSelectedTapeId}>
                    <SelectTrigger className="h-8 text-xs font-mono rounded-lg">
                      <SelectValue placeholder="Select Tape & Chapter..." />
                    </SelectTrigger>
                    <SelectContent>
                      {jobTapes.map((t) => (
                        <SelectItem key={t.tape_id} value={String(t.tape_id)} className="text-xs font-mono">
                          {t.tape_no} • Ch {t.chapter_no || "1"}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}

                <div className="flex flex-wrap items-center gap-4 pt-1 text-[11px] text-slate-600 dark:text-slate-300">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeStartLog}
                      onChange={(e) => setIncludeStartLog(e.target.checked)}
                      className="rounded"
                    />
                    Include <code className="font-mono font-bold">NEW_LOG_START</code> (00:00:00)
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeEndLog}
                      onChange={(e) => setIncludeEndLog(e.target.checked)}
                      className="rounded"
                    />
                    Include <code className="font-mono font-bold">END</code> log
                  </label>
                </div>
              </div>
            </div>

            {/* 3. Inspection Records Table */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-white dark:bg-slate-900">
              <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/50 flex items-center justify-between">
                <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  Inspection Records under {issue.jobNo} ({sortedRecords.length})
                </span>
                <span className="text-[11px] text-slate-500">
                  Auto-generate all logs below, or click &quot;Place / Link&quot; on any single record.
                </span>
              </div>
              <Table>
                <TableHeader className="bg-slate-50/60 dark:bg-slate-900">
                  <TableRow>
                    <TableHead className="text-[11px] font-bold">Insp #</TableHead>
                    <TableHead className="text-[11px] font-bold">Component QID</TableHead>
                    <TableHead className="text-[11px] font-bold">Type</TableHead>
                    <TableHead className="text-[11px] font-bold">Date & Time</TableHead>
                    <TableHead className="text-[11px] font-bold">Tape / Ch</TableHead>
                    <TableHead className="text-[11px] font-bold">Counter</TableHead>
                    <TableHead className="text-[11px] font-bold">Missing Info</TableHead>
                    <TableHead className="text-[11px] font-bold text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sortedRecords.map((rec) => {
                    const comp = Array.isArray(rec.component) ? rec.component[0] : rec.component;
                    const qid = comp?.q_id || `Comp #${rec.component_id}`;
                    const tape = rec.tape_id ? tapeMap.get(Number(rec.tape_id)) : null;
                    const timeStr = normalizeHHMMSS(rec.inspection_time);
                    const ctrSec = parseCounterToSeconds(rec.tape_count_no);
                    const missingTags: string[] = ["Video Log"];
                    if (!tape) missingTags.push("Tape");
                    if (ctrSec === null) missingTags.push("Counter");
                    if (!timeStr) missingTags.push("Time");

                    return (
                      <TableRow key={rec.insp_id} className="text-xs">
                        <TableCell className="font-mono font-semibold">#{rec.insp_id}</TableCell>
                        <TableCell className="font-mono font-bold text-blue-600 dark:text-blue-400">
                          {qid}
                        </TableCell>
                        <TableCell className="font-mono text-[11px]">
                          {rec.inspection_type_code || "—"}
                        </TableCell>
                        <TableCell className="font-mono text-[11px]">
                          {formatDateDDMMYYYY(rec.inspection_date)} {timeStr || <span className="text-rose-500">Missing</span>}
                        </TableCell>
                        <TableCell className="font-mono text-[11px]">
                          {tape ? `${tape.tape_no} (Ch ${tape.chapter_no || "1"})` : <span className="text-rose-500">Missing</span>}
                        </TableCell>
                        <TableCell className="font-mono text-[11px]">
                          {ctrSec !== null ? formatSecondsToHHMMSS(ctrSec) : <span className="text-rose-500">Missing</span>}
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap gap-1">
                            {missingTags.map((tag) => (
                              <Badge
                                key={tag}
                                variant="outline"
                                className="text-[10px] px-1.5 py-0 bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800"
                              >
                                {tag}
                              </Badge>
                            ))}
                          </div>
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              onPlaceSingleRecord({
                                id: `unlinked-${rec.insp_id}`,
                                mode: issue.mode,
                                issueType: "Unlinked Inspection Record",
                                jobNo: issue.jobNo,
                                tapeNo: tape?.tape_no || "Unassigned",
                                chapterNo: tape?.chapter_no || "—",
                                componentQid: qid,
                                inspId: rec.insp_id,
                                timestamp: `${formatDateDDMMYYYY(rec.inspection_date)} ${timeStr || "—"}`,
                                timeline: issue.timeline,
                                details: `Inspection #${rec.insp_id} (${qid}) is not linked to any video log entry.`,
                                rovJobId: issue.rovJobId,
                                diveJobId: issue.diveJobId,
                                rawRecord: rec,
                              });
                            }}
                            className="h-7 px-2.5 text-[11px] font-semibold gap-1 rounded-lg text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800"
                          >
                            <Link2 className="h-3 w-3" /> Place / Link
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          </div>
        </ScrollArea>

        <DialogFooter className="px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/80 shrink-0">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isGenerating} className="rounded-xl text-xs">
            Close
          </Button>
          <Button
            onClick={handleAutoGenerateAll}
            disabled={isGenerating || !selectedTapeId || sortedRecords.length === 0}
            className="bg-amber-600 hover:bg-amber-700 text-white gap-1.5 rounded-xl text-xs font-bold"
          >
            {isGenerating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wand2 className="h-3.5 w-3.5" />}
            Auto-Generate Video Logs for All {sortedRecords.length} Record(s)
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
