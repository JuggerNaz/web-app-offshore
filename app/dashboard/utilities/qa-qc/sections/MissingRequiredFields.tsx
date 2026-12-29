"use client";

import React, { useState, useEffect, useMemo } from "react";
import { createClient } from "@/utils/supabase/client";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Label } from "@/components/ui/label";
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
  ClipboardList,
  Search,
  Edit3,
  Save,
  Loader2,
  AlertTriangle,
  Trash2,
  Paperclip,
  Image as ImageIcon,
  FileVideo,
  ExternalLink,
  Calendar,
  Clock,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  getMissingRequiredFields,
  isEligibleForRequiredFieldCheck,
  MissingFieldInfo,
  resolveInspectionSchemaFields,
  detectPotentialAnomalies,
  isReplacedAnodeDepletionInvalid,
} from "@/utils/qaqc-required-fields";
import InspectionField from "../../../inspection-v2/workspace/components/InspectionField";
import { QaqcSectionProps } from "../qaqc-types";
import { QaqcSectionShell } from "../components/QaqcSectionShell";
import { SortableTableHead, SortState, toggleSortState, compareValues } from "../components/SortableTableHead";
import { InspectionModeBadge } from "../components/InspectionModeBadge";
import { useLibOptions } from "../useLibOptions";

const FALLBACK_FIELD_DEFS: Record<string, any> = {
  anode_depletion: { name: "anode_depletion", label: "Anode Depletion", type: "combo" },
  anode_depletion_percent: { name: "anode_depletion_percent", label: "Anode Depletion", type: "combo" },
  marine_growth_soft: { name: "marine_growth_soft", label: "Soft Marine Growth", type: "combo", lib_code: "MGI_SOFT" },
  marine_growth_hard: { name: "marine_growth_hard", label: "Hard Marine Growth", type: "combo", lib_code: "MGI_HARD" },
  component_condition: { name: "component_condition", label: "Component Condition", type: "combo", lib_code: "CCD" },
  cp_rdg: { name: "cp_rdg", label: "CP Rdg (mV)", type: "number", unitCategory: "VOLTAGE" },
  ut_readings: {
    name: "ut_readings",
    label: "UT Thickness Readings",
    type: "repeater",
    subFields: [
      { name: "reading", label: "Thickness", type: "number", unitCategory: "LENGTH", step: "0.01" },
      { name: "location", label: "Location", type: "text" },
    ],
  },
  cleaning_method: { name: "cleaning_method", label: "Cleaning Method", type: "combo", lib_code: "CLEANMET" },
};

