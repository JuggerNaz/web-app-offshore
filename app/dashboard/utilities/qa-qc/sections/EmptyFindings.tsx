"use client";

import React, { useState, useEffect, useMemo } from "react";
import { createClient } from "@/utils/supabase/client";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Loader2,
  FileText,
  Edit2,
  Save,
  Search,
  Trash2,
  AlertTriangle,
  AlertCircle,
  Paperclip,
  Image as ImageIcon,
  FileVideo,
  ExternalLink,
  Info,
  Clock,
  Calendar,
  Lock,
} from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { FindingsSuggestionEngine } from "../../../inspection-v2/workspace/components/FindingsSuggestionEngine";
import InspectionField from "../../../inspection-v2/workspace/components/InspectionField";
import { resolveInspectionSchemaFields } from "@/utils/qaqc-required-fields";
import { QaqcSectionProps } from "../qaqc-types";
import { QaqcSectionShell } from "../components/QaqcSectionShell";
import { SortableTableHead, SortState, toggleSortState, compareValues } from "../components/SortableTableHead";
import { InspectionModeBadge } from "../components/InspectionModeBadge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useLibOptions } from "../useLibOptions";

const FINDING_KEYS = new Set(["findings", "finding", "observation", "component_condition"]);
const INTERNAL_META_KEYS = new Set(["fields", "inspno", "str_id", "id", "inspection_type_id", "component_id"]);

