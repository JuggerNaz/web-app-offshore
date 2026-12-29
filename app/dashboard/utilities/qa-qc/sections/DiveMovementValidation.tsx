"use client";

import React, { useState, useEffect, useMemo } from "react";
import { createClient } from "@/utils/supabase/client";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Navigation, Search, Clock, FolderTree } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  validateDiveMovements,
  MovementValidationIssue,
  MovementIssueType,
} from "@/utils/qaqc-dive-movements";
import { QaqcSectionProps, stripRecordIds } from "../qaqc-types";
import { QaqcSectionShell } from "../components/QaqcSectionShell";
import { SortableTableHead, SortState, toggleSortState, compareValues } from "../components/SortableTableHead";
import { InspectionModeBadge } from "../components/InspectionModeBadge";
import { MovementSequenceDialog } from "../components/MovementSequenceDialog";
import { WorksiteTimeFixDialog } from "../components/WorksiteTimeFixDialog";
import {
  FilterClauseBanner,
  FilterClauseItem,
  FilterClauseToggleButton,
} from "../components/FilterClauseHelp";

const MOVEMENT_ISSUE_CLAUSES: FilterClauseItem[] = [
  {
    key: "Missing Movement Log",
    label: "Missing Movement Log",
    clause: "Dive or ROV job has 1+ inspection records, but 0 entries in insp_dive_movements / insp_rov_movements.",
  },
  {
    key: "Missing Worksite Window",
    label: "Missing Worksite Window",
    clause: "Movements exist for the job, but no worksite arrival/exit movement (At Worksite / Diver Locked Out) was logged.",
  },
  {
    key: "Movement Sequence Error",
    label: "Movement Sequence Error",
    clause: "Consecutive movements violate valid ROV, Air, or Bell transition order (skipped step, duplicate, or timestamp reversal).",
  },
  {
    key: "Inspection Outside Worksite Window",
    label: "Inspection Outside Worksite Window",
    clause: "Inspection date & time falls outside the active worksite period (At Worksite → Leaving Worksite / Locked Out → Locked In).",
  },
];

const MOVEMENT_ISSUE_OPTIONS: MovementIssueType[] = [
  "Missing Movement Log",
  "Missing Worksite Window",
  "Movement Sequence Error",
  "Inspection Outside Worksite Window",
];