export default function MissingRequiredFieldsSection({
  jobpackId,
  structureId,
  sowId,
  reportNo,
  onCountChange,
  globalSearch,
}: QaqcSectionProps) {
  const [loading, setLoading] = useState(false);
  const [records, setRecords] = useState<any[]>([]);
  const [searchTerm, setSearchTerm] = useState(globalSearch || "");

  useEffect(() => {
    if (globalSearch !== undefined) {
      setSearchTerm(globalSearch);
    }
  }, [globalSearch]);
  const [typeFilter, setTypeFilter] = useState<string>("ALL");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "COMPLETED" | "ANOMALY">("ALL");
  const [sortConfig, setSortConfig] = useState<SortState<"type" | "qid" | "status" | "missing"> | null>({
    key: "qid",
    direction: "asc",
  });

  // Form dialog state
  const [editingRec, setEditingRec] = useState<any>(null);
  const [formValues, setFormValues] = useState<Record<string, any>>({});
  const [openPopovers, setOpenPopovers] = useState<Record<string, boolean>>({});
  const [detailLoading, setDetailLoading] = useState(false);
  const [recordAnomalies, setRecordAnomalies] = useState<any[]>([]);
  const [recordAttachments, setRecordAttachments] = useState<any[]>([]);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [anomalyAction, setAnomalyAction] = useState<"flag" | "ignore">("flag");
  const [anomalyNote, setAnomalyNote] = useState("");
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const supabase = createClient();

  useEffect(() => {
    if (sowId) {
      fetchMissingRequired();
    }
  }, [sowId, reportNo, jobpackId, structureId]);

  const fetchMissingRequired = async () => {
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
          inspection_type_code,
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
        .eq("sow_report_no", reportNo);

      if (error) throw error;

      const flagged = (data || [])
        .filter((rec) => isEligibleForRequiredFieldCheck(rec))
        .map((rec) => {
          const missingFields = getMissingRequiredFields(rec);
          if (missingFields.length === 0) return null;
          const typeObj = Array.isArray(rec.inspection_type) ? rec.inspection_type[0] : rec.inspection_type;
          const compObj = Array.isArray(rec.component) ? rec.component[0] : rec.component;
          return {
            ...rec,
            missingFields,
            inspectionTypeName: typeObj?.name || typeObj?.code || rec.inspection_type_code || "Unknown",
            inspectionTypeCode: typeObj?.code || rec.inspection_type_code || "",
            componentQid: compObj?.q_id || compObj?.id_no || `REC #${rec.insp_id}`,
          };
        })
        .filter(Boolean);

      setRecords(flagged);
      onCountChange?.("required_fields", flagged.length);
    } catch (err) {
      console.error("Missing Required Fields Error:", err);
      toast.error("Failed to check for missing required fields");
    } finally {
      setLoading(false);
    }
  };

  const inspectionTypeOptions = useMemo(() => {
    const names = new Set<string>();
    records.forEach((r) => {
      if (r.inspectionTypeName) names.add(r.inspectionTypeName);
    });
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [records]);

  const filteredRecords = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const list = records.filter((rec) => {
      const missingText = rec.missingFields.map((m: MissingFieldInfo) => m.label).join(" ").toLowerCase();
      const matchesSearch =
        !q ||
        rec.componentQid.toLowerCase().includes(q) ||
        rec.inspectionTypeName.toLowerCase().includes(q) ||
        (rec.inspectionTypeCode || "").toLowerCase().includes(q) ||
        missingText.includes(q);
      if (!matchesSearch) return false;

      if (typeFilter !== "ALL" && rec.inspectionTypeName !== typeFilter) return false;
      if (statusFilter === "COMPLETED" && String(rec.status).toUpperCase() !== "COMPLETED") return false;
      if (statusFilter === "ANOMALY" && !rec.has_anomaly && !String(rec.status).toUpperCase().includes("ANOMALY")) {
        return false;
      }
      return true;
    });

    if (!sortConfig) return list;
    return [...list].sort((a, b) => {
      if (sortConfig.key === "type") return compareValues(a.inspectionTypeName, b.inspectionTypeName, sortConfig.direction);
      if (sortConfig.key === "qid") return compareValues(a.componentQid, b.componentQid, sortConfig.direction);
      if (sortConfig.key === "status") {
        const sA = a.has_anomaly ? "1_Anomaly" : `0_${a.status}`;
        const sB = b.has_anomaly ? "1_Anomaly" : `0_${b.status}`;
        return compareValues(sA, sB, sortConfig.direction);
      }
      return compareValues(a.missingFields.length, b.missingFields.length, sortConfig.direction);
    });
  }, [records, searchTerm, typeFilter, statusFilter, sortConfig]);

  const openInspectionForm = async (rec: any) => {
    setEditingRec(rec);
    setFormValues({ ...(rec.inspection_data || {}) });
    setAnomalyAction("flag");
    setAnomalyNote("");
    setRecordAnomalies([]);
    setRecordAttachments([]);
    setConfirmDeleteOpen(false);
    setDetailLoading(true);

    try {
      const { data: anomalies } = await supabase
        .from("insp_anomalies")
        .select("*")
        .eq("inspection_id", rec.insp_id);
      const anomalyList = anomalies || [];
      setRecordAnomalies(anomalyList);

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
      console.error("Error loading record details:", err);
    } finally {
      setDetailLoading(false);
    }
  };

  const handleFieldChange = (name: string, value: any) => {
    setFormValues((prev) => ({ ...prev, [name]: value }));
  };

  const potentialAnomalies = useMemo(() => {
    if (!editingRec) return [];
    return detectPotentialAnomalies(formValues);
  }, [editingRec, formValues]);

  const replacedAnodeInvalid = useMemo(() => {
    if (!editingRec) return false;
    const depVal = formValues.anode_depletion ?? formValues.anode_depletion_percent;
    return isReplacedAnodeDepletionInvalid(depVal, formValues);
  }, [editingRec, formValues]);

  const handleSave = async () => {
    if (!editingRec) return;
    setIsSaving(true);
    try {
      const shouldFlagAnomaly =
        !editingRec.has_anomaly && potentialAnomalies.length > 0 && anomalyAction === "flag";

      const updatePayload: any = {
        inspection_data: {
          ...formValues,
          ...(shouldFlagAnomaly && anomalyNote.trim()
            ? { anomaly_remarks: anomalyNote.trim() }
            : {}),
        },
      };

      if (shouldFlagAnomaly) {
        updatePayload.has_anomaly = true;
      }

      const { error } = await supabase
        .from("insp_records")
        .update(updatePayload)
        .eq("insp_id", editingRec.insp_id);

      if (error) throw error;

      toast.success(
        shouldFlagAnomaly
          ? `Saved record #${editingRec.insp_id} and flagged as Anomaly`
          : `Updated inspection record #${editingRec.insp_id}`
      );
      setEditingRec(null);
      fetchMissingRequired();
    } catch (err) {
      console.error("Save error:", err);
      toast.error("Failed to save inspection fields");
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteRecord = async () => {
    if (!editingRec) return;
    setIsDeleting(true);
    try {
      const { error } = await supabase
        .from("insp_records")
        .delete()
        .eq("insp_id", editingRec.insp_id);
      if (error) throw error;

      toast.success(`Deleted inspection record #${editingRec.insp_id}`);
      setConfirmDeleteOpen(false);
      setEditingRec(null);
      fetchMissingRequired();
    } catch (err: any) {
      toast.error(err?.message || "Failed to delete inspection record");
    } finally {
      setIsDeleting(false);
    }
  };

  // Build form fields: schema fields (including component_overrides) + any missing required fields not already in schema
  const activeFormFields = useMemo(() => {
    if (!editingRec) return [];
    const typeObj = Array.isArray(editingRec.inspection_type)
      ? editingRec.inspection_type[0]
      : editingRec.inspection_type;
    const compObj = Array.isArray(editingRec.component)
      ? editingRec.component[0]
      : editingRec.component;
    const baseFields = resolveInspectionSchemaFields(typeObj, editingRec.inspection_data || {}, compObj?.code);
    const existingNames = new Set(baseFields.map((f) => f.name));

    const combined = baseFields.map((f) =>
      f.name === "anode_depletion" || f.name === "anode_depletion_percent"
        ? { ...f, label: "Anode Depletion", type: "combo" }
        : f
    );
    editingRec.missingFields.forEach((mf: MissingFieldInfo) => {
      if (!existingNames.has(mf.name)) {
        existingNames.add(mf.name);
        combined.push(
          FALLBACK_FIELD_DEFS[mf.name] || {
            name: mf.name,
            label: mf.label,
            type: "text",
          }
        );
      }
    });

    return combined;
  }, [editingRec]);

  const libOptionsMap = useLibOptions(activeFormFields);

  const missingFieldMap = useMemo(() => {
    const map = new Map<string, MissingFieldInfo>();
    if (editingRec) {
      editingRec.missingFields.forEach((mf: MissingFieldInfo) => {
        map.set(mf.name, mf);
      });
    }
    return map;
  }, [editingRec]);

  const activeTypeObj = editingRec
    ? Array.isArray(editingRec.inspection_type)
      ? editingRec.inspection_type[0]
      : editingRec.inspection_type
    : null;
  const activeCompObj = editingRec
    ? Array.isArray(editingRec.component)
      ? editingRec.component[0]
      : editingRec.component
    : null;
  const activeMode = editingRec?.rov_job_id ? "ROV" : editingRec?.dive_job_id ? "Diving" : "N/A";

  return (
    <>
      <QaqcSectionShell
        title="Missing Required Fields"
        description="Detects completed, anomaly, or finding records missing task-specific mandatory fields (Anode Depletion, RMGI/MGROW Marine Growth, Component Condition, CP/UT readings)."
        icon={<ClipboardList className="h-4 w-4 text-rose-600 dark:text-rose-400" />}
        badgeText={`${records.length} Incomplete Records`}
        badgeTone="rose"
        filteredCount={filteredRecords.length}
        totalCount={records.length}
        loading={loading}
        loadingText="Validating mandatory task-specific inspection fields..."
        isEmpty={records.length === 0}
        emptyTitle="All Required Fields Populated"
        emptyDescription="Every completed, anomaly, and finding inspection record has all mandatory task-specific fields filled."
        toolbar={
          records.length > 0 ? (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="relative flex-1 max-w-sm">
                <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                <Input
                  placeholder="Search QID, inspection type, or missing field..."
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
                    { id: "COMPLETED", label: "Completed" },
                    { id: "ANOMALY", label: "Anomaly" },
                  ] as const).map((tab) => (
                    <Button
                      key={tab.id}
                      variant={statusFilter === tab.id ? "default" : "outline"}
                      size="sm"
                      onClick={() => setStatusFilter(tab.id)}
                      className={cn(
                        "h-8 px-2.5 rounded-lg text-xs font-semibold",
                        statusFilter === tab.id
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
                <SortableTableHead
                  label="Missing Required Fields"
                  sortKey="missing"
                  sortConfig={sortConfig}
                  onSort={(k) => setSortConfig((prev) => toggleSortState(prev, k))}
                />
                <TableHead className="text-xs font-bold text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredRecords.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="text-center py-12 text-xs text-slate-400">
                    No records match your search or filter criteria.
                  </TableCell>
                </TableRow>
              ) : (
                filteredRecords.map((rec) => (
                  <TableRow key={rec.insp_id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                    <TableCell>
                      <div className="flex flex-col">
                        <span className="font-bold text-slate-900 dark:text-slate-100 text-xs uppercase">
                          {rec.inspectionTypeName}
                        </span>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <span className="text-[10px] text-slate-400">ID: #{rec.insp_id}</span>
                          <InspectionModeBadge rovJobId={rec.rov_job_id} diveJobId={rec.dive_job_id} />
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      <span className="font-mono text-xs font-bold text-blue-600 dark:text-blue-400">
                        {rec.componentQid}
                      </span>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap items-center gap-1">
                        <Badge className="bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 font-bold text-[10px]">
                          {rec.status}
                        </Badge>
                        {rec.has_anomaly && (
                          <Badge variant="outline" className="text-[10px] font-bold text-rose-600 border-rose-200 bg-rose-50 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800">
                            Anomaly
                          </Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1 max-w-[320px]">
                        {rec.missingFields.map((mf: MissingFieldInfo) => (
                          <Badge
                            key={mf.name}
                            variant="outline"
                            title={mf.reason}
                            className="bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800 text-[10px] font-semibold"
                          >
                            {mf.label}
                          </Badge>
                        ))}
                      </div>
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7.5 px-3 gap-1.5 rounded-lg text-xs font-semibold text-rose-600 dark:text-rose-400 border-rose-200 dark:border-rose-800 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                        onClick={() => openInspectionForm(rec)}
                      >
                        <Edit3 className="h-3 w-3" /> Fix Fields
                      </Button>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </ScrollArea>
      </QaqcSectionShell>

      {/* Inspection Form Dialog with Highlighted Missing Fields */}
      <Dialog open={!!editingRec} onOpenChange={(open) => !open && setEditingRec(null)}>
        <DialogContent className="sm:max-w-[880px] max-h-[90vh] flex flex-col p-0 rounded-2xl overflow-hidden">
          <DialogHeader className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/80 shrink-0">
            <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
              <div>
                <DialogTitle className="flex items-center gap-2 text-base sm:text-lg font-bold">
                  <ClipboardList className="h-5 w-5 text-rose-600 dark:text-rose-400" />
                  <span>{activeTypeObj?.name || activeTypeObj?.code || "Inspection"} Form</span>
                  <Badge variant="outline" className="font-mono text-xs">
                    #{editingRec?.insp_id}
                  </Badge>
                </DialogTitle>
                <DialogDescription className="text-xs mt-0.5">
                  Missing required fields are highlighted in red below. Fill in the missing values and click Save Changes.
                </DialogDescription>
              </div>
              <div className="flex items-center gap-1.5">
                <Badge variant="secondary" className="text-[11px] font-bold">
                  {activeMode}
                </Badge>
                <Badge className="bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-[11px] font-bold">
                  {editingRec?.status}
                </Badge>
              </div>
            </div>
          </DialogHeader>

          <ScrollArea className="flex-1 px-6 py-4 overflow-y-auto">
            <div className="space-y-5">
              {/* Record Context Bar */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800">
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400">Component QID</span>
                  <p className="font-mono font-bold text-xs sm:text-sm text-blue-600 dark:text-blue-400 mt-0.5">
                    {activeCompObj?.q_id || editingRec?.component_id || "N/A"}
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
                    {editingRec?.inspection_date || "—"} {editingRec?.inspection_time || ""}
                  </p>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400 flex items-center gap-1">
                    <Clock className="h-3 w-3" /> Tape / Counter
                  </span>
                  <p className="font-mono text-xs text-slate-800 dark:text-slate-200 mt-0.5">
                    {editingRec?.tape_count_no || "—"}
                  </p>
                </div>
              </div>

              {/* Missing Fields Alert Summary */}
              {editingRec && (
                <div className="p-3 rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50/70 dark:bg-rose-950/30 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-rose-700 dark:text-rose-300">
                    <AlertTriangle className="h-4 w-4" />
                    <span>{editingRec.missingFields.length} Required Field(s) Missing:</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {editingRec.missingFields.map((mf: MissingFieldInfo) => (
                      <Badge
                        key={mf.name}
                        variant="outline"
                        className="bg-white dark:bg-slate-900 text-rose-700 dark:text-rose-300 border-rose-300 dark:border-rose-800 text-[11px]"
                      >
                        {mf.label} — {mf.reason}
                      </Badge>
                    ))}
                  </div>
                </div>
              )}

              {/* Anomaly Info if present */}
              {recordAnomalies.length > 0 && (
                <div className="space-y-1.5">
                  {recordAnomalies.map((anom: any) => (
                    <div
                      key={anom.anomaly_id}
                      className="p-3 rounded-xl border border-amber-200 dark:border-amber-900/70 bg-amber-50/60 dark:bg-amber-950/25 text-xs flex flex-wrap items-center gap-2"
                    >
                      <Badge variant="outline" className="font-mono font-bold text-[10px]">
                        {anom.anomaly_ref_no || `ANOM #${anom.anomaly_id}`}
                      </Badge>
                      <span className="font-semibold">{anom.defect_type_code}</span>
                      {anom.defect_description && <span className="text-slate-600 dark:text-slate-300">— {anom.defect_description}</span>}
                    </div>
                  ))}
                </div>
              )}

              {/* Exact Inspection Form Fields (Editable, Missing Highlighted) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/40">
                {activeFormFields.map((prop: any, idx: number) => {
                  const key = prop.name || prop.label || `field-${idx}`;
                  const missingInfo = missingFieldMap.get(key);
                  const currentVal = formValues[prop.name] ?? formValues[prop.label] ?? "";
                  const isFullWidth = prop.type === "repeater" || prop.type === "textarea";

                  return (
                    <div
                      key={key}
                      className={cn(
                        "space-y-1.5 p-2.5 rounded-xl border transition-colors",
                        isFullWidth && "sm:col-span-2",
                        missingInfo
                          ? "border-rose-400 dark:border-rose-600 bg-rose-50/50 dark:bg-rose-950/25 ring-1 ring-rose-300 dark:ring-rose-800"
                          : "border-slate-200/70 dark:border-slate-800/80 bg-slate-50/40 dark:bg-slate-900/40"
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <Label
                          className={cn(
                            "text-[11px] font-bold",
                            missingInfo ? "text-rose-700 dark:text-rose-300" : "text-slate-700 dark:text-slate-300"
                          )}
                        >
                          {prop.label || key}
                        </Label>
                        {missingInfo && (
                          <Badge className="bg-rose-600 text-white text-[9px] px-1.5 py-0 h-4 font-bold">
                            Required — Missing
                          </Badge>
                        )}
                      </div>
                      <InspectionField
                        p={prop}
                        type="primary"
                        handler={handleFieldChange}
                        currentValue={currentVal}
                        libOptionsMap={libOptionsMap}
                        openPopovers={openPopovers}
                        setOpenPopovers={setOpenPopovers}
                        selectedComp={activeCompObj}
                        setDebouncedProps={setFormValues}
                        unitSystem="METRIC"
                        dynamicProps={formValues}
                        readOnly={false}
                      />
                    </div>
                  );
                })}
              </div>

              {/* Anomaly Threshold Alert & User Acceptance Options */}
              {!editingRec?.has_anomaly && potentialAnomalies.length > 0 && (
                <div className="p-3.5 rounded-xl border-2 border-amber-300 dark:border-amber-700 bg-amber-50/80 dark:bg-amber-950/30 space-y-2.5">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <p className="text-xs font-bold text-amber-900 dark:text-amber-200">
                        Potential Anomaly Value Detected
                      </p>
                      <ul className="space-y-0.5 text-[11px] text-amber-800 dark:text-amber-300">
                        {potentialAnomalies.map((a) => (
                          <li key={a.field}>
                            <span className="font-semibold">{a.label} ({a.value}):</span> {a.reason}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <Button
                      type="button"
                      size="sm"
                      variant={anomalyAction === "flag" ? "default" : "outline"}
                      onClick={() => setAnomalyAction("flag")}
                      className={cn(
                        "h-7.5 px-3 rounded-lg text-xs font-semibold",
                        anomalyAction === "flag"
                          ? "bg-amber-600 hover:bg-amber-700 text-white"
                          : "bg-white dark:bg-slate-900 border-amber-300 dark:border-amber-700"
                      )}
                    >
                      Flag as Anomaly & Save
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={anomalyAction === "ignore" ? "default" : "outline"}
                      onClick={() => setAnomalyAction("ignore")}
                      className={cn(
                        "h-7.5 px-3 rounded-lg text-xs font-semibold",
                        anomalyAction === "ignore"
                          ? "bg-slate-800 hover:bg-slate-900 text-white dark:bg-slate-200 dark:text-slate-900"
                          : "bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700"
                      )}
                    >
                      Ignore Alert & Save Data Only
                    </Button>
                  </div>

                  {anomalyAction === "flag" && (
                    <Input
                      placeholder="Optional anomaly / defect note..."
                      value={anomalyNote}
                      onChange={(e) => setAnomalyNote(e.target.value)}
                      className="h-8 text-xs rounded-lg bg-white dark:bg-slate-900 border-amber-200 dark:border-amber-800"
                    />
                  )}
                </div>
              )}

              {replacedAnodeInvalid && (
                <div className="p-3 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                  <span>
                    <strong>Replaced Anode Notice:</strong> This anode is marked as Replaced, so depletion should typically be below 50% (e.g. 0 - 25%). You may still save if this is intentional.
                  </span>
                </div>
              )}

              {/* Attachments Viewer */}
              {!detailLoading && recordAttachments.length > 0 && (
                <div className="space-y-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <Paperclip className="h-3.5 w-3.5 text-purple-500" />
                    Attachments ({recordAttachments.length})
                  </span>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {recordAttachments.map((att: any) => (
                      <div
                        key={att.id}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
                      >
                        {att.isImage && att.url ? (
                          <button
                            type="button"
                            onClick={() => setPreviewUrl(att.url)}
                            className="h-20 w-full bg-slate-100 dark:bg-slate-800 overflow-hidden"
                          >
                            <img src={att.url} alt={att.name} className="h-full w-full object-cover" />
                          </button>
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
                onClick={() => setEditingRec(null)}
                disabled={isSaving || isDeleting}
                className="h-9 rounded-xl text-xs font-semibold"
              >
                Cancel
              </Button>
              <Button
                className="h-9 px-4 bg-rose-600 hover:bg-rose-700 text-white gap-1.5 font-bold rounded-xl text-xs"
                onClick={handleSave}
                disabled={isSaving || isDeleting}
              >
                {isSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                Save Changes
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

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
