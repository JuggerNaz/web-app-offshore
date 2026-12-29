"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import useSWR from "swr";
import { format } from "date-fns";
import { toast } from "sonner";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Box,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  Compass,
  Database,
  Download,
  FileBarChart2,
  FileText,
  Film,
  Filter,
  Folder,
  FolderArchive,
  Grid,
  Image as ImageIcon,
  Layers,
  List,
  Loader2,
  Paperclip,
  Plus,
  Printer,
  Radio,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";

import { cn } from "@/lib/utils";
import { fetcher } from "@/utils/utils";
import { formatBytes } from "@/utils/storage";
import { useAttachmentStore } from "@/stores/attachment-store";
import { useAttachmentRealtime } from "@/hooks/use-attachment-realtime";
import { refreshAttachmentCaches } from "@/utils/attachment-sync";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { DeleteConfirmDialog } from "@/components/dialogs/delete-confirm-dialog";

import { StructureDropdown } from "./structure-dropdown";
import { FileSummaryCards } from "./file-summary-cards";
import { AttachmentActionMenu } from "./attachment-item-menu";
import {
  FilePreviewModal,
  LiveReportPreviewModal,
} from "./file-preview-modal";
import {
  downloadBulkZip,
  downloadSingleFile,
  getDisplayDate,
  resolveActualFileName,
  resolveFileDownloadUrl,
  SORT_OPTIONS,
  type CategoryTab,
  type HubAttachmentItem,
  type JobpackSummary,
  type LiveJobpackReport,
  type PlatformOption,
  type SortOption,
  type SourceGroupFilter,
  type ViewMode,
} from "./types";

const CATEGORY_TABS: { key: CategoryTab; label: string; icon: any }[] = [
  { key: "ALL", label: "All Files", icon: FolderArchive },
  { key: "REPORT", label: "Reports", icon: FileBarChart2 },
  { key: "PHOTO", label: "Photos", icon: ImageIcon },
  { key: "VIDEO", label: "Videos", icon: Film },
  { key: "DRAWING", label: "Drawings", icon: Compass },
  { key: "DOCUMENT", label: "Documents", icon: FileText },
];

const SOURCE_GROUP_OPTIONS: { key: SourceGroupFilter; label: string; icon: any }[] = [
  { key: "ALL", label: "All Groups", icon: Layers },
  { key: "inspection", label: "Inspection Attachments", icon: ClipboardList },
  { key: "platform", label: "Platform Files", icon: Paperclip },
  { key: "component", label: "Component Files", icon: Box },
];

function getCategoryStyle(category: HubAttachmentItem["category"]) {
  switch (category) {
    case "REPORT":
      return {
        bg: "bg-emerald-50 dark:bg-emerald-950/40",
        text: "text-emerald-700 dark:text-emerald-300",
        border: "border-emerald-200 dark:border-emerald-800/60",
        icon: FileBarChart2,
      };
    case "PHOTO":
      return {
        bg: "bg-blue-50 dark:bg-blue-950/40",
        text: "text-blue-700 dark:text-blue-300",
        border: "border-blue-200 dark:border-blue-800/60",
        icon: ImageIcon,
      };
    case "VIDEO":
      return {
        bg: "bg-violet-50 dark:bg-violet-950/40",
        text: "text-violet-700 dark:text-violet-300",
        border: "border-violet-200 dark:border-violet-800/60",
        icon: Film,
      };
    case "DRAWING":
      return {
        bg: "bg-amber-50 dark:bg-amber-950/40",
        text: "text-amber-700 dark:text-amber-300",
        border: "border-amber-200 dark:border-amber-800/60",
        icon: Compass,
      };
    default:
      return {
        bg: "bg-sky-50 dark:bg-sky-950/40",
        text: "text-sky-700 dark:text-sky-300",
        border: "border-sky-200 dark:border-sky-800/60",
        icon: FileText,
      };
  }
}

