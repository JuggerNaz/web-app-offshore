"use client";

import React, { useState, useEffect, useMemo } from "react";
import { createClient } from "@/utils/supabase/client";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Video,
  Search,
  Edit3,
  Save,
  Loader2,
  FolderTree,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { validateVideoLogs, VideoLogIssue, VideoLogIssueType } from "@/utils/qaqc-video-log";
import { QaqcSectionProps, stripRecordIds } from "../qaqc-types";
import { QaqcSectionShell } from "../components/QaqcSectionShell";
import { SortableTableHead, SortState, toggleSortState, compareValues } from "../components/SortableTableHead";
import { InspectionModeBadge } from "../components/InspectionModeBadge";
import { VideoLogSequenceDialog } from "../components/VideoLogSequenceDialog";
import { VideoLogPlacementDialog } from "../components/VideoLogPlacementDialog";
import { MissingVideoLogDialog } from "../components/MissingVideoLogDialog";
import {
  FilterClauseBanner,
  FilterClauseItem,
  FilterClauseToggleButton,
} from "../components/FilterClauseHelp";

const VIDEO_ISSUE_CLAUSES: FilterClauseItem[] = [
  {
    key: "Missing Video Log",
    label: "Missing Video Log",
    clause: "Dive or ROV job has 1+ inspection records, but 0 video log entries exist across its tapes.",
  },
  {
    key: "Unlinked Inspection Record",
    label: "Unlinked Inspection Record",
    clause: "Inspection record has no matching row in insp_video_logs (inspection_id is not linked).",
  },
  {
    key: "Outside Job Timeline",
    label: "Outside Job Timeline",
    clause: "Inspection time falls outside the Dive/ROV job start_time and end_time bounds.",
  },
  {
    key: "Inconsistent Sequence",
    label: "Inconsistent Sequence",
    clause: "Video log counter or timestamp jumped backward relative to the previous log in the same chapter (excluding NEW_LOG_START).",
  },
  {
    key: "Timestamp / Counter Error",
    label: "Timestamp / Counter Error",
    clause: "Video log has counter_end < counter_start or NEW_LOG_START does not begin at counter 00:00:00.",
  },
];

const VIDEO_ISSUE_OPTIONS: VideoLogIssueType[] = [
  "Missing Video Log",
  "Unlinked Inspection Record",
  "Outside Job Timeline",
  "Inconsistent Sequence",
  "Timestamp / Counter Error",
];

