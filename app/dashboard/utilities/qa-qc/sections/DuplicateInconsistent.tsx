"use client";

import React, { useState, useEffect, useMemo } from "react";
import { createClient } from "@/utils/supabase/client";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
  CopyCheck,
  Search,
  Eye,
  Trash2,
  Loader2,
  Paperclip,
  FileText,
  Lock,
  Image as ImageIcon,
  FileVideo,
  ExternalLink,
} from "lucide-react";
import { Label } from "@/components/ui/label";
import { resolveInspectionSchemaFields } from "@/utils/qaqc-required-fields";
import InspectionField from "../../../inspection-v2/workspace/components/InspectionField";
import { useLibOptions } from "../useLibOptions";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  detectDuplicatesAndInconsistencies,
  DuplicateInconsistentGroup,
  DuplicateIssueCategory,
} from "@/utils/qaqc-duplicate-inconsistent";
import { QaqcSectionProps, stripRecordIds } from "../qaqc-types";
import { QaqcSectionShell } from "../components/QaqcSectionShell";
import { SortableTableHead, SortState, toggleSortState, compareValues } from "../components/SortableTableHead";
import { InspectionModeBadge, getInspectionMode } from "../components/InspectionModeBadge";
import {
  FilterClauseBanner,
  FilterClauseItem,
  FilterClauseToggleButton,
} from "../components/FilterClauseHelp";

const DUPLICATE_CLAUSES: FilterClauseItem[] = [
  {
    key: "Duplicate Record",
    label: "Duplicate Record",
    clause: "Same component & inspection type have 2+ records where all task-specific field values match (excluding dive/ROV no, tape, chapter, counter, date/time).",
  },
  {
    key: "Duplicate Anomaly",
    label: "Duplicate Anomaly",
    clause: "Multiple anomaly entries under the same component share identical defect description, category, type, and priority.",
  },
  {
    key: "Data / Attachment Inconsistency",
    label: "Data / Attachment Inconsistency",
    clause: "Conflicts between inspection status/has_anomaly flag, linked anomaly records, or missing attachments across records for the same component.",
  },
];

const CATEGORY_OPTIONS: DuplicateIssueCategory[] = [
  "Duplicate Record",
  "Duplicate Anomaly",
  "Data / Attachment Inconsistency",
];