export function AttachmentHub() {
  const { openSlideOver, setSelectedPlatformId } = useAttachmentStore();

  // Structure selection: "all" or numeric plat_id
  const [selectedStructure, setSelectedStructure] = useState<"all" | number>("all");
  const [selectedJobpack, setSelectedJobpack] = useState<string>("ALL");
  const [activeCategory, setActiveCategory] = useState<CategoryTab>("ALL");
  const [sourceGroup, setSourceGroup] = useState<SourceGroupFilter>("ALL");
  const [originFilter, setOriginFilter] = useState<"ALL" | "STORED" | "LIVE">("ALL");

  // Search, Filters & Sort
  const [searchQuery, setSearchQuery] = useState("");
  const [taskFilter, setTaskFilter] = useState<string>("ALL");
  const [dateFrom, setDateFrom] = useState<string>("");
  const [dateTo, setDateTo] = useState<string>("");
  const [sortBy, setSortBy] = useState<SortOption>("date_desc");
  const [viewMode, setViewMode] = useState<ViewMode>("list");
  const [groupMode, setGroupMode] = useState<"jobpack" | "component" | "flat">("jobpack");
  const [showFiltersPanel, setShowFiltersPanel] = useState<boolean>(false);

  // Selection for Bulk ZIP download
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [zipProgress, setZipProgress] = useState<{
    active: boolean;
    completed: number;
    total: number;
    currentName: string;
  } | null>(null);

  // Preview Modal
  const [previewItem, setPreviewItem] = useState<HubAttachmentItem | null>(null);
  const [failedThumbIds, setFailedThumbIds] = useState<Record<string, boolean>>({});

  // Delete confirmation
  const [itemToDelete, setItemToDelete] = useState<HubAttachmentItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Live Anomaly Report Modal
  const [liveModalOpen, setLiveModalOpen] = useState(false);
  const [activeLiveReport, setActiveLiveReport] = useState<LiveJobpackReport | null>(null);
  const [livePdfBlobUrl, setLivePdfBlobUrl] = useState<string | null>(null);
  const [isGeneratingLive, setIsGeneratingLive] = useState(false);
  const [liveReportError, setLiveReportError] = useState<string | null>(null);

  // Last sync indicator
  const [isManualSyncing, setIsManualSyncing] = useState(false);

  // Persist viewMode preference
  useEffect(() => {
    try {
      const saved = localStorage.getItem("nq-attachment-view-mode");
      if (saved === "list" || saved === "grid") setViewMode(saved);
    } catch {
      // ignore
    }
  }, []);

  const handleSetViewMode = (mode: ViewMode) => {
    setViewMode(mode);
    try {
      localStorage.setItem("nq-attachment-view-mode", mode);
    } catch {
      // ignore
    }
  };

  // Pre-select structure from URL query param (?platformId= or ?structure_id=)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const rawPlatId = params.get("platformId") || params.get("structure_id") || params.get("id");
    if (rawPlatId && !isNaN(Number(rawPlatId))) {
      const idNum = Number(rawPlatId);
      setSelectedStructure(idNum);
      setSelectedPlatformId(idNum);
    }
  }, [setSelectedPlatformId]);

  // Fetch platforms & field descriptions & counts
  const { data: platformsData, isLoading: isLoadingPlatforms } = useSWR(
    "/api/platform?pageSize=1000",
    fetcher
  );
  const { data: fieldsData } = useSWR("/api/library/fields-stats", fetcher);
  const { data: countsData, mutate: mutateCounts } = useSWR("/api/attachment/counts", fetcher);

  const platforms: PlatformOption[] = useMemo(
    () => platformsData?.data || [],
    [platformsData]
  );
  const platformCounts: Record<number, number> = useMemo(
    () => countsData?.counts || {},
    [countsData]
  );

  const fieldDescriptionMap = useMemo(() => {
    const map = new Map<string, string>();
    (fieldsData?.data || []).forEach((f: any) => {
      const desc = f.lib_desc || f.lib_name || f.description;
      if (f.lib_id && desc) {
        const rawId = String(f.lib_id).trim();
        const cleanDesc = String(desc).trim().replace(/\.+$/, "").trim();
        map.set(rawId, cleanDesc);
        map.set(rawId.toLowerCase(), cleanDesc);
        map.set(rawId.replace(/\.+$/, "").toLowerCase(), cleanDesc);
      }
    });
    return map;
  }, [fieldsData]);

  const getFieldName = useCallback(
    (p: PlatformOption): string => {
      const raw = p.pfield ? String(p.pfield).trim() : "";
      const fn = p.field_name ? String(p.field_name).trim() : "";
      if (raw) {
        const hit =
          fieldDescriptionMap.get(raw) ||
          fieldDescriptionMap.get(raw.toLowerCase()) ||
          fieldDescriptionMap.get(raw.replace(/\.+$/, "").toLowerCase());
        if (hit) return hit;
      }
      if (fn && fn !== raw) return fn.replace(/\.+$/, "").trim();
      if (raw) return raw.replace(/\.+$/, "").trim();
      return "Unassigned Field";
    },
    [fieldDescriptionMap]
  );

  // Fetch unified Attachment Hub feed (non-duplicating references + live anomaly reports)
  const hubUrl = `/api/attachment/hub?structure_id=${
    selectedStructure === "all" ? "all" : selectedStructure
  }`;
  const {
    data: hubData,
    isLoading: isLoadingHub,
    isValidating: isValidatingHub,
    mutate: mutateHub,
  } = useSWR(hubUrl, fetcher, {
    revalidateOnFocus: true,
    keepPreviousData: true,
  });

  // Real-time cross-device synchronization (Inspection, Anomaly, Reporting, Recording)
  const handleRealtimeChange = useCallback(() => {
    refreshAttachmentCaches();
    mutateHub();
    mutateCounts();
  }, [mutateHub, mutateCounts]);
  useAttachmentRealtime(handleRealtimeChange, true);

  const handleManualSync = async () => {
    setIsManualSyncing(true);
    try {
      await Promise.all([refreshAttachmentCaches(), mutateHub(), mutateCounts()]);
      toast.success("Synchronized latest files from all NQ-Offshore devices");
    } finally {
      setIsManualSyncing(false);
    }
  };

  const allItems: HubAttachmentItem[] = useMemo(() => hubData?.items || [], [hubData]);
  const allLiveReports: LiveJobpackReport[] = useMemo(
    () => hubData?.liveReports || [],
    [hubData]
  );
  const availableJobpacks: JobpackSummary[] = useMemo(
    () => hubData?.jobpacks || [],
    [hubData]
  );
  const availableTasks: string[] = useMemo(
    () => hubData?.inspectionTasks || [],
    [hubData]
  );
  const syncedAt: string | null = hubData?.syncedAt || null;

  // Reset selections & sub-filters when switching structure
  const handleStructureChange = (val: "all" | number) => {
    setSelectedStructure(val);
    setSelectedPlatformId(val === "all" ? null : val);
    setSelectedJobpack("ALL");
    setTaskFilter("ALL");
    setSelectedIds(new Set());
  };

  // Scope items by selected Jobpack (for File Summary Dashboard counts!)
  // Platform-level attachments always remain visible since they are not tied to a specific jobpack.
  const jobpackScopedItems = useMemo(() => {
    if (selectedJobpack === "ALL") return allItems;
    return allItems.filter(
      (it) =>
        it.source_group === "platform" ||
        (it.jobpack_name || "Unassigned Jobpack") === selectedJobpack
    );
  }, [allItems, selectedJobpack]);

  const scopedLiveReports = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allLiveReports.filter((lr) => {
      if (selectedJobpack !== "ALL" && lr.jobpack_name !== selectedJobpack) {
        return false;
      }
      if (q) {
        const hit =
          lr.title.toLowerCase().includes(q) ||
          lr.jobpack_name.toLowerCase().includes(q) ||
          lr.structure_name.toLowerCase().includes(q) ||
          lr.anomaly_refs.some((ref) => ref.toLowerCase().includes(q)) ||
          lr.sow_report_nos.some((sow) => sow.toLowerCase().includes(q));
        if (!hit) return false;
      }
      return true;
    });
  }, [allLiveReports, selectedJobpack, searchQuery]);

  // Summary counts based on selected Structure + Jobpack (includes inline LIVE anomaly reports under Reports & Total!)
  const summaryCounts = useMemo(() => {
    const counts = {
      total: jobpackScopedItems.length,
      reports: 0,
      photos: 0,
      videos: 0,
      drawings: 0,
      documents: 0,
    };
    jobpackScopedItems.forEach((it) => {
      if (it.category === "REPORT") counts.reports += 1;
      else if (it.category === "PHOTO") counts.photos += 1;
      else if (it.category === "VIDEO") counts.videos += 1;
      else if (it.category === "DRAWING") counts.drawings += 1;
      else counts.documents += 1;
    });
    return counts;
  }, [jobpackScopedItems]);

  const liveReportItemCount = useMemo(
    () => jobpackScopedItems.filter((it) => it.is_live_report).length,
    [jobpackScopedItems]
  );

  const storedItemCount = useMemo(
    () => jobpackScopedItems.filter((it) => !it.is_live_report).length,
    [jobpackScopedItems]
  );

  // Full filtered + sorted list
  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const fromTime = dateFrom ? new Date(dateFrom).setHours(0, 0, 0, 0) : null;
    const toTime = dateTo ? new Date(dateTo).setHours(23, 59, 59, 999) : null;

    const list = jobpackScopedItems.filter((it) => {
      if (originFilter === "LIVE" && !it.is_live_report) return false;
      if (originFilter === "STORED" && it.is_live_report) return false;
      if (activeCategory !== "ALL" && it.category !== activeCategory) return false;
      if (sourceGroup === "component") {
        // Show direct component files AND live anomaly reports linked to a component QID
        if (
          it.source_group !== "component" &&
          !(it.is_live_report && it.component_q_id)
        ) {
          return false;
        }
      } else if (sourceGroup !== "ALL" && it.source_group !== sourceGroup) {
        return false;
      }

      if (taskFilter !== "ALL") {
        const task = it.inspection_type_name || it.inspection_type_code || "";
        if (task !== taskFilter) return false;
      }

      if (fromTime || toTime) {
        const dStr = getDisplayDate(it);
        if (!dStr) return false;
        const t = new Date(dStr).getTime();
        if (fromTime && t < fromTime) return false;
        if (toTime && t > toTime) return false;
      }

      if (q) {
        const haystack = [
          it.name,
          it.title,
          it.description,
          it.meta?.original_file_name,
          it.component_q_id,
          it.component_code,
          it.component_description,
          it.inspection_type_name,
          it.inspection_type_code,
          it.jobpack_name,
          it.structure_name,
          it.field_name,
          it.anomaly_ref_no,
          it.sow_report_no,
          it.device_source,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      return true;
    });

    const compare = (a: HubAttachmentItem, b: HubAttachmentItem): number => {
      switch (sortBy) {
        case "filename_asc":
          return resolveActualFileName(a).localeCompare(
            resolveActualFileName(b),
            undefined,
            { numeric: true, sensitivity: "base" }
          );
        case "filename_desc":
          return resolveActualFileName(b).localeCompare(
            resolveActualFileName(a),
            undefined,
            { numeric: true, sensitivity: "base" }
          );
        case "date_asc": {
          const ta = getDisplayDate(a) ? new Date(getDisplayDate(a)!).getTime() : 0;
          const tb = getDisplayDate(b) ? new Date(getDisplayDate(b)!).getTime() : 0;
          return ta - tb;
        }
        case "file_type":
          return (a.file_ext || a.category).localeCompare(
            b.file_ext || b.category,
            undefined,
            { sensitivity: "base" }
          );
        case "structure_asc":
          return (a.structure_name || "zzz").localeCompare(
            b.structure_name || "zzz",
            undefined,
            { numeric: true, sensitivity: "base" }
          );
        case "structure_desc":
          return (b.structure_name || "").localeCompare(
            a.structure_name || "",
            undefined,
            { numeric: true, sensitivity: "base" }
          );
        case "jobpack": {
          const jp = (a.jobpack_name || "zzz").localeCompare(
            b.jobpack_name || "zzz",
            undefined,
            { numeric: true, sensitivity: "base" }
          );
          if (jp !== 0) return jp;
          return (a.sow_report_no || "zzz").localeCompare(
            b.sow_report_no || "zzz",
            undefined,
            { numeric: true, sensitivity: "base" }
          );
        }
        case "jobpack_desc": {
          const jp = (b.jobpack_name || "").localeCompare(
            a.jobpack_name || "",
            undefined,
            { numeric: true, sensitivity: "base" }
          );
          if (jp !== 0) return jp;
          return (b.sow_report_no || "").localeCompare(
            a.sow_report_no || "",
            undefined,
            { numeric: true, sensitivity: "base" }
          );
        }
        case "inspection_task": {
          const task = (a.inspection_type_name || "zzz").localeCompare(
            b.inspection_type_name || "zzz",
            undefined,
            { sensitivity: "base" }
          );
          if (task !== 0) return task;
          return (a.anomaly_ref_no || "zzz").localeCompare(
            b.anomaly_ref_no || "zzz",
            undefined,
            { numeric: true, sensitivity: "base" }
          );
        }
        case "inspection_task_desc": {
          const task = (b.inspection_type_name || "").localeCompare(
            a.inspection_type_name || "",
            undefined,
            { sensitivity: "base" }
          );
          if (task !== 0) return task;
          return (b.anomaly_ref_no || "").localeCompare(
            a.anomaly_ref_no || "",
            undefined,
            { numeric: true, sensitivity: "base" }
          );
        }
        case "component_code":
          return (a.component_code || "zzz").localeCompare(
            b.component_code || "zzz",
            undefined,
            { numeric: true, sensitivity: "base" }
          );
        case "qid":
          return (a.component_q_id || "zzz").localeCompare(
            b.component_q_id || "zzz",
            undefined,
            { numeric: true, sensitivity: "base" }
          );
        case "qid_desc":
          return (b.component_q_id || "").localeCompare(
            a.component_q_id || "",
            undefined,
            { numeric: true, sensitivity: "base" }
          );
        case "source_asc":
          return (a.device_source || "zzz").localeCompare(
            b.device_source || "zzz",
            undefined,
            { sensitivity: "base" }
          );
        case "source_desc":
          return (b.device_source || "").localeCompare(
            a.device_source || "",
            undefined,
            { sensitivity: "base" }
          );
        case "date_desc":
        default: {
          const ta = getDisplayDate(a) ? new Date(getDisplayDate(a)!).getTime() : 0;
          const tb = getDisplayDate(b) ? new Date(getDisplayDate(b)!).getTime() : 0;
          return tb - ta;
        }
      }
    };

    return [...list].sort(compare);
  }, [
    jobpackScopedItems,
    activeCategory,
    originFilter,
    sourceGroup,
    taskFilter,
    dateFrom,
    dateTo,
    searchQuery,
    sortBy,
  ]);

  // Grouped structure: Jobpack -> Group -> Items
  const groupedSections = useMemo(() => {
    const groups = new Map<
      string,
      {
        key: string;
        jobpackId: number | null;
        jobpackName: string;
        structureId: number | null;
        structureName: string | null;
        groupLabel: string;
        items: HubAttachmentItem[];
        anomalyRefs: string[];
        liveReport: LiveJobpackReport | null;
        anomalyItems: HubAttachmentItem[];
      }
    >();

    filteredItems.forEach((it) => {
      const jpName =
        it.jobpack_name ||
        (it.source_group === "platform"
          ? "Platform Level"
          : it.source_group === "component"
          ? "Component Level"
          : "Unassigned Jobpack");
      const groupLabel =
        it.source_group === "platform"
          ? "Platform Files"
          : it.source_group === "component"
          ? "Component Files"
          : it.discipline || "Inspection Attachments";
      const key = `${jpName}__${groupLabel}`;

      if (!groups.has(key)) {
        const matchedReport =
          allLiveReports.find(
            (lr) =>
              lr.jobpack_name === jpName &&
              (selectedStructure === "all" || lr.structure_id === selectedStructure)
          ) || null;
        groups.set(key, {
          key,
          jobpackId: it.jobpack_id,
          jobpackName: jpName,
          structureId: it.structure_id,
          structureName: selectedStructure === "all" ? it.structure_name : null,
          groupLabel,
          items: [],
          anomalyRefs: [],
          liveReport: matchedReport,
          anomalyItems: [],
        });
      }
      const g = groups.get(key)!;
      g.items.push(it);
      if (it.anomaly_ref_no && !g.anomalyRefs.includes(it.anomaly_ref_no)) {
        g.anomalyRefs.push(it.anomaly_ref_no);
      }
      if (it.has_anomaly || it.anomaly_id) {
        g.anomalyItems.push(it);
      }
    });

    return Array.from(groups.values());
  }, [filteredItems, selectedStructure, allLiveReports]);

  // Grouped by Component QID: QIDs WITH attachments shown first by default!
  const componentGroups = useMemo(() => {
    const groups = new Map<
      string,
      {
        key: string;
        qid: string;
        hasQid: boolean;
        code: string | null;
        description: string | null;
        structureId: number | null;
        structureName: string | null;
        items: HubAttachmentItem[];
        photoCount: number;
        videoCount: number;
        reportCount: number;
        drawingCount: number;
        docCount: number;
        anomalyRefs: string[];
        anomalyIds: number[];
        firstAnomalyItem: HubAttachmentItem | null;
        firstJobpackId: number | null;
        firstJobpackName: string | null;
      }
    >();

    filteredItems.forEach((it) => {
      const hasQid = Boolean(it.component_q_id && it.component_q_id.trim());
      const qid = hasQid ? it.component_q_id!.trim() : "Unassigned / No QID";
      const key = `${hasQid ? "Q" : "Z"}__${qid.toUpperCase()}`;

      if (!groups.has(key)) {
        groups.set(key, {
          key,
          qid,
          hasQid,
          code: it.component_code || null,
          description: it.component_description || null,
          structureId: it.structure_id,
          structureName: it.structure_name,
          items: [],
          photoCount: 0,
          videoCount: 0,
          reportCount: 0,
          drawingCount: 0,
          docCount: 0,
          anomalyRefs: [],
          anomalyIds: [],
          firstAnomalyItem: null,
          firstJobpackId: it.jobpack_id,
          firstJobpackName: it.jobpack_name,
        });
      }

      const g = groups.get(key)!;
      g.items.push(it);
      if (it.category === "PHOTO") g.photoCount += 1;
      else if (it.category === "VIDEO") g.videoCount += 1;
      else if (it.category === "REPORT") g.reportCount += 1;
      else if (it.category === "DRAWING") g.drawingCount += 1;
      else g.docCount += 1;

      if (it.anomaly_ref_no && !g.anomalyRefs.includes(it.anomaly_ref_no)) {
        g.anomalyRefs.push(it.anomaly_ref_no);
      }
      if (it.anomaly_id && !g.anomalyIds.includes(it.anomaly_id)) {
        g.anomalyIds.push(it.anomaly_id);
      }
      if (!g.firstAnomalyItem && (it.anomaly_id || it.has_anomaly)) {
        g.firstAnomalyItem = it;
      }
      if (!g.code && it.component_code) g.code = it.component_code;
      if (!g.description && it.component_description) g.description = it.component_description;
    });

    // Show attached QIDs first (sorted by attachment count desc, then QID natural asc)
    return Array.from(groups.values()).sort((a, b) => {
      if (a.hasQid !== b.hasQid) return a.hasQid ? -1 : 1;
      if (b.items.length !== a.items.length) return b.items.length - a.items.length;
      return a.qid.localeCompare(b.qid, undefined, { numeric: true, sensitivity: "base" });
    });
  }, [filteredItems]);

  // Selection helpers (skip live report rows which are not stored files)
  const selectableItems = useMemo(
    () => filteredItems.filter((it) => !it.is_live_report),
    [filteredItems]
  );

  const toggleSelect = (id: string | number) => {
    const key = String(id);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const allVisibleSelected =
    selectableItems.length > 0 &&
    selectableItems.every((it) => selectedIds.has(String(it.id)));

  const toggleSelectAllVisible = () => {
    if (allVisibleSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(selectableItems.map((it) => String(it.id))));
    }
  };

  const selectedItemsList = useMemo(
    () => selectableItems.filter((it) => selectedIds.has(String(it.id))),
    [selectableItems, selectedIds]
  );

  // Unified view handler: LIVE reports open single-anomaly live preview; stored files open FilePreviewModal
  const handleViewItem = (item: HubAttachmentItem) => {
    if (item.is_live_report) {
      handlePrintLiveForItem(item);
    } else {
      setPreviewItem(item);
    }
  };

  // Actions
  const handleDownloadOne = async (item: HubAttachmentItem) => {
    const name = resolveActualFileName(item);
    try {
      toast.info(`Downloading "${name}"...`);
      await downloadSingleFile(item);
      toast.success(`Downloaded "${name}"`);
    } catch (err: any) {
      toast.error(err?.message || "Failed to download file");
    }
  };

  const handleBulkZipDownload = async () => {
    if (selectedItemsList.length === 0) return;
    const label =
      selectedStructure === "all"
        ? "All_Structures"
        : platforms.find((p) => p.plat_id === selectedStructure)?.title || "Structure";
    const zipName = `NQ_Attachments_${label.replace(/[^\w-]+/g, "_")}_${format(
      new Date(),
      "yyyyMMdd_HHmm"
    )}.zip`;

    setZipProgress({
      active: true,
      completed: 0,
      total: selectedItemsList.length,
      currentName: "Preparing ZIP...",
    });

    try {
      const { succeeded, failed } = await downloadBulkZip(
        selectedItemsList,
        zipName,
        (completed, total, currentName) => {
          setZipProgress({ active: true, completed, total, currentName });
        }
      );
      if (succeeded > 0) {
        toast.success(
          `Downloaded ${succeeded} file${succeeded > 1 ? "s" : ""} as ZIP${
            failed > 0 ? ` (${failed} failed)` : ""
          }`
        );
      } else {
        toast.error("Could not download selected files into ZIP.");
      }
    } catch (err: any) {
      toast.error(err?.message || "Bulk ZIP download failed");
    } finally {
      setZipProgress(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!itemToDelete) return;
    setIsDeleting(true);
    try {
      const res = await fetch(
        `/api/attachment?id=${encodeURIComponent(String(itemToDelete.id))}`,
        { method: "DELETE" }
      );
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        throw new Error(json.error || "Failed to delete attachment");
      }
      toast.success("Attachment deleted");
      setItemToDelete(null);
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(String(itemToDelete.id));
        return next;
      });
      await Promise.all([refreshAttachmentCaches(), mutateHub()]);
    } catch (err: any) {
      toast.error(err?.message || "Failed to delete attachment");
    } finally {
      setIsDeleting(false);
    }
  };

  const handleEdit = (item: HubAttachmentItem) => {
    openSlideOver(item as any);
  };

  // Generate LIVE Anomaly Report (NEVER saves duplicate to storage)
  const generateAndOpenLiveReport = async (report: LiveJobpackReport) => {
    setActiveLiveReport(report);
    setLiveModalOpen(true);
    setIsGeneratingLive(true);
    setLiveReportError(null);
    if (livePdfBlobUrl) {
      URL.revokeObjectURL(livePdfBlobUrl);
      setLivePdfBlobUrl(null);
    }

    try {
      const { getReportHeaderData } = await import("@/utils/company-settings");
      const { generateDefectAnomalyReport } = await import(
        "@/utils/report-generators/defect-anomaly-report"
      );

      const settings = await getReportHeaderData();
      const config: any = {
        reportNoPrefix: "ANOM",
        reportYear: String(new Date().getFullYear()),
        preparedBy: { name: "Live System", date: format(new Date(), "dd/MM/yyyy") },
        showContractorLogo: true,
        showPageNumbers: true,
        returnBlob: true,
        structureId: report.structure_id || undefined,
        jobPackId: report.jobpack_id || undefined,
      };
      if (report.anomaly_id) {
        config.anomalyId = report.anomaly_id;
      } else if (report.inspection_id) {
        config.inspectionId = report.inspection_id;
      }

      const blob = await generateDefectAnomalyReport(
        { id: report.jobpack_id || "0", name: report.jobpack_name },
        { id: report.structure_id || "0", str_name: report.structure_name },
        "ALL",
        {
          company_name: settings.companyName,
          logo_url: settings.companyLogo || undefined,
          departmentName: settings.departmentName,
        } as any,
        config
      );

      if (!blob || !(blob instanceof Blob)) {
        throw new Error("No anomaly records returned for the selected jobpack.");
      }

      const url = URL.createObjectURL(blob);
      setLivePdfBlobUrl(url);
    } catch (err: any) {
      console.error("Failed to generate live anomaly report:", err);
      setLiveReportError(
        err?.message || "Failed to generate live anomaly report PDF."
      );
    } finally {
      setIsGeneratingLive(false);
    }
  };

  const handlePrintLiveForItem = (item: HubAttachmentItem) => {
    if (!item.anomaly_id && !item.inspection_id && !item.jobpack_id) return;
    generateAndOpenLiveReport({
      id: `live-anom-single-${item.anomaly_id || item.inspection_id || item.id}`,
      origin: "LIVE",
      report_type: item.anomaly_id ? "SINGLE_ANOMALY" : "JOBPACK_ANOMALY",
      title: `Live Anomaly Report — ${
        item.anomaly_ref_no ||
        (item.anomaly_id
          ? `Anomaly #${item.anomaly_id}`
          : item.component_q_id || item.jobpack_name || "Inspection")
      }`,
      description: `Live report generated directly from database for ${item.structure_name || "Structure"}.`,
      jobpack_id: item.jobpack_id,
      jobpack_name: item.jobpack_name || "Jobpack",
      structure_id: item.structure_id,
      structure_name: item.structure_name || "Structure",
      field_name: item.field_name,
      anomaly_count: 1,
      open_count: item.anomaly_status === "CLOSED" ? 0 : 1,
      rectified_count: item.anomaly_status === "CLOSED" ? 1 : 0,
      anomaly_refs: item.anomaly_ref_no ? [item.anomaly_ref_no] : [],
      latest_date: item.inspection_date,
      sow_report_nos: item.sow_report_no ? [item.sow_report_no] : [],
      anomaly_id: item.anomaly_id,
      anomaly_ref_no: item.anomaly_ref_no,
      component_q_id: item.component_q_id,
      inspection_id: item.inspection_id,
    });
  };

  const hasActiveFilters =
    searchQuery.trim() !== "" ||
    taskFilter !== "ALL" ||
    dateFrom !== "" ||
    dateTo !== "" ||
    sourceGroup !== "ALL" ||
    originFilter !== "ALL" ||
    selectedJobpack !== "ALL";

  const clearFilters = () => {
    setSearchQuery("");
    setTaskFilter("ALL");
    setDateFrom("");
    setDateTo("");
    setSourceGroup("ALL");
    setOriginFilter("ALL");
    setSelectedJobpack("ALL");
  };

  const primaryLiveReport = scopedLiveReports[0] || null;

  return (
    <div className="flex flex-col gap-5 p-5 md:p-6 max-w-[1680px] mx-auto w-full pb-24">
      {/* ── Top Hero Header ── */}
      <div className="relative overflow-hidden rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-gradient-to-br from-white via-slate-50 to-blue-50/40 dark:from-slate-900 dark:via-slate-900 dark:to-blue-950/30 p-5 shadow-xs">
        <div className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full bg-blue-500/10 blur-3xl" />
        <div className="pointer-events-none absolute -left-8 -bottom-12 h-40 w-40 rounded-full bg-emerald-500/10 blur-3xl" />

        <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5 flex-wrap">
              <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 flex items-center justify-center text-white shadow-sm">
                <FolderArchive className="h-4.5 w-4.5" />
              </div>
              <h1 className="text-xl md:text-2xl font-black tracking-tight text-slate-900 dark:text-white">
                Attachment Hub
              </h1>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 px-2.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                </span>
                Auto-Sync Live
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-2xl">
              Unified workspace referencing original files from Inspection, Anomaly, Reporting, and Recording devices — plus real-time live anomaly reports at jobpack level.
              {syncedAt && (
                <span className="ml-2 text-slate-400 font-mono">
                  Synced {format(new Date(syncedAt), "HH:mm:ss")}
                </span>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Searchable Structure Dropdown */}
            <StructureDropdown
              platforms={platforms}
              counts={platformCounts}
              selectedValue={selectedStructure}
              onChange={handleStructureChange}
              getFieldName={getFieldName}
              isLoading={isLoadingPlatforms}
              activeCountOverride={!isLoadingHub && hubData ? allItems.length : undefined}
            />

            {/* Jobpack Scope Selector */}
            <Select value={selectedJobpack} onValueChange={setSelectedJobpack}>
              <SelectTrigger className="h-10 w-[200px] bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-xs font-semibold shadow-xs">
                <Folder className="h-3.5 w-3.5 text-emerald-500 mr-1.5 shrink-0" />
                <SelectValue placeholder="All Jobpacks" />
              </SelectTrigger>
              <SelectContent className="max-h-72">
                <SelectItem value="ALL" className="text-xs font-bold">
                  All Jobpacks ({allItems.length})
                </SelectItem>
                {availableJobpacks.map((jp) => (
                  <SelectItem key={jp.name} value={jp.name} className="text-xs">
                    <div className="flex items-center justify-between gap-2 w-full">
                      <span className="truncate">{jp.name}</span>
                      <span className="text-[10px] text-slate-400 font-mono">
                        {jp.count}
                      </span>
                    </div>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={handleManualSync}
              disabled={isManualSyncing || isValidatingHub}
              className="h-10 w-10 bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 shadow-xs"
              title="Sync files from all NQ-Offshore devices"
            >
              <RefreshCw
                className={cn(
                  "h-4 w-4 text-slate-600 dark:text-slate-300",
                  (isManualSyncing || isValidatingHub) && "animate-spin text-blue-500"
                )}
              />
            </Button>

            <Button
              type="button"
              size="sm"
              onClick={() =>
                openSlideOver(
                  null,
                  selectedStructure === "all"
                    ? null
                    : { sourceType: "platform", sourceId: selectedStructure }
                )
              }
              className="h-10 px-4 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-sm gap-1.5"
            >
              <Plus className="h-4 w-4" />
              Add File
            </Button>
          </div>
        </div>
      </div>

      {/* ── File Summary Dashboard (Simple KPI Cards, No Unnecessary Charts) ── */}
      <FileSummaryCards
        counts={summaryCounts}
        liveReportCount={liveReportItemCount}
        activeTab={activeCategory}
        onSelectTab={setActiveCategory}
      />

      {/* ── Category Tabs + View Toggle ── */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900/90 p-4 shadow-xs">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          {/* Separate Category Tabs */}
          <div className="flex items-center gap-1 overflow-x-auto pb-1 xl:pb-0 no-scrollbar">
            {CATEGORY_TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeCategory === tab.key;
              const count =
                tab.key === "ALL"
                  ? summaryCounts.total
                  : tab.key === "REPORT"
                  ? summaryCounts.reports
                  : tab.key === "PHOTO"
                  ? summaryCounts.photos
                  : tab.key === "VIDEO"
                  ? summaryCounts.videos
                  : tab.key === "DRAWING"
                  ? summaryCounts.drawings
                  : summaryCounts.documents;

              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveCategory(tab.key)}
                  className={cn(
                    "inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all border",
                    isActive
                      ? "bg-slate-900 text-white border-slate-900 dark:bg-blue-600 dark:border-blue-600 shadow-xs"
                      : "bg-slate-50 dark:bg-slate-950/60 text-slate-600 dark:text-slate-300 border-slate-200/80 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800"
                  )}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{tab.label}</span>
                  <span
                    className={cn(
                      "text-[10px] font-bold px-1.5 py-0.2 rounded-full tabular-nums",
                      isActive
                        ? "bg-white/20 text-white"
                        : "bg-slate-200/70 dark:bg-slate-800 text-slate-600 dark:text-slate-400"
                    )}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Right Controls: Group Mode + List/Grid toggle */}
          <div className="flex flex-wrap items-center gap-2">
            {/* 3-Way Group Mode Switcher (hidden for Platform Files since platform files are never grouped) */}
            {sourceGroup !== "platform" && (
              <div className="flex items-center bg-slate-100 dark:bg-slate-950 p-1 rounded-lg border border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setGroupMode("jobpack")}
                  className={cn(
                    "h-7 px-2.5 rounded-md text-xs font-bold inline-flex items-center gap-1 transition-all",
                    groupMode === "jobpack"
                      ? "bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-xs"
                      : "text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                  )}
                  title="Group files by Jobpack"
                >
                  <Folder className="h-3.5 w-3.5" />
                  Jobpack
                </button>
                <button
                  type="button"
                  onClick={() => setGroupMode("component")}
                  className={cn(
                    "h-7 px-2.5 rounded-md text-xs font-bold inline-flex items-center gap-1 transition-all",
                    groupMode === "component"
                      ? "bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-400 shadow-xs"
                      : "text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                  )}
                  title="Group files by Component QID (attached QIDs first)"
                >
                  <Box className="h-3.5 w-3.5" />
                  Component QID
                </button>
                <button
                  type="button"
                  onClick={() => setGroupMode("flat")}
                  className={cn(
                    "h-7 px-2.5 rounded-md text-xs font-bold inline-flex items-center gap-1 transition-all",
                    groupMode === "flat"
                      ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs"
                      : "text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                  )}
                  title="Show all files flat without grouping"
                >
                  <Layers className="h-3.5 w-3.5" />
                  Flat
                </button>
              </div>
            )}

            {/* List vs Grid View Switcher */}
            <div className="flex items-center bg-slate-100 dark:bg-slate-950 p-1 rounded-lg border border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => handleSetViewMode("list")}
                className={cn(
                  "h-7 px-2.5 rounded-md text-xs font-bold inline-flex items-center gap-1 transition-all",
                  viewMode === "list"
                    ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs"
                    : "text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                )}
              >
                <List className="h-3.5 w-3.5" />
                List
              </button>
              <button
                type="button"
                onClick={() => handleSetViewMode("grid")}
                className={cn(
                  "h-7 px-2.5 rounded-md text-xs font-bold inline-flex items-center gap-1 transition-all",
                  viewMode === "grid"
                    ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs"
                    : "text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                )}
              >
                <Grid className="h-3.5 w-3.5" />
                Grid
              </button>
            </div>
          </div>
        </div>

        {/* Advanced Search + Sort + Filters Row */}
        <div className="flex flex-col md:flex-row gap-2.5 items-stretch md:items-center pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <Input
              placeholder="Search filename, QID, title, details, task, component, or anomaly (e.g. A-001, HOM N53-N54)..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9 pr-9 h-9 text-xs bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Sort Dropdown */}
            <Select value={sortBy} onValueChange={(v) => setSortBy(v as SortOption)}>
              <SelectTrigger className="h-9 w-[190px] bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-xs font-semibold">
                <ArrowUpDown className="h-3.5 w-3.5 text-slate-400 mr-1.5 shrink-0" />
                <SelectValue placeholder="Sort by..." />
              </SelectTrigger>
              <SelectContent>
                {SORT_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value} className="text-xs">
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {/* Filter Drawer Toggle */}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setShowFiltersPanel((v) => !v)}
              className={cn(
                "h-9 text-xs font-semibold gap-1.5",
                (showFiltersPanel || taskFilter !== "ALL" || dateFrom || dateTo) &&
                  "border-blue-300 dark:border-blue-700 bg-blue-50/70 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300"
              )}
            >
              <Filter className="h-3.5 w-3.5" />
              Filters
              {(taskFilter !== "ALL" || dateFrom || dateTo) && (
                <span className="h-4 min-w-4 px-1 rounded-full bg-blue-600 text-white text-[10px] font-bold flex items-center justify-center">
                  {(taskFilter !== "ALL" ? 1 : 0) + (dateFrom ? 1 : 0) + (dateTo ? 1 : 0)}
                </span>
              )}
            </Button>

            {hasActiveFilters && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={clearFilters}
                className="h-9 text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white"
              >
                <X className="h-3.5 w-3.5 mr-1" />
                Reset
              </Button>
            )}
          </div>
        </div>

        {/* Source Group Pills + Collapsible Advanced Filters */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {SOURCE_GROUP_OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const active = sourceGroup === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => {
                  setSourceGroup(opt.key);
                  if (opt.key === "component") {
                    setGroupMode("component");
                  } else if (opt.key === "platform") {
                    setGroupMode("flat");
                  } else if (opt.key === "inspection") {
                    setGroupMode("jobpack");
                  }
                }}
                className={cn(
                  "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold transition-all border",
                  active
                    ? "bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800"
                    : "bg-transparent text-slate-500 dark:text-slate-400 border-slate-200/70 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60"
                )}
              >
                <Icon className="h-3 w-3" />
                {opt.label}
              </button>
            );
          })}

          <div className="ml-auto flex items-center gap-2 text-[11px] text-slate-500">
            <span>
              Showing <strong className="text-slate-900 dark:text-white">{filteredItems.length}</strong> files
            </span>
            {filteredItems.length > 0 && (
              <button
                type="button"
                onClick={toggleSelectAllVisible}
                className="text-blue-600 dark:text-blue-400 hover:underline font-semibold"
              >
                {allVisibleSelected ? "Unselect all" : "Select all"}
              </button>
            )}
          </div>
        </div>

        {showFiltersPanel && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-slate-100 dark:border-slate-800 animate-in fade-in slide-in-from-top-1 duration-200">
            <div className="space-y-1">
              <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Inspection Task
              </label>
              <Select value={taskFilter} onValueChange={setTaskFilter}>
                <SelectTrigger className="h-9 text-xs bg-slate-50 dark:bg-slate-950">
                  <SelectValue placeholder="All Tasks" />
                </SelectTrigger>
                <SelectContent className="max-h-60">
                  <SelectItem value="ALL" className="text-xs font-semibold">
                    All Inspection Tasks
                  </SelectItem>
                  {availableTasks.map((t) => (
                    <SelectItem key={t} value={t} className="text-xs">
                      {t}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Date From
              </label>
              <Input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="h-9 text-xs bg-slate-50 dark:bg-slate-950"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Date To
              </label>
              <Input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="h-9 text-xs bg-slate-50 dark:bg-slate-950"
              />
            </div>
          </div>
        )}
      </div>

      {/* ── Bulk Selection Action Bar ── */}
      {selectedIds.size > 0 && (
        <div className="sticky top-2 z-20 flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-900 dark:bg-blue-950 text-white border border-slate-700 dark:border-blue-800 shadow-xl animate-in fade-in slide-in-from-top-2">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center justify-center h-7 min-w-7 px-2 rounded-lg bg-blue-600 text-xs font-black tabular-nums">
              {selectedIds.size}
            </span>
            <div className="text-xs">
              <p className="font-bold">
                {selectedIds.size} file{selectedIds.size > 1 ? "s" : ""} selected
              </p>
              {zipProgress && (
                <p className="text-[11px] text-blue-200 font-mono truncate max-w-xs">
                  {zipProgress.completed}/{zipProgress.total} — {zipProgress.currentName}
                </p>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              disabled={Boolean(zipProgress)}
              onClick={handleBulkZipDownload}
              className="h-8 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold gap-1.5"
            >
              {zipProgress ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              {zipProgress ? "Zipping..." : "Download as ZIP"}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => setSelectedIds(new Set())}
              className="h-8 text-xs text-slate-300 hover:text-white hover:bg-white/10"
            >
              Clear
            </Button>
          </div>
        </div>
      )}

      {/* ── Origin Filter Bar: All / Stored Files / Live Reports ── */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setOriginFilter("ALL")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold border transition-all",
              originFilter === "ALL"
                ? "bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900 dark:border-white shadow-xs"
                : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
            )}
          >
            All ({jobpackScopedItems.length.toLocaleString()})
          </button>
          <button
            type="button"
            onClick={() => setOriginFilter(originFilter === "STORED" ? "ALL" : "STORED")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-black uppercase tracking-wider border transition-all",
              originFilter === "STORED"
                ? "bg-blue-600 text-white border-blue-600 shadow-xs"
                : "bg-blue-50 dark:bg-blue-950/60 border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/50"
            )}
            title="Show only stored uploaded files"
          >
            <Database className="h-3 w-3" />
            STORED FILES ({storedItemCount.toLocaleString()})
          </button>
          <button
            type="button"
            onClick={() => setOriginFilter(originFilter === "LIVE" ? "ALL" : "LIVE")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-black uppercase tracking-wider border transition-all",
              originFilter === "LIVE"
                ? "bg-emerald-600 text-white border-emerald-600 shadow-xs"
                : "bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50"
            )}
            title="Show only live anomaly reports"
          >
            <Radio className="h-2.5 w-2.5 animate-pulse" />
            LIVE REPORT ({liveReportItemCount.toLocaleString()})
          </button>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Click a badge to filter between stored attachments and live anomaly reports
          </span>
        </div>
      </div>

      {/* ── Content Area: Loading / Empty / List / Grid / Grouped ── */}
      {isLoadingHub ? (
        <div className="flex flex-col items-center justify-center py-24 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <Loader2 className="h-8 w-8 animate-spin text-blue-600 mb-3" />
          <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
            Loading attachments across NQ-Offshore...
          </p>
          <p className="text-xs text-slate-400 mt-1">
            Referencing original files without duplication
          </p>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 px-6 rounded-2xl border-2 border-dashed border-slate-200 dark:border-slate-800 bg-white/70 dark:bg-slate-900/50 text-center">
          <div className="h-14 w-14 rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400 mb-3">
            <FolderArchive className="h-7 w-7" />
          </div>
          <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
            No files or live reports match your current filters
          </p>
          <p className="text-xs text-slate-400 mt-1 max-w-md">
            Try switching to &quot;All Structures&quot;, clearing your search query, or changing the category tab.
          </p>
          {hasActiveFilters && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={clearFilters}
              className="mt-4 text-xs"
            >
              Reset all filters
            </Button>
          )}
        </div>
      ) : sourceGroup !== "platform" && groupMode === "jobpack" ? (
        <div className="space-y-4">
          {groupedSections.map((section) => {
            const hasAnomaly =
              Boolean(section.liveReport) ||
              section.anomalyRefs.length > 0 ||
              section.anomalyItems.length > 0;
            const handleSectionLiveReport = (e: React.MouseEvent) => {
              e.stopPropagation();
              if (section.liveReport) {
                generateAndOpenLiveReport(section.liveReport);
              } else if (section.anomalyItems[0]) {
                handlePrintLiveForItem(section.anomalyItems[0]);
              }
            };

            return (
              <Collapsible
                key={section.key}
                defaultOpen
                className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs"
              >
                <div className="flex flex-wrap items-center gap-2 px-4 py-3 bg-slate-50/80 dark:bg-slate-900/90 border-b border-slate-200/70 dark:border-slate-800">
                  <CollapsibleTrigger asChild>
                    <button
                      type="button"
                      className="flex items-center gap-3 flex-1 min-w-[200px] text-left group hover:opacity-90 transition-opacity"
                    >
                      <ChevronDown className="h-4 w-4 text-slate-400 shrink-0 transition-transform duration-200 group-data-[state=closed]:-rotate-90" />
                      <Folder className="h-4 w-4 text-blue-500 shrink-0" />
                      <span className="text-sm font-bold text-slate-900 dark:text-white truncate">
                        {section.jobpackName}
                      </span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-200/70 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0">
                        {section.groupLabel}
                      </span>
                      {section.anomalyRefs.length > 0 && (
                        <span className="hidden sm:inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 border border-red-200 dark:border-red-800/60 shrink-0">
                          <AlertTriangle className="h-3 w-3" />
                          {section.anomalyRefs.length} anomal{section.anomalyRefs.length === 1 ? "y" : "ies"}
                        </span>
                      )}
                    </button>
                  </CollapsibleTrigger>

                  <div className="flex items-center gap-2 ml-auto shrink-0">
                    <span className="text-[11px] font-bold text-slate-500 tabular-nums px-2 py-0.5 rounded-md bg-white dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800">
                      {section.items.length} file{section.items.length === 1 ? "" : "s"}
                    </span>
                  </div>
                </div>
                <CollapsibleContent className={viewMode === "grid" ? "p-4" : ""}>
                  {viewMode === "list" ? (
                    <FileListView
                      items={section.items}
                      selectedIds={selectedIds}
                      failedThumbIds={failedThumbIds}
                      showStructure={selectedStructure === "all"}
                      sortBy={sortBy}
                      onSortChange={setSortBy}
                      onThumbError={(id) =>
                        setFailedThumbIds((p) => ({ ...p, [id]: true }))
                      }
                      onToggleSelect={toggleSelect}
                      onView={handleViewItem}
                      onDownload={handleDownloadOne}
                      onEdit={handleEdit}
                      onDelete={setItemToDelete}
                      onPrintLiveAnomaly={handlePrintLiveForItem}
                    />
                  ) : (
                    <FileGridView
                      items={section.items}
                      selectedIds={selectedIds}
                      failedThumbIds={failedThumbIds}
                      showStructure={selectedStructure === "all"}
                      onThumbError={(id) =>
                        setFailedThumbIds((p) => ({ ...p, [id]: true }))
                      }
                      onToggleSelect={toggleSelect}
                      onView={handleViewItem}
                      onDownload={handleDownloadOne}
                      onEdit={handleEdit}
                      onDelete={setItemToDelete}
                      onPrintLiveAnomaly={handlePrintLiveForItem}
                    />
                  )}
                </CollapsibleContent>
              </Collapsible>
            );
          })}
        </div>
      ) : sourceGroup !== "platform" && groupMode === "component" ? (
        <div className="space-y-4">
          {componentGroups.map((group) => {
            const hasAnomaly =
              group.anomalyRefs.length > 0 || Boolean(group.firstAnomalyItem);
            const handleComponentLiveReport = (e: React.MouseEvent) => {
              e.stopPropagation();
              if (group.firstAnomalyItem) {
                handlePrintLiveForItem(group.firstAnomalyItem);
              }
            };

            return (
              <Collapsible
                key={group.key}
                defaultOpen={group.hasQid}
                className="rounded-2xl border border-indigo-200/70 dark:border-indigo-900/50 bg-white dark:bg-slate-900 overflow-hidden shadow-xs"
              >
                <div className="flex flex-wrap items-center gap-2.5 px-4 py-3 bg-gradient-to-r from-indigo-50/70 via-slate-50/80 to-white dark:from-indigo-950/30 dark:via-slate-900 dark:to-slate-900 border-b border-indigo-100 dark:border-slate-800">
                  <CollapsibleTrigger asChild>
                    <button
                      type="button"
                      className="flex items-center gap-3 flex-1 min-w-[220px] text-left group hover:opacity-90 transition-opacity"
                    >
                      <ChevronDown className="h-4 w-4 text-slate-400 shrink-0 transition-transform duration-200 group-data-[state=closed]:-rotate-90" />
                      <div className="h-8 w-8 rounded-lg bg-indigo-500/15 border border-indigo-200 dark:border-indigo-800 flex items-center justify-center text-indigo-600 dark:text-indigo-400 shrink-0">
                        <Box className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-black font-mono text-slate-900 dark:text-white tracking-tight">
                            {group.qid}
                          </span>
                          {group.code && (
                            <span className="text-[10px] font-bold font-mono px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                              {group.code}
                            </span>
                          )}
                          {group.description && (
                            <span className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-[260px]">
                              {group.description}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 mt-0.5 text-[10px] text-slate-500 flex-wrap">
                          {group.photoCount > 0 && <span>{group.photoCount} photo{group.photoCount > 1 ? "s" : ""}</span>}
                          {group.videoCount > 0 && <span>• {group.videoCount} video{group.videoCount > 1 ? "s" : ""}</span>}
                          {group.reportCount > 0 && <span>• {group.reportCount} report{group.reportCount > 1 ? "s" : ""}</span>}
                          {group.drawingCount > 0 && <span>• {group.drawingCount} drawing{group.drawingCount > 1 ? "s" : ""}</span>}
                          {group.docCount > 0 && <span>• {group.docCount} doc{group.docCount > 1 ? "s" : ""}</span>}
                        </div>
                      </div>
                    </button>
                  </CollapsibleTrigger>

                  <div className="flex items-center gap-2 ml-auto shrink-0 flex-wrap">
                    {group.anomalyRefs.slice(0, 3).map((ref) => (
                      <span
                        key={ref}
                        className="inline-flex items-center gap-1 rounded-md bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 px-2 py-0.5 text-[10px] font-mono font-bold text-red-700 dark:text-red-300"
                      >
                        <AlertTriangle className="h-2.5 w-2.5" />
                        {ref}
                      </span>
                    ))}
                    {group.anomalyRefs.length > 3 && (
                      <span className="text-[10px] font-bold text-red-500">
                        +{group.anomalyRefs.length - 3}
                      </span>
                    )}
                    <span className="text-[11px] font-bold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800 px-2 py-0.5 rounded-md tabular-nums">
                      {group.items.length} file{group.items.length === 1 ? "" : "s"}
                    </span>
                  </div>
                </div>
                <CollapsibleContent className={viewMode === "grid" ? "p-4" : ""}>
                  {viewMode === "list" ? (
                    <FileListView
                      items={group.items}
                      selectedIds={selectedIds}
                      failedThumbIds={failedThumbIds}
                      showStructure={selectedStructure === "all"}
                      sortBy={sortBy}
                      onSortChange={setSortBy}
                      onThumbError={(id) =>
                        setFailedThumbIds((p) => ({ ...p, [id]: true }))
                      }
                      onToggleSelect={toggleSelect}
                      onView={handleViewItem}
                      onDownload={handleDownloadOne}
                      onEdit={handleEdit}
                      onDelete={setItemToDelete}
                      onPrintLiveAnomaly={handlePrintLiveForItem}
                    />
                  ) : (
                    <FileGridView
                      items={group.items}
                      selectedIds={selectedIds}
                      failedThumbIds={failedThumbIds}
                      showStructure={selectedStructure === "all"}
                      onThumbError={(id) =>
                        setFailedThumbIds((p) => ({ ...p, [id]: true }))
                      }
                      onToggleSelect={toggleSelect}
                      onView={handleViewItem}
                      onDownload={handleDownloadOne}
                      onEdit={handleEdit}
                      onDelete={setItemToDelete}
                      onPrintLiveAnomaly={handlePrintLiveForItem}
                    />
                  )}
                </CollapsibleContent>
              </Collapsible>
            );
          })}
        </div>
      ) : viewMode === "list" ? (
        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
          <FileListView
            items={filteredItems}
            selectedIds={selectedIds}
            failedThumbIds={failedThumbIds}
            showStructure={selectedStructure === "all"}
            sortBy={sortBy}
            onSortChange={setSortBy}
            onThumbError={(id) =>
              setFailedThumbIds((p) => ({ ...p, [id]: true }))
            }
            onToggleSelect={toggleSelect}
            onView={handleViewItem}
            onDownload={handleDownloadOne}
            onEdit={handleEdit}
            onDelete={setItemToDelete}
            onPrintLiveAnomaly={handlePrintLiveForItem}
          />
        </div>
      ) : (
        <FileGridView
          items={filteredItems}
          selectedIds={selectedIds}
          failedThumbIds={failedThumbIds}
          showStructure={selectedStructure === "all"}
          onThumbError={(id) =>
            setFailedThumbIds((p) => ({ ...p, [id]: true }))
          }
          onToggleSelect={toggleSelect}
          onView={handleViewItem}
          onDownload={handleDownloadOne}
          onEdit={handleEdit}
          onDelete={setItemToDelete}
          onPrintLiveAnomaly={handlePrintLiveForItem}
        />
      )}

      {/* ── File Preview Modal ── */}
      <FilePreviewModal
        open={Boolean(previewItem)}
        onClose={() => setPreviewItem(null)}
        item={previewItem}
        items={filteredItems}
        onSelectItem={setPreviewItem}
        onDownload={handleDownloadOne}
        onEdit={handleEdit}
        onPrintLiveAnomaly={handlePrintLiveForItem}
      />

      {/* ── Live Anomaly Report Modal ── */}
      <LiveReportPreviewModal
        open={liveModalOpen}
        onClose={() => {
          setLiveModalOpen(false);
          if (livePdfBlobUrl) {
            URL.revokeObjectURL(livePdfBlobUrl);
            setLivePdfBlobUrl(null);
          }
        }}
        report={activeLiveReport}
        blobUrl={livePdfBlobUrl}
        isGenerating={isGeneratingLive}
        error={liveReportError}
        onRegenerate={() =>
          activeLiveReport && generateAndOpenLiveReport(activeLiveReport)
        }
      />

      {/* ── Delete Confirm Dialog ── */}
      <DeleteConfirmDialog
        open={Boolean(itemToDelete)}
        onOpenChange={(open) => !open && setItemToDelete(null)}
        title="Delete Attachment"
        description={`Are you sure you want to delete "${
          itemToDelete ? resolveActualFileName(itemToDelete) : "this file"
        }"? This will remove the attachment record.`}
        onConfirm={handleConfirmDelete}
        isLoading={isDeleting}
      />
    </div>
  );
}