function formatFieldLabel(key: string): string {
  return key
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatFieldValue(val: any): string {
  if (val === null || val === undefined || val === "") return "—";
  if (typeof val === "boolean") return val ? "Yes" : "No";
  if (Array.isArray(val)) return val.length > 0 ? val.map((v) => (typeof v === "object" ? JSON.stringify(v) : String(v))).join(", ") : "—";
  if (typeof val === "object") return JSON.stringify(val);
  return String(val);
}

export default function EmptyFindingsSection({
  jobpackId,
  structureId,
  sowId,
  reportNo,
  onCountChange,
  globalSearch,
}: QaqcSectionProps) {
  const [loading, setLoading] = useState(false);
  const [records, setRecords] = useState<any[]>([]);
  const [updatingRec, setUpdatingRec] = useState<any>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [recordAnomalies, setRecordAnomalies] = useState<any[]>([]);
  const [recordAttachments, setRecordAttachments] = useState<any[]>([]);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const [newFinding, setNewFinding] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [searchTerm, setSearchTerm] = useState(globalSearch || "");

  useEffect(() => {
    if (globalSearch !== undefined) {
      setSearchTerm(globalSearch);
    }
  }, [globalSearch]);
  const [typeFilter, setTypeFilter] = useState<string>("ALL");
  const [anomalyFilter, setAnomalyFilter] = useState<"ALL" | "ANOMALY" | "STANDARD">("ALL");
  const [sortConfig, setSortConfig] = useState<SortState<"type" | "qid" | "status"> | null>({
    key: "qid",
    direction: "asc",
  });
  const [openPopovers, setOpenPopovers] = useState<Record<string, boolean>>({});
  const supabase = createClient();

  useEffect(() => {
    if (sowId) {
      fetchEmptyFindings();
    }
  }, [sowId, reportNo, jobpackId, structureId]);

  const fetchEmptyFindings = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from("insp_records")
        .select(`
          insp_id,
          component_id,
          inspection_data,
          status,
          has_anomaly,
          incomplete_reason,
          inspection_date,
          inspection_time,
          rov_job_id,
          dive_job_id,
          tape_count_no,
          description,
          inspection_type:inspection_type_id (
            name,
            code,
            default_properties
          ),
          component:component_id (
            q_id,
            id_no,
            code,
            metadata
          )
        `)
        .eq("jobpack_id", jobpackId)
        .eq("structure_id", structureId)
        .eq("sow_report_no", reportNo)
        .eq("status", "COMPLETED");

      if (error) throw error;

      const empty = (data || []).filter((rec) => {
        const iData = rec.inspection_data || {};
        const findings = iData.findings || iData.finding || iData.observation || iData.component_condition || "";
        return findings.trim() === "";
      });

      setRecords(empty);
      onCountChange?.("findings", empty.length);
    } catch (err) {
      toast.error("Failed to check for empty findings");
    } finally {
      setLoading(false);
    }
  };

  const openInspectionForm = async (rec: any) => {
    setUpdatingRec(rec);
    setNewFinding("");
    setRecordAnomalies([]);
    setRecordAttachments([]);
    setConfirmDeleteOpen(false);
    setDetailLoading(true);

    try {
      // 1. Fetch anomalies/findings linked to this inspection_id
      const { data: anomalies } = await supabase
        .from("insp_anomalies")
        .select("*")
        .eq("inspection_id", rec.insp_id);

      const anomalyList = anomalies || [];
      setRecordAnomalies(anomalyList);

      // 2. Fetch attachments for this inspection and any linked anomalies
      const anomalyIds = anomalyList.map((a: any) => a.anomaly_id).filter(Boolean);
      const filters = [`and(source_type.ilike.inspection,source_id.eq.${rec.insp_id})`];
      if (anomalyIds.length > 0) {
        filters.push(`and(source_type.ilike.anomaly,source_id.in.(${anomalyIds.join(",")}))`);
      }

      const { data: atts } = await supabase
        .from("attachment")
        .select("id, name, path, meta, source_type, source_id")
        .or(filters.join(","));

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

      setRecordAttachments(resolved);
    } catch (err) {
      console.error("Failed to load inspection record details:", err);
    } finally {
      setDetailLoading(false);
    }
  };

  const inspectionTypeOptions = useMemo(() => {
    const names = new Set<string>();
    records.forEach((rec) => {
      const typeObj = Array.isArray(rec.inspection_type) ? rec.inspection_type[0] : rec.inspection_type;
      const name = typeObj?.name || typeObj?.code;
      if (name) names.add(name);
    });
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [records]);

  const filteredRecords = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const list = records.filter((rec) => {
      const typeObj = Array.isArray(rec.inspection_type) ? rec.inspection_type[0] : rec.inspection_type;
      const typeName = typeObj?.name || typeObj?.code || "Unknown";
      const typeCode = typeObj?.code || rec.inspection_type_code || "";
      const qid = (rec as any).component?.q_id || String(rec.component_id || "");

      const matchesSearch =
        !q ||
        qid.toLowerCase().includes(q) ||
        typeName.toLowerCase().includes(q) ||
        typeCode.toLowerCase().includes(q);
      if (!matchesSearch) return false;

      if (typeFilter !== "ALL" && typeName !== typeFilter) return false;
      if (anomalyFilter === "ANOMALY" && !rec.has_anomaly) return false;
      if (anomalyFilter === "STANDARD" && rec.has_anomaly) return false;

      return true;
    });

    if (!sortConfig) return list;
    return [...list].sort((a, b) => {
      if (sortConfig.key === "type") {
        const tA = (Array.isArray(a.inspection_type) ? a.inspection_type[0] : a.inspection_type)?.name || "";
        const tB = (Array.isArray(b.inspection_type) ? b.inspection_type[0] : b.inspection_type)?.name || "";
        return compareValues(tA, tB, sortConfig.direction);
      }
      if (sortConfig.key === "qid") {
        const qA = (a as any).component?.q_id || String(a.component_id || "");
        const qB = (b as any).component?.q_id || String(b.component_id || "");
        return compareValues(qA, qB, sortConfig.direction);
      }
      const sA = a.has_anomaly ? "1_Anomaly" : "0_Completed";
      const sB = b.has_anomaly ? "1_Anomaly" : "0_Completed";
      return compareValues(sA, sB, sortConfig.direction);
    });
  }, [records, searchTerm, typeFilter, anomalyFilter, sortConfig]);

  const handleUpdate = async () => {
    if (!updatingRec || !newFinding.trim()) return;

    setIsSaving(true);
    try {
      const iData = updatingRec.inspection_data || {};

      const { error } = await supabase
        .from("insp_records")
        .update({
          inspection_data: {
            ...iData,
            findings: newFinding.trim(),
            component_condition: newFinding.trim(),
          },
        })
        .eq("insp_id", updatingRec.insp_id);

      if (error) throw error;

      toast.success(`Findings updated for record #${updatingRec.insp_id}`);
      setUpdatingRec(null);
      setNewFinding("");
      fetchEmptyFindings();
    } catch (err) {
      toast.error("Failed to update findings");
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteRecord = async () => {
    if (!updatingRec) return;

    setIsDeleting(true);
    try {
      const { error } = await supabase
        .from("insp_records")
        .delete()
        .eq("insp_id", updatingRec.insp_id);

      if (error) throw error;

      toast.success(`Deleted inspection record #${updatingRec.insp_id}`);
      setConfirmDeleteOpen(false);
      setUpdatingRec(null);
      fetchEmptyFindings();
    } catch (err: any) {
      console.error("Error deleting inspection record:", err);
      toast.error(err?.message || "Failed to delete inspection record");
    } finally {
      setIsDeleting(false);
    }
  };

  // Build exact inspection form fields with resolved labels & component_overrides
  const formFields = useMemo(() => {
    if (!updatingRec) return [];
    const iData = updatingRec.inspection_data || {};
    const typeObj = Array.isArray(updatingRec.inspection_type)
      ? updatingRec.inspection_type[0]
      : updatingRec.inspection_type;
    const compObj = Array.isArray(updatingRec.component)
      ? updatingRec.component[0]
      : updatingRec.component;

    return resolveInspectionSchemaFields(typeObj, iData, compObj?.code).filter(
      (f) => !FINDING_KEYS.has(f.name) && !INTERNAL_META_KEYS.has(f.name)
    );
  }, [updatingRec]);

  const libOptionsMap = useLibOptions(formFields);

  const activeTypeObj = updatingRec
    ? Array.isArray(updatingRec.inspection_type)
      ? updatingRec.inspection_type[0]
      : updatingRec.inspection_type
    : null;

  const activeCompObj = updatingRec
    ? Array.isArray(updatingRec.component)
      ? updatingRec.component[0]
      : updatingRec.component
    : null;

  const activeMode = updatingRec?.rov_job_id ? "ROV" : updatingRec?.dive_job_id ? "Diving" : "N/A";

  return (
    <>
      <QaqcSectionShell
        title="Empty Inspection Findings"
        description="Completed inspection records that are missing descriptive condition findings."
        icon={<FileText className="h-4 w-4 text-rose-600 dark:text-rose-400" />}
        badgeText={`${records.length} Empty Records`}
        badgeTone="rose"
        filteredCount={filteredRecords.length}
        totalCount={records.length}
        loading={loading}
        loadingText="Scanning completed inspections for missing findings..."
        isEmpty={records.length === 0}
        emptyTitle="All Records Populated"
        emptyDescription="Every completed inspection has descriptive findings recorded."
        toolbar={
          records.length > 0 ? (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="relative flex-1 max-w-sm">
                <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                <Input
                  placeholder="Search component QID or inspection type..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-8 h-8.5 text-xs rounded-xl bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Select value={typeFilter} onValueChange={setTypeFilter}>
                  <SelectTrigger className="h-8 w-[190px] text-xs rounded-xl bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800">
                    <SelectValue placeholder="All Inspection Types" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">All Inspection Types</SelectItem>
                    {inspectionTypeOptions.map((name) => (
                      <SelectItem key={name} value={name}>
                        {name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <div className="flex items-center gap-1">
                  {([
                    { id: "ALL", label: "All" },
                    { id: "ANOMALY", label: "Anomaly" },
                    { id: "STANDARD", label: "Standard" },
                  ] as const).map((tab) => (
                    <Button
                      key={tab.id}
                      variant={anomalyFilter === tab.id ? "default" : "outline"}
                      size="sm"
                      onClick={() => setAnomalyFilter(tab.id)}
                      className={cn(
                        "h-8 px-2.5 rounded-lg text-xs font-semibold",
                        anomalyFilter === tab.id
                          ? "bg-rose-600 hover:bg-rose-700 text-white"
                          : "bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800"
                      )}
                    >
                      {tab.label}
                    </Button>
                  ))}
                </div>
              </div>
            </div>
          ) : undefined
        }
      >
        <ScrollArea className="h-[520px]">
          <Table>
            <TableHeader className="bg-slate-50/90 dark:bg-slate-800/60 sticky top-0 z-10">
              <TableRow>
                <SortableTableHead
                  label="Inspection Type"
                  sortKey="type"
                  sortConfig={sortConfig}
                  onSort={(k) => setSortConfig((prev) => toggleSortState(prev, k))}
                />
                <SortableTableHead
                  label="Component QID"
                  sortKey="qid"
                  sortConfig={sortConfig}
                  onSort={(k) => setSortConfig((prev) => toggleSortState(prev, k))}
                />
                <SortableTableHead
                  label="Status"
                  sortKey="status"
                  sortConfig={sortConfig}
                  onSort={(k) => setSortConfig((prev) => toggleSortState(prev, k))}
                />
                <TableHead className="text-xs font-bold text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredRecords.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={4} className="text-center py-12 text-xs text-slate-400">
                    No empty findings match your search.
                  </TableCell>
                </TableRow>
              ) : (
                filteredRecords.map((rec) => {
                  const typeObj = Array.isArray(rec.inspection_type) ? rec.inspection_type[0] : rec.inspection_type;
                  return (
                    <TableRow key={rec.insp_id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                      <TableCell>
                        <div className="flex flex-col">
                          <span className="font-bold text-slate-900 dark:text-slate-100 text-xs uppercase">
                            {typeObj?.name || typeObj?.code || "Unknown"}
                          </span>
                          <div className="flex items-center gap-1.5 mt-0.5">
                            <span className="text-[10px] text-slate-400">ID: #{rec.insp_id}</span>
                            <InspectionModeBadge rovJobId={rec.rov_job_id} diveJobId={rec.dive_job_id} />
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>
                        <span className="font-mono text-xs font-bold text-blue-600 dark:text-blue-400">
                          {(rec as any).component?.q_id || rec.component_id || "N/A"}
                        </span>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1.5">
                          <Badge className="bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 font-bold text-[10px] tracking-tight">
                            {rec.status}
                          </Badge>
                          {rec.has_anomaly && (
                            <Badge variant="outline" className="text-[10px] font-bold text-rose-600 border-rose-200 bg-rose-50 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800">
                              Anomaly
                            </Badge>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7.5 px-3 gap-1.5 rounded-lg text-xs font-semibold text-blue-600 dark:text-blue-400 border-blue-200 dark:border-blue-800 hover:bg-blue-50 dark:hover:bg-blue-950/40"
                          onClick={() => openInspectionForm(rec)}
                        >
                          <Edit2 className="h-3 w-3" /> Update Finding
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </ScrollArea>
      </QaqcSectionShell>

      {/* Inspection Form Dialog (Read-Only Fields + Editable Finding + AI/Manual + Attachments + Anomaly Info + Delete) */}
      <Dialog open={!!updatingRec} onOpenChange={(open) => !open && setUpdatingRec(null)}>
        <DialogContent className="sm:max-w-[860px] max-h-[90vh] flex flex-col p-0 rounded-2xl overflow-hidden">
          <DialogHeader className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/80 shrink-0">
            <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
              <div>
                <DialogTitle className="flex items-center gap-2 text-base sm:text-lg font-bold">
                  <FileText className="h-5 w-5 text-blue-600 dark:text-blue-400" />
                  <span>{activeTypeObj?.name || activeTypeObj?.code || "Inspection"} Form</span>
                  <Badge variant="outline" className="font-mono text-xs">
                    #{updatingRec?.insp_id}
                  </Badge>
                </DialogTitle>
                <DialogDescription className="text-xs mt-0.5">
                  All inspection fields are read-only for reference. Only the Findings column is editable.
                </DialogDescription>
              </div>
              <div className="flex items-center gap-1.5">
                <Badge variant="secondary" className="text-[11px] font-bold">
                  {activeMode}
                </Badge>
                <Badge className="bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-[11px] font-bold">
                  {updatingRec?.status}
                </Badge>
              </div>
            </div>
          </DialogHeader>

          <ScrollArea className="flex-1 px-6 py-4 overflow-y-auto">
            <div className="space-y-5">
              {/* 1. Context Metadata Summary (Read-Only) */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800">
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400">Component QID</span>
                  <p className="font-mono font-bold text-xs sm:text-sm text-blue-600 dark:text-blue-400 mt-0.5">
                    {activeCompObj?.q_id || updatingRec?.component_id || "N/A"}
                  </p>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400">Component Code</span>
                  <p className="font-mono font-semibold text-xs text-slate-800 dark:text-slate-200 mt-0.5">
                    {activeCompObj?.code || "—"}
                  </p>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400 flex items-center gap-1">
                    <Calendar className="h-3 w-3" /> Date / Time
                  </span>
                  <p className="font-mono text-xs text-slate-800 dark:text-slate-200 mt-0.5">
                    {updatingRec?.inspection_date || "—"} {updatingRec?.inspection_time || ""}
                  </p>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400 flex items-center gap-1">
                    <Clock className="h-3 w-3" /> Tape / Counter
                  </span>
                  <p className="font-mono text-xs text-slate-800 dark:text-slate-200 mt-0.5">
                    {updatingRec?.tape_count_no || "—"}
                  </p>
                </div>
              </div>

              {/* 2. Anomaly / Finding / Incomplete Status Info */}
              {(updatingRec?.has_anomaly || updatingRec?.incomplete_reason || recordAnomalies.length > 0) && (
                <div className="space-y-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
                    Anomaly / Finding / Incomplete Details
                  </span>

                  {updatingRec?.incomplete_reason && (
                    <div className="p-3 rounded-xl border border-amber-200 dark:border-amber-800/80 bg-amber-50/70 dark:bg-amber-950/30 text-xs">
                      <span className="font-bold text-amber-800 dark:text-amber-300">Incomplete Reason: </span>
                      <span className="text-amber-900 dark:text-amber-200">{updatingRec.incomplete_reason}</span>
                    </div>
                  )}

                  {recordAnomalies.map((anom: any) => (
                    <div
                      key={anom.anomaly_id}
                      className="p-3 rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50/60 dark:bg-rose-950/25 space-y-1 text-xs"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="outline" className="font-mono font-bold text-[10px] border-rose-300 text-rose-700 dark:text-rose-300">
                          {anom.anomaly_ref_no || `ANOM #${anom.anomaly_id}`}
                        </Badge>
                        {anom.record_category && (
                          <Badge variant="secondary" className="text-[10px] font-bold uppercase">
                            {anom.record_category}
                          </Badge>
                        )}
                        {anom.defect_type_code && (
                          <Badge variant="outline" className="text-[10px]">
                            Type: {anom.defect_type_code}
                          </Badge>
                        )}
                        {anom.priority && (
                          <Badge variant="outline" className="text-[10px]">
                            Priority: {anom.priority}
                          </Badge>
                        )}
                      </div>
                      {anom.defect_description && (
                        <p className="text-slate-700 dark:text-slate-300 mt-1">{anom.defect_description}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* 3. Exact Inspection Form Fields (Info Only / Read-Only) */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <Lock className="h-3 w-3 text-slate-400" />
                    Inspection Form ({activeTypeObj?.code || activeTypeObj?.name || "Details"} — Info Only)
                  </span>
                  <span className="text-[11px] text-slate-400">
                    {formFields.length} field{formFields.length === 1 ? "" : "s"}
                  </span>
                </div>

                {formFields.length === 0 ? (
                  <div className="p-3 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-xs text-slate-400 text-center">
                    No additional inspection fields defined for this inspection type.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 pointer-events-none opacity-90">
                    {formFields.map((prop: any, idx: number) => {
                      const key = prop.name || prop.label || `field-${idx}`;
                      const iData = updatingRec?.inspection_data || {};
                      const currentVal = iData[prop.name] ?? iData[prop.label] ?? "";
                      const isFullWidth = prop.type === "repeater" || prop.type === "textarea";

                      return (
                        <div key={key} className={cn("space-y-1", isFullWidth && "sm:col-span-2")}>
                          <Label className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                            {prop.label || formatFieldLabel(key)}
                          </Label>
                          <InspectionField
                            p={prop}
                            type="primary"
                            handler={() => {}}
                            currentValue={currentVal}
                            libOptionsMap={libOptionsMap}
                            openPopovers={openPopovers}
                            setOpenPopovers={setOpenPopovers}
                            selectedComp={activeCompObj}
                            setDebouncedProps={() => {}}
                            unitSystem="METRIC"
                            dynamicProps={iData}
                            readOnly={true}
                          />
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* 4. Attachments Viewer */}
              <div className="space-y-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                  <Paperclip className="h-3.5 w-3.5 text-purple-500" />
                  Attachments ({recordAttachments.length})
                </span>

                {detailLoading ? (
                  <div className="flex items-center gap-2 text-xs text-slate-400 py-2">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading attachments...
                  </div>
                ) : recordAttachments.length === 0 ? (
                  <div className="p-3 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-xs text-slate-400">
                    No attachments linked to this inspection record.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                    {recordAttachments.map((att: any) => (
                      <div
                        key={att.id}
                        className="group rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden flex flex-col"
                      >
                        {att.isImage && att.url ? (
                          <button
                            type="button"
                            onClick={() => setPreviewUrl(att.url)}
                            className="relative h-28 w-full bg-slate-100 dark:bg-slate-800 overflow-hidden"
                          >
                            <img
                              src={att.url}
                              alt={att.name || "Attachment"}
                              className="h-full w-full object-cover group-hover:scale-105 transition-transform"
                            />
                          </button>
                        ) : (
                          <div className="h-20 w-full bg-slate-100 dark:bg-slate-800/70 flex items-center justify-center text-slate-400">
                            {att.isVideo ? <FileVideo className="h-6 w-6 text-amber-500" /> : <ImageIcon className="h-6 w-6" />}
                          </div>
                        )}
                        <div className="p-2 flex items-center justify-between gap-2">
                          <span className="text-[11px] font-medium truncate text-slate-700 dark:text-slate-300" title={att.name}>
                            {att.name || "Attachment"}
                          </span>
                          {att.url && (
                            <a
                              href={att.url}
                              target="_blank"
                              rel="noreferrer"
                              className="text-blue-600 dark:text-blue-400 hover:underline shrink-0"
                              title="Open attachment"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* 5. Editable Findings Column (AI Suggestion + Manual Edit) */}
              <div className="space-y-2 p-4 rounded-xl border-2 border-blue-200 dark:border-blue-800/80 bg-blue-50/30 dark:bg-blue-950/20">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Label htmlFor="findings" className="text-xs font-bold uppercase tracking-wider text-blue-700 dark:text-blue-300 flex items-center gap-1.5">
                    <Edit2 className="h-3.5 w-3.5" />
                    Findings / Observations (Editable)
                  </Label>
                  {updatingRec && (
                    <FindingsSuggestionEngine
                      supabase={supabase}
                      componentType={activeCompObj?.metadata?.type || activeCompObj?.code || ""}
                      inspectionTypeCode={activeTypeObj?.code || ""}
                      formData={updatingRec.inspection_data || {}}
                      onSelect={(val: string) => {
                        if (newFinding && newFinding.trim()) {
                          setNewFinding(`${newFinding.trim()}\n${val}`);
                        } else {
                          setNewFinding(val);
                        }
                      }}
                      currentFinding={newFinding}
                    />
                  )}
                </div>
                <Textarea
                  id="findings"
                  placeholder="Use AI Suggestions above or type inspection findings manually..."
                  className="min-h-[120px] font-medium rounded-xl bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700"
                  value={newFinding}
                  onChange={(e) => setNewFinding(e.target.value)}
                />
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Saving will update <code className="font-mono">findings</code> and <code className="font-mono">component_condition</code> for record #{updatingRec?.insp_id}.
                </p>
              </div>
            </div>
          </ScrollArea>

          <DialogFooter className="px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/80 shrink-0 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              {confirmDeleteOpen ? (
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-rose-600 dark:text-rose-400">Confirm delete?</span>
                  <Button
                    type="button"
                    size="sm"
                    variant="destructive"
                    onClick={handleDeleteRecord}
                    disabled={isDeleting}
                    className="h-8 rounded-lg text-xs font-bold gap-1"
                  >
                    {isDeleting ? <Loader2 className="h-3 w-3 animate-spin" /> : <Trash2 className="h-3 w-3" />}
                    Yes, Delete
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setConfirmDeleteOpen(false)}
                    disabled={isDeleting}
                    className="h-8 rounded-lg text-xs"
                  >
                    No
                  </Button>
                </div>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setConfirmDeleteOpen(true)}
                  disabled={isSaving || isDeleting}
                  className="h-9 rounded-xl text-xs font-semibold text-rose-600 dark:text-rose-400 border-rose-200 dark:border-rose-800 hover:bg-rose-50 dark:hover:bg-rose-950/40 gap-1.5"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete Record
                </Button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                onClick={() => setUpdatingRec(null)}
                disabled={isSaving || isDeleting}
                className="h-9 rounded-xl text-xs font-semibold"
              >
                Cancel
              </Button>
              <Button
                className="h-9 px-4 bg-blue-600 hover:bg-blue-700 text-white gap-1.5 font-bold rounded-xl text-xs"
                onClick={handleUpdate}
                disabled={isSaving || isDeleting || !newFinding.trim()}
              >
                {isSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                Save Finding
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Image Preview Lightbox */}
      <Dialog open={!!previewUrl} onOpenChange={(open) => !open && setPreviewUrl(null)}>
        <DialogContent className="sm:max-w-[760px] p-2 rounded-2xl">
          {previewUrl && (
            <img src={previewUrl} alt="Attachment preview" className="w-full max-h-[80vh] object-contain rounded-xl" />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