export default function DuplicateInconsistentSection({
  jobpackId,
  structureId,
  sowId,
  reportNo,
  onCountChange,
  globalSearch,
}: QaqcSectionProps) {
  const [loading, setLoading] = useState(false);
  const [groups, setGroups] = useState<DuplicateInconsistentGroup[]>([]);
  const [searchTerm, setSearchTerm] = useState(globalSearch || "");

  useEffect(() => {
    if (globalSearch !== undefined) {
      setSearchTerm(globalSearch);
    }
  }, [globalSearch]);
  const [categoryFilter, setCategoryFilter] = useState<"ALL" | DuplicateIssueCategory>("ALL");
  const [showRules, setShowRules] = useState(false);
  const [modeFilter, setModeFilter] = useState<"ALL" | "ROV" | "Diving">("ALL");
  const [sortConfig, setSortConfig] = useState<SortState<"qid" | "category" | "title" | "count"> | null>({
    key: "qid",
    direction: "asc",
  });

  const [reviewingGroup, setReviewingGroup] = useState<DuplicateInconsistentGroup | null>(null);
  const [deletingKey, setDeletingKey] = useState<string | null>(null);
  const [viewingRecord, setViewingRecord] = useState<any>(null);
  const [viewPopovers, setViewPopovers] = useState<Record<string, boolean>>({});
  const [viewAttachments, setViewAttachments] = useState<any[]>([]);
  const [loadingViewAtts, setLoadingViewAtts] = useState(false);
  const supabase = createClient();

  useEffect(() => {
    if (sowId) {
      fetchAndDetect();
    }
  }, [sowId, reportNo, jobpackId, structureId]);

  const fetchAndDetect = async () => {
    setLoading(true);
    try {
      const [inspRes, anomRes] = await Promise.all([
        supabase
          .from("insp_records")
          .select(`
            insp_id,
            component_id,
            inspection_type_id,
            inspection_type_code,
            inspection_date,
            inspection_time,
            status,
            has_anomaly,
            description,
            inspection_data,
            rov_job_id,
            dive_job_id,
            tape_id,
            tape_count_no,
            inspection_type:inspection_type_id (name, code, default_properties),
            component:component_id (id, q_id, id_no, code)
          `)
          .eq("jobpack_id", jobpackId)
          .eq("structure_id", structureId)
          .eq("sow_report_no", reportNo),

        supabase
          .from("insp_anomalies")
          .select(`
            *,
            insp_records!inner (
              insp_id,
              component_id,
              jobpack_id,
              structure_id,
              sow_report_no
            )
          `)
          .eq("insp_records.jobpack_id", jobpackId)
          .eq("insp_records.structure_id", structureId)
          .eq("insp_records.sow_report_no", reportNo),
      ]);

      if (inspRes.error) throw inspRes.error;
      if (anomRes.error) throw anomRes.error;

      const records = inspRes.data || [];
      const anomalies = anomRes.data || [];

      // Enrich records with Dive No / ROV Deployment No / Tape No if available
      const diveIds = Array.from(new Set(records.map((r: any) => r.dive_job_id).filter(Boolean)));
      const rovIds = Array.from(new Set(records.map((r: any) => r.rov_job_id).filter(Boolean)));
      const tapeIds = Array.from(new Set(records.map((r: any) => r.tape_id).filter(Boolean)));

      const [diveJobsRes, rovJobsRes, tapesRes] = await Promise.all([
        diveIds.length > 0
          ? supabase.from("insp_dive_jobs").select("dive_job_id, dive_no").in("dive_job_id", diveIds)
          : Promise.resolve({ data: [] }),
        rovIds.length > 0
          ? supabase.from("insp_rov_jobs").select("rov_job_id, deployment_no").in("rov_job_id", rovIds)
          : Promise.resolve({ data: [] }),
        tapeIds.length > 0
          ? supabase.from("insp_video_tapes").select("tape_id, tape_no").in("tape_id", tapeIds)
          : Promise.resolve({ data: [] }),
      ]);

      const diveMap = new Map((diveJobsRes.data || []).map((d: any) => [String(d.dive_job_id), d.dive_no]));
      const rovMap = new Map((rovJobsRes.data || []).map((r: any) => [String(r.rov_job_id), r.deployment_no]));
      const tapeMap = new Map((tapesRes.data || []).map((t: any) => [String(t.tape_id), t.tape_no]));

      records.forEach((r: any) => {
        const iData = r.inspection_data || {};
        r._diveNo = iData.dive_no || iData.deployment_no || diveMap.get(String(r.dive_job_id)) || rovMap.get(String(r.rov_job_id)) || null;
        r._tapeNo = iData.tape_no || tapeMap.get(String(r.tape_id)) || null;
        r._chapterNo = iData.chapter_no ?? iData.chapter ?? null;
        r._counter = r.tape_count_no || iData.counter || null;
      });

      const inspIds = records.map((r: any) => r.insp_id).filter(Boolean);
      const anomIds = anomalies.map((a: any) => a.anomaly_id).filter(Boolean);

      const filterParts: string[] = [];
      if (inspIds.length > 0) filterParts.push(`and(source_type.ilike.inspection,source_id.in.(${inspIds.join(",")}))`);
      if (anomIds.length > 0) filterParts.push(`and(source_type.ilike.anomaly,source_id.in.(${anomIds.join(",")}))`);

      let attachments: any[] = [];
      if (filterParts.length > 0) {
        const { data: attData } = await supabase
          .from("attachment")
          .select("id, source_id, source_type")
          .or(filterParts.join(","));
        attachments = attData || [];
      }

      const detected = detectDuplicatesAndInconsistencies(records, anomalies, attachments);
      setGroups(detected);
      onCountChange?.("duplicates", detected.length);

      if (reviewingGroup) {
        const updated = detected.find((g) => g.id === reviewingGroup.id) || null;
        setReviewingGroup(updated);
      }
    } catch (err) {
      console.error("Duplicate & Inconsistent Detection Error:", err);
      toast.error("Failed to run duplicate and inconsistency detection");
    } finally {
      setLoading(false);
    }
  };

  const filteredGroups = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const list = groups.filter((g) => {
      const matchesSearch =
        !q ||
        g.componentQid.toLowerCase().includes(q) ||
        g.title.toLowerCase().includes(q) ||
        stripRecordIds(g.details).toLowerCase().includes(q) ||
        g.category.toLowerCase().includes(q);
      if (!matchesSearch) return false;

      if (categoryFilter !== "ALL" && g.category !== categoryFilter) return false;
      if (modeFilter !== "ALL") {
        const mode = getInspectionMode({ rov_job_id: g.rovJobId, dive_job_id: g.diveJobId });
        if (mode !== modeFilter) return false;
      }
      return true;
    });

    if (!sortConfig) return list;
    return [...list].sort((a, b) => {
      if (sortConfig.key === "qid") return compareValues(a.componentQid, b.componentQid, sortConfig.direction);
      if (sortConfig.key === "category") return compareValues(a.category, b.category, sortConfig.direction);
      if (sortConfig.key === "title") return compareValues(a.title, b.title, sortConfig.direction);
      const countA = a.records.length + a.anomalies.length;
      const countB = b.records.length + b.anomalies.length;
      return compareValues(countA, countB, sortConfig.direction);
    });
  }, [groups, searchTerm, categoryFilter, modeFilter, sortConfig]);

  const openFullForm = async (rec: any) => {
    setViewingRecord(rec);
    setViewAttachments([]);
    setLoadingViewAtts(true);
    try {
      const { data: atts } = await supabase
        .from("attachment")
        .select("id, name, path, meta, source_type, source_id")
        .ilike("source_type", "inspection")
        .eq("source_id", rec.insp_id);

      const resolved = (atts || []).map((att: any) => {
        const meta = att.meta || {};
        let url = meta.file_url || att.path || "";
        if (url && !url.startsWith("http") && !url.startsWith("/")) {
          const { data: pub } = supabase.storage.from("inspection-media").getPublicUrl(url);
          url = pub?.publicUrl || url;
        }
        const typeStr = (meta.file_type || meta.type || meta.mime || "").toLowerCase();
        const nameLower = (att.name || "").toLowerCase();
        const isImage = typeStr.startsWith("image/") || /\.(jpg|jpeg|png|gif|webp|bmp|tif|tiff)$/i.test(nameLower || url);
        const isVideo = typeStr.startsWith("video/") || /\.(mp4|mov|avi|wmv|mkv|flv|webm|m4v)$/i.test(nameLower || url);
        return { ...att, url, isImage, isVideo };
      });
      setViewAttachments(resolved);
    } catch {
      // ignore
    } finally {
      setLoadingViewAtts(false);
    }
  };

  const viewingFormFields = useMemo(() => {
    if (!viewingRecord) return [];
    const typeObj = Array.isArray(viewingRecord.inspection_type)
      ? viewingRecord.inspection_type[0]
      : viewingRecord.inspection_type;
    const compObj = Array.isArray(viewingRecord.component)
      ? viewingRecord.component[0]
      : viewingRecord.component;
    return resolveInspectionSchemaFields(typeObj, viewingRecord.inspection_data || {}, compObj?.code);
  }, [viewingRecord]);

  const libOptionsMap = useLibOptions(viewingFormFields);

  const handleDeleteRecord = async (inspId: number) => {
    if (!window.confirm(`Delete duplicate inspection record #${inspId}?`)) return;
    setDeletingKey(`insp-${inspId}`);
    try {
      const { error } = await supabase.from("insp_records").delete().eq("insp_id", inspId);
      if (error) throw error;
      toast.success(`Deleted inspection record #${inspId}`);
      await fetchAndDetect();
    } catch (err: any) {
      toast.error(err?.message || "Failed to delete inspection record");
    } finally {
      setDeletingKey(null);
    }
  };

  const handleDeleteAnomaly = async (anomalyId: number) => {
    if (!window.confirm(`Delete duplicate anomaly entry #${anomalyId}?`)) return;
    setDeletingKey(`anom-${anomalyId}`);
    try {
      const { error } = await supabase.from("insp_anomalies").delete().eq("anomaly_id", anomalyId);
      if (error) throw error;
      toast.success(`Deleted anomaly #${anomalyId}`);
      await fetchAndDetect();
    } catch (err: any) {
      toast.error(err?.message || "Failed to delete anomaly");
    } finally {
      setDeletingKey(null);
    }
  };

  return (
    <>
      <QaqcSectionShell
        title="Duplicate & Inconsistent Data Detection"
        description="Identifies duplicate inspection records, repeated findings, duplicate anomaly entries, and data/attachment inconsistencies for the same component."
        icon={<CopyCheck className="h-4 w-4 text-amber-600 dark:text-amber-400" />}
        badgeText={`${groups.length} ${groups.length === 1 ? "Issue" : "Issues"}`}
        badgeTone="amber"
        filteredCount={filteredGroups.length}
        totalCount={groups.length}
        loading={loading}
        loadingText="Scanning components for duplicate records, repeated findings, and inconsistencies..."
        isEmpty={groups.length === 0}
        emptyTitle="No Duplicates or Inconsistencies"
        emptyDescription="All components have unique inspection records, consistent findings, and aligned attachments."
        toolbar={
          groups.length > 0 ? (
            <div>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="relative flex-1 max-w-sm">
                  <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                  <Input
                    placeholder="Search component QID, summary, or details..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="pl-8 h-8.5 text-xs rounded-xl bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <Select value={modeFilter} onValueChange={(v) => setModeFilter(v as any)}>
                    <SelectTrigger className="h-7.5 w-[115px] text-xs rounded-lg bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800">
                      <SelectValue placeholder="All Modes" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL">All Modes</SelectItem>
                      <SelectItem value="ROV">ROV</SelectItem>
                      <SelectItem value="Diving">Diving</SelectItem>
                    </SelectContent>
                  </Select>

                  <Select value={categoryFilter} onValueChange={(v) => setCategoryFilter(v as any)}>
                    <SelectTrigger className="h-7.5 w-[210px] text-xs rounded-lg bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800">
                      <SelectValue placeholder="All Categories" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL">All Categories</SelectItem>
                      {CATEGORY_OPTIONS.map((c) => (
                        <SelectItem key={c} value={c}>
                          {c}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                  <FilterClauseToggleButton showAll={showRules} onToggle={() => setShowRules((v) => !v)} />
                </div>
              </div>
              <FilterClauseBanner activeKey={categoryFilter} clauses={DUPLICATE_CLAUSES} showAll={showRules} />
            </div>
          ) : undefined
        }
      >
        <ScrollArea className="h-[520px]">
          <Table>
            <TableHeader className="bg-slate-50/90 dark:bg-slate-800/60 sticky top-0 z-10">
              <TableRow>
                <SortableTableHead
                  label="Component QID"
                  sortKey="qid"
                  sortConfig={sortConfig}
                  onSort={(k) => setSortConfig((prev) => toggleSortState(prev, k))}
                />
                <SortableTableHead
                  label="Category"
                  sortKey="category"
                  sortConfig={sortConfig}
                  onSort={(k) => setSortConfig((prev) => toggleSortState(prev, k))}
                />
                <SortableTableHead
                  label="Issue Summary & Details"
                  sortKey="title"
                  sortConfig={sortConfig}
                  onSort={(k) => setSortConfig((prev) => toggleSortState(prev, k))}
                />
                <SortableTableHead
                  label="Affected Items"
                  sortKey="count"
                  sortConfig={sortConfig}
                  onSort={(k) => setSortConfig((prev) => toggleSortState(prev, k))}
                />
                <TableHead className="text-xs font-bold text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredGroups.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="text-center py-12 text-xs text-slate-400">
                    No duplicate or inconsistent groups match your filter.
                  </TableCell>
                </TableRow>
              ) : (
                filteredGroups.map((g) => (
                  <TableRow key={g.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                    <TableCell>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-xs font-bold text-blue-600 dark:text-blue-400">
                          {g.componentQid}
                        </span>
                        <InspectionModeBadge rovJobId={g.rovJobId} diveJobId={g.diveJobId} />
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant="outline"
                        className={cn(
                          "text-[10px] font-bold",
                          g.category === "Data / Attachment Inconsistency"
                            ? "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800"
                            : "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800"
                        )}
                      >
                        {g.category}
                      </Badge>
                    </TableCell>
                    <TableCell className="max-w-[380px]">
                      <div className="font-semibold text-xs text-slate-900 dark:text-slate-100">
                        {g.title}
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2 mt-0.5">
                        {g.details}
                      </p>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono">
                        {g.records.length > 0 && (
                          <Badge variant="secondary" className="text-[10px]">
                            {g.records.length} Rec(s)
                          </Badge>
                        )}
                        {g.anomalies.length > 0 && (
                          <Badge variant="secondary" className="text-[10px]">
                            {g.anomalies.length} Anom(s)
                          </Badge>
                        )}
                        <span className="inline-flex items-center gap-1 text-slate-500">
                          <Paperclip className="h-3 w-3" /> {g.attachmentCount}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setReviewingGroup(g)}
                        className="h-7.5 px-3 gap-1.5 rounded-lg text-xs font-semibold text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800 hover:bg-amber-50 dark:hover:bg-amber-950/40"
                      >
                        <Eye className="h-3 w-3" /> Review
                      </Button>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </ScrollArea>
      </QaqcSectionShell>

      {/* Review & Resolve Duplicates Dialog */}
      <Dialog open={!!reviewingGroup} onOpenChange={(open) => !open && setReviewingGroup(null)}>
        <DialogContent className="sm:max-w-[780px] max-h-[85vh] flex flex-col p-0 rounded-2xl overflow-hidden">
          <DialogHeader className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/80 shrink-0">
            <DialogTitle className="flex items-center gap-2 text-base font-bold">
              <CopyCheck className="h-5 w-5 text-amber-600 dark:text-amber-400" />
              <span>{reviewingGroup?.componentQid} — {reviewingGroup?.category}</span>
            </DialogTitle>
            <DialogDescription className="text-xs">{reviewingGroup?.details}</DialogDescription>
          </DialogHeader>

          <ScrollArea className="flex-1 px-6 py-4 overflow-y-auto space-y-4">
            {reviewingGroup?.records && reviewingGroup.records.length > 0 && (
              <div className="space-y-2">
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Affected Inspection Records ({reviewingGroup.records.length})
                </h4>
                <div className="space-y-2">
                  {reviewingGroup.records.map((r: any) => {
                    const typeObj = Array.isArray(r.inspection_type) ? r.inspection_type[0] : r.inspection_type;
                    const iData = r.inspection_data || {};
                    const finding = r.description || iData.findings || iData.finding || iData.observation || iData.component_condition || "";
                    return (
                      <div
                        key={r.insp_id}
                        className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-start justify-between gap-3"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-xs font-bold text-blue-600 dark:text-blue-400">
                              #{r.insp_id}
                            </span>
                            <Badge variant="outline" className="text-[10px]">
                              {typeObj?.name || typeObj?.code || r.inspection_type_code}
                            </Badge>
                            <InspectionModeBadge rovJobId={r.rov_job_id} diveJobId={r.dive_job_id} />
                            <Badge variant="secondary" className="text-[10px]">
                              {r.status}
                            </Badge>
                            {r.inspection_date && (
                              <span className="text-[10px] font-mono text-slate-400">
                                {r.inspection_date} {r.inspection_time || ""}
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                            <span>
                              {r.rov_job_id ? "ROV" : "Dive"} No:{" "}
                              <strong className="text-slate-700 dark:text-slate-200">{r._diveNo || "—"}</strong>
                            </span>
                            <span>•</span>
                            <span>
                              Tape No:{" "}
                              <strong className="text-slate-700 dark:text-slate-200">{r._tapeNo || "—"}</strong>
                            </span>
                            <span>•</span>
                            <span>
                              Chapter:{" "}
                              <strong className="text-slate-700 dark:text-slate-200">{r._chapterNo ?? "—"}</strong>
                            </span>
                            <span>•</span>
                            <span>
                              Counter:{" "}
                              <strong className="text-slate-700 dark:text-slate-200">{r._counter || "—"}</strong>
                            </span>
                          </div>
                          <p className="text-xs italic text-slate-600 dark:text-slate-300">
                            {finding ? `"${finding}"` : "No findings text"}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => openFullForm(r)}
                            className="h-7.5 px-2.5 text-xs text-blue-600 border-blue-200 hover:bg-blue-50 dark:border-blue-800 dark:text-blue-400 gap-1 rounded-lg"
                          >
                            <FileText className="h-3 w-3" />
                            View Form
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={deletingKey === `insp-${r.insp_id}`}
                            onClick={() => handleDeleteRecord(r.insp_id)}
                            className="h-7.5 px-2.5 text-xs text-rose-600 border-rose-200 hover:bg-rose-50 dark:border-rose-800 dark:text-rose-400 gap-1 rounded-lg"
                          >
                            {deletingKey === `insp-${r.insp_id}` ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <Trash2 className="h-3 w-3" />
                            )}
                            Delete
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {reviewingGroup?.anomalies && reviewingGroup.anomalies.length > 0 && (
              <div className="space-y-2 mt-4">
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Affected Anomaly Entries ({reviewingGroup.anomalies.length})
                </h4>
                <div className="space-y-2">
                  {reviewingGroup.anomalies.map((a: any) => (
                    <div
                      key={a.anomaly_id}
                      className="p-3 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/40 dark:bg-rose-950/20 flex items-start justify-between gap-3"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-xs font-bold text-rose-600 dark:text-rose-400">
                            {a.anomaly_ref_no || `ANOM #${a.anomaly_id}`}
                          </span>
                          <Badge variant="outline" className="text-[10px]">
                            {a.record_category || "ANOMALY"}
                          </Badge>
                          {a.priority_code && (
                            <Badge variant="secondary" className="text-[10px]">
                              {a.priority_code}
                            </Badge>
                          )}
                        </div>
                        <p className="text-xs text-slate-700 dark:text-slate-300">
                          {a.defect_description || "No description"}
                        </p>
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={deletingKey === `anom-${a.anomaly_id}`}
                        onClick={() => handleDeleteAnomaly(a.anomaly_id)}
                        className="h-7.5 px-2.5 text-xs text-rose-600 border-rose-200 hover:bg-rose-50 dark:border-rose-800 dark:text-rose-400 shrink-0 gap-1 rounded-lg"
                      >
                        {deletingKey === `anom-${a.anomaly_id}` ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Trash2 className="h-3 w-3" />
                        )}
                        Delete
                      </Button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </ScrollArea>

          <DialogFooter className="px-6 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/80 shrink-0">
            <Button variant="outline" onClick={() => setReviewingGroup(null)} className="rounded-xl text-xs">
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Full Inspection Form Viewer Modal */}
      <Dialog open={!!viewingRecord} onOpenChange={(open) => !open && setViewingRecord(null)}>
        <DialogContent className="sm:max-w-[840px] max-h-[90vh] flex flex-col p-0 rounded-2xl overflow-hidden">
          <DialogHeader className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/80 shrink-0">
            <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
              <div>
                <DialogTitle className="flex items-center gap-2 text-base font-bold">
                  <FileText className="h-5 w-5 text-blue-600 dark:text-blue-400" />
                  <span>
                    {(Array.isArray(viewingRecord?.inspection_type)
                      ? viewingRecord?.inspection_type[0]
                      : viewingRecord?.inspection_type
                    )?.name || viewingRecord?.inspection_type_code || "Inspection"}{" "}
                    Form
                  </span>
                  <Badge variant="outline" className="font-mono text-xs">
                    #{viewingRecord?.insp_id}
                  </Badge>
                </DialogTitle>
                <DialogDescription className="text-xs mt-0.5">
                  Full read-only inspection form for{" "}
                  <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                    {viewingRecord?.component?.q_id || reviewingGroup?.componentQid}
                  </span>
                </DialogDescription>
              </div>
              <div className="flex items-center gap-1.5">
                <InspectionModeBadge rovJobId={viewingRecord?.rov_job_id} diveJobId={viewingRecord?.dive_job_id} />
                <Badge variant="secondary" className="text-[11px] font-bold">
                  {viewingRecord?.status}
                </Badge>
              </div>
            </div>
          </DialogHeader>

          <ScrollArea className="flex-1 px-6 py-4 overflow-y-auto">
            <div className="space-y-4">
              {/* Dive / Tape / Chapter / Counter Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 text-xs">
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400">
                    {viewingRecord?.rov_job_id ? "ROV No" : "Dive No"}
                  </span>
                  <p className="font-mono font-bold mt-0.5">{viewingRecord?._diveNo || "—"}</p>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400">Tape No</span>
                  <p className="font-mono font-bold mt-0.5">{viewingRecord?._tapeNo || "—"}</p>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400">Chapter</span>
                  <p className="font-mono font-bold mt-0.5">{viewingRecord?._chapterNo ?? "—"}</p>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400">Counter</span>
                  <p className="font-mono font-bold mt-0.5">{viewingRecord?._counter || "—"}</p>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400">Date / Time</span>
                  <p className="font-mono text-[11px] mt-0.5">
                    {viewingRecord?.inspection_date || "—"} {viewingRecord?.inspection_time || ""}
                  </p>
                </div>
              </div>

              {/* Exact Inspection Fields (Read-Only) */}
              <div className="space-y-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <Lock className="h-3 w-3 text-slate-400" />
                  Inspection Form Fields
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 pointer-events-none opacity-95">
                  {viewingFormFields.map((prop: any, idx: number) => {
                    const key = prop.name || prop.label || `f-${idx}`;
                    const iData = viewingRecord?.inspection_data || {};
                    const currentVal = iData[prop.name] ?? iData[prop.label] ?? "";
                    const isFullWidth = prop.type === "repeater" || prop.type === "textarea";
                    return (
                      <div key={key} className={cn("space-y-1", isFullWidth && "sm:col-span-2")}>
                        <Label className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                          {prop.label || key}
                        </Label>
                        <InspectionField
                          p={prop}
                          type="primary"
                          handler={() => {}}
                          currentValue={currentVal}
                          libOptionsMap={libOptionsMap}
                          openPopovers={viewPopovers}
                          setOpenPopovers={setViewPopovers}
                          selectedComp={viewingRecord?.component}
                          setDebouncedProps={() => {}}
                          unitSystem="METRIC"
                          dynamicProps={iData}
                          readOnly={true}
                        />
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Findings */}
              <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Findings / Observations
                </span>
                <p className="text-xs text-slate-800 dark:text-slate-200 italic">
                  {viewingRecord?.description ||
                    viewingRecord?.inspection_data?.findings ||
                    viewingRecord?.inspection_data?.finding ||
                    viewingRecord?.inspection_data?.observation ||
                    viewingRecord?.inspection_data?.component_condition ||
                    "No findings text recorded."}
                </p>
              </div>

              {/* Attachments */}
              {!loadingViewAtts && viewAttachments.length > 0 && (
                <div className="space-y-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                    <Paperclip className="h-3.5 w-3.5 text-purple-500" />
                    Attachments ({viewAttachments.length})
                  </span>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {viewAttachments.map((att: any) => (
                      <div key={att.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                        {att.isImage && att.url ? (
                          <img src={att.url} alt={att.name} className="h-20 w-full object-cover" />
                        ) : (
                          <div className="h-16 w-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400">
                            {att.isVideo ? <FileVideo className="h-5 w-5 text-amber-500" /> : <ImageIcon className="h-5 w-5" />}
                          </div>
                        )}
                        <div className="p-1.5 flex items-center justify-between gap-1">
                          <span className="text-[10px] truncate">{att.name || "Attachment"}</span>
                          {att.url && (
                            <a href={att.url} target="_blank" rel="noreferrer" className="text-blue-600 shrink-0">
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </ScrollArea>

          <DialogFooter className="px-6 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/80 shrink-0 flex justify-between">
            <Button
              variant="outline"
              size="sm"
              disabled={deletingKey === `insp-${viewingRecord?.insp_id}`}
              onClick={async () => {
                if (!viewingRecord) return;
                await handleDeleteRecord(viewingRecord.insp_id);
                setViewingRecord(null);
              }}
              className="rounded-xl text-xs text-rose-600 border-rose-200 hover:bg-rose-50 dark:border-rose-800 dark:text-rose-400 gap-1"
            >
              <Trash2 className="h-3.5 w-3.5" /> Delete Record
            </Button>
            <Button variant="outline" onClick={() => setViewingRecord(null)} className="rounded-xl text-xs">
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
