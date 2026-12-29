"use client";

import { useState, useEffect, useMemo } from "react";
import { useSearchParams } from "next/navigation";
import useSWR from "swr";
import { useInfiniteList } from "@/hooks/use-infinite-list";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { ScrollSentinel } from "@/components/data-table/scroll-sentinel";
import inspectionTypesData from "@/utils/types/inspection-types.json";
import { createClient } from "@/utils/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  AlertTriangle,
  ClipboardCheck,
  Search,
  CheckCircle2,
  Loader2,
  ExternalLink,
  LayoutGrid,
  List,
  Grid3X3,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Save,
  RotateCcw,
  Printer,
  FileSpreadsheet,
  Camera,
  Video,
  Filter,
  X,
  Building2,
  FolderKanban,
  Wrench,
  Eye,
  Paperclip,
  History,
} from "lucide-react";
import { toast } from "sonner";
import { AttachmentSection } from "@/components/component/attachment-section";
import { ComponentSpecDialog } from "@/components/dialogs/component-spec-dialog";
import { ReportPreviewDialog } from "@/components/ReportPreviewDialog";
import { EvidenceViewerDialog } from "./evidence-viewer-dialog";
import { HistoricalViewDialog } from "./historical-view-dialog";
import { exportAnomaliesFindingsToXls, ExportRow } from "./export-xls";

interface ComponentSpec {
  id: number;
  q_id: string;
  id_no: string;
  code: string;
  structure_id: number;
  metadata: any;
}

interface SplitCounts {
  total: number;
  open: number;
  rectified: number;
}

interface SummaryBucket {
  structure_id: number | string;
  jobpack_id: number | string | null;
  anomalies: SplitCounts;
  findings: SplitCounts;
}

const fetcher = (url: string) => fetch(url).then((res) => res.json());

const emptySplit = (): SplitCounts => ({ total: 0, open: 0, rectified: 0 });