// ─── List View ────────────────────────────────────────────────────────────────

function FileListView({
  items,
  selectedIds,
  failedThumbIds,
  showStructure,
  sortBy,
  onSortChange,
  onThumbError,
  onToggleSelect,
  onView,
  onDownload,
  onEdit,
  onDelete,
  onPrintLiveAnomaly,
}: {
  items: HubAttachmentItem[];
  selectedIds: Set<string>;
  failedThumbIds: Record<string, boolean>;
  showStructure: boolean;
  sortBy: SortOption;
  onSortChange: (next: SortOption) => void;
  onThumbError: (id: string) => void;
  onToggleSelect: (id: string | number) => void;
  onView: (item: HubAttachmentItem) => void;
  onDownload: (item: HubAttachmentItem) => void;
  onEdit: (item: HubAttachmentItem) => void;
  onDelete: (item: HubAttachmentItem) => void;
  onPrintLiveAnomaly: (item: HubAttachmentItem) => void;
}) {
  const renderSortHeader = (
    label: string,
    asc: SortOption,
    desc: SortOption
  ) => {
    const isAsc = sortBy === asc;
    const isDesc = sortBy === desc;
    const isActive = isAsc || isDesc;

    return (
      <button
        type="button"
        onClick={() => onSortChange(isAsc ? desc : asc)}
        className={cn(
          "inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white transition-colors select-none",
          isActive && "text-blue-600 dark:text-blue-400"
        )}
        title={`Sort by ${label}`}
      >
        <span>{label}</span>
        {isAsc ? (
          <ArrowUp className="h-3 w-3 shrink-0" />
        ) : isDesc ? (
          <ArrowDown className="h-3 w-3 shrink-0" />
        ) : (
          <ArrowUpDown className="h-3 w-3 opacity-40 shrink-0" />
        )}
      </button>
    );
  };

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs">
        <thead>
          <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 text-[10px] font-black uppercase tracking-wider text-slate-500">
            <th className="w-10 px-3 py-2.5 text-center"></th>
            <th className="px-3 py-2.5 text-left">
              {renderSortHeader("File", "filename_asc", "filename_desc")}
            </th>
            {showStructure && (
              <th className="px-3 py-2.5 text-left">
                {renderSortHeader("Structure", "structure_asc", "structure_desc")}
              </th>
            )}
            <th className="px-3 py-2.5 text-left">
              {renderSortHeader("QID / Component", "qid", "qid_desc")}
            </th>
            <th className="px-3 py-2.5 text-left">
              {renderSortHeader("Jobpack / SOW Report", "jobpack", "jobpack_desc")}
            </th>
            <th className="px-3 py-2.5 text-left">
              {renderSortHeader("Task / Anomaly", "inspection_task", "inspection_task_desc")}
            </th>
            <th className="px-3 py-2.5 text-left">
              {renderSortHeader("Date", "date_desc", "date_asc")}
            </th>
            <th className="px-3 py-2.5 text-left">
              {renderSortHeader("Source", "source_asc", "source_desc")}
            </th>
            <th className="w-14 px-3 py-2.5 text-center">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
          {items.map((item) => {
            const idStr = String(item.id);
            const selected = selectedIds.has(idStr);
            const style = getCategoryStyle(item.category);
            const Icon = style.icon;
            const fileName = resolveActualFileName(item);
            const thumbUrl =
              item.category === "PHOTO" && !failedThumbIds[idStr]
                ? resolveFileDownloadUrl(item)
                : "";
            const dStr = getDisplayDate(item);

            return (
              <tr
                key={idStr}
                onClick={() => onView(item)}
                className={cn(
                  "group cursor-pointer transition-colors hover:bg-blue-50/50 dark:hover:bg-blue-950/20",
                  selected && "bg-blue-50/80 dark:bg-blue-950/40"
                )}
              >
                <td
                  className="px-3 py-2.5 text-center"
                  onClick={(e) => e.stopPropagation()}
                >
                  {item.is_live_report ? (
                    <span
                      className="inline-flex h-4 w-4 items-center justify-center rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                      title="Live report — generated on demand, not included in ZIP"
                    >
                      <Radio className="h-2.5 w-2.5" />
                    </span>
                  ) : (
                    <Checkbox
                      checked={selected}
                      onCheckedChange={() => onToggleSelect(item.id)}
                    />
                  )}
                </td>
                <td className="px-3 py-2.5">
                  <div className="flex items-center gap-3 min-w-[220px] max-w-[400px]">
                    <div
                      className={cn(
                        "h-10 w-10 rounded-lg border flex items-center justify-center shrink-0 overflow-hidden",
                        style.bg,
                        style.text,
                        style.border
                      )}
                    >
                      {thumbUrl ? (
                        <img
                          src={thumbUrl}
                          alt={fileName}
                          onError={() => onThumbError(idStr)}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <Icon className="h-4.5 w-4.5" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <p
                          className="font-bold text-slate-900 dark:text-slate-100 truncate"
                          title={item.title || fileName}
                        >
                          {item.title || fileName}
                        </p>
                        {item.is_live_report ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-300 shrink-0">
                            <Radio className="h-2 w-2 animate-pulse" />
                            LIVE REPORT
                          </span>
                        ) : (
                          <span className="inline-flex items-center rounded-full bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 shrink-0">
                            STORED
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 mt-0.5 text-[10px] text-slate-500">
                        <span className="font-mono truncate max-w-[180px]" title={item.is_live_report ? "Generated live from database" : fileName}>
                          {item.is_live_report ? "Generated live (not saved file)" : fileName}
                        </span>
                        {!item.is_live_report && item.file_size > 0 && (
                          <>
                            <span>•</span>
                            <span className="shrink-0">{formatBytes(item.file_size)}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                </td>
                {showStructure && (
                  <td className="px-3 py-2.5 whitespace-nowrap">
                    <span className="font-semibold text-slate-700 dark:text-slate-200">
                      {item.structure_name || "—"}
                    </span>
                    {item.field_name && item.field_name !== "Unassigned Field" && (
                      <p className="text-[10px] text-slate-400">{item.field_name}</p>
                    )}
                  </td>
                )}
                <td className="px-3 py-2.5">
                  {item.component_q_id ? (
                    <div>
                      <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                        {item.component_q_id}
                      </span>
                      {item.component_code && (
                        <p className="text-[10px] text-slate-400 font-mono">
                          {item.component_code}
                        </p>
                      )}
                    </div>
                  ) : (
                    <span className="text-slate-300 dark:text-slate-600">—</span>
                  )}
                </td>
                <td className="px-3 py-2.5">
                  {item.jobpack_name || item.sow_report_no ? (
                    <div className="flex flex-col gap-1 items-start max-w-[200px]">
                      {item.jobpack_name && (
                        <span
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200 truncate max-w-full"
                          title={item.jobpack_name}
                        >
                          <Folder className="h-3 w-3 text-blue-500 shrink-0" />
                          <span className="truncate">{item.jobpack_name}</span>
                        </span>
                      )}
                      {item.sow_report_no && (
                        <span
                          className="inline-flex items-center gap-1 rounded bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800 px-1.5 py-0.5 text-[10px] font-mono font-bold text-indigo-700 dark:text-indigo-300 truncate max-w-full"
                          title={`SOW Report: ${item.sow_report_no}`}
                        >
                          <FileText className="h-2.5 w-2.5 shrink-0" />
                          <span className="truncate">{item.sow_report_no}</span>
                        </span>
                      )}
                    </div>
                  ) : (
                    <span className="text-slate-300 dark:text-slate-600">—</span>
                  )}
                </td>
                <td className="px-3 py-2.5">
                  <div className="flex flex-col gap-1 items-start">
                    {item.inspection_type_name ? (
                      <span className="text-[11px] font-medium text-slate-700 dark:text-slate-300">
                        {item.inspection_type_name}
                      </span>
                    ) : null}
                    {item.anomaly_ref_no ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onPrintLiveAnomaly(item);
                        }}
                        className="inline-flex items-center gap-1 rounded bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 px-1.5 py-0.5 text-[10px] font-mono font-bold text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-900/50 transition-colors"
                        title="Click to view & print live anomaly report"
                      >
                        <AlertTriangle className="h-2.5 w-2.5" />
                        {item.anomaly_ref_no}
                        <Printer className="h-2.5 w-2.5 opacity-70" />
                      </button>
                    ) : !item.inspection_type_name ? (
                      <span className="text-slate-300 dark:text-slate-600">—</span>
                    ) : null}
                  </div>
                </td>
                <td className="px-3 py-2.5 whitespace-nowrap">
                  <span className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                    <Calendar className="h-3 w-3 text-slate-400" />
                    {dStr ? format(new Date(dStr), "dd MMM yyyy") : "—"}
                  </span>
                </td>
                <td className="px-3 py-2.5 whitespace-nowrap">
                  <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                    {item.device_source}
                  </span>
                </td>
                <td
                  className="px-3 py-2.5 text-center"
                  onClick={(e) => e.stopPropagation()}
                >
                  <AttachmentActionMenu
                    item={item}
                    onView={onView}
                    onDownload={onDownload}
                    onEdit={onEdit}
                    onDelete={onDelete}
                    onPrintLiveAnomaly={onPrintLiveAnomaly}
                  />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ─── Thumbnail / Grid View ────────────────────────────────────────────────────

function FileGridView({
  items,
  selectedIds,
  failedThumbIds,
  showStructure,
  onThumbError,
  onToggleSelect,
  onView,
  onDownload,
  onEdit,
  onDelete,
  onPrintLiveAnomaly,
}: {
  items: HubAttachmentItem[];
  selectedIds: Set<string>;
  failedThumbIds: Record<string, boolean>;
  showStructure: boolean;
  onThumbError: (id: string) => void;
  onToggleSelect: (id: string | number) => void;
  onView: (item: HubAttachmentItem) => void;
  onDownload: (item: HubAttachmentItem) => void;
  onEdit: (item: HubAttachmentItem) => void;
  onDelete: (item: HubAttachmentItem) => void;
  onPrintLiveAnomaly: (item: HubAttachmentItem) => void;
}) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3.5">
      {items.map((item) => {
        const idStr = String(item.id);
        const selected = selectedIds.has(idStr);
        const style = getCategoryStyle(item.category);
        const Icon = style.icon;
        const fileName = resolveActualFileName(item);
        const thumbUrl =
          item.category === "PHOTO" && !failedThumbIds[idStr]
            ? resolveFileDownloadUrl(item)
            : "";
        const dStr = getDisplayDate(item);

        return (
          <div
            key={idStr}
            onClick={() => onView(item)}
            className={cn(
              "group relative rounded-xl border bg-white dark:bg-slate-900 overflow-hidden cursor-pointer transition-all hover:shadow-lg hover:-translate-y-0.5 flex flex-col",
              selected
                ? "border-blue-500 ring-2 ring-blue-500/30"
                : "border-slate-200/80 dark:border-slate-800 hover:border-blue-300 dark:hover:border-blue-700"
            )}
          >
            {/* Thumbnail Area */}
            <div className="relative aspect-[4/3] w-full bg-slate-100 dark:bg-slate-950 overflow-hidden flex items-center justify-center">
              {thumbUrl ? (
                <img
                  src={thumbUrl}
                  alt={fileName}
                  onError={() => onThumbError(idStr)}
                  className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                />
              ) : (
                <div
                  className={cn(
                    "flex flex-col items-center justify-center gap-2 w-full h-full",
                    style.bg,
                    style.text
                  )}
                >
                  <Icon className="h-10 w-10 opacity-80" />
                  <span className="text-[10px] font-black uppercase tracking-widest">
                    {item.file_ext || item.category}
                  </span>
                </div>
              )}

              {/* Selection checkbox or LIVE indicator overlay */}
              {item.is_live_report ? (
                <div className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-md bg-emerald-600/95 text-white px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider shadow-xs">
                  <Radio className="h-2.5 w-2.5 animate-pulse" />
                  LIVE
                </div>
              ) : (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className={cn(
                    "absolute top-2 left-2 rounded-md bg-white/90 dark:bg-slate-900/90 backdrop-blur-xs p-1 shadow-xs transition-opacity",
                    selected ? "opacity-100" : "opacity-0 group-hover:opacity-100"
                  )}
                >
                  <Checkbox
                    checked={selected}
                    onCheckedChange={() => onToggleSelect(item.id)}
                  />
                </div>
              )}

              {/* Three-dot action menu overlay */}
              <div
                onClick={(e) => e.stopPropagation()}
                className="absolute top-2 right-2 rounded-lg bg-white/90 dark:bg-slate-900/90 backdrop-blur-xs shadow-xs"
              >
                <AttachmentActionMenu
                  item={item}
                  compact
                  onView={onView}
                  onDownload={onDownload}
                  onEdit={onEdit}
                  onDelete={onDelete}
                  onPrintLiveAnomaly={onPrintLiveAnomaly}
                />
              </div>

              {/* Anomaly Badge (click to open live report) */}
              {item.anomaly_ref_no && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onPrintLiveAnomaly(item);
                  }}
                  title="Click to view & print live anomaly report"
                  className="absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-md bg-red-600/95 hover:bg-red-700 text-white px-1.5 py-0.5 text-[9px] font-mono font-bold shadow-xs transition-colors"
                >
                  <AlertTriangle className="h-2.5 w-2.5" />
                  {item.anomaly_ref_no}
                  <Printer className="h-2.5 w-2.5 opacity-80" />
                </button>
              )}

              {/* Category Pill */}
              <span className="absolute bottom-2 right-2 rounded-md bg-slate-900/75 text-white px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider backdrop-blur-xs">
                {item.file_ext || item.category}
              </span>
            </div>

            {/* Metadata Footer */}
            <div className="p-3 flex flex-col gap-1 flex-1">
              <p
                className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate"
                title={item.title || fileName}
              >
                {item.title || fileName}
              </p>
              <div className="flex items-center gap-1.5 text-[10px] text-slate-500 truncate">
                {item.component_q_id && (
                  <span className="font-mono font-bold text-blue-600 dark:text-blue-400">
                    {item.component_q_id}
                  </span>
                )}
                {showStructure && item.structure_name && (
                  <span className="truncate">{item.structure_name}</span>
                )}
              </div>
              {(item.jobpack_name || item.sow_report_no) && (
                <div className="flex items-center gap-1 flex-wrap mt-0.5">
                  {item.jobpack_name && (
                    <span
                      className="inline-flex items-center gap-1 text-[9px] font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded truncate max-w-full"
                      title={`Jobpack: ${item.jobpack_name}`}
                    >
                      <Folder className="h-2.5 w-2.5 text-blue-500 shrink-0" />
                      <span className="truncate">{item.jobpack_name}</span>
                    </span>
                  )}
                  {item.sow_report_no && (
                    <span
                      className="inline-flex items-center gap-0.5 text-[9px] font-mono font-bold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200/70 dark:border-indigo-800/70 px-1.5 py-0.5 rounded truncate max-w-full"
                      title={`SOW Report: ${item.sow_report_no}`}
                    >
                      {item.sow_report_no}
                    </span>
                  )}
                </div>
              )}
              <div className="mt-auto pt-1.5 flex items-center justify-between text-[10px] text-slate-400 border-t border-slate-100 dark:border-slate-800">
                <span className="font-mono">
                  {dStr ? format(new Date(dStr), "dd MMM yyyy") : "—"}
                </span>
                <span className="font-semibold text-slate-500">{item.device_source}</span>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