export default function DiveMovementValidationSection({
  jobpackId,
  structureId,
  sowId,
  reportNo,
  onCountChange,
  globalSearch,
}: QaqcSectionProps) {
  const [loading, setLoading] = useState(false);
  const [issues, setIssues] = useState<MovementValidationIssue[]>([]);
  const [searchTerm, setSearchTerm] = useState(globalSearch || "");

  useEffect(() => {
    if (globalSearch !== undefined) {
      setSearchTerm(globalSearch);
    }
  }, [globalSearch]);
  const [modeFilter, setModeFilter] = useState<"ALL" | "ROV" | "Diving">("ALL");
  const [issueFilter, setIssueFilter] = useState<"ALL" | MovementIssueType>("ALL");
  const [showRules, setShowRules] = useState(false);
  const [sortConfig, setSortConfig] = useState<SortState<"mode" | "job" | "window" | "qid" | "type"> | null>({
    key: "job",
    direction: "asc",
  });

  const [sequenceIssue, setSequenceIssue] = useState<MovementValidationIssue | null>(null);
  const [worksiteIssue, setWorksiteIssue] = useState<MovementValidationIssue | null>(null);
  const [recordsList, setRecordsList] = useState<any[]>([]);
  const [jobsList, setJobsList] = useState<Array<{ id: number; mode: "ROV" | "Diving"; label: string; date: string }>>([]);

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
            inspection_type_code,
            inspection_date,
            inspection_time,
            component:component_id (q_id)
          `)
          .eq("jobpack_id", jobpackId)
          .eq("structure_id", structureId)
          .eq("sow_report_no", reportNo),

        supabase
          .from("insp_dive_jobs")
          .select("dive_job_id, dive_no, dive_type, dive_date, start_time, end_time")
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
        new Set([...diveJobs.map((d: any) => d.dive_job_id), ...records.map((r: any) => r.dive_job_id)].filter(Boolean))
      );
      const rovIds = Array.from(
        new Set([...rovJobs.map((r: any) => r.rov_job_id), ...records.map((r: any) => r.rov_job_id)].filter(Boolean))
      );

      const [diveMovRes, rovMovRes] = await Promise.all([
        diveIds.length > 0
          ? supabase.from("insp_dive_movements").select("*").in("dive_job_id", diveIds)
          : Promise.resolve({ data: [], error: null }),
        rovIds.length > 0
          ? supabase.from("insp_rov_movements").select("*").in("rov_job_id", rovIds)
          : Promise.resolve({ data: [], error: null }),
      ]);

      setRecordsList(records);
      setJobsList([
        ...rovJobs.map((r: any) => ({
          id: Number(r.rov_job_id),
          mode: "ROV" as const,
          label: r.deployment_no || `ROV #${r.rov_job_id}`,
          date: r.deployment_date || "—",
        })),
        ...diveJobs.map((d: any) => ({
          id: Number(d.dive_job_id),
          mode: "Diving" as const,
          label: d.dive_no || `DIVE #${d.dive_job_id}`,
          date: d.dive_date || "—",
        })),
      ]);

      const detected = validateDiveMovements({
        records,
        diveJobs,
        rovJobs,
        diveMovements: diveMovRes.data || [],
        rovMovements: rovMovRes.data || [],
      });

      setIssues(detected);
      onCountChange?.("dive_movements", detected.length);
    } catch (err) {
      console.error("Error validating dive/ROV movements:", err);
      toast.error("Failed to validate ROV & Diver movements");
    } finally {
      setLoading(false);
    }
  };

  const filteredIssues = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const list = issues.filter((iss) => {
      if (modeFilter !== "ALL" && iss.mode !== modeFilter) return false;
      if (issueFilter !== "ALL" && iss.issueType !== issueFilter) return false;
      if (!q) return true;
      return (
        iss.jobNo.toLowerCase().includes(q) ||
        iss.componentQid.toLowerCase().includes(q) ||
        iss.worksiteWindowLabel.toLowerCase().includes(q) ||
        stripRecordIds(iss.details).toLowerCase().includes(q) ||
        iss.issueType.toLowerCase().includes(q) ||
        iss.diveCategory.toLowerCase().includes(q)
      );
    });

    if (!sortConfig) return list;
    return [...list].sort((a, b) => {
      if (sortConfig.key === "mode") return compareValues(a.mode, b.mode, sortConfig.direction);
      if (sortConfig.key === "job") return compareValues(a.jobNo, b.jobNo, sortConfig.direction);
      if (sortConfig.key === "window") return compareValues(a.worksiteWindowLabel, b.worksiteWindowLabel, sortConfig.direction);
      if (sortConfig.key === "qid") return compareValues(a.componentQid, b.componentQid, sortConfig.direction);
      return compareValues(a.issueType, b.issueType, sortConfig.direction);
    });
  }, [issues, searchTerm, modeFilter, issueFilter, sortConfig]);

  return (
    <>
      <QaqcSectionShell
        title="ROV & Diver Movement Validation"
        description="Checks ROV, Air Dive, and Bell/Sat Dive movement sequences, detects jumps or missing steps, and verifies inspection records fall within active worksite periods."
        icon={<Navigation className="h-4 w-4 text-amber-600 dark:text-amber-400" />}
        badgeText={`${issues.length} ${issues.length === 1 ? "Issue" : "Issues"}`}
        badgeTone="amber"
        filteredCount={filteredIssues.length}
        totalCount={issues.length}
        loading={loading}
        loadingText="Validating ROV & Diver movement sequences and worksite windows..."
        isEmpty={issues.length === 0}
        emptyTitle="Movements & Worksite Windows Verified"
        emptyDescription="All ROV and Diver movement sequences follow valid transitions and all inspection records fall within worksite periods."
        toolbar={
          issues.length > 0 ? (
            <div>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="relative flex-1 max-w-sm">
                  <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                  <Input
                    placeholder="Search Dive/ROV no, QID, movement, or details..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="pl-8 h-8.5 text-xs rounded-xl bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <Select value={issueFilter} onValueChange={(v) => setIssueFilter(v as any)}>
                    <SelectTrigger className="h-7.5 w-[235px] text-xs rounded-lg bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800">
                      <SelectValue placeholder="All Issue Types" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL">All Issue Types</SelectItem>
                      {MOVEMENT_ISSUE_OPTIONS.map((t) => (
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
              <FilterClauseBanner activeKey={issueFilter} clauses={MOVEMENT_ISSUE_CLAUSES} showAll={showRules} />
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
                  label="Worksite Window"
                  sortKey="window"
                  sortConfig={sortConfig}
                  onSort={(k) => setSortConfig((prev) => toggleSortState(prev, k))}
                />
                <SortableTableHead
                  label="Component / Step"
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
                    No movement issues match your filter.
                  </TableCell>
                </TableRow>
              ) : (
                filteredIssues.map((iss) => (
                  <TableRow key={iss.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                    <TableCell>
                      <div className="flex items-center gap-1">
                        <InspectionModeBadge
                          rovJobId={iss.mode === "ROV" ? 1 : null}
                          diveJobId={iss.mode === "Diving" ? 1 : null}
                        />
                        {iss.mode === "Diving" && (
                          <Badge variant="outline" className="text-[10px] font-mono">
                            {iss.diveCategory}
                          </Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100">
                      {iss.jobNo}
                    </TableCell>
                    <TableCell className="font-mono text-[11px] text-slate-600 dark:text-slate-300 max-w-[230px]">
                      {iss.worksiteWindowLabel}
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
                        className={cn(
                          "mb-1 text-[10px] font-bold",
                          iss.issueType === "Inspection Outside Worksite Window"
                            ? "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800"
                            : "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800"
                        )}
                      >
                        {iss.issueType}
                      </Badge>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300">{iss.details}</p>
                    </TableCell>
                    <TableCell className="text-right">
                      {iss.issueType === "Inspection Outside Worksite Window" ? (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setWorksiteIssue(iss)}
                          className="h-7.5 px-3 gap-1.5 rounded-lg text-xs font-semibold text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                        >
                          <Clock className="h-3 w-3" /> Fix Worksite Time
                        </Button>
                      ) : (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setSequenceIssue(iss)}
                          className="h-7.5 px-3 gap-1.5 rounded-lg text-xs font-semibold text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800 hover:bg-blue-50 dark:hover:bg-blue-950/40"
                        >
                          <FolderTree className="h-3 w-3" /> Fix Movements
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </ScrollArea>
      </QaqcSectionShell>

      {/* Movement Sequence & Timeline Tree Fixer */}
      <MovementSequenceDialog
        open={!!sequenceIssue}
        onOpenChange={(open) => !open && setSequenceIssue(null)}
        mode={sequenceIssue?.mode || "ROV"}
        diveCategory={sequenceIssue?.diveCategory || "ROV"}
        jobId={sequenceIssue?.rovJobId || sequenceIssue?.diveJobId || null}
        jobNo={sequenceIssue?.jobNo || ""}
        jobInfo={sequenceIssue?.jobInfo}
        focusMovementId={sequenceIssue?.movementId}
        onSaved={fetchAndValidate}
      />

      {/* Out-of-Worksite Inspection Time Fixer (Tree-View Diving/ROV Timeline) */}
      <WorksiteTimeFixDialog
        open={!!worksiteIssue}
        onOpenChange={(open) => !open && setWorksiteIssue(null)}
        issue={worksiteIssue}
        jobRecords={
          worksiteIssue
            ? recordsList.filter((r) =>
                worksiteIssue.rovJobId
                  ? Number(r.rov_job_id) === Number(worksiteIssue.rovJobId)
                  : worksiteIssue.diveJobId
                  ? Number(r.dive_job_id) === Number(worksiteIssue.diveJobId)
                  : false
              )
            : []
        }
        allJobs={jobsList}
        onSaved={fetchAndValidate}
      />
    </>
  );
}