export default function VideoLogValidationSection({
  jobpackId,
  structureId,
  sowId,
  reportNo,
  onCountChange,
  globalSearch,
}: QaqcSectionProps) {
  const [loading, setLoading] = useState(false);
  const [issues, setIssues] = useState<VideoLogIssue[]>([]);
  const [tapes, setTapes] = useState<any[]>([]);
  const [searchTerm, setSearchTerm] = useState(globalSearch || "");

  useEffect(() => {
    if (globalSearch !== undefined) {
      setSearchTerm(globalSearch);
    }
  }, [globalSearch]);
  const [modeFilter, setModeFilter] = useState<"ALL" | "ROV" | "Diving">("ALL");
  const [issueFilter, setIssueFilter] = useState<"ALL" | VideoLogIssueType>("ALL");
  const [showRules, setShowRules] = useState(false);
  const [sortConfig, setSortConfig] = useState<SortState<"mode" | "job" | "tape" | "qid" | "type"> | null>({
    key: "job",
    direction: "asc",
  });

  // Quick Fix dialog for unlinked / out-of-timeline inspection records
  const [fixingIssue, setFixingIssue] = useState<VideoLogIssue | null>(null);
  const [fixTime, setFixTime] = useState("");
  const [fixTapeId, setFixTapeId] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  // Tree-View Sequence & Timeline dialog for Inconsistent Sequence / Counter errors
  const [sequenceIssue, setSequenceIssue] = useState<VideoLogIssue | null>(null);

  // GUI Placement & Linking dialog for Unlinked Inspection Records
  const [placementIssue, setPlacementIssue] = useState<VideoLogIssue | null>(null);

  // Job-level Missing Video Log dialog (shows all records, what's missing, and auto-generate)
  const [missingLogIssue, setMissingLogIssue] = useState<VideoLogIssue | null>(null);

  const supabase = createClient();

  useEffect(() => {
    if (sowId) {
      fetchAndValidate();
    }
  }, [sowId, reportNo, jobpackId, structureId]);

  const fetchAndValidate = async () => {
    setLoading(true);
    try {
      const [inspRes, diveRes, rovRes] = await Promise.all([
        supabase
          .from("insp_records")
          .select(`
            insp_id,
            component_id,
            rov_job_id,
            dive_job_id,
            tape_id,
            tape_count_no,
            inspection_type_code,
            inspection_date,
            inspection_time,
            inspection_data,
            component:component_id (q_id)
          `)
          .eq("jobpack_id", jobpackId)
          .eq("structure_id", structureId)
          .eq("sow_report_no", reportNo),

        supabase
          .from("insp_dive_jobs")
          .select("dive_job_id, dive_no, dive_date, start_time, end_time")
          .eq("jobpack_id", jobpackId)
          .eq("structure_id", structureId),

        supabase
          .from("insp_rov_jobs")
          .select("rov_job_id, deployment_no, deployment_date, start_time, end_time")
          .eq("jobpack_id", jobpackId)
          .eq("structure_id", structureId),
      ]);

      if (inspRes.error) throw inspRes.error;

      const records = inspRes.data || [];
      const diveJobs = diveRes.data || [];
      const rovJobs = rovRes.data || [];

      const diveIds = Array.from(
        new Set([
          ...diveJobs.map((d: any) => d.dive_job_id),
          ...records.map((r: any) => r.dive_job_id),
        ].filter(Boolean))
      );
      const rovIds = Array.from(
        new Set([
          ...rovJobs.map((r: any) => r.rov_job_id),
          ...records.map((r: any) => r.rov_job_id),
        ].filter(Boolean))
      );

      const tapeFilters: string[] = [];
      if (diveIds.length > 0) tapeFilters.push(`dive_job_id.in.(${diveIds.join(",")})`);
      if (rovIds.length > 0) tapeFilters.push(`rov_job_id.in.(${rovIds.join(",")})`);

      let loadedTapes: any[] = [];
      if (tapeFilters.length > 0) {
        const { data: tapeData } = await supabase
          .from("insp_video_tapes")
          .select("tape_id, tape_no, chapter_no, dive_job_id, rov_job_id")
          .or(tapeFilters.join(","));
        loadedTapes = tapeData || [];
      }
      setTapes(loadedTapes);

      const tapeIds = Array.from(
        new Set([
          ...loadedTapes.map((t: any) => t.tape_id),
          ...records.map((r: any) => r.tape_id),
        ].filter(Boolean))
      );

      let videoLogs: any[] = [];
      if (tapeIds.length > 0) {
        const { data: logData } = await supabase
          .from("insp_video_logs")
          .select("*")
          .in("tape_id", tapeIds);
        videoLogs = logData || [];
      }

      const detected = validateVideoLogs({
        records,
        diveJobs,
        rovJobs,
        tapes: loadedTapes,
        videoLogs,
      });

      setIssues(detected);
      onCountChange?.("video_logs", detected.length);
    } catch (err) {
      console.error("Video Log Validation Error:", err);
      toast.error("Failed to validate video logs");
    } finally {
      setLoading(false);
    }
  };

  const filteredIssues = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const list = issues.filter((iss) => {
      const matchesSearch =
        !q ||
        iss.jobNo.toLowerCase().includes(q) ||
        iss.tapeNo.toLowerCase().includes(q) ||
        iss.chapterNo.toLowerCase().includes(q) ||
        iss.componentQid.toLowerCase().includes(q) ||
        stripRecordIds(iss.details).toLowerCase().includes(q);
      if (!matchesSearch) return false;

      if (modeFilter !== "ALL" && iss.mode !== modeFilter) return false;
      if (issueFilter !== "ALL" && iss.issueType !== issueFilter) return false;
      return true;
    });

    if (!sortConfig) return list;
    return [...list].sort((a, b) => {
      if (sortConfig.key === "mode") return compareValues(a.mode, b.mode, sortConfig.direction);
      if (sortConfig.key === "job") return compareValues(a.jobNo, b.jobNo, sortConfig.direction);
      if (sortConfig.key === "tape") return compareValues(a.tapeNo, b.tapeNo, sortConfig.direction);
      if (sortConfig.key === "qid") return compareValues(a.componentQid, b.componentQid, sortConfig.direction);
      return compareValues(a.issueType, b.issueType, sortConfig.direction);
    });
  }, [issues, searchTerm, modeFilter, issueFilter, sortConfig]);

  const openFixDialog = (iss: VideoLogIssue) => {
    setFixingIssue(iss);
    setFixTime(iss.rawRecord?.inspection_time || "");
    setFixTapeId(iss.rawRecord?.tape_id ? String(iss.rawRecord.tape_id) : "");
  };

  const availableTapesForFix = useMemo(() => {
    if (!fixingIssue) return [];
    return tapes.filter((t) => {
      if (fixingIssue.rovJobId) return Number(t.rov_job_id) === Number(fixingIssue.rovJobId);
      if (fixingIssue.diveJobId) return Number(t.dive_job_id) === Number(fixingIssue.diveJobId);
      return true;
    });
  }, [fixingIssue, tapes]);

  const handleSaveFix = async () => {
    if (!fixingIssue?.inspId) return;
    setIsSaving(true);
    try {
      const updatePayload: Record<string, any> = {};
      if (fixTime.trim()) updatePayload.inspection_time = fixTime.trim();
      if (fixTapeId) updatePayload.tape_id = Number(fixTapeId);

      if (Object.keys(updatePayload).length > 0) {
        const { error } = await supabase
          .from("insp_records")
          .update(updatePayload)
          .eq("insp_id", fixingIssue.inspId);
        if (error) throw error;
      }

      // If unlinked and a tape is selected, create a matching video log link if none exists
      if (fixingIssue.issueType === "Unlinked Inspection Record" && fixTapeId) {
        const { error: logErr } = await supabase.from("insp_video_logs").insert({
          tape_id: Number(fixTapeId),
          inspection_id: fixingIssue.inspId,
          event_type: "INSPECTION",
          event_time: fixTime.trim() || fixingIssue.rawRecord?.inspection_time || "00:00:00",
          remarks: `Linked via QA-QC for ${fixingIssue.componentQid}`,
        });
        if (logErr) throw logErr;
      }

      toast.success(`Updated video log / timeline for #${fixingIssue.inspId}`);
      setFixingIssue(null);
      fetchAndValidate();
    } catch (err: any) {
      toast.error(err?.message || "Failed to update record");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <>
      <QaqcSectionShell
        title="Video Log Validation (ROV & Diving)"
        description="Checks missing video log entries per Dive/ROV job, records outside job start/end timelines, timestamp/counter sequences, and inspection-to-video-log links."
        icon={<Video className="h-4 w-4 text-amber-600 dark:text-amber-400" />}
        badgeText={`${issues.length} ${issues.length === 1 ? "Issue" : "Issues"}`}
        badgeTone="amber"
        filteredCount={filteredIssues.length}
        totalCount={issues.length}
        loading={loading}
        loadingText="Validating ROV & Diving video logs, timelines, and sequences..."
        isEmpty={issues.length === 0}
        emptyTitle="Video Logs Verified"
        emptyDescription="All ROV and Diving video logs, timelines, sequences, and inspection links are consistent."
        toolbar={
          issues.length > 0 ? (
            <div>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="relative flex-1 max-w-sm">
                  <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                  <Input
                    placeholder="Search Dive/ROV no, tape, QID, or details..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="pl-8 h-8.5 text-xs rounded-xl bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <Select value={issueFilter} onValueChange={(v) => setIssueFilter(v as any)}>
                    <SelectTrigger className="h-7.5 w-[200px] text-xs rounded-lg bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800">
                      <SelectValue placeholder="All Issue Types" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL">All Issue Types</SelectItem>
                      {VIDEO_ISSUE_OPTIONS.map((t) => (
                        <SelectItem key={t} value={t}>
                          {t}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                  <FilterClauseToggleButton showAll={showRules} onToggle={() => setShowRules((v) => !v)} />

                  {(["ALL", "ROV", "Diving"] as const).map((m) => (
                    <Button
                      key={m}
                      variant={modeFilter === m ? "default" : "outline"}
                      size="sm"
                      onClick={() => setModeFilter(m)}
                      className={cn(
                        "h-7.5 px-2.5 rounded-lg text-xs font-semibold",
                        modeFilter === m
                          ? "bg-amber-600 hover:bg-amber-700 text-white"
                          : "bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800"
                      )}
                    >
                      {m === "ALL" ? "All Modes" : m}
                    </Button>
                  ))}
                </div>
              </div>
              <FilterClauseBanner activeKey={issueFilter} clauses={VIDEO_ISSUE_CLAUSES} showAll={showRules} />
            </div>
          ) : undefined
        }
      >
        <ScrollArea className="h-[520px]">
          <Table>
            <TableHeader className="bg-slate-50/90 dark:bg-slate-800/60 sticky top-0 z-10">
              <TableRow>
                <SortableTableHead
                  label="Mode"
                  sortKey="mode"
                  sortConfig={sortConfig}
                  onSort={(k) => setSortConfig((prev) => toggleSortState(prev, k))}
                />
                <SortableTableHead
                  label="Dive / ROV No"
                  sortKey="job"
                  sortConfig={sortConfig}
                  onSort={(k) => setSortConfig((prev) => toggleSortState(prev, k))}
                />
                <SortableTableHead
                  label="Tape No"
                  sortKey="tape"
                  sortConfig={sortConfig}
                  onSort={(k) => setSortConfig((prev) => toggleSortState(prev, k))}
                />
                <SortableTableHead
                  label="Component / Record"
                  sortKey="qid"
                  sortConfig={sortConfig}
                  onSort={(k) => setSortConfig((prev) => toggleSortState(prev, k))}
                />
                <SortableTableHead
                  label="Issue & Details"
                  sortKey="type"
                  sortConfig={sortConfig}
                  onSort={(k) => setSortConfig((prev) => toggleSortState(prev, k))}
                />
                <TableHead className="text-xs font-bold text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredIssues.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-12 text-xs text-slate-400">
                    No video log issues match your filter.
                  </TableCell>
                </TableRow>
              ) : (
                filteredIssues.map((iss) => (
                  <TableRow key={iss.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                    <TableCell>
                      <InspectionModeBadge rovJobId={iss.mode === "ROV" ? 1 : null} diveJobId={iss.mode === "Diving" ? 1 : null} />
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-col">
                        <span className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100">
                          {iss.jobNo}
                        </span>
                        <span className="text-[10px] font-mono text-slate-400">{iss.timeline}</span>
                      </div>
                    </TableCell>
                    <TableCell className="font-mono text-xs text-slate-700 dark:text-slate-300">
                      <div className="flex flex-col">
                        <span>{iss.tapeNo}</span>
                        <span className="text-[10px] text-slate-400">Ch: {iss.chapterNo || "—"}</span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-col">
                        <span className="font-mono text-xs font-bold text-blue-600 dark:text-blue-400">
                          {iss.componentQid}
                        </span>
                        <span className="text-[10px] font-mono text-slate-400">{iss.timestamp}</span>
                      </div>
                    </TableCell>
                    <TableCell className="max-w-[340px]">
                      <Badge
                        variant="outline"
                        className="mb-1 text-[10px] font-bold bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800"
                      >
                        {iss.issueType}
                      </Badge>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300">{iss.details}</p>
                    </TableCell>
                    <TableCell className="text-right">
                      {iss.rawLog?.tape_id &&
                      (iss.issueType === "Inconsistent Sequence" || iss.issueType === "Timestamp / Counter Error") ? (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setSequenceIssue(iss)}
                          className="h-7.5 px-3 gap-1.5 rounded-lg text-xs font-semibold text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800 hover:bg-blue-50 dark:hover:bg-blue-950/40"
                        >
                          <FolderTree className="h-3 w-3" /> Fix Sequence
                        </Button>
                      ) : iss.issueType === "Unlinked Inspection Record" && iss.inspId ? (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setPlacementIssue(iss)}
                          className="h-7.5 px-3 gap-1.5 rounded-lg text-xs font-semibold text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800 hover:bg-amber-50 dark:hover:bg-amber-950/40"
                        >
                          <Edit3 className="h-3 w-3" /> Place / Link
                        </Button>
                      ) : iss.issueType === "Missing Video Log" ? (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setMissingLogIssue(iss)}
                          className="h-7.5 px-3 gap-1.5 rounded-lg text-xs font-semibold text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800 hover:bg-amber-50 dark:hover:bg-amber-950/40"
                        >
                          <Edit3 className="h-3 w-3" /> Fix / View Records
                        </Button>
                      ) : iss.inspId ? (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => openFixDialog(iss)}
                          className="h-7.5 px-3 gap-1.5 rounded-lg text-xs font-semibold text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800 hover:bg-amber-50 dark:hover:bg-amber-950/40"
                        >
                          <Edit3 className="h-3 w-3" /> Fix
                        </Button>
                      ) : (
                        <span className="text-[11px] text-slate-400 italic">Log in Workspace</span>
                      )}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </ScrollArea>
      </QaqcSectionShell>

      {/* Quick Fix Dialog for Inspection Time / Tape Link */}
      <Dialog open={!!fixingIssue} onOpenChange={(open) => !open && setFixingIssue(null)}>
        <DialogContent className="sm:max-w-[460px] rounded-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-bold">
              <Video className="h-5 w-5 text-amber-600 dark:text-amber-400" />
              <span>Fix Video Log / Timeline</span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              {fixingIssue?.details}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs space-y-1">
              <div className="flex justify-between">
                <span className="text-slate-500">Job / Mode:</span>
                <span className="font-mono font-bold">{fixingIssue?.jobNo} ({fixingIssue?.mode})</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Job Timeline:</span>
                <span className="font-mono font-bold">{fixingIssue?.timeline}</span>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold">Inspection Time (HH:MM:SS)</Label>
              <Input
                value={fixTime}
                onChange={(e) => setFixTime(e.target.value)}
                placeholder="HH:MM:SS"
                className="h-9 text-xs font-mono rounded-xl"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold">Assigned Video Tape</Label>
              <Select value={fixTapeId} onValueChange={setFixTapeId}>
                <SelectTrigger className="h-9 text-xs rounded-xl">
                  <SelectValue placeholder="Select video tape..." />
                </SelectTrigger>
                <SelectContent>
                  {availableTapesForFix.map((t) => (
                    <SelectItem key={t.tape_id} value={String(t.tape_id)}>
                      {t.tape_no} {t.chapter_no ? `(Ch ${t.chapter_no})` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setFixingIssue(null)} disabled={isSaving} className="rounded-xl text-xs">
              Cancel
            </Button>
            <Button
              onClick={handleSaveFix}
              disabled={isSaving}
              className="bg-amber-600 hover:bg-amber-700 text-white gap-1.5 rounded-xl text-xs font-bold"
            >
              {isSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              Save Changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {/* Tree-View Sequence & Timeline Fixer Dialog */}
      <VideoLogSequenceDialog
        open={!!sequenceIssue}
        onOpenChange={(open) => !open && setSequenceIssue(null)}
        tapeId={sequenceIssue?.rawLog?.tape_id ?? null}
        tapeNo={sequenceIssue?.tapeNo || ""}
        chapterNo={sequenceIssue?.chapterNo || ""}
        jobNo={sequenceIssue?.jobNo || ""}
        mode={sequenceIssue?.mode || "ROV"}
        timeline={sequenceIssue?.timeline || ""}
        focusVideoLogId={sequenceIssue?.videoLogId}
        onSaved={fetchAndValidate}
      />

      {/* GUI Placement & Linking Dialog for Unlinked Inspection Records */}
      <VideoLogPlacementDialog
        open={!!placementIssue}
        onOpenChange={(open) => !open && setPlacementIssue(null)}
        issue={placementIssue}
        tapes={tapes}
        onSaved={fetchAndValidate}
      />

      {/* Job-level Missing Video Log Details & Auto-Generate Dialog */}
      <MissingVideoLogDialog
        open={!!missingLogIssue}
        onOpenChange={(open) => !open && setMissingLogIssue(null)}
        issue={missingLogIssue}
        allTapes={tapes}
        onPlaceSingleRecord={(recIssue) => {
          setMissingLogIssue(null);
          setPlacementIssue(recIssue);
        }}
        onSaved={fetchAndValidate}
      />
    </>
  );
}