export function AnomaliesFindingsView() {
  const supabase = createClient();

  // Lookups
  const [loadingLookups, setLoadingLookups] = useState(true);
  const [structures, setStructures] = useState<any[]>([]);
  const [jobpacks, setJobpacks] = useState<any[]>([]);
  const [defectCodes, setDefectCodes] = useState<any[]>([]);
  const [priorities, setPriorities] = useState<any[]>([]);
  const [allDefectTypes, setAllDefectTypes] = useState<any[]>([]);
  const [availableDefectTypes, setAvailableDefectTypes] = useState<any[]>([]);

  const { data: priorityColorsData } = useSWR("/api/library/combo/ANMLYCLR", fetcher);
  const priorityColors = useMemo(() => {
    const idToDesc = new Map<string, string>();
    priorities.forEach((p: any) => {
      const desc = String(p.lib_desc || "").trim();
      const lid = String(p.lib_id || "").trim();
      if (desc && lid) {
        idToDesc.set(lid.toUpperCase(), desc.toUpperCase());
      }
    });

    const toCssColor = (raw: string): string => {
      const v = raw.trim();
      if (!v) return "";
      if (/^\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}$/.test(v)) return `rgb(${v})`;
      if (/^[0-9A-Fa-f]{6}$/.test(v) || /^[0-9A-Fa-f]{3}$/.test(v)) return `#${v}`;
      return v;
    };

    const map: Record<string, string> = {};
    if (Array.isArray(priorityColorsData?.data)) {
      priorityColorsData.data.forEach((item: any) => {
        if (item.lib_delete === 1 || item.lib_delete === "1") return;
        const key = String(item.code_1 || "").trim().toUpperCase();
        const cssColor = toCssColor(String(item.code_2 || ""));
        if (key && cssColor) {
          map[key] = cssColor;
          const mappedDesc = idToDesc.get(key);
          if (mappedDesc) map[mappedDesc] = cssColor;
        }
      });
    }
    if (!map["PRIORITY 1"]) map["PRIORITY 1"] = "#ef4444";
    if (!map["PRIORITY 2"]) map["PRIORITY 2"] = "#f97316";
    if (!map["PRIORITY 3"]) map["PRIORITY 3"] = "#eab308";
    if (!map["PRIORITY 4"]) map["PRIORITY 4"] = "#3b82f6";
    return map;
  }, [priorityColorsData, priorities]);

  const { data: apiInspectionTypes } = useSWR("/api/inspection-type?pageSize=1000", fetcher);
  const inspectionTypeMap = useMemo(() => {
    const map: Record<string, { name: string; mode: string }> = {};

    if (inspectionTypesData && (inspectionTypesData as any).inspectionTypes) {
      (inspectionTypesData as any).inspectionTypes.forEach((type: any) => {
        const mode = type.methods?.includes("ROV")
          ? "ROV"
          : type.methods?.includes("DIVING")
            ? "Diving"
            : "";
        map[type.code] = { name: type.name, mode };
      });
    }

    if (apiInspectionTypes?.data) {
      apiInspectionTypes.data.forEach((type: any) => {
        const isDiving =
          type.metadata?.diving === 1 ||
          type.metadata?.diving === "1" ||
          type.metadata?.diving === true;
        const isRov =
          type.metadata?.rov === 1 ||
          type.metadata?.rov === "1" ||
          type.metadata?.rov === true ||
          type.code?.toUpperCase().startsWith("R");

        let mode = "";
        if (isDiving && isRov) mode = "Diving/ROV";
        else if (isDiving) mode = "Diving";
        else if (isRov) mode = "ROV";

        map[type.code] = { name: type.name || type.code, mode };
      });
    }

    return map;
  }, [apiInspectionTypes]);

  // Top-level Selections & View Mode
  const [selectedStructureId, setSelectedStructureId] = useState<string>("");
  const [selectedJobpackId, setSelectedJobpackId] = useState<string>("all");
  const [viewMode, setViewMode] = useState<"anomalies" | "findings">("anomalies");
  const [viewType, setViewType] = useState<"detailed" | "card" | "icon">("detailed");

  // Smart Filters & Search
  const [itemSearchQuery, setItemSearchQuery] = useState("");
  const debouncedItemSearch = useDebouncedValue(itemSearchQuery, 300);
  const [statusFilter, setStatusFilter] = useState<"all" | "open" | "rectified">("all");
  const [priorityFilter, setPriorityFilter] = useState<string>("all");
  const [inspTypeFilter, setInspTypeFilter] = useState<string>("all");
  const [defectCodeFilter, setDefectCodeFilter] = useState<string>("all");

  // Sorting State
  const [sortColumn, setSortColumn] = useState<string>("reference");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");

  // Summary counts (split by structure + jobpack)
  const { data: summaryRes, mutate: mutateSummary } = useSWR<{
    success: boolean;
    data: SummaryBucket[];
  }>("/api/anomalies-findings?mode=summary", fetcher);

  const summaryBuckets = summaryRes?.data || [];

  // Per-structure aggregate counts (only structures with anomalies or findings)
  const structureSummaryMap = useMemo(() => {
    const map: Record<string, { anomalies: SplitCounts; findings: SplitCounts }> = {};
    summaryBuckets.forEach((b) => {
      const sid = String(b.structure_id);
      if (!map[sid]) {
        map[sid] = { anomalies: emptySplit(), findings: emptySplit() };
      }
      map[sid].anomalies.total += b.anomalies.total;
      map[sid].anomalies.open += b.anomalies.open;
      map[sid].anomalies.rectified += b.anomalies.rectified;
      map[sid].findings.total += b.findings.total;
      map[sid].findings.open += b.findings.open;
      map[sid].findings.rectified += b.findings.rectified;
    });
    return map;
  }, [summaryBuckets]);

  // Only structures having anomalies OR findings
  const structuresWithItems = useMemo(() => {
    return structures
      .filter((s) => {
        const c = structureSummaryMap[String(s.id)];
        return c && (c.anomalies.total > 0 || c.findings.total > 0);
      })
      .sort((a, b) => {
        const ca = structureSummaryMap[String(a.id)];
        const cb = structureSummaryMap[String(b.id)];
        const totA = (ca?.anomalies.total || 0) + (ca?.findings.total || 0);
        const totB = (cb?.anomalies.total || 0) + (cb?.findings.total || 0);
        if (totB !== totA) return totB - totA;
        return (a.title || "").localeCompare(b.title || "");
      });
  }, [structures, structureSummaryMap]);

  // Jobpacks for the selected structure (only jobpacks having anomalies or findings)
  const jobpacksForStructure = useMemo(() => {
    if (!selectedStructureId) return [];
    const bucketsForStr = summaryBuckets.filter(
      (b) => String(b.structure_id) === selectedStructureId
    );
    const jpMap = new Map<string, { id: string; name: string; total: number }>();

    bucketsForStr.forEach((b) => {
      const count = b.anomalies.total + b.findings.total;
      if (count <= 0) return;
      const key = b.jobpack_id !== null && b.jobpack_id !== undefined ? String(b.jobpack_id) : "unassigned";
      const jpObj = jobpacks.find((j) => String(j.id) === key);
      const name = key === "unassigned" ? "Unassigned Jobpack" : jpObj?.name || `Jobpack #${key}`;
      const existing = jpMap.get(key);
      if (existing) {
        existing.total += count;
      } else {
        jpMap.set(key, { id: key, name, total: count });
      }
    });

    return Array.from(jpMap.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [selectedStructureId, summaryBuckets, jobpacks]);

  // Active split counts for the top selection (Structure + Jobpack)
  const activeCounts = useMemo(() => {
    const anomalies = emptySplit();
    const findings = emptySplit();
    if (!selectedStructureId) return { anomalies, findings };

    summaryBuckets.forEach((b) => {
      if (String(b.structure_id) !== selectedStructureId) return;
      const bJp = b.jobpack_id !== null && b.jobpack_id !== undefined ? String(b.jobpack_id) : "unassigned";
      if (selectedJobpackId !== "all" && bJp !== selectedJobpackId) return;

      anomalies.total += b.anomalies.total;
      anomalies.open += b.anomalies.open;
      anomalies.rectified += b.anomalies.rectified;
      findings.total += b.findings.total;
      findings.open += b.findings.open;
      findings.rectified += b.findings.rectified;
    });

    return { anomalies, findings };
  }, [selectedStructureId, selectedJobpackId, summaryBuckets]);

  // Auto-select first structure with items
  useEffect(() => {
    if (loadingLookups) return;
    if (selectedStructureId && structuresWithItems.some((s) => String(s.id) === selectedStructureId)) {
      return;
    }
    if (structuresWithItems.length > 0) {
      setSelectedStructureId(String(structuresWithItems[0].id));
      setSelectedJobpackId("all");
    } else if (!selectedStructureId && structures.length > 0) {
      setSelectedStructureId(String(structures[0].id));
      setSelectedJobpackId("all");
    }
  }, [loadingLookups, structuresWithItems, structures, selectedStructureId]);

  // Reset jobpack selection if current jobpack is not in the selected structure's jobpacks
  useEffect(() => {
    if (selectedJobpackId === "all") return;
    if (!jobpacksForStructure.some((j) => j.id === selectedJobpackId)) {
      setSelectedJobpackId("all");
    }
  }, [selectedStructureId, jobpacksForStructure, selectedJobpackId]);

  // Build API URL for current selection + server-side filters
  const buildItemsUrl = (page: number, pageSize = 50) => {
    const params = new URLSearchParams({
      view: viewMode,
      structure_id: selectedStructureId,
      page: String(page),
      pageSize: String(pageSize),
      include_evidence: "1",
    });
    if (selectedJobpackId && selectedJobpackId !== "all") {
      params.set("jobpack_id", selectedJobpackId);
    }
    if (statusFilter !== "all") params.set("status", statusFilter);
    if (priorityFilter !== "all") {
      params.set("priority", priorityFilter);
    }
    if (inspTypeFilter !== "all") params.set("inspection_type", inspTypeFilter);
    if (defectCodeFilter !== "all") {
      params.set("defect_code", defectCodeFilter);
    }
    if (debouncedItemSearch.trim()) {
      params.set("q", debouncedItemSearch.trim());
    }
    return `/api/anomalies-findings?${params.toString()}`;
  };

  const {
    items: structureItems,
    totalItems,
    isLoading: itemsLoading,
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
    updateItem,
  } = useInfiniteList<any>({
    queryKey: [
      "anomalies-findings",
      viewMode,
      selectedStructureId,
      selectedJobpackId,
      statusFilter,
      priorityFilter,
      inspTypeFilter,
      defectCodeFilter,
      debouncedItemSearch,
    ],
    getPageUrl: (page) => buildItemsUrl(page, 50),
    enabled: !!selectedStructureId,
  });

  // Component metadata for selected structure
  const { data: selectedComponentsData } = useSWR(
    selectedStructureId
      ? `/api/structure-components/lookup?structure_id=${selectedStructureId}&pageSize=1000`
      : null,
    fetcher
  );
  const components = useMemo(() => {
    const map: Record<number, ComponentSpec> = {};
    (selectedComponentsData?.data || []).forEach((c: any) => {
      map[c.id] = c;
    });
    return map;
  }, [selectedComponentsData]);

  // Interaction State
  const [selectedItem, setSelectedItem] = useState<any>(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [isSpecOpen, setIsSpecOpen] = useState(false);
  const [selectedCompForSpec, setSelectedCompForSpec] = useState<ComponentSpec | null>(null);
  const [evidenceViewerItem, setEvidenceViewerItem] = useState<any>(null);
  const [evidenceViewerMode, setEvidenceViewerMode] = useState<"anomalies" | "findings">("anomalies");
  const [isEvidenceOpen, setIsEvidenceOpen] = useState(false);
  const [historyItem, setHistoryItem] = useState<any>(null);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  // Detail Form State
  const [rectificationNotes, setRectificationNotes] = useState("");
  const [rectifiedDate, setRectifiedDate] = useState<string>(
    new Date().toISOString().split("T")[0]
  );
  const [approvedBy, setApprovedBy] = useState("");
  const [evaluatedBy, setEvaluatedBy] = useState("");
  const [isRectifying, setIsRectifying] = useState(false);
  const [editDefectCode, setEditDefectCode] = useState("");
  const [editDefectType, setEditDefectType] = useState("");
  const [editPriority, setEditPriority] = useState("");
  const [editDefectDescription, setEditDefectDescription] = useState("");

  // Report Preview State
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewItem, setPreviewItem] = useState<any>(null);

  // Initial Lookups
  useEffect(() => {
    async function fetchLookups() {
      setLoadingLookups(true);
      try {
        const [
          platformsRes,
          pipelinesRes,
          jobpacksRes,
          codesRes,
          priosRes,
          fndsRes,
        ] = await Promise.all([
          supabase.from("platform").select("plat_id, title"),
          supabase.from("u_pipeline").select("pipe_id, title"),
          supabase.from("jobpack").select("id, name, metadata"),
          supabase.from("u_lib_list").select("lib_id, lib_desc").eq("lib_code", "AMLY_COD").order("lib_desc"),
          supabase.from("u_lib_list").select("lib_id, lib_desc").eq("lib_code", "AMLY_TYP").order("lib_desc"),
          supabase.from("u_lib_list").select("lib_id, lib_desc").eq("lib_code", "AMLY_FND").order("lib_desc"),
        ]);

        const combinedStructures = [
          ...(platformsRes.data || []).map((p) => ({
            id: p.plat_id,
            title: p.title,
            type: "platform",
          })),
          ...(pipelinesRes.data || []).map((p) => ({
            id: p.pipe_id,
            title: p.title,
            type: "pipeline",
          })),
        ];

        setStructures(combinedStructures);
        setJobpacks(jobpacksRes.data || []);
        if (codesRes.data) setDefectCodes(codesRes.data);
        if (priosRes.data) setPriorities(priosRes.data);
        if (fndsRes.data) {
          setAllDefectTypes(fndsRes.data);
          setAvailableDefectTypes(fndsRes.data);
        }
      } catch (error) {
        console.error("Error fetching lookups:", error);
        toast.error("Failed to load data");
      } finally {
        setLoadingLookups(false);
      }
    }

    fetchLookups();
  }, [supabase]);

  // Deep link handling (?id=)
  const searchParams = useSearchParams();
  const [deepLinkFetched, setDeepLinkFetched] = useState(false);

  const openDetailsDialog = (item: any) => {
    if (!item) return;
    setSelectedItem(item);
    setEditDefectCode(item.defect_type_code || "");
    setEditDefectType(item.defect_category_code || "");
    setEditPriority(item.priority_code || "");
    setEditDefectDescription(item.defect_description || "");
    setRectificationNotes(item.follow_up_notes || "");
    setRectifiedDate(
      item.rectified_date
        ? new Date(item.rectified_date).toISOString().split("T")[0]
        : new Date().toISOString().split("T")[0]
    );
    setApprovedBy(item.approved_by || "");
    setEvaluatedBy(item.reviewed_by || "");
    setIsDetailOpen(true);
  };

  useEffect(() => {
    const anomalyId = searchParams.get("id");
    if (!anomalyId || deepLinkFetched || selectedItem) return;

    const loaded = structureItems.find((a) => String(a.anomaly_id) === anomalyId);
    if (loaded) {
      openDetailsDialog(loaded);
      setDeepLinkFetched(true);
      return;
    }

    if (!itemsLoading) {
      setDeepLinkFetched(true);
      (async () => {
        try {
          const res = await fetch(
            `/api/anomalies-findings?view=anomalies&id=${encodeURIComponent(anomalyId)}`
          );
          const json = await res.json();
          if (json?.success && json.data) {
            if (json.data.inspection?.structure_id) {
              setSelectedStructureId(String(json.data.inspection.structure_id));
            }
            openDetailsDialog(json.data);
          }
        } catch (e) {
          console.error("Failed to fetch deep-linked anomaly:", e);
        }
      })();
    }
  }, [searchParams, structureItems, itemsLoading, selectedItem, deepLinkFetched]);

  // Filter Defect Types by Defect Code
  useEffect(() => {
    async function filterDefectTypes() {
      if (!editDefectCode) {
        setAvailableDefectTypes(allDefectTypes);
        return;
      }
      const selectedCodeItem = defectCodes.find((c) => c.lib_desc === editDefectCode);
      if (!selectedCodeItem) {
        setAvailableDefectTypes(allDefectTypes);
        return;
      }
      const { data: combos } = await supabase
        .from("u_lib_combo")
        .select("code_2")
        .eq("code_1", selectedCodeItem.lib_id);

      if (combos && combos.length > 0) {
        const validTypeIds = combos.map((c: any) => c.code_2);
        const filtered = allDefectTypes.filter((t) => validTypeIds.includes(t.lib_id));
        setAvailableDefectTypes(filtered.length > 0 ? filtered : allDefectTypes);
      } else {
        setAvailableDefectTypes(allDefectTypes);
      }
    }
    filterDefectTypes();
  }, [editDefectCode, defectCodes, allDefectTypes, supabase]);

  // Helper extractors for uniform display, sorting, and export
  const getItemFields = (item: any) => {
    const isAnom = viewMode === "anomalies";
    const compId = item.inspection?.component_id;
    const comp = components[compId];
    const refNo = item.anomaly_ref_no || `${isAnom ? "ANOM" : "FIND"}-${item.anomaly_id}`;
    const qid = item.inspection?.structure_components?.q_id || comp?.q_id || "N/A";
    const sowReportNo = item.inspection?.sow_report_no || "—";
    const compCode =
      item.inspection?.structure_components?.code || comp?.code || comp?.id_no || "—";
    const typeCode = item.inspection?.inspection_type_code;
    const typeInfo = inspectionTypeMap[typeCode];
    const inspectionTypeLabel = typeInfo
      ? `${typeInfo.name}${typeInfo.mode ? ` (${typeInfo.mode})` : ""}`
      : typeCode || "N/A";
    const anomalyCode = item.defect_type_code || "—";
    const anomalyType = item.defect_category_code || "—";
    const findingsText = item.defect_description || item.defect_category_code || "N/A";
    const priority = item.priority_code || "N/A";
    const isRectified = item.status === "CLOSED" || item.is_rectified === true;
    const statusLabel = isRectified ? "Rectified" : "Open";
    const jpId = item.inspection?.jobpack_id;
    const jobpackName = jpId
      ? jobpacks.find((j) => String(j.id) === String(jpId))?.name || `Jobpack #${jpId}`
      : "Unassigned Jobpack";
    const evidence = item.evidence_counts || { photos: 0, videos: 0, total: 0 };

    return {
      compId,
      comp,
      refNo,
      qid,
      sowReportNo,
      compCode,
      typeCode,
      inspectionTypeLabel,
      anomalyCode,
      anomalyType,
      findingsText,
      priority,
      isRectified,
      statusLabel,
      jobpackName,
      evidence,
    };
  };

  // Distinct inspection types available in current items + map for smart filter
  const availableInspectionTypes = useMemo(() => {
    const codes = new Set<string>();
    structureItems.forEach((item) => {
      const code = item.inspection?.inspection_type_code;
      if (code) codes.add(code);
    });
    return Array.from(codes).sort();
  }, [structureItems]);

  // Sorted Items (flat sorted list across current selection)
  const sortedItems = useMemo(() => {
    if (!selectedStructureId) return [];

    // Multi-word smart search across all column values
    const tokens = debouncedItemSearch
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);
    const filtered = structureItems.filter((item) => {
      if (tokens.length === 0) return true;
      const f = getItemFields(item);
      const haystack = [
        f.refNo,
        f.qid,
        f.sowReportNo,
        f.compCode,
        f.inspectionTypeLabel,
        f.typeCode,
        f.anomalyCode,
        f.anomalyType,
        f.findingsText,
        f.priority,
        f.statusLabel,
        f.jobpackName,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return tokens.every((tok) => haystack.includes(tok));
    });

    return [...filtered].sort((a, b) => {
      const fa = getItemFields(a);
      const fb = getItemFields(b);

      if (sortColumn === "evidence") {
        const diff = fa.evidence.total - fb.evidence.total;
        return sortDirection === "asc" ? diff : -diff;
      }

      const mapVal = (f: ReturnType<typeof getItemFields>) => {
        switch (sortColumn) {
          case "reference":
            return f.refNo;
          case "qid":
            return f.qid;
          case "sowReportNo":
            return f.sowReportNo;
          case "component":
            return f.compCode;
          case "inspectionType":
            return f.inspectionTypeLabel;
          case "anomalyCode":
            return f.anomalyCode;
          case "anomalyType":
            return f.anomalyType;
          case "findings":
            return f.findingsText;
          case "priority":
            return f.priority;
          case "status":
            return f.statusLabel;
          default:
            return f.refNo;
        }
      };

      const valA = String(mapVal(fa)).toLowerCase();
      const valB = String(mapVal(fb)).toLowerCase();

      if (sortColumn === "reference" || sortColumn === "qid") {
        return sortDirection === "asc"
          ? valA.localeCompare(valB, undefined, { numeric: true, sensitivity: "base" })
          : valB.localeCompare(valA, undefined, { numeric: true, sensitivity: "base" });
      }
      if (valA < valB) return sortDirection === "asc" ? -1 : 1;
      if (valA > valB) return sortDirection === "asc" ? 1 : -1;
      return 0;
    });
  }, [
    selectedStructureId,
    structureItems,
    debouncedItemSearch,
    sortColumn,
    sortDirection,
    components,
    viewMode,
    inspectionTypeMap,
    jobpacks,
  ]);

  const activeFilterCount =
    (statusFilter !== "all" ? 1 : 0) +
    (priorityFilter !== "all" ? 1 : 0) +
    (inspTypeFilter !== "all" ? 1 : 0) +
    (defectCodeFilter !== "all" ? 1 : 0) +
    (itemSearchQuery.trim() ? 1 : 0);

  const clearFilters = () => {
    setItemSearchQuery("");
    setStatusFilter("all");
    setPriorityFilter("all");
    setInspTypeFilter("all");
    setDefectCodeFilter("all");
  };

  // Export to XLS
  const handleExportXls = async () => {
    if (!selectedStructureId) return;
    setIsExporting(true);
    try {
      let itemsToExport = sortedItems;
      if (hasNextPage) {
        const res = await fetch(buildItemsUrl(1, 5000));
        const json = await res.json();
        if (json?.data && Array.isArray(json.data)) {
          itemsToExport = json.data;
        }
      }

      if (itemsToExport.length === 0) {
        toast.info("No records to export for the current selection.");
        return;
      }

      const selectedStructure = structures.find(
        (s) => String(s.id) === selectedStructureId
      );
      const selectedJp = jobpacksForStructure.find(
        (j) => j.id === selectedJobpackId
      );

      const exportRows: ExportRow[] = itemsToExport.map((item) => {
        const f = getItemFields(item);
        const rectDate = item.rectified_date
          ? new Date(item.rectified_date).toLocaleDateString()
          : "";
        return {
          "Reference No.": f.refNo,
          QID: f.qid,
          "SOW Report No.": f.sowReportNo,
          "Component Spec": f.compCode,
          Jobpack: f.jobpackName,
          "Inspection Type": f.inspectionTypeLabel,
          "Anomaly Code": f.anomalyCode,
          "Anomaly Type": f.anomalyType,
          "Anomaly Findings": f.findingsText,
          Priority: f.priority,
          Status: f.statusLabel,
          "Photos Count": f.evidence.photos,
          "Videos Count": f.evidence.videos,
          "Rectified Date": rectDate,
        };
      });

      const fileName = exportAnomaliesFindingsToXls(exportRows, {
        viewMode,
        structureName: selectedStructure?.title,
        jobpackName: selectedJp?.name,
      });
      toast.success(`Exported ${exportRows.length} records to ${fileName}`);
    } catch (e: any) {
      toast.error(`Export failed: ${e.message || "Unknown error"}`);
    } finally {
      setIsExporting(false);
    }
  };

  // Report Preview
  const handlePrintReport = (item: any) => {
    if (!item) return;
    setPreviewItem(item);
    setPreviewOpen(true);
  };

  const generateReportBlob = async (
    printFriendly: boolean,
    showSignatures: boolean
  ): Promise<Blob | void> => {
    if (!previewItem) return;
    try {
      const { getReportHeaderData } = await import("@/utils/company-settings");
      const { generateDefectAnomalyReport } = await import(
        "@/utils/report-generators/defect-anomaly-report"
      );

      const settings = await getReportHeaderData();
      const targetStrId =
        previewItem.inspection?.structure_id ||
        previewItem.structure_id ||
        selectedStructureId;
      const targetStructure = structures.find(
        (s) => String(s.id) === String(targetStrId)
      );

      const targetJpId =
        previewItem.inspection?.jobpack_id || previewItem.jobpack_id;
      const targetJobpack = jobpacks.find(
        (jp) => String(jp.id) === String(targetJpId)
      );

      const sowNo = previewItem.inspection?.sow_report_no || "";
      const isFinding =
        viewMode === "findings" || previewItem.record_category === "FINDING";
      const matchedAnomalyId = previewItem.anomaly_id || previewItem.id || null;
      const matchedInspId =
        previewItem.inspection?.insp_id ||
        previewItem.inspection_id ||
        previewItem.insp_id;

      const strName =
        targetStructure?.title ||
        previewItem.structure_name ||
        previewItem.inspection?.structure_name ||
        "Structure";
      const jpName =
        targetJobpack?.name ||
        previewItem.jobpack_name ||
        previewItem.inspection?.jobpack_name ||
        "Project Reference";

      const config: any = {
        reportNoPrefix: sowNo || (isFinding ? "FINDING" : "ANOMALY"),
        reportYear: new Date().getFullYear().toString(),
        preparedBy: { name: "Inspector", date: "" },
        reviewedBy: { name: previewItem.reviewed_by || "", date: "" },
        approvedBy: {
          name: previewItem.approved_by || "",
          date: previewItem.approved_date || "",
        },
        watermark: { enabled: false, text: "", transparency: 0.1 },
        showContractorLogo: true,
        showPageNumbers: true,
        returnBlob: true,
        printFriendly: printFriendly ?? false,
        showSignatures: showSignatures ?? true,
        isFindingsReport: isFinding,
      };

      if (matchedAnomalyId) config.anomalyId = matchedAnomalyId;
      if (matchedInspId) config.inspectionId = matchedInspId;

      const result = await generateDefectAnomalyReport(
        {
          id: targetJobpack?.id || targetJpId || "0",
          name: jpName,
          metadata: targetJobpack?.metadata || {},
        },
        { id: targetStructure?.id || targetStrId || "0", str_name: strName },
        sowNo,
        {
          company_name: settings.companyName,
          logo_url: settings.companyLogo || undefined,
          department_name: settings.departmentName,
          departmentName: settings.departmentName,
        } as any,
        config
      );

      return result as Blob;
    } catch (error) {
      console.error("Error generating report blob:", error);
      toast.error("Failed to generate report");
      return;
    }
  };

  // Save & Rectify Handlers (both anomalies and registered findings live in insp_anomalies)
  const handleSaveChanges = async () => {
    if (!selectedItem) return;
    try {
      const isModified =
        editDefectCode !== selectedItem.defect_type_code ||
        editDefectType !== selectedItem.defect_category_code ||
        editPriority !== selectedItem.priority_code ||
        editDefectDescription !== (selectedItem.defect_description || "");

      const postfix = viewMode === "findings" ? "F" : "A";
      let newRefNo = selectedItem.anomaly_ref_no || "";
      if (isModified && selectedItem.status !== "CLOSED") {
        if (!/([AF]-\d+|[AF])$/i.test(newRefNo)) {
          newRefNo = newRefNo.endsWith("R")
            ? newRefNo.slice(0, -1) + postfix
            : newRefNo + postfix;
        }
      }

      const payload: any = {
        defect_type_code: editDefectCode,
        defect_category_code: editDefectType,
        priority_code: editPriority,
        defect_description: editDefectDescription,
        anomaly_ref_no: newRefNo,
      };

      const { error } = await supabase
        .from("insp_anomalies")
        .update(payload)
        .eq("anomaly_id", selectedItem.anomaly_id);

      if (error) {
        toast.error(`Failed to save changes: ${error.message}`);
      } else {
        toast.success("Changes saved successfully.");
        updateItem((a: any) =>
          a.anomaly_id === selectedItem.anomaly_id ? { ...a, ...payload } : a
        );
        setSelectedItem((prev: any) => ({ ...prev, ...payload }));
      }
    } catch (e: any) {
      toast.error(`Error saving changes: ${e.message}`);
    }
  };

  const handleRectify = async () => {
    if (!selectedItem) return;
    setIsRectifying(true);
    try {
      let currentRef = selectedItem.anomaly_ref_no || "";
      if (/[AF]$/.test(currentRef)) {
        currentRef = currentRef.slice(0, -1) + "R";
      } else if (!currentRef.endsWith("R")) {
        currentRef = `${currentRef}R`;
      }

      const payload: any = {
        status: "CLOSED",
        anomaly_ref_no: currentRef,
        follow_up_notes: rectificationNotes,
        rectified_date: rectifiedDate,
        approved_by: approvedBy,
        reviewed_by: evaluatedBy,
        is_rectified: true,
        rectified_by: approvedBy,
      };

      const { error } = await supabase
        .from("insp_anomalies")
        .update(payload)
        .eq("anomaly_id", selectedItem.anomaly_id);

      if (error) throw error;
      toast.success(
        viewMode === "findings"
          ? "Finding Rectified & Closed"
          : "Anomaly Rectified & Closed"
      );
      updateItem((a: any) =>
        a.anomaly_id === selectedItem.anomaly_id ? { ...a, ...payload } : a
      );
      setSelectedItem((prev: any) => ({ ...prev, ...payload }));
      mutateSummary();
    } catch (e: any) {
      toast.error(`Error rectifying: ${e.message}`);
    } finally {
      setIsRectifying(false);
    }
  };

  const handleRollbackRectify = async () => {
    if (!selectedItem) return;
    setIsRectifying(true);
    try {
      const postfix = viewMode === "findings" ? "F" : "A";
      let currentRef = selectedItem.anomaly_ref_no || "";
      if (currentRef.endsWith("R")) {
        currentRef = currentRef.slice(0, -1);
      }
      if (!/(?:F-\d+|A-\d+|[AF])$/i.test(currentRef)) {
        currentRef = `${currentRef}${postfix}`;
      }

      const payload: any = {
        status: "OPEN",
        anomaly_ref_no: currentRef,
        rectified_date: null,
        is_rectified: false,
        rectified_by: null,
      };

      const { error } = await supabase
        .from("insp_anomalies")
        .update(payload)
        .eq("anomaly_id", selectedItem.anomaly_id);

      if (error) throw error;
      toast.success(
        viewMode === "findings" ? "Finding Re-opened" : "Anomaly Re-opened"
      );
      updateItem((a: any) =>
        a.anomaly_id === selectedItem.anomaly_id ? { ...a, ...payload } : a
      );
      setSelectedItem((prev: any) => ({ ...prev, ...payload }));
      mutateSummary();
    } catch (e: any) {
      toast.error(`Error rolling back: ${e.message}`);
    } finally {
      setIsRectifying(false);
    }
  };

  const openSpecDialog = (compId: number) => {
    const comp = components[compId];
    if (comp) {
      setSelectedCompForSpec(comp);
      setIsSpecOpen(true);
    } else {
      toast.error("Component details not found");
    }
  };

  const openEvidenceViewer = (item: any, modeOverride?: "anomalies" | "findings") => {
    setEvidenceViewerItem(item);
    setEvidenceViewerMode(modeOverride || viewMode);
    setIsEvidenceOpen(true);
  };

  const openHistoricalView = (item: any) => {
    if (!item) return;
    setHistoryItem(item);
    setIsHistoryOpen(true);
  };

  const selectedItemComp = useMemo(() => {
    if (!selectedItem) return null;
    const compId = selectedItem.inspection?.component_id;
    return components[compId];
  }, [selectedItem, components]);

  const toggleSort = (column: string) => {
    if (sortColumn === column) {
      setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortColumn(column);
      setSortDirection("asc");
    }
  };

  const renderSortHeader = (label: string, column: string, className = "") => {
    const isSorted = sortColumn === column;
    return (
      <th
        className={`px-2 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground cursor-pointer select-none hover:bg-muted/80 hover:text-foreground transition-colors whitespace-nowrap ${className}`}
        onClick={() => toggleSort(column)}
      >
        <div className="flex items-center gap-1">
          <span>{label}</span>
          {isSorted ? (
            sortDirection === "asc" ? (
              <ArrowUp className="h-3.5 w-3.5 text-primary" />
            ) : (
              <ArrowDown className="h-3.5 w-3.5 text-primary" />
            )
          ) : (
            <ArrowUpDown className="h-3 w-3 text-muted-foreground/40" />
          )}
        </div>
      </th>
    );
  };

  const getContrastTextColor = (cssColor: string): string => {
    const hexMatch = cssColor.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
    let r = 0, g = 0, b = 0;
    if (hexMatch) {
      const hex = hexMatch[1];
      if (hex.length === 3) {
        r = parseInt(hex[0] + hex[0], 16);
        g = parseInt(hex[1] + hex[1], 16);
        b = parseInt(hex[2] + hex[2], 16);
      } else {
        r = parseInt(hex.slice(0, 2), 16);
        g = parseInt(hex.slice(2, 4), 16);
        b = parseInt(hex.slice(4, 6), 16);
      }
    } else {
      const rgbMatch = cssColor.match(/(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
      if (!rgbMatch) return "#ffffff";
      r = Number(rgbMatch[1]);
      g = Number(rgbMatch[2]);
      b = Number(rgbMatch[3]);
    }
    const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    return luminance > 0.65 ? "#0f172a" : "#ffffff";
  };

  const renderPriorityBadge = (priority: string) => {
    if (!priority || priority === "N/A") {
      return <span className="text-xs text-muted-foreground">—</span>;
    }
    const upperKey = priority.trim().toUpperCase();
    const color = priorityColors[upperKey] || priorityColors[priority] || "#64748b";
    const textColor = getContrastTextColor(color);
    return (
      <Badge
        className="border-none text-[11px] font-semibold px-2 py-0.5 whitespace-nowrap shadow-xs"
        style={{ backgroundColor: color, color: textColor }}
      >
        {priority}
      </Badge>
    );
  };

  const renderStatusBadge = (isRectified: boolean) => {
    return isRectified ? (
      <Badge
        variant="outline"
        className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30 font-semibold text-[11px] gap-1 whitespace-nowrap"
      >
        <CheckCircle2 className="h-3 w-3" />
        Rectified
      </Badge>
    ) : (
      <Badge
        variant="outline"
        className="bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/30 font-semibold text-[11px] gap-1 whitespace-nowrap"
      >
        <AlertTriangle className="h-3 w-3" />
        Open
      </Badge>
    );
  };

  const renderEvidenceButtons = (item: any, evidence: { photos: number; videos: number; total: number }) => (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        openEvidenceViewer(item);
      }}
      title="Open Attachment & Evidence Viewer"
      className="inline-flex items-center gap-1.5 rounded-md border border-border bg-muted/40 hover:bg-primary/10 hover:border-primary/40 px-2 py-1 text-xs font-medium text-foreground transition-colors"
    >
      <span className="inline-flex items-center gap-1 text-sky-600 dark:text-sky-400">
        <Camera className="h-3.5 w-3.5" />
        <span className="font-mono">{evidence.photos}</span>
      </span>
      <span className="text-border">|</span>
      <span className="inline-flex items-center gap-1 text-violet-600 dark:text-violet-400">
        <Video className="h-3.5 w-3.5" />
        <span className="font-mono">{evidence.videos}</span>
      </span>
    </button>
  );

  if (loadingLookups) {
    return (
      <div className="flex h-[calc(100vh-4rem)] w-full items-center justify-center bg-background text-foreground">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
          <p className="text-sm text-muted-foreground">Loading Anomaly &amp; Finding Management...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col flex-1 h-full min-h-0 w-full min-w-0 overflow-y-auto overflow-x-hidden bg-background text-foreground">
      {/* Top Header & Primary Selectors */}
      <div className="border-b border-border bg-card/60 backdrop-blur-sm shrink-0">
        <div className="px-4 sm:px-6 py-3 flex flex-col gap-3">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div className="min-w-0">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground truncate">
                Anomaly &amp; Finding Management
              </h1>
              <p className="text-xs sm:text-sm text-muted-foreground">
                Track, filter, inspect evidence, and rectify structural anomalies and inspection findings.
              </p>
            </div>

            {/* Primary Cascading Selection: 1. Structure -> 2. Jobpack */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0">
              {/* 1. Structure List Box */}
              <div className="w-full sm:w-[220px]">
                <Label className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-1 flex items-center gap-1.5">
                  <Building2 className="h-3.5 w-3.5 text-primary" />
                  1. Structure
                </Label>
                <Select
                  value={selectedStructureId}
                  onValueChange={(val) => {
                    setSelectedStructureId(val);
                    setSelectedJobpackId("all");
                  }}
                >
                  <SelectTrigger className="h-9 bg-background border-border font-medium">
                    <SelectValue placeholder="Select Structure..." />
                  </SelectTrigger>
                  <SelectContent>
                    {structuresWithItems.length === 0 ? (
                      <SelectItem value="none" disabled>
                        No structures with anomalies or findings
                      </SelectItem>
                    ) : (
                      structuresWithItems.map((str) => {
                        const c = structureSummaryMap[String(str.id)];
                        const total = (c?.anomalies.total || 0) + (c?.findings.total || 0);
                        return (
                          <SelectItem key={`${str.type}-${str.id}`} value={String(str.id)}>
                            <div className="flex items-center justify-between gap-3 w-full">
                              <span className="truncate">{str.title}</span>
                              <span className="text-xs font-mono text-muted-foreground">
                                ({total})
                              </span>
                            </div>
                          </SelectItem>
                        );
                      })
                    )}
                  </SelectContent>
                </Select>
              </div>

              {/* 2. Jobpack List Box */}
              <div className="w-full sm:w-[230px]">
                <Label className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-1 flex items-center gap-1.5">
                  <FolderKanban className="h-3.5 w-3.5 text-primary" />
                  2. Jobpack
                </Label>
                <Select
                  value={selectedJobpackId}
                  onValueChange={setSelectedJobpackId}
                  disabled={!selectedStructureId}
                >
                  <SelectTrigger className="h-9 bg-background border-border font-medium">
                    <SelectValue placeholder="All Jobpacks" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">
                      All Jobpacks ({activeCounts.anomalies.total + activeCounts.findings.total > 0 ? jobpacksForStructure.reduce((acc, j) => acc + j.total, 0) : 0})
                    </SelectItem>
                    {jobpacksForStructure.map((jp) => (
                      <SelectItem key={jp.id} value={jp.id}>
                        {jp.name} ({jp.total})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          {/* 3. Split Summary Counts: Anomalies & Findings (Total, Open, Rectified) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Anomalies Summary */}
            <Card
              className={`border transition-all ${
                viewMode === "anomalies"
                  ? "border-rose-500/40 bg-rose-500/[0.03] dark:bg-rose-500/[0.06] shadow-xs"
                  : "border-border bg-card"
              }`}
            >
              <CardContent className="p-4">
                <div className="flex items-center justify-between mb-3">
                  <button
                    type="button"
                    onClick={() => setViewMode("anomalies")}
                    className="flex items-center gap-2 text-sm font-bold text-foreground hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
                  >
                    <span className="p-1.5 rounded-md bg-rose-500/10 text-rose-600 dark:text-rose-400">
                      <AlertTriangle className="h-4 w-4" />
                    </span>
                    Anomalies Overview
                  </button>
                  <span className="text-xs text-muted-foreground font-mono">
                    {activeCounts.anomalies.total > 0
                      ? `${Math.round(
                          (activeCounts.anomalies.rectified / activeCounts.anomalies.total) * 100
                        )}% Rectified`
                      : "0% Rectified"}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setViewMode("anomalies");
                      setStatusFilter("all");
                    }}
                    className="rounded-lg border border-border bg-background/80 p-2.5 text-left hover:border-primary/40 transition-colors"
                  >
                    <div className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">
                      Total
                    </div>
                    <div className="text-2xl font-bold font-mono text-foreground mt-0.5">
                      {activeCounts.anomalies.total}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setViewMode("anomalies");
                      setStatusFilter("open");
                    }}
                    className="rounded-lg border border-rose-500/20 bg-rose-500/5 p-2.5 text-left hover:border-rose-500/50 transition-colors"
                  >
                    <div className="text-[11px] uppercase tracking-wider text-rose-600 dark:text-rose-400 font-semibold">
                      Open
                    </div>
                    <div className="text-2xl font-bold font-mono text-rose-600 dark:text-rose-400 mt-0.5">
                      {activeCounts.anomalies.open}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setViewMode("anomalies");
                      setStatusFilter("rectified");
                    }}
                    className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-2.5 text-left hover:border-emerald-500/50 transition-colors"
                  >
                    <div className="text-[11px] uppercase tracking-wider text-emerald-600 dark:text-emerald-400 font-semibold">
                      Rectified
                    </div>
                    <div className="text-2xl font-bold font-mono text-emerald-600 dark:text-emerald-400 mt-0.5">
                      {activeCounts.anomalies.rectified}
                    </div>
                  </button>
                </div>
              </CardContent>
            </Card>

            {/* Findings Summary */}
            <Card
              className={`border transition-all ${
                viewMode === "findings"
                  ? "border-emerald-500/40 bg-emerald-500/[0.03] dark:bg-emerald-500/[0.06] shadow-xs"
                  : "border-border bg-card"
              }`}
            >
              <CardContent className="p-4">
                <div className="flex items-center justify-between mb-3">
                  <button
                    type="button"
                    onClick={() => setViewMode("findings")}
                    className="flex items-center gap-2 text-sm font-bold text-foreground hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors"
                  >
                    <span className="p-1.5 rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                      <ClipboardCheck className="h-4 w-4" />
                    </span>
                    Findings Overview
                  </button>
                  <span className="text-xs text-muted-foreground font-mono">
                    {activeCounts.findings.total > 0
                      ? `${Math.round(
                          (activeCounts.findings.rectified / activeCounts.findings.total) * 100
                        )}% Rectified`
                      : "0% Rectified"}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setViewMode("findings");
                      setStatusFilter("all");
                    }}
                    className="rounded-lg border border-border bg-background/80 p-2.5 text-left hover:border-primary/40 transition-colors"
                  >
                    <div className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">
                      Total
                    </div>
                    <div className="text-2xl font-bold font-mono text-foreground mt-0.5">
                      {activeCounts.findings.total}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setViewMode("findings");
                      setStatusFilter("open");
                    }}
                    className="rounded-lg border border-amber-500/20 bg-amber-500/5 p-2.5 text-left hover:border-amber-500/50 transition-colors"
                  >
                    <div className="text-[11px] uppercase tracking-wider text-amber-600 dark:text-amber-400 font-semibold">
                      Open
                    </div>
                    <div className="text-2xl font-bold font-mono text-amber-600 dark:text-amber-400 mt-0.5">
                      {activeCounts.findings.open}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setViewMode("findings");
                      setStatusFilter("rectified");
                    }}
                    className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-2.5 text-left hover:border-emerald-500/50 transition-colors"
                  >
                    <div className="text-[11px] uppercase tracking-wider text-emerald-600 dark:text-emerald-400 font-semibold">
                      Rectified
                    </div>
                    <div className="text-2xl font-bold font-mono text-emerald-600 dark:text-emerald-400 mt-0.5">
                      {activeCounts.findings.rectified}
                    </div>
                  </button>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>

      {/* 4. Page Tabs (Anomalies / Findings) + Toolbar (Export & View Switcher) */}
      <div className="px-4 sm:px-6 py-3 border-b border-border bg-muted/20 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="inline-flex items-center rounded-lg border border-border bg-background p-1 gap-1">
          <Button
            type="button"
            variant={viewMode === "anomalies" ? "default" : "ghost"}
            size="sm"
            onClick={() => setViewMode("anomalies")}
            className={`h-8 gap-2 font-semibold ${
              viewMode === "anomalies"
                ? "bg-rose-600 hover:bg-rose-700 text-white"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <AlertTriangle className="h-4 w-4" />
            Anomalies
            <Badge
              variant="secondary"
              className={`ml-0.5 font-mono text-[11px] ${
                viewMode === "anomalies"
                  ? "bg-white/20 text-white"
                  : "bg-muted text-muted-foreground"
              }`}
            >
              {activeCounts.anomalies.total}
            </Badge>
          </Button>
          <Button
            type="button"
            variant={viewMode === "findings" ? "default" : "ghost"}
            size="sm"
            onClick={() => setViewMode("findings")}
            className={`h-8 gap-2 font-semibold ${
              viewMode === "findings"
                ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <ClipboardCheck className="h-4 w-4" />
            Findings
            <Badge
              variant="secondary"
              className={`ml-0.5 font-mono text-[11px] ${
                viewMode === "findings"
                  ? "bg-white/20 text-white"
                  : "bg-muted text-muted-foreground"
              }`}
            >
              {activeCounts.findings.total}
            </Badge>
          </Button>
        </div>

        <div className="flex items-center gap-2">
          {/* 7. Export XLS */}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleExportXls}
            disabled={isExporting || !selectedStructureId}
            className="h-9 gap-2 bg-background border-border font-semibold"
          >
            {isExporting ? (
              <Loader2 className="h-4 w-4 animate-spin text-primary" />
            ) : (
              <FileSpreadsheet className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            )}
            Export .XLS
          </Button>

          {/* 8. View Mode Switcher: Detailed / Card / Icon */}
          <div className="inline-flex items-center rounded-lg border border-border bg-background p-1 gap-0.5">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setViewType("detailed")}
              title="Detailed Table View"
              className={`h-7 px-2.5 gap-1.5 text-xs ${
                viewType === "detailed"
                  ? "bg-primary/10 text-primary font-semibold"
                  : "text-muted-foreground"
              }`}
            >
              <List className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Detailed</span>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setViewType("card")}
              title="Card View"
              className={`h-7 px-2.5 gap-1.5 text-xs ${
                viewType === "card"
                  ? "bg-primary/10 text-primary font-semibold"
                  : "text-muted-foreground"
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Card</span>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setViewType("icon")}
              title="Compact Icon View"
              className={`h-7 px-2.5 gap-1.5 text-xs ${
                viewType === "icon"
                  ? "bg-primary/10 text-primary font-semibold"
                  : "text-muted-foreground"
              }`}
            >
              <Grid3X3 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Icon</span>
            </Button>
          </div>
        </div>
      </div>

      {/* 6. Search & Smart Filter Bar */}
      <div className="px-4 sm:px-6 py-3 border-b border-border bg-card/30 flex flex-wrap items-center gap-2.5 shrink-0">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search reference no., QID, component, code, findings..."
            value={itemSearchQuery}
            onChange={(e) => setItemSearchQuery(e.target.value)}
            className="pl-9 h-9 bg-background border-border"
          />
        </div>

        <div className="flex items-center gap-1.5 text-xs text-muted-foreground font-medium">
          <Filter className="h-3.5 w-3.5" />
          <span className="hidden md:inline">Filters:</span>
        </div>

        <Select
          value={statusFilter}
          onValueChange={(v) => setStatusFilter(v as "all" | "open" | "rectified")}
        >
          <SelectTrigger className="h-9 w-[135px] bg-background border-border text-xs">
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Status: All</SelectItem>
            <SelectItem value="open">Status: Open</SelectItem>
            <SelectItem value="rectified">Status: Rectified</SelectItem>
          </SelectContent>
        </Select>

        <Select value={priorityFilter} onValueChange={setPriorityFilter}>
          <SelectTrigger className="h-9 w-[155px] bg-background border-border text-xs">
            <SelectValue placeholder="Priority" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Priority: All</SelectItem>
            {priorities.map((p) => (
              <SelectItem key={p.lib_id} value={p.lib_desc}>
                {p.lib_desc}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={inspTypeFilter} onValueChange={setInspTypeFilter}>
          <SelectTrigger className="h-9 w-[165px] bg-background border-border text-xs">
            <SelectValue placeholder="Inspection Type" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Inspection: All</SelectItem>
            {availableInspectionTypes.map((code) => (
              <SelectItem key={code} value={code}>
                {inspectionTypeMap[code]?.name || code}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={defectCodeFilter} onValueChange={setDefectCodeFilter}>
          <SelectTrigger className="h-9 w-[160px] bg-background border-border text-xs">
            <SelectValue placeholder="Code" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Code: All</SelectItem>
            {defectCodes.map((c) => (
              <SelectItem key={c.lib_id} value={c.lib_desc}>
                {c.lib_desc}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {activeFilterCount > 0 && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={clearFilters}
            className="h-9 px-2.5 text-xs text-muted-foreground hover:text-foreground gap-1"
          >
            <X className="h-3.5 w-3.5" />
            Clear ({activeFilterCount})
          </Button>
        )}
      </div>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 p-4 sm:p-6">
        {itemsLoading && structureItems.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 gap-3">
            <Loader2 className="h-7 w-7 animate-spin text-primary" />
            <p className="text-sm text-muted-foreground">Loading records...</p>
          </div>
        ) : sortedItems.length === 0 ? (
          <Card className="border-dashed border-border bg-card/40">
            <CardContent className="py-14 text-center space-y-2">
              <p className="text-base font-medium text-foreground">
                No {viewMode === "anomalies" ? "anomalies" : "findings"} match your current selection.
              </p>
              <p className="text-sm text-muted-foreground">
                Try adjusting your Structure, Jobpack, or Smart Filter criteria.
              </p>
              {activeFilterCount > 0 && (
                <Button variant="outline" size="sm" onClick={clearFilters} className="mt-2">
                  Reset Filters
                </Button>
              )}
            </CardContent>
          </Card>
        ) : viewType === "detailed" ? (
          /* 5. Detailed List / Table View */
          <div className="w-full max-w-full rounded-lg border border-border bg-card shadow-xs overflow-auto max-h-[calc(100vh-300px)] min-h-[280px]">
            <table className="w-full table-auto text-xs">
              <thead className="bg-muted/95 backdrop-blur-sm border-b border-border sticky top-0 z-10">
                <tr>
                  {renderSortHeader("Ref No.", "reference")}
                  {renderSortHeader("QID", "qid")}
                  {renderSortHeader("SOW Report", "sowReportNo")}
                  {renderSortHeader("Comp. Spec", "component")}
                  {renderSortHeader("Insp. Type", "inspectionType")}
                  {renderSortHeader("Code", "anomalyCode")}
                  {renderSortHeader("Type", "anomalyType")}
                  {renderSortHeader("Findings", "findings")}
                  {renderSortHeader("Priority", "priority")}
                  {renderSortHeader("Status", "status")}
                  {renderSortHeader("Evidence", "evidence")}
                  <th className="px-2 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-muted-foreground whitespace-nowrap">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {sortedItems.map((item) => {
                  const f = getItemFields(item);
                  const rowKey = item.anomaly_id;
                  return (
                    <tr
                      key={rowKey}
                      onDoubleClick={() => openDetailsDialog(item)}
                      className="hover:bg-muted/40 transition-colors"
                    >
                      {/* Reference No. link -> opens Details */}
                      <td className="px-2 py-2 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openDetailsDialog(item)}
                          className="font-mono font-semibold text-primary hover:underline inline-flex items-center gap-1"
                          title="Open Details"
                        >
                          {f.refNo}
                        </button>
                      </td>

                      {/* QID link -> opens Details */}
                      <td className="px-2 py-2 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openDetailsDialog(item)}
                          className="font-mono font-medium text-sky-600 dark:text-sky-400 hover:underline inline-flex items-center gap-0.5"
                          title="Open Anomaly / Finding Details"
                        >
                          {f.qid}
                          <ExternalLink className="h-3 w-3 shrink-0" />
                        </button>
                      </td>

                      {/* SOW Report No. */}
                      <td className="px-2 py-2 whitespace-nowrap font-mono text-foreground">
                        {f.sowReportNo}
                      </td>

                      {/* Component Spec. */}
                      <td className="px-2 py-2 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openSpecDialog(f.compId)}
                          className="inline-flex items-center gap-1 font-medium text-foreground hover:text-primary bg-muted/50 hover:bg-muted px-1.5 py-0.5 rounded border border-border transition-colors"
                          title="View Component Specification"
                        >
                          <Wrench className="h-3 w-3 text-muted-foreground shrink-0" />
                          <span className="truncate max-w-[90px]">{f.compCode}</span>
                        </button>
                      </td>

                      {/* Inspection Type */}
                      <td className="px-2 py-2 text-foreground max-w-[130px]">
                        <span className="line-clamp-2" title={f.inspectionTypeLabel}>
                          {f.inspectionTypeLabel}
                        </span>
                      </td>

                      {/* Anomaly Code */}
                      <td className="px-2 py-2 font-mono text-foreground max-w-[110px]">
                        <span className="line-clamp-2" title={f.anomalyCode}>
                          {f.anomalyCode}
                        </span>
                      </td>

                      {/* Anomaly Type */}
                      <td className="px-2 py-2 text-muted-foreground max-w-[120px]">
                        <span className="line-clamp-2" title={f.anomalyType}>
                          {f.anomalyType}
                        </span>
                      </td>

                      {/* Anomaly Findings */}
                      <td className="px-2 py-2 max-w-[200px]">
                        <p className="text-foreground line-clamp-2" title={f.findingsText}>
                          {f.findingsText}
                        </p>
                      </td>

                      {/* Priority */}
                      <td className="px-2 py-2 whitespace-nowrap">
                        {renderPriorityBadge(f.priority)}
                      </td>

                      {/* Status */}
                      <td className="px-2 py-2 whitespace-nowrap">
                        {renderStatusBadge(f.isRectified)}
                      </td>

                      {/* Evidence (Photos & Videos count) */}
                      <td className="px-2 py-2 whitespace-nowrap">
                        {renderEvidenceButtons(item, f.evidence)}
                      </td>

                      {/* Action */}
                      <td className="px-2 py-2 whitespace-nowrap text-right">
                        <div className="inline-flex items-center gap-0.5">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-7 w-7 p-0 text-muted-foreground hover:text-primary"
                            title="View / Rectify Details"
                            onClick={() => openDetailsDialog(item)}
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-7 w-7 p-0 text-muted-foreground hover:text-primary"
                            title="Print Report"
                            onClick={() => handlePrintReport(item)}
                          >
                            <Printer className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-7 w-7 p-0 text-muted-foreground hover:text-violet-600 dark:hover:text-violet-400"
                            title="Historical View (across Jobpacks)"
                            onClick={() => openHistoricalView(item)}
                          >
                            <History className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : viewType === "card" ? (
          /* 8. Card View */
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {sortedItems.map((item) => {
              const f = getItemFields(item);
              const rowKey = item.anomaly_id;
              return (
                <Card
                  key={rowKey}
                  className="bg-card border-border hover:border-primary/40 transition-all shadow-xs flex flex-col justify-between"
                >
                  <CardHeader className="pb-2 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openDetailsDialog(item)}
                          className="font-mono text-sm font-bold text-primary hover:underline"
                        >
                          {f.refNo}
                        </button>
                        <button
                          type="button"
                          onClick={() => openDetailsDialog(item)}
                          className="font-mono text-xs text-sky-600 dark:text-sky-400 hover:underline inline-flex items-center gap-0.5"
                        >
                          {f.qid}
                          <ExternalLink className="h-3 w-3" />
                        </button>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {renderPriorityBadge(f.priority)}
                        {renderStatusBadge(f.isRectified)}
                      </div>
                    </div>
                    <CardTitle className="text-sm font-semibold text-foreground flex items-center justify-between gap-2">
                      <span>{f.inspectionTypeLabel}</span>
                      <span className="text-xs font-normal text-muted-foreground truncate max-w-[160px]">
                        {f.jobpackName}
                      </span>
                    </CardTitle>
                  </CardHeader>

                  <CardContent className="space-y-3 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline" className="font-mono text-[11px]">
                        SOW: {f.sowReportNo}
                      </Badge>
                      <Badge variant="outline" className="font-mono text-[11px]">
                        Code: {f.anomalyCode}
                      </Badge>
                      <Badge variant="secondary" className="text-[11px]">
                        {f.anomalyType}
                      </Badge>
                      <button
                        type="button"
                        onClick={() => openSpecDialog(f.compId)}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-primary"
                      >
                        <Wrench className="h-3 w-3" />
                        Spec: {f.compCode}
                      </button>
                    </div>

                    <p className="text-foreground/90 line-clamp-3 leading-relaxed bg-muted/30 p-2.5 rounded-md border border-border/60">
                      {f.findingsText}
                    </p>

                    <div className="pt-2 border-t border-border flex items-center justify-between gap-2">
                      {renderEvidenceButtons(item, f.evidence)}
                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-7 px-2.5 text-xs"
                          onClick={() => openDetailsDialog(item)}
                        >
                          Details
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-7 w-7 p-0 text-muted-foreground hover:text-primary"
                          onClick={() => handlePrintReport(item)}
                          title="Print Report"
                        >
                          <Printer className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-7 w-7 p-0 text-muted-foreground hover:text-violet-600 dark:hover:text-violet-400"
                          onClick={() => openHistoricalView(item)}
                          title="Historical View (across Jobpacks)"
                        >
                          <History className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        ) : (
          /* 8. Compact Icon View with brief info */
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">
            {sortedItems.map((item) => {
              const f = getItemFields(item);
              const rowKey = item.anomaly_id;
              return (
                <div
                  key={rowKey}
                  onClick={() => openDetailsDialog(item)}
                  className="group rounded-xl border border-border bg-card hover:border-primary/50 hover:shadow-sm p-3 flex flex-col items-center text-center gap-2 cursor-pointer transition-all"
                >
                  <div
                    className={`h-11 w-11 rounded-full flex items-center justify-center ${
                      f.isRectified
                        ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                        : viewMode === "anomalies"
                          ? "bg-rose-500/10 text-rose-600 dark:text-rose-400"
                          : "bg-amber-500/10 text-amber-600 dark:text-amber-400"
                    }`}
                  >
                    {f.isRectified ? (
                      <CheckCircle2 className="h-5 w-5" />
                    ) : viewMode === "anomalies" ? (
                      <AlertTriangle className="h-5 w-5" />
                    ) : (
                      <ClipboardCheck className="h-5 w-5" />
                    )}
                  </div>

                  <div className="space-y-0.5 w-full">
                    <div className="font-mono text-xs font-bold text-primary truncate group-hover:underline">
                      {f.refNo}
                    </div>
                    <div className="font-mono text-[11px] text-sky-600 dark:text-sky-400 truncate">
                      {f.qid}
                    </div>
                  </div>

                  <p className="text-[11px] text-muted-foreground line-clamp-2 min-h-[2rem]">
                    {f.findingsText}
                  </p>

                  <div className="flex flex-wrap items-center justify-center gap-1 pt-1">
                    {renderPriorityBadge(f.priority)}
                  </div>

                  <div className="w-full pt-2 border-t border-border/60 flex items-center justify-between text-[11px]">
                    <span
                      className={`font-semibold ${
                        f.isRectified
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-rose-600 dark:text-rose-400"
                      }`}
                    >
                      {f.statusLabel}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openEvidenceViewer(item);
                      }}
                      className="inline-flex items-center gap-1 text-muted-foreground hover:text-primary"
                      title="View Evidence"
                    >
                      <Paperclip className="h-3 w-3" />
                      <span className="font-mono">{f.evidence.total}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="mt-6">
          <ScrollSentinel
            hasNextPage={hasNextPage}
            isFetchingNextPage={isFetchingNextPage}
            onLoadMore={fetchNextPage}
            loadedCount={structureItems.length}
            totalItems={totalItems}
            hideWhenDone={false}
          />
        </div>
      </div>

      {/* 9. Anomaly / Finding Details & Rectification Dialog */}
      <Dialog open={isDetailOpen} onOpenChange={setIsDetailOpen}>
        <DialogContent className="bg-card text-foreground border-border max-w-3xl max-h-[88vh] overflow-y-auto">
          <DialogHeader>
            <div className="flex items-center justify-between pr-8">
              <div>
                <DialogTitle className="flex items-center gap-2 text-xl font-bold">
                  {viewMode === "anomalies" ? (
                    <AlertTriangle className="h-5 w-5 text-rose-600 dark:text-rose-400" />
                  ) : (
                    <ClipboardCheck className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
                  )}
                  {viewMode === "anomalies" ? "Anomaly Details" : "Finding Details"}
                </DialogTitle>
                <DialogDescription className="text-muted-foreground mt-0.5">
                  Review specifications, attachments, and rectify or rollback status.
                </DialogDescription>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => openHistoricalView(selectedItem)}
                  className="gap-1.5 text-xs font-semibold h-8 border-violet-500/30 text-violet-700 dark:text-violet-300 bg-violet-500/5 hover:bg-violet-500/15"
                >
                  <History className="h-3.5 w-3.5" />
                  <span>Historical View</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => handlePrintReport(selectedItem)}
                  className="gap-1.5 text-xs font-semibold h-8 border-border bg-background hover:bg-muted"
                >
                  <Printer className="h-3.5 w-3.5 text-primary" />
                  <span>Print Report</span>
                </Button>
              </div>
            </div>
          </DialogHeader>

          {selectedItem && (
            <div className="space-y-6 py-4">
              <div className="space-y-4 p-4 rounded-md border border-rose-500/20 bg-rose-500/5">
                <div className="flex items-center justify-between border-b border-rose-500/20 pb-2">
                  <div className="flex items-center gap-2 text-rose-600 dark:text-rose-400 font-bold text-sm uppercase tracking-wider">
                    <AlertTriangle className="h-4 w-4" />
                    Anomaly / Defect Details
                  </div>
                  {selectedItemComp && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => openSpecDialog(selectedItemComp.id)}
                      className="text-primary hover:underline font-mono text-xs h-6 px-2 flex items-center gap-1 select-none"
                    >
                      Component Spec ({selectedItemComp.q_id})
                      <ExternalLink className="h-3 w-3" />
                    </Button>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <Label className="text-xs uppercase text-muted-foreground font-semibold">
                      {viewMode === "findings" ? "Finding Code *" : "Anomaly Code *"}
                    </Label>
                    <select
                      value={editDefectCode}
                      onChange={(e) => setEditDefectCode(e.target.value)}
                      className="flex h-9 w-full rounded-md border border-border bg-background px-2.5 text-xs font-semibold"
                    >
                      <option value="">Select Code</option>
                      {defectCodes.map((c) => (
                        <option key={c.lib_id} value={c.lib_desc}>
                          {c.lib_desc}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs uppercase text-muted-foreground font-semibold">
                      {viewMode === "findings" ? "Finding Type" : "Anomaly Type"}
                    </Label>
                    <select
                      value={editDefectType}
                      onChange={(e) => setEditDefectType(e.target.value)}
                      className="flex h-9 w-full rounded-md border border-border bg-background px-2.5 text-xs font-semibold"
                    >
                      <option value="">Select Type</option>
                      {availableDefectTypes.map((t) => (
                        <option key={t.lib_id} value={t.lib_desc}>
                          {t.lib_desc}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <Label className="text-xs uppercase text-muted-foreground font-semibold">
                      Priority *
                    </Label>
                    <select
                      value={editPriority}
                      onChange={(e) => setEditPriority(e.target.value)}
                      className="flex h-9 w-full rounded-md border border-border bg-background px-2.5 text-xs font-semibold"
                    >
                      <option value="">Select Priority</option>
                      {priorities.map((p) => (
                        <option key={p.lib_id} value={p.lib_desc}>
                          {p.lib_desc}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs uppercase text-muted-foreground font-semibold">
                      Reference No
                    </Label>
                    <Input
                      value={selectedItem.anomaly_ref_no || ""}
                      readOnly
                      className="bg-background border-border h-9 font-mono"
                    />
                  </div>

                  <div className="space-y-1 col-span-2">
                    <Label className="text-xs uppercase text-muted-foreground font-semibold">
                      Anomaly Findings / Description
                    </Label>
                    <textarea
                      value={editDefectDescription}
                      onChange={(e) => setEditDefectDescription(e.target.value)}
                      rows={3}
                      className="flex w-full rounded-md border border-border bg-background p-2.5 text-xs text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary resize-y"
                      placeholder="Enter defect description..."
                    />
                  </div>

                  <div className="col-span-2 flex justify-between items-center pt-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => handlePrintReport(selectedItem)}
                      className="font-semibold text-xs h-8 gap-1.5 border-border bg-background hover:bg-muted"
                    >
                      <Printer className="h-3.5 w-3.5 text-primary" />
                      <span>Print Report</span>
                    </Button>
                    <Button
                      size="sm"
                      onClick={handleSaveChanges}
                      className="bg-primary text-primary-foreground hover:bg-primary/90 font-semibold text-xs h-8"
                    >
                      <Save className="h-3.5 w-3.5 mr-1" />
                      Save Changes
                    </Button>
                  </div>
                </div>
              </div>

              {(() => {
                const typeCode = selectedItem.inspection?.inspection_type_code;
                const typeInfo = inspectionTypeMap[typeCode];
                const boxTitle = typeInfo
                  ? `${typeInfo.name}${typeInfo.mode ? ` (${typeInfo.mode})` : ""}`
                  : typeCode || "Inspection Details";

                const jpId = selectedItem.inspection?.jobpack_id;
                const jobpack = jobpacks.find((jp) => String(jp.id) === String(jpId));
                const sowNo = selectedItem.inspection?.sow_report_no;
                const diveNo =
                  selectedItem.inspection?.insp_dive_jobs?.job_no ||
                  selectedItem.inspection?.insp_rov_jobs?.job_no ||
                  "N/A";
                const tapeNo =
                  selectedItem.inspection?.insp_video_tapes?.tape_no || "N/A";
                const tapeCounter = selectedItem.inspection?.tape_count_no || "N/A";
                const qid =
                  selectedItem.inspection?.structure_components?.q_id || "N/A";
                const findings =
                  selectedItem.defect_description ||
                  selectedItem.defect_category_code ||
                  "N/A";

                return (
                  <div className="p-4 rounded-md border border-border bg-muted/10 space-y-3">
                    <div className="text-sm font-bold uppercase tracking-wider text-primary border-b border-border pb-1">
                      {boxTitle}
                    </div>
                    <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                      <div className="flex justify-between border-b border-border/50 pb-1">
                        <span className="text-muted-foreground font-medium">Jobpack:</span>
                        <span className="text-foreground font-semibold truncate max-w-[160px]">
                          {jobpack?.name || "N/A"}
                        </span>
                      </div>
                      <div className="flex justify-between border-b border-border/50 pb-1">
                        <span className="text-muted-foreground font-medium">SOW Report No:</span>
                        <span className="text-foreground font-semibold">{sowNo || "N/A"}</span>
                      </div>
                      <div className="flex justify-between border-b border-border/50 pb-1">
                        <span className="text-muted-foreground font-medium">Component QID:</span>
                        <span className="text-foreground font-semibold font-mono">{qid}</span>
                      </div>
                      <div className="flex justify-between border-b border-border/50 pb-1">
                        <span className="text-muted-foreground font-medium">Dive / ROV No:</span>
                        <span className="text-foreground font-semibold">{diveNo}</span>
                      </div>
                      <div className="flex justify-between border-b border-border/50 pb-1">
                        <span className="text-muted-foreground font-medium">Tape No:</span>
                        <span className="text-foreground font-semibold">{tapeNo}</span>
                      </div>
                      <div className="flex justify-between border-b border-border/50 pb-1">
                        <span className="text-muted-foreground font-medium">Tape Counter:</span>
                        <span className="text-foreground font-semibold">{tapeCounter}</span>
                      </div>
                    </div>
                    <div className="pt-2 text-sm">
                      <span className="text-muted-foreground font-medium block pb-1">
                        Inspection Findings:
                      </span>
                      <div className="p-2.5 bg-background border border-border rounded-md text-foreground italic">
                        "{findings}"
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Attachments Section */}
              <AttachmentSection
                sourceId={selectedItem.anomaly_id}
                sourceType="anomaly"
                inspectionId={
                  selectedItem.inspection?.insp_id ||
                  selectedItem.inspection_id ||
                  selectedItem.insp_id
                }
              />

              {/* Rectification Status / Action */}
              {selectedItem.status === "CLOSED" ||
              selectedItem.status === "COMPLETED" ||
              selectedItem.is_rectified === true ? (
                <div className="p-4 rounded-md bg-emerald-500/10 border border-emerald-500/30 space-y-3">
                  <div className="text-sm font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 border-b border-emerald-500/20 pb-1 flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4" /> Rectification Details
                  </div>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                    <div className="flex justify-between border-b border-border/50 pb-1">
                      <span className="text-muted-foreground font-medium">Rectified Date:</span>
                      <span className="text-foreground font-semibold">
                        {selectedItem.rectified_date
                          ? new Date(selectedItem.rectified_date).toLocaleDateString()
                          : "N/A"}
                      </span>
                    </div>
                    <div className="flex justify-between border-b border-border/50 pb-1">
                      <span className="text-muted-foreground font-medium">Evaluated By:</span>
                      <span className="text-foreground font-semibold">
                        {selectedItem.reviewed_by || "N/A"}
                      </span>
                    </div>
                    <div className="flex justify-between border-b border-border/50 pb-1 md:col-span-2">
                      <span className="text-muted-foreground font-medium">Approved By:</span>
                      <span className="text-foreground font-semibold">
                        {selectedItem.approved_by || "N/A"}
                      </span>
                    </div>
                  </div>
                  {selectedItem.follow_up_notes && (
                    <div className="pt-2 text-sm">
                      <span className="text-muted-foreground font-medium block pb-1">
                        Resolution Notes:
                      </span>
                      <div className="p-2 bg-background border border-border rounded-md text-foreground italic">
                        "{selectedItem.follow_up_notes}"
                      </div>
                    </div>
                  )}
                  <div className="flex justify-end pt-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={handleRollbackRectify}
                      disabled={isRectifying}
                      className="border-destructive/30 hover:bg-destructive/10 text-destructive font-semibold text-xs h-8"
                    >
                      {isRectifying ? (
                        <Loader2 className="h-4 w-4 animate-spin mr-2" />
                      ) : (
                        <RotateCcw className="h-3.5 w-3.5 mr-1" />
                      )}
                      Rollback Rectification
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="p-4 rounded-md bg-muted/20 border border-border space-y-4">
                  <h3 className="text-sm font-semibold text-foreground">Action: Rectify</h3>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="rect-date">Rectified Date</Label>
                      <Input
                        id="rect-date"
                        type="date"
                        value={rectifiedDate}
                        onChange={(e) => setRectifiedDate(e.target.value)}
                        className="bg-background border-border text-xs"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="eval-by">Evaluated By</Label>
                      <Input
                        id="eval-by"
                        placeholder="Name of evaluator..."
                        value={evaluatedBy}
                        onChange={(e) => setEvaluatedBy(e.target.value)}
                        className="bg-background border-border text-xs"
                      />
                    </div>
                    <div className="space-y-2 md:col-span-2">
                      <Label htmlFor="app-by">Approved By</Label>
                      <Input
                        id="app-by"
                        placeholder="Name of approver..."
                        value={approvedBy}
                        onChange={(e) => setApprovedBy(e.target.value)}
                        className="bg-background border-border text-xs"
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="rect-notes">Notes / Resolution</Label>
                    <Input
                      id="rect-notes"
                      placeholder="Enter rectification details..."
                      value={rectificationNotes}
                      onChange={(e) => setRectificationNotes(e.target.value)}
                      className="bg-background border-border text-xs"
                    />
                  </div>
                  <Button
                    className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                    onClick={handleRectify}
                    disabled={isRectifying}
                  >
                    {isRectifying ? (
                      <Loader2 className="h-4 w-4 animate-spin mr-2" />
                    ) : (
                      <CheckCircle2 className="mr-2 h-4 w-4" />
                    )}
                    Mark as Rectified (CLOSED)
                  </Button>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Evidence / Attachment Viewer Dialog */}
      <EvidenceViewerDialog
        open={isEvidenceOpen}
        onOpenChange={setIsEvidenceOpen}
        item={evidenceViewerItem}
        viewMode={evidenceViewerMode}
        qid={evidenceViewerItem ? getItemFields(evidenceViewerItem).qid : undefined}
      />

      {/* Historical View Dialog (cross-campaign tracking by QID) */}
      <HistoricalViewDialog
        open={isHistoryOpen}
        onOpenChange={setIsHistoryOpen}
        currentItem={historyItem}
        structureId={selectedStructureId}
        jobpacks={jobpacks}
        inspectionTypeMap={inspectionTypeMap}
        priorityColors={priorityColors}
        onOpenEvidence={(item, cat) => openEvidenceViewer(item, cat)}
        onPrintReport={(item) => handlePrintReport(item)}
      />

      {/* Component Spec Dialog */}
      <ComponentSpecDialog
        open={isSpecOpen}
        onOpenChange={setIsSpecOpen}
        component={selectedCompForSpec as any}
        mode="view"
      />

      {/* Report Preview Dialog */}
      <ReportPreviewDialog
        open={previewOpen}
        onOpenChange={setPreviewOpen}
        title={
          viewMode === "findings" || previewItem?.record_category === "FINDING"
            ? "Findings Report Preview"
            : "Anomaly Report Preview"
        }
        fileName={`${
          viewMode === "findings" || previewItem?.record_category === "FINDING"
            ? "Finding"
            : "Anomaly"
        }_Report_${
          previewItem
            ? previewItem.anomaly_ref_no || `INSP-${previewItem.insp_id || "Draft"}`
            : "Draft"
        }`}
        generateReport={generateReportBlob}
      />
    </div>
  );
}
