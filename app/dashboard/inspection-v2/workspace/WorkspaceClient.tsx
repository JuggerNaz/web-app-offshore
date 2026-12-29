"use client";

import * as React from "react";
import { useState, useEffect, Suspense, useCallback, useRef, useMemo } from "react";
import { createPortal } from "react-dom";
import { useSearchParams, useRouter, usePathname } from "next/navigation";
import Link from "next/link";
import useSWR from "swr";
import { fetcher } from "@/utils/utils";
import { prefetchLineDrawingGeometry } from "@/utils/report-generators/debris-line-drawing";
import { createClient } from "@/utils/supabase/client";
import { getClientTimePayload } from "@/utils/client-time";
import { doesRecordMatchMode } from "@/utils/inspection-mode";

import {
  Activity,
  ActivitySquare,
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Box,
  Building2,
  Camera,
  Check,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  ClipboardCheck,
  ClipboardList,
  Clock,
  CloudUpload,
  Database,
  Download,
  Edit,
  Edit2,
  ExternalLink,
  Eye,
  EyeOff,
  FileClock,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  History,
  Info,
  Layers,
  LayoutDashboard,
  LineChart,
  List,
  ListTodo,
  Loader2,
  Lock,
  MapPin,
  Maximize2,
  Minimize2,
  Menu,
  MessageSquare,
  MoreVertical,
  Monitor,
  Package,
  Paperclip,
  Pause,
  Play,
  Plus,
  Power,
  Printer,
  RefreshCw,
  Save,
  Search,
  Settings,
  ShieldAlert,
  Square,
  Trash2,
  Video,
  VideoOff,
  Waves,
  Wifi,
  X,
  ArrowUpDown,
  Wrench,
  Settings2,
  GripVertical,
} from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import { useUserProfile } from "@/components/user-profile-provider";
import { useAttachmentRealtime } from "@/hooks/use-attachment-realtime";

function formatCounter(seconds: number | string): string {
  if (seconds === undefined || seconds === null || seconds === "") return "00:00:00";
  const str = String(seconds).trim();
  if (str.includes(":")) {
    const parts = str.split(":").map((p) => p.trim());
    if (parts.length === 3) {
      return `${parts[0].padStart(2, "0")}:${parts[1].padStart(2, "0")}:${parts[2].padStart(2, "0")}`;
    }
    if (parts.length === 2) {
      return `00:${parts[0].padStart(2, "0")}:${parts[1].padStart(2, "0")}`;
    }
  }
  const totalSeconds = typeof seconds === "string" ? parseFloat(seconds) : seconds;
  if (isNaN(totalSeconds)) return "00:00:00";
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = Math.floor(totalSeconds % 60);
  return `${h.toString().padStart(2, "0")}:${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
}

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { toast } from "sonner";
import { parseClientDate, toUtcIsoTimestamp, toDatetimeLocalString, formatClientTime, combineLocalDateAndTimeToUtcIso, toLocalDateString, toLocalTimeString } from "@/utils/client-date";
import { generateInspectionReport } from "@/utils/report-generators/inspection-report";
import { generateDefectAnomalyReport } from "@/utils/report-generators/defect-anomaly-report";
import { generateMultiInspectionReport } from "@/utils/report-generators/multi-inspection-report";
import { generateROVMGIGraphReport } from "@/utils/report-generators/rov-mgi-report";
import { generateROVFMDReport } from "@/utils/report-generators/rov-fmd-report";
import { generateDivingFMDReport } from "@/utils/report-generators/diving-fmd-report";
import { generateROVSZCIReport } from "@/utils/report-generators/rov-szci-report";
import { generateROVUTWTReport } from "@/utils/report-generators/rov-utwt-report";
import { generateROVRSCORReport } from "@/utils/report-generators/rov-rscor-report";
import { generateROVRRISIReport } from "@/utils/report-generators/rov-rrisi-report";
import { generateROVAnodeReport } from "@/utils/report-generators/rov-anode-report";
import { generateROVCPReport } from "@/utils/report-generators/rov-cp-report";
import { generateROVRGVIReport } from "@/utils/report-generators/rov-rgvi-report";
import { generateROVCasnReport } from "@/utils/report-generators/rov-rcasn-report";
import { generateROVCasnSketchReport } from "@/utils/report-generators/rov-rcasn-sketch-report";
import { generateROVCondReport } from "@/utils/report-generators/rov-rcond-report";
import { getMGIProfileForJobpack, calculateInterpolatedMgiThreshold } from "@/utils/mgi-profile-helper";
import {
  stripRefSpaces,
  buildAnomalyRefNo,
  normalizeBaseRefKey,
  resolveAnomalyCategory,
  getMaxSequenceForCategory,
  resolveUniqueAnomalyRef,
} from "@/utils/anomaly-ref";
import dynamic from "next/dynamic";
const Inspection3DViewer = dynamic(
  () => import("./_components/Inspection3DViewer").then((mod) => mod.Inspection3DViewer),
  { ssr: false }
);
// Both are overlay/dialog components that render nothing until opened, so they
// are split out of the workspace's initial bundle and only fetched on first
// open (null loading state: nothing is visible while their chunk loads).
const InspectionSummaryPanel = dynamic(
  () => import("./components/InspectionSummaryPanel").then((mod) => mod.InspectionSummaryPanel),
  { ssr: false, loading: () => null }
);
const WorkspaceDialogs = dynamic(
  () => import("./components/WorkspaceDialogs").then((mod) => mod.WorkspaceDialogs),
  { ssr: false, loading: () => null }
);
import { generateROVCondSketchReport } from "@/utils/report-generators/rov-rcond-sketch-report";
import { generateROVBoatlandingReport } from "@/utils/report-generators/rov-boatlanding-report";
import { generateROVPhotographyReport } from "@/utils/report-generators/rov-photography-report";
import { generateROVPhotographyLogReport } from "@/utils/report-generators/rov-photography-log-report";
import { generateSeabedSurveyReport } from "@/utils/report-generators/seabed-survey-report";
import { checkTapeDuplicate } from "./utils/tape-validation";

import { loadSettings, type WorkstationSettings } from "@/lib/video-recorder/settings-manager";
import {
  createMediaRecorder,
  startRecording,
  saveFile,
  generateFilename,
  getPhotoExtension,
  FORMAT_CONFIGS,
} from "@/lib/video-recorder/media-recorder";
import { CanvasOverlayManager, type DrawingTool } from "@/lib/video-recorder/canvas-overlay";

import { Card } from "@/components/ui/card";
import DiveJobSetupDialog from "../../inspection/dive/components/DiveJobSetupDialog";
import DiveMovementLog from "../../inspection/dive/components/DiveMovementLog";
import ROVJobSetupDialog from "../../inspection/rov/components/ROVJobSetupDialog";
import ROVMovementLog from "../../inspection/rov/components/ROVMovementLog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { ComponentSpecDialog } from "@/components/dialogs/component-spec-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ReportPreviewDialog } from "@/components/ReportPreviewDialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAtom } from "jotai";
import { urlId, urlType } from "@/utils/client-state";

import {
  AIR_DIVE_ACTIONS,
  BELL_DIVE_ACTIONS,
  ROV_MOVEMENT_BRANCHES,
  INITIAL_VIDEO_EVENTS,
  COMPONENTS_SOW,
  COMPONENTS_NON_SOW,
  HISTORICAL_DATA,
  CURRENT_RECORDS,
} from "./constants";

import InspectionField from "./components/InspectionField";
import {
  getPipelineEventTypeOptions,
  getPipelineEventPositionOptions,
  resolvePipelineEventDefault,
  formatPipelineEventDescription,
} from "./utils/pipelineEventOptions";
import { TapeManagementCard } from "./components/TapeManagementCard";
import { TapeLogEvents } from "./components/TapeLogEvents";
import { VideoInterface } from "./components/VideoInterface";
import { InspectionHeader } from "./components/InspectionHeader";
import { InspectionForm } from "./components/InspectionForm";
import { GeodeticParametersDialog } from "../pipeline-workspace/components/GeodeticParametersDialog";
import { SeabedSurveyGuiInline } from "@/app/dashboard/inspection/rov/components/SeabedSurveyGuiDialog";
import inspectionRegistry from "@/utils/types/inspection-types.json";
import { resolveInspectionType } from "@/utils/inspection-schema";
import { getReportHeaderData } from "@/utils/company-settings";
import { formatInspectionTypeName } from "@/utils/inspection-utils";

import { useWorkspaceReports } from "./hooks/useWorkspaceReports";
import { getAttachmentUrl } from "@/utils/attachment-utils";
import { WorkspaceResources } from "./components/WorkspaceResources";
import { useROVConnection } from "@/components/rov-connection-provider";
import { Layout, Model, TabNode, TabSetNode, Actions, DockLocation, IJsonModel } from "flexlayout-react";
import "flexlayout-react/style/dark.css";
import { DiverLogPanel } from "./_components/panels/DiverLogPanel";
import { DiverLogPanelPipeline } from "./_components/panels/DiverLogPanelPipeline";
import { VideoLogPanel } from "./_components/panels/VideoLogPanel";
import { TapeManagementCardPipeline } from "./components/TapeManagementCardPipeline";
import { InspectionFormPanel } from "./_components/panels/InspectionFormPanel";
import { EventsTablePanel } from "./_components/panels/EventsTablePanel";
import { ComponentListPanel } from "./_components/panels/ComponentListPanel";
import { PipelineEventMenuPanel } from "./_components/panels/PipelineEventMenuPanel";
import { HistoryDataPanel } from "./_components/panels/HistoryDataPanel";
import { PipelineInspectionInfoPanel } from "./_components/panels/PipelineInspectionInfoPanel";
import { QuickShortcutsPanel } from "./_components/panels/QuickShortcutsPanel";

const SYSTEM_RECORD_KEYS = [
  "tape_id", "tape_no", "chapter_no", "chapter",
  "dive_id", "dive_no", "deployment_no", "dive_job_id", "rov_job_id",
  "insp_id", "inspno", "comp_id", "component_id", "str_id", "structure_id",
  "counter", "fields", "component_overrides", "status", "has_anomaly"
];

export default function WorkspaceV2Page() {
  return (
    <Suspense
      fallback={
        <div className="p-10 flex min-h-screen items-center justify-center font-bold text-slate-500">
          Loading Cockpit...
        </div>
      }
    >
      <V10PreviewLayout />
    </Suspense>
  );
}

const supabase = createClient();

function V10PreviewLayout() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const queryClient = useQueryClient();
  
  const isPipeline = pathname?.includes("/pipeline-workspace") || false;

  const { profile, activeCompanyId } = useUserProfile();
  const jobPackId = searchParams.get("jobpack");
  const structureId = searchParams.get("structure");
  const sowIdFull = searchParams.get("sow");
  const sowId = sowIdFull?.split("-")[0];
  const targetReportNumber = searchParams.get("sowReport");
  const initialMode = searchParams.get("mode") as "DIVING" | "ROV" | null;
  const hasAutoDisconnectedRef = useRef(false);
  const hasAutoEditedRef = useRef(false);
  const lastResolvedParamsRef = useRef<string>("");
  const lastHeaderFetchedKeyRef = useRef<string>("");

  const jpParam = searchParams.get("jpName");
  const strParam = searchParams.get("structName");
  const sowParam = searchParams.get("sowReport");
  const jtParam = searchParams.get("jobType");

  // Header Data
  const [headerData, setHeaderData] = useState<{
    jobpackName: string;
    platformName: string;
    sowReportNo: string;
    jobType: string;
    structureType: "platform" | "pipeline";
    waterDepth: number;
    vessel: string;
    kp?: string;
    structureName?: string;
  }>({
    jobpackName: jpParam || (jobPackId ? `JP-${jobPackId}` : "N/A"),
    platformName: strParam || (structureId ? `Struct ${structureId}` : "N/A"),
    sowReportNo: sowParam || (sowId ? `SOW-${sowId}` : "N/A"),
    jobType: jtParam || "",
    structureType: "platform" as "platform" | "pipeline",
    waterDepth: 0,
    vessel: "N/A",
  });

  // Jotai State Sync for Dialog
  const [, setGlobalUrlId] = useAtom(urlId);
  const [, setGlobalUrlType] = useAtom(urlType);

  useEffect(() => {
    if (structureId) {
      setGlobalUrlId(Number(structureId));
      setGlobalUrlType("platform"); // Default; corrected in fetchHeaderInfo once structureType resolves
      const t = setTimeout(() => prefetchLineDrawingGeometry(structureId), 600);
      return () => clearTimeout(t);
    }
  }, [structureId, setGlobalUrlId, setGlobalUrlType]);

  // // Force-refresh SOW and Component lists upon entering/returning to this screen
  // useEffect(() => {
  //   if (queryClient && (structureId || sowIdFull)) {
  //     queryClient.invalidateQueries({ queryKey: ["sow-data"] });
  //   }
  // }, [queryClient, structureId, sowIdFull]);

  const compIdParam = searchParams.get("compId");
  const recordIdParam = searchParams.get("recordId");
  const modeParam = searchParams.get("mode") as "DIVING" | "ROV" | null;

  // Mode
  const [inspMethod, setInspMethod] = useState<"DIVING" | "ROV">(
    modeParam || initialMode || "DIVING"
  );
  const [isSeabedGuiOpen, setIsSeabedGuiOpen] = useState(false);
  const [isPipelineMapOpen, setIsPipelineMapOpen] = useState(false);
  const [isSummaryOpen, setIsSummaryOpen] = useState(false);
  const [isReportWizardOpen, setIsReportWizardOpen] = useState(false);
  const [isGeodeticDialogOpen, setIsGeodeticDialogOpen] = useState(false);

  // Pipeline Preset Settings (Direction & Location Scope)
  const [inspectionDirection, setInspectionDirection] = useState<"Increase KP" | "Reverse KP">(() => {
    if (typeof window !== "undefined") {
      return (localStorage.getItem("pipeline_insp_direction") as any) || "Increase KP";
    }
    return "Increase KP";
  });
  const [inspectionLocation, setInspectionLocation] = useState<"Pipeline" | "Crossing Line" | "Others">(() => {
    if (typeof window !== "undefined") {
      return (localStorage.getItem("pipeline_insp_location") as any) || "Pipeline";
    }
    return "Pipeline";
  });

  useEffect(() => {
    if (typeof window !== "undefined") {
      localStorage.setItem("pipeline_insp_direction", inspectionDirection);
    }
  }, [inspectionDirection]);

  useEffect(() => {
    if (typeof window !== "undefined") {
      localStorage.setItem("pipeline_insp_location", inspectionLocation);
    }
  }, [inspectionLocation]);

  const [deployments, setDeployments] = useState<any[]>([]);
  const [activeDep, setActiveDep] = useState<{
    id: string;
    jobNo?: string;
    name: string;
    raw?: any;
  } | null>(null);
  const [isReadyForComps, setIsReadyForComps] = useState(false);

  // User-scoped Workspace Session State Memory
  const getWorkspaceSessionKey = useCallback(() => {
    const uId = profile?.id || "default_user";
    const jp = jobPackId || "0";
    const st = structureId || "0";
    const sow = headerData?.sowReportNo || targetReportNumber || "ALL";
    const mode = inspMethod || "DIVING";
    return `workspace_user_session_${uId}_${jp}_${st}_${sow}_${mode}`;
  }, [profile?.id, jobPackId, structureId, headerData?.sowReportNo, targetReportNumber, inspMethod]);

  const loadUserSession = useCallback((): {
    lastActiveDepId?: string | number | null;
    lastActiveTapeId?: number | null;
    lastActiveTapeNo?: string | null;
    lastActiveChapter?: number | null;
    vidState?: "IDLE" | "RECORDING" | "PAUSED";
    vidTimer?: number;
  } | null => {
    if (typeof window === "undefined") return null;
    try {
      const raw = localStorage.getItem(getWorkspaceSessionKey());
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      console.warn("Failed to load user session", e);
      return null;
    }
  }, [getWorkspaceSessionKey]);

  const saveUserSession = useCallback(
    (partial: {
      lastActiveDepId?: string | number | null;
      lastActiveTapeId?: number | null;
      lastActiveTapeNo?: string | null;
      lastActiveChapter?: number | null;
      vidState?: "IDLE" | "RECORDING" | "PAUSED";
      vidTimer?: number;
    }) => {
      if (typeof window === "undefined") return;
      try {
        const key = getWorkspaceSessionKey();
        const current = localStorage.getItem(key);
        const parsed = current ? JSON.parse(current) : {};
        const updated = { ...parsed, ...partial, lastUpdated: Date.now() };
        localStorage.setItem(key, JSON.stringify(updated));
      } catch (e) {
        console.warn("Failed to save user session", e);
      }
    },
    [getWorkspaceSessionKey]
  );

  // Persist user active deployment to session
  useEffect(() => {
    if (activeDep?.id) {
      saveUserSession({
        lastActiveDepId: activeDep.id,
      });
    }
  }, [activeDep?.id, saveUserSession]);


  // Live session records
  const [currentRecords, setCurrentRecords] = useState<any[]>([]);
  const [allWorkspaceRecords, setAllWorkspaceRecords] = useState<any[]>([]);
  const [historicalRecords, setHistoricalRecords] = useState<any[]>([]);
  const [currentCompRecords, setCurrentCompRecords] = useState<any[]>([]);

  const [sortConfig, setSortConfig] = useState<{ key: string; direction: "asc" | "desc" }>({
    key: "inspection_date",
    direction: "desc",
  });

  const [unitSystem, setUnitSystem] = useState<"METRIC" | "IMPERIAL">("METRIC");
  const [recordSearchQuery, setRecordSearchQuery] = useState("");
  const [recordsOffset, setRecordsOffset] = useState(0);
  const [recordsLimit, setRecordsLimit] = useState(25);
  const [totalRecords, setTotalRecords] = useState(0);

  // Column Settings for Captured Events
  const [columnSettings, setColumnSettings] = useState(() => {
    const defaultCols = [
      { id: "inspection_date", label: "Date/Time", visible: true },
      { id: "event_name", label: "Event Name", visible: true },
      { id: "event_type", label: "Event Type", visible: true },
      { id: "event_position", label: "Event Position", visible: true },
      { id: "event_description", label: "Event Description", visible: true },
      { id: "type", label: "Spec Type", visible: true },
      { id: "component", label: "Component", visible: true },
      { id: "elev", label: "Elev/KP", visible: true },
      { id: "anomaly_ref", label: "Anom. Ref", visible: true },
      { id: "cp_reading", label: "CP (mV)", visible: true },
      { id: "cp_gradient", label: "CP Gradient", visible: false },
      { id: "heading", label: "Heading (°)", visible: false },
      { id: "dive_no", label: "Dive No", visible: true },
      { id: "tape_no", label: "Tape No", visible: true },
    ];
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("capturedEventsColumns");
      if (saved) {
        try {
          const parsed = JSON.parse(saved).map((p: any) => p.id === "cr_date" ? { ...p, id: "inspection_date" } : p);
          // Merge with defaults to ensure all keys exist
          const merged = defaultCols.map((dc) => {
            const s = parsed.find((p: any) => p.id === dc.id);
            return s ? { ...dc, ...s } : dc;
          });
          // Ensure new default columns are appended if missing from parsed saved list
          parsed.forEach((p: any) => {
            if (!merged.some(m => m.id === p.id)) {
              merged.push(p);
            }
          });
          return merged;
        } catch (e) {
          console.error("Error parsing columns", e);
        }
      }
    }
    return defaultCols;
  });

  useEffect(() => {
    localStorage.setItem("capturedEventsColumns", JSON.stringify(columnSettings));
  }, [columnSettings]);

  const handleMoveColumn = (index: number, direction: "up" | "down") => {
    const newCols = [...columnSettings];
    const targetIndex = direction === "up" ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= newCols.length) return;
    [newCols[index], newCols[targetIndex]] = [newCols[targetIndex], newCols[index]];
    setColumnSettings(newCols);
  };

  const toggleColumnVisibility = (id: string) => {
    setColumnSettings((prev) => prev.map((c) => (c.id === id ? { ...c, visible: !c.visible } : c)));
  };

  const activeTableColumns = useMemo(() => {
    const isPipe = Boolean(
      isPipeline ||
      headerData?.structureType === "pipeline" ||
      (typeof pathname === "string" && pathname.includes("pipeline")) ||
      searchParams.get("structure")?.toUpperCase().includes("PIPELINE")
    );
    return [
      { id: "status", label: "Status", fixed: true },
      ...columnSettings.filter((c) => {
        if (!c.visible) return false;
        if (isPipe) {
          if (c.id === "type" || c.id === "component") return false;
        } else {
          if (c.id === "event_name" || c.id === "event_type" || c.id === "event_position") return false;
        }
        return true;
      }),
    ];
  }, [columnSettings, isPipeline, headerData?.structureType, pathname, searchParams]);

  // --- DOCKABLE LAYOUT STATE ---
  const [layoutModel, setLayoutModel] = useState<Model | null>(null);
  const [layoutVersion, setLayoutVersion] = useState(0);
  const [videoLogExpanded, setVideoLogExpanded] = useState(false);
  const [isHeaderCollapsed, setIsHeaderCollapsed] = useState<boolean>(() => {
    if (typeof window !== "undefined") {
      return localStorage.getItem("insp_header_collapsed") === "true";
    }
    return false;
  });

  const handleToggleHeaderCollapse = () => {
    setIsHeaderCollapsed((prev) => {
      const next = !prev;
      if (typeof window !== "undefined") {
        localStorage.setItem("insp_header_collapsed", String(next));
      }
      return next;
    });
  };

  const isPipe = Boolean(
    isPipeline ||
    headerData?.structureType === "pipeline" ||
    (typeof pathname === "string" && pathname.includes("pipeline")) ||
    searchParams.get("structure")?.toUpperCase().includes("PIPELINE")
  );

  useEffect(() => {
    if (typeof window === "undefined") return;

    const stripPipelinePanelsFromLayout = (node: any): any => {
      if (!node) return null;
      if (node.component === "inspectionInfo" || node.component === "quickShortcuts") {
        return null;
      }
      if (Array.isArray(node.children)) {
        const filteredChildren = node.children
          .map(stripPipelinePanelsFromLayout)
          .filter(Boolean);
        if (filteredChildren.length === 0 && node.type === "tabset") {
          return null;
        }
        return { ...node, children: filteredChildren };
      }
      return node;
    };

    const storageKey = isPipe ? "pipeline-workspace-layout-v2" : "inspection-workspace-layout-v2";
    const savedLayout = localStorage.getItem(storageKey) || (!isPipe ? localStorage.getItem("inspection-workspace-layout-v2") : null);
    if (savedLayout && savedLayout !== "[object Object]" && savedLayout.startsWith("{")) {
      try {
        let parsed = JSON.parse(savedLayout);
        if (typeof parsed === "string") {
          parsed = JSON.parse(parsed);
        }
        if (!isPipe && parsed && parsed.layout) {
          parsed.layout = stripPipelinePanelsFromLayout(parsed.layout);
          if (Array.isArray(parsed.borders)) {
            parsed.borders = parsed.borders.map(stripPipelinePanelsFromLayout).filter(Boolean);
          }
        }

        const getComponentsInNode = (node: any): string[] => {
          if (!node) return [];
          const comps: string[] = [];
          if (node.component) comps.push(node.component);
          if (Array.isArray(node.children)) {
            for (const child of node.children) {
              comps.push(...getComponentsInNode(child));
            }
          }
          return comps;
        };

        const existingComps = [
          ...getComponentsInNode(parsed?.layout),
          ...(Array.isArray(parsed?.borders) ? parsed.borders.flatMap(getComponentsInNode) : []),
        ];

        // Only reset layout if it is completely empty/corrupted (at least 1 component must exist)
        if (existingComps.length === 0 || !parsed?.layout?.children || parsed.layout.children.length === 0) {
          console.warn("[Workspace] Stored layout is corrupted or empty, resetting to default layout.");
          localStorage.removeItem(storageKey);
          localStorage.removeItem("inspection-workspace-layout-v2");
          localStorage.removeItem("pipeline-workspace-layout-v2");
        } else if (parsed && parsed.layout && parsed.layout.children && parsed.layout.children.length > 0) {
          console.log("[DEBUG] Restoring layout from storage", parsed);
          if (!parsed.global) parsed.global = {};
          parsed.global.tabEnableClose = true;
          parsed.global.tabSetEnableMaximize = true;
          parsed.global.enableEdgeDock = true;
          if (!parsed.borders) {
            parsed.borders = [
              { type: "border", location: "left", size: 280, children: [] },
              { type: "border", location: "right", size: 300, children: [] },
              { type: "border", location: "bottom", size: 220, children: [] },
            ];
          }
          setLayoutModel(Model.fromJson(parsed));
          return;
        }
      } catch (e) {
        console.error("Failed to restore layout from storage", e);
      }
    }

    console.log("[DEBUG] Using default layout model");
    const defaultModel: IJsonModel = {
      global: { 
        tabEnableClose: true, 
        tabSetEnableMaximize: true,
        tabSetEnableDivide: true,
        tabSetEnableDrop: true,
        enableEdgeDock: true,
      },
      borders: [
        { type: "border", location: "left", size: 280, children: [] },
        { type: "border", location: "right", size: 300, children: [] },
        { type: "border", location: "bottom", size: 220, children: [] },
      ],
      layout: {
        type: "row",
        weight: 100,
        children: [
          {
            type: "row",
            weight: 18,
            children: [
              {
                type: "tabset",
                weight: 35,
                children: [
                  { type: "tab", name: inspMethod === "DIVING" ? "Diver Log" : "ROV Log", component: "opsLog" },
                ],
              },
              {
                type: "tabset",
                weight: 35,
                children: [
                  { type: "tab", name: "Video Log", component: "videoLog" },
                ],
              },
              {
                type: "tabset",
                weight: 30,
                children: [
                  { type: "tab", name: "Photo / Video Grab", component: "videoPreview" },
                ],
              },
            ],
          },
          {
            type: "row",
            weight: 62,
            children: [
              {
                type: "tabset",
                weight: 100,
                children: [
                  { type: "tab", name: "Inspection Form", component: "form" },
                ],
              },
            ],
          },
          {
            type: "row",
            weight: 20,
            children: [
              {
                type: "tabset",
                weight: 25,
                children: [
                  { type: "tab", name: "Captured Events", component: "events" },
                ],
              },
              {
                type: "tabset",
                weight: 30,
                children: [
                  { type: "tab", name: isPipe ? "Event Menu" : "Component List", component: "components" },
                ],
              },
              ...(isPipe ? [
                {
                  type: "tabset" as const,
                  weight: 22,
                  children: [
                    { type: "tab" as const, name: "Inspection Info", component: "inspectionInfo" },
                    { type: "tab" as const, name: "Quick Log", component: "quickShortcuts" },
                  ],
                }
              ] : []),
              {
                type: "tabset",
                weight: 23,
                children: [
                  { type: "tab", name: "History Data", component: "history" },
                ],
              },
            ],
          },
        ],
      },
    };
    setLayoutModel(Model.fromJson(defaultModel));
  }, [isPipe, inspMethod]);

  const onLayoutChange = useCallback((model: Model) => {
    const storageKey = isPipe ? "pipeline-workspace-layout-v2" : "inspection-workspace-layout-v2";
    try {
      localStorage.setItem(storageKey, JSON.stringify(model.toJson()));
    } catch (e) {}
    setLayoutModel(model);
    setLayoutVersion((v) => v + 1);
  }, [isPipe]);

  const handleResetLayout = useCallback(() => {
    if (confirm("Are you sure you want to reset the cockpit layout to default? All panel positions will be restored.")) {
      const storageKey = isPipe ? "pipeline-workspace-layout-v2" : "inspection-workspace-layout-v2";
      localStorage.removeItem(storageKey);
      localStorage.removeItem("inspection-workspace-layout-v2");
      localStorage.removeItem("pipeline-workspace-layout-v2");
      window.location.reload();
    }
  }, [isPipe]);

  // Track closed floating/docked panels so user can reopen individually from Dock Settings
  const allWorkspacePanels = useMemo(() => {
    const list = [
      { id: "opsLog", name: inspMethod === "DIVING" ? "Diver Log" : "ROV Log" },
      { id: "videoLog", name: "Video Log" },
      { id: "videoPreview", name: "Photo / Video Grab" },
      { id: "form", name: "Inspection Form" },
      { id: "events", name: "Captured Events" },
      { id: "components", name: isPipe ? "Event Menu" : "Component List" },
      { id: "history", name: "History Data" },
    ];
    if (isPipe) {
      list.push({ id: "inspectionInfo", name: "Inspection Info" });
      list.push({ id: "quickShortcuts", name: "Quick Log" });
    }
    return list;
  }, [inspMethod, isPipe]);

  const closedPanels = useMemo(() => {
    if (!layoutModel) return [];
    const openComponents = new Set<string>();

    try {
      layoutModel.visitNodes((node) => {
        if (node.getType() === "tab") {
          const comp = (node as TabNode).getComponent();
          if (comp) {
            openComponents.add(comp);
          }
        }
      });
    } catch (e) {
      console.error("Error visiting layout nodes", e);
    }

    try {
      const json = layoutModel.toJson();
      const visitJsonNode = (node: any) => {
        if (!node) return;
        if (node.component) {
          openComponents.add(node.component);
        }
        if (Array.isArray(node.children)) {
          node.children.forEach(visitJsonNode);
        }
      };
      if (json.layout) visitJsonNode(json.layout);
      if (json.borders && Array.isArray(json.borders)) {
        json.borders.forEach(visitJsonNode);
      }
    } catch (e) {
      console.error("Error inspecting layout json", e);
    }

    return allWorkspacePanels.filter((p) => !openComponents.has(p.id));
  }, [layoutModel, layoutVersion, allWorkspacePanels]);

  const handleRestorePanel = useCallback((panelId: string) => {
    if (!layoutModel) return;
    try {
      const panelInfo = allWorkspacePanels.find((p) => p.id === panelId);
      const tabName = panelInfo?.name || panelId;
      const newTabJson = { type: "tab", name: tabName, component: panelId, enableClose: true };

      // Preferred sibling associations for natural docking locations
      const leftPanels = ["opsLog", "videoLog", "videoPreview"];
      const rightPanels = ["events", "components", "history", "inspectionInfo", "quickShortcuts"];
      const targetSiblings = leftPanels.includes(panelId)
        ? leftPanels.filter((id) => id !== panelId)
        : rightPanels.includes(panelId)
        ? rightPanels.filter((id) => id !== panelId)
        : ["form"];

      let targetTabSetId: string | null = null;

      // 1. Search for a tabset containing a sibling panel
      layoutModel.visitNodes((node) => {
        if (!targetTabSetId && node.getType() === "tabset") {
          const tabsetNode = node as TabSetNode;
          const children = tabsetNode.getChildren();
          const hasSibling = children.some((child) => {
            if (child.getType() === "tab") {
              const comp = (child as TabNode).getComponent();
              return comp && targetSiblings.includes(comp);
            }
            return false;
          });
          if (hasSibling) {
            targetTabSetId = tabsetNode.getId();
          }
        }
      });

      // 2. If no sibling tabset found, find active tabset or first tabset
      if (!targetTabSetId) {
        const activeTabset = layoutModel.getActiveTabset();
        if (activeTabset) {
          targetTabSetId = activeTabset.getId();
        } else {
          const firstTabset = layoutModel.getFirstTabSet();
          if (firstTabset) {
            targetTabSetId = firstTabset.getId();
          }
        }
      }

      // 3. If any tabset node found, add the tab directly via FlexLayout Actions
      if (targetTabSetId) {
        layoutModel.doAction(Actions.addNode(newTabJson, targetTabSetId, DockLocation.CENTER, -1, true));
      } else {
        // 4. If no tabsets exist (all were closed), add to root row
        const rootRow = layoutModel.getRootRow();
        if (rootRow) {
          layoutModel.doAction(Actions.addNode(newTabJson, rootRow.getId(), DockLocation.CENTER, -1, true));
        } else {
          // 5. Fallback json construction
          const json = layoutModel.toJson();
          if (!json.layout) {
            json.layout = { type: "row", weight: 100, children: [] };
          }
          if (!Array.isArray(json.layout.children)) {
            json.layout.children = [];
          }
          json.layout.children.push({
            type: "tabset",
            weight: 50,
            children: [newTabJson],
          });
          const restoredModel = Model.fromJson(json);
          setLayoutModel(restoredModel);
        }
      }

      const storageKey = isPipe ? "pipeline-workspace-layout-v2" : "inspection-workspace-layout-v2";
      try {
        localStorage.setItem(storageKey, JSON.stringify(layoutModel.toJson()));
      } catch (e) {}

      setLayoutModel(layoutModel);
      setLayoutVersion((v) => v + 1);
      toast.success(`Restored ${tabName} to dock panel`);
    } catch (err) {
      console.error("Failed to restore panel", err);
      toast.error("Could not restore panel. Resetting layout may be required.");
    }
  }, [layoutModel, allWorkspacePanels, isPipe]);

  const handleRestoreAllPanels = useCallback(() => {
    if (!layoutModel || closedPanels.length === 0) return;
    closedPanels.forEach((p) => {
      handleRestorePanel(p.id);
    });
  }, [layoutModel, closedPanels, handleRestorePanel]);


  // Fetch Global Unit Preference
  useEffect(() => {
    async function fetchSettings() {
      try {
        const { data } = await supabase.from("company_settings").select("def_unit").single();
        if (data?.def_unit) {
          setUnitSystem(data.def_unit as "METRIC" | "IMPERIAL");
        }
      } catch (e) {
        console.error("Error fetching unit preference:", e);
      }
    }
    fetchSettings();
  }, [supabase]);

  // Handle sorting for Captured Events
  const handleSort = (key: string) => {
    setSortConfig((prev) => {
      if (prev.key === key) {
        return { key, direction: prev.direction === "asc" ? "desc" : "asc" };
      }
      return { key, direction: "asc" };
    });
  };

  const sortedRecords = useMemo(() => {
    const baseSource = (allWorkspaceRecords && allWorkspaceRecords.length > 0)
      ? allWorkspaceRecords
      : currentRecords;
    if (!baseSource || baseSource.length === 0) return [];

    // Filter out calibration/test records and isolate strictly to active inspection mode (DIVING vs ROV)
    const excludedCodes = ["RCPCLB", "RUTCLB", "CPCLB", "UTCLB"];
    const filtered = baseSource.filter((r: any) => {
      const code = r.inspection_type_code || r.inspection_type?.code;
      if (excludedCodes.includes(code)) return false;
      return doesRecordMatchMode(r, inspMethod);
    });

    const sortableRecords = [...filtered];
    sortableRecords.sort((a, b) => {
      let aVal: any;
      let bVal: any;

      switch (sortConfig.key) {
        case "inspection_date":
          const aDateTime = new Date(`${a.inspection_date || "1970-01-01"}T${a.inspection_time || "00:00:00"}`).getTime();
          const bDateTime = new Date(`${b.inspection_date || "1970-01-01"}T${b.inspection_time || "00:00:00"}`).getTime();
          aVal = aDateTime;
          bVal = bDateTime;
          break;
        case "type":
          aVal = (a.inspection_type?.name || "").toLowerCase();
          bVal = (b.inspection_type?.name || "").toLowerCase();
          break;
        case "component":
          aVal = (a.structure_components?.q_id || "").toLowerCase();
          bVal = (b.structure_components?.q_id || "").toLowerCase();
          break;
        case "elev":
          const aE = parseFloat(a.elevation);
          const bE = parseFloat(b.elevation);
          aVal = isNaN(aE) ? a.fp_kp || "" : aE;
          bVal = isNaN(bE) ? b.fp_kp || "" : bE;
          break;
        case "status":
          // Priority: Anomaly > Incomplete > Completed
          const getStatusWeight = (r: any) => {
            if (r.has_anomaly) return 3;
            if (r.status === "INCOMPLETE") return 2;
            if (r.status === "COMPLETED") return 1;
            return 0;
          };
          aVal = getStatusWeight(a);
          bVal = getStatusWeight(b);
          break;
        case "anomaly_ref":
          aVal = (a.insp_anomalies?.[0]?.anomaly_ref_no || "").toLowerCase();
          bVal = (b.insp_anomalies?.[0]?.anomaly_ref_no || "").toLowerCase();
          break;
        case "cp_reading":
          const aCp = parseFloat(
            a.inspection_data?.cp_rdg ??
              a.inspection_data?.cp_reading_mv ??
              a.inspection_data?.cp ??
              a.inspection_data?.cp_reading ??
              ""
          );
          const bCp = parseFloat(
            b.inspection_data?.cp_rdg ??
              b.inspection_data?.cp_reading_mv ??
              b.inspection_data?.cp ??
              b.inspection_data?.cp_reading ??
              ""
          );
          aVal = isNaN(aCp) ? -Infinity : aCp;
          bVal = isNaN(bCp) ? -Infinity : bCp;
          break;
        case "cp_gradient":
          const aCpg = parseFloat(
            a.inspection_data?.cp_fg_rdg ??
              a.inspection_data?.cp_gradient ??
              a.inspection_data?.cp_fg ??
              ""
          );
          const bCpg = parseFloat(
            b.inspection_data?.cp_fg_rdg ??
              b.inspection_data?.cp_gradient ??
              b.inspection_data?.cp_fg ??
              ""
          );
          aVal = isNaN(aCpg) ? -Infinity : aCpg;
          bVal = isNaN(bCpg) ? -Infinity : bCpg;
          break;
        case "heading":
          const aHdg = parseFloat(
            a.inspection_data?.heading ??
              a.inspection_data?.rov_heading ??
              ""
          );
          const bHdg = parseFloat(
            b.inspection_data?.heading ??
              b.inspection_data?.rov_heading ??
              ""
          );
          aVal = isNaN(aHdg) ? -Infinity : aHdg;
          bVal = isNaN(bHdg) ? -Infinity : bHdg;
          break;
        case "dive_no":
          aVal = (a.insp_dive_jobs?.job_no || a.insp_rov_jobs?.job_no || a.dive_no || a.deployment_no || "").toLowerCase();
          bVal = (b.insp_dive_jobs?.job_no || b.insp_rov_jobs?.job_no || b.dive_no || b.deployment_no || "").toLowerCase();
          break;
        case "tape_no":
          aVal = (a.insp_video_tapes?.tape_no || a.tape_no || a.inspection_data?.tape_no || "").toLowerCase();
          bVal = (b.insp_video_tapes?.tape_no || b.tape_no || b.inspection_data?.tape_no || "").toLowerCase();
          break;
        default:
          aVal = a[sortConfig.key];
          bVal = b[sortConfig.key];
      }

      if (aVal < bVal) return sortConfig.direction === "asc" ? -1 : 1;
      if (aVal > bVal) return sortConfig.direction === "asc" ? 1 : -1;
      return 0;
    });

    return sortableRecords;
  }, [allWorkspaceRecords, currentRecords, sortConfig, inspMethod]);

  // Search Matching Mode ("ANY" | "ALL" | "EXACT")
  const [searchMode, setSearchMode] = useState<"ANY" | "ALL" | "EXACT">("ALL");

  const displayRecords = useMemo(() => {
    const rawQuery = recordSearchQuery.trim();
    if (!rawQuery) return sortedRecords;

    // Filter out calibration/test records and isolate strictly to active inspection mode (DIVING vs ROV)
    const excludedCodes = ["RCPCLB", "RUTCLB", "CPCLB", "UTCLB"];
    const baseSource = (allWorkspaceRecords && allWorkspaceRecords.length > 0)
      ? allWorkspaceRecords
      : currentRecords;

    const sourceRecords = baseSource.filter((r: any) => {
      const code = r.inspection_type_code || r.inspection_type?.code;
      if (excludedCodes.includes(code)) return false;
      return doesRecordMatchMode(r, inspMethod);
    });

    // 1. Helper to extract structured component metadata safely
    const extractCompMetadata = (comp: any) => {
      if (!comp) return {};
      let md = comp.metadata;
      if (typeof md === "string") {
        try {
          md = JSON.parse(md);
        } catch (e) {
          md = {};
        }
      }
      return md || {};
    };

    // 2. Comprehensive search text and field extractor
    const getSearchableFields = (r: any) => {
      const comp = r.structure_components || r.component || {};
      const cMeta = extractCompMetadata(comp);
      const d = r.inspection_data || r.inspection_dat || {};
      
      const qid = String(comp.q_id || comp.id_no || comp.name || r.qid || "").trim();
      const compCode = String(comp.code || comp.component_type || "").trim();
      const compName = String(comp.name || r.component_name || "").trim();
      
      // Structural hierarchy & framing members
      const sLeg = String(cMeta.start_leg || cMeta.s_leg || cMeta.leg_1 || cMeta.StartLeg || comp.start_leg || "").trim();
      const fLeg = String(cMeta.end_leg || cMeta.f_leg || cMeta.leg_2 || cMeta.EndLeg || comp.end_leg || "").trim();
      const legNo = String(cMeta.leg_no || cMeta.leg || cMeta.leg_name || comp.leg_no || comp.leg || "").trim();
      const sNode = String(cMeta.start_node || cMeta.s_node || cMeta.node_1 || comp.start_node || "").trim();
      const fNode = String(cMeta.end_node || cMeta.f_node || cMeta.node_2 || comp.end_node || "").trim();
      const face = String(comp.face || cMeta.face || cMeta.face_name || cMeta.face_code || d.platform_face || "").trim();
      const level = String(cMeta.level || cMeta.level_name || "").trim();

      // Scour & inspection specifics
      const scourLoc = String(d.scour_location || "").trim();
      const scourDepth = d.scour_depth !== undefined && d.scour_depth !== null ? String(d.scour_depth).trim() : "";
      const exposedPile = String(d.Exposed_pile || d.exposed_pile || "").trim();
      const burial = d.Burial_percent !== undefined && d.Burial_percent !== null ? String(d.Burial_percent).trim() : "";
      
      // Observations, findings and descriptions
      const eventDesc = String(d.event_description || r.description || d.findings || r.observation || d.comments || d.remarks || d.raw_descr || "").trim();
      const eventName = String(d.event_name || d.actionName || d.event || d.name || "").trim();
      const eventType = String(d.event_type || d.raw_type || d.type || "").trim();
      const eventPos = String(d.event_position || d.position || d.clock_position || d.side || "").trim();
      
      // Inspection Type
      const typeName = String(r.inspection_type?.name || "").trim();
      const typeCode = String(r.inspection_type_code || r.inspection_type?.code || "").trim();
      
      // Status & Anomalies
      const status = String(r.status || "").trim();
      const anoms = r.insp_anomalies || [];
      const anomRefs = anoms.map((a: any) => a.anomaly_ref_no).filter(Boolean);
      const anomDescs = anoms.map((a: any) => a.defect_description).filter(Boolean);
      const anomPriorities = anoms.map((a: any) => a.priority_code ? `P${a.priority_code} Priority ${a.priority_code}` : "").filter(Boolean);
      
      // Depth / Elevation / CP / Job / Tape
      const waterDepth = String(d.water_depth || d.measured_depth || d.corrected_depth || r.elevation || "").trim();
      const cpVal = String(d.cp_rdg ?? d.cp_reading_mv ?? d.cp_reading ?? d.cp ?? "").trim();
      const jobNo = String(r.insp_dive_jobs?.job_no || r.insp_rov_jobs?.job_no || r.dive_no || r.deployment_no || "").trim();
      const operator = String(r.insp_dive_jobs?.diver_name || r.insp_rov_jobs?.rov_operator || "").trim();
      const tapeNo = String(r.insp_video_tapes?.tape_no || r.tape_no || r.inspection_data?.tape_no || "").trim();
      const sowReportNo = String(r.sow_report_no || "").trim();

      // Date / Time
      const dateStr = r.inspection_date ? String(r.inspection_date).trim() : "";
      const timeStr = r.inspection_time ? String(r.inspection_time).trim() : "";

      return {
        qid,
        compCode,
        compName,
        sLeg,
        fLeg,
        legNo,
        sNode,
        fNode,
        face,
        level,
        scourLoc,
        scourDepth,
        exposedPile,
        burial,
        eventDesc,
        eventName,
        eventType,
        eventPos,
        typeName,
        typeCode,
        status,
        anomRefs,
        anomDescs,
        anomPriorities,
        waterDepth,
        cpVal,
        jobNo,
        operator,
        tapeNo,
        sowReportNo,
        dateStr,
        timeStr,
        rawInspectionData: d,
      };
    };

    // 3. Smart Evaluator
    const evaluateRecord = (r: any, qStr: string, mode: "ANY" | "ALL" | "EXACT") => {
      const f = getSearchableFields(r);
      const qLower = qStr.toLowerCase().trim();
      
      // Build searchable tokens
      const tokens: string[] = [];
      const add = (...items: any[]) => {
        items.forEach(item => {
          if (!item) return;
          if (Array.isArray(item)) item.forEach(sub => add(sub));
          else if (typeof item === "object") Object.values(item).forEach(v => add(v));
          else {
            const s = String(item).toLowerCase().trim();
            if (s) tokens.push(s);
          }
        });
      };

      add(
        f.qid, f.compCode, f.compName,
        f.sLeg && `leg ${f.sLeg}`, f.sLeg && `leg: ${f.sLeg}`, f.sLeg,
        f.fLeg && `leg ${f.fLeg}`, f.fLeg && `leg: ${f.fLeg}`, f.fLeg,
        f.legNo && `leg ${f.legNo}`, f.legNo && `leg: ${f.legNo}`, f.legNo,
        f.sNode && `node ${f.sNode}`, f.sNode,
        f.fNode && `node ${f.fNode}`, f.fNode,
        f.face && `face ${f.face}`, f.face,
        f.level && `level ${f.level}`, f.level,
        f.scourLoc,
        f.scourDepth && `${f.scourDepth} mm`, f.scourDepth && `${f.scourDepth}mm`, f.scourDepth,
        f.exposedPile,
        f.exposedPile.toLowerCase().includes("no") && "no exposed pile observed",
        f.exposedPile.toLowerCase().includes("no") && "not exposed",
        f.burial && `${f.burial}%`, f.burial,
        f.eventDesc,
        f.eventName,
        f.eventType,
        f.eventPos,
        f.typeName,
        f.typeCode,
        f.status,
        f.status === "COMPLETED" && "complete completed",
        (r.has_anomaly || f.anomRefs.length > 0) && "anomaly defect anom",
        f.anomRefs,
        f.anomDescs,
        f.anomPriorities,
        f.waterDepth && `${f.waterDepth}m`, f.waterDepth && `${f.waterDepth} m`, f.waterDepth,
        f.cpVal && `${f.cpVal}mv`, f.cpVal && `${f.cpVal} mv`, f.cpVal,
        f.jobNo && `job ${f.jobNo}`, f.jobNo && `dive ${f.jobNo}`, f.jobNo,
        f.operator,
        f.tapeNo && `tape ${f.tapeNo}`, f.tapeNo,
        f.sowReportNo,
        f.dateStr,
        f.timeStr
      );

      // Date variants
      if (f.dateStr) {
        const dMatch = f.dateStr.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
        if (dMatch) {
          const y = dMatch[1];
          const mIdx = parseInt(dMatch[2], 10) - 1;
          const d = dMatch[3].padStart(2, "0");
          const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
          const fullMonths = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
          const mShort = months[mIdx] || "";
          const mFull = fullMonths[mIdx] || "";
          add(`${d} ${mShort} ${y}`, `${d} ${mFull} ${y}`, `${mShort} ${y}`, `${mFull} ${y}`, y);
        }
      }

      add(f.rawInspectionData);
      const allText = tokens.join(" ");

      // EXACT MATCH MODE
      if (mode === "EXACT") {
        if (allText.includes(qLower)) return 100;
        return 0;
      }

      // Parse quoted phrases
      const phraseRegex = /"([^"]+)"|'([^']+)'/g;
      const phrases: string[] = [];
      let pMatch;
      while ((pMatch = phraseRegex.exec(qLower)) !== null) {
        phrases.push((pMatch[1] || pMatch[2]).trim());
      }
      const unquoted = qLower.replace(phraseRegex, " ").trim();
      const terms = unquoted.split(/\s+/).filter(Boolean);

      let score = 0;
      if (allText.includes(qLower)) {
        score += 80;
        if (f.qid.toLowerCase().includes(qLower)) score += 100;
        if (f.scourLoc.toLowerCase().includes(qLower)) score += 60;
        if (f.eventDesc.toLowerCase().includes(qLower)) score += 40;
        if (f.typeName.toLowerCase().includes(qLower)) score += 40;
      }

      // Structural leg targeting logic (e.g. "leg a1", "leg: a1", "leg-a1")
      const legMatch = qLower.match(/\bleg\s*[:\- ]*\s*([a-z0-9]+)\b/i);
      if (legMatch && legMatch[1]) {
        const targetLeg = legMatch[1].toLowerCase();
        const matchesLeg = 
          f.qid.toLowerCase().includes(`leg ${targetLeg}`) ||
          f.qid.toLowerCase().includes(`leg:${targetLeg}`) ||
          f.qid.toLowerCase().includes(`-${targetLeg}`) ||
          f.qid.toLowerCase().endsWith(targetLeg) ||
          f.sLeg.toLowerCase() === targetLeg ||
          f.fLeg.toLowerCase() === targetLeg ||
          f.legNo.toLowerCase() === targetLeg ||
          f.scourLoc.toLowerCase().includes(targetLeg) ||
          f.eventDesc.toLowerCase().includes(`leg ${targetLeg}`) ||
          f.eventDesc.toLowerCase().includes(`leg: ${targetLeg}`);

        if (matchesLeg) {
          score += 150;
        } else if (mode === "ALL" && phrases.length === 0 && terms.length <= 2) {
          // If query was strictly "Leg A1" and this record does not belong to Leg A1, exclude
          return 0;
        }
      }

      // ANY MATCH MODE
      if (mode === "ANY") {
        let anyMatched = false;
        phrases.forEach(p => {
          if (allText.includes(p)) { anyMatched = true; score += 50; }
        });
        terms.forEach(t => {
          if (allText.includes(t)) { anyMatched = true; score += 20; }
        });
        return anyMatched ? Math.max(score, 10) : 0;
      }

      // ALL MATCH MODE (Default)
      for (const p of phrases) {
        if (!allText.includes(p)) return 0;
        score += 50;
      }

      for (const t of terms) {
        if (!allText.includes(t)) return 0;
        score += 20;
      }

      return Math.max(score, 10);
    };

    // Filter and score records
    const scoredRecords: { record: any; score: number }[] = [];
    sourceRecords.forEach((r: any) => {
      const score = evaluateRecord(r, rawQuery, searchMode);
      if (score > 0) {
        scoredRecords.push({ record: r, score });
      }
    });

    // Sort matching records according to active sortConfig with relevance score secondary
    scoredRecords.sort((itemA, itemB) => {
      const a = itemA.record;
      const b = itemB.record;
      let aVal: any;
      let bVal: any;

      switch (sortConfig.key) {
        case "inspection_date": {
          const aDateTime = new Date(`${a.inspection_date || "1970-01-01"}T${a.inspection_time || "00:00:00"}`).getTime();
          const bDateTime = new Date(`${b.inspection_date || "1970-01-01"}T${b.inspection_time || "00:00:00"}`).getTime();
          aVal = aDateTime;
          bVal = bDateTime;
          break;
        }
        case "type":
          aVal = (a.inspection_type?.name || "").toLowerCase();
          bVal = (b.inspection_type?.name || "").toLowerCase();
          break;
        case "component":
          aVal = (a.structure_components?.q_id || "").toLowerCase();
          bVal = (b.structure_components?.q_id || "").toLowerCase();
          break;
        case "elev":
          const aE = parseFloat(a.elevation);
          const bE = parseFloat(b.elevation);
          aVal = isNaN(aE) ? a.fp_kp || "" : aE;
          bVal = isNaN(bE) ? b.fp_kp || "" : bE;
          break;
        case "status": {
          const getStatusWeight = (rec: any) => {
            if (rec.has_anomaly || (rec.insp_anomalies && rec.insp_anomalies.length > 0)) return 3;
            if (rec.status === "INCOMPLETE") return 2;
            if (rec.status === "COMPLETED") return 1;
            return 0;
          };
          aVal = getStatusWeight(a);
          bVal = getStatusWeight(b);
          break;
        }
        case "anomaly_ref":
          aVal = (a.insp_anomalies?.[0]?.anomaly_ref_no || "").toLowerCase();
          bVal = (b.insp_anomalies?.[0]?.anomaly_ref_no || "").toLowerCase();
          break;
        case "cp_reading": {
          const aCp = parseFloat(
            a.inspection_data?.cp_rdg ??
              a.inspection_data?.cp_reading_mv ??
              a.inspection_data?.cp ??
              a.inspection_data?.cp_reading ??
              ""
          );
          const bCp = parseFloat(
            b.inspection_data?.cp_rdg ??
              b.inspection_data?.cp_reading_mv ??
              b.inspection_data?.cp ??
              b.inspection_data?.cp_reading ??
              ""
          );
          aVal = isNaN(aCp) ? -Infinity : aCp;
          bVal = isNaN(bCp) ? -Infinity : bCp;
          break;
        }
        case "cp_gradient": {
          const aCpg = parseFloat(
            a.inspection_data?.cp_fg_rdg ??
              a.inspection_data?.cp_gradient ??
              a.inspection_data?.cp_fg ??
              ""
          );
          const bCpg = parseFloat(
            b.inspection_data?.cp_fg_rdg ??
              b.inspection_data?.cp_gradient ??
              b.inspection_data?.cp_fg ??
              ""
          );
          aVal = isNaN(aCpg) ? -Infinity : aCpg;
          bVal = isNaN(bCpg) ? -Infinity : bCpg;
          break;
        }
        case "heading": {
          const aHdg = parseFloat(
            a.inspection_data?.heading ??
              a.inspection_data?.rov_heading ??
              ""
          );
          const bHdg = parseFloat(
            b.inspection_data?.heading ??
              b.inspection_data?.rov_heading ??
              ""
          );
          aVal = isNaN(aHdg) ? -Infinity : aHdg;
          bVal = isNaN(bHdg) ? -Infinity : bHdg;
          break;
        }
        case "dive_no":
          aVal = (a.insp_dive_jobs?.job_no || a.insp_rov_jobs?.job_no || "").toLowerCase();
          bVal = (b.insp_dive_jobs?.job_no || b.insp_rov_jobs?.job_no || "").toLowerCase();
          break;
        case "tape_no":
          aVal = (a.insp_video_tapes?.tape_no || "").toLowerCase();
          bVal = (b.insp_video_tapes?.tape_no || "").toLowerCase();
          break;
        default:
          aVal = a[sortConfig.key];
          bVal = b[sortConfig.key];
      }

      if (aVal < bVal) return sortConfig.direction === "asc" ? -1 : 1;
      if (aVal > bVal) return sortConfig.direction === "asc" ? 1 : -1;
      return itemB.score - itemA.score; // Rank by relevance when sort values tie
    });

    return scoredRecords.map((item) => item.record);
  }, [sortedRecords, allWorkspaceRecords, currentRecords, recordSearchQuery, searchMode, sortConfig, inspMethod]);

  // Paginated window for silky smooth 60 FPS table rendering (0ms in-memory page flips)
  const pagedDisplayRecords = useMemo(() => {
    return displayRecords.slice(recordsOffset, recordsOffset + recordsLimit);
  }, [displayRecords, recordsOffset, recordsLimit]);

  const [isSearchingWorkspace, setIsSearchingWorkspace] = useState(false);

  const fetchFullWorkspaceRecords = useCallback(async () => {
    if (!jobPackId || isNaN(Number(jobPackId))) return;
    try {
      setIsSearchingWorkspace(true);
      const rawStructureId = structureId?.includes("-") ? structureId.split("-")[1] : structureId;
      const numStrId = rawStructureId && !isNaN(Number(rawStructureId)) ? Number(rawStructureId) : null;
      const numJpId = parseInt(jobPackId);

      const activeReportNo = (headerData.sowReportNo && headerData.sowReportNo !== "N/A" && headerData.sowReportNo !== "Unknown Report")
        ? headerData.sowReportNo
        : (targetReportNumber || sowParam);

      // Call high-performance backend API with enriched joins & pre-computed attachment counts
      const params = new URLSearchParams({
        jobpack_id: String(numJpId),
        structure_id: String(numStrId || ""),
        all: "true",
      });
      if (activeReportNo && activeReportNo !== "N/A" && activeReportNo !== "Unknown Report") {
        params.append("sow_report_no", activeReportNo);
      }

      const res = await fetch(`/api/inspection-records?${params.toString()}`);
      if (!res.ok) {
        throw new Error(`Failed to fetch workspace records: HTTP ${res.status}`);
      }
      const json = await res.json();
      const records = Array.isArray(json?.data) ? json.data : [];

      const formatted = records.map((r: any) => ({
        ...r,
        inspection_type: r.inspection_type
          ? {
              ...r.inspection_type,
              name: formatInspectionTypeName(r.inspection_type.name),
            }
          : null,
      }));

      setAllWorkspaceRecords(formatted);
      setTotalRecords(formatted.length);
    } catch (err) {
      console.error("[Search] fetchFullWorkspaceRecords error:", err);
    } finally {
      setIsSearchingWorkspace(false);
    }
  }, [jobPackId, structureId, headerData.sowReportNo, targetReportNumber, sowParam]);

  // Pre-load all workspace records in the background so search is instant & complete
  useEffect(() => {
    if (jobPackId && structureId) {
      fetchFullWorkspaceRecords();
    }
  }, [jobPackId, structureId, headerData.sowReportNo, fetchFullWorkspaceRecords]);

  // If user searches while not yet loaded, trigger fetch
  useEffect(() => {
    if (recordSearchQuery.trim() !== "" && allWorkspaceRecords.length === 0 && !isSearchingWorkspace) {
      fetchFullWorkspaceRecords();
    }
  }, [recordSearchQuery, allWorkspaceRecords.length, isSearchingWorkspace, fetchFullWorkspaceRecords]);

  const [isFetchingDeps, setIsFetchingDeps] = useState(true);
  const [isDeploymentValid, setIsDeploymentValid] = useState(true);
  const [syncLoading, setSyncLoading] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [componentsSow, setComponentsSow] = useState<any[]>([]);
  const [componentsNonSow, setComponentsNonSow] = useState<any[]>([]);
  const [allComps, setAllComps] = useState<any[]>([]);

  // Operations State
  const [currentMovement, setCurrentMovement] = useState<string>("Awaiting Deployment");
  const [vidState, setVidState] = useState<"IDLE" | "RECORDING" | "PAUSED">("IDLE");
  const [videoVisible, setVideoVisible] = useState(true);
  const [streamActive, setStreamActive] = useState(false);
  const [showVideoActionPrompt, setShowVideoActionPrompt] = useState(false);

  // Component Target Tab Mode
  const [compView, setCompView] = useState<"LIST" | "MODEL_3D">("LIST");
  const [tapeLogExpanded, setTapeLogExpanded] = useState(false);
  const [compSearchTerm, setCompSearchTerm] = useState("");
  const [specDialogOpen, setSpecDialogOpen] = useState(false);
  const [compSpecDialogOpen, setCompSpecDialogOpen] = useState(false);

  // Dynamic Form ID for scrolling
  const FORM_AREA_ID = "inspection-form-area";

  const [vidTimer, setVidTimer] = useState(0);
  const [tapeNo, setTapeNo] = useState("VDO-03-2026");
  const [tapeId, setTapeId] = useState<number | null>(null);
  const [activeChapter, setActiveChapter] = useState(1);
  const [videoEvents, setVideoEvents] = useState<any[]>([]);
  const [jobTapes, setJobTapes] = useState<any[]>([]);
  const isLoggingRef = useRef(false);
  const tapeIdRef = useRef<number | null>(tapeId);
  const tapeNoRef = useRef<string>(tapeNo);
  const activeChapterRef = useRef<number>(activeChapter);

  useEffect(() => {
    tapeIdRef.current = tapeId;
  }, [tapeId]);
  useEffect(() => {
    tapeNoRef.current = tapeNo;
  }, [tapeNo]);
  useEffect(() => {
    activeChapterRef.current = activeChapter;
  }, [activeChapter]);
  const [isEditTapeOpen, setIsEditTapeOpen] = useState(false);
  const [editTapeNo, setEditTapeNo] = useState("");
  const [editTapeChapter, setEditTapeChapter] = useState("");
  const [editTapeRemarks, setEditTapeRemarks] = useState("");
  const [editTapeStatus, setEditTapeStatus] = useState("ACTIVE");
  const [editTapeDeploymentId, setEditTapeDeploymentId] = useState<string>("");
  const [isNewTapeOpen, setIsNewTapeOpen] = useState(false);
  const [newTapeNo, setNewTapeNo] = useState("");
  const [newTapeChapter, setNewTapeChapter] = useState("");
  const [newTapeRemarks, setNewTapeRemarks] = useState("");
  const [calibrationDialogOpen, setCalibrationDialogOpen] = useState(false);
  const [rovCalibrationDialogOpen, setRovCalibrationDialogOpen] = useState(false);

  const handleOpenCalibration = useCallback(() => {
    if (inspMethod === "DIVING") {
      setCalibrationDialogOpen(true);
    } else {
      setRovCalibrationDialogOpen(true);
    }
  }, [inspMethod]);

  // Persist user active tape & state to session
  useEffect(() => {
    if (tapeId) {
      saveUserSession({
        lastActiveTapeId: tapeId,
        lastActiveTapeNo: tapeNo,
        lastActiveChapter: activeChapter,
        vidState,
        vidTimer,
      });
    }
  }, [tapeId, tapeNo, activeChapter, vidState, vidTimer, saveUserSession]);

  // Keep tapeId in sync with active tapeNo and activeChapter
  useEffect(() => {
    if (!tapeNo || !jobTapes || jobTapes.length === 0) return;
    const cleanTape = tapeNo.trim().toUpperCase();
    const currentTape = jobTapes.find((t: any) => String(t.tape_id) === String(tapeId));
    if (currentTape && (currentTape.tape_no || "").trim().toUpperCase() === cleanTape && Number(currentTape.chapter_no || 1) === Number(activeChapter || 1)) {
      return;
    }
    const matchingTape = jobTapes.find((t: any) =>
      (t.tape_no || "").trim().toUpperCase() === cleanTape &&
      Number(t.chapter_no || 1) === Number(activeChapter || 1)
    );
    if (matchingTape && matchingTape.tape_id !== tapeId) {
      setTapeId(matchingTape.tape_id);
    }
  }, [tapeNo, activeChapter, jobTapes, tapeId]);

  // Synchronize recording duration and vidState upon changing active tape
  useEffect(() => {
    if (!tapeId) {
      setVidTimer(0);
      setVidState("IDLE");
      return;
    }

    const tapeLogs = videoEvents.filter(
      (evt) => String(evt.tape_id) === String(tapeId) && evt.logType === "video_log"
    );
    if (tapeLogs.length > 0) {
      // videoEvents are sorted DESC by eventTime, so [0] is the latest
      const lastLog = tapeLogs[0];
      const stateLog = tapeLogs.find((l) =>
        ["Start Tape", "Resume", "Pause", "Stop Tape"].includes(l.action)
      );

      const currentState = stateLog ? stateLog.action : lastLog.action;
      const isRecording = currentState === "Start Tape" || currentState === "Resume";
      const isStopped = currentState === "Stop Tape";

      setVidState(isRecording ? "RECORDING" : isStopped ? "IDLE" : "PAUSED");

      if (isStopped) {
        // Tape was stopped: counter resets to 0 for next recording
        setVidTimer(0);

        // Advance to next chapter if this was the latest chapter logged
        const currentTapeNo = tapeNo;
        const matchingTapes = jobTapes.filter((t) =>
          (t.tape_no || "").trim().toUpperCase() === (currentTapeNo || "").trim().toUpperCase()
        );
        let maxCh = 0;
        matchingTapes.forEach((t) => {
          const ch = Number(t.chapter_no) || 1;
          if (ch > maxCh) maxCh = ch;
        });
        const currentLogChapter = Number(lastLog.chapterNo) || 1;
        const isLatestChapter = currentLogChapter >= maxCh;
        const nextCh = isLatestChapter ? maxCh + 1 : currentLogChapter;
        setActiveChapter(nextCh);
        saveUserSession({
          lastActiveTapeId: tapeId,
          lastActiveTapeNo: tapeNo,
          lastActiveChapter: nextCh,
          vidState: "IDLE",
          vidTimer: 0,
        });
      } else {
        let currentCounter = lastLog.tape_counter_start || 0;
        if (isRecording) {
          const startTime = parseClientDate(lastLog.eventTime).getTime();
          const now = Date.now();
          const elapsedSeconds = Math.max(0, Math.floor((now - startTime) / 1000));
          // If elapsed time is greater than 12 hours, this is a historical tape, not an active real-time live recording
          if (elapsedSeconds > 43200) {
            setVidState("PAUSED");
          } else {
            currentCounter += elapsedSeconds;
          }
        }
        setVidTimer(currentCounter);
      }
    } else {
      setVidTimer(0);
      setVidState("IDLE");
      saveUserSession({
        lastActiveTapeId: tapeId,
        lastActiveTapeNo: tapeNo,
        lastActiveChapter: activeChapter,
        vidState: "IDLE",
        vidTimer: 0,
      });
    }
  }, [tapeId, videoEvents, loadUserSession, tapeNo, saveUserSession, jobTapes]);

  // Auto-populate tape number when opening the new tape dialog
  useEffect(() => {
    if (isNewTapeOpen) {
      const base = String(headerData.sowReportNo || "SOW_REPORT").replace(/\s+/g, "");
      const platform = String(headerData.platformName || "STRUCTURE").replace(/\s+/g, "");
      const postfix = inspMethod === "DIVING" ? "D" : "R";
      let maxSeq = 0;
      jobTapes.forEach((t) => {
        const match = t.tape_no?.match(/V(\d{3})[DR]$/);
        if (match) {
          const seq = parseInt(match[1], 10);
          if (seq > maxSeq) maxSeq = seq;
        }
      });
      const nextSeq = String(maxSeq + 1).padStart(3, "0");
      setNewTapeNo(`${base}/${platform}/V${nextSeq}${postfix}`);
      setNewTapeChapter("1");
      setNewTapeRemarks("");
    }
  }, [isNewTapeOpen]);

  // Live session records (MOVED UP)
  const [streamTimer, setStreamTimer] = useState(0);
  const [isStreamRecording, setIsStreamRecording] = useState(false);
  const [isStreamPaused, setIsStreamPaused] = useState(false);

  // Advanced Video States
  const [workstationSettings, setWorkstationSettings] = useState<WorkstationSettings | null>(null);
  const [previewStream, setPreviewStream] = useState<MediaStream | null>(null);
  const [streamRecorder, setStreamRecorder] = useState<MediaRecorder | null>(null);
  const [overlayManager, setOverlayManager] = useState<CanvasOverlayManager | null>(null);
  const [recordedFiles, setRecordedFiles] = useState<
    Array<{
      id: string;
      name: string;
      type: "video" | "photo";
      url: string;
      blob: Blob;
      timestamp: string;
    }>
  >([]);
  const [isGalleryOpen, setIsGalleryOpen] = useState(false);
  const [isAttachDialogOpen, setIsAttachDialogOpen] = useState(false);
  const [attachmentToLink, setAttachmentToLink] = useState<any>(null);
  const [selectedRecordToLink, setSelectedRecordToLink] = useState<string | null>(null);
  const [attachmentMetadata, setAttachmentMetadata] = useState({ title: "", description: "" });
  const [isCommitting, setIsCommitting] = useState(false);
  const [pipWindow, setPipWindow] = useState<any>(null);
  const [capturedEventsPipWindow, setCapturedEventsPipWindow] = useState<any>(null);

  // Auto-edit record when recordIdParam is provided in URL (e.g. clicked from Global Search)
  const [lastLoadedRecordId, setLastLoadedRecordId] = useState<string | null>(null);
  useEffect(() => {
    if (recordIdParam && lastLoadedRecordId !== recordIdParam) {
      const record = currentRecords.find((r) => String(r.insp_id) === String(recordIdParam)) || 
                     allWorkspaceRecords.find((r) => String(r.insp_id) === String(recordIdParam));
      if (record) {
        handleEditRecord(record);
        setLastLoadedRecordId(recordIdParam);
      } else {
        const loadAndEdit = async () => {
          const { data } = await supabase
            .from("insp_records")
            .select("*, inspection_type(id, code, name), insp_anomalies(*), structure_components(*)")
            .eq("insp_id", Number(recordIdParam))
            .maybeSingle();
          if (data) {
            handleEditRecord(data);
            setLastLoadedRecordId(recordIdParam);
          }
        };
        loadAndEdit();
      }
    }
  }, [recordIdParam, currentRecords, allWorkspaceRecords, lastLoadedRecordId, supabase]);

  // Multiple Attachment State
  const [pendingAttachments, setPendingAttachments] = useState<
    Array<{
      id: string;
      file?: File | Blob;
      name: string;
      type: "PHOTO" | "VIDEO" | "DOCUMENT";
      title: string;
      description: string;
      source: string;
      previewUrl?: string;
      isFromRecording?: boolean;
      isExisting?: boolean;
      isEdited?: boolean;
      isReplaced?: boolean;
      path?: string;
      meta?: any;
    }>
  >([]);
  const [isAttachmentManagerOpen, setIsAttachmentManagerOpen] = useState(false);
  const [viewingRecordAttachments, setViewingRecordAttachments] = useState<any[] | null>(null);
  const [editingAttachment, setEditingAttachment] = useState<any>(null);
  const [selectorShowAll, setSelectorShowAll] = useState(false);
  const [deletedAttachmentIds, setDeletedAttachmentIds] = useState<string[]>([]);

  // Drawing Tools state
  const [currentTool, setCurrentTool] = useState<DrawingTool>("select");
  const [currentColor, setCurrentColor] = useState("#ef4444");
  const [lineWidth, setLineWidth] = useState(3);
  const [showDrawingTools, setShowDrawingTools] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const recorderIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const animationFrameRef = useRef<number | null>(null);
  const drawingObjectsRef = useRef<any[]>([]);
  const overlayManagerRef = useRef<CanvasOverlayManager | null>(null);

  const handleExternalFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;

    const newAttachments = Array.from(files).map((file: File) => {
      const isImage = file.type.startsWith("image/");
      const isVideo = file.type.startsWith("video/");
      const type = isImage ? "PHOTO" : isVideo ? "VIDEO" : "DOCUMENT";

      const isAnomaly = findingType === "Anomaly";
      const isFinding = findingType === "Finding";
      const prefix = isAnomaly ? "Anomaly - " : isFinding ? "Findings - " : "";
      const refNo = anomalyData.referenceNo || "Draft";

      return {
        id: Math.random().toString(36).substr(2, 9),
        file: file,
        name: file.name,
        type: type as "PHOTO" | "VIDEO" | "DOCUMENT",
        title: prefix ? `${prefix}${refNo}` : file.name,
        description: "",
        source: "EXTERNAL_UPLOAD",
        previewUrl: URL.createObjectURL(file),
        isFromRecording: false,
      };
    });

    setPendingAttachments((prev) => [...prev, ...newAttachments]);
    e.target.value = ""; // Reset input
  };

  // Context
  const [selectedComp, setSelectedComp] = useState<any>(null);
  const [activeSpec, setActiveSpec] = useState<string | null>(null);
  const [allInspectionTypes, setAllInspectionTypes] = useState<any[]>([]);
  const [inspectionTypeSearch, setInspectionTypeSearch] = useState("");
  const [isAddInspOpen, setIsAddInspOpen] = useState(false);
  const [photoLinked, setPhotoLinked] = useState(false);
  const [recordNotes, setRecordNotes] = useState("");


  // Reclassification States
  const [pendingReclass, setPendingReclass] = useState<{
    type: "COMPONENT" | "TASK";
    newComponent: any;
    newTask: string | null;
    componentTaskStatuses: any[];
    orphanedFields: string[];
  } | null>(null);
  const [editingRecordId, setEditingRecordId] = useState<number | null>(null);
  const [originalRecordContext, setOriginalRecordContext] = useState<any>(null);
  const [archivedData, setArchivedData] = useState<Record<string, any>>({});
  const [elevationSuggestion, setElevationSuggestion] = useState<{
    newComponent: any;
    currentElevation: number;
    suggestedElevation: number;
    elevationRangeText?: string;
  } | null>(null);
  const [showTaskSelector, setShowTaskSelector] = useState(false);
  const [showCompSelector, setShowCompSelector] = useState(false);
  const [compSelectorSearch, setCompSelectorSearch] = useState("");

  const [addTaskSearch, setAddTaskSearch] = useState("");

  // Edit Settings States
  const [isVideoSettingsOpen, setIsVideoSettingsOpen] = useState(false);
  const [isDiveSetupOpen, setIsDiveSetupOpen] = useState(false);
  const [isDiveSetupForNew, setIsDiveSetupForNew] = useState(false);
  const [isMovementLogOpen, setIsMovementLogOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<any>(null);
  const [lastStartEventForEdit, setLastStartEventForEdit] = useState<any>(null);
  const [manualOverride, setManualOverride] = useState(false);

  const [diveStartTime, setDiveStartTime] = useState<string | null>(null);
  const [diveEndTime, setDiveEndTime] = useState<string | null>(null);
  const [activeMovements, setActiveMovements] = useState<any[]>([]);
  const [timeInWater, setTimeInWater] = useState<string>("00:00:00");

  // Dynamic Form States
  const [dynamicProps, setDynamicProps] = useState<Record<string, any>>({});

  const [debouncedProps, setDebouncedProps] = useState<Record<string, any>>({});
  const [requiredSpec, setRequiredSpec] = useState<any>(null);
  const [requiredProps, setRequiredProps] = useState<Record<string, any>>({});
  const [requiredRecordId, setRequiredRecordId] = useState<number | null>(null);
  const [findingType, setFindingType] = useState<"Complete" | "Anomaly" | "Finding" | "Incomplete">(
    "Complete"
  );
  const [isUserInteraction, setIsUserInteraction] = useState(false);
  const [isFormModified, setIsFormModified] = useState(false);
  const hasUserInteracted = useRef(false);

  useEffect(() => {
    if (isUserInteraction) {
      console.log("[SYNC] User interaction detected, invalidating queries...");
      queryClient.invalidateQueries({ queryKey: ["sow-data"] });
      setIsUserInteraction(false);
    }
  }, [isUserInteraction, queryClient]);
  const [anomalyData, setAnomalyData] = useState<{
    defectCode: string;
    priority: string;
    defectType: string;
    description: string;
    recommendedAction: string;
    rectify: boolean;
    rectifiedDate: string;
    rectifiedRemarks: string;
    severity: string;
    referenceNo: string;
  }>({
    defectCode: "",
    priority: "",
    defectType: "",
    description: "",
    recommendedAction: "",
    rectify: false,
    rectifiedDate: "",
    rectifiedRemarks: "",
    severity: "Minor",
    referenceNo: "",
  });
  const [prevRefNo, setPrevRefNo] = useState("");

  const extractBaseSeq = (refStr: string) => {
    if (!refStr) return "";
    const clean = refStr.trim();
    const match = clean.match(/^(.+?\/\s*[AF]-\d{3})/i);
    if (match) return match[1].trim().toUpperCase();
    return clean.replace(/[A-Z0-9_-]+$/, "").trim().toUpperCase();
  };

  const validateAnomalyRef = async (newRef: string) => {
    const cleanedNew = stripRefSpaces(newRef);
    if (!cleanedNew || cleanedNew === stripRefSpaces(prevRefNo)) return true;

    const targetBaseSeq = normalizeBaseRefKey(cleanedNew);
    const currentRecordBaseSeq = normalizeBaseRefKey(prevRefNo);

    try {
      const { data: allAnoms } = await supabase
        .from("insp_anomalies")
        .select("anomaly_id, anomaly_ref_no, inspection_id, insp_records!inner(structure_id, jobpack_id, sow_report_no)")
        .eq("insp_records.structure_id", parseInt(structureId || "0"))
        .eq("insp_records.jobpack_id", parseInt(jobPackId || "0"))
        .eq("insp_records.sow_report_no", headerData.sowReportNo);

      if (allAnoms) {
        for (const a of allAnoms) {
          if (editingRecordId && a.inspection_id === editingRecordId) continue;

          const existingRef = (a.anomaly_ref_no || "").trim();
          const existingCompact = stripRefSpaces(existingRef);
          const existingBaseSeq = normalizeBaseRefKey(existingRef);

          // 1. Check exact full reference string duplicate match (ignoring spaces)
          if (existingCompact.toLowerCase() === cleanedNew.toLowerCase()) {
            toast.error(`Duplicate Reference No: "${cleanedNew}" already exists on another record.`);
            setAnomalyData((prev) => ({ ...prev, referenceNo: prevRefNo }));
            return false;
          }

          // 2. Check base sequence conflict (handles both spaced and no-space refs):
          // A-003, A-003A, and A-003R share the same base sequence (A-003).
          if (
            targetBaseSeq &&
            existingBaseSeq &&
            targetBaseSeq === existingBaseSeq &&
            targetBaseSeq !== currentRecordBaseSeq
          ) {
            const shortBase = targetBaseSeq.split("/").pop()?.trim() || targetBaseSeq;
            toast.error(`Reference sequence "${shortBase}" already belongs to an existing record (${existingRef}). You cannot reassign sequence numbers that belong to other records.`);
            setAnomalyData((prev) => ({ ...prev, referenceNo: prevRefNo }));
            return false;
          }
        }
      }
      // Keep canonical space-free format in state
      if (cleanedNew !== newRef) {
        setAnomalyData((prev) => ({ ...prev, referenceNo: cleanedNew }));
      }
      return true;
    } catch (e) {
      console.error("[Validation] Error checking duplicate ref:", e);
      return true;
    }
  };

  const [isIncomplete, setIsIncomplete] = useState(false);
  const [incompleteReason, setIncompleteReason] = useState("");
  const [openPopovers, setOpenPopovers] = useState<Record<string, boolean>>({});
  const [libOptionsMap, setLibOptionsMap] = useState<Record<string, any[]>>({});

  useEffect(() => {
    if (allComps.length > 0) {
      let legSource = allComps;

      // If it's a Seabed Survey, restrict to the two legs defining the area
      if (activeSpec?.toUpperCase() === "RSEAB" && selectedComp) {
        const sLeg = (selectedComp.startLeg || "").trim().toUpperCase();
        const eLeg = (selectedComp.endLeg || "").trim().toUpperCase();
        const hasValidStart = sLeg && sLeg !== "-";
        const hasValidEnd = eLeg && eLeg !== "-";

        if (hasValidStart || hasValidEnd) {
          legSource = allComps.filter((c: any) => {
            const name = (c.name || "").trim().toUpperCase();
            const qid = (c.raw?.q_id || "").trim().toUpperCase();
            // Match if name/qid ends with the target leg (e.g. "PLAT-C/A1" matches "A1")
            const matchStart =
              hasValidStart &&
              (name === sLeg ||
                name.endsWith(`/${sLeg}`) ||
                name.endsWith(` ${sLeg}`) ||
                qid === sLeg);
            const matchEnd =
              hasValidEnd &&
              (name === eLeg ||
                name.endsWith(`/${eLeg}`) ||
                name.endsWith(` ${eLeg}`) ||
                qid === eLeg);
            return matchStart || matchEnd;
          });
        }
      }

      const legs = (legSource.length > 0 ? legSource : allComps)
        .filter((c: any) => {
          const code = (c.raw?.code || "").toUpperCase();
          const type = (c.raw?.type || "").toUpperCase();
          const qid = (c.name || "").toUpperCase();
          const isLeg =
            code.includes("LEG") ||
            type.includes("LEG") ||
            qid.includes("LEG") ||
            /^[A-D][1-4]$/.test(qid) ||
            /LEG/i.test(qid);
          return isLeg;
        })
        .map((c: any) => {
          const md =
            (typeof c.raw?.metadata === "string" ? JSON.parse(c.raw.metadata) : c.raw?.metadata) ||
            {};
          return {
            id: c.id,
            name: c.name,
            northing: parseFloat(c.raw?.northing || md.northing || md.Northing || 0),
            easting: parseFloat(c.raw?.easting || md.easting || md.Easting || 0),
          };
        });

      // Ensure start/end legs from the Seabed component are always in the list
      if (activeSpec?.toUpperCase() === "RSEAB" && selectedComp) {
        const sName = (selectedComp.startLeg || "").trim();
        const eName = (selectedComp.endLeg || "").trim();

        if (
          sName &&
          sName !== "-" &&
          !legs.some((l) => l.name.toUpperCase() === sName.toUpperCase())
        ) {
          legs.push({ id: `synthetic-start`, name: sName, northing: 0, easting: 0 });
        }
        if (
          eName &&
          eName !== "-" &&
          !legs.some((l) => l.name.toUpperCase() === eName.toUpperCase())
        ) {
          legs.push({ id: `synthetic-end`, name: eName, northing: 0, easting: 0 });
        }
      }

      const registeredQids = allComps
        .filter(
          (c: any) =>
            c.raw?.code === "SD" || c.raw?.type === "SD" || (c.name || "").startsWith("S/BED")
        )
        .map((c: any) => (c.name || "").toUpperCase());

      setLibOptionsMap((prev) => ({ ...prev, legs, registeredQids }));
    }
  }, [allComps, selectedComp, activeSpec]);

  // Fetch Platform Structural Faces from the extended platform specs
  const { data: platformFacesData } = useSWR(
    structureId ? `/api/platform/faces/${structureId}` : null,
    fetcher
  );

  useEffect(() => {
    if (platformFacesData?.data && Array.isArray(platformFacesData.data)) {
      const facesList = platformFacesData.data.map((f: any) => ({
        name: f.face,
        label: f.face,
        face: f.face,
        face_desc: f.face_desc,
        face_from: f.face_from,
        face_to: f.face_to,
      }));
      setLibOptionsMap((prev) => ({
        ...prev,
        platform_faces: facesList,
        faces: facesList,
      }));
    }
  }, [platformFacesData]);

  // Helper to auto-calculate elapsed video counter from preceding events / start time matching TapeLogEvents
  const calculateAutoCounter = useCallback((
    targetDate?: string, 
    targetTime?: string, 
    targetTapeId?: number | null,
    targetChapterNo?: number | string | null,
    targetTapeNo?: string | null
  ): number | null => {
    const effectiveTapeId = targetTapeId ?? (editingRecordId ? originalRecordContext?.tape_id : null) ?? tapeId;
    const dateStr = targetDate || dynamicProps?.inspection_date;
    const timeStr = targetTime || dynamicProps?.inspection_time;
    const effectiveChapterStr = String(
      targetChapterNo ??
      dynamicProps?.chapter_no ??
      (editingRecordId ? (originalRecordContext?.chapter_no ?? originalRecordContext?.raw?.insp_video_tapes?.chapter_no ?? originalRecordContext?.raw?.chapter_no ?? originalRecordContext?.raw?.inspection_data?.chapter_no) : null) ??
      activeChapter ??
      "1"
    ).trim();

    if (!dateStr || !timeStr) return null;

    // Find tape details
    const targetTapeObj = (jobTapes || []).find((t: any) => String(t.tape_id) === String(effectiveTapeId));
    const effectiveTapeNo = (
      targetTapeNo ||
      targetTapeObj?.tape_no ||
      dynamicProps?.tape_no ||
      (editingRecordId ? (originalRecordContext?.tape_no ?? originalRecordContext?.raw?.insp_video_tapes?.tape_no) : null) ||
      tapeNo ||
      ""
    ).trim().toUpperCase();

    // Matching video events strictly by tape and chapter (exact same logic as TapeLogEvents)
    const matchingTapeLogs = (videoEvents || []).filter((ev: any) => {
      // Exclude the current record being edited to prevent self-referencing old timestamps
      if (editingRecordId && (ev.realId === editingRecordId || ev.id === `insp_${editingRecordId}`)) {
        return false;
      }

      const evTapeNo = (ev.tapeNo || "").trim().toUpperCase();
      const evChapter = String(ev.chapterNo != null ? ev.chapterNo : "1").trim();

      // Check Tape match: by tapeId OR by tapeNo (case-insensitive substring/match)
      const isTapeMatch = (effectiveTapeId && Number(ev.tapeId || ev.tape_id) === Number(effectiveTapeId)) ||
        (effectiveTapeNo && evTapeNo && (evTapeNo === effectiveTapeNo || effectiveTapeNo.includes(evTapeNo) || evTapeNo.includes(effectiveTapeNo)));

      if (!isTapeMatch) return false;

      // Check Chapter match
      if (effectiveChapterStr && evChapter && evChapter !== "N/A" && evChapter !== "No Chapter") {
        if (evChapter !== effectiveChapterStr) {
          return false;
        }
      }

      return true;
    });

    if (matchingTapeLogs.length === 0) {
      // Fallback: If no chapter-specific events found, match by tape
      const fallbackTapeLogs = (videoEvents || []).filter((ev: any) => {
        if (editingRecordId && (ev.realId === editingRecordId || ev.id === `insp_${editingRecordId}`)) return false;
        const evTapeNo = (ev.tapeNo || "").trim().toUpperCase();
        return (effectiveTapeId && Number(ev.tapeId || ev.tape_id) === Number(effectiveTapeId)) ||
          (effectiveTapeNo && evTapeNo && (evTapeNo === effectiveTapeNo || effectiveTapeNo.includes(evTapeNo) || evTapeNo.includes(effectiveTapeNo)));
      });
      if (fallbackTapeLogs.length === 0) return null;
      matchingTapeLogs.push(...fallbackTapeLogs);
    }

    try {
      const formattedTime = timeStr.length === 5 ? `${timeStr}:00` : timeStr;
      const targetIso = combineLocalDateAndTimeToUtcIso(dateStr, formattedTime);
      const targetMillis = parseClientDate(targetIso).getTime();

      // Sort matching logs chronologically
      const sortedLogs = [...matchingTapeLogs].sort((a: any, b: any) => {
        const tA = a.eventTime ? parseClientDate(a.eventTime).getTime() : 0;
        const tB = b.eventTime ? parseClientDate(b.eventTime).getTime() : 0;
        return tA - tB;
      });

      // Find closest preceding event at or before targetMillis
      const preceding = sortedLogs.filter((ev: any) => {
        if (!ev.eventTime) return false;
        return parseClientDate(ev.eventTime).getTime() <= targetMillis;
      });

      const parseEventCounterSecs = (evItem: any): number => {
        if (evItem.tape_counter_start != null && !isNaN(Number(evItem.tape_counter_start))) {
          return Number(evItem.tape_counter_start);
        }
        if (evItem.time) {
          const parts = String(evItem.time).split(":").map((p: string) => parseInt(p, 10) || 0);
          if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
          if (parts.length === 2) return parts[0] * 60 + parts[1];
          return parseInt(evItem.time, 10) || 0;
        }
        return 0;
      };

      if (preceding.length > 0) {
        const lastEv = preceding[preceding.length - 1];
        const lastMillis = parseClientDate(lastEv.eventTime).getTime();
        const baseCounter = parseEventCounterSecs(lastEv);
        const diffSeconds = Math.max(0, Math.floor((targetMillis - lastMillis) / 1000));
        return baseCounter + diffSeconds;
      }

      // If earlier than all events in this chapter, reference the first event
      const firstEvent = sortedLogs[0];
      if (firstEvent && firstEvent.eventTime) {
        const firstMillis = parseClientDate(firstEvent.eventTime).getTime();
        const baseCounter = parseEventCounterSecs(firstEvent);
        const diffSeconds = Math.floor((targetMillis - firstMillis) / 1000);
        return Math.max(0, baseCounter + diffSeconds);
      }
    } catch (err) {
      console.warn("[calculateAutoCounter] Date parsing failed:", err);
    }
    return null;
  }, [tapeId, tapeNo, activeChapter, editingRecordId, originalRecordContext, jobTapes, dynamicProps?.tape_id, dynamicProps?.chapter_no, dynamicProps?.tape_no, dynamicProps?.inspection_date, dynamicProps?.inspection_time, videoEvents]);

  // Helper to handle prop changes and track user interaction
  const handleDynamicPropChange = (name: string, value: any) => {
    setIsFormModified(true);
    setDynamicProps((prev) => {
      const updated = { ...prev, [name]: value };

      // Option 1: Auto-calculate Counter if user enters/changes inspection_date or inspection_time
      if (name === "inspection_time" || name === "inspection_date") {
        const d = name === "inspection_date" ? value : (updated.inspection_date || format(new Date(), "yyyy-MM-dd"));
        const t = name === "inspection_time" ? value : (updated.inspection_time || format(new Date(), "HH:mm:ss"));
        
        // Resolve tape and chapter of the record being edited
        const targetTapeId = updated.tape_id ?? (editingRecordId ? originalRecordContext?.tape_id : null) ?? tapeId;
        const targetChapter = updated.chapter_no ?? (editingRecordId ? (originalRecordContext?.chapter_no ?? originalRecordContext?.raw?.insp_video_tapes?.chapter_no) : null) ?? activeChapter;
        const targetTapeNo = updated.tape_no ?? (editingRecordId ? (originalRecordContext?.tape_no ?? originalRecordContext?.raw?.insp_video_tapes?.tape_no) : null) ?? tapeNo;

        const autoSecs = calculateAutoCounter(d, t, targetTapeId, targetChapter, targetTapeNo);
        if (autoSecs !== null && autoSecs >= 0) {
          const formatted = formatTime(autoSecs);
          updated.tape_count_no = formatted;
          updated.counter = formatted;
          updated._meta_timecode = formatted;
        }
      }

      // Option 2: If user types into tape_count_no directly, format and keep it
      if (name === "tape_count_no") {
        updated.counter = value;
        updated._meta_timecode = value;
      }

      if (activeSpec?.toUpperCase() === "RSEAB") {
        if (name === "northing" || name === "easting") {
          const n = parseFloat(name === "northing" ? value : updated.northing) || 0;
          const e = parseFloat(name === "easting" ? value : updated.easting) || 0;

          if (n !== 0 && e !== 0 && libOptionsMap.legs && libOptionsMap.legs.length > 0) {
            let nearest: any = null;
            let minDistance = Infinity;

            for (const leg of libOptionsMap.legs) {
              const dx = leg.easting - e;
              const dy = leg.northing - n;
              const dist = Math.sqrt(dx * dx + dy * dy);
              if (dist < minDistance) {
                minDistance = dist;
                nearest = leg;
              }
            }

            if (nearest) {
              updated.nearest_leg = nearest.name;
              updated.distance_from_leg = parseFloat(minDistance.toFixed(2));
            }
          }
        }
      }

      if (
        (isPipeline || headerData?.structureType === "pipeline") &&
        (name === "event_name" || name === "event_type" || name === "event_position")
      ) {
        if (name === "event_name") {
          if (!String(value || "").trim()) {
            updated.event_type = "";
            updated.event_position = "";
          } else {
            const validTypes = getPipelineEventTypeOptions(value);
            const currentTypeNorm = String(updated.event_type || "").trim().toUpperCase();
            if (!validTypes.some((t) => t.toUpperCase() === currentTypeNorm)) {
              updated.event_type = validTypes.length === 1 ? validTypes[0] : "";
              updated.event_position = "";
            }
            if (updated.event_type) {
              const validPositions = getPipelineEventPositionOptions(value, updated.event_type);
              const currentPosNorm = String(updated.event_position || "").trim().toUpperCase();
              if (validPositions.length > 0 && !validPositions.some((pos) => pos.toUpperCase() === currentPosNorm)) {
                updated.event_position = validPositions.length === 1 ? validPositions[0] : "";
              }
            }
          }
        } else if (name === "event_type") {
          if (!String(value || "").trim()) {
            updated.event_position = "";
          } else {
            const validPositions = getPipelineEventPositionOptions(updated.event_name, value);
            const currentPosNorm = String(updated.event_position || "").trim().toUpperCase();
            if (validPositions.length > 0 && !validPositions.some((pos) => pos.toUpperCase() === currentPosNorm)) {
              updated.event_position = validPositions.length === 1 ? validPositions[0] : "";
            }
          }
        }

        const matchedDefault = resolvePipelineEventDefault(
          updated.event_name,
          updated.event_type,
          updated.event_position
        );
        if (matchedDefault?.eventDescription) {
          updated.event_description = formatPipelineEventDescription(
            matchedDefault.eventDescription,
            updated.kp || headerData?.kp,
            inspMethod
          );
        }
        if (matchedDefault?.findings) {
          updated.findings = formatPipelineEventDescription(
            matchedDefault.findings,
            updated.kp || headerData?.kp,
            inspMethod
          );
        }
      }

      return updated;
    });
    hasUserInteracted.current = true;
    setIsUserInteraction(true);
  };

  // Keep debouncedProps in sync with dynamicProps (covers auto-calculated fields like effective_thickness & max_allowable_thickness)
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedProps(dynamicProps);
    }, 700);
    return () => clearTimeout(timer);
  }, [dynamicProps]);

  const handleRequiredPropChange = (name: string, value: any) => {
    setIsFormModified(true);
    setRequiredProps((prev) => ({ ...prev, [name]: value }));
    hasUserInteracted.current = true;
    setIsUserInteraction(true);
  };

  const renderInspectionField = (p: any, type: "primary" | "secondary") => {
    const handler = type === "primary" ? handleDynamicPropChange : handleRequiredPropChange;
    const currentProps = type === "primary" ? dynamicProps : requiredProps;
    const fieldKey = p.name || p.label;
    const currentValue = currentProps[fieldKey] || "";

    // Auto-calculated fields that should be read-only
    let readOnly = Boolean(p.readOnly);
    if (activeSpec?.toUpperCase() === "MGROW" && p.name === "effective_thickness") {
      readOnly = true;
    }
    if (p.name === "percentage_bolts_miss_memb" || p.name === "percentage_bolts_miss_brace") {
      readOnly = true;
    }

    return (
      <InspectionField
        p={p}
        type={type}
        handler={handler}
        currentValue={currentValue}
        libOptionsMap={libOptionsMap}
        openPopovers={openPopovers}
        setOpenPopovers={setOpenPopovers}
        selectedComp={selectedComp}
        setDebouncedProps={setDebouncedProps}
        unitSystem={unitSystem}
        dynamicProps={dynamicProps}
        readOnly={readOnly}
        isPipeline={isPipeline || headerData?.structureType === "pipeline"}
      />
    );
  };

  const [criteriaRules, setCriteriaRules] = useState<any[]>([]);
  const [pendingRule, setPendingRule] = useState<any>(null);
  const [showCriteriaConfirm, setShowCriteriaConfirm] = useState(false);
  const [showRemovalConfirm, setShowRemovalConfirm] = useState(false);
  const [lastAutoMatchedRuleId, setLastAutoMatchedRuleId] = useState<string | null>(null);
  const [isManualOverride, setIsManualOverride] = useState(false);
  const [activeMGIProfile, setActiveMGIProfile] = useState<any>(null);

  // Fetch Active MGI Profile (jobpack assigned profile -> global active fallback)
  useEffect(() => {
    let cancelled = false;
    async function fetchMGIProfile() {
      if (!jobPackId) return;
      const profile = await getMGIProfileForJobpack(supabase, jobPackId);
      if (!cancelled && profile) {
        setActiveMGIProfile(profile);
      }
    }
    fetchMGIProfile();
    return () => { cancelled = true; };
  }, [jobPackId, supabase]);

  // Anomaly Library Statesuto-update pending attachment titles for Anomaly/Finding
  useEffect(() => {
    if (findingType === "Anomaly" || findingType === "Finding") {
      const label = findingType === "Anomaly" ? "Anomaly" : "Finding";
      // Extract the sequence part (e.g., A-001 from 2026/PLAT/A-001)
      const parts = (anomalyData.referenceNo || "").split(" / ");
      const seq = parts.length > 0 ? parts[parts.length - 1] : "Draft";

      setPendingAttachments((prev) =>
        prev.map((att) => {
          // If it's a default name or from live snapshot, update it
          if (att.source === "LIVE_SNAPSHOT" || att.title === att.name || !att.title) {
            return { ...att, title: `${label} - ${seq}` };
          }
          return att;
        })
      );
    }
  }, [findingType, anomalyData.referenceNo]);

  // Fetch criteria rules
  useEffect(() => {
    if (!selectedComp) return;
    async function fetchRules() {
      let group =
        selectedComp.structureGroup ||
        selectedComp.structure_group ||
        selectedComp.comp_group ||
        selectedComp.raw?.structure_group ||
        selectedComp.raw?.metadata?.structure_group ||
        selectedComp.raw?.metadata?.comp_group ||
        selectedComp.raw?.metadata?.s_group ||
        dynamicProps?.structure_group ||
        "Primary";
      if (group === "Primary Member") group = "Primary";
      if (group === "Secondary Member") group = "Secondary";

      const { data } = await supabase
        .from("defect_criteria_rules")
        .select("*")
        .order("rule_order");
      if (data) {
        const targetGroup = (group || "").trim().toLowerCase();
        const matched = data.filter((r: any) => {
          const sg = (r.structure_group || "").trim().toLowerCase();
          if (!sg || sg === "all structure groups" || sg === "*") return true;
          const groups = sg.split(",").map((s: string) => s.trim().toLowerCase());
          return groups.includes(targetGroup);
        });
        // Map snake_case to camelCase
        setCriteriaRules(
          matched.map((r: any) => ({
            id: String(r.id),
            fieldName: r.field_name,
            priorityId: r.priority_id,
            defectCodeId: r.defect_code_id,
            defectTypeId: r.defect_type_id,
            thresholdValue: r.threshold_value,
            thresholdOperator: r.threshold_operator,
            thresholdText: r.threshold_text,
            customParameters: r.custom_parameters,
            alertMessage: r.alert_message,
            order: r.rule_order,
            evaluationPriority: r.evaluation_priority,
            autoFlag: r.auto_flag,
            findings: r.findings,
          }))
        );
      }
    }
    fetchRules();

    // Subscribe to realtime updates for defect_criteria_rules
    const channel = supabase
      .channel("realtime-criteria-rules")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "defect_criteria_rules" },
        () => {
          console.log("[Realtime] Defect criteria rules changed, re-fetching...");
          fetchRules();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [selectedComp, dynamicProps?.structure_group, supabase]);

  // Reset user interaction when specification/task scope changes
  useEffect(() => {
    hasUserInteracted.current = false;
  }, [activeSpec]);

  // Anomaly Library States
  const [defectCodes, setDefectCodes] = useState<any[]>([]);
  const [priorities, setPriorities] = useState<any[]>([]);
  const [allDefectTypes, setAllDefectTypes] = useState<any[]>([]);
  const [availableDefectTypes, setAvailableDefectTypes] = useState<any[]>([]);

  // Filter Defect Types by selected Defect Code via u_lib_combo
  useEffect(() => {
    async function filterDefectTypes() {
      if (!anomalyData.defectCode) {
        setAvailableDefectTypes(allDefectTypes);
        return;
      }
      // Resolve the lib_id for the selected defect code description
      const selectedCodeItem = defectCodes.find((c) => c.lib_desc === anomalyData.defectCode);
      if (!selectedCodeItem) {
        setAvailableDefectTypes(allDefectTypes);
        return;
      }
      // Fetch valid type IDs from u_lib_combo (code_1 = defect code, lib_code links the combo)
      const { data: combos } = await supabase
        .from("u_lib_combo")
        .select("code_2")
        .eq("code_1", selectedCodeItem.lib_id);
      if (combos && combos.length > 0) {
        const validTypeIds = combos.map((c: any) => c.code_2);
        const filtered = allDefectTypes.filter((t) => validTypeIds.includes(t.lib_id));
        setAvailableDefectTypes(filtered.length > 0 ? filtered : allDefectTypes);
        // Clear defect type if current selection is no longer valid
        if (anomalyData.defectType && filtered.length > 0) {
          const stillValid = filtered.some((t) => t.lib_desc === anomalyData.defectType);
          if (!stillValid) {
            setAnomalyData((prev) => ({ ...prev, defectType: "" }));
          }
        }
      } else {
        setAvailableDefectTypes(allDefectTypes);
      }
    }
    filterDefectTypes();
  }, [anomalyData.defectCode, defectCodes, allDefectTypes, supabase]);

  // Auto-assign component face details when selected component changes for a new record
  useEffect(() => {
    if (!selectedComp || editingRecordId) return;

    const md =
      (typeof selectedComp.raw?.metadata === "string"
        ? JSON.parse(selectedComp.raw.metadata)
        : selectedComp.raw?.metadata) || {};
    let compFace =
      selectedComp.face ||
      md.face ||
      md.face_name ||
      md.face_code ||
      md.Face ||
      md.additionalInfo?.face ||
      md.additionalInfo?.face_pos ||
      selectedComp.raw?.face ||
      "";

    if (!compFace || compFace === "-" || compFace === "N/A") {
      const sLeg = md.start_leg || md.s_leg || md.leg_1 || md.StartLeg || md.Leg_1 || selectedComp.start_leg || selectedComp.startLeg || selectedComp.s_leg || "";
      const fLeg = md.end_leg || md.f_leg || md.leg_2 || md.EndLeg || md.Leg_2 || selectedComp.end_leg || selectedComp.endLeg || selectedComp.f_leg || "";
      const legNo = md.leg_no || md.leg || md.leg_name || selectedComp.leg_no || selectedComp.leg || "";

      const cleanLeg = (l: string) => String(l).trim().replace(/^leg\s*/i, "").toUpperCase();
      const sLegClean = sLeg ? cleanLeg(sLeg) : "";
      const fLegClean = fLeg ? cleanLeg(fLeg) : "";

      if (sLegClean && fLegClean && sLegClean !== fLegClean) {
        compFace = `Face ${sLegClean}-${fLegClean}`;
      } else if (sLegClean) {
        compFace = `Face Leg ${sLegClean}`;
      } else if (fLegClean) {
        compFace = `Face Leg ${fLegClean}`;
      } else if (legNo && String(legNo).trim()) {
        compFace = `Face Leg ${cleanLeg(legNo)}`;
      }
    }

    if (compFace && compFace !== "-" && compFace !== "N/A") {
      setDynamicProps((prev: any) => {
        if (prev.platform_face === compFace) return prev;
        return { ...prev, platform_face: compFace };
      });
      setDebouncedProps((prev: any) => {
        if (prev.platform_face === compFace) return prev;
        return { ...prev, platform_face: compFace };
      });
    }
  }, [selectedComp, editingRecordId]);

  // Resolve or Auto-Create Pipeline Component based on KP / FP location
  const resolvePipelineComponent = useCallback(
    async (targetKp?: number | string | null) => {
      const parsedKp = targetKp !== undefined && targetKp !== null && targetKp !== "" ? parseFloat(String(targetKp)) : null;
      const parsedStructId = parseInt(structureId || "0");
      if (!parsedStructId) return null;

      // 1. Check loaded SOW and non-SOW components first
      const candidateComps = [...(componentsSow || []), ...(componentsNonSow || [])];

      if (parsedKp !== null && !isNaN(parsedKp) && candidateComps.length > 0) {
        // A. Match KP range: start_kp <= parsedKp <= end_kp
        const matchedRange = candidateComps.find((c: any) => {
          const raw = c.raw || c;
          const startKp = parseFloat(raw.start_kp ?? raw.metadata?.start_kp ?? raw.metadata?.kp_from ?? raw.kp_from ?? -1);
          const endKp = parseFloat(raw.end_kp ?? raw.metadata?.end_kp ?? raw.metadata?.kp_to ?? raw.kp_to ?? -1);
          if (startKp >= 0 && endKp >= startKp) {
            return parsedKp >= startKp && parsedKp <= endKp;
          }
          return false;
        });
        if (matchedRange) {
          return matchedRange;
        }

        // B. Match exact KP or QID containing KP range pattern (e.g. "KP 0.0 - 2.5")
        const matchedExact = candidateComps.find((c: any) => {
          const raw = c.raw || c;
          const compKp = parseFloat(raw.kp ?? raw.metadata?.kp ?? raw.fp_kp ?? raw.metadata?.fp_kp ?? -1);
          if (compKp >= 0 && Math.abs(compKp - parsedKp) < 0.050) {
            return true;
          }
          const qIdStr = String(c.q_id || c.name || "").toUpperCase();
          if (qIdStr.includes("KP") || qIdStr.includes("-")) {
            const rangeMatch = qIdStr.match(/(\d+\.?\d*)\s*[-–toTO]+\s*(\d+\.?\d*)/);
            if (rangeMatch) {
              const s = parseFloat(rangeMatch[1]);
              const e = parseFloat(rangeMatch[2]);
              if (!isNaN(s) && !isNaN(e) && parsedKp >= Math.min(s, e) && parsedKp <= Math.max(s, e)) {
                return true;
              }
            }
          }
          return false;
        });
        if (matchedExact) {
          return matchedExact;
        }
      }

      // 2. If user already selected a valid component, return it
      if (selectedComp && selectedComp.id && selectedComp.id !== 999999) {
        return selectedComp;
      }

      // 3. Query existing structure_components from database
      try {
        const { data: dbComps } = await supabase
          .from("structure_components")
          .select("id, q_id, code, metadata")
          .eq("structure_id", parsedStructId);

        if (dbComps && dbComps.length > 0) {
          // Try matching by KP range on db components
          if (parsedKp !== null && !isNaN(parsedKp)) {
            const dbMatch = dbComps.find((c: any) => {
              const startKp = parseFloat(c.metadata?.start_kp ?? c.metadata?.kp_from ?? -1);
              const endKp = parseFloat(c.metadata?.end_kp ?? c.metadata?.kp_to ?? -1);
              if (startKp >= 0 && endKp >= startKp) {
                return parsedKp >= startKp && parsedKp <= endKp;
              }
              return false;
            });
            if (dbMatch) {
              return {
                id: dbMatch.id,
                q_id: dbMatch.q_id,
                name: dbMatch.q_id || dbMatch.metadata?.name || "Pipeline Main Line",
                type: dbMatch.code || dbMatch.metadata?.type || "PIPELINE",
                raw: dbMatch,
              };
            }
          }

          // Use first component in database
          return {
            id: dbComps[0].id,
            q_id: dbComps[0].q_id || headerData.structureName || "PIPELINE-01",
            name: dbComps[0].q_id || dbComps[0].metadata?.name || headerData.structureName || "Pipeline Main Line",
            type: dbComps[0].code || dbComps[0].metadata?.type || "PIPELINE",
            raw: dbComps[0],
          };
        }

        // 4. Auto-create default pipeline component in structure_components if none exist
        const defaultQid = (headerData && headerData.platformName !== "N/A" && headerData.platformName) ? headerData.platformName : "PIPELINE-01";
        const defaultName = (headerData && headerData.platformName !== "N/A" && headerData.platformName) ? headerData.platformName : "Pipeline Main Line";
        const totalLen = parseFloat((headerData as any)?.totalLength || (headerData as any)?.length_km || "10.000") || 10.000;

        const { data: createdComp, error: createErr } = await supabase
          .from("structure_components")
          .insert({
            structure_id: parsedStructId,
            q_id: defaultQid,
            code: "PP",
            metadata: {
              name: defaultName,
              start_kp: 0.000,
              end_kp: totalLen,
              length_km: totalLen,
              auto_created: true,
            },
          })
          .select("id, q_id, name, type, metadata")
          .single();

        if (!createErr && createdComp) {
          queryClient.invalidateQueries({ queryKey: ["sow-data"] });
          return {
            id: createdComp.id,
            q_id: createdComp.q_id,
            name: createdComp.name,
            type: createdComp.type || "PIPELINE",
            raw: createdComp,
          };
        }
      } catch (err) {
        console.warn("[resolvePipelineComponent] Auto-resolving component warning:", err);
      }

      return null;
    },
    [structureId, componentsSow, componentsNonSow, selectedComp, supabase, headerData, queryClient]
  );

  // Auto-initialize Pipeline component and NAVIG inspection spec when in pipeline workspace mode
  useEffect(() => {
    if ((isPipeline || headerData?.structureType === "pipeline") && (!selectedComp || selectedComp.id === 999999)) {
      resolvePipelineComponent(headerData?.kp || "0.000").then((comp) => {
        if (comp) setSelectedComp(comp);
      });
      if (!activeSpec) {
        const navigSpec = allInspectionTypes.find(
          (t: any) => t.code === "NAVIG" || (t.name && t.name.toLowerCase().includes("pipeline navigation"))
        );
        setActiveSpec(navigSpec ? navigSpec.code : "NAVIG");
      }
    }
  }, [isPipeline, headerData, selectedComp, resolvePipelineComponent, allInspectionTypes, activeSpec]);

  // AUTO-GENERATE ANOMALY / FINDING REFERENCE NO WHEN TYPE CHANGES OR WHEN MISSING
  useEffect(() => {
    if ((findingType === "Anomaly" || findingType === "Finding") && structureId) {
      const isAnomaly = findingType === "Anomaly";
      const category = isAnomaly ? "ANOMALY" : "FINDING";
      const prefix = isAnomaly ? "A" : "F";

      const currentRef = anomalyData?.referenceNo || "";
      const compactRef = stripRefSpaces(currentRef);
      const isWrongPrefix =
        compactRef.length > 0 &&
        resolveAnomalyCategory({ record_category: null, anomaly_ref_no: compactRef }) !== category;
      const isMissingRef = !compactRef;

      if (isMissingRef || isWrongPrefix) {
        const generateRef = async () => {
          try {
            let query = supabase
              .from("insp_anomalies")
              .select("sequence_no, anomaly_ref_no, record_category, insp_records!inner(structure_id, jobpack_id, sow_report_no)")
              .eq("insp_records.structure_id", parseInt(structureId || "0"))
              .eq("insp_records.jobpack_id", parseInt(jobPackId || "0"));

            if (headerData?.sowReportNo) {
              query = query.eq("insp_records.sow_report_no", headerData.sowReportNo);
            }

            const { data: allAnoms } = await query;
            const maxSeq = getMaxSequenceForCategory(allAnoms || [], category);
            const structLabel =
              headerData?.platformName ||
              headerData?.structureName ||
              selectedComp?.name ||
              selectedComp?.str_name ||
              "REF";
            const finalRef = buildAnomalyRefNo({
              year: new Date().getFullYear(),
              structureLabel: structLabel,
              prefix,
              seq: maxSeq + 1,
              isRectified: Boolean(anomalyData?.rectify),
            });

            setAnomalyData((prev: any) => ({ ...prev, referenceNo: finalRef }));
          } catch (e) {
            console.error("[AnomalyRef] Failed to pre-generate ref:", e);
          }
        };
        generateRef();
      }
    }
  }, [findingType, anomalyData?.referenceNo, anomalyData?.rectify, structureId, headerData?.sowReportNo, jobPackId, headerData?.platformName, selectedComp]);

  const {
    previewOpen,
    setPreviewOpen,
    mPreviewOpen,
    setMPreviewOpen,
    fmdPreviewOpen,
    setFmdPreviewOpen,
    utwtPreviewOpen,
    setUtwtPreviewOpen,
    szciPreviewOpen,
    setSzciPreviewOpen,
    rscorPreviewOpen,
    setRscorPreviewOpen,
    rscorV2PreviewOpen,
    setRscorV2PreviewOpen,
    rscorSurveyPreviewOpen,
    setRscorSurveyPreviewOpen,
    rrisiPreviewOpen,
    setRrisiPreviewOpen,
    rrisiDetailPreviewOpen,
    setRrisiDetailPreviewOpen,
    jtisiPreviewOpen,
    setJtisiPreviewOpen,
    jtisiDetailPreviewOpen,
    setJtisiDetailPreviewOpen,
    itisiPreviewOpen,
    setItisiPreviewOpen,
    itisiDetailPreviewOpen,
    setItisiDetailPreviewOpen,
    anodePreviewOpen,
    setAnodePreviewOpen,
    anodeRsaniPreviewOpen,
    setAnodeRsaniPreviewOpen,
    cpPreviewOpen,
    setCpPreviewOpen,
    rswniPreviewOpen,
    setRswniPreviewOpen,
    rovRicmiPreviewOpen,
    setRovRicmiPreviewOpen,
    divingAnmainPreviewOpen,
    setDivingAnmainPreviewOpen,
    rgviPreviewOpen,
    setRgviPreviewOpen,
    rcasnPreviewOpen,
    setRcasnPreviewOpen,
    rcasnSketchPreviewOpen,
    setRcasnSketchPreviewOpen,
    rcondPreviewOpen,
    setRcondPreviewOpen,
    rcondSketchPreviewOpen,
    setRcondSketchPreviewOpen,
    blPreviewOpen,
    setBlPreviewOpen,
    rgPreviewOpen,
    setRgPreviewOpen,
    sgPreviewOpen,
    setSgPreviewOpen,
    cuPreviewOpen,
    setCuPreviewOpen,
    seabedPreviewOpen,
    setSeabedPreviewOpen,
    seabedDetailPreviewOpen,
    setSeabedDetailPreviewOpen,
    photographyPreviewOpen,
    setPhotographyPreviewOpen,
    photographyLogPreviewOpen,
    setPhotographyLogPreviewOpen,
    videoLogPreviewOpen,
    setVideoLogPreviewOpen,
    generateVideoLogReport,
    generateVideoLogReportBlob,
    gvinsPreviewOpen,
    setGvinsPreviewOpen,
    bsinsPreviewOpen,
    setBsinsPreviewOpen,
    cvinsPreviewOpen,
    setCvinsPreviewOpen,
    cleanPreviewOpen,
    setCleanPreviewOpen,
    mpinsPreviewOpen,
    setMpinsPreviewOpen,
    utwtkPreviewOpen,
    setUtwtkPreviewOpen,
    szonePreviewOpen,
    setSzonePreviewOpen,
    cpclbPreviewOpen,
    setCpclbPreviewOpen,
    utclbPreviewOpen,
    setUtclbPreviewOpen,
    divingAnodePreviewOpen,
    setDivingAnodePreviewOpen,

    seabedTemplateType,
    setSeabedTemplateType,
    previewRecord,
    setPreviewRecord,
    generateAnomalyReport,
    generateAnomalyReportBlob,
    generateMGIReport,
    generateMGIReportBlob,
    generateRMGIReport,
    generateRMGIReportBlob,
    rmgiPreviewOpen,
    setRmgiPreviewOpen,
    divingFmdPreviewOpen,
    setDivingFmdPreviewOpen,
    divingScourPreviewOpen,
    setDivingScourPreviewOpen,
    divingScourSketchPreviewOpen,
    setDivingScourSketchPreviewOpen,
    divingScourSketchV2PreviewOpen,
    setDivingScourSketchV2PreviewOpen,
    generateDivingScourReport,
    generateDivingScourReportBlob,
    generateDivingScourSketchReport,
    generateDivingScourSketchReportBlob,
    generateDivingScourSketchV2Report,
    generateDivingScourSketchV2ReportBlob,
    divingMeasuPreviewOpen,
    setDivingMeasuPreviewOpen,
    divingRrisiPreviewOpen,
    setDivingRrisiPreviewOpen,
    divingRrisiDetailPreviewOpen,
    setDivingRrisiDetailPreviewOpen,
    divingJtisiPreviewOpen,
    setDivingJtisiPreviewOpen,
    divingJtisiDetailPreviewOpen,
    setDivingJtisiDetailPreviewOpen,
    divingItisiPreviewOpen,
    setDivingItisiPreviewOpen,
    divingItisiDetailPreviewOpen,
    setDivingItisiDetailPreviewOpen,
    divingItemReportPreviewOpen,
    setDivingItemReportPreviewOpen,
    divingItmainReportPreviewOpen,
    setDivingItmainReportPreviewOpen,
    generateDivingItemReport,
    generateDivingItemReportBlob,
    generateDivingITMAINReport,
    generateDivingITMAINReportBlob,
    generateFMDReport,
    generateFMDReportBlob,
    generateDivingFMDReport,
    generateDivingFMDReportBlob,
    generateDivingMEASUReport,
    generateDivingMEASUReportBlob,
    generateDivingRRISIReport,
    generateDivingRRISIReportBlob,
    generateDivingRRISIDetailReport,
    generateDivingRRISIDetailReportBlob,
    generateDivingJTISIReport,
    generateDivingJTISIReportBlob,
    generateDivingJTISIDetailReport,
    generateDivingJTISIDetailReportBlob,
    generateDivingITISIReport,
    generateDivingITISIReportBlob,
    generateDivingITISIDetailReport,
    generateDivingITISIDetailReportBlob,
    generateSZCIReport,
    generateSZCIReportBlob,
    generateUTWTReport,
    generateUTWTReportBlob,
    generateRGReport,
    generateRGReportBlob,
    generateSGReport,
    generateSGReportBlob,
    generateCUReport,
    generateCUReportBlob,
    generateBLReport,
    generateBLReportBlob,
    generateRSCORReport,
    generateRSCORReportBlob,
    generateRSCORV2Report,
    generateRSCORV2ReportBlob,
    generateRSCORSurveyReport,
    generateRSCORSurveyReportBlob,
    generateRRISIReport,
    generateRRISIReportBlob,
    generateRRISIDetailReport,
    generateRRISIDetailReportBlob,
    generateJTISIReport,
    generateJTISIReportBlob,
    generateJTISIDetailReport,
    generateJTISIDetailReportBlob,
    generateITISIReport,
    generateITISIReportBlob,
    generateITISIDetailReport,
    generateITISIDetailReportBlob,
    generateAnodeReport,
    generateAnodeReportBlob,
    generateAnodeRsaniReport,
    generateAnodeRsaniReportBlob,
    generateCPReport,
    generateCPReportBlob,
    generateRSWNIReport,
    generateRSWNIReportBlob,
    generateROVRICMIReport,
    generateROVRICMIReportBlob,
    generateDivingANMAINReport,
    generateDivingANMAINReportBlob,
    generateRGVIReport,
    generateRGVIReportBlob,
    generateRCASNReport,
    generateRCASNReportBlob,
    generateRCASNSketchReport,
    generateRCASNSketchReportBlob,
    generateRCONDReport,
    generateRCONDReportBlob,
    generateRCONDSketchReport,
    generateRCONDSketchReportBlob,
    generatePipelineEventSketchReport,
    generatePipelineEventSketchReportBlob,
    pipelineEventSketchPreviewOpen,
    setPipelineEventSketchPreviewOpen,
    pipelineDefectSummaryPreviewOpen,
    setPipelineDefectSummaryPreviewOpen,
    generatePipelineDefectSummaryReport,
    generatePipelineDefectSummaryReportBlob,
    generateROVNavigReport,
    generateROVNavigReportBlob,
    navigPreviewOpen,
    setNavigPreviewOpen,
    generateSeabedReport,
    generateSeabedReportBlob,
    generateSeabedDetailReport,
    generateSeabedDetailReportBlob,
    generateSeabedGasDetailReport,
    generateSeabedGasDetailReportBlob,
    seabedGasDetailPreviewOpen,
    setSeabedGasDetailPreviewOpen,
    generateSeabedCraterDetailReport,
    generateSeabedCraterDetailReportBlob,
    seabedCraterDetailPreviewOpen,
    setSeabedCraterDetailPreviewOpen,
    generatePhotographyReport,
    generatePhotographyReportBlob,
    generatePhotographyLogReport,
    generatePhotographyLogReportBlob,
    generateGVINSReport,
    generateGVINSReportBlob,
    generateBSINSReport,
    generateBSINSReportBlob,
    generateCVINSReport,
    generateCVINSReportBlob,
    generateCLEANReport,
    generateCLEANReportBlob,
    generateMPINSReport,
    generateMPINSReportBlob,
    generateUTWTKReport,
    generateUTWTKReportBlob,
    generateJobPackSummaryReportBlob,
    generateInspectionSummaryReportBlob,
    generateInspectionSummaryGraphReportBlob,
    generateSZONEReport,
    generateSZONEReportBlob,
    cpsurvDivingPreviewOpen,
    setCpsurvDivingPreviewOpen,
    generateDivingCPSURVReport,
    generateDivingCPSURVReportBlob,
    generateCPCLBReport,
    generateCPCLBReportBlob,
    generateUTCLBReport,
    generateUTCLBReportBlob,
    generateDivingAnodeReportBlob,
    divingMgiPreviewOpen,
    setDivingMgiPreviewOpen,
    generateDivingMGIReportBlob,
    divingAcfmcPreviewOpen,
    setDivingAcfmcPreviewOpen,
    generateDivingACFMCReportBlob,
    divingPlcoPreviewOpen,
    setDivingPlcoPreviewOpen,
    generateDivingPLCOReportBlob,
    rovRwdiPreviewOpen,
    setRovRwdiPreviewOpen,
    generateROVRWDIReportBlob,
    incompleteFlaggedPreviewOpen,
    setIncompleteFlaggedPreviewOpen,
    generateIncompleteFlaggedReport,
    generateIncompleteFlaggedReportBlob,

    divingDcasnUwPreviewOpen,
    setDivingDcasnUwPreviewOpen,
    divingDcasnTsPreviewOpen,
    setDivingDcasnTsPreviewOpen,
    generateDivingDCASNUWReport,
    generateDivingDCASNUWReportBlob,
    generateDivingDCASNTSReport,
    generateDivingDCASNTSReportBlob,

    divingDcondUwPreviewOpen,
    setDivingDcondUwPreviewOpen,
    divingDcondTsPreviewOpen,
    setDivingDcondTsPreviewOpen,
    generateDivingDCONDUWReport,
    generateDivingDCONDUWReportBlob,
    generateDivingDCONDTSReport,
    generateDivingDCONDTSReportBlob,
    generateDivingDCASNReport,
    generateDivingDCASNReportBlob,
    generateDivingDCONDReport,
    generateDivingDCONDReportBlob,

    generateInspectionReportByType,
    generateFullInspectionReport,
    reportConfig,
    setReportConfig,
  } = useWorkspaceReports(
    supabase,
    jobPackId,
    structureId,
    headerData,
    allWorkspaceRecords && allWorkspaceRecords.length > 0 ? allWorkspaceRecords : currentRecords,
    pendingAttachments,
    allInspectionTypes
  );

  /**
   * Robust SOW Status Synchronization
   * Derived from aggregated insp_records for a specific COMPONENT + TASK
   */
  const syncSowStatus = useCallback(
    async (
      compId: number,
      taskInput: string,
      currentElevation?: number,
      currentStatus?: string
    ) => {
      let activeSowId = sowId ? Number(sowId) : null;
      let activeReportNo = headerData.sowReportNo;

      // 0. Resolve or Create u_sow parent if missing
      if (!activeSowId && jobPackId && structureId) {
        console.log("[SOW Sync] Resolving missing sowId...");
        const { data: existingSow } = await supabase
          .from("u_sow")
          .select("id, report_numbers")
          .eq("jobpack_id", Number(jobPackId))
          .eq("structure_id", Number(structureId))
          .limit(1)
          .maybeSingle();

        if (existingSow) {
          activeSowId = existingSow.id;
          if (!activeReportNo || activeReportNo === "N/A") {
            const firstReport = existingSow.report_numbers?.[0];
            activeReportNo = firstReport ? firstReport.number : null;
          }
        } else {
          const userRes = await supabase.auth.getUser();
          const userId = userRes.data.user?.id || "system";
          const resolvedReport = activeReportNo && activeReportNo !== "N/A"
            ? activeReportNo
            : `SOW-${new Date().getFullYear()}`;
          const { data: newSow } = await supabase
            .from("u_sow")
            .insert({
              company_id: activeCompanyId,
              jobpack_id: Number(jobPackId),
              structure_id: Number(structureId),
              structure_type: headerData.structureType === "pipeline" ? "PIPELINE" : "PLATFORM",
              structure_title: headerData.platformName,
              report_numbers: [{ number: resolvedReport, job_type: jtParam || "UNKNOWN" }],
              total_items: 0,
              completed_items: 0,
              incomplete_items: 0,
              pending_items: 0,
              status: "pending",
              created_by: userId,
            })
            .select("id")
            .single();

          if (newSow) {
            activeSowId = newSow.id;
            if (!activeReportNo || activeReportNo === "N/A")
              activeReportNo = `SOW-${new Date().getFullYear()}`;

            // Update URL params so subsequent operations recognize the SOW
            const newParams = new URLSearchParams(window.location.search);
            newParams.set("sow", String(newSow.id));
            window.history.replaceState(
              null,
              "",
              `${window.location.pathname}?${newParams.toString()}`
            );
          }
        }
      }

      if (!activeSowId) return;

      // 1. Resolve the canonical task info FIRST
      const it = allInspectionTypes.find(
        (t) => t.code === taskInput || t.name?.toLowerCase() === taskInput.toLowerCase()
      );

      if (!it) {
        console.warn(
          `[SOW Sync] Skip: Could not resolve task "${taskInput}" in inspection library.`
        );
        return;
      }

      const taskCode = it.code; // Canonical code

      // 2. Get the SOW item for this component + canonical task + report scope
      let existingQuery = supabase
        .from("u_sow_items")
        .select("*")
        .eq("sow_id", activeSowId)
        .eq("component_id", compId)
        .eq("inspection_code", taskCode);

      if (activeReportNo && activeReportNo !== "N/A" && activeReportNo !== "Unknown Report") {
        existingQuery = existingQuery.eq("report_number", activeReportNo);
      }

      let { data: existing, error: fetchSowErr } = await existingQuery.maybeSingle();

      // Fallback: If not found with exact report_number, match without report_number restriction
      if (!existing) {
        const { data: fallbackExisting } = await supabase
          .from("u_sow_items")
          .select("*")
          .eq("sow_id", activeSowId)
          .eq("component_id", compId)
          .eq("inspection_code", taskCode)
          .maybeSingle();
        if (fallbackExisting) existing = fallbackExisting;
      }

      if (fetchSowErr) {
        console.error(`[SOW Sync] Fetch failed for ${taskCode}:`, fetchSowErr);
        return;
      }

      const userRes = await supabase.auth.getUser();
      const user = userRes.data.user;
      const userName = user?.user_metadata?.full_name || user?.email || user?.id || "system";

      if (existing) {
        // Query actual remaining/existing records in database
        let countQuery = supabase
          .from("insp_records")
          .select("insp_id, status, has_anomaly, inspection_date", { count: "exact" })
          .eq("component_id", compId)
          .eq("inspection_type_code", taskCode);

        if (structureId) {
          countQuery = countQuery.eq("structure_id", Number(structureId));
        }

        const { data: matchedRecords, count: exactCount } = await countQuery.order("inspection_date", { ascending: false });
        const actualCount = exactCount !== null && exactCount !== undefined ? exactCount : (matchedRecords ? matchedRecords.length : 0);
        const latestDate = matchedRecords && matchedRecords.length > 0 ? matchedRecords[0].inspection_date : null;

        const updatedFields: any = {
          updated_at: new Date().toISOString(),
          updated_by: userName,
          last_inspection_date: actualCount > 0 ? (latestDate || format(new Date(), "yyyy-MM-dd")) : null,
          inspection_count: actualCount,
        };

        // Helper to get status from remaining records
        const getEffectiveStatus = async (elevStart?: number, elevEnd?: number) => {
          let query = supabase
            .from("insp_records")
            .select("status, has_anomaly")
            .eq("component_id", compId)
            .eq("inspection_type_code", taskCode);

          if (structureId) {
            query = query.eq("structure_id", Number(structureId));
          }

          if (elevStart !== undefined && elevEnd !== undefined) {
            query = query
              .gte("elevation", Math.min(elevStart, elevEnd))
              .lte("elevation", Math.max(elevStart, elevEnd));
          }

          const { data } = await query;
          if (!data || data.length === 0) return "pending";
          const hasAnomaly = (data as any[]).some((r: any) => r.has_anomaly || String(r.status).toUpperCase() === "ANOMALY");
          if (hasAnomaly) return "anomaly";
          const hasIncomplete = (data as any[]).some((r: any) => String(r.status).toUpperCase() === "INCOMPLETE");
          return hasIncomplete ? "incomplete" : "completed";
        };

        // 3a. Handle Elevation-bound SOW Item
        if (
          existing.elevation_required &&
          existing.elevation_data &&
          Array.isArray(existing.elevation_data)
        ) {
          const updatedElevationData = await Promise.all(
            existing.elevation_data.map(async (elev: any) => {
              if (actualCount === 0) {
                return { ...elev, status: "pending" };
              }
              const start = parseFloat(elev.start);
              const end = parseFloat(elev.end);
              const isInRange =
                currentElevation !== undefined &&
                currentElevation >= Math.min(start, end) &&
                currentElevation <= Math.max(start, end);

              if (isInRange) {
                const status = currentStatus
                  ? currentStatus.toLowerCase()
                  : await getEffectiveStatus(start, end);
                return { ...elev, status };
              }
              return elev;
            })
          );

          updatedFields.elevation_data = updatedElevationData;

          // Recalculate overall status
          const allDone = updatedElevationData.every((e: any) => e.status === "completed");
          const anyIncomplete = updatedElevationData.some((e: any) => e.status === "incomplete");
          const anyAnomaly = updatedElevationData.some((e: any) => e.status === "anomaly");
          const allPending = updatedElevationData.every((e: any) => e.status === "pending");

          if (anyAnomaly) updatedFields.status = "anomaly";
          else if (anyIncomplete) updatedFields.status = "incomplete";
          else if (allDone) updatedFields.status = "completed";
          else if (allPending) updatedFields.status = "pending";
          else updatedFields.status = "incomplete";
        } else {
          // 3b. Handle Standard SOW Item
          updatedFields.status = actualCount === 0
            ? "pending"
            : (currentStatus ? currentStatus.toLowerCase() : await getEffectiveStatus());
        }

        const { error: updateErr } = await supabase
          .from("u_sow_items")
          .update(updatedFields)
          .eq("id", existing.id);

        if (updateErr) {
          console.error("[SOW Sync] Update error:", updateErr);
        } else {
          // Recalculate parent SOW totals
          const { data: refreshedItems } = await supabase
            .from("u_sow_items")
            .select("status")
            .eq("sow_id", activeSowId);

          if (refreshedItems) {
            const totalItems = refreshedItems.length;
            const completedItems = refreshedItems.filter((i: any) => i.status === "completed" || i.status === "anomaly").length;
            const incompleteItems = refreshedItems.filter((i: any) => i.status === "incomplete").length;
            const pendingItems = refreshedItems.filter((i: any) => i.status === "pending").length;

            await supabase
              .from("u_sow")
              .update({
                total_items: totalItems,
                completed_items: completedItems,
                incomplete_items: incompleteItems,
                pending_items: pendingItems,
                updated_at: new Date().toISOString(),
              })
              .eq("id", activeSowId);
          }

          // Immediately update componentsSow and selectedComp in local React state
          setComponentsSow((prev) =>
            (prev || []).map((comp: any) => {
              if (comp.id !== compId) return comp;
              const updatedTaskStatuses = (comp.taskStatuses || []).map((ts: any) => {
                if (ts.code === taskCode || String(ts.code).toUpperCase() === String(taskCode).toUpperCase()) {
                  return { ...ts, status: updatedFields.status };
                }
                return ts;
              });
              return { ...comp, taskStatuses: updatedTaskStatuses };
            })
          );
          setSelectedComp((prev: any) => {
            if (!prev || prev.id !== compId) return prev;
            const updatedTaskStatuses = (prev.taskStatuses || []).map((ts: any) => {
              if (ts.code === taskCode || String(ts.code).toUpperCase() === String(taskCode).toUpperCase()) {
                return { ...ts, status: updatedFields.status };
              }
              return ts;
            });
            return { ...prev, taskStatuses: updatedTaskStatuses };
          });
        }
      } else {
        // 4. Auto-add to SOW if missing (Standard fallback)
        let newStatus: "pending" | "completed" | "incomplete" = "completed";
        if (currentStatus?.toUpperCase() === "INCOMPLETE") {
          newStatus = "incomplete";
        }

        const compObj = allComps.find((c) => c.id === compId);
        console.log(
          `[Status Sync] -> AUTO-ADDING to SOW: ${compObj?.name || compId} with task ${taskCode}`
        );

        const { error: insertError } = await supabase.from("u_sow_items").insert({
          company_id: activeCompanyId,
          sow_id: activeSowId,
          component_id: compId,
          component_qid: compObj?.name || compObj?.q_id || `COMP-${compId}`,
          component_type: compObj?.raw?.type || null,
          inspection_type_id: it.id,
          inspection_code: taskCode,
          inspection_name: it.name,
          status: newStatus,
          report_number:
            activeReportNo && activeReportNo !== "N/A" ? activeReportNo : headerData.sowReportNo,
          elevation_required: false,
          created_by: userName,
          updated_by: userName,
        });

        if (!insertError) {
          toast.success(`Component ${compObj?.name || compId} added to SOW.`);

          // Immediately update componentsSow and componentsNonSow in local React state
          const newStatusObj = { code: taskCode, status: newStatus, count: 1, recordCount: 1 };
          const updateCompWithNewTask = (comp: any) => {
            const curTasks = comp.tasks || [];
            const curStatuses = comp.taskStatuses || [];
            return {
              ...comp,
              tasks: curTasks.includes(taskCode) ? curTasks : [...curTasks, taskCode],
              taskStatuses: curStatuses.some((ts: any) => String(ts.code).toUpperCase() === String(taskCode).toUpperCase())
                ? curStatuses.map((ts: any) => String(ts.code).toUpperCase() === String(taskCode).toUpperCase() ? { ...ts, status: newStatus } : ts)
                : [...curStatuses, newStatusObj],
            };
          };

          setComponentsSow((prev) => {
            const exists = (prev || []).some((c: any) => c.id === compId);
            if (exists) {
              return (prev || []).map((c: any) => (c.id === compId ? updateCompWithNewTask(c) : c));
            }
            const compToPromote = (allComps || []).find((c: any) => c.id === compId) || compObj;
            return compToPromote ? [...(prev || []), updateCompWithNewTask(compToPromote)] : prev;
          });

          setComponentsNonSow((prev) => (prev || []).filter((c: any) => c.id !== compId));
          setAllComps((prev) => (prev || []).map((c: any) => (c.id === compId ? updateCompWithNewTask(c) : c)));
          setSelectedComp((prev: any) => (prev && prev.id === compId ? updateCompWithNewTask(prev) : prev));

          // Keep totals synchronized
          const { data: sowData } = await supabase
            .from("u_sow")
            .select("total_items, pending_items, report_numbers")
            .eq("id", Number(sowId))
            .maybeSingle();

          if (sowData) {
            const currentReports = sowData.report_numbers || [];
            const hasReport = currentReports.some((r: any) => r.number === headerData.sowReportNo);

            const updatePayload: any = {
              total_items: (sowData.total_items || 0) + 1,
              updated_by: userName,
              updated_at: new Date().toISOString(),
            };

            if (!hasReport && headerData.sowReportNo && headerData.sowReportNo !== "N/A") {
              updatePayload.report_numbers = [
                ...currentReports,
                {
                  number: headerData.sowReportNo,
                  job_type: headerData.jobType || "Unassigned",
                  date: new Date().toISOString(),
                },
              ];
            }

            await supabase.from("u_sow").update(updatePayload).eq("id", Number(sowId));
          }

          // Sync to Jobpack Metadata to ensure badges show up in modify screen
          const { data: jobPack } = await supabase
            .from("jobpack")
            .select("metadata")
            .eq("id", Number(jobPackId))
            .single();
          if (jobPack) {
            const metadata = jobPack.metadata || {};
            const inspections = metadata.inspections || {};
            const structType = headerData.structureType === "pipeline" ? "PIPELINE" : "PLATFORM";
            const key = `${structType}-${structureId}`;

            const currentList = inspections[key] || [];
            if (!currentList.some((item: any) => item.code === it.code)) {
              inspections[key] = [
                ...currentList,
                { id: it.id, code: it.code, name: it.name, metadata: it.metadata },
              ];

              // Ensure structure is also in the list
              const structures = metadata.structures || [];
              if (!structures.some((s: any) => s.id == structureId && s.type === structType)) {
                structures.push({
                  id: Number(structureId),
                  type: structType,
                  title: headerData.platformName,
                });
              }

              await supabase
                .from("jobpack")
                .update({
                  metadata: { ...metadata, inspections, structures },
                })
                .eq("id", Number(jobPackId));
            }
          }
        } else {
          console.error("[SOW Sync] Auto-add SOW failed:", insertError);
        }
      }

      // 5. Invalidate query to refresh UI (including sidebar)
      queryClient.invalidateQueries({ queryKey: ["sow-data"] });
    },
    [sowId, supabase, queryClient, allInspectionTypes, allComps, headerData, jobPackId, structureId]
  );

  // Resolver effect to convert name parameters into ID parameters
  useEffect(() => {
    async function resolveParams() {
      if (!jobPackId || !structureId) return;

      const isJpNaN = isNaN(Number(jobPackId));
      const isStrNaN = isNaN(Number(structureId));

      // If both are already numbers, no need to resolve
      if (!isJpNaN && !isStrNaN) return;

      const resolveKey = `${jobPackId}_${structureId}_${sowIdFull}_${targetReportNumber}`;
      if (lastResolvedParamsRef.current === resolveKey) return;
      lastResolvedParamsRef.current = resolveKey;

      let resolvedJobPackId = jobPackId;
      let resolvedStructureId = structureId;
      let resolvedSowId = sowIdFull;
      let resolvedSowReport = targetReportNumber;
      let resolvedJobType = searchParams.get("jobType") || "";

      // 1. Resolve Jobpack Name to ID
      if (isJpNaN) {
        const { data: jpExact } = await supabase
          .from("jobpack")
          .select("id")
          .eq("name", jobPackId)
          .maybeSingle();

        if (jpExact) {
          resolvedJobPackId = String(jpExact.id);
        } else {
          const prefix = jobPackId.substring(0, 4);
          const { data: candidates } = await supabase
            .from("jobpack")
            .select("id, name")
            .ilike("name", `${prefix}%`);

          if (candidates) {
            const normalize = (s: string) => s.toUpperCase().replace(/0/g, 'O').replace(/\s+/g, '');
            const targetNorm = normalize(jobPackId);
            const matched = (candidates as any[]).find((c: any) => normalize(c.name) === targetNorm);
            if (matched) {
              resolvedJobPackId = String(matched.id);
            }
          }
        }
      }

      // 2. Resolve Structure Title to ID
      if (isStrNaN) {
        const { data: platData } = await supabase
          .from("platform" as any)
          .select("plat_id")
          .eq("title", structureId)
          .maybeSingle() as any;

        if (platData) {
          resolvedStructureId = String(platData.plat_id);
        } else {
          const { data: pipeData } = await supabase
            .from("u_pipeline" as any)
            .select("pipe_id")
            .eq("title", structureId)
            .maybeSingle() as any;

          if (pipeData) {
            resolvedStructureId = String(pipeData.pipe_id);
          }
        }
      }

      // 3. Resolve SOW Report and Job Type if combined (e.g. "2010 / MAJOR")
      if (targetReportNumber && targetReportNumber.includes("/")) {
        const parts = targetReportNumber.split("/");
        resolvedSowReport = parts[0].trim();
        resolvedJobType = parts[1].trim();
      }

      // 4. Resolve SOW ID using the resolved jobpack & structure
      if (resolvedJobPackId && resolvedStructureId && !resolvedSowId) {
        const { data: sowData } = await supabase
          .from("u_sow")
          .select("id")
          .eq("jobpack_id", Number(resolvedJobPackId))
          .eq("structure_id", Number(resolvedStructureId))
          .maybeSingle();

        if (sowData) {
          resolvedSowId = String(sowData.id);
        }
      }

      // 5. Update URL search parameters if anything changed
      if (
        resolvedJobPackId !== jobPackId ||
        resolvedStructureId !== structureId ||
        resolvedSowId !== sowIdFull ||
        resolvedSowReport !== targetReportNumber ||
        resolvedJobType !== searchParams.get("jobType")
      ) {
        const params = new URLSearchParams(window.location.search);
        if (resolvedJobPackId) params.set("jobpack", resolvedJobPackId);
        if (resolvedStructureId) params.set("structure", resolvedStructureId);
        if (resolvedSowId) params.set("sow", resolvedSowId);
        if (resolvedSowReport) params.set("sowReport", resolvedSowReport);
        if (resolvedJobType) params.set("jobType", resolvedJobType);

        console.log("[Resolver] Redirecting with resolved parameters:", params.toString());
        router.replace(`${window.location.pathname}?${params.toString()}`, { scroll: false });
      }
    }

    resolveParams();
  }, [jobPackId, structureId, sowIdFull, targetReportNumber, supabase, router, searchParams]);

  useEffect(() => {
    async function fetchHeaderInfo() {
      if (!jobPackId || !structureId) return;
      if (isNaN(Number(jobPackId)) || isNaN(Number(structureId))) return;

      const headerKey = `${jobPackId}_${structureId}_${sowId || ""}_${jpParam || ""}_${strParam || ""}_${sowParam || ""}_${jtParam || ""}`;
      if (lastHeaderFetchedKeyRef.current === headerKey) return;
      lastHeaderFetchedKeyRef.current = headerKey;

      const currentParams = new URLSearchParams(window.location.search);
      let urlNeedsUpdate = false;
      let jobpackName = jpParam || `JP-${jobPackId}`;
      let platformName = strParam || "Unknown Structure";
      let sowReportNo = sowParam || "Unknown Report";
      let waterDepth = 0;

      try {
        // Fetch Jobpack Name, Structure Type, Vessel Metadata, Platform, Pipeline, SOW, and SOW items in PARALLEL
        const [jpResult, strTypeResult, jpMetaResult, platResult, pipeResult, sowResult, sowItemsResult] = await Promise.all([
          // Jobpack name
          !jpParam
            ? supabase.from("jobpack").select("name").eq("id", Number(jobPackId)).single()
            : Promise.resolve({ data: null }),
          // Structure type
          supabase.from("structure").select("str_type").eq("str_id", Number(structureId)).single(),
          // Vessel from Jobpack metadata
          supabase.from("jobpack").select("metadata").eq("id", Number(jobPackId)).single(),
          // Platform details
          supabase.from("platform" as any).select("title, depth").eq("plat_id", Number(structureId)).maybeSingle() as any,
          // Pipeline details
          supabase.from("u_pipeline" as any).select("title, depth").eq("pipe_id", Number(structureId)).maybeSingle() as any,
          // SOW resolution (only if sowId is not present)
          !sowId
            ? supabase.from("u_sow").select("id, report_numbers").eq("jobpack_id", Number(jobPackId)).eq("structure_id", Number(structureId))
            : Promise.resolve({ data: null }),
          // SOW items resolution (only if sowId is present)
          (sowId && !sowParam)
            ? supabase.from("u_sow_items").select("report_number").eq("sow_id", sowId).not("report_number", "is", null).limit(1)
            : Promise.resolve({ data: null }),
        ]);

        // Process Jobpack Name
        if (jpResult.data?.name) {
          jobpackName = jpResult.data.name;
          if (!currentParams.get("jpName")) {
            currentParams.set("jpName", jpResult.data.name);
            urlNeedsUpdate = true;
          }
        }

        // Process Structure Type
        let detectedStructureType: "platform" | "pipeline" = "platform";
        if (strTypeResult.data?.str_type) {
          detectedStructureType = strTypeResult.data.str_type.toLowerCase().includes("pipeline")
            ? "pipeline"
            : "platform";
        }

        // Process structure-specific details
        if (detectedStructureType === "platform") {
          const platData = platResult.data;
          if (platData) {
            setHeaderData((prev) => ({
              ...prev,
              platformName: platData.title || prev.platformName,
              waterDepth: platData.depth || prev.waterDepth,
              structureType: "platform",
            }));
            if (!strParam && platData.title && !currentParams.get("structName")) {
              currentParams.set("structName", platData.title);
              urlNeedsUpdate = true;
            }
            if (!strParam && platData.title) platformName = platData.title;
            if (platData.depth) waterDepth = Number(platData.depth);
          }
        } else {
          const pipeData = pipeResult.data;
          if (pipeData) {
            setHeaderData((prev) => ({
              ...prev,
              platformName: pipeData.title || prev.platformName,
              structureType: "pipeline",
            }));
            if (!strParam && pipeData.title && !currentParams.get("structName")) {
              currentParams.set("structName", pipeData.title);
              urlNeedsUpdate = true;
            }
            if (!strParam && pipeData.title) platformName = pipeData.title;
            if (pipeData.depth) waterDepth = Number(pipeData.depth);
          }
        }

        // Resolve SOW ID and Report Number
        if (!sowId) {
          const resolvedSows = sowResult.data;
          const resolvedSow = resolvedSows?.[0];

          if (resolvedSow) {
            // Find report number
            let resolvedReportNo = "";
            const currentReports = resolvedSow.report_numbers || [];
            if (sowParam) {
              const match = currentReports.find(
                (r: any) => r.number === sowParam || r.REP_PREFIX === sowParam
              );
              if (match) resolvedReportNo = match.number || match.REP_PREFIX || "";
            } else if (currentReports.length > 0) {
              resolvedReportNo = currentReports[0].number || currentReports[0].REP_PREFIX || "";
            }
            if (resolvedReportNo) sowReportNo = resolvedReportNo;

            // Patch the URL so the workspace knows the sow going forward
            if (!currentParams.get("sow")) {
              currentParams.set("sow", String(resolvedSow.id));
              urlNeedsUpdate = true;
            }
          } else if (sowParam) {
            // Create it if sowParam is provided but no record exists yet
            const userRes = await supabase.auth.getUser();
            const userId = userRes.data.user?.id || "system";
            const { data: newSow } = await supabase
              .from("u_sow")
              .insert({
                jobpack_id: Number(jobPackId),
                structure_id: Number(structureId),
                structure_type: detectedStructureType === "pipeline" ? "PIPELINE" : "PLATFORM",
                structure_title: platformName,
                report_numbers: [{ number: sowParam, job_type: jtParam || "UNKNOWN" }],
                total_items: 0,
                completed_items: 0,
                incomplete_items: 0,
                pending_items: 0,
                status: "pending",
                created_by: userId,
              })
              .select("id")
              .single();

            if (newSow) {
              currentParams.set("sow", String(newSow.id));
              urlNeedsUpdate = true;
            }
          }
        } else if (!sowParam && sowId) {
          const sowItemData = sowItemsResult.data;
          if (sowItemData && sowItemData.length > 0) {
            sowReportNo = sowItemData[0].report_number;
          } else if (sowIdFull && sowIdFull.includes("-")) {
            sowReportNo = sowIdFull.split("-").slice(1).join("-");
          } else {
            sowReportNo = sowIdFull || `SOW-${sowId}`;
          }

          // Sanitize if it's a filter string from a malformed link
          if (sowReportNo && sowReportNo.includes("=")) {
            sowReportNo = sowReportNo.split("=").pop() || sowReportNo;
          }
        }

        // Process Vessel from Jobpack (already fetched in parallel above)
        let vessel = "N/A";
        if (jpMetaResult.data?.metadata) {
          const meta = jpMetaResult.data.metadata as any;
          if (
            meta.vessel_history &&
            Array.isArray(meta.vessel_history) &&
            meta.vessel_history.length > 0
          ) {
            vessel = meta.vessel_history.map((v: any) => v.name || v).join(", ");
          } else if (meta.vessel) {
            vessel = meta.vessel;
          }
        }

        setHeaderData({
          jobpackName,
          platformName,
          sowReportNo,
          jobType: jtParam || "",
          structureType: detectedStructureType,
          waterDepth,
          vessel,
        });
        setGlobalUrlType(detectedStructureType);

        if (urlNeedsUpdate) {
          router.replace(`${window.location.pathname}?${currentParams.toString()}`, { scroll: false });
        }

      } catch (err) {
        console.error("fetchHeaderInfo error", err);
      }
    }
    fetchHeaderInfo();
  }, [jobPackId, structureId, sowId, sowIdFull, supabase, jpParam, strParam, sowParam, jtParam, router]);

  const parseDbDate = useCallback((dateString?: string | null): Date => {
    return parseClientDate(dateString);
  }, []);

  const openFloatingWindow = async (title: string, defaultWidth = 1000, defaultHeight = 600) => {
    let win: Window | null = null;

    // Check if Chrome Document Picture-in-Picture API is available and not currently occupied by another floating panel
    const dpip = (window as any).documentPictureInPicture;
    if (dpip && typeof dpip.requestWindow === "function" && !dpip.window) {
      try {
        win = await dpip.requestWindow({
          width: defaultWidth,
          height: defaultHeight,
        });
      } catch (err) {
        console.warn("Document PiP request failed, using popup window fallback:", err);
      }
    }

    // Fallback to standard multi-window popout via window.open if PiP is occupied or unsupported
    if (!win) {
      const left = Math.max(0, Math.floor((window.screen.width - defaultWidth) / 2));
      const top = Math.max(0, Math.floor((window.screen.height - defaultHeight) / 2));
      win = window.open(
        "about:blank",
        `popout_${title.replace(/\s+/g, "_")}_${Date.now()}`,
        `width=${defaultWidth},height=${defaultHeight},top=${top},left=${left},resizable=yes,scrollbars=yes,status=no,toolbar=no,menubar=no`
      );
    }

    if (!win) {
      toast.error("Could not open floating window. Please check browser popup blocker permissions.");
      return null;
    }

    // Copy stylesheets (both link tags and inline style tags)
    Array.from(document.querySelectorAll('link[rel="stylesheet"], style')).forEach((stylesheet) => {
      try {
        win!.document.head.appendChild(stylesheet.cloneNode(true));
      } catch (e) {}
    });

    // Copy dynamic CSS rules generated at runtime
    Array.from(document.styleSheets).forEach((sheet) => {
      try {
        if (sheet.cssRules) {
          const newStyle = win!.document.createElement("style");
          Array.from(sheet.cssRules).forEach((rule) => {
            newStyle.appendChild(win!.document.createTextNode(rule.cssText));
          });
          win!.document.head.appendChild(newStyle);
        }
      } catch (e) {}
    });

    // Sync dark mode configuration and base classes
    const isDark = document.documentElement.classList.contains("dark");
    if (isDark) {
      win.document.documentElement.classList.add("dark");
    }
    win.document.body.className = document.body.className;

    const bg = isDark ? "#0b0f19" : "#ffffff";
    const text = isDark ? "#f8fafc" : "#0f172a";

    win.document.title = title;
    win.document.head.insertAdjacentHTML(
      "beforeend",
      `<style>
        html, body { 
          height: 100% !important;
          width: 100% !important;
          margin: 0 !important; 
          padding: 0 !important; 
          overflow: hidden !important; 
          background: ${bg} !important; 
          color: ${text} !important; 
          font-family: system-ui, -apple-system, sans-serif !important; 
        }
        * {
          box-sizing: border-box;
        }
      </style>`
    );

    return win;
  };

  const [poppedOutWindows, setPoppedOutWindows] = useState<Record<string, Window | null>>({});

  const handleTogglePanelPopout = useCallback(async (panelId: string, panelName?: string) => {
    let title = panelName || panelId;
    if (panelId === "opsLog") title = inspMethod === "DIVING" ? "Diver Log" : "ROV Log";
    if (panelId === "videoLog") title = "Video Log";
    if (panelId === "videoPreview") title = "Photo / Video Grab";
    if (panelId === "form") title = "Inspection Form";
    if (panelId === "events") title = "Captured Events";
    if (panelId === "components") title = isPipe ? "Event Menu" : "Component List";
    if (panelId === "history") title = "History Data";
    if (panelId === "inspectionInfo") title = "Inspection Info";
    if (panelId === "quickShortcuts") title = "Quick Log";

    if (poppedOutWindows[panelId]) {
      try {
        poppedOutWindows[panelId]?.close();
      } catch (e) {}
      setPoppedOutWindows((prev) => {
        const next = { ...prev };
        delete next[panelId];
        return next;
      });
      if (panelId === "videoPreview") setPipWindow(null);
      if (panelId === "events") setCapturedEventsPipWindow(null);
      return;
    }

    let width = 1000;
    let height = 650;
    if (panelId === "form") { width = 1100; height = 750; }
    if (panelId === "events") { width = 1200; height = 700; }
    if (panelId === "components") { width = 950; height = 700; }
    if (panelId === "videoPreview") { width = 960; height = 600; }
    if (panelId === "videoLog") { width = 900; height = 650; }
    if (panelId === "inspectionInfo") { width = 800; height = 550; }
    if (panelId === "quickShortcuts") { width = 850; height = 600; }

    const win = await openFloatingWindow(title, width, height);
    if (!win) return;

    if (panelId === "videoPreview") {
      win.document.body.style.background = "#000";
      setPipWindow(win);
    }
    if (panelId === "events") {
      setCapturedEventsPipWindow(win);
    }

    setPoppedOutWindows((prev) => ({
      ...prev,
      [panelId]: win,
    }));

    const cleanup = () => {
      setPoppedOutWindows((prev) => {
        const next = { ...prev };
        delete next[panelId];
        return next;
      });
      if (panelId === "videoPreview") setPipWindow(null);
      if (panelId === "events") setCapturedEventsPipWindow(null);
    };

    win.addEventListener("pagehide", cleanup);
    win.addEventListener("beforeunload", cleanup);
  }, [inspMethod, isPipeline, headerData, poppedOutWindows]);

  const renderPanelWithPopout = useCallback((
    panelId: string,
    panelName: string,
    panelJSX: React.ReactNode
  ) => {
    const popoutWin = poppedOutWindows[panelId];
    if (popoutWin) {
      return (
        <div className="flex flex-col items-center justify-center h-full w-full bg-slate-900/90 text-slate-300 p-6 text-center border border-slate-800 rounded-lg">
          <div className="p-3 rounded-full bg-blue-500/10 border border-blue-500/20 mb-3 text-blue-400">
            <ExternalLink className="w-6 h-6 animate-pulse" />
          </div>
          <h4 className="text-xs font-black uppercase tracking-widest text-white mb-1">
            {panelName} Popped Out
          </h4>
          <p className="text-[10px] text-slate-400 max-w-xs mb-4">
            This panel is active in an extended floating window. Move it to your secondary monitor for multi-screen inspection.
          </p>
          <Button
            variant="outline"
            size="sm"
            className="h-8 text-[10px] font-bold uppercase tracking-wider text-blue-400 border-blue-800 hover:bg-blue-900/30 gap-1.5"
            onClick={() => handleTogglePanelPopout(panelId, panelName)}
          >
            <Minimize2 className="w-3.5 h-3.5" /> Restore to Dock
          </Button>
          {(createPortal(panelJSX, popoutWin.document.body) as any)}
        </div>
      );
    }
    return panelJSX;
  }, [poppedOutWindows, handleTogglePanelPopout]);

  const handlePopoutCapturedEvents = async () => {
    handleTogglePanelPopout("events", "Captured Events");
  };

  const handleDeleteTape = async (tapeIdToDelete: number) => {
    // Double check no events exist
    const hasEvents = videoEvents.some((evt) => String(evt.tape_id) === String(tapeIdToDelete));
    if (hasEvents) {
      toast.error("Tape has video logs and cannot be deleted");
      return;
    }

    const { error } = await supabase
      .from("insp_video_tapes")
      .delete()
      .eq("tape_id", tapeIdToDelete);
    if (error) {
      toast.error("Failed to delete tape: " + error.message);
    } else {
      toast.success("Tape deleted successfully");
      setJobTapes((prev) => prev.filter((t) => t.tape_id !== tapeIdToDelete));
      if (tapeId === tapeIdToDelete) {
        setTapeId(null);
        setTapeNo("");
        setVidTimer(0);
      }
    }
  };

  const handleDeleteRecord = async (id: number, skipConfirm: boolean = false) => {
    // Fetch record to check for latest anomaly/finding rule
    const { data: record } = await supabase
      .from("insp_records")
      .select("*, insp_anomalies(*)")
      .eq("insp_id", id)
      .single();

    if (record?.has_anomaly && record.insp_anomalies?.[0]) {
      const anomaly = record.insp_anomalies[0];
      const category = anomaly.record_category;

      // Check if there's any later anomaly/finding in the same sequence
      const { data: laterAnomalies } = await supabase
        .from("insp_anomalies")
        .select("anomaly_id, insp_records!inner(structure_id, jobpack_id, sow_report_no)")
        .eq("record_category", category)
        .eq("insp_records.structure_id", record.structure_id)
        .eq("insp_records.jobpack_id", record.jobpack_id)
        .eq("insp_records.sow_report_no", record.sow_report_no)
        .gt("sequence_no", anomaly.sequence_no)
        .limit(1);

      if (laterAnomalies && laterAnomalies.length > 0) {
        toast.error(
          `Cannot delete this ${category.toLowerCase()}. Only the latest ${category.toLowerCase()} in the sequence can be deleted. Please rectify it instead.`
        );
        return;
      }
    }

    if (!skipConfirm) {
      if (
        !confirm(
          "Are you sure you want to permanently delete this inspection record and all its associated attachments?"
        )
      )
        return;
    }

    try {
      // 1. Collect all linked anomaly IDs
      const anomalyIds: number[] = (record?.insp_anomalies || [])
        .map((a: any) => Number(a.anomaly_id))
        .filter((aid: number) => !isNaN(aid) && aid > 0);

      const { data: extraAnoms } = await supabase
        .from("insp_anomalies")
        .select("anomaly_id")
        .eq("inspection_id", id);
      (extraAnoms || []).forEach((ea: any) => {
        const aid = Number(ea.anomaly_id);
        if (aid && !anomalyIds.includes(aid)) anomalyIds.push(aid);
      });

      // 2. Fetch and remove all attachments (inspection AND anomaly level) from Storage and DB
      let attQuery = supabase
        .from("attachment")
        .select("path, id, source_id, source_type")
        .or(`source_id.eq.${id}${anomalyIds.length > 0 ? `,source_id.in.(${anomalyIds.join(",")})` : ""}`);

      const { data: attachments } = await attQuery;

      if (attachments && attachments.length > 0) {
        const paths = attachments.map((a: any) => a.path).filter(Boolean);
        if (paths.length > 0) {
          const { error: storageErr } = await supabase.storage.from("attachments").remove(paths);
          if (storageErr) console.warn("Storage deletion error (attachments):", storageErr);
        }

        const attIds = attachments.map((a: any) => a.id).filter(Boolean);
        if (attIds.length > 0) {
          await supabase.from("attachment").delete().in("id", attIds);
        }
      }
      await supabase.from("attachment").delete().eq("source_id", id);
      if (anomalyIds.length > 0) {
        await supabase.from("attachment").delete().in("source_id", anomalyIds);
      }

      // 3. Fetch and remove insp_media rows and files from Storage ("inspection-media" & "attachments")
      let mediaQuery = supabase
        .from("insp_media")
        .select("media_id, file_path, thumbnail_path")
        .or(`inspection_id.eq.${id}${anomalyIds.length > 0 ? `,anomaly_id.in.(${anomalyIds.join(",")})` : ""}`);

      const { data: mediaRows } = await mediaQuery;

      if (mediaRows && mediaRows.length > 0) {
        const mediaPaths: string[] = [];
        mediaRows.forEach((m: any) => {
          if (m.file_path) mediaPaths.push(m.file_path);
          if (m.thumbnail_path) mediaPaths.push(m.thumbnail_path);
        });

        if (mediaPaths.length > 0) {
          await supabase.storage.from("inspection-media").remove(mediaPaths);
          await supabase.storage.from("attachments").remove(mediaPaths);
        }

        const mediaIds = mediaRows.map((m: any) => m.media_id).filter(Boolean);
        if (mediaIds.length > 0) {
          await supabase.from("insp_ai_training_data").delete().in("media_id", mediaIds);
          await supabase.from("insp_media").delete().in("media_id", mediaIds);
        }
      }
      await supabase.from("insp_media").delete().eq("inspection_id", id);
      if (anomalyIds.length > 0) {
        await supabase.from("insp_media").delete().in("anomaly_id", anomalyIds);
      }

      // 4. Delete AI queues and image analysis
      await supabase.from("insp_ai_analysis_queue").delete().eq("inspection_id", id);
      await supabase.from("insp_ai_image_analysis").delete().eq("inspection_id", id);

      // 5. Delete anomalies
      await supabase.from("insp_anomalies").delete().eq("inspection_id", id);

      // 6. Delete video logs
      await supabase.from("insp_video_logs").delete().eq("inspection_id", id);

      // 7. Delete insp_records row
      const { error: delErr } = await supabase.from("insp_records").delete().eq("insp_id", id);
      if (delErr) {
        toast.error("Failed to delete record: " + delErr.message);
        return;
      }

      // 8. Re-evaluate and sync SOW status and counts
      if (record && record.component_id && record.inspection_type_code) {
        await syncSowStatus(record.component_id, record.inspection_type_code, record.elevation);
      }

      // 9. Immediately filter local state records and event timeline
      setCurrentRecords((prev) => (prev || []).filter((r: any) => Number(r.insp_id) !== Number(id)));
      setCurrentCompRecords((prev) => (prev || []).filter((r: any) => Number(r.insp_id) !== Number(id)));
      setAllWorkspaceRecords((prev) => (prev || []).filter((r: any) => Number(r.insp_id) !== Number(id)));
      setVideoEvents((prev) => (prev || []).filter((ev: any) => 
        Number(ev.realId) !== Number(id) && 
        Number(ev.inspectionId) !== Number(id) && 
        ev.id !== `insp_${id}`
      ));
      setTotalRecords((prev) => Math.max(0, prev - 1));

      toast.success("Record deleted");
      queryClient.invalidateQueries({ queryKey: ["sow-data"] });
      queryClient.invalidateQueries({ queryKey: ["inspection-records"] });
      queryClient.invalidateQueries({ queryKey: ["workspace-records"] });
      queryClient.invalidateQueries({ queryKey: ["component-records"] });

      if (editingRecordId !== null && Number(id) === Number(editingRecordId)) {
        resetForm();
      }

      // Check if the deleted record was on a chapter tape that is now completely empty
      if (record?.tape_id) {
        const targetTapeId = record.tape_id;
        const currentTape = jobTapes.find((t) => t.tape_id === targetTapeId);
        if (currentTape && Number(currentTape.chapter_no) > 1) {
          const { count: recCount } = await supabase
            .from("insp_records")
            .select("insp_id", { count: "exact", head: true })
            .eq("tape_id", targetTapeId);

          const { count: logCount } = await supabase
            .from("insp_video_logs")
            .select("video_log_id", { count: "exact", head: true })
            .eq("tape_id", targetTapeId);

          if ((recCount || 0) === 0 && (logCount || 0) === 0) {
            await supabase.from("insp_video_tapes").delete().eq("tape_id", targetTapeId);

            const { data: prevTapes } = await supabase
              .from("insp_video_tapes")
              .select("*")
              .eq("tape_no", currentTape.tape_no)
              .order("chapter_no", { ascending: false });

            const validPrevTapes = (prevTapes || []).filter((t: any) => t.tape_id !== targetTapeId);
            if (validPrevTapes.length > 0) {
              const prevTape = validPrevTapes[0];
              if (tapeId === targetTapeId || !tapeId) {
                setTapeId(prevTape.tape_id);
                setTapeNo(prevTape.tape_no);
                setActiveChapter(prevTape.chapter_no);
              }
              setJobTapes((prev) => prev.filter((t) => t.tape_id !== targetTapeId));
              toast.success(`Empty chapter removed. Rolled back to Chapter ${prevTape.chapter_no}`);
              await handleSelectTape(prevTape.tape_id);
            }
          }
        }
      }

      fetchHistory();
      await syncDeploymentState();
    } catch (error) {
      console.error("Error deleting record:", error);
      toast.error("Failed to delete record");
    }
  };
  const resetForm = () => {
    const isPipe = isPipeline || headerData.structureType === "pipeline";
    if (isPipe) {
      const navigSpec = allInspectionTypes.find(
        (t: any) => t.code === "NAVIG" || (t.name && t.name.toLowerCase().includes("pipeline navigation"))
      );
      setActiveSpec(navigSpec?.code || "NAVIG");
      if (!selectedComp) {
        const defaultComp = (componentsSow && componentsSow.length > 0)
          ? componentsSow[0]
          : {
              id: 999999,
              q_id: headerData.structureName || "PIPELINE-01",
              name: headerData.structureName || "Pipeline Main Line",
              type: "PIPELINE",
            };
        setSelectedComp(defaultComp);
      }
    } else {
      setActiveSpec(null);
    }

    setRecordNotes("");
    setDynamicProps({});
    setDebouncedProps({});
    setFindingType("Complete");
    setIsIncomplete(false);
    setIncompleteReason("");
    setEditingRecordId(null);
    setOriginalRecordContext(null);
    setRequiredRecordId(null);
    setRequiredProps({});
    setRequiredSpec(null);
    setAnomalyData({
      defectCode: "",
      priority: "",
      defectType: "",
      description: "",
      recommendedAction: "",
      rectify: false,
      rectifiedDate: "",
      rectifiedRemarks: "",
      severity: "MINOR",
      referenceNo: "",
    });
    setLastAutoMatchedRuleId(null);
    setPendingRule(null);
    setPhotoLinked(false);
    setPendingAttachments([]);
    setDeletedAttachmentIds([]);
    setElevationSuggestion(null);
    setPendingReclass(null);
    setIsFormModified(false);
  };

  // Common inspection fields that must NEVER be altered, wiped, or reset when changing Component/QID or Task
  const COMMON_INSPECTION_FIELDS = useMemo(
    () =>
      new Set([
        // Elevation & Depth
        "verification_depth",
        "verification_depth_unit",
        "elevation",
        "depth",
        "verified_depth",
        // Coordinates & Navigation
        "northing",
        "easting",
        "rov_heading",
        "heading",
        "cp_fg",
        "cp_fg_rdg",
        "cp_fg_unit",
        "cp_fg_rdg_unit",
        "kp",
        "fp_kp",
        "fp_kp_unit",
        // Timing & Live Event Log Context
        "inspection_date",
        "inspection_time",
        "tape_count_no",
        "counter",
        "tape_id",
        "tape_no",
        "chapter_no",
        "chapter",
        "dive_id",
        "dive_no",
        "dive_job_id",
        "deployment_no",
        "rov_job_id",
        // Component Location & Geometry
        "platform_face",
        "face",
        "orientation",
        "clock_position",
        "member_position",
        "clock_pos",
        "clock_from",
        "clock_to",
        "structure_group",
        "level",
        "nominal_thickness",
        "nominal_wall_thickness",
        "wall_thickness",
        "nom_wt",
        "nominal_diameter",
        "diameter",
        "nominal_dia",
        "nominalThk",
        "wallThickness",
        // Findings / Status / General Technical Fields
        "incomplete_reason",
        "has_anomaly",
        "record_category",
        "flow_direction",
        "insp_mode",
        "inspection_direction",
        "inspection_location",
        "avg_reading",
        "min_reading",
        "max_reading",
        "nom_wt_12_percent",
        "nom_wt_25_percent",
        "wall_thickness_loss",
        "%_wall_thickness_loss",
        "effective_thickness",
        "effectiveThickness",
        "mgi_profile",
        "max_allowable_thickness",
        "ut_readings_additional",
        "cp_rdg_additional",
        "cp_readings_additional",
      ]),
    []
  );

  // Helper to extract resolved field definitions for any inspection specification
  const getFieldsForSpec = useCallback(
    (taskCode: string, comp?: any) => {
      if (!taskCode) return [];
      const codeClean = taskCode.trim();
      const it = allInspectionTypes.find(
        (t: any) => (t.code || "").trim() === codeClean || (t.name || "").trim() === codeClean
      );
      if (!it?.default_properties) return [];

      let parsed: any = null;
      try {
        parsed =
          typeof it.default_properties === "string"
            ? JSON.parse(it.default_properties)
            : it.default_properties;
      } catch (e) {
        return [];
      }
      if (!parsed) return [];

      const raw = comp?.raw || {};
      const compTypeStr = String(
        raw.type || raw.code || raw.component_type || comp?.type || ""
      ).toUpperCase().trim();

      let props: any[] = [];
      const matchingOverrides =
        parsed.component_overrides?.filter(
          (ov: any) =>
            ov.component_types &&
            Array.isArray(ov.component_types) &&
            ov.component_types.includes(compTypeStr)
        ) || [];

      if (matchingOverrides.length > 0) {
        const lastMatch = matchingOverrides[matchingOverrides.length - 1];
        if (lastMatch.fields && Array.isArray(lastMatch.fields)) {
          props = [...lastMatch.fields];
        } else {
          props = parsed.fields || (Array.isArray(parsed) ? parsed : []);
        }
      } else {
        props = parsed.fields || (Array.isArray(parsed) ? parsed : []);
      }

      const shared = (inspectionRegistry as any)?.sharedFields || {};
      props = props.map((f: any) => {
        if (f.$ref && shared[f.$ref]) {
          return { ...shared[f.$ref], ...f, $ref: undefined };
        }
        return f;
      });

      return props;
    },
    [allInspectionTypes]
  );

  // Apply component change cleanly without altering or wiping inspection data
  const applyComponentChange = (
    newComp: any,
    updateElevation: boolean = false,
    newElevValue?: number
  ) => {
    setSelectedComp(newComp);
    setIsFormModified(true);

    if (updateElevation && newElevValue !== undefined && newElevValue !== null) {
      setDynamicProps((prev: any) => ({
        ...prev,
        verification_depth: String(newElevValue),
        elevation: newElevValue,
        depth: String(newElevValue),
      }));
      setDebouncedProps((prev: any) => ({
        ...prev,
        verification_depth: String(newElevValue),
        elevation: newElevValue,
        depth: String(newElevValue),
      }));
    }

    // Assign component face if available and not yet set
    const compMd =
      (typeof newComp.raw?.metadata === "string" ? JSON.parse(newComp.raw.metadata) : newComp.raw?.metadata) || {};
    const compFace =
      newComp.face ||
      compMd.face ||
      compMd.face_name ||
      compMd.face_code ||
      compMd.Face ||
      compMd.additionalInfo?.face ||
      compMd.additionalInfo?.face_pos ||
      newComp.raw?.face ||
      "";

    if (compFace && compFace !== "-" && compFace !== "N/A") {
      setDynamicProps((prev: any) => {
        if (prev.platform_face) return prev;
        return { ...prev, platform_face: compFace };
      });
      setDebouncedProps((prev: any) => {
        if (prev.platform_face) return prev;
        return { ...prev, platform_face: compFace };
      });
    }

    toast.success(`Component changed to ${newComp.name || newComp.q_id || "selected component"}`);
  };

  const handleComponentSelection = (c: any) => {
    if (!c) return;

    const currentCompId = selectedComp?.id || selectedComp?.comp_id;
    const newCompId = c.id || c.comp_id;
    const isSameComp = currentCompId && newCompId && String(currentCompId) === String(newCompId);

    // 1. If user explicitly clicked the "CHANGE" button next to QID in the inspection form (showCompSelector === true)
    if (showCompSelector) {
      setShowCompSelector(false);
      if (isSameComp) {
        return;
      }

      // Check elevation difference between current inspection record and the selected component
      const currElevStr =
        dynamicProps?.verification_depth ?? dynamicProps?.elevation ?? originalRecordContext?.elevation;
      const parseNum = (v: any) => {
        if (v === undefined || v === null || v === "" || v === "-") return null;
        const n = parseFloat(String(v).replace(/[^\d.-]/g, ""));
        return isNaN(n) ? null : n;
      };

      const currElev = parseNum(currElevStr);
      const newStart = parseNum(c.startElev || c.elv_1 || c.start_elevation);
      const newEnd = parseNum(c.endElev || c.elv_2 || c.end_elevation);
      const newLowest = parseNum(c.lowestElev);
      const newDepth = parseNum(c.depth || c.water_depth);

      let isBigDiff = false;
      let suggestedElev: number | null = null;
      let rangeText = "";

      if (newStart !== null && newEnd !== null) {
        const minE = Math.min(newStart, newEnd);
        const maxE = Math.max(newStart, newEnd);
        rangeText = `${minE}m to ${maxE}m`;
        suggestedElev = newLowest !== null ? newLowest : minE;

        if (currElev !== null) {
          // If currElev is outside the component's range by more than 2m
          if (currElev < minE - 2 || currElev > maxE + 2) {
            isBigDiff = true;
          }
        }
      } else if (newLowest !== null || newDepth !== null) {
        const target = newLowest ?? newDepth!;
        rangeText = `${target}m`;
        suggestedElev = target;

        if (currElev !== null) {
          if (Math.abs(currElev - target) >= 3) {
            isBigDiff = true;
          }
        }
      }

      // If there is a big elevation difference, suggest updating elevation while preserving all inspection data
      if (isBigDiff && currElev !== null && suggestedElev !== null) {
        setElevationSuggestion({
          newComponent: c,
          currentElevation: currElev,
          suggestedElevation: suggestedElev,
          elevationRangeText: rangeText,
        });
        return;
      }

      // Otherwise, immediately switch component and maintain all inspection data
      applyComponentChange(c, false);
      return;
    }

    // 2. If clicking the currently selected component
    if (isSameComp) {
      setSelectedComp(c);
      return;
    }

    // 3. User clicked another component without clicking the CHANGE button
    // If the form has unsaved/modified data, alert the user to confirm before switching
    if (isFormModified) {
      if (
        !confirm(
          "The inspection form has unsaved data. Are you sure you want to discard unsaved changes and switch to another component?"
        )
      ) {
        return;
      }
    }

    // 4. Reset current form & switch to the newly selected component
    resetForm();
    setSelectedComp(c);

    const compMd =
      (typeof c.raw?.metadata === "string" ? JSON.parse(c.raw.metadata) : c.raw?.metadata) || {};
    const compFace =
      c.face ||
      compMd.face ||
      compMd.face_name ||
      compMd.face_code ||
      compMd.Face ||
      compMd.additionalInfo?.face ||
      compMd.additionalInfo?.face_pos ||
      c.raw?.face ||
      "";

    if (compFace && compFace !== "-" && compFace !== "N/A") {
      setDynamicProps((prev: any) => ({
        ...prev,
        platform_face: compFace,
      }));
      setDebouncedProps((prev: any) => ({
        ...prev,
        platform_face: compFace,
      }));
    }

    if (c.taskStatuses && c.taskStatuses.length > 0) {
      const validTasks = c.taskStatuses.filter((ts: any) => {
        const it = (allInspectionTypes || []).find(
          (type: any) => type.code === ts.code || type.name === ts.code
        );
        if (!it) return true;
        const isRov =
          it.metadata?.rov === 1 ||
          it.metadata?.rov === "1" ||
          it.metadata?.rov === true ||
          (it.metadata?.job_type && String(it.metadata.job_type).toUpperCase().includes("ROV"));
        const isDiving =
          it.metadata?.diving === 1 ||
          it.metadata?.diving === "1" ||
          it.metadata?.diving === true ||
          (it.metadata?.job_type && String(it.metadata.job_type).toUpperCase().includes("DIVING"));

        if (inspMethod === "DIVING" && !isDiving) return false;
        if (inspMethod === "ROV" && !isRov) return false;
        return true;
      });

      if (validTasks.length === 1) {
        console.log(`[Workspace] Auto-selecting only valid task: ${validTasks[0].code}`);
        setActiveSpec(validTasks[0].code);
      } else if (validTasks.length > 1) {
        console.log(`[Workspace] Multiple tasks found (${validTasks.length}). Showing selection screen.`);
        setActiveSpec(null);
      }
    }
  };

  const confirmReclassification = async () => {
    if (!pendingReclass || !editingRecordId) return;
    const { newComponent, newTask } = pendingReclass;

    try {
      setIsCommitting(true);
      if (newComponent) setSelectedComp(newComponent);
      if (newTask) setActiveSpec(newTask);
      setPendingReclass(null);
      toast.success("Record updated successfully");
    } catch (err: any) {
      console.error("Re-classification failed:", err);
      toast.error(`Failed to move record: ${err.message}`);
    } finally {
      setIsCommitting(false);
    }
  };

  const handleTaskChange = (newTask: string) => {
    if (selectedComp && activeSpec && !showTaskSelector) {
      toast.warning("To switch inspection types, please click the 'Change' button in the form header.");
      return;
    }

    setShowTaskSelector(false);
    if (!newTask || newTask === activeSpec) return;

    setIsFormModified(true);

    if (!selectedComp || !editingRecordId) {
      setActiveSpec(newTask);
      toast.info(`Inspection type set to ${newTask}`);
      return;
    }

    // Editing existing record:
    // 1. Get new field definitions for newTask
    const newSpecFields = getFieldsForSpec(newTask, selectedComp);
    const newFieldNames = new Set(newSpecFields.map((f: any) => f.name).filter(Boolean));

    // 2. Prepare updated record data and updated archive pool
    const updatedProps: Record<string, any> = { ...dynamicProps };
    const updatedArchive: Record<string, any> = { ...archivedData };
    SYSTEM_RECORD_KEYS.forEach((k) => delete updatedArchive[k]);

    // 3. Move old task-specific fields that are NOT in the new task and NOT common to archivedData
    Object.keys(updatedProps).forEach((key) => {
      if (key.startsWith("_")) return; // Keep metadata intact
      if (key.endsWith("_unit")) return; // Keep unit fields
      if (COMMON_INSPECTION_FIELDS.has(key)) return; // Keep common fields unaltered

      // If field is NOT in the new task's fields, archive it so it isn't lost
      if (!newFieldNames.has(key)) {
        if (updatedProps[key] !== undefined && updatedProps[key] !== null && updatedProps[key] !== "") {
          updatedArchive[key] = updatedProps[key];
        }
        delete updatedProps[key];
      }
    });

    // 4. Restore any fields in newTask that were previously in archivedData
    newFieldNames.forEach((name: string) => {
      if (updatedArchive[name] !== undefined) {
        if (updatedProps[name] === undefined || updatedProps[name] === "" || updatedProps[name] === null) {
          updatedProps[name] = updatedArchive[name];
        }
        delete updatedArchive[name];
      }
    });

    // 5. Update local state
    setActiveSpec(newTask);
    setDynamicProps(updatedProps);
    setDebouncedProps(updatedProps);
    setArchivedData(updatedArchive);

    toast.info(`Task switched to ${newTask}. Common field data maintained.`);
  };

  const handleDeleteTaskFromScope = async (taskCode: string, compId: number) => {
    if (!confirm(`Are you sure you want to remove ${taskCode} from the SOW for this component?`)) {
      return;
    }

    // 1. Safety Check: Check if there is any inspection data in insp_records
    const { data: existingRecords, error: checkError } = await supabase
      .from("insp_records")
      .select("id")
      .eq("component_id", compId)
      .eq("inspection_type_code", taskCode)
      .limit(1);

    if (checkError) {
      toast.error("Error checking for existing records");
      return;
    }

    if (existingRecords && existingRecords.length > 0) {
      toast.error("Cannot delete inspection type. Existing inspection records found for this component.", {
        description: "Please delete the inspection records first if you wish to remove this task from the scope."
      });
      return;
    }

    // 2. Perform deletion from u_sow_items
    let deleteQuery = supabase
      .from("u_sow_items")
      .delete()
      .eq("sow_id", sowId)
      .eq("component_id", compId)
      .eq("inspection_code", taskCode);

    if (targetReportNumber) {
      deleteQuery = deleteQuery.eq("report_number", targetReportNumber);
    }

    const { error: deleteErr } = await deleteQuery;

    if (deleteErr) {
      toast.error("Failed to remove inspection type from SOW");
      console.error(deleteErr);
      return;
    }

    toast.success("Inspection type removed from scope");
    queryClient.invalidateQueries({ queryKey: ["sow-data"] });
  };

  const {
    isConnected: dataAcqConnected,
    isConnecting: dataAcqConnecting,
    error: dataAcqError,
    fields: dataAcqFields,
    connect: dataAcqConnect,
    disconnect: dataAcqDisconnect,
  } = useROVConnection();

  // Data Acquisition Connect Wrapper
  const handleDataAcqConnect = async () => {
    await dataAcqConnect(headerData.structureType);
  };

  // Data Acquisition Disconnect Wrapper
  const handleDataAcqDisconnect = async () => {
    await dataAcqDisconnect(true);
  };

  // Explicitly disconnect when navigating away from the workspace
  useEffect(() => {
    return () => {
      console.log("[Workspace] Navigating away, terminating ROV connection...");
      dataAcqDisconnect(true);
    };
  }, [dataAcqDisconnect]);

  // Implement User Request: Disconnect ROV port if open when entering ROV mode
  useEffect(() => {
    if (inspMethod === "ROV" && dataAcqConnected && !hasAutoDisconnectedRef.current) {
      console.log("[Workspace] ROV Mode detected with active connection. Closing port as per safety requirement.");
      dataAcqDisconnect(true); // Silent disconnect from provider to use custom message
      toast.info("Active ROV connection detected and closed for new session.");
      hasAutoDisconnectedRef.current = true;
    }
    // Reset the ref if we switch away from ROV, so it can trigger again if they come back
    if (inspMethod !== "ROV") {
      hasAutoDisconnectedRef.current = false;
    }
  }, [inspMethod, dataAcqConnected, dataAcqDisconnect]);

  // Auto-populate active inspection fields from live Data Acquisition string when connected
  useEffect(() => {
    if (!dataAcqConnected || !dataAcqFields || dataAcqFields.length === 0) return;

    setDynamicProps((prev: any) => {
      let updated = false;
      const next = { ...(prev || {}) };

      dataAcqFields.forEach((field) => {
        if (!field.targetField || !field.value || field.value === "--") return;
        const target = field.targetField;
        const val = field.value;

        // Auto-fill if current value is empty or missing
        if (next[target] === undefined || next[target] === "" || next[target] === null) {
          next[target] = val;
          updated = true;
        }

        // Also sync aliases if empty
        if (target === "cp_reading" && (next.cp_rdg === undefined || next.cp_rdg === "")) {
          next.cp_rdg = val;
          updated = true;
        }
        if (target === "cp_rdg" && (next.cp_reading === undefined || next.cp_reading === "")) {
          next.cp_reading = val;
          updated = true;
        }
        if ((target === "cp_gradient" || target === "cp_fg_rdg") && (next.cp_fg === undefined || next.cp_fg === "")) {
          next.cp_fg = val;
          next.cp_gradient = val;
          next.cp_fg_rdg = val;
          updated = true;
        }
        if (target === "heading" || target === "rov_heading") {
          if (next.heading === undefined || next.heading === "") { next.heading = val; updated = true; }
          if (next.rov_heading === undefined || next.rov_heading === "") { next.rov_heading = val; updated = true; }
        }
        if (target === "fp_kp" || target === "kp" || target === "kilometer_post") {
          if (next.fp_kp === undefined || next.fp_kp === "") { next.fp_kp = val; updated = true; }
          if (next.kp === undefined || next.kp === "") { next.kp = val; updated = true; }
        }
        if (target === "depth" || target === "elevation" || target === "verification_depth") {
          if (next.depth === undefined || next.depth === "") { next.depth = val; updated = true; }
          if (next.elevation === undefined || next.elevation === "") { next.elevation = val; updated = true; }
          if (next.verification_depth === undefined || next.verification_depth === "") { next.verification_depth = val; updated = true; }
        }
      });

      return updated ? next : prev;
    });
  }, [dataAcqConnected, dataAcqFields]);

  // Load Settings on Mount
  useEffect(() => {
    const settings = loadSettings();
    setWorkstationSettings(settings);
  }, []);

  // Sync Stream when settings or active state changes
  useEffect(() => {
    if (streamActive) {
      startStream();
    } else {
      stopStream();
    }
    return () => stopStream();
  }, [streamActive, workstationSettings?.video.deviceId]);

  const startStream = async () => {
    if (!workstationSettings) return;
    try {
      const constraints = {
        video: {
          deviceId: workstationSettings.video.deviceId
            ? { exact: workstationSettings.video.deviceId }
            : undefined,
          width: { ideal: parseInt(workstationSettings.video.resolution.split("x")[0]) },
          height: { ideal: parseInt(workstationSettings.video.resolution.split("x")[1]) },
          frameRate: { ideal: workstationSettings.video.frameRate },
        },
        audio: workstationSettings.audio.deviceId
          ? {
              deviceId: { exact: workstationSettings.audio.deviceId },
              echoCancellation: workstationSettings.audio.echoCancellation,
              noiseSuppression: workstationSettings.audio.noiseSuppression,
            }
          : false,
      };

      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      setPreviewStream(stream);

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }

      // Sync overlay
      if (canvasRef.current && !overlayManager) {
        const om = new CanvasOverlayManager(canvasRef.current);
        om.setTool(currentTool);
        om.setColor(currentColor);
        om.setLineWidth(lineWidth);
        setOverlayManager(om);
      }
    } catch (err) {
      console.error("Failed to start stream:", err);
      toast.error("Failed to access camera. Check device settings.");
      setStreamActive(false);
    }
  };

  // Maintain stream overlay
  useEffect(() => {
    if (streamActive && previewStream && videoRef.current) {
      videoRef.current.srcObject = previewStream;
    }
  }, [pipWindow, streamActive, previewStream]);

  const stopStream = () => {
    if (previewStream) {
      previewStream.getTracks().forEach((t) => t.stop());
      setPreviewStream(null);
    }
    if (overlayManagerRef.current) {
      overlayManagerRef.current.destroy();
      overlayManagerRef.current = null;
    }
    if (overlayManager) {
      overlayManager.destroy();
      setOverlayManager(null);
    }
    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
    }
  };

  const handleStartStreamRecording = async () => {
    if (!previewStream || !workstationSettings || !videoRef.current || !canvasRef.current) return;

    const video = videoRef.current;
    const overlay = canvasRef.current;

    // Composite Canvas for recording with drawings
    const compositeCanvas = document.createElement("canvas");
    compositeCanvas.width = video.videoWidth;
    compositeCanvas.height = video.videoHeight;
    const ctx = compositeCanvas.getContext("2d");
    if (!ctx) return;

    const drawLoop = () => {
      ctx.drawImage(video, 0, 0, compositeCanvas.width, compositeCanvas.height);
      ctx.drawImage(overlay, 0, 0, compositeCanvas.width, compositeCanvas.height);
      animationFrameRef.current = requestAnimationFrame(drawLoop);
    };
    drawLoop();

    const compositeStream = compositeCanvas.captureStream(workstationSettings.video.frameRate);
    const audioTracks = previewStream.getAudioTracks();
    if (audioTracks.length > 0) {
      compositeStream.addTrack(audioTracks[0]);
    }

    const recorder = createMediaRecorder(compositeStream, {
      videoFormat: workstationSettings.recording.video.format,
    });

    if (!recorder) {
      toast.error("Failed to initialize recorder");
      return;
    }

    setStreamRecorder(recorder);
    startRecording(
      recorder,
      () => {},
      async (blob, duration) => {
        if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current);

        const format = FORMAT_CONFIGS[workstationSettings.recording.video.format];
        const filename = generateFilename(
          workstationSettings.recording.video.filenamePrefix,
          format.extension,
          {
            platformId: structureId || undefined,
            componentId: selectedComp?.name || undefined,
          }
        );

        await saveFile(blob, filename);
        const fileUrl = URL.createObjectURL(blob);
        setRecordedFiles((prev) => [
          {
            id: Math.random().toString(36).substr(2, 9),
            name: filename,
            type: "video",
            url: fileUrl,
            blob: blob,
            timestamp: new Date().toISOString(),
          },
          ...prev,
        ]);

        toast.success(`Video saved: ${filename}`);
        setIsStreamRecording(false);
        setIsStreamPaused(false);
        setStreamTimer(0);
      }
    );

    setIsStreamRecording(true);
    setIsStreamPaused(false);
    setStreamTimer(0);
  };

  const handleStopStreamRecording = () => {
    if (streamRecorder && streamRecorder.state !== "inactive") {
      streamRecorder.stop();
    }
  };

  const handlePauseStreamRecording = () => {
    if (streamRecorder && streamRecorder.state === "recording") {
      streamRecorder.pause();
      setIsStreamPaused(true);
    }
  };

  const handleResumeStreamRecording = () => {
    if (streamRecorder && streamRecorder.state === "paused") {
      streamRecorder.resume();
      setIsStreamPaused(false);
    }
  };

  const handleGrabPhoto = async () => {
    if (!videoRef.current || !canvasRef.current || !workstationSettings) return;

    const video = videoRef.current;
    const overlay = canvasRef.current;
    const composite = document.createElement("canvas");
    composite.width = video.videoWidth;
    composite.height = video.videoHeight;
    const ctx = composite.getContext("2d");
    if (!ctx) return;

    ctx.drawImage(video, 0, 0);
    ctx.drawImage(overlay, 0, 0);

    const photoFormat = workstationSettings.recording.photo.format;
    const mimeType = photoFormat.includes("png") ? "image/png" : "image/jpeg";
    const quality = photoFormat.includes("95") ? 0.95 : 0.8;

    const blob = await new Promise<Blob | null>((resolve) => {
      composite.toBlob((b) => resolve(b), mimeType, quality);
    });

    if (blob) {
      const ext = getPhotoExtension(photoFormat);
      const filename = generateFilename(workstationSettings.recording.photo.filenamePrefix, ext, {
        platformId: structureId || undefined,
        componentId: selectedComp?.name || undefined,
      });

      await saveFile(blob, filename);
      const fileUrl = URL.createObjectURL(blob);
      setRecordedFiles((prev) => [
        {
          id: Math.random().toString(36).substr(2, 9),
          name: filename,
          type: "photo",
          url: fileUrl,
          blob: blob,
          timestamp: new Date().toISOString(),
        },
        ...prev,
      ]);

      toast.success(`Photo grabbed: ${filename}`);
    }
  };

  const handlePopOutStream = async () => {
    handleTogglePanelPopout("videoPreview", "Photo / Video Grab");
  };

  const handleLinkToRecord = (file: (typeof recordedFiles)[0]) => {
    const prefix =
      findingType === "Anomaly" ? "Anomaly - " : findingType === "Finding" ? "Finding - " : "";
    const refNo = anomalyData.referenceNo || "Draft";

    setPendingAttachments((prev) => [
      ...prev,
      {
        id: Math.random().toString(36).substr(2, 9),
        file: file.blob,
        name: file.name,
        type: file.type === "video" ? "VIDEO" : "PHOTO",
        title: prefix ? `${prefix}${refNo}` : file.name,
        description: "",
        source: "LIVE_SNAPSHOT",
        previewUrl: file.url,
        isFromRecording: true,
      },
    ]);
    toast.success(`Screen grab added to current record: ${file.name}`);
  };

  // End of Linking Logic

  // Dynamic Time in Water Clock with Pause on TMS support
  useEffect(() => {
    const computeTime = () => {
      if (!diveStartTime) {
        setTimeInWater("00:00:00");
        return;
      }

      // If we have movement records for ROV, compute total active in-water duration across segments
      if (activeMovements && activeMovements.length > 0) {
        let totalMs = 0;
        let segmentStartMs: number | null = null;
        let isCurrentlyPaused = false;

        const sorted = [...activeMovements].sort((a, b) => {
          const tA = parseClientDate(a.movement_time || a.event_time || a.timestamp || 0).getTime();
          const tB = parseClientDate(b.movement_time || b.event_time || b.timestamp || 0).getTime();
          return tA - tB;
        });

        for (const m of sorted) {
          const type = (m.movement_type || m.activity || "").toLowerCase();
          const t = parseClientDate(m.movement_time || m.event_time || m.timestamp || 0).getTime();

          const isLaunch = type.includes("launched") || type.includes("left surface") || type.includes("deployed");
          const isPauseOrEnd =
            type.includes("tms") ||
            type.includes("recovered") ||
            type.includes("arrived surface") ||
            type.includes("bell on surface") ||
            type.includes("bell_at_surface") ||
            type.includes("tup complete") ||
            type.includes("off hire");

          if (isLaunch) {
            segmentStartMs = t;
            isCurrentlyPaused = false;
          } else if (isPauseOrEnd) {
            if (segmentStartMs !== null) {
              totalMs += Math.max(0, t - segmentStartMs);
              segmentStartMs = null;
            }
            isCurrentlyPaused = true;
          }
        }

        // If currently in water and not paused/tms, add duration from latest segment launch up to now
        if (segmentStartMs !== null && !isCurrentlyPaused) {
          const nowMs = diveEndTime ? parseClientDate(diveEndTime).getTime() : new Date().getTime();
          totalMs += Math.max(0, nowMs - segmentStartMs);
        }

        if (totalMs > 0) {
          const hrs = Math.floor(totalMs / (1000 * 60 * 60));
          const mins = Math.floor((totalMs % (1000 * 60 * 60)) / (1000 * 60));
          const secs = Math.floor((totalMs % (1000 * 60)) / 1000);
          setTimeInWater(
            `${hrs.toString().padStart(2, "0")}:${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`
          );
        } else {
          setTimeInWater("00:00:00");
        }
        return;
      }

      // Fallback timer calculation
      const start = parseDbDate(diveStartTime).getTime();
      const end = diveEndTime ? parseDbDate(diveEndTime).getTime() : new Date().getTime();
      const diff = end - start;
      if (diff > 0) {
        const hrs = Math.floor(diff / (1000 * 60 * 60));
        const mins = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
        const secs = Math.floor((diff % (1000 * 60)) / 1000);
        setTimeInWater(
          `${hrs.toString().padStart(2, "0")}:${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`
        );
      } else {
        setTimeInWater("00:00:00");
      }
    };

    computeTime();
    const timerId: NodeJS.Timeout = setInterval(computeTime, 1000);

    return () => {
      if (timerId) clearInterval(timerId);
    };
  }, [diveStartTime, diveEndTime, activeMovements, currentMovement]);

  // Format timer
  const formatTime = (seconds: number) => {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;
    return `${h.toString().padStart(2, "0")}:${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
  };

  const parseTimecode = (t: string) => {
    if (!t) return 0;
    if (typeof t === "number") return t;
    const parts = t.split(":").map(Number);
    if (parts.length === 3) return (parts[0] || 0) * 3600 + (parts[1] || 0) * 60 + (parts[2] || 0);
    if (parts.length === 2) return (parts[0] || 0) * 60 + (parts[1] || 0);
    return isNaN(parts[0]) ? 0 : parts[0];
  };

  const isValidTimeFormat = (t: string) => {
    if (!t || t === "--") return false;
    // Regex for HH:mm:ss - Allows hours beyond 24 for tape counters
    const regex = /^(\d{1,5}):([0-5]?\d):([0-5]?\d)$/;
    return regex.test(String(t));
  };

  // Auto Timer (Tape Log)
  useEffect(() => {
    let interval: NodeJS.Timeout;
    if (vidState === "RECORDING") {
      interval = setInterval(() => setVidTimer((t) => t + 1), 1000);
    }
    return () => clearInterval(interval);
  }, [vidState]);

  // Stream Recording Timer (Local Capture)
  useEffect(() => {
    let interval: NodeJS.Timeout;
    if (isStreamRecording && !isStreamPaused) {
      interval = setInterval(() => setStreamTimer((t) => t + 1), 1000);
    }
    return () => clearInterval(interval);
  }, [isStreamRecording, isStreamPaused]);

  const syncDeploymentState = useCallback(async (forceFresh: boolean = false) => {
    if (!jobPackId || isNaN(Number(jobPackId)) || !structureId || isNaN(Number(structureId))) {
      console.log("[Sync] Skipping sync: jobPackId or structureId is non-numeric");
      setIsReadyForComps(true);
      return;
    }

    if (!activeDep?.id || activeDep.id === "AWAITING") {
      console.log("[Sync] Skipping sync: no active deployment");
      setIsReadyForComps(true);
      return;
    }

    try {
      setSyncLoading(true);
      const depId = !isNaN(Number(activeDep.id)) ? Number(activeDep.id) : activeDep.id;

      const movTable = inspMethod === "DIVING" ? "insp_dive_movements" : "insp_rov_movements";
      const movCol = inspMethod === "DIVING" ? "dive_job_id" : "rov_job_id";

      // Construct inspsQuery first so we can fetch it in parallel
      const inspCol = inspMethod === "DIVING" ? "dive_job_id" : "rov_job_id";
      const selectFields = `
        *,
        inspection_type:inspection_type_id!left(id, code, name),
        structure_components:component_id!left(id, q_id, code, metadata),
        insp_rov_jobs:rov_job_id!left(job_no:deployment_no, name:rov_operator),
        insp_dive_jobs:dive_job_id!left(job_no:dive_no, name:diver_name),
        insp_video_tapes:tape_id!left(tape_no, chapter_no),
        insp_anomalies(anomaly_id, anomaly_ref_no, status, defect_type_code, defect_category_code, priority_code, defect_description, inspection_id)
      `;

      let inspsQuery = supabase
        .from("insp_records")
        .select(selectFields, { count: "exact" })
        .eq("jobpack_id", parseInt(jobPackId || "0"))
        .not(inspCol, "is", null)
        .order("inspection_date", { ascending: false })
        .order("inspection_time", { ascending: false });

      let allInspsQuery = (!forceFresh && allWorkspaceRecords && allWorkspaceRecords.length > 0)
        ? Promise.resolve({ data: allWorkspaceRecords })
        : supabase
            .from("insp_records")
            .select("insp_id, tape_id, status, has_anomaly, inspection_date, inspection_time, component_id, component_type, dive_job_id, rov_job_id, inspection_type_id, tape_count_no, sow_report_no, inspection_type:inspection_type_id!left(id, code, name), structure_components:component_id!left(id, q_id, id_no, code), insp_anomalies(anomaly_id, anomaly_ref_no, status, defect_type_code, priority_code)")
            .eq("jobpack_id", parseInt(jobPackId || "0"))
            .order("inspection_date", { ascending: false })
            .order("inspection_time", { ascending: false });

      // Standard browsing uses pagination for performance
      inspsQuery = inspsQuery.range(recordsOffset, recordsOffset + recordsLimit - 1);

      if (structureId && !isNaN(Number(structureId))) {
        inspsQuery = inspsQuery.eq("structure_id", Number(structureId));
        if (typeof (allInspsQuery as any)?.eq === "function") {
          allInspsQuery = (allInspsQuery as any).eq("structure_id", Number(structureId));
        }
      }
      if (
        headerData.sowReportNo &&
        headerData.sowReportNo !== "N/A" &&
        headerData.sowReportNo !== "Unknown Report"
      ) {
        const sowOrFilter = `sow_report_no.eq.${headerData.sowReportNo},sow_report_no.is.null`;
        inspsQuery = inspsQuery.or(sowOrFilter);
        if (typeof (allInspsQuery as any)?.or === "function") {
          allInspsQuery = (allInspsQuery as any).or(sowOrFilter);
        }
      }

      // Fetch matching job IDs scoped strictly to current structure, jobpack, and SOW report
      const jobTable = inspMethod === "DIVING" ? "insp_dive_jobs" : "insp_rov_jobs";
      const jobCol = inspMethod === "DIVING" ? "dive_job_id" : "rov_job_id";

      let scopedJobsQuery = supabase
        .from(jobTable)
        .select(jobCol);

      if (structureId && !isNaN(Number(structureId))) {
        scopedJobsQuery = scopedJobsQuery.eq("structure_id", Number(structureId));
      }
      if (jobPackId && !isNaN(Number(jobPackId))) {
        scopedJobsQuery = scopedJobsQuery.eq("jobpack_id", Number(jobPackId));
      }
      if (
        headerData.sowReportNo &&
        headerData.sowReportNo !== "N/A" &&
        headerData.sowReportNo !== "Unknown Report"
      ) {
        scopedJobsQuery = scopedJobsQuery.or(`sow_report_no.eq."${headerData.sowReportNo}",sow_report_no.is.null`);
      }

      const { data: scopedJobs } = await scopedJobsQuery;
      const validJobIds: number[] = (scopedJobs || []).map((j: any) => Number(j[jobCol])).filter(Boolean);
      if (depId && !validJobIds.includes(Number(depId))) {
        validJobIds.push(Number(depId));
      }

      // Fetch Movements, Scoped Tapes, Anomalies, and Inspection Records in PARALLEL
      const movementsPromise = supabase
        .from(movTable)
        .select("*")
        .eq(movCol, depId)
        .order("movement_time", { ascending: true });

      const tapesPromise = validJobIds.length > 0
        ? supabase
            .from("insp_video_tapes")
            .select("*")
            .in(jobCol, validJobIds)
            .order("tape_id", { ascending: false })
        : supabase
            .from("insp_video_tapes")
            .select("*")
            .eq(jobCol, depId)
            .order("tape_id", { ascending: false });

      const [movsRes, tapesRes, inspsInit, allInspsRes] = await Promise.all([
        movementsPromise,
        tapesPromise,
        inspsQuery,
        allInspsQuery,
      ]);
      let inspsRes = inspsInit;

      const movs = movsRes.data;
      const rawTapes: any[] = (tapesRes.data || []) as any[];
      const allInspsData: any[] = (allInspsRes?.data || []) as any[];

      // Expand tape discovery: Fetch all sibling chapters (e.g. chapters 11, 12) for all discovered tape numbers
      // and any tapes referenced by inspection records
      const discoveredTapeNos = Array.from(new Set(
        rawTapes.map((t: any) => (t.tape_no || "").trim()).filter(Boolean)
      ));
      const inspTapeIds = Array.from(new Set(
        allInspsData.map((r: any) => r.tape_id).filter(Boolean)
      ));

      if (discoveredTapeNos.length > 0 || inspTapeIds.length > 0) {
        try {
          const extraPromises: Promise<any>[] = [];
          if (discoveredTapeNos.length > 0) {
            extraPromises.push(
              supabase
                .from("insp_video_tapes")
                .select("*")
                .in("tape_no", discoveredTapeNos)
            );
          }
          if (inspTapeIds.length > 0) {
            extraPromises.push(
              supabase
                .from("insp_video_tapes")
                .select("*")
                .in("tape_id", inspTapeIds)
            );
          }
          const extraResults = await Promise.all(extraPromises);
          extraResults.forEach(res => {
            if (res.data && res.data.length > 0) {
              rawTapes.push(...res.data);
            }
          });
        } catch (extraTapeErr) {
          console.warn("[Sync] Error fetching sibling tape chapters:", extraTapeErr);
        }
      }

      // Deduplicate and sanitize tapes having identical (tape_no, chapter_no)
      const uniqueTapeMap = new Map<string, any>();
      rawTapes.forEach((t: any) => {
        if (t.tape_no) {
          t.tape_no = String(t.tape_no).replace(/\s+/g, "");
        }
        const key = `${(t.tape_no || "").trim().toUpperCase()}__${t.chapter_no || 1}`;
        if (!uniqueTapeMap.has(key)) {
          uniqueTapeMap.set(key, t);
        } else {
          const existing = uniqueTapeMap.get(key);
          if (t.status === "ACTIVE" && existing.status !== "ACTIVE") {
            uniqueTapeMap.set(key, t);
          } else if (Number(t.tape_id) > Number(existing.tape_id)) {
            uniqueTapeMap.set(key, t);
          }
        }
      });
      const deduplicatedTapes = Array.from(uniqueTapeMap.values());

      // Sort tapes so that tapes matching current deployment come first, followed by natural tape_no and chapter_no order
      let tapes = [...deduplicatedTapes].sort((a, b) => {
        const aMatches = (inspMethod === "DIVING" ? a.dive_job_id === depId : a.rov_job_id === depId) ? 1 : 0;
        const bMatches = (inspMethod === "DIVING" ? b.dive_job_id === depId : b.rov_job_id === depId) ? 1 : 0;
        if (aMatches !== bMatches) return bMatches - aMatches;
        const nameA = a.tape_no || "";
        const nameB = b.tape_no || "";
        const cmp = nameA.localeCompare(nameB, undefined, { numeric: true, sensitivity: 'base' });
        if (cmp !== 0) return cmp;
        return (Number(a.chapter_no) || 1) - (Number(b.chapter_no) || 1);
      });

      if (movsRes.error) {
        console.error("[Sync] Movement fetch error:", movsRes.error.message, movsRes.error.details, movsRes.error.hint);
      }
      if (tapesRes.error) {
        console.error("[Sync] Tape fetch error:", tapesRes.error.message, tapesRes.error.details, tapesRes.error.hint);
      }

      if (movs && movs.length > 0) {
        setActiveMovements(movs);
        const last = movs[movs.length - 1];
        let mvtLabel = "Awaiting Deployment";
        
        if (inspMethod === "DIVING") {
          mvtLabel = last.activity || last.movement_type || "Awaiting Deployment";
          const mappedItem = [...AIR_DIVE_ACTIONS, ...BELL_DIVE_ACTIONS].find(
            (a: any) => a.value === mvtLabel || a.label === mvtLabel
          );
          if (mappedItem) mvtLabel = mappedItem.label;
        } else {
          mvtLabel = last.movement_type || "Awaiting Deployment";
        }
        
        setCurrentMovement(mvtLabel);

        // Find initial launch event for start time
        const launchEvent = (movs as any[]).find((m: any) => {
          const type = (m.activity || m.movement_type || "").toLowerCase();
          return (
            type.includes("left surface") ||
            type.includes("deployed") ||
            type.includes("launched")
          );
        });
        const startTime = launchEvent
          ? (launchEvent.movement_time || launchEvent.event_time || launchEvent.timestamp)
          : (movs[0]?.movement_time || movs[0]?.event_time || movs[0]?.timestamp);

        setDiveStartTime(startTime || null);

        const recoveryEvent = (movs as any[]).find((m: any) => {
          const type = (m.activity || m.movement_type || "").toLowerCase();
          return (
            type.includes("arrived surface") ||
            type.includes("bell on surface") ||
            type.includes("bell_at_surface") ||
            type.includes("tup complete") ||
            type.includes("recovered") ||
            type.includes("back to surface") ||
            type === "back_to_surface" ||
            type === "rov recovered"
          );
        });
        
        const endTime = inspMethod === "DIVING" 
          ? (recoveryEvent?.movement_time || recoveryEvent?.timestamp || recoveryEvent?.event_time) 
          : (recoveryEvent?.movement_time || recoveryEvent?.event_time);
          
        setDiveEndTime(endTime || null);
      } else {
        setActiveMovements([]);
        setCurrentMovement("Awaiting Deployment");
        setDiveStartTime(null);
        setDiveEndTime(null);
      }

      // FALLBACK: If no tapes found in insp_video_tapes
      if (!tapes || tapes.length === 0) {
        let recTapesQuery = supabase
          .from("insp_records")
          .select("tape_id")
          .eq(movCol, depId)
          .not("tape_id", "is", null);

        if (structureId && !isNaN(Number(structureId))) {
          recTapesQuery = recTapesQuery.eq("structure_id", Number(structureId));
        }
        if (
          headerData.sowReportNo &&
          headerData.sowReportNo !== "N/A" &&
          headerData.sowReportNo !== "Unknown Report"
        ) {
          recTapesQuery = recTapesQuery.or(
            `sow_report_no.eq."${headerData.sowReportNo}",sow_report_no.is.null`
          );
        }

        const { data: recTapes } = await recTapesQuery;
        if (recTapes && recTapes.length > 0) {
          const uniqueTapeIds = Array.from(new Set((recTapes as any[]).map((r: any) => r.tape_id)));
          tapes = uniqueTapeIds.map((tid: any) => ({
            tape_id: tid,
            tape_no: `TAPE-${tid}`,
            status: "ACTIVE",
          })) as any;
        }
      }

      const tapeIds = (tapes as any[])?.map((t: any) => t.tape_id) || [];
      setJobTapes(tapes || []);

      if (tapes && tapes.length > 0) {
        const session = loadUserSession();

        const curTapeNo = (tapeNoRef.current || "").trim().toUpperCase();
        const curChapter = Number(activeChapterRef.current || 1);
        const curTapeId = tapeIdRef.current;

        // Priority for active tape:
        // 1. Matches BOTH current tapeNo AND activeChapter
        // 2. Matches current tapeId
        // 3. Matches current tapeNo (prefer highest chapter)
        // 4. Saved from session (matching tapeNo + chapter or tapeId)
        // 5. Fallback to first tape in sorted list
        const matchBoth = curTapeNo ? tapes.find((t: any) =>
          (t.tape_no || "").trim().toUpperCase() === curTapeNo &&
          Number(t.chapter_no || 1) === curChapter
        ) : null;

        const currentSelectedTape = curTapeId ? tapes.find((t: any) => String(t.tape_id) === String(curTapeId)) : null;

        const matchByTapeNo = curTapeNo ? tapes.filter((t: any) =>
          (t.tape_no || "").trim().toUpperCase() === curTapeNo
        ).sort((a: any, b: any) => (Number(b.chapter_no) || 1) - (Number(a.chapter_no) || 1)) : [];

        const savedTapeByNoAndCh = (session?.lastActiveTapeNo && session?.lastActiveChapter)
          ? tapes.find((t: any) =>
              (t.tape_no || "").trim().toUpperCase() === (session.lastActiveTapeNo || "").trim().toUpperCase() &&
              Number(t.chapter_no || 1) === Number(session.lastActiveChapter)
            )
          : null;

        const savedTape = session?.lastActiveTapeId ? tapes.find((t: any) => String(t.tape_id) === String(session.lastActiveTapeId)) : null;

        const activeTape = matchBoth || currentSelectedTape || matchByTapeNo[0] || savedTapeByNoAndCh || savedTape || tapes[0];

        setTapeNo(activeTape.tape_no);
        setTapeId(activeTape.tape_id);

        // Fetch logs for active tape in parallel
        const [lastLogRes, stateLogRes] = await Promise.all([
          supabase
            .from("insp_video_logs")
            .select("*")
            .eq("tape_id", activeTape.tape_id)
            .order("event_time", { ascending: false })
            .limit(1)
            .maybeSingle(),
          supabase
            .from("insp_video_logs")
            .select("event_type")
            .eq("tape_id", activeTape.tape_id)
            .in("event_type", ["NEW_LOG_START", "RESUME", "PAUSE", "END"])
            .order("event_time", { ascending: false })
            .limit(1)
            .maybeSingle(),
        ]);

        const lastLog = lastLogRes.data;
        const stateLog = stateLogRes.data;

        if (lastLog) {
          const currentState = stateLog ? stateLog.event_type : lastLog.event_type;
          const isRecording = currentState === "NEW_LOG_START" || currentState === "RESUME";
          const isStopped = currentState === "END";
          setVidState(isRecording ? "RECORDING" : isStopped ? "IDLE" : "PAUSED");

          if (isStopped) {
            setVidTimer(0);
            const matchingTapes = tapes.filter((t: any) =>
              (t.tape_no || "").trim().toUpperCase() === (activeTape.tape_no || "").trim().toUpperCase()
            );
            let maxCh = 0;
            matchingTapes.forEach((t: any) => {
              const ch = Number(t.chapter_no) || 1;
              if (ch > maxCh) maxCh = ch;
            });
            const isLatestChapter = (Number(activeTape.chapter_no) || 1) >= maxCh;
            const nextCh = isLatestChapter ? maxCh + 1 : (Number(activeTape.chapter_no) || 1);
            setActiveChapter(nextCh);
            saveUserSession({
              lastActiveTapeId: activeTape.tape_id,
              lastActiveTapeNo: activeTape.tape_no,
              lastActiveChapter: nextCh,
              vidState: "IDLE",
              vidTimer: 0,
            });
          } else {
            setActiveChapter(activeTape.chapter_no || 1);
            let currentCounter = lastLog.tape_counter_start || 0;
            if (isRecording) {
              const startTime = parseClientDate(lastLog.event_time).getTime();
              const now = Date.now();
              const elapsedSeconds = Math.max(0, Math.floor((now - startTime) / 1000));
              if (elapsedSeconds > 43200) {
                setVidState("PAUSED");
              } else {
                currentCounter += elapsedSeconds;
              }
            }
            setVidTimer(currentCounter);
            saveUserSession({
              lastActiveTapeId: activeTape.tape_id,
              lastActiveTapeNo: activeTape.tape_no,
              lastActiveChapter: activeTape.chapter_no || 1,
              vidState: isRecording ? "RECORDING" : "PAUSED",
              vidTimer: currentCounter,
            });
          }
        } else {
          setActiveChapter(activeTape.chapter_no || 1);
          setVidState("IDLE");
          setVidTimer(0);
          saveUserSession({
            lastActiveTapeId: activeTape.tape_id,
            lastActiveTapeNo: activeTape.tape_no,
            lastActiveChapter: activeTape.chapter_no || 1,
            vidState: "IDLE",
            vidTimer: 0,
          });
        }
      } else {
        setTapeId(null);
        setVidState("IDLE");
        setVidTimer(0);

        // Carry-over tape number logic for new jobs IN THE SAME CONTEXT
        const base = headerData.sowReportNo || "SOW_REPORT";
        const platform = headerData.platformName || "STRUCTURE";
        const prefix = `${base} / ${platform} / V`;

        const { data: latestContextTape } = await supabase
          .from("insp_video_tapes")
          .select("tape_no, chapter_no")
          .ilike("tape_no", `${prefix}%`)
          .order("tape_id", { ascending: false })
          .limit(1)
          .maybeSingle();

        if (latestContextTape && latestContextTape.tape_no) {
          setTapeNo(latestContextTape.tape_no);
          const { data: latestTapeForNo } = await supabase
            .from("insp_video_tapes")
            .select("chapter_no")
            .eq("tape_no", latestContextTape.tape_no)
            .order("chapter_no", { ascending: false })
            .limit(1)
            .maybeSingle();
          const nextChapter = latestTapeForNo ? (Number(latestTapeForNo.chapter_no) || 1) + 1 : 1;
          setActiveChapter(nextChapter);
        } else {
          setTapeNo("");
          setActiveChapter(1);
        }
      }

      const allEv: any[] = [];

      // Fetch Video Logs for all tapeIds
      const logsRes = tapeIds.length > 0
        ? await supabase
            .from("insp_video_logs")
            .select("video_log_id, event_type, event_time, timecode_start, tape_counter_start, tape_id, inspection_id, remarks")
            .in("tape_id", tapeIds)
            .order("event_time", { ascending: false })
        : { data: [] };

      const logs = logsRes.data;
      const insps = inspsRes.data;
      const count = inspsRes.count;

      if (count !== null && (!allWorkspaceRecords || allWorkspaceRecords.length === 0)) {
        setTotalRecords(count);
      }

      if (logs) {
        allEv.push(
          ...logs.map((l: any) => {
            const matchedTape = tapes?.find((t: any) => String(t.tape_id) === String(l.tape_id)) ||
              jobTapes?.find((t: any) => String(t.tape_id) === String(l.tape_id));
            const tapeNo = matchedTape?.tape_no || "N/A";
            const chapterNo = matchedTape?.chapter_no != null ? String(matchedTape.chapter_no) : "N/A";
            const matchedDep = deployments?.find((d: any) => 
              (matchedTape?.dive_job_id && String(d.id) === String(matchedTape.dive_job_id)) ||
              (matchedTape?.rov_job_id && String(d.id) === String(matchedTape.rov_job_id))
            );
            const diveNo = matchedDep?.jobNo || activeDep?.jobNo || "N/A";
            const structure = headerData.platformName || "N/A";
            return {
              id: `log_${l.video_log_id}`,
              realId: l.video_log_id,
              time: l.timecode_start ? l.timecode_start : (l.tape_counter_start ? formatCounter(l.tape_counter_start) : "00:00:00"),
              action:
                l.event_type === "NEW_LOG_START"
                  ? "Start Tape"
                  : l.event_type === "END"
                    ? "Stop Tape"
                    : l.event_type === "PAUSE"
                      ? "Pause"
                      : l.event_type === "RESUME"
                        ? "Resume"
                        : l.event_type,
              logType: "video_log",
              eventTime: l.event_time ? parseClientDate(l.event_time).toISOString() : new Date().toISOString(),
              inspectionId: l.inspection_id,
              tape_id: l.tape_id,
              tape_counter_start: l.tape_counter_start || 0,
              tapeNo,
              chapterNo,
              diveNo,
              structure,
              remarks: l.remarks || "",
            };
          })
        );
      }

      if (inspsRes.error) {
        console.error("[Sync] Inspection fetch error:", inspsRes.error.message || inspsRes.error, inspsRes.error.details, inspsRes.error.hint);
        try {
          let fallbackQuery = supabase
            .from("insp_records")
            .select(selectFields, { count: "exact" })
            .eq("jobpack_id", parseInt(jobPackId || "0"))
            .not(inspCol, "is", null)
            .order("inspection_date", { ascending: false })
            .order("inspection_time", { ascending: false });

          if (structureId && !isNaN(Number(structureId))) {
            fallbackQuery = fallbackQuery.eq("structure_id", Number(structureId));
          }
          if (
            headerData.sowReportNo &&
            headerData.sowReportNo !== "N/A" &&
            headerData.sowReportNo !== "Unknown Report"
          ) {
            fallbackQuery = fallbackQuery.or(`sow_report_no.eq.${headerData.sowReportNo},sow_report_no.is.null`);
          }
          const fallbackRes = await fallbackQuery;
          if (fallbackRes.data) {
            inspsRes = fallbackRes;
          }
        } catch (e) {
          console.error("[Sync] Fallback inspection query failed:", e);
        }
      }

      const finalInsps = inspsRes.data || insps;
      if (finalInsps) {
        // Collect inspection IDs that still need attachment counts (only if not already pre-populated by view or API)
        const visibleNeedsAtts = (allWorkspaceRecords && allWorkspaceRecords.length > 0)
          ? []
          : finalInsps
              .filter((r: any) => r.attachment_count === undefined || r.attachment_count === null)
              .slice(0, 50)
              .map((r: any) => Number(r.insp_id))
              .filter(Boolean);

        const countMap: Record<number, number> = {};

        if (visibleNeedsAtts.length > 0) {
          const chunkSize = 50;
          for (let i = 0; i < visibleNeedsAtts.length; i += chunkSize) {
            const chunk = visibleNeedsAtts.slice(i, i + chunkSize);
            const [attsRes, mediaRes] = await Promise.all([
              supabase
                .from("attachment")
                .select("source_id, source_type")
                .in("source_id", chunk)
                .in("source_type", ["inspection", "INSPECTION", "insp_record", "INSP_RECORD", "defect", "DEFECT", "anomaly", "ANOMALY"]),
              (supabase as any)
                .from("insp_media")
                .select("inspection_id, media_id")
                .in("inspection_id", chunk),
            ]);

            (attsRes.data || []).forEach((curr: any) => {
              const sid = Number(curr.source_id);
              if (sid) countMap[sid] = (countMap[sid] || 0) + 1;
            });

            (mediaRes.data || []).forEach((curr: any) => {
              const sid = Number(curr.inspection_id);
              if (sid) countMap[sid] = (countMap[sid] || 0) + 1;
            });
          }
        }

        // Anomalies come embedded on the insp_records rows (see selectFields FK
        // embed) instead of a separate scoped query — one less round trip, and
        // video-timeline records beyond the current page get anomaly refs too.
        const anomMap = new Map<number, any[]>();
        const anomToInspMap = new Map<number, number>();
        const anomalyIds: number[] = [];
        const seenAnomalyIds = new Set<number>();
        const collectAnomalies = (rows: any[]) => {
          (rows || []).forEach((r: any) => {
            (r.insp_anomalies || []).forEach((a: any) => {
              if (a.inspection_id == null && r.insp_id != null) a.inspection_id = r.insp_id;
              if (!a.inspection_id) return;
              // Records appear in both the page and allInspsData — dedupe by id.
              if (a.anomaly_id != null && seenAnomalyIds.has(Number(a.anomaly_id))) return;
              if (a.anomaly_id != null) seenAnomalyIds.add(Number(a.anomaly_id));
              if (!anomMap.has(a.inspection_id)) anomMap.set(a.inspection_id, []);
              anomMap.get(a.inspection_id)!.push(a);
              if (a.anomaly_id != null) {
                anomToInspMap.set(Number(a.anomaly_id), Number(a.inspection_id));
                anomalyIds.push(Number(a.anomaly_id));
              }
            });
          });
        };
        collectAnomalies(finalInsps);
        collectAnomalies(allInspsData);

        // Also fetch any attachments attached directly to anomaly IDs (only if counts not pre-populated)
        if (visibleNeedsAtts.length > 0 && anomalyIds.length > 0) {
          const anomChunk = anomalyIds.slice(0, 50);
          const { data: anomAttsData } = await supabase
            .from("attachment")
            .select("source_id, source_type")
            .in("source_id", anomChunk);
          (anomAttsData || []).forEach((curr: any) => {
            const parentInspId = anomToInspMap.get(Number(curr.source_id));
            if (parentInspId) {
              countMap[parentInspId] = (countMap[parentInspId] || 0) + 1;
            }
          });
        }

        const inspsWithCounts = finalInsps.map((r: any) => {
          const matchedAnoms = anomMap.get(r.insp_id) || [];
          return {
            ...r,
            insp_anomalies: matchedAnoms,
            has_anomaly: matchedAnoms.length > 0 ? true : r.has_anomaly,
            inspection_type: r.inspection_type
              ? {
                  ...r.inspection_type,
                  name: formatInspectionTypeName(r.inspection_type.name),
                }
              : null,
            attachment_count: r.attachment_count !== undefined && r.attachment_count !== null ? r.attachment_count : (countMap[r.insp_id] || 0),
          };
        });

        setCurrentRecords(inspsWithCounts);

        // PERFORMANCE FIX: Use a Set for O(1) lookup during synchronization to avoid O(N*M) lag
        const logInspectionIds = new Set((allEv as any[]).map((ev: any) => ev.inspectionId).filter(Boolean));

        // Use allInspsData (all records for this jobpack/structure/deployment) for complete video timeline events
        const recordsForTimeline = (allInspsData && allInspsData.length > 0)
          ? allInspsData.map((r: any) => ({ ...r, attachment_count: countMap[r.insp_id] || r.attachment_count || 0 }))
          : (inspsWithCounts || []);

        (recordsForTimeline as any[]).forEach((r: any) => {
          if (!logInspectionIds.has(r.insp_id)) {
            const matchedAnoms = anomMap.get(r.insp_id) || r.insp_anomalies || [];
            const hasAnom = matchedAnoms.length > 0 || r.has_anomaly || r.status === "Anomaly" || r.status === "Defect";
            const status = hasAnom ? "ANOMALY" : "INSPECTION";

            const matchedTape = tapes?.find((t: any) => String(t.tape_id) === String(r.tape_id));
            const tapeNo = matchedTape?.tape_no || r.insp_video_tapes?.tape_no || r.tape_no || r.inspection_data?.tape_no || "N/A";
            const chapterNo = matchedTape?.chapter_no != null 
              ? String(matchedTape.chapter_no) 
              : (r.insp_video_tapes?.chapter_no != null 
                  ? String(r.insp_video_tapes.chapter_no) 
                  : (r.chapter_no != null ? String(r.chapter_no) : (r.inspection_data?.chapter_no != null ? String(r.inspection_data.chapter_no) : "N/A")));
            const matchedDep = deployments?.find((d: any) => 
              (r.dive_job_id && String(d.id) === String(r.dive_job_id)) ||
              (r.rov_job_id && String(d.id) === String(r.rov_job_id)) ||
              (matchedTape?.dive_job_id && String(d.id) === String(matchedTape.dive_job_id)) ||
              (matchedTape?.rov_job_id && String(d.id) === String(matchedTape.rov_job_id))
            );
            const diveNo = r.insp_dive_jobs?.job_no || r.insp_rov_jobs?.job_no || r.dive_no || r.deployment_no || matchedDep?.jobNo || activeDep?.jobNo || "N/A";
            const structure = headerData.platformName || "N/A";

            // Extract component info
            const compObj = r.structure_components || allComps?.find((c: any) => c.id === r.component_id || c.raw?.id === r.component_id);
            const compQid = r.structure_components?.q_id || r.structure_components?.name || compObj?.q_id || compObj?.name || r.component_qid || r.component_name || r.inspection_data?.component_qid || r.inspection_data?.component || r.inspection_data?.q_id || "-";
            const compCode = r.component_type || r.structure_components?.code || compObj?.raw?.code || compObj?.code || r.inspection_data?.component_type || "";

            // Extract inspection type info
            const inspTypeName = r.inspection_type?.name ? formatInspectionTypeName(r.inspection_type.name) : (r.inspection_type_name || "");
            const inspTypeCode = r.inspection_type_code || r.inspection_type?.code || "";

            // Extract anomaly details
            const firstAnom = matchedAnoms.length > 0 ? matchedAnoms[0] : null;
            const anomalyRef = firstAnom?.anomaly_ref_no || r.anomaly_ref_no || "";
            const defectCode = firstAnom?.defect_type_code || firstAnom?.defect_category_code || "";
            const defectDesc = firstAnom?.defect_description || "";

            // Findings / Remarks summary
            const findings = r.findings || r.inspection_data?.finding || r.inspection_data?.findings || r.inspection_data?.remarks || r.remarks || defectDesc || "";
            const timecode = r.inspection_data?._meta_timecode ? r.inspection_data._meta_timecode : (r.tape_count_no ? formatCounter(r.tape_count_no) : "00:00:00");

            allEv.push({
              id: `insp_${r.insp_id}`,
              realId: r.insp_id,
              time: timecode,
              action: status,
              logType: "insp",
              eventTime: (() => {
                if (r.inspection_date && r.inspection_time) {
                  return combineLocalDateAndTimeToUtcIso(r.inspection_date, r.inspection_time);
                }
                if (r.inspection_date) {
                  return combineLocalDateAndTimeToUtcIso(r.inspection_date, "00:00:00");
                }
                return r.cr_date ? parseClientDate(r.cr_date).toISOString() : new Date().toISOString();
              })(),
              tape_counter_start: r.tape_count_no != null ? Number(r.tape_count_no) : (r.inspection_data?._meta_timecode ? parseTimecode(r.inspection_data._meta_timecode) : 0),
              tape_id: r.tape_id,
              tapeNo,
              chapterNo,
              diveNo,
              structure,
              componentQid: compQid,
              compCode,
              inspTypeName,
              inspTypeCode,
              anomalyRef,
              defectCode,
              defectDesc,
              remarks: findings || (anomalyRef ? `Anomaly: ${anomalyRef}` : (compQid !== "-" ? `${compQid} (${inspTypeName || inspTypeCode || 'Inspection'})` : "")),
              rawRecord: r,
            });
          }
        });
      }

      allEv.sort(
        (a: any, b: any) =>
          (b.eventTime ? parseClientDate(b.eventTime).getTime() : 0) -
          (a.eventTime ? parseClientDate(a.eventTime).getTime() : 0)
      );
      setVideoEvents(allEv);
      setIsDeploymentValid(true);
    } catch (err) {
      console.error("[Sync] Critical sync error:", err);
      setIsDeploymentValid(false);
    } finally {
      setSyncLoading(false);
      setIsReadyForComps(true);
    }
  }, [
    activeDep,
    inspMethod,
    supabase,
    parseDbDate,
    structureId,
    headerData.sowReportNo,
    jobPackId,
  ]);

  // Active deployment effect: sync tape, movements, records
  useEffect(() => {
    syncDeploymentState();
  }, [syncDeploymentState]);

  // Realtime subscription for attachment and insp_media changes: syncs Captured Events immediately
  useAttachmentRealtime(
    useCallback(() => {
      console.log("[Realtime] Attachment or insp_media changed, refreshing records and caches...");
      syncDeploymentState();
      queryClient.invalidateQueries({ queryKey: ["sow-data"] });
      queryClient.invalidateQueries({ queryKey: ["inspection-records"] });
    }, [syncDeploymentState, queryClient])
  );

  const fetchHistory = useCallback(async () => {
    if (!selectedComp || !selectedComp.id || isNaN(Number(selectedComp.id)) || !structureId || isNaN(Number(structureId))) {
      setCurrentCompRecords([]);
      setHistoricalRecords([]);
      return;
    }

    try {
      setHistoryLoading(true);
      const query = supabase
        .from("insp_records")
        .select(
          "insp_id, dive_job_id, rov_job_id, tape_id, inspection_type_id, inspection_type_code, jobpack_id, sow_report_no, inspection_date, inspection_time, has_anomaly, status, description, inspection_data, cr_date"
        )
        .eq("component_id", Number(selectedComp.id))
        .eq("structure_id", Number(structureId));

      const { data, error } = await query
        .order("inspection_date", { ascending: false })
        .limit(200);

      if (error || !data) {
        console.error("Error fetching component history:", error?.message || error);
        setCurrentCompRecords([]);
        setHistoricalRecords([]);
        return;
      }

      console.log(
        `[fetchHistory] Raw records for component ${selectedComp.id}: ${data.length}. JobPackId: ${jobPackId}, SOW: ${headerData.sowReportNo}`
      );

      // 1. Filter by current mode (Diving vs ROV)
      const modeFiltered = data.filter((r: any) => {
        if (inspMethod === "DIVING") return !!r.dive_job_id;
        if (inspMethod === "ROV") return !!r.rov_job_id;
        return true;
      });

      console.log(
        `[fetchHistory] After mode filter (${inspMethod}): ${modeFiltered.length} records`
      );

      if (modeFiltered.length === 0) {
        setCurrentCompRecords([]);
        setHistoricalRecords([]);
        return;
      }

      // 2. Batch lookup dive_no / deployment_no from the dive/rov tables
      const diveJobIds = Array.from(
        new Set((modeFiltered as any[]).filter((r: any) => r.dive_job_id).map((r: any) => r.dive_job_id))
      );
      const rovJobIds = Array.from(
        new Set((modeFiltered as any[]).filter((r: any) => r.rov_job_id).map((r: any) => r.rov_job_id))
      );
      const tapeIds = Array.from(
        new Set((modeFiltered as any[]).filter((r: any) => r.tape_id).map((r: any) => r.tape_id))
      );
      const inspTypeIds = Array.from(
        new Set((modeFiltered as any[]).filter((r: any) => r.inspection_type_id).map((r: any) => r.inspection_type_id))
      );

      // Lookup maps
      const diveNoMap: Record<string, string> = {};
      const rovNoMap: Record<string, string> = {};
      const tapeNoMap: Record<string, string> = {};
      const inspTypeMap: Record<string, { name: string; code: string }> = {};

      // Fetch lookups in PARALLEL
      const [diveRes, rovRes, tapeRes, itRes] = await Promise.all([
        diveJobIds.length > 0
          ? supabase.from("insp_dive_jobs").select("dive_job_id, dive_no").in("dive_job_id", diveJobIds)
          : Promise.resolve({ data: null }),
        rovJobIds.length > 0
          ? supabase.from("insp_rov_jobs").select("rov_job_id, deployment_no").in("rov_job_id", rovJobIds)
          : Promise.resolve({ data: null }),
        tapeIds.length > 0
          ? supabase.from("insp_video_tapes").select("tape_id, tape_no, chapter_no").in("tape_id", tapeIds)
          : Promise.resolve({ data: null }),
        inspTypeIds.length > 0
          ? supabase.from("inspection_type").select("id, name, code").in("id", inspTypeIds)
          : Promise.resolve({ data: null }),
      ]);

      if (diveRes.data) {
        diveRes.data.forEach((d: any) => {
          diveNoMap[String(d.dive_job_id)] = d.dive_no;
        });
      }
      if (rovRes.data) {
        rovRes.data.forEach((d: any) => {
          rovNoMap[String(d.rov_job_id)] = d.deployment_no;
        });
      }
      if (tapeRes.data) {
        tapeRes.data.forEach((t: any) => {
          tapeNoMap[String(t.tape_id)] = t.tape_no;
        });
      }
      if (itRes.data) {
        itRes.data.forEach((it: any) => {
          inspTypeMap[String(it.id)] = { name: it.name, code: it.code };
        });
      }

      // 3. Build the current deployment IDs set (for matching records without jobpack_id)
      const currentDepIds = new Set<string>();
      if (activeDep?.id) currentDepIds.add(String(activeDep.id));
      // Also check all deployments for this jobpack
      (deployments as any[]).forEach((d: any) => currentDepIds.add(String(d.id)));

      // 4. Partition into Current Workpack and Historical Data
      const current: any[] = [];
      const historical: any[] = [];

      modeFiltered.forEach((r: any) => {
        // Resolve dive/deployment number
        let diveNo = "N/A";
        if (inspMethod === "DIVING" && r.dive_job_id) {
          diveNo = diveNoMap[String(r.dive_job_id)] || "N/A";
        } else if (inspMethod === "ROV" && r.rov_job_id) {
          diveNo = rovNoMap[String(r.rov_job_id)] || "N/A";
        }

        // Resolve tape number
        const tapeNo = r.tape_id ? tapeNoMap[String(r.tape_id)] || "N/A" : "N/A";

        // Resolve inspection type name
        const itInfo = r.inspection_type_id ? inspTypeMap[String(r.inspection_type_id)] : null;
        const typeName = itInfo?.name || itInfo?.code || r.inspection_type_code || "Unknown";

        // Determine if record belongs to current workpack
        // Method 1: jobpack_id matches
        const hasMatchingJobpack = jobPackId && String(r.jobpack_id) === String(jobPackId);
        // Method 2: If no jobpack_id on record, check if the dive/rov job belongs to current set
        const depId = inspMethod === "DIVING" ? r.dive_job_id : r.rov_job_id;
        const depBelongsToCurrent = depId && currentDepIds.has(String(depId));

        const isCurrentWorkpack = hasMatchingJobpack || (!r.jobpack_id && depBelongsToCurrent);

        // SOW check: only enforce if both sides have values
        const recordSow = r.sow_report_no ? String(r.sow_report_no).trim() : "";
        const headerSow = headerData.sowReportNo ? String(headerData.sowReportNo).trim() : "";
        const sowMatches = !recordSow || !headerSow || recordSow === headerSow;

        const recordObj = {
          id: r.insp_id,
          date: r.inspection_date,
          time: r.inspection_time,
          type: typeName,
          diveNo,
          tapeNo,
          status: r.has_anomaly ? "Anomaly" : r.status === "INCOMPLETE" ? "Incomplete" : "Complete",
          finding: r.description || r.inspection_data?._meta_status || "No notes",
          year: r.inspection_date
            ? new Date(r.inspection_date).getFullYear()
            : new Date(r.cr_date).getFullYear(),
        };

        if (isCurrentWorkpack && sowMatches) {
          current.push(recordObj);
        } else {
          historical.push(recordObj);
        }
      });

      console.log(
        `[fetchHistory] Partitioned - Current Workpack: ${current.length}, Historical: ${historical.length}`
      );
      if (current.length === 0 && modeFiltered.length > 0) {
        const r0 = modeFiltered[0];
        console.log(
          `[fetchHistory] DEBUG: record[0] jobpack_id=${r0.jobpack_id} vs jobPackId=${jobPackId}, sow=${r0.sow_report_no} vs header=${headerData.sowReportNo}, dive_job_id=${r0.dive_job_id}, rov_job_id=${r0.rov_job_id}, currentDepIds=${Array.from(currentDepIds).join(",")}`
        );
      }

      setCurrentCompRecords(current);
      setHistoricalRecords(historical);
    } catch (err) {
      console.error("fetchHistory Error:", err);
    } finally {
      setHistoryLoading(false);
    }
  }, [
    selectedComp,
    supabase,
    structureId,
    jobPackId,
    headerData.sowReportNo,
    inspMethod,
    activeDep,
    deployments,
  ]);

  useEffect(() => {
    fetchHistory();
  }, [fetchHistory]);

  const handleLogEvent = async (action: string) => {
    if (isLoggingRef.current) {
      console.warn("[handleLogEvent] Operation already in progress, ignoring concurrent trigger");
      return;
    }

    if (action === "Start Tape" && vidState === "RECORDING") {
      console.warn("[handleLogEvent] Video tape is already recording");
      return;
    }

    isLoggingRef.current = true;

    // Immediately update visual recording state synchronously to prevent UI double-clicks
    if (action === "Start Tape" || action === "Resume") setVidState("RECORDING");
    if (action === "Pause") setVidState("PAUSED");
    if (action === "Stop Tape") setVidState("IDLE");

    try {
      let currentTimer = vidTimer;
      if (action === "Start Tape") {
        currentTimer = 0;
        setVidTimer(0);
      } else if (action === "Stop Tape") {
        // Keep currentTimer as the actual duration for the log record, but visually reset it
        setVidTimer(0);
      }

      const optimisticId = `log_${Date.now()}`;
      const tcode = formatTime(currentTimer);
      const now = new Date();
      const eventTime = now.toISOString();

      // Map UI labels to valid DB constraint values
      let dbAction = action;
      if (action === "Start Tape") dbAction = "NEW_LOG_START";
      if (action === "Stop Tape") dbAction = "END";
      if (action === "Pause") dbAction = "PAUSE";
      if (action === "Resume") dbAction = "RESUME";

      let tId = tapeId;

      const jobCol = inspMethod === "DIVING" ? "dive_job_id" : "rov_job_id";
      const jobVal = Number(activeDep?.id);

      let effectiveTapeObj: any = null;
      const targetChapter = activeChapter || 1;

      // Check if current tId matches targetChapter or if it belongs to a different chapter
      const matchedTapeForTid = tId ? jobTapes.find((t: any) => String(t.tape_id) === String(tId)) : null;
      const isChapterMismatch = Boolean(
        matchedTapeForTid &&
        Number(matchedTapeForTid.chapter_no || 1) !== Number(targetChapter)
      );

      if (activeDep?.id && (!tId || action === "Start Tape" || isChapterMismatch)) {
        const cleanTapeNo = (tapeNo || "").replace(/\s+/g, "").toUpperCase();

        // 1. Try to find if this tape_no and chapter_no is already registered (even across different dives under the same structure/jobpack)
        const dupCheck = await checkTapeDuplicate(supabase, {
          tapeNo: cleanTapeNo,
          chapterNo: targetChapter,
          jobPackId,
          structureId,
          activeDepId: activeDep?.id,
          inspMethod,
        });

        let existingTapeId = dupCheck.existingTapeId || null;

        if (!existingTapeId && cleanTapeNo) {
          const { data: existingTape } = await supabase
            .from("insp_video_tapes")
            .select("*")
            .ilike("tape_no", cleanTapeNo)
            .eq("chapter_no", targetChapter)
            .maybeSingle();
          if (existingTape) {
            existingTapeId = existingTape.tape_id;
            effectiveTapeObj = existingTape;
          }
        }

        if (existingTapeId) {
          tId = existingTapeId;
          setTapeId(existingTapeId);
          if (!jobTapes.some((t) => t.tape_id === existingTapeId)) {
            const { data: fetchedTape } = await supabase
              .from("insp_video_tapes")
              .select("*")
              .eq("tape_id", existingTapeId)
              .maybeSingle();
            if (fetchedTape) {
              effectiveTapeObj = fetchedTape;
              setJobTapes((prev) => [fetchedTape, ...prev]);
            }
          }
        } else {
          // 2. If it is not registered, create a new record in insp_video_tapes
          const user = (await supabase.auth.getUser()).data.user;
          let uniqueTapeNo = (tapeNo || "").replace(/\s+/g, "");
          if (!uniqueTapeNo) {
            const base = String(headerData.sowReportNo || "SOW_REPORT").replace(/\s+/g, "");
            const platform = String(headerData.platformName || "STRUCTURE").replace(/\s+/g, "");
            const postfix = inspMethod === "DIVING" ? "D" : "R";
            let maxSeq = 0;
            jobTapes.forEach((t) => {
              const match = t.tape_no?.match(/V(\d{3})[DR]$/);
              if (match) {
                const seq = parseInt(match[1], 10);
                if (seq > maxSeq) maxSeq = seq;
              }
            });
            const nextSeq = String(maxSeq + 1).padStart(3, "0");
            uniqueTapeNo = `${base}/${platform}/V${nextSeq}${postfix}`.replace(/\s+/g, "");
          }

          const { data: newTape, error: insErr } = await supabase
            .from("insp_video_tapes")
            .insert({
              tape_no: uniqueTapeNo,
              tape_type: "DIGITAL - PRIMARY",
              chapter_no: targetChapter,
              status: "ACTIVE",
              [jobCol]: jobVal,
              cr_user: user?.id || "system",
              company_id: activeCompanyId || null,
            })
            .select()
            .single();

          if (insErr) {
            console.error("[Start Tape] Error registering tape:", insErr.message);
            toast.error(`Error registering tape: ${insErr.message}`);
          } else if (newTape) {
            effectiveTapeObj = newTape;
            setJobTapes((prev) => [newTape, ...prev]);
            setTapeId(newTape.tape_id);
            setTapeNo(newTape.tape_no);
            setActiveChapter(newTape.chapter_no || 1);
            tId = newTape.tape_id;
          }
        }
      }

      // If effectiveTapeObj not resolved yet, search jobTapes with chapter sensitivity
      if (!effectiveTapeObj) {
        if (tId) {
          effectiveTapeObj = jobTapes.find((t: any) => String(t.tape_id) === String(tId));
        }
        if (!effectiveTapeObj && tapeNo) {
          effectiveTapeObj = jobTapes.find((t: any) =>
            (t.tape_no || "").trim().toUpperCase() === (tapeNo || "").trim().toUpperCase() &&
            String(t.chapter_no || 1) === String(targetChapter)
          ) || jobTapes.find((t: any) =>
            (t.tape_no || "").trim().toUpperCase() === (tapeNo || "").trim().toUpperCase()
          );
        }
      }

      const eventTapeNo = effectiveTapeObj?.tape_no || tapeNo || "N/A";
      const eventChapterNo = effectiveTapeObj?.chapter_no != null
        ? String(effectiveTapeObj.chapter_no)
        : String(targetChapter);
      const eventDiveNo = effectiveTapeObj?.dive_job_no || effectiveTapeObj?.rov_job_no || activeDep?.jobNo || "N/A";
      const eventStructure = effectiveTapeObj?.structure_name || headerData.platformName || "N/A";

      if (action === "Stop Tape") {
        // Auto-increment to next chapter by default for the next recording session
        const currentTapeNo = tapeNo;
        const matchingTapes = jobTapes.filter((t) => (t.tape_no || "").trim().toUpperCase() === (currentTapeNo || "").trim().toUpperCase());
        let maxCh = 0;
        matchingTapes.forEach((t) => {
          const ch = Number(t.chapter_no) || 1;
          if (ch > maxCh) maxCh = ch;
        });
        const nextCh = Math.max(Number(activeChapter) || 1, maxCh) + 1;
        setActiveChapter(nextCh);
      }

      setVideoEvents((prev) => [
        {
          id: optimisticId,
          realId: 0,
          time: tcode,
          action,
          logType: "video_log",
          eventTime,
          tape_id: tId,
          tapeNo: eventTapeNo,
          chapterNo: eventChapterNo,
          diveNo: eventDiveNo,
          structure: eventStructure,
          tape_counter_start: currentTimer,
        },
        ...prev,
      ]);

      if (tId) {
        const { data: newLog } = await supabase
          .from("insp_video_logs")
          .insert({
            tape_id: tId,
            event_type: dbAction,
            event_time: new Date().toISOString(),
            timecode_start: tcode,
            tape_counter_start: currentTimer,
            remarks: "",
            company_id: activeCompanyId || null,
          })
          .select("video_log_id")
          .single();

        if (newLog) {
          setVideoEvents((prev) =>
            prev.map((ev) =>
              ev.id === optimisticId
                ? {
                    ...ev,
                    id: `log_${newLog.video_log_id}`,
                    realId: newLog.video_log_id,
                    tape_id: tId,
                    tapeNo: eventTapeNo,
                    chapterNo: eventChapterNo,
                    diveNo: eventDiveNo,
                    structure: eventStructure,
                  }
                : ev
            )
          );
        }
      }
    } catch (err: any) {
      console.error("[handleLogEvent] Error:", err);
    } finally {
      isLoggingRef.current = false;
      syncDeploymentState(true);
    }
  };

  const handleSelectTape = async (selectedTapeId: number | null) => {
    if (!selectedTapeId) return;
    const targetTape = jobTapes.find((t: any) => String(t.tape_id) === String(selectedTapeId));
    if (!targetTape) return;

    setTapeId(targetTape.tape_id);
    setTapeNo(targetTape.tape_no);

    try {
      const [lastLogRes, stateLogRes] = await Promise.all([
        supabase
          .from("insp_video_logs")
          .select("*")
          .eq("tape_id", targetTape.tape_id)
          .order("event_time", { ascending: false })
          .limit(1)
          .maybeSingle(),
        supabase
          .from("insp_video_logs")
          .select("event_type")
          .eq("tape_id", targetTape.tape_id)
          .in("event_type", ["NEW_LOG_START", "RESUME", "PAUSE", "END"])
          .order("event_time", { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);

      const lastLog = lastLogRes.data;
      const stateLog = stateLogRes.data;

      if (lastLog) {
        const currentState = stateLog ? stateLog.event_type : lastLog.event_type;
        const isRecording = currentState === "NEW_LOG_START" || currentState === "RESUME";
        const isStopped = currentState === "END";
        const newState = isRecording ? "RECORDING" : isStopped ? "IDLE" : "PAUSED";
        setVidState(newState);

        if (isStopped) {
          setVidTimer(0);
          const matchingTapes = jobTapes.filter((t: any) =>
            (t.tape_no || "").trim().toUpperCase() === (targetTape.tape_no || "").trim().toUpperCase()
          );
          let maxCh = 0;
          matchingTapes.forEach((t: any) => {
            const ch = Number(t.chapter_no) || 1;
            if (ch > maxCh) maxCh = ch;
          });
          const isLatestChapter = (Number(targetTape.chapter_no) || 1) >= maxCh;
          const nextCh = isLatestChapter ? maxCh + 1 : (Number(targetTape.chapter_no) || 1);
          setActiveChapter(nextCh);
          saveUserSession({
            lastActiveTapeId: targetTape.tape_id,
            lastActiveTapeNo: targetTape.tape_no,
            lastActiveChapter: nextCh,
            vidState: "IDLE",
            vidTimer: 0,
          });
        } else {
          setActiveChapter(targetTape.chapter_no || 1);
          let currentCounter = lastLog.tape_counter_start || 0;
          if (isRecording) {
            const startTime = parseClientDate(lastLog.event_time).getTime();
            const now = Date.now();
            const elapsedSeconds = Math.max(0, Math.floor((now - startTime) / 1000));
            if (elapsedSeconds > 43200) {
              setVidState("PAUSED");
            } else {
              currentCounter += elapsedSeconds;
            }
          }
          setVidTimer(currentCounter);
          saveUserSession({
            lastActiveTapeId: targetTape.tape_id,
            lastActiveTapeNo: targetTape.tape_no,
            lastActiveChapter: targetTape.chapter_no || 1,
            vidState: newState,
            vidTimer: currentCounter,
          });
        }
      } else {
        // Fresh or empty tape with NO logs
        setActiveChapter(targetTape.chapter_no || 1);
        setVidState("IDLE");
        setVidTimer(0);
        saveUserSession({
          lastActiveTapeId: targetTape.tape_id,
          lastActiveTapeNo: targetTape.tape_no,
          lastActiveChapter: targetTape.chapter_no || 1,
          vidState: "IDLE",
          vidTimer: 0,
        });
      }
    } catch (err) {
      console.error("[handleSelectTape] Error fetching tape state:", err);
      setVidState("IDLE");
      setVidTimer(0);
    }
  };

  const refreshAllWorkspaceData = useCallback(async () => {
    try {
      await fetchFullWorkspaceRecords();
      await syncDeploymentState(true);
      await fetchHistory();
      if (tapeId) {
        await handleSelectTape(tapeId);
      }
      queryClient.invalidateQueries({ queryKey: ["sow-data"] });
      queryClient.invalidateQueries({ queryKey: ["inspection-records"] });
      queryClient.invalidateQueries({ queryKey: ["inspection-events"] });
      queryClient.invalidateQueries({ queryKey: ["workspace-records"] });
      queryClient.invalidateQueries({ queryKey: ["component-records"] });
    } catch (err) {
      console.warn("[refreshAllWorkspaceData] Refresh warning:", err);
    }
  }, [fetchFullWorkspaceRecords, syncDeploymentState, fetchHistory, tapeId, handleSelectTape, queryClient]);

  const handleDeleteEvent = async (id: string, logType: string, realId: number) => {
    if (!confirm("Delete this event?")) return;
    setVideoEvents((prev) => prev.filter((ev) => ev.id !== id));
    if (logType === "video_log") {
      const { data: logToDel } = await supabase
        .from("insp_video_logs")
        .select("event_type, tape_id, event_time")
        .eq("video_log_id", realId)
        .single();
      const { error } = await supabase.from("insp_video_logs").delete().eq("video_log_id", realId);
      if (!error) {
        const targetTapeId = logToDel?.tape_id;
        const currentTape = jobTapes.find((t) => t.tape_id === targetTapeId) ||
          jobTapes.find((t) => String(t.tape_id) === String(targetTapeId));

        // Check if there are any remaining video logs on this tape
        const { data: remainingLogs } = await supabase
          .from("insp_video_logs")
          .select("video_log_id, event_type, event_time, tape_counter_start")
          .eq("tape_id", targetTapeId)
          .order("event_time", { ascending: false });

        // Check if there are any remaining inspection records on this tape
        const { data: remainingRecords } = await supabase
          .from("insp_records")
          .select("insp_id")
          .eq("tape_id", targetTapeId)
          .limit(1);

        const hasRemainingLogs = Boolean(remainingLogs && remainingLogs.length > 0);
        const hasRemainingRecords = Boolean(remainingRecords && remainingRecords.length > 0);

        if (!hasRemainingLogs && !hasRemainingRecords) {
          // Both video logs and inspection events on this tape are now completely empty!
          if (currentTape && Number(currentTape.chapter_no) > 1) {
            // Delete this empty chapter tape from DB
            await supabase.from("insp_video_tapes").delete().eq("tape_id", targetTapeId);

            // Find previous chapter tape to roll back to
            const { data: prevTapes } = await supabase
              .from("insp_video_tapes")
              .select("*")
              .eq("tape_no", currentTape.tape_no)
              .order("chapter_no", { ascending: false });

            const validPrevTapes = (prevTapes || []).filter((t: any) => t.tape_id !== targetTapeId);

            if (validPrevTapes.length > 0) {
              const prevTape = validPrevTapes[0];
              if (tapeId === targetTapeId || !tapeId) {
                setTapeId(prevTape.tape_id);
                setTapeNo(prevTape.tape_no);
                setActiveChapter(prevTape.chapter_no);
              }
              setJobTapes((prev) => prev.filter((t) => t.tape_id !== targetTapeId));
              toast.success(`Empty chapter removed. Rolled back to Chapter ${prevTape.chapter_no}`);
              await handleSelectTape(prevTape.tape_id);
            } else {
              setJobTapes((prev) => prev.filter((t) => t.tape_id !== targetTapeId));
              setActiveChapter(1);
              setVidState("IDLE");
              setVidTimer(0);
              saveUserSession({
                lastActiveTapeId: tapeId === targetTapeId ? null : tapeId,
                vidState: "IDLE",
                vidTimer: 0,
              });
            }
          } else {
            // Chapter 1 is empty: reset recording timer and status so it's ready for the next log (Start)
            setVidState("IDLE");
            setVidTimer(0);
            saveUserSession({
              lastActiveTapeId: targetTapeId,
              lastActiveTapeNo: currentTape?.tape_no || tapeNo,
              lastActiveChapter: currentTape?.chapter_no || activeChapter || 1,
              vidState: "IDLE",
              vidTimer: 0,
            });
            toast.success("All events deleted. Tape reset to 00:00:00 (Ready to Start)");
          }
        } else if (hasRemainingLogs) {
          // There are remaining video logs on this tape: recalculate state and timer
          const lastLog = remainingLogs![0];
          const stateLog = remainingLogs!.find((l: any) =>
            ["NEW_LOG_START", "RESUME", "PAUSE", "END"].includes(l.event_type)
          );
          const currentAction = stateLog ? stateLog.event_type : lastLog.event_type;
          const isRec = currentAction === "NEW_LOG_START" || currentAction === "RESUME";
          const isStop = currentAction === "END";

          const nextState = isRec ? "RECORDING" : isStop ? "IDLE" : "PAUSED";
          setVidState(nextState);

          let currentCounter = lastLog.tape_counter_start || 0;
          if (isRec && lastLog.event_time) {
            const startTime = parseClientDate(lastLog.event_time).getTime();
            const elapsedSeconds = Math.max(0, Math.floor((Date.now() - startTime) / 1000));
            if (elapsedSeconds > 43200) {
              setVidState("PAUSED");
            } else {
              currentCounter += elapsedSeconds;
            }
          }
          setVidTimer(currentCounter);
          saveUserSession({
            lastActiveTapeId: targetTapeId,
            lastActiveTapeNo: currentTape?.tape_no || tapeNo,
            lastActiveChapter: currentTape?.chapter_no || activeChapter,
            vidState: nextState,
            vidTimer: currentCounter,
          });
        }

        await refreshAllWorkspaceData();
      }
    } else if (logType === "insp") {
      await handleDeleteRecord(realId, true);
      await refreshAllWorkspaceData();
    }
  };

  const handleEditEventSave = async (newTime: string, newAction: string, newEventTime?: string) => {
    if (!editingEvent?.id) return;

    try {
      let finalTimecode = newTime;
      const finalEventTime = newEventTime || editingEvent.eventTime;

      // Auto-correct counter based on Date/Time if eventTime was changed
      if (
        newEventTime &&
        newEventTime !== editingEvent.eventTime &&
        editingEvent.logType === "video_log"
      ) {
        const { data: prevLogs } = await supabase
          .from("insp_video_logs")
          .select("event_time, tape_counter_start, event_type")
          .eq("tape_id", tapeId)
          .lt("event_time", newEventTime)
          .in("event_type", ["NEW_LOG_START", "RESUME", "START_TASK", "RESUME_TASK"])
          .order("event_time", { ascending: false })
          .limit(1)
          .maybeSingle();

        if (prevLogs) {
          const startAt = parseDbDate(prevLogs.event_time).getTime();
          const nowAt = parseDbDate(newEventTime).getTime();
          const diffSecs = Math.max(0, Math.floor((nowAt - startAt) / 1000));
          const newCounterVal = (prevLogs.tape_counter_start || 0) + diffSecs;
          finalTimecode = formatTime(newCounterVal);
          console.log("Auto-correcting counter:", {
            old: editingEvent.time,
            new: finalTimecode,
            diffSecs,
          });
        } else {
          console.log("No previous start log found for auto-correction");
        }
      }

      // Map UI labels to valid DB constraint values if needed
      let dbAction = newAction;
      if (newAction === "Start Tape") dbAction = "NEW_LOG_START";
      if (newAction === "Stop Tape") dbAction = "END";
      if (newAction === "Pause") dbAction = "PAUSE";
      if (newAction === "Resume") dbAction = "RESUME";

      if (editingEvent.logType === "video_log") {
        await supabase
          .from("insp_video_logs")
          .update({
            timecode_start: finalTimecode,
            tape_counter_start: finalTimecode.split(":").reduce((acc, time) => 60 * acc + +time, 0),
            event_type: dbAction,
            event_time: finalEventTime,
          })
          .eq("video_log_id", editingEvent.realId);
      } else if (editingEvent.logType === "insp") {
        const totalSecs = finalTimecode.split(":").reduce((acc, time) => 60 * acc + +time, 0);
        const parsedDate = finalEventTime ? parseClientDate(finalEventTime) : new Date();
        const inspDate = toLocalDateString(parsedDate);
        const inspTime = toLocalTimeString(parsedDate, true);

        const { data: curRec } = await supabase
          .from("insp_records")
          .select("inspection_data")
          .eq("insp_id", editingEvent.realId)
          .maybeSingle();

        const curData = (curRec?.inspection_data && typeof curRec.inspection_data === "object") ? { ...curRec.inspection_data } : {};
        const updData = {
          ...curData,
          date: inspDate,
          inspection_date: inspDate,
          time: inspTime,
          inspection_time: inspTime,
          timecode: finalTimecode,
          _meta_timecode: finalTimecode,
          counter: finalTimecode,
          tape_counter: finalTimecode,
          tape_count_no: totalSecs,
        };

        await supabase
          .from("insp_records")
          .update({
            inspection_date: inspDate,
            inspection_time: inspTime,
            tape_count_no: totalSecs,
            inspection_data: updData,
            md_date: new Date().toISOString(),
          })
          .eq("insp_id", editingEvent.realId);

        try {
          await supabase
            .from("insp_anomalies")
            .update({
              tape_count_no: totalSecs,
              md_date: new Date().toISOString(),
            })
            .eq("insp_id", editingEvent.realId);
        } catch (anomErr) {
          console.warn("[WorkspaceClient] Anomaly sync warning:", anomErr);
        }
      }

      setEditingEvent(null);
      await refreshAllWorkspaceData();
    } catch (error) {
      console.error("Error saving event:", error);
      toast.error("Failed to save changes");
    }
  };

  const handleOpenEditTape = () => {
    const tape = jobTapes.find((t) => t.tape_id === tapeId);
    if (tape) {
      setEditTapeNo(tape.tape_no || "");
      setEditTapeChapter(String(tape.chapter_no || ""));
      setEditTapeRemarks(tape.remarks || "");
      setEditTapeStatus(tape.status || "ACTIVE");
      const currentDepId = String(tape.dive_job_id || tape.rov_job_id || activeDep?.id || "");
      setEditTapeDeploymentId(currentDepId);
      setIsEditTapeOpen(true);
    }
  };

  const handleSaveTapeEdit = async () => {
    if (!tapeId) return;
    setIsCommitting(true);
    try {
      const jobCol = inspMethod === "DIVING" ? "dive_job_id" : "rov_job_id";
      const targetDepId = editTapeDeploymentId ? Number(editTapeDeploymentId) : (activeDep?.id ? Number(activeDep.id) : null);

      const cleanTapeNo = String(editTapeNo || "").replace(/\s+/g, "").toUpperCase();
      const targetChapter = parseInt(editTapeChapter) || 1;

      // Validate duplicate Tape No & Chapter No under the same structure & jobpack
      const dupCheck = await checkTapeDuplicate(supabase, {
        tapeNo: cleanTapeNo,
        chapterNo: targetChapter,
        currentTapeId: tapeId,
        jobPackId,
        structureId,
        activeDepId: targetDepId || activeDep?.id,
        inspMethod,
      });

      if (dupCheck.isDuplicate) {
        toast.error(dupCheck.message || `Tape "${cleanTapeNo}" with Chapter ${targetChapter} already exists in this Structure / Job Pack.`);
        setIsCommitting(false);
        return;
      }

      const updateTapePayload: any = {
        tape_no: cleanTapeNo,
        chapter_no: targetChapter,
        remarks: editTapeRemarks,
        status: editTapeStatus,
      };
      if (targetDepId) {
        updateTapePayload[jobCol] = targetDepId;
      }

      const { error } = await supabase
        .from("insp_video_tapes")
        .update(updateTapePayload)
        .eq("tape_id", tapeId);

      if (error) throw error;

      // When the tape is reassigned to another Dive / ROV, update all linked inspection records too
      if (targetDepId) {
        const targetDepObj = deployments.find((d) => String(d.id || d.dive_job_id || d.rov_job_id) === String(targetDepId));
        const targetJobNo = targetDepObj?.jobNo || targetDepObj?.name;

        const { data: tapeRecords } = await supabase
          .from("insp_records")
          .select("insp_id, inspection_data")
          .eq("tape_id", tapeId);

        if (tapeRecords && tapeRecords.length > 0) {
          await Promise.all(
            tapeRecords.map(async (rec: any) => {
              const updatedData = {
                ...(rec.inspection_data || {}),
                ...(targetJobNo ? { dive_no: targetJobNo, rov_job_no: targetJobNo } : {}),
              };
              return supabase
                .from("insp_records")
                .update({
                  [jobCol]: targetDepId,
                  inspection_data: updatedData,
                })
                .eq("insp_id", rec.insp_id);
            })
          );
        }
      }

      // Update local state
      setJobTapes((prev) =>
        prev.map((t) =>
          t.tape_id === tapeId
            ? {
                ...t,
                tape_no: cleanTapeNo,
                chapter_no: parseInt(editTapeChapter) || 1,
                remarks: editTapeRemarks,
                status: editTapeStatus,
                ...(targetDepId ? { [jobCol]: targetDepId } : {}),
              }
            : t
        )
      );

      setTapeNo(cleanTapeNo);
      setActiveChapter(parseInt(editTapeChapter) || 1);

      setIsEditTapeOpen(false);
      toast.success("Tape details and linked inspection records updated successfully");

      // Refresh history to ensure tape numbers in table are updated
      fetchHistory();
      syncDeploymentState();
    } catch (err: any) {
      console.error("Failed to update tape:", err);
      toast.error(`Update failed: ${err.message}`);
    } finally {
      setIsCommitting(false);
    }
  };

  // Calibration Required Spec Fetching
  useEffect(() => {
    if (!activeSpec || !activeDep?.id) {
      setRequiredSpec(null);
      setRequiredProps({});
      setRequiredRecordId(null);
      return;
    }

    const runCheck = async () => {
      const activeIt = allInspectionTypes.find(
        (t) => t.code === activeSpec || t.name === activeSpec
      );
      let reqCode: string | null = null;
      if (activeIt?.metadata && activeIt.metadata.Requires) {
        reqCode = activeIt.metadata.Requires;
      } else if (activeIt?.metadata && typeof activeIt.metadata === "string") {
        try {
          const parsed = JSON.parse(activeIt.metadata);
          if (parsed.Requires) reqCode = parsed.Requires;
        } catch (e) {}
      }

      if (!reqCode) {
        setRequiredSpec(null);
        setRequiredProps({});
        setRequiredRecordId(null);
        return;
      }

      const reqIt = allInspectionTypes.find((t) => t.code === reqCode);
      if (!reqIt) {
        setRequiredSpec(null);
        return;
      }
      setRequiredSpec(reqIt);

      // Fetch existing calibration record for current dive/rov job
      const jobCol = inspMethod === "DIVING" ? "dive_job_id" : "rov_job_id";
      let calibQuery = supabase
        .from("insp_records")
        .select("*")
        .eq(jobCol, activeDep.id)
        .eq("inspection_type_code", reqCode);

      if (structureId && !isNaN(Number(structureId))) {
        calibQuery = calibQuery.eq("structure_id", Number(structureId));
      }
      if (
        headerData.sowReportNo &&
        headerData.sowReportNo !== "N/A" &&
        headerData.sowReportNo !== "Unknown Report"
      ) {
        calibQuery = calibQuery.or(
          `sow_report_no.eq."${headerData.sowReportNo}",sow_report_no.is.null`
        );
      }

      const { data, error } = await calibQuery
        .order("insp_id", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (data && !error) {
        setRequiredProps(data.inspection_data || {});
        setRequiredRecordId(data.insp_id);
      } else {
        setRequiredProps({});
        setRequiredRecordId(null);
      }
    };
    runCheck();
  }, [
    activeSpec,
    activeDep?.id,
    allInspectionTypes,
    inspMethod,
    structureId,
    headerData.sowReportNo,
  ]);

  const fetchDeployments = useCallback(async () => {
    setIsFetchingDeps(true);
    setIsReadyForComps(false);

    if (!jobPackId || isNaN(Number(jobPackId)) || !structureId || isNaN(Number(structureId))) {
      setIsFetchingDeps(false);
      setIsReadyForComps(true);
      return;
    }

    try {
      const queryJobPackId = isNaN(Number(jobPackId)) ? jobPackId : Number(jobPackId);

      // Try fast dedicated workspace deployments endpoint
      try {
        const activeReportNo = (headerData.sowReportNo && headerData.sowReportNo !== "N/A" && headerData.sowReportNo !== "Unknown Report")
          ? headerData.sowReportNo
          : "";
        const depParams = new URLSearchParams({
          jobpack_id: String(queryJobPackId),
          structure_id: String(structureId),
          method: inspMethod,
        });
        if (activeReportNo) {
          depParams.append("sow_report_no", activeReportNo);
        }
        const depRes = await fetch(`/api/workspace-deployments?${depParams.toString()}`);
        if (depRes.ok) {
          const depJson = await depRes.json();
          if (Array.isArray(depJson?.deployments)) {
            const mapped = depJson.deployments;
            if (mapped.length > 0) {
              setDeployments(mapped);
              const session = loadUserSession();
              const savedDepId = session?.lastActiveDepId;
              let targetDep = mapped[0];
              if (savedDepId) {
                const matched = mapped.find((d: any) => String(d.id) === String(savedDepId));
                if (matched) targetDep = matched;
              }
              setActiveDep(targetDep);
              return;
            }
          }
        }
      } catch (depApiErr) {
        console.warn("[fetchDeps] Deployments API warning, falling back to direct query:", depApiErr);
      }

      const table = inspMethod === "DIVING" ? "insp_dive_jobs" : "insp_rov_jobs";

      console.log(
        `[fetchDeps] Starting fetch from ${table} | jobpack: ${queryJobPackId} | structure: ${structureId}`
      );

      // Use the primary key column for ordering (created_at / cr_date may not exist)
      const idCol = inspMethod === "DIVING" ? "dive_job_id" : "rov_job_id";

      let query = supabase
        .from(table)
        .select("*")
        .eq("jobpack_id", queryJobPackId)
        .order(idCol, { ascending: false });

      if (structureId && !isNaN(Number(structureId))) {
        query = query.eq("structure_id", Number(structureId));
      }

      const targetColumn = inspMethod === "DIVING" ? "dive_job_id" : "rov_job_id";

      const recQuery = supabase
        .from("insp_records")
        .select(targetColumn)
        .eq("jobpack_id", queryJobPackId)
        .eq("structure_id", Number(structureId))
        .not(targetColumn, "is", null)
        .limit(20); // Check for potential orphans

      // Execute primary deployment query and records fallback query in parallel
      const [primaryRes, recJobsRes] = await Promise.all([
        query,
        recQuery,
      ]);

      let results = primaryRes.data || [];
      if (primaryRes.error) {
        console.warn("[fetchDeps] Primary fetch error:", primaryRes.error.message);
        results = [];
      }

      const recJobs = recJobsRes.data;
      const existingJobIds = new Set((results as any[]).map((r: any) => r[targetColumn]));

      if (recJobs && recJobs.length > 0) {
        const orphanedJobIds = Array.from(new Set((recJobs as any[]).map((r: any) => r[targetColumn]))).filter(
          (id: any) => !existingJobIds.has(id)
        );

        if (orphanedJobIds.length > 0) {
          console.log("[fetchDeps] Merging orphaned job IDs from records:", orphanedJobIds);
          const virtualJobs = orphanedJobIds.map((jid: any) => ({
            [targetColumn]: jid,
            dive_no: `Legacy-${jid}`,
            diver_name: "Legacy Records",
            status: "COMPLETED",
            is_legacy: true,
          }));
          results = [...results, ...virtualJobs];
        }
      }

      if (results.length > 0) {
        console.log(`[fetchDeps] Mapping ${results.length} results from ${table}`);
        const mapped = (results as any[]).map((d: any) => {
          // CRITICAL: Ensure we get the numeric ID for lookups
          const rawId = d.dive_job_id || d.rov_job_id || d.id;
          const idStr = String(rawId);

          // jobNo: Prefer dive_no/deployment_no for display
          let jNo = d.dive_no || d.deployment_no || d.rov_job_no || `JOB-${rawId}`;

          // Add legacy indicator if applicable
          if ((d as any).is_legacy) {
            jNo = `Legacy-${rawId}`;
          }

          // name: Prefer diver_name/rov_system for display
          const dName = d.diver_name || d.rov_system || d.rov_operator || "Unnamed";

          const dDate = d.created_at || d.date || d.dive_date || d.start_date || d.start_time;
          console.log(`[fetchDeps] Mapped: No=${jNo}, Name=${dName}, ID=${idStr}, Date=${dDate}`);
          return { id: idStr, jobNo: jNo, name: dName, created_at: dDate, raw: d };
        });
        setDeployments(mapped);

        // Restore user's active deployment or fallback to the latest
        const session = loadUserSession();
        const savedDepId = session?.lastActiveDepId;
        let targetDep = mapped[0];

        if (savedDepId) {
          const matched = mapped.find((d) => String(d.id) === String(savedDepId));
          if (matched) {
            targetDep = matched;
          }
        }
        setActiveDep(targetDep);
        console.log(
          `[fetchDeps] Set active deployment to: ${targetDep.jobNo} (ID: ${targetDep.id})`
        );
      } else {
        console.warn("[fetchDeps] No deployment records found.");
        setDeployments([]);
        setActiveDep(null);
      }
    } catch (err) {
      console.error("[fetchDeps] Critical error in fetchDeps:", err);
    } finally {
      setIsFetchingDeps(false);
      setIsReadyForComps(true);
    }
  }, [inspMethod, jobPackId, structureId, supabase, loadUserSession]);

  // Handle method switch overriding deps
  useEffect(() => {
    // Clear current states when switching modes
    setDeployments([]);
    setActiveDep(null);
    setCurrentRecords([]);
    setVideoEvents([]);
    setJobTapes([]);
    setSelectedComp(null);
    setActiveSpec(null);
    setVidState("IDLE");
    setVidTimer(0);
    setTapeNo("");
    setTapeId(null);
    setCurrentMovement("Awaiting Deployment");
    setDiveStartTime(null);
    setDiveEndTime(null);
    setRequiredSpec(null);
    setRequiredProps({});
    setRequiredRecordId(null);

    fetchDeployments();
  }, [fetchDeployments]);

  // Replacement: useQuery for SOW and Component Data
  const { data: sowAndComps, isLoading: isSowLoading } = useQuery({
    queryKey: ["sow-data", structureId, jobPackId, headerData.sowReportNo, sowId, inspMethod],
    enabled: !!(structureId && !isNaN(Number(structureId))),
    queryFn: async () => {
      if (!structureId) return { assigned: [], unassigned: [], all: [] };

      const activeReportNo = (headerData.sowReportNo && headerData.sowReportNo !== "N/A" && headerData.sowReportNo !== "Unknown Report")
        ? headerData.sowReportNo
        : (targetReportNumber || sowParam);

      const params = new URLSearchParams({
        jobpack_id: String(jobPackId || "0"),
        structure_id: String(structureId),
      });
      if (activeReportNo && activeReportNo !== "N/A" && activeReportNo !== "Unknown Report") {
        params.append("sow_report_no", activeReportNo);
      }

      try {
        const res = await fetch(`/api/workspace-components?${params.toString()}`);
        if (res.ok) {
          const json = await res.json();
          if (json && Array.isArray(json.all)) {
            return json;
          }
        }
      } catch (err) {
        console.warn("[sowAndComps] Fast API failed:", err);
      }
      return { assigned: [], unassigned: [], all: [] };
    },
    staleTime: 10000,
    refetchOnWindowFocus: false,
  });

  // Realtime subscription for structure_components to reflect unarchive / modifications immediately
  useEffect(() => {
    if (!structureId) return;

    const channel = supabase
      .channel(`realtime-components-${structureId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "structure_components",
          filter: `structure_id=eq.${structureId}`,
        },
        () => {
          queryClient.invalidateQueries({ queryKey: ["sow-data"] });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [structureId, queryClient, supabase]);

  // Populate local states whenever query data resolves
  useEffect(() => {
    if (sowAndComps) {
      setComponentsSow(sowAndComps.assigned);
      setComponentsNonSow(sowAndComps.unassigned);
      setAllComps(sowAndComps.all);
    }
  }, [sowAndComps]);

  useEffect(() => {
    async function fetchInitialLists() {
      // Fetch Inspection Types and Anomaly Lists in PARALLEL
      const [typesRes, codesRes, priosRes, fndsRes] = await Promise.all([
        supabase.from("inspection_type").select("*").order("name"),
        supabase.from("u_lib_list").select("lib_id, lib_desc").eq("lib_code", "AMLY_COD").order("lib_desc"),
        supabase.from("u_lib_list").select("lib_id, lib_desc").eq("lib_code", "AMLY_TYP").order("lib_desc"),
        supabase.from("u_lib_list").select("lib_id, lib_desc").eq("lib_code", "AMLY_FND").order("lib_desc"),
      ]);

      const typesData = typesRes.data;
      if (typesData) {
        // Merge with JSON Registry
        const registryMap = new Map();
        const sharedFields = (inspectionRegistry as any).sharedFields || {};
        if (inspectionRegistry && (inspectionRegistry as any).inspectionTypes) {
          (inspectionRegistry as any).inspectionTypes.forEach((it: any) => {
            const resolved = resolveInspectionType(it, sharedFields);
            registryMap.set(resolved.code, resolved);
          });
        }

        const mergedTypes = (typesData as any[]).map((dbType: any) => {
          const registryEntry = registryMap.get(dbType.code);
          const formattedName = formatInspectionTypeName(dbType.name);

          if (registryEntry) {
            return {
              ...dbType,
              name: formattedName,
              default_properties: registryEntry, // Store the whole registry entry (including fields, overrides)
            };
          }
          return {
            ...dbType,
            name: formattedName,
          };
        });

        const discardedCodes = ["PLATGI", "LOGS", "EXSUM", "NAVIG"];
        const activeTypes = mergedTypes.filter((it: any) => !discardedCodes.includes(it.code) && it.is_active === true);
        setAllInspectionTypes(activeTypes);
      }

      if (codesRes.data) setDefectCodes(codesRes.data);
      if (priosRes.data) setPriorities(priosRes.data);
      if (fndsRes.data) setAllDefectTypes(fndsRes.data);
    }
    fetchInitialLists();
  }, [supabase]);

  // Calculate current form fields (props) in a stable way for both logic and rendering
  const activeFormProps = useMemo(() => {
    if (!activeSpec || !allInspectionTypes.length) return [];

    const activeSpecClean = (activeSpec || "").trim();
    const activeIt =
      allInspectionTypes.find((t: any) => (t.code || "").trim() === activeSpecClean) ||
      allInspectionTypes.find((t: any) => (t.name || "").trim() === activeSpecClean);

    if (!activeIt?.default_properties) return [];

    let props: any[] = [];
    let parsed: any = null;
    try {
      parsed =
        typeof activeIt.default_properties === "string"
          ? JSON.parse(activeIt.default_properties)
          : activeIt.default_properties;
    } catch (e) {
      return [];
    }

    if (parsed) {
      const raw = selectedComp?.raw || {};
      const compTypeStr = String(
        raw.type || raw.code || raw.component_type || selectedComp?.type || ""
      )
        .toUpperCase()
        .trim();

      // Resolve component specific overrides
      const matchingOverrides =
        parsed.component_overrides?.filter(
          (ov: any) =>
            ov.component_types &&
            Array.isArray(ov.component_types) &&
            ov.component_types.includes(compTypeStr)
        ) || [];

      // Priority 1: Component Override Fields (if any)
      if (matchingOverrides.length > 0) {
        const lastMatch = matchingOverrides[matchingOverrides.length - 1];
        if (lastMatch.fields && Array.isArray(lastMatch.fields)) {
          props = [...lastMatch.fields];
        } else {
          props = parsed.fields || (Array.isArray(parsed) ? parsed : []);
        }
      } else {
        props = parsed.fields || (Array.isArray(parsed) ? parsed : []);
      }
      
      // Resolve $ref references using sharedFields
      const shared = (inspectionRegistry as any)?.sharedFields || {};
      props = props.map((f: any) => {
          if (f.$ref && shared[f.$ref]) {
              return { ...shared[f.$ref], ...f, $ref: undefined };
          }
          return f;
      });
    }

    // 1. Historical data preservation (Legacy Fields) - THE UNION STRATEGY
    if (editingRecordId) {
      const recordRow = currentRecords.find((r: any) => r.insp_id === editingRecordId);
      if (recordRow && recordRow.inspection_data) {
        try {
          const recordData =
            typeof recordRow.inspection_data === "string"
              ? JSON.parse(recordRow.inspection_data)
              : recordRow.inspection_data;

          Object.keys(recordData).forEach((key) => {
            // Check if key or label (case insensitive) exists in current props
            const exists = props.find(
              (p: any) =>
                (p.name && p.name.toLowerCase() === key.toLowerCase()) ||
                (p.label && p.label.toLowerCase() === key.toLowerCase())
            );

            const ignoreKeys = [
              "has_anomaly",
              "anomalydata",
              "defectcode",
              "defectreferenceno",
              "northing",
              "easting",
              "elevation",
              "kp",
              "depth",
              "fields",
              "inspno",
              "strid",
              "str_id",
              "compid",
              "comp_id",
              "inspid",
              "insp_id",
              "record_category",
              "incomplete_reason",
              "component_overrides",
              "inspection_date",
              "inspection_time",
              "tape_count_no",
            ];
            const lowerKey = key.toLowerCase();

            // If field has data but isn't in current spec, inject it as Legacy
            if (
              !exists &&
              !ignoreKeys.includes(lowerKey) &&
              !lowerKey.startsWith("_") &&
              recordData[key] !== null &&
              recordData[key] !== undefined &&
              recordData[key] !== "" &&
              recordData[key] !== "--" &&
              typeof recordData[key] !== "object"
            ) {
              const niceLabel = key
                .split("_")
                .map((w: any) => w.charAt(0).toUpperCase() + w.slice(1))
                .join(" ");
              props.push({
                name: key,
                label: `${niceLabel}`,
                type: "text",
                isLegacy: true,
              });
            }
          });
        } catch (e) {}
      }
    }

    // 2. Add technical fields (Northing, Easting) for ROV automatically if not present
    const rovKeywords = ["ROV", "RUTWT", "RGVI", "RMG", "RSCOR"];
    const isRovType =
      inspMethod === "ROV" ||
      rovKeywords.some(
        (kw: any) =>
          (activeIt?.code || "").includes(kw) || (activeIt?.name || "").toUpperCase().includes(kw)
      ) ||
      activeIt?.metadata?.rov == 1;

    if (isRovType) {
      const existingNames = props.map((p: any) => String(p.name || p.label || "").toLowerCase());
      const extra: any[] = [];
      if (!existingNames.includes("northing"))
        extra.push({ name: "northing", label: "Northing", type: "text" });
      if (!existingNames.includes("easting"))
        extra.push({ name: "easting", label: "Easting", type: "text" });
      if (extra.length > 0) props = [...extra, ...props];
    }

    // 3. Filter legacy fields logic:
    // For new records, hide any field marked as isLegacy or having "(legacy)" in the label.
    // For existing records (editing), show legacy fields only if data exists in ANY historical record for this component.
    props = props.filter((p: any) => {
      const isLegacy = p.isLegacy || (p.label || "").toLowerCase().includes("(legacy)");
      if (!isLegacy) return true;

      // If it is legacy, only show if we are in modification mode (editingRecordId set)
      // AND any historical record for this component has data for it.
      if (editingRecordId) {
        const hasDataInHistory =
          currentRecords.some((r: any) => {
            if (r.insp_id !== editingRecordId && r.component_id !== selectedComp?.id) return false;
            const recordData =
              typeof r.inspection_data === "string"
                ? JSON.parse(r.inspection_data)
                : r.inspection_data;
            const val = recordData?.[p.name] || recordData?.[p.label];
            return val !== undefined && val !== null && String(val).trim() !== "" && val !== "--";
          }) ||
          (dynamicProps?.[p.name] !== undefined &&
            dynamicProps?.[p.name] !== null &&
            String(dynamicProps?.[p.name]).trim() !== "" &&
            dynamicProps?.[p.name] !== "--");
        return hasDataInHistory;
      }
      return false;
    });

    return props;
  }, [activeSpec, selectedComp, allInspectionTypes, editingRecordId, currentRecords, inspMethod]);

  // Auto-fetch dynamic library options when inspection type or component changes
  useEffect(() => {
    async function fetchDynamicOptions() {
      if (!activeFormProps.length) return;

      // Recursive function to find all lib_codes in the field tree
      const extractCodes = (fields: any[]): string[] => {
        let codes: string[] = [];
        fields.forEach((f: any) => {
          if (f.lib_code) codes.push(f.lib_code);
          if (f.subFields && Array.isArray(f.subFields)) {
            codes = [...codes, ...extractCodes(f.subFields)];
          }
          if (f.fields && Array.isArray(f.fields)) {
            // Handle any other nested fields
            codes = [...codes, ...extractCodes(f.fields)];
          }
        });
        return codes;
      };

      const allCodes = extractCodes(activeFormProps);
      const libCodesToFetch = Array.from(
        new Set(allCodes.filter((c: any) => !libOptionsMap[c]))
      ) as string[];

      if (libCodesToFetch.length === 0) return;

      for (const code of libCodesToFetch) {
        const { data, error } = await supabase
          .from("u_lib_list")
          .select("lib_id, lib_desc")
          .ilike("lib_code", code.trim())
          .or("lib_delete.is.null,lib_delete.neq.1")
          .order("lib_desc");

        if (data && data.length > 0) {
          console.log(`[fetchDynamicOptions] Found ${data.length} records for ${code}`);
          setLibOptionsMap((prev) => ({ ...prev, [code]: data }));
        } else {
          // Even if 0 records, set to empty array to avoid re-fetching
          setLibOptionsMap((prev) => ({ ...prev, [code]: [] }));
          if (error) console.error(`[fetchDynamicOptions] Error for ${code}:`, error);
        }
      }
    }
    fetchDynamicOptions();
  }, [activeFormProps, supabase, libOptionsMap]);

  const diveActionsList =
    ((activeDep as any)?.raw?.dive_type?.toUpperCase() || "AIR").includes("BELL") ||
    ((activeDep as any)?.raw?.dive_type?.toUpperCase() || "AIR").includes("SAT")
      ? BELL_DIVE_ACTIONS
      : AIR_DIVE_ACTIONS;

  const handleMovementLog = async (actionLabel: string) => {
    if (!activeDep?.id) return;

    // Check if the action is leaving the worksite
    const actionLower = actionLabel.toLowerCase();
    const isLeavingWorksite = 
      actionLower.includes("leaving the worksite") ||
      actionLower.includes("left bottom") ||
      actionLower.includes("leaving_worksite") ||
      actionLower.includes("rov_leaving_worksite") ||
      actionLower.includes("diver locked in") ||
      actionLower.includes("diver_returning_to_bell") ||
      actionLower.includes("diver left worksite");

    // Find the database record value for the label
    const dbValue = actionLabel;
    const mvtTable = inspMethod === "DIVING" ? "insp_dive_movements" : "insp_rov_movements";
    const mvtCol = inspMethod === "DIVING" ? "dive_job_id" : "rov_job_id";
    const jobTable = inspMethod === "DIVING" ? "insp_dive_jobs" : "insp_rov_jobs";

    // Resolve company_id from active context, raw deployment, or storage
    const compId = 
      activeCompanyId || 
      activeDep?.raw?.company_id || 
      (profile as any)?.company?.id || 
      (typeof window !== "undefined" ? localStorage.getItem("active_company_id") : null) || 
      null;

    const depJobId = Number(activeDep.raw?.dive_job_id || activeDep.raw?.rov_job_id || activeDep.raw?.id || activeDep.id);

    const nowIso = new Date().toISOString();
    const payload: any = {
      company_id: compId,
      cr_user: profile?.id || null,
    };
    if (inspMethod === "DIVING") {
      const mappedAction = [...AIR_DIVE_ACTIONS, ...BELL_DIVE_ACTIONS].find(a => a.label === dbValue);
      payload.dive_job_id = depJobId;
      payload.movement_time = nowIso;
      payload.movement_type = dbValue;
      payload.remarks = mappedAction?.location ? `Location: ${mappedAction.location}` : "";
    } else {
      payload.rov_job_id = depJobId;
      payload.movement_time = nowIso;
      payload.movement_type = dbValue;
      payload.remarks = "";
    }

    const { error } = await supabase.from(mvtTable).insert(payload);
    if (!error) {
      setActiveMovements((prev) => [...prev, payload]);
      setCurrentMovement(actionLabel);
      const mvtTime = payload.movement_time;
      if (
        (actionLabel.toLowerCase().includes("left surface") ||
        actionLabel.toLowerCase().includes("deployed") ||
        actionLabel.toLowerCase().includes("launched")) &&
        !diveStartTime
      ) {
        setDiveStartTime(mvtTime);
      }
      if (
        actionLabel.toLowerCase().includes("arrived surface") ||
        actionLabel.toLowerCase().includes("bell on surface") ||
        actionLabel.toLowerCase().includes("bell_at_surface") ||
        actionLabel.toLowerCase().includes("tup complete") ||
        actionLabel.toLowerCase().includes("recovered") ||
        actionLabel.toLowerCase().includes("off hire")
      )
        setDiveEndTime(mvtTime);

      // Auto-complete deployment if final action
      if (
        [
          "Arrived Surface",
          "TUP Complete",
          "Bell on Surface",
          "Recovered",
          "System on Deck",
          "Rov Off Hire",
          "Rov Recovered",
          "ROV_RECOVERED",
        ].includes(actionLabel)
      ) {
        await supabase.from(jobTable).update({ status: "COMPLETED" }).eq(mvtCol, depJobId);
        setActiveDep((prev: any) =>
          prev ? { ...prev, raw: { ...prev.raw, status: "COMPLETED" } } : prev
        );
        setDeployments((prev: any[]) =>
          prev.map((d: any) =>
            String(d.id) === String(activeDep?.id)
              ? { ...d, raw: { ...d.raw, status: "COMPLETED" } }
              : d
          )
        );
      }

      // Check if we need to alert, auto-resume, or auto-stop video recording
      const isDiverLockedOut =
        actionLower.includes("diver locked out") ||
        actionLower.includes("diver_exiting_bell") ||
        actionLower.includes("diver left bell");

      if (isDiverLockedOut && vidState === "PAUSED") {
        toast.info("Diver locked out. Auto-resuming video recording.");
        await handleLogEvent("Resume");
        if (isStreamPaused) {
          handleResumeStreamRecording();
        }
      } else if (isLeavingWorksite && vidState === "RECORDING") {
        setShowVideoActionPrompt(true);
      } else {
        const isBellLeavingBottomWhilePaused =
          (actionLower.includes("bell left bottom") || actionLower.includes("bell_ascending")) &&
          vidState === "PAUSED";
        const isBackToSurfaceOrRecovered =
          actionLower.includes("arrived surface") ||
          actionLower.includes("bell on surface") ||
          actionLower.includes("recovered") ||
          actionLower.includes("back to surface") ||
          actionLower.includes("system on deck") ||
          actionLower.includes("off hire");

        if (isBellLeavingBottomWhilePaused) {
          toast.info("Bell leaving bottom. Auto-stopping paused video recording.");
          await handleLogEvent("Stop Tape");
          if (isStreamRecording) {
            handleStopStreamRecording();
          }
        } else if (isBackToSurfaceOrRecovered && (vidState === "RECORDING" || vidState === "PAUSED")) {
          // Auto STOP video and log STOP (no prompt, and do not blank the tape no)
          toast.info("Diver/ROV back to surface. Auto-stopping video recording.");
          await handleLogEvent("Stop Tape");
          if (isStreamRecording) {
            handleStopStreamRecording();
          }
        }
      }
    } else {
      console.error("Failed to insert movement log", error.message, error.details, error.hint, error);
      toast.error("Failed to log movement: " + (error.message || "Unknown error"));
    }
  };

  const handleMovementNext = () => {
    const nextIdx =
      currentMovement === "Awaiting Deployment"
        ? 0
        : diveActionsList.findIndex((a) => a.label === currentMovement) + 1;
    if (nextIdx >= 0 && nextIdx < diveActionsList.length) {
      handleMovementLog(diveActionsList[nextIdx].label);
    }
  };
  const handleMovementPrev = async () => {
    if (!activeDep?.id || currentMovement === "Awaiting Deployment") return;

    const mvtTable = inspMethod === "DIVING" ? "insp_dive_movements" : "insp_rov_movements";
    const mvtCol = inspMethod === "DIVING" ? "dive_job_id" : "rov_job_id";

    const { data, error } = await supabase
      .from(mvtTable)
      .select("movement_id")
      .eq(mvtCol, activeDep.id)
      .order("movement_time", { ascending: false })
      .limit(1)
      .single();

    if (data && !error) {
      await supabase.from(mvtTable).delete().eq("movement_id", data.movement_id);
      if (activeDep.raw?.status === "COMPLETED") {
        const jobTable = inspMethod === "DIVING" ? "insp_dive_jobs" : "insp_rov_jobs";
        const depJobId = Number(activeDep.raw?.dive_job_id || activeDep.raw?.rov_job_id || activeDep.raw?.id || activeDep.id);
        await supabase.from(jobTable).update({ status: "IN_PROGRESS" }).eq(mvtCol, depJobId);
        setActiveDep((prev: any) =>
          prev ? { ...prev, raw: { ...prev.raw, status: "IN_PROGRESS" } } : prev
        );
        setDeployments((prev: any[]) =>
          prev.map((d: any) =>
            String(d.id) === String(activeDep?.id)
              ? { ...d, raw: { ...d.raw, status: "IN_PROGRESS" } }
              : d
          )
        );
      }
      syncDeploymentState(); // triggers refresh
    }
  };

  const handlePrevDep = () => {
    if (!activeDep || deployments.length <= 1) return;
    const idx = deployments.findIndex(d => String(d.id) === String(activeDep.id));
    if (idx > 0) {
      setActiveDep(deployments[idx - 1]);
    } else {
        toast.info("This is the first dive");
    }
  };

  const handleNextDep = () => {
    if (!activeDep || deployments.length <= 1) return;
    const idx = deployments.findIndex(d => String(d.id) === String(activeDep.id));
    if (idx !== -1 && idx < deployments.length - 1) {
      setActiveDep(deployments[idx + 1]);
    } else {
        toast.info("This is the latest dive");
    }
  };

  const getReportHeaderData = async () => {
    // Try to fetch from standard API first
    try {
      const response = await fetch("/api/company-settings");
      if (response.ok) {
        const { data } = await response.json();
        return {
          companyName: data.company_name || "NasQuest Resources Sdn Bhd",
          companyLogo: data.logo_url || "/logo.png",
          departmentName: data.department_name || "Technical Inspection Division",
        };
      }
    } catch (error) {
      console.error("Error fetching company settings for report:", error);
    }

    // Fallback to absolute defaults if API fails
    const { data } = await supabase
      .from("attachment")
      .select("*")
      .eq("meta_type", "COMPANY_PROFILE")
      .limit(1)
      .maybeSingle();
    return {
      companyName: data?.meta_name || "NasQuest Resources Sdn Bhd",
      companyLogo: data?.file_url || "/logo.png",
      departmentName: data?.meta?.departmentName || "Technical Inspection Division",
    };
  };

  const handleRegisterAnomaly = () => {
    if (!pendingRule) return;

    // Map IDs to Descriptions from the fetched library lists
    const codeDesc =
      defectCodes.find((c) => String(c.lib_id) === String(pendingRule.defectCodeId) || String(c.lib_desc).toLowerCase() === String(pendingRule.defectCodeId || '').toLowerCase())?.lib_desc ||
      pendingRule.defectCodeId;
    const typeDesc =
      allDefectTypes.find((t) => String(t.lib_id) === String(pendingRule.defectTypeId) || String(t.lib_desc).toLowerCase() === String(pendingRule.defectTypeId || '').toLowerCase())?.lib_desc ||
      pendingRule.defectTypeId;
    const prioDesc =
      priorities.find((p) => String(p.lib_id) === String(pendingRule.priorityId) || String(p.lib_desc).toLowerCase() === String(pendingRule.priorityId || '').toLowerCase())?.lib_desc ||
      pendingRule.priorityId;

    setFindingType("Anomaly");
    setAnomalyData((prev) => {
      const cleanRef = String(prev.referenceNo || "").trim().replace(/R$/, "");
      return {
        ...prev,
        defectCode: codeDesc,
        defectType: typeDesc,
        priority: prioDesc,
        rectify: false,
        rectifiedDate: "",
        rectifiedRemarks: "",
        referenceNo: cleanRef,
        description:
          pendingRule.alertMessage || "Automatically detected anomaly based on defect criteria.",
      };
    });
    if (pendingRule.findings) {
      const trimmedNotes = recordNotes ? String(recordNotes).trim() : "";
      if (trimmedNotes) {
        if (!trimmedNotes.includes(pendingRule.findings)) {
          setRecordNotes(`${trimmedNotes}; ${pendingRule.findings}`);
        }
      } else {
        setRecordNotes(pendingRule.findings);
      }
    }
    setLastAutoMatchedRuleId(pendingRule.id);
    setShowCriteriaConfirm(false);
    setIsManualOverride(false);
    toast.info("Anomaly details auto-populated.");
  };

  const handleConfirmRemoval = () => {
    // Clean defect criteria findings from record notes
    if (lastAutoMatchedRuleId && criteriaRules.length) {
      const matchedRule = criteriaRules.find((r) => r.id === lastAutoMatchedRuleId);
      if (matchedRule?.findings) {
        setRecordNotes((prev: string) => {
          if (!prev) return "";
          const escapeRegExp = (str: string) => str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          const findingText = matchedRule.findings;
          let clean = prev;
          clean = clean.replace(new RegExp(`\\s*;\\s*${escapeRegExp(findingText)}`, 'g'), '');
          clean = clean.replace(new RegExp(`${escapeRegExp(findingText)}\\s*;\\s*`, 'g'), '');
          clean = clean.replace(new RegExp(`^${escapeRegExp(findingText)}$`, 'g'), '');
          return clean.trim();
        });
      }
    }

    if (!editingRecordId) {
      // Draft mode - just reset
      setFindingType("Complete");
      setAnomalyData({
        defectCode: "",
        priority: "",
        defectType: "",
        description: "",
        recommendedAction: "",
        rectify: false,
        rectifiedDate: "",
        rectifiedRemarks: "",
        severity: "Minor",
        referenceNo: "",
      });
      setLastAutoMatchedRuleId(null);
      setShowRemovalConfirm(false);
      return;
    }

    // Check if there are newer anomalies
    const recordRow = currentRecords.find((r) => r.insp_id === editingRecordId);

    let hasNewerAnomalies = false;
    if (recordRow) {
      const currentRecTime = new Date(
        `${recordRow.inspection_date}T${recordRow.inspection_time}`
      ).getTime();
      hasNewerAnomalies = currentRecords.some((r) => {
        if (!r.has_anomaly || r.insp_id === editingRecordId) return false;
        const comparingRecTime = new Date(`${r.inspection_date}T${r.inspection_time}`).getTime();
        return comparingRecTime > currentRecTime;
      });
    }

    if (!hasNewerAnomalies) {
      // Rule 1: Delete/Remove (will happen on save if findingType is Complete)
      setFindingType("Complete");
      setAnomalyData({
        defectCode: "",
        priority: "",
        defectType: "",
        description: "",
        recommendedAction: "",
        rectify: false,
        rectifiedDate: "",
        rectifiedRemarks: "",
        severity: "Minor",
        referenceNo: "",
      });
      toast.success("Anomaly will be removed upon saving (no subsequent anomalies found).");
    } else {
      // Rule 2: Rectify
      setFindingType("Anomaly");
      setAnomalyData((prev) => {
        const currentRef = String(prev.referenceNo || "").trim();
        const rectifiedRef = currentRef && !currentRef.endsWith("R") ? `${currentRef}R` : currentRef;
        return {
          ...prev,
          referenceNo: rectifiedRef,
          priority: "NONE",
          rectify: true,
          rectifiedRemarks:
            "Automatically rectified: entered value no longer meets defect criteria. Priority set to NONE to preserve event numbering.",
          rectifiedDate: format(new Date(), "yyyy-MM-dd"),
        };
      });
      toast.info("Anomaly marked as Rectified (Priority NONE, postfix R added) to preserve sequence.");
    }
    hasUserInteracted.current = false;
    setShowRemovalConfirm(false);
  };

  useEffect(() => {
    const runCheck = async () => {
      // Removed editingRecordId from early return so validation runs when editing existing records.
      // hasUserInteracted.current prevents validation from firing on initial load.
      const specUpper = String(activeSpec || '').toUpperCase();
      const isMgiSpec =
        specUpper.includes('MGI') ||
        specUpper.includes('MGROW') ||
        specUpper.includes('MARINE GROWTH');
      if (isManualOverride || !hasUserInteracted.current || (!criteriaRules.length && !isMgiSpec))
        return;

      const hasAnomaly = findingType === "Anomaly";
      let bestMatchedRule: any = null;

      // 1. Evaluate all potential matches
      for (const rule of criteriaRules) {
        const fName = rule.fieldName || "*";
        // Support comma-separated field names by splitting, cleaning, and filtering
        const targetFields = fName === "*"
          ? ["*"]
          : fName.split(",").map((f: string) => f.trim().toLowerCase().replace(/[^a-z0-9]/g, "")).filter(Boolean);

        const ignoreFields = [
          "northing",
          "easting",
          "elevation",
          "depth",
          "kp",
          "latitude",
          "longitude",
          "anode_type",
          "anode_depletion",
          "anode_type_list",
          "anode_depletion_list",
          "serial_no",
          "remarks",
          "reference_no",
        ];

        const relevantFields =
          fName === "*"
            ? Object.keys(debouncedProps).filter((k) => {
                if (ignoreFields.some((ign) => k.toLowerCase().includes(ign))) return false;
                return !isNaN(parseFloat(debouncedProps[k]));
              })
            : Object.keys(debouncedProps).filter((k) => {
                const kClean = k.toLowerCase().replace(/[^a-z0-9]/g, "");
                const fieldMeta = activeFormProps.find((p: any) => p?.name === k);
                const labelClean = fieldMeta?.label
                  ? String(fieldMeta.label).toLowerCase().replace(/[^a-z0-9]/g, "")
                  : "";
                return targetFields.some(
                  (tf: string) =>
                    tf === kClean ||
                    (labelClean && tf === labelClean) ||
                    (tf.length >= 4 && (kClean.includes(tf) || (labelClean && labelClean.includes(tf))))
                );
              });

        for (const field of relevantFields) {
          const rawVal = debouncedProps[field];
          if (rawVal === undefined || rawVal === null || rawVal === "") continue;

          let isMatch = false;
          const val = parseFloat(rawVal);
          const isNumeric = !isNaN(val) && !isNaN(parseFloat(String(rawVal)));

          const thresholdField = rule.customParameters?.thresholdField;
          const resolvedFieldTarget = (() => {
            if (!thresholdField) return null;
            let rawRef = debouncedProps[thresholdField];
            if ((rawRef === undefined || rawRef === null || rawRef === "") && thresholdField === "max_allowable_thickness") {
              rawRef = debouncedProps.mgi_profile;
            }
            if (rawRef === undefined || rawRef === null || rawRef === "") return null;
            const parsedRef = parseFloat(String(rawRef).replace(/[^\d.-]/g, ""));
            return isNaN(parsedRef) ? null : parsedRef;
          })();

          if (isNumeric && rule.thresholdOperator && (resolvedFieldTarget !== null || (rule.thresholdValue !== undefined && rule.thresholdValue !== null && String(rule.thresholdValue).trim() !== ""))) {
            const parsedRuleTarget = parseFloat(String(rule.thresholdValue).replace(/[^\d.-]/g, ""));
            const target = resolvedFieldTarget !== null ? resolvedFieldTarget : parsedRuleTarget;
            if (!isNaN(target)) {
              if (rule.thresholdOperator === ">") isMatch = val > target;
              else if (rule.thresholdOperator === "<") isMatch = val < target;
              else if (rule.thresholdOperator === ">=") isMatch = val >= target;
              else if (rule.thresholdOperator === "<=") isMatch = val <= target;
              else if (rule.thresholdOperator === "==") isMatch = val === target;
              else if (rule.thresholdOperator === "!=") isMatch = val !== target;
            }
          } else if (rule.thresholdText) {
            const actualText = String(rawVal).trim().toLowerCase();
            const targetText = String(rule.thresholdText).trim().toLowerCase();
            
            if (rule.thresholdOperator === "==") {
              isMatch = actualText === targetText;
            } else if (rule.thresholdOperator === "!=") {
              isMatch = actualText !== targetText;
            } else if (rule.thresholdOperator === "LIKE" || rule.thresholdOperator === "like") {
              isMatch = actualText.includes(targetText);
            } else {
              // Default to substring match if no operator/unsupported operator
              isMatch = actualText.includes(targetText);
            }
          }

          if (isMatch) {
            if (!bestMatchedRule || rule.evaluationPriority > bestMatchedRule.evaluationPriority) {
              bestMatchedRule = rule;
            }
          }
        }
      }

      // 2. Decide what to do based on findings
      const mgiThkFields = [
        'mgi_hard_thickness_at_12', 'mgi_hard_thickness_at_3', 'mgi_hard_thickness_at_6', 'mgi_hard_thickness_at_9'
      ];
      const maxHardClockMgi = Math.max(...mgiThkFields.map((f) => parseFloat(String(debouncedProps?.[f] ?? '')) || 0));
      const isRovMgi = inspMethod === 'ROV' || specUpper === 'RMGI';
      const effThkVal = parseFloat(String(debouncedProps?.effective_thickness ?? debouncedProps?.effectiveThickness ?? ''));
      const maxMeasuredMgi = isRovMgi
        ? maxHardClockMgi
        : (!isNaN(effThkVal) && effThkVal > 0 ? effThkVal : maxHardClockMgi);
      const rawMaxAllow = debouncedProps?.max_allowable_thickness ?? debouncedProps?.mgi_profile;
      const maxAllowNum =
        rawMaxAllow !== undefined && rawMaxAllow !== null && rawMaxAllow !== ''
          ? parseFloat(String(rawMaxAllow).replace(/[^\d.-]/g, ''))
          : NaN;
      const isStillAboveMgiThreshold = isMgiSpec && !isNaN(maxAllowNum) && maxMeasuredMgi > maxAllowNum;

      if (bestMatchedRule) {
        if (hasAnomaly) {
          const ruleCodeDesc =
            defectCodes.find((c) => String(c.lib_id) === String(bestMatchedRule.defectCodeId))?.lib_desc || '';
          const ruleTypeDesc =
            allDefectTypes.find((t) => String(t.lib_id) === String(bestMatchedRule.defectTypeId))?.lib_desc || '';
          const isSameAnomalyType =
            !anomalyData.rectify &&
            (!ruleCodeDesc || String(anomalyData.defectCode || '').toLowerCase() === ruleCodeDesc.toLowerCase()) &&
            (!ruleTypeDesc || String(anomalyData.defectType || '').toLowerCase() === ruleTypeDesc.toLowerCase());

          if (isSameAnomalyType) {
            if (bestMatchedRule.id !== lastAutoMatchedRuleId) {
              setLastAutoMatchedRuleId(bestMatchedRule.id);
            }
          } else if (bestMatchedRule.id !== lastAutoMatchedRuleId) {
            // Different rule, suggest update
            setPendingRule(bestMatchedRule);
            setShowCriteriaConfirm(true);
          }
        } else {
          // Suggest new anomaly
          setPendingRule(bestMatchedRule);
          setShowCriteriaConfirm(true);
        }
      } else if (!isStillAboveMgiThreshold) {
        // No rules match and value is within threshold. If we have an auto-detected anomaly (or an existing MGI/effective-thickness anomaly), suggest removal
        const descLower = String(anomalyData.description || '').toLowerCase();
        const codeLower = String(anomalyData.defectCode || '').toLowerCase();
        const typeLower = String(anomalyData.defectType || '').toLowerCase();
        const isMgiThicknessAnomaly =
          isMgiSpec &&
          (descLower.includes('mgi') ||
            descLower.includes('thickness') ||
            descLower.includes('threshold') ||
            descLower.includes('allowable') ||
            descLower.includes('exceed') ||
            codeLower.includes('marine growth') ||
            codeLower.includes('mgi') ||
            typeLower.includes('exceed') ||
            typeLower.includes('allowable'));

        const matchesAnyCriteriaDefectCode =
          Boolean(anomalyData.defectCode) &&
          criteriaRules.some((r) => {
            const dc = defectCodes.find((c) => String(c.lib_id) === String(r.defectCodeId))?.lib_desc;
            return dc && codeLower === dc.toLowerCase();
          });

        if (hasAnomaly && (lastAutoMatchedRuleId || isMgiThicknessAnomaly || matchesAnyCriteriaDefectCode)) {
          if (editingRecordId) {
            setShowRemovalConfirm(true);
          } else if (lastAutoMatchedRuleId || isMgiThicknessAnomaly) {
            // New unsaved record: silently reset to Complete without disturbing the user while typing
            setFindingType("Complete");
            setAnomalyData({
              defectCode: "",
              priority: "",
              defectType: "",
              description: "",
              recommendedAction: "",
              rectify: false,
              rectifiedDate: "",
              rectifiedRemarks: "",
              severity: "Minor",
              referenceNo: "",
            });
            setLastAutoMatchedRuleId(null);
          }
        }
      }
    };

    runCheck();
  }, [
    debouncedProps,
    selectedComp,
    activeSpec,
    criteriaRules,
    findingType,
    anomalyData.defectCode,
    lastAutoMatchedRuleId,
    isManualOverride,
    editingRecordId,
  ]);

  const handleCommitRecord = async () => {
    if (!selectedComp || !activeSpec || !activeDep?.id) return;

    // Block new inserts if video log is not active (Live Mode only)
    if (!editingRecordId && !manualOverride && vidState !== "RECORDING") {
      toast.error(
        "Video log is currently STOPPED or PAUSED. New inspection events can only be added when a video log is active/recording in live mode."
      );
      return;
    }

    try {
      setIsCommitting(true);
      const isEditing = Boolean(editingRecordId);
      let tId = tapeId;
      let autoRefNo = "";

      if (isEditing) {
        // When editing/modifying historical record: use explicitly selected tape_id if user changed it in the form,
        // otherwise preserve original tape_id if present, or resolve from jobTapes / active tape
        const explicitTapeId = (dynamicProps?.tape_id !== undefined && dynamicProps?.tape_id !== null && dynamicProps?.tape_id !== "")
          ? Number(dynamicProps.tape_id)
          : null;
        const origTapeId = originalRecordContext?.tape_id !== undefined && originalRecordContext?.tape_id !== null
          ? originalRecordContext.tape_id 
          : (originalRecordContext?.raw?.tape_id ?? null);

        if (explicitTapeId) {
          tId = explicitTapeId;
        } else if (origTapeId) {
          tId = origTapeId;
        } else {
          const rDepId = originalRecordContext?.rov_job_id || originalRecordContext?.dive_job_id || originalRecordContext?.raw?.rov_job_id || originalRecordContext?.raw?.dive_job_id;
          const matchedJobTape = jobTapes?.find((t: any) => 
            (rDepId && (t.rov_job_id === rDepId || t.dive_job_id === rDepId)) ||
            (tapeNo && t.tape_no === tapeNo)
          );
          tId = matchedJobTape?.tape_id || tapeId || null;
        }
      } else if (!tId && activeDep?.id) {
        // When creating new inspection record: find or register current active tape
        const jobCol = inspMethod === "DIVING" ? "dive_job_id" : "rov_job_id";
        const jobVal = Number(activeDep.id);

        const cleanTapeNo = (tapeNo || "").replace(/\s+/g, "").toUpperCase();
        const targetChapter = activeChapter || 1;

        // Try to fetch existing active tape matching current tapeNo and activeChapter across structure/jobpack
        const dupCheck = await checkTapeDuplicate(supabase, {
          tapeNo: cleanTapeNo,
          chapterNo: targetChapter,
          jobPackId,
          structureId,
          activeDepId: activeDep?.id,
          inspMethod,
        });

        let existingTapeId = dupCheck.existingTapeId || null;

        if (!existingTapeId && cleanTapeNo) {
          const { data: existingTape } = await supabase
            .from("insp_video_tapes")
            .select("tape_id")
            .ilike("tape_no", cleanTapeNo)
            .eq("chapter_no", targetChapter)
            .maybeSingle();
          if (existingTape) {
            existingTapeId = existingTape.tape_id;
          }
        }

        if (existingTapeId) {
          tId = existingTapeId;
          setTapeId(tId);
        } else {
          // Create one if none exists
          const userRes = await supabase.auth.getUser();
          const user = userRes.data.user;
          let uniqueTapeNo = (tapeNo || "").replace(/\s+/g, "");
          if (!uniqueTapeNo) {
            const base = String(headerData.sowReportNo || "SOW_REPORT").replace(/\s+/g, "");
            const platform = String(headerData.platformName || "STRUCTURE").replace(/\s+/g, "");
            const postfix = inspMethod === "DIVING" ? "D" : "R";
            let maxSeq = 0;
            jobTapes.forEach((t) => {
              const match = t.tape_no?.match(/V(\d{3})[DR]$/);
              if (match) {
                const seq = parseInt(match[1], 10);
                if (seq > maxSeq) maxSeq = seq;
              }
            });
            const nextSeq = String(maxSeq + 1).padStart(3, "0");
            uniqueTapeNo = `${base}/${platform}/V${nextSeq}${postfix}`.replace(/\s+/g, "");
          }
          const { data: newTape } = await supabase
            .from("insp_video_tapes")
            .insert({
              tape_no: uniqueTapeNo,
              tape_type: "DIGITAL - PRIMARY",
              chapter_no: activeChapter,
              status: "ACTIVE",
              [jobCol]: jobVal,
              cr_user: user?.id || "system",
              company_id: activeCompanyId || null,
            })
            .select("tape_id")
            .single();
          if (newTape) {
            tId = newTape.tape_id;
            setTapeId(tId);
          }
        }
      }

      const userRes = await supabase.auth.getUser();
      const user = userRes.data.user;

      const it = allInspectionTypes.find((t) => t.name === activeSpec || t.code === activeSpec);

      // Capture latest data acquisition values
      const currentDataAcq: Record<string, any> = {};
      if (dataAcqConnected) {
        dataAcqFields.forEach((f) => {
          if (f.value && f.value !== "--" && f.targetField) {
            currentDataAcq[f.targetField] = f.value;
          }
        });
      }

      const isPipe = isPipeline || headerData.structureType === "pipeline";
      const activeProps: Record<string, any> = {
        ...dynamicProps,
        ...currentDataAcq,
      };
      if (isPipe) {
        activeProps.flow_direction = dynamicProps?.flow_direction || dynamicProps?.inspection_direction || inspectionDirection;
        activeProps.insp_mode = dynamicProps?.insp_mode || dynamicProps?.inspection_location || inspectionLocation;
        activeProps.inspection_direction = dynamicProps?.flow_direction || dynamicProps?.inspection_direction || inspectionDirection;
        activeProps.inspection_location = dynamicProps?.insp_mode || dynamicProps?.inspection_location || inspectionLocation;
      }

      // Synchronize field aliases for Data Acquisition telemetry
      if (activeProps.cp_reading !== undefined && activeProps.cp_rdg === undefined) activeProps.cp_rdg = activeProps.cp_reading;
      if (activeProps.cp_rdg !== undefined && activeProps.cp_reading === undefined) activeProps.cp_reading = activeProps.cp_rdg;
      if (activeProps.cp_gradient !== undefined && activeProps.cp_fg_rdg === undefined) activeProps.cp_fg_rdg = activeProps.cp_gradient;
      if (activeProps.cp_fg_rdg !== undefined && activeProps.cp_gradient === undefined) activeProps.cp_gradient = activeProps.cp_fg_rdg;
      if (activeProps.cp_fg_rdg !== undefined && activeProps.cp_fg === undefined) activeProps.cp_fg = activeProps.cp_fg_rdg;
      if (activeProps.cp_fg !== undefined && activeProps.cp_fg_rdg === undefined) activeProps.cp_fg_rdg = activeProps.cp_fg;
      if (activeProps.heading !== undefined && activeProps.rov_heading === undefined) activeProps.rov_heading = activeProps.heading;
      if (activeProps.rov_heading !== undefined && activeProps.heading === undefined) activeProps.heading = activeProps.rov_heading;
      if (activeProps.fp_kp !== undefined && activeProps.kp === undefined) activeProps.kp = activeProps.fp_kp;
      if (activeProps.kp !== undefined && activeProps.fp_kp === undefined) activeProps.fp_kp = activeProps.kp;
      if (activeProps.elevation !== undefined && activeProps.depth === undefined) activeProps.depth = activeProps.elevation;
      if (activeProps.depth !== undefined && activeProps.elevation === undefined) activeProps.elevation = activeProps.depth;

      // Apply synchronous auto-calculations to guarantee computed fields are saved 
      // even if the user clicks 'Save' before the React useEffect finishes its cycle.
      const specStr = String(activeSpec || '').toUpperCase();
      if (['UTWTK', 'RUTWT', 'DUTWT', 'SZONE', 'RSZCI', 'DSZCI', 'RISER', 'DRISR', 'RRISI', 'RRISR', 'SZCI', 'UTWT'].some(c => specStr.includes(c))) {
        const readings: number[] = [];
        const r3 = parseFloat(activeProps.ut_3_o_clock); if (!isNaN(r3)) readings.push(r3);
        const r6 = parseFloat(activeProps.ut_6_o_clock); if (!isNaN(r6)) readings.push(r6);
        const r9 = parseFloat(activeProps.ut_9_o_clock); if (!isNaN(r9)) readings.push(r9);
        const r12 = parseFloat(activeProps.ut_12_o_clock); if (!isNaN(r12)) readings.push(r12);
        if (Array.isArray(activeProps.ut_readings_additional)) {
            activeProps.ut_readings_additional.forEach((item: any) => {
                const addR = parseFloat(item.reading);
                if (!isNaN(addR)) readings.push(addR);
            });
        }
        
        let min = 0;
        if (readings.length > 0) {
            const sum = readings.reduce((a, b) => a + b, 0);
            activeProps.avg_reading = parseFloat((sum / readings.length).toFixed(2));
            min = Math.min(...readings);
            activeProps.min_reading = parseFloat(min.toFixed(2));
            activeProps.max_reading = parseFloat(Math.max(...readings).toFixed(2));
        } else {
            const minRaw = activeProps.min_reading;
            min = (minRaw === undefined || minRaw === null || minRaw === "") ? 0 : parseFloat(minRaw);
            if (isNaN(min)) min = 0;
        }

        let ntRaw = activeProps.nominal_thickness || activeProps.nominal_wall_thickness || activeProps.wall_thickness || activeProps.nom_wt;
        if (!ntRaw && selectedComp) {
            const compNom = selectedComp.nominalThk || selectedComp.nominal_thickness || selectedComp.nominal_wall_thickness || selectedComp.metadata?.wall_thk || selectedComp.metadata?.nominal_thickness || selectedComp.raw?.metadata?.wall_thk || selectedComp.raw?.metadata?.nominal_thickness;
            if (compNom && compNom !== "-") {
                ntRaw = compNom;
                activeProps.nominal_thickness = compNom;
                activeProps.nominal_wall_thickness = compNom;
                activeProps.wall_thickness = compNom;
            }
        }
        const nt = (ntRaw === undefined || ntRaw === null || ntRaw === "") ? 0 : parseFloat(ntRaw);
        const safeNt = isNaN(nt) ? 0 : nt;

        const loss = safeNt - min;
        let pctLoss = 0;
        if (safeNt > 0) {
            pctLoss = (loss / safeNt) * 100;
            activeProps.nom_wt_12_percent = parseFloat((safeNt * 0.12).toFixed(3));
            activeProps.nom_wt_25_percent = parseFloat((safeNt * 0.25).toFixed(3));
        }

        activeProps.wall_thickness_loss = parseFloat(loss.toFixed(2));
        activeProps['%_wall_thickness_loss'] = parseFloat(pctLoss.toFixed(2));
      }

      // Synchronous auto-calculations for Marine Growth
      const specName = (allInspectionTypes?.find(t => t.code === activeSpec)?.name || '').toUpperCase();
      const keys = Object.keys(activeProps || {});
      const isMG = specStr.includes('MGROW') || specStr.includes('RMGI') || specStr.includes('MARINE GROWTH') || specName.includes('MARINE GROWTH') || keys.some(k => k.toLowerCase().includes('circumferential')) || keys.some(k => k.toLowerCase().replace(/[\s_]/g, '') === 'effectivethickness');
      
      if (isMG) {
        let circNum = 0;
        const circVal = activeProps.circumference || activeProps.circumferential_reading || activeProps.circumference_reading;
        if (circVal !== undefined && circVal !== null && circVal !== "") {
            circNum = parseFloat(String(circVal));
        }
        
        let odNum = 0;
        const odVal = activeProps.outer_diameter || activeProps.member_outer_diameter || activeProps.pipe_outer_diameter || selectedComp?.nominalThk;
        if (odVal !== undefined && odVal !== null && odVal !== "") {
            odNum = parseFloat(String(odVal));
        }

        let calcThk = 0;
        if (!isNaN(circNum) && circNum > 0) {
            if (!isNaN(odNum) && odNum > 0) {
                calcThk = Math.max(0, (circNum - (Math.PI * odNum)) / (2 * Math.PI));
            } else {
                calcThk = circNum / (2 * Math.PI);
            }
        }

        if (calcThk > 0) {
            activeProps.effective_thickness = parseFloat(calcThk.toFixed(1));
            activeProps.effectiveThickness = parseFloat(calcThk.toFixed(1));
        } else if (!(parseFloat(String(activeProps.effective_thickness || activeProps.effectiveThickness || 0)) > 0)) {
            const hardReadings = [
                activeProps.mgi_hard_thickness_at_12,
                activeProps.mgi_hard_thickness_at_3,
                activeProps.mgi_hard_thickness_at_6,
                activeProps.mgi_hard_thickness_at_9,
            ]
                .map((v) => parseFloat(String(v)))
                .filter((n) => !isNaN(n) && n > 0);
            if (hardReadings.length > 0) {
                const maxHard = parseFloat(Math.max(...hardReadings).toFixed(2));
                activeProps.effective_thickness = maxHard;
                activeProps.effectiveThickness = maxHard;
            }
        }
      }

      // Synchronous auto-calculation for MGI Profile threshold (if not already populated)
      if (['MGI', 'RMGI', 'DMGI', 'MGROW'].includes(specStr) && activeMGIProfile && activeMGIProfile.thresholds?.length > 0) {
          const hasExplicitMax =
              activeProps.max_allowable_thickness !== undefined &&
              activeProps.max_allowable_thickness !== null &&
              activeProps.max_allowable_thickness !== "";
          if (!hasExplicitMax) {
              const vDepthRaw =
                  activeProps.verification_depth ||
                  activeProps.elevation ||
                  activeProps.depth ||
                  (selectedComp?.lowestElev && selectedComp.lowestElev !== '-' ? selectedComp.lowestElev : selectedComp?.depth) ||
                  '0';
              const vDepthUnit = activeProps.verification_depth_unit || 'm';
              let waterDepth = Math.abs(headerData.waterDepth || 0);
              if (waterDepth === 0 && selectedComp) {
                  const lElev = Math.abs(parseFloat(String(selectedComp.lowestElev || selectedComp.depth || '0').replace(/[^\d.-]/g, '')));
                  if (!isNaN(lElev) && lElev > 0) waterDepth = lElev;
              }
              const foundThreshold = calculateInterpolatedMgiThreshold(vDepthRaw, waterDepth, activeMGIProfile.thresholds, vDepthUnit);
              if (foundThreshold !== null) {
                  const roundedThreshold = parseFloat(foundThreshold.toFixed(1));
                  activeProps.mgi_profile = `${roundedThreshold.toFixed(1)}mm`;
                  activeProps.max_allowable_thickness = roundedThreshold;
              }
          }
      }

      // Process Archived Data during Re-classification
      const newArchivedData = { ...archivedData };
      SYSTEM_RECORD_KEYS.forEach(k => delete newArchivedData[k]);
      const currentFieldNames = new Set(activeFormProps.map((p: any) => p.name).filter(Boolean));

      // Also include all resolved field names from the JSON registry as a safety net.
      // This prevents $ref resolution failures in activeFormProps from stripping valid data.
      const registryShared = (inspectionRegistry as any)?.sharedFields || {};
      const registryType = (inspectionRegistry as any)?.inspectionTypes?.find(
        (t: any) => t.code === (allInspectionTypes.find((it: any) => it.name === activeSpec || it.code === activeSpec)?.code || activeSpec)
      );
      if (registryType?.fields) {
        registryType.fields.forEach((f: any) => {
          if (f.$ref && registryShared[f.$ref]?.name) {
            currentFieldNames.add(registryShared[f.$ref].name);
          }
          if (f.name) currentFieldNames.add(f.name);
        });
        // Also add component_override fields
        if (registryType.component_overrides) {
          registryType.component_overrides.forEach((ov: any) => {
            (ov.fields || []).forEach((f: any) => {
              if (f.$ref && registryShared[f.$ref]?.name) currentFieldNames.add(registryShared[f.$ref].name);
              if (f.name) currentFieldNames.add(f.name);
            });
          });
        }
      }

      if (activeFormProps.length > 0) {
        // 1. Move orphaned activeProps to archived pool
        // Whitelist: hardcoded UI fields + any key ending with _unit (auto-set by InspectionField)
        const whitelist = new Set([
          "verification_depth", "verification_depth_unit",
          "inspection_date", "inspection_time", "tape_count_no",
          "incomplete_reason", "has_anomaly",
          "flow_direction", "insp_mode", "inspection_direction", "inspection_location",
          "tape_id", "tape_no", "chapter_no", "dive_id", "dive_no", "deployment_no", "dive_job_id", "rov_job_id",
          "counter", "fp_kp", "kp", "kilometer_post", "elevation", "depth", "water_depth", "northing", "easting", "rov_heading", "heading", "pitch", "roll", "altitude",
          "cp_reading", "cp_rdg", "cp", "cp_gradient", "cp_fg_rdg", "cp_fg", "gradient", "anode_cp", "member_cp",
          "nominal_thickness", "nominal_wall_thickness", "wall_thickness", "nom_wt",
          "avg_reading", "min_reading", "max_reading", "nom_wt_12_percent", "nom_wt_25_percent",
          "wall_thickness_loss", "%_wall_thickness_loss", "effective_thickness", "effectiveThickness",
          "mgi_profile", "max_allowable_thickness", "ut_readings_additional", "cp_rdg_additional", "cp_readings_additional"
        ]);

        Object.keys(activeProps).forEach((key) => {
          if (key.startsWith("_")) return; // Ignore metadata
          if (/^\d+$/.test(key)) { delete activeProps[key]; return; } // Remove numeric-index garbage keys
          if (key.endsWith("_unit")) return; // Always keep unit fields
          if (!currentFieldNames.has(key) && !whitelist.has(key)) {
            newArchivedData[key] = activeProps[key];
            delete activeProps[key];
          }
        });

        // 2. Restore any previously archived fields if they are now back in scope
        currentFieldNames.forEach((name: string) => {
          if (newArchivedData[name] !== undefined) {
            if (activeProps[name] === undefined || activeProps[name] === "") {
              activeProps[name] = newArchivedData[name];
            }
            delete newArchivedData[name];
          }
        });
      }

      const payload: any = {
        company_id: activeCompanyId,
        structure_id: parseInt(structureId || "0"),
        component_id: (isPipeline || headerData.structureType === "pipeline")
          ? ((selectedComp?.id && selectedComp.id !== 999999) ? selectedComp.id : parseInt(structureId || "0"))
          : selectedComp.id,
        component_type: (isPipeline || headerData.structureType === "pipeline")
          ? "PP"
          : (selectedComp.raw?.code || selectedComp.raw?.metadata?.comp_type || selectedComp.raw?.metadata?.type || null),
        jobpack_id: jobPackId ? parseInt(jobPackId) : null,
        sow_report_no: headerData.sowReportNo || null,
        inspection_type_id: (isPipeline || headerData.structureType === "pipeline" || (activeSpec || "").toUpperCase() === "NAVIG")
          ? (it?.id && it.id !== 1 ? it.id : 30)
          : (it?.id || null),
        inspection_type_code: it?.code || activeSpec,
        inspection_date:
          activeProps.inspection_date && activeProps.inspection_date !== "--"
            ? String(activeProps.inspection_date)
            : format(new Date(), "yyyy-MM-dd"),
        inspection_time: (() => {
          const t = activeProps.inspection_time;
          if (t && t !== "--") {
            if (!isValidTimeFormat(String(t))) {
              toast.error("Invalid Inspection Time format. Please use HH:mm:ss");
              throw new Error("Invalid Time Format");
            }
            return String(t);
          }
          return format(new Date(), "HH:mm:ss");
        })(),
        description: recordNotes,
        status: (isIncomplete || findingType === "Incomplete") ? "INCOMPLETE" : "COMPLETED",
        has_anomaly: findingType === "Anomaly" || findingType === "Finding",
        tape_id: (activeProps.tape_id !== undefined && activeProps.tape_id !== null && activeProps.tape_id !== "")
          ? Number(activeProps.tape_id)
          : (tId ? Number(tId) : (isEditing ? (originalRecordContext?.tape_id ?? originalRecordContext?.raw?.tape_id ?? null) : null)),
        tape_count_no: (() => {
          const typedVal =
            activeProps.tape_count_no !== undefined &&
            activeProps.tape_count_no !== "--" &&
            activeProps.tape_count_no !== null &&
            activeProps.tape_count_no !== ""
              ? parseTimecode(String(activeProps.tape_count_no))
              : null;

          if (manualOverride && typedVal === null) {
            if (vidTimer > 0) {
              // Fallback to active timer if manual entry is empty
            } else {
              toast.error("Manual Entry Mode: You must enter a valid Counter value (HH:mm:ss)");
              throw new Error("Missing counter value in manual mode");
            }
          }

          if (
            activeProps.tape_count_no &&
            activeProps.tape_count_no !== "--" &&
            !isValidTimeFormat(String(activeProps.tape_count_no))
          ) {
            toast.error("Invalid Counter format. Please use HH:mm:ss");
            throw new Error("Invalid Counter Format");
          }

          return typedVal !== null ? typedVal : vidTimer;
        })(),
        elevation: (() => {
          const p = activeProps.verification_depth || activeProps.elevation;
          if (p && p !== "--") {
            const val = parseFloat(String(p).replace(/[^\d.-]/g, ""));
            if (!isNaN(val)) return val;
          }
          return selectedComp?.lowestElev && selectedComp?.lowestElev !== "-"
            ? parseFloat(selectedComp.lowestElev)
            : 0;
        })(),
        fp_kp: (() => {
          const val = activeProps.fp_kp ?? activeProps.kp ?? (headerData as any)?.kp;
          return (val !== undefined && val !== "--" && val !== null && val !== "") ? String(val) : null;
        })(),
        inspection_data: {
          ...activeProps,
          _meta_timecode: formatTime(
            Number(
              activeProps.tape_count_no !== undefined &&
                activeProps.tape_count_no !== "--" &&
                activeProps.tape_count_no !== ""
                ? parseTimecode(String(activeProps.tape_count_no))
                : vidTimer
            )
          ),
          _meta_status: (findingType === "Anomaly" || findingType === "Finding")
            ? findingType
            : ((isIncomplete || findingType === "Incomplete") ? "Incomplete" : "Complete"),
          _mgi_profile_id: activeMGIProfile?.id || null,
          incomplete_reason: (isIncomplete || findingType === "Incomplete") ? incompleteReason : null,
          chapter_no: (() => {
            if (activeProps.chapter_no !== undefined && activeProps.chapter_no !== null && activeProps.chapter_no !== "") {
              return Number(activeProps.chapter_no);
            }
            const chosenTid = activeProps.tape_id || tId;
            if (chosenTid) {
              const matchedTape = jobTapes?.find((t: any) => String(t.tape_id) === String(chosenTid));
              if (matchedTape?.chapter_no) return Number(matchedTape.chapter_no);
            }
            if (isEditing) {
              return originalRecordContext?.chapter_no !== undefined 
                ? originalRecordContext.chapter_no 
                : (originalRecordContext?.raw?.inspection_data?.chapter_no 
                    ? originalRecordContext.raw.inspection_data.chapter_no 
                    : (originalRecordContext?.raw?.inspection_data?.chapter 
                        ? originalRecordContext.raw.inspection_data.chapter 
                        : 1));
            }
            return activeChapter ? Number(activeChapter) : 1;
          })(),
        },
        archived_data: newArchivedData,
      };

      // Set job assignment: if user explicitly selected dive_job_id / rov_job_id in activeProps, use it;
      // or if selected tape belongs to a specific dive/deployment, sync to that deployment
      const explicitDepId = (activeProps.dive_job_id || activeProps.rov_job_id) ? Number(activeProps.dive_job_id || activeProps.rov_job_id) : null;
      const chosenTid = payload.tape_id || tId;
      const matchedTapeForJob = chosenTid ? jobTapes?.find((t: any) => String(t.tape_id) === String(chosenTid)) : null;
      const tapeDepId = (matchedTapeForJob?.dive_job_id || matchedTapeForJob?.rov_job_id || matchedTapeForJob?.raw?.dive_job_id || matchedTapeForJob?.raw?.rov_job_id) 
        ? Number(matchedTapeForJob.dive_job_id || matchedTapeForJob.rov_job_id || matchedTapeForJob.raw?.dive_job_id || matchedTapeForJob.raw?.rov_job_id) 
        : null;

      const targetDepId = explicitDepId || tapeDepId;

      if (targetDepId) {
        if (inspMethod === "DIVING") {
          payload.dive_job_id = targetDepId;
          payload.rov_job_id = null;
        } else {
          payload.rov_job_id = targetDepId;
          payload.dive_job_id = null;
        }
      } else if (isEditing) {
        if (originalRecordContext?.dive_job_id !== undefined || originalRecordContext?.raw?.dive_job_id !== undefined) {
          payload.dive_job_id = originalRecordContext?.dive_job_id ?? originalRecordContext?.raw?.dive_job_id;
        }
        if (originalRecordContext?.rov_job_id !== undefined || originalRecordContext?.raw?.rov_job_id !== undefined) {
          payload.rov_job_id = originalRecordContext?.rov_job_id ?? originalRecordContext?.raw?.rov_job_id;
        }
        if (!payload.dive_job_id && !payload.rov_job_id && activeDep?.id) {
          payload[inspMethod === "DIVING" ? "dive_job_id" : "rov_job_id"] = activeDep.id;
        }
      } else {
        payload[inspMethod === "DIVING" ? "dive_job_id" : "rov_job_id"] = activeDep.id;
      }

      // Tape Counter Validation logic (Live Create Mode only)
      if (!isEditing && tId && payload.tape_count_no !== undefined && !manualOverride) {
        const count = Number(payload.tape_count_no);

        // Fetch ALL events for this tape to find valid recording segments
        const { data: tapeSessions } = await supabase
          .from("insp_video_logs")
          .select("event_type, tape_counter_start")
          .eq("tape_id", tId)
          .order("event_time", { ascending: true });

        if (tapeSessions && tapeSessions.length > 0) {
          let isValidRange = false;
          let lastStart: number | null = null;

          for (const s of tapeSessions) {
            if (s.event_type === "NEW_LOG_START" || s.event_type === "RESUME") {
              lastStart = s.tape_counter_start || 0;
            } else if (s.event_type === "PAUSE" || s.event_type === "END") {
              if (
                lastStart !== null &&
                count >= lastStart &&
                count <= (s.tape_counter_start || 0)
              ) {
                isValidRange = true;
                break;
              }
              lastStart = null;
            }
          }

          // If currently recording (last event was start/resume), check against the current vidTimer
          if (!isValidRange && lastStart !== null && count >= lastStart && count <= vidTimer) {
            isValidRange = true;
          }

          if (!isValidRange) {
            toast.error(
              `Invalid Tape Counter: ${count} is outside the recorded segments for this tape. Choose a value between recorded START and STOP/PAUSE events.`
            );
            setIsCommitting(false);
            return;
          }
        }
      }

      // Set metadata based on operation type
      if (editingRecordId) {
        payload.insp_id = editingRecordId;
        payload.md_user = user?.id || "system";
        payload.md_date = new Date().toISOString();
      } else {
        payload.cr_user = user?.id || "system";
        payload.cr_date = new Date().toISOString();
      }

      // Commit Calibration/Required Record if needed
      if (requiredSpec && Object.keys(requiredProps).length > 0) {
        const reqPayload: any = {
          company_id: activeCompanyId,
          [inspMethod === "DIVING" ? "dive_job_id" : "rov_job_id"]: activeDep.id,
          structure_id: parseInt(structureId || "0"),
          component_id: selectedComp.id,
          component_type:
            selectedComp.raw?.code ||
            selectedComp.raw?.metadata?.comp_type ||
            selectedComp.raw?.metadata?.type ||
            null,
          jobpack_id: jobPackId ? parseInt(jobPackId) : null,
          sow_report_no: headerData.sowReportNo || null,
          inspection_type_id: requiredSpec.id,
          inspection_type_code: requiredSpec.code,
          inspection_date: payload.inspection_date,
          inspection_time: payload.inspection_time,
          status: "COMPLETED",
          has_anomaly: false,
          tape_id: tId,
          tape_count_no: payload.tape_count_no,
          elevation: payload.elevation,
          fp_kp: payload.fp_kp,
          inspection_data: {
            ...requiredProps,
            _meta_timecode: formatTime(vidTimer),
            _is_calibration: true,
          },
        };

        if (requiredRecordId) {
          reqPayload.md_user = user?.id || "system";
          reqPayload.md_date = new Date().toISOString();
          await supabase.from("insp_records").update(reqPayload).eq("insp_id", requiredRecordId);
        } else {
          reqPayload.cr_user = user?.id || "system";
          reqPayload.cr_date = new Date().toISOString();
          const { data: newReqData } = await supabase
            .from("insp_records")
            .insert(reqPayload)
            .select("insp_id")
            .single();
          if (newReqData) setRequiredRecordId(newReqData.insp_id);
        }
      }

      // anomaly_details is handled separately in the insp_anomalies table

      const { data: opData, error: opError } = await (editingRecordId
        ? supabase
            .from("insp_records")
            .update(payload)
            .eq("insp_id", editingRecordId)
            .select("*")
            .single()
        : supabase.from("insp_records").insert(payload).select("*").single());

      if (opError) throw opError;

      // ─── ANODE REPLACEMENT ARCHIVING & WRONG-QID ROLLBACK/REASSIGNMENT ───
      try {
        const savedTypeCode = String(it?.code || activeSpec || payload.inspection_type_code || "").toUpperCase();
        const isAnmain = savedTypeCode === "ANMAIN" || savedTypeCode === "ANODE_MAINT";
        const wasAnmain = Boolean(
          editingRecordId &&
            originalRecordContext &&
            ["ANMAIN", "ANODE_MAINT"].includes(String(originalRecordContext.inspection_type_code || "").toUpperCase())
        );
        const compChanged = Boolean(
          editingRecordId &&
            originalRecordContext?.component_id &&
            Number(originalRecordContext.component_id) !== Number(selectedComp.id)
        );
        const isAnodeComp =
          String(selectedComp?.code || selectedComp?.type || payload.component_type || "").toUpperCase() === "AN";
        const repVal = payload.inspection_data?.replaced;
        const isReplaced =
          repVal === true ||
          repVal === "true" ||
          repVal === "1" ||
          repVal === 1 ||
          String(repVal || "").toLowerCase() === "yes" ||
          String(repVal || "").toLowerCase() === "replaced";
        const clientTime = getClientTimePayload();
        const replacedDate =
          payload.inspection_data?.installed_date ||
          payload.inspection_date ||
          clientTime.clientLocalDate;
        const newAnodeSpec = {
          anode_type: payload.inspection_data?.anode_type ?? null,
          position: payload.inspection_data?.position ?? null,
          fitting: payload.inspection_data?.fitting ?? null,
          installed_date: payload.inspection_data?.installed_date ?? null,
          material_alloy: payload.inspection_data?.material_alloy ?? null,
          installed_type: payload.inspection_data?.installed_type ?? null,
          life: payload.inspection_data?.life ?? null,
        };

        if (compChanged && (wasAnmain || isAnmain)) {
          // Wrong-QID Reassignment: atomically rollback old QID spec & readings,
          // transfer linked logs/AI analysis (attachments & anomalies follow insp_id),
          // and archive/update new QID spec.
          const reassignRes = await fetch("/api/structure-components/anode-reassign", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              inspId: opData.insp_id,
              oldComponentId: originalRecordContext.component_id,
              newComponentId: selectedComp.id,
              newSpec: newAnodeSpec,
              replaced: isAnmain && isReplaced && isAnodeComp,
              replacedDate,
              jobpackId: jobPackId || payload.jobpack_id || null,
              remarks: payload.description || null,
              ...clientTime,
            }),
          });
          if (!reassignRes.ok) {
            const errJson = await reassignRes.json().catch(() => ({}));
            toast.error(errJson?.error || "Warning: Anode QID rollback/reassignment failed.");
          } else {
            toast.success("Wrong QID rolled back cleanly and new Anode QID updated.");
          }
        } else if (isAnmain && isAnodeComp) {
          if (isReplaced) {
            const repRes = await fetch(
              `/api/structure-components/item/${selectedComp.id}/anode-history`,
              {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  source: "ANMAIN",
                  inspId: opData.insp_id,
                  jobpackId: jobPackId || payload.jobpack_id || null,
                  replacedDate,
                  newSpec: newAnodeSpec,
                  remarks: payload.description || null,
                  ...clientTime,
                }),
              }
            );
            if (!repRes.ok) {
              const errJson = await repRes.json().catch(() => ({}));
              toast.error(errJson?.error || "Warning: Failed to archive previous anode spec.");
            } else {
              const repJson = await repRes.json().catch(() => ({}));
              const genNo = repJson?.data?.generation_no;
              toast.success(
                repJson?.data?.updated_existing
                  ? "Anode replacement specification updated."
                  : `Previous anode spec archived (Gen #${genNo || ""}) and current spec updated.`
              );
            }
          } else if (editingRecordId) {
            // If Replaced was toggled off on an existing ANMAIN record, rollback if it had archived a spec
            await fetch(
              `/api/structure-components/item/${selectedComp.id}/anode-history?inspId=${opData.insp_id}&clientTimestamp=${encodeURIComponent(clientTime.clientTimestamp)}`,
              { method: "DELETE" }
            );
          }
        } else if (!editingRecordId && isAnodeComp && payload.inspection_date) {
          // For backdated non-ANMAIN inspections on an AN component, tag with matching historical anode if applicable
          const { data: resolvedHistId } = await (supabase as any).rpc(
            "fn_resolve_anode_history_for_date",
            {
              p_component_id: selectedComp.id,
              p_inspection_date: String(payload.inspection_date).slice(0, 10),
            }
          );
          if (resolvedHistId) {
            await (supabase as any)
              .from("insp_records")
              .update({ anode_history_id: resolvedHistId })
              .eq("insp_id", opData.insp_id);
          }
        }
      } catch (anodeSyncErr) {
        console.error("Anode history synchronization error:", anodeSyncErr);
      }

      const newStatus = (isIncomplete || findingType === "Incomplete") ? "incomplete" : "completed";

      // Robust SOW Status Synchronization
      if (sowId || (jobPackId && structureId)) {
        // 1. Sync the CURRENT component/task with elevation support
        await syncSowStatus(
          selectedComp.id,
          it?.code || activeSpec,
          payload.elevation,
          payload.status
        );

        // 2. Sync the ORIGINAL component/task if it was changed (Rollback)
        if (editingRecordId && originalRecordContext) {
          const compChanged = originalRecordContext.component_id !== selectedComp.id;
          const taskChanged =
            originalRecordContext.inspection_type_code !== (it?.code || activeSpec);

          if (compChanged || taskChanged) {
            await syncSowStatus(
              originalRecordContext.component_id,
              originalRecordContext.inspection_type_code
            );
          }
        }
      }

      if (findingType === "Anomaly" || findingType === "Finding") {
        const isAnomaly = findingType === "Anomaly";
        const category = isAnomaly ? "ANOMALY" : "FINDING";
        const prefix = isAnomaly ? "A" : "F";
        const parsedStructId = parseInt(structureId || "0");
        const parsedJpId = parseInt(jobPackId || "0");

        const { data: existingAnomaly } = await supabase
          .from("insp_anomalies")
          .select("anomaly_id, anomaly_ref_no, sequence_no")
          .eq("inspection_id", opData.insp_id)
          .maybeSingle();

        // Fetch existing anomalies/findings in the same scope to enforce uniqueness
        // and auto-correct duplicates when multiple users save simultaneously.
        const fetchScopeAnomalies = async () => {
          let q = supabase
            .from("insp_anomalies")
            .select(
              "anomaly_id, inspection_id, sequence_no, anomaly_ref_no, record_category, insp_records!inner(structure_id, jobpack_id, sow_report_no)"
            )
            .eq("insp_records.structure_id", parsedStructId)
            .eq("insp_records.jobpack_id", parsedJpId);
          if (headerData.sowReportNo) {
            q = q.eq("insp_records.sow_report_no", headerData.sowReportNo);
          }
          const { data } = await q;
          return data || [];
        };

        const scopeAnoms = await fetchScopeAnomalies();
        let finalSeq = existingAnomaly?.sequence_no || 0;
        let wasAutoCorrected = false;

        if (!existingAnomaly) {
          const resolved = resolveUniqueAnomalyRef({
            existingRows: scopeAnoms,
            preferredRef: anomalyData.referenceNo,
            category,
            year: new Date().getFullYear(),
            structureLabel: headerData.platformName,
            isRectified: Boolean(anomalyData.rectify),
            excludeInspectionId: opData.insp_id,
          });
          autoRefNo = resolved.referenceNo;
          finalSeq = resolved.sequenceNo;
          wasAutoCorrected = resolved.autoCorrected;
        } else {
          const existingClean = stripRefSpaces(existingAnomaly.anomaly_ref_no);
          const preferredClean = stripRefSpaces(anomalyData.referenceNo);
          let candidateRef = preferredClean;

          if (!candidateRef) {
            const baseRef = existingClean.replace(/[AR]$/i, "");
            candidateRef = anomalyData.rectify ? `${baseRef}R` : `${baseRef}A`;
          }

          const resolved = resolveUniqueAnomalyRef({
            existingRows: scopeAnoms,
            preferredRef: candidateRef,
            category,
            year: new Date().getFullYear(),
            structureLabel: headerData.platformName,
            isRectified: Boolean(anomalyData.rectify),
            excludeAnomalyId: existingAnomaly.anomaly_id,
            excludeInspectionId: opData.insp_id,
          });
          autoRefNo = resolved.referenceNo;
          finalSeq = resolved.sequenceNo;
          wasAutoCorrected = resolved.autoCorrected;
        }

        // Always sync the canonical space-free reference back to state
        if (autoRefNo !== anomalyData.referenceNo) {
          setAnomalyData((prev) => ({ ...prev, referenceNo: autoRefNo }));
        }

        const anomalyPayload: any = {
          inspection_id: opData.insp_id,
          defect_type_code: anomalyData.defectCode,
          priority_code: anomalyData.priority,
          defect_category_code: anomalyData.defectType,
          status: anomalyData.rectify ? "CLOSED" : "OPEN",
          defect_description: anomalyData.description,
          recommended_action: anomalyData.recommendedAction,
          rectified_date: anomalyData.rectify
            ? anomalyData.rectifiedDate || format(new Date(), "yyyy-MM-dd")
            : null,
          rectified_remarks: anomalyData.rectify ? anomalyData.rectifiedRemarks : null,
          severity: (anomalyData.severity || "MINOR").toUpperCase(),
          anomaly_ref_no: autoRefNo,
          sequence_no: finalSeq,
          record_category: category,
        };

        let anomalyErr: any = null;
        let savedAnomalyId: number | null = existingAnomaly?.anomaly_id || null;

        if (existingAnomaly) {
          const { error } = await supabase
            .from("insp_anomalies")
            .update(anomalyPayload)
            .eq("anomaly_id", existingAnomaly.anomaly_id);
          anomalyErr = error;
        } else {
          const { data: insertedRow, error } = await supabase
            .from("insp_anomalies")
            .insert(anomalyPayload)
            .select("anomaly_id")
            .single();
          anomalyErr = error;
          savedAnomalyId = insertedRow?.anomaly_id || null;

          // Post-insert conflict check: if two users inserted the exact same
          // reference number simultaneously, the higher anomaly_id auto-corrects itself.
          if (!anomalyErr && savedAnomalyId) {
            const latestScope = await fetchScopeAnomalies();
            const targetKey = normalizeBaseRefKey(autoRefNo);
            const colliding = latestScope
              .filter(
                (r: any) =>
                  targetKey && normalizeBaseRefKey(r.anomaly_ref_no) === targetKey
              )
              .sort((a: any, b: any) => Number(a.anomaly_id) - Number(b.anomaly_id));

            if (colliding.length > 1 && Number(colliding[0].anomaly_id) !== Number(savedAnomalyId)) {
              const reassigned = resolveUniqueAnomalyRef({
                existingRows: latestScope,
                preferredRef: "",
                category,
                year: new Date().getFullYear(),
                structureLabel: headerData.platformName,
                isRectified: Boolean(anomalyData.rectify),
                excludeAnomalyId: savedAnomalyId,
              });
              const { error: fixErr } = await supabase
                .from("insp_anomalies")
                .update({
                  anomaly_ref_no: reassigned.referenceNo,
                  sequence_no: reassigned.sequenceNo,
                })
                .eq("anomaly_id", savedAnomalyId);

              if (!fixErr) {
                autoRefNo = reassigned.referenceNo;
                finalSeq = reassigned.sequenceNo;
                wasAutoCorrected = true;
                setAnomalyData((prev) => ({ ...prev, referenceNo: autoRefNo }));
              }
            }
          }
        }

        if (anomalyErr) {
          console.error("Anomaly Save Error:", anomalyErr);
          toast.error(
            `Warning: Inspection saved, but failed to link ${category}! (${anomalyErr.message || "Check DB schema"})`,
            { duration: 6000 }
          );
        } else {
          if (wasAutoCorrected) {
            toast.info(
              `${category} reference no. auto-corrected to "${autoRefNo}" to prevent duplicate.`
            );
          }
          toast.success(`Record and ${category} saved successfully!`);

          // Invalidate React Query cache for SOW and Events
          queryClient.invalidateQueries({ queryKey: ["sow-data"] });
          queryClient.invalidateQueries({ queryKey: ["inspection-events"] });
        }
      } else {
        // If it was an anomaly/finding but now changed to Complete/Incomplete, remove the record
        await supabase.from("insp_anomalies").delete().eq("inspection_id", opData.insp_id);
      }

      const finalInspDate = payload.inspection_date || format(new Date(), "yyyy-MM-dd");
      const finalInspTime = payload.inspection_time || format(new Date(), "HH:mm:ss");
      const finalEventTimeUtc = combineLocalDateAndTimeToUtcIso(finalInspDate, finalInspTime);
      const finalCounterSecs = payload.tape_count_no != null ? Number(payload.tape_count_no) : vidTimer;
      const finalTimecodeStr = formatTime(finalCounterSecs);

      const finalTapeId = payload.tape_id || tId;
      if (finalTapeId) {
        if (editingRecordId) {
          const { data: updatedLogs } = await supabase
            .from("insp_video_logs")
            .update({
              timecode_start: finalTimecodeStr,
              tape_counter_start: finalCounterSecs,
              event_time: finalEventTimeUtc,
              tape_id: finalTapeId,
            })
            .eq("inspection_id", editingRecordId)
            .select("video_log_id");

          if ((!updatedLogs || updatedLogs.length === 0) && (vidState === "RECORDING" || payload.tape_id)) {
            await supabase.from("insp_video_logs").insert({
              inspection_id: editingRecordId,
              event_type: `${it?.name || activeSpec} - ${selectedComp.q_id || selectedComp.name}`,
              event_time: finalEventTimeUtc,
              timecode_start: finalTimecodeStr,
              tape_counter_start: finalCounterSecs,
              tape_id: finalTapeId,
              company_id: activeCompanyId || null,
            });
          }
        } else {
          await supabase.from("insp_video_logs").insert({
            inspection_id: opData.insp_id,
            event_type: `${it?.name || activeSpec} - ${selectedComp.q_id || selectedComp.name}`,
            event_time: finalEventTimeUtc,
            timecode_start: finalTimecodeStr,
            tape_counter_start: finalCounterSecs,
            tape_id: finalTapeId,
            company_id: activeCompanyId || null,
          });
        }
      }

      // Prepare data for background processing
      const attachmentsToProcess = [...pendingAttachments];
      const idsToDelete = [...deletedAttachmentIds];
      const finalAutoRefNo = autoRefNo;
      const finalInspId = opData.insp_id;

      // Clear local state and reset form IMMEDIATELY to free up the UI
      setPendingAttachments([]);
      setDeletedAttachmentIds([]);

      const isEditSession = Boolean(editingRecordId);

      // Optimistic UI update: refresh task status on component list & scope cards
      const taskCode = String(it?.code || activeSpec || "").trim().toUpperCase();
      const uiStatus = findingType === "Anomaly" ? "anomaly" : ((isIncomplete || findingType === "Incomplete") ? "incomplete" : "completed");

      const updateCompTaskStatuses = (comp: any) => {
        const existingStatuses: any[] = comp.taskStatuses || [];
        const hasTask = existingStatuses.some(
          (ts: any) => String(ts.code || "").trim().toUpperCase() === taskCode
        );

        let updatedStatuses: any[];
        if (hasTask) {
          updatedStatuses = existingStatuses.map((ts: any) => {
            if (String(ts.code || "").trim().toUpperCase() === taskCode) {
              const prevCount = Number(ts.count || ts.recordCount || 0);
              const nextCount = isEditSession ? (prevCount > 0 ? prevCount : 1) : prevCount + 1;
              return { ...ts, status: uiStatus, count: nextCount, recordCount: nextCount };
            }
            return ts;
          });
        } else {
          updatedStatuses = [
            ...existingStatuses,
            { code: it?.code || activeSpec, status: uiStatus, count: 1, recordCount: 1 },
          ];
        }

        const existingTasks: string[] = comp.tasks || [];
        const taskCodeToPush = it?.code || activeSpec;
        const updatedTasks = existingTasks.includes(taskCodeToPush)
          ? existingTasks
          : [...existingTasks, taskCodeToPush];

        return {
          ...comp,
          tasks: updatedTasks,
          taskStatuses: updatedStatuses,
        };
      };

      // 1. Update selectedComp immediately
      setSelectedComp((prev: any) => (prev ? updateCompTaskStatuses(prev) : prev));

      // 2. Update componentsSow: if already in SOW, update it; if in Non-SOW, promote it to SOW!
      setComponentsSow((prev: any[]) => {
        const compList = prev || [];
        const existsInSow = compList.some((c: any) => c.id === selectedComp.id);
        if (existsInSow) {
          return compList.map((c: any) => (c.id === selectedComp.id ? updateCompTaskStatuses(c) : c));
        } else {
          return [...compList, updateCompTaskStatuses(selectedComp)];
        }
      });

      // 3. Remove from componentsNonSow if it was promoted
      setComponentsNonSow((prev: any[]) => (prev || []).filter((c: any) => c.id !== selectedComp.id));

      // 4. Update allComps
      setAllComps((prev: any[]) => (prev || []).map((c: any) => (c.id === selectedComp.id ? updateCompTaskStatuses(c) : c)));

      if (isEditSession) {
        toast.success("Inspection record updated successfully!");
        setAnomalyData((prev: any) => ({ ...prev, referenceNo: finalAutoRefNo }));
        setPrevRefNo(finalAutoRefNo);
        setIsCommitting(false);
        setIsFormModified(false);

        // Immediate optimistic synchronization for Captured Events and Video Log lists
        const resolvedTape = jobTapes?.find((t: any) => String(t.tape_id) === String(payload.tape_id));
        const resolvedDep = deployments?.find((d: any) => String(d.id) === String(payload.dive_job_id || payload.rov_job_id));
        const rTapeNo = resolvedTape?.tape_no || dynamicProps?.tape_no;
        const rChapterNo = payload.inspection_data?.chapter_no;
        const rDiveNo = resolvedDep?.jobNo || dynamicProps?.dive_no;

        const updateRecordObject = (r: any) => {
          if (r.insp_id === editingRecordId) {
            return {
              ...r,
              ...payload,
              tape_id: payload.tape_id,
              chapter_no: rChapterNo,
              tape_no: rTapeNo || r.tape_no,
              dive_no: rDiveNo || r.dive_no,
              deployment_no: rDiveNo || r.deployment_no,
              insp_video_tapes: resolvedTape
                ? { tape_no: resolvedTape.tape_no, chapter_no: rChapterNo || resolvedTape.chapter_no }
                : (rTapeNo ? { tape_no: rTapeNo, chapter_no: rChapterNo } : r.insp_video_tapes),
              insp_dive_jobs: (inspMethod === "DIVING" && resolvedDep)
                ? { job_no: resolvedDep.jobNo, name: resolvedDep.name }
                : (rDiveNo && inspMethod === "DIVING" ? { job_no: rDiveNo, name: "" } : r.insp_dive_jobs),
              insp_rov_jobs: (inspMethod !== "DIVING" && resolvedDep)
                ? { job_no: resolvedDep.jobNo, name: resolvedDep.name }
                : (rDiveNo && inspMethod !== "DIVING" ? { job_no: rDiveNo, name: "" } : r.insp_rov_jobs),
            };
          }
          return r;
        };

        setCurrentRecords((prev: any[]) => (prev || []).map(updateRecordObject));
        setAllWorkspaceRecords((prev: any[]) => (prev || []).map(updateRecordObject));

        setVideoEvents((prev: any[]) =>
          (prev || []).map((ev: any) => {
            if (ev.realId === editingRecordId || ev.inspectionId === editingRecordId || ev.id === `insp_${editingRecordId}`) {
              return {
                ...ev,
                tape_id: payload.tape_id,
                tapeNo: rTapeNo || ev.tapeNo,
                chapterNo: rChapterNo != null ? String(rChapterNo) : ev.chapterNo,
                diveNo: rDiveNo || ev.diveNo,
                time: finalTimecodeStr,
                tape_counter_start: finalCounterSecs,
                rawRecord: updateRecordObject(ev.rawRecord || {}),
              };
            }
            return ev;
          })
        );

        setOriginalRecordContext((prev: any) => ({
          ...prev,
          component_id: selectedComp.id,
          inspection_type_code: it?.code || activeSpec || prev?.inspection_type_code,
          dive_job_id: payload.dive_job_id,
          rov_job_id: payload.rov_job_id,
          tape_id: payload.tape_id,
          dive_no: rDiveNo || prev?.dive_no,
          deployment_no: rDiveNo || prev?.deployment_no,
          tape_no: rTapeNo || prev?.tape_no,
          chapter_no: rChapterNo || prev?.chapter_no,
          raw: {
            ...(prev?.raw || {}),
            ...payload,
            insp_video_tapes: resolvedTape || prev?.raw?.insp_video_tapes,
            insp_dive_jobs: resolvedDep?.raw || prev?.raw?.insp_dive_jobs,
            insp_rov_jobs: resolvedDep?.raw || prev?.raw?.insp_rov_jobs,
          }
        }));
      } else {
        toast.success("Inspection record saved successfully!");

        // Optimistically add the new record to currentRecords and allWorkspaceRecords
        if (opData) {
          const resolvedTape = jobTapes?.find((t: any) => String(t.tape_id) === String(payload.tape_id));
          const resolvedDep = deployments?.find((d: any) => String(d.id) === String(payload.dive_job_id || payload.rov_job_id));
          const rTapeNo = resolvedTape?.tape_no || dynamicProps?.tape_no;
          const rChapterNo = payload.inspection_data?.chapter_no;
          const rDiveNo = resolvedDep?.jobNo || dynamicProps?.dive_no;

          const newRecObj = {
            ...opData,
            ...payload,
            insp_id: opData.insp_id,
            component_id: selectedComp.id,
            component_qid: selectedComp.q_id || selectedComp.name,
            inspection_type_code: taskCode,
            status: payload.status || ((isIncomplete || findingType === "Incomplete") ? "INCOMPLETE" : "COMPLETED"),
            has_anomaly: findingType === "Anomaly" || findingType === "Finding",
            tape_no: rTapeNo,
            chapter_no: rChapterNo,
            dive_no: rDiveNo,
            deployment_no: rDiveNo,
            insp_video_tapes: resolvedTape ? { tape_no: resolvedTape.tape_no, chapter_no: rChapterNo } : undefined,
            insp_dive_jobs: (inspMethod === "DIVING" && resolvedDep) ? { job_no: resolvedDep.jobNo, name: resolvedDep.name } : undefined,
            insp_rov_jobs: (inspMethod !== "DIVING" && resolvedDep) ? { job_no: resolvedDep.jobNo, name: resolvedDep.name } : undefined,
          };

          setCurrentRecords((prev: any[]) => [newRecObj, ...(prev || [])]);
          setAllWorkspaceRecords((prev: any[]) => [newRecObj, ...(prev || [])]);
        }

        resetForm();
      }

      // Define background process
      const processAttachments = async () => {
        if (attachmentsToProcess.length === 0 && idsToDelete.length === 0) return;

        const bgToastId = toast.loading(
          `Processing ${attachmentsToProcess.length} attachments in background...`
        );

        try {
          // 1. Handle Deleted Existing Attachments
          if (idsToDelete.length > 0) {
            console.log("[BG] Cleaning up deleted attachments:", idsToDelete);
            for (const delId of idsToDelete) {
              try {
                const response = await fetch(`/api/attachment?id=${delId}`, {
                  method: "DELETE",
                });
                if (!response.ok) console.error(`[BG] Failed to delete attachment ${delId}`);
              } catch (err) {
                console.error("[BG] Error calling DELETE /api/attachment:", err);
              }
            }
          }

          // 2. Process Pending Attachments
          if (attachmentsToProcess.length > 0) {
            console.log("[BG] Processing attachments for insp_id:", finalInspId);
            for (let i = 0; i < attachmentsToProcess.length; i++) {
              const att = attachmentsToProcess[i];
              const sortOrder = (att as any).sort_order !== undefined ? Number((att as any).sort_order) : (att.meta?.sort_order !== undefined ? Number(att.meta.sort_order) : i);
              try {
                if (att.isExisting) {
                  // If the attachment file itself was visually edited or replaced, upload the updated file
                  if ((att.isEdited || att.isReplaced) && att.file) {
                    try {
                      const putFormData = new FormData();
                      putFormData.append("id", String(att.id));
                      putFormData.append("file", att.file);
                      if (att.path) putFormData.append("filePath", att.path);
                      putFormData.append("title", att.title || att.name);
                      putFormData.append("description", att.description || "");
                      putFormData.append("sort_order", String(sortOrder));

                      const putRes = await fetch("/api/attachment", {
                        method: "PUT",
                        body: putFormData,
                      });
                      if (!putRes.ok) {
                        const errData = await putRes.json().catch(() => ({}));
                        console.error(`[BG] Failed to update file for attachment ${att.id}:`, errData.error);
                      }
                    } catch (putErr) {
                      console.error(`[BG] PUT /api/attachment exception for ${att.id}:`, putErr);
                    }
                  }

                  // Metadata update (title, description, sort order) - never re-uploads files
                  await fetch("/api/attachment", {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      id: att.id,
                      title: att.title || att.name,
                      name: att.title || att.name,
                      description: att.description,
                      sort_order: sortOrder,
                    }),
                  });
                  continue;
                }

                let finalTitle = att.title || att.name;
                if (
                  finalAutoRefNo &&
                  (finalTitle.includes("Draft") || finalTitle.includes("Pending"))
                ) {
                  finalTitle = finalTitle
                    .replace("Draft", finalAutoRefNo)
                    .replace("Pending", finalAutoRefNo);
                }

                if (!att.file) {
                  console.warn("[BG] Skipping upload: No file blob for", att.name);
                  continue;
                }

                const formData = new FormData();
                formData.append("file", att.file);
                formData.append("name", finalTitle);
                formData.append("source_type", "INSPECTION");
                formData.append("source_id", finalInspId.toString());
                formData.append("title", finalTitle);
                formData.append("description", att.description || "");
                formData.append("sort_order", String(sortOrder));

                const response = await fetch("/api/attachment", {
                  method: "POST",
                  body: formData,
                });

                if (!response.ok) {
                  const errData = await response.json();
                  throw new Error(errData.error || "Upload failed");
                }
              } catch (err: any) {
                console.error("[BG] Attachment processing exception:", err);
                toast.error(`Attachment error (${att.name}): ${err.message}`);
              }
            }
          }

          toast.success("Background attachments processed", { id: bgToastId });

          // Final refresh to show new attachments
          queryClient.invalidateQueries({ queryKey: ["inspection-events"] });
          fetchHistory();
          await syncDeploymentState();
          fetchFullWorkspaceRecords();
        } catch (err) {
          console.error("[BG] Global background processing error:", err);
          toast.error("Background attachment processing encountered an error", { id: bgToastId });
        }
      };

      // FIRE AND FORGET (Don't await)
      processAttachments();

      // Initial refresh for the record itself
      await syncDeploymentState();
      fetchHistory();
      fetchFullWorkspaceRecords();
    } catch (err: any) {
      console.error("HandleCommitRecord Error:", err);
      toast.error(`Error saving record: ${err.message || "Unknown error"}`);
    } finally {
      setIsCommitting(false);
    }
  };

  const handleEditRecord = async (record: any) => {
    if (isFormModified) {
      if (!confirm("The inspection form has unsaved data. Are you sure you want to discard unsaved changes and open this inspection data?")) {
        return;
      }
    }
    setDeletedAttachmentIds([]);
    const fullRecord = record;
    const recordId = record.insp_id || record.id;

    // 1. Immediately determine and set component & active spec synchronously
    const isPipeMode = isPipeline || headerData?.structureType === "pipeline";
    if (isPipeMode) {
      const pipelineComp = (componentsSow && componentsSow.length > 0)
        ? componentsSow[0]
        : {
            id: fullRecord.component_id || 999999,
            q_id: (headerData && headerData.platformName && headerData.platformName !== "N/A") ? headerData.platformName : (headerData?.structureName || "Pipeline Main Line"),
            name: (headerData && headerData.platformName && headerData.platformName !== "N/A") ? headerData.platformName : (headerData?.structureName || "Pipeline Main Line"),
            type: "PIPELINE",
          };
      setSelectedComp(pipelineComp);
      const navigSpec = allInspectionTypes.find(
        (t: any) => t.code === "NAVIG" || (t.name && t.name.toLowerCase().includes("pipeline navigation"))
      );
      setActiveSpec(navigSpec?.code || "NAVIG");
    } else {
      const recCompId = String(fullRecord.component_id || "");
      const recCompName = String(fullRecord.component_name || "").toUpperCase();

      const comp =
        componentsSow.find((c) => String(c.id) === recCompId || (c.q_id && String(c.q_id).toUpperCase() === recCompName)) ||
        componentsNonSow.find((c) => String(c.id) === recCompId || (c.q_id && String(c.q_id).toUpperCase() === recCompName));

      if (comp) {
        setSelectedComp(comp);
      } else {
        const jc = fullRecord.structure_components;
        const md = (typeof jc?.metadata === "string" ? JSON.parse(jc.metadata) : jc?.metadata) || {};

        setSelectedComp({
          id: fullRecord.component_id,
          q_id: jc?.q_id || fullRecord.component_name || `Component ${fullRecord.component_id}`,
          name: jc?.q_id || fullRecord.component_name || `Component ${fullRecord.component_id}`,
          type: jc?.code || fullRecord.component_type,
          depth: md.water_depth || jc?.water_depth || "-",
          startNode: md.f_node || md.start_node || "-",
          endNode: md.s_node || md.end_node || "-",
          startLeg: md.f_leg || md.start_leg || "-",
          endLeg: md.s_leg || md.end_leg || "-",
          startElev: md.elv_1 || md.start_elevation || "-",
          endElev: md.elv_2 || md.end_elevation || "-",
          nominalThk:
            md.nominal_thickness ||
            md.nominal_thk ||
            md.wall_thk ||
            md.additionalInfo?.wall_thk ||
            "-",
          wallThickness: md.wall_thk || md.additionalInfo?.wall_thk || "-",
          raw: jc || {
            type: fullRecord.component_type,
            code: fullRecord.component_type,
          },
        });
      }

      setActiveSpec(
        fullRecord.inspection_type?.code ||
          fullRecord.inspection_type_code ||
          fullRecord.inspection_type?.name
      );
    }

    setShowTaskSelector(false);
    setShowCompSelector(false);
    setEditingRecordId(fullRecord.insp_id || fullRecord.id);
    setRecordNotes(fullRecord.description || fullRecord.observation || "");

    // 2. Parse inspection_data immediately
    let parsedData: Record<string, any> = {};
    if (fullRecord.inspection_data) {
      try {
        let raw = typeof fullRecord.inspection_data === 'string' 
          ? JSON.parse(fullRecord.inspection_data) 
          : fullRecord.inspection_data;
        
        if (Array.isArray(raw)) {
          const lastItem = raw[raw.length - 1];
          if (lastItem && typeof lastItem === 'object' && !Array.isArray(lastItem) && (lastItem.inspno || lastItem.insp_id || lastItem.scan_type || lastItem.ut_3_o_clock)) {
            raw = lastItem;
          } else {
            raw = {};
          }
        }
        
        Object.keys(raw).forEach(key => {
          if (/^\d+$/.test(key)) {
            delete raw[key];
          }
        });
        
        parsedData = raw;
      } catch (e) {
        console.error('[handleEditRecord] Failed to parse inspection_data:', e);
      }
    }
    
    const initialProps: Record<string, any> = { ...parsedData };
    if (fullRecord.tape_count_no !== undefined && fullRecord.tape_count_no !== null) {
      initialProps.tape_count_no = formatTime(Number(fullRecord.tape_count_no));
    }
    if (fullRecord.inspection_date) initialProps.inspection_date = fullRecord.inspection_date;
    if (fullRecord.inspection_time) initialProps.inspection_time = fullRecord.inspection_time;

    // Explicitly seed core table assignment fields
    if (fullRecord.tape_id !== undefined && fullRecord.tape_id !== null && fullRecord.tape_id !== "") {
      initialProps.tape_id = Number(fullRecord.tape_id);
    }
    const recTapeNo = fullRecord.insp_video_tapes?.tape_no || fullRecord.tape_no || jobTapes?.find((t: any) => String(t.tape_id) === String(fullRecord.tape_id))?.tape_no;
    if (recTapeNo) {
      initialProps.tape_no = recTapeNo;
    }
    const recChapter = fullRecord.insp_video_tapes?.chapter_no ?? fullRecord.inspection_data?.chapter_no ?? fullRecord.chapter_no ?? jobTapes?.find((t: any) => String(t.tape_id) === String(fullRecord.tape_id))?.chapter_no;
    if (recChapter !== undefined && recChapter !== null && recChapter !== "") {
      initialProps.chapter_no = Number(recChapter);
    }
    if (fullRecord.dive_job_id) initialProps.dive_job_id = Number(fullRecord.dive_job_id);
    if (fullRecord.rov_job_id) initialProps.rov_job_id = Number(fullRecord.rov_job_id);
    const recDiveNo = fullRecord.insp_dive_jobs?.job_no || fullRecord.insp_dive_jobs?.dive_no || fullRecord.dive_no || deployments?.find((d: any) => String(d.id) === String(fullRecord.dive_job_id))?.jobNo;
    const recDepNo = fullRecord.insp_rov_jobs?.job_no || fullRecord.insp_rov_jobs?.deployment_no || fullRecord.deployment_no || deployments?.find((d: any) => String(d.id) === String(fullRecord.rov_job_id))?.jobNo;
    if (recDiveNo) initialProps.dive_no = recDiveNo;
    if (recDepNo) initialProps.deployment_no = recDepNo;

    if (activeSpec === 'RSEAB' && initialProps.category === 'Debris') {
      if (!initialProps.debris_desc || initialProps.debris_desc === '') {
        initialProps.debris_desc = fullRecord.description || fullRecord.observation || "";
      }
    }

    setOriginalRecordContext({
      insp_id: fullRecord.insp_id || fullRecord.id,
      component_id: fullRecord.component_id,
      inspection_type_id: fullRecord.inspection_type_id,
      inspection_type_code: fullRecord.inspection_type?.code || fullRecord.inspection_type_code,
      sow_report_no: fullRecord.sow_report_no,
      dive_job_id: fullRecord.dive_job_id,
      rov_job_id: fullRecord.rov_job_id,
      tape_id: fullRecord.tape_id,
      dive_no: recDiveNo || recDepNo,
      deployment_no: recDepNo || recDiveNo,
      tape_no: recTapeNo,
      chapter_no: recChapter,
      raw: fullRecord,
    });
    
    let parsedArchive: Record<string, any> = {};
    try {
      if (fullRecord.archived_data) {
        parsedArchive = typeof fullRecord.archived_data === 'string'
          ? JSON.parse(fullRecord.archived_data)
          : fullRecord.archived_data;
        Object.keys(parsedArchive).forEach(key => {
          if (/^\d+$/.test(key) || SYSTEM_RECORD_KEYS.includes(key)) delete parsedArchive[key];
        });
      }
    } catch (e) {
      console.error('[handleEditRecord] Failed to parse archived_data:', e);
    }
    setArchivedData(parsedArchive);
    
    const mergedProps: Record<string, any> = { ...parsedArchive, ...initialProps };
    if (
      fullRecord.elevation !== undefined &&
      fullRecord.elevation !== null &&
      !mergedProps.verification_depth
    ) {
      mergedProps.verification_depth = String(fullRecord.elevation);
    }

    setDynamicProps(mergedProps);
    setDebouncedProps(mergedProps);
    hasUserInteracted.current = false;
    setIsUserInteraction(false);
    setLastAutoMatchedRuleId(null);
    setPendingRule(null);
    setShowCriteriaConfirm(false);
    setShowRemovalConfirm(false);

    // 3. Immediately set finding/anomaly status from initial record object
    const initialAnomalyObj = fullRecord.insp_anomalies?.[0] || fullRecord.anomaly_details;
    const initialIsFinding =
      initialAnomalyObj?.record_category === "FINDING" ||
      fullRecord.inspection_data?._meta_status === "Finding";

    const recordIsIncomplete =
      fullRecord.status === "INCOMPLETE" ||
      fullRecord.inspection_data?._meta_status === "Incomplete";

    setIsIncomplete(recordIsIncomplete);
    setFindingType(
      fullRecord.has_anomaly
        ? initialIsFinding
          ? "Finding"
          : "Anomaly"
        : "Complete"
    );

    setIncompleteReason(fullRecord.inspection_data?.incomplete_reason || "");

    if (fullRecord.has_anomaly && initialAnomalyObj) {
      setAnomalyData({
        defectCode: initialAnomalyObj.defect_type_code || initialAnomalyObj.defect_code || "",
        priority: initialAnomalyObj.priority_code || initialAnomalyObj.priority || "",
        defectType: initialAnomalyObj.defect_category_code || initialAnomalyObj.defect_type || "",
        description: initialAnomalyObj.defect_description || initialAnomalyObj.description || "",
        recommendedAction: initialAnomalyObj.recommended_action || "",
        rectify: initialAnomalyObj.status === "CLOSED" || initialAnomalyObj.rectified || false,
        rectifiedDate: initialAnomalyObj.rectified_date ? initialAnomalyObj.rectified_date.substring(0, 10) : "",
        rectifiedRemarks: initialAnomalyObj.rectified_remarks || "",
        severity: (initialAnomalyObj.severity || "MINOR").toUpperCase(),
        referenceNo: initialAnomalyObj.anomaly_ref_no || "",
      });
    }

    setIsFormModified(false);

    // Scroll form into view immediately
    setTimeout(() => {
      const formArea = document.getElementById(FORM_AREA_ID);
      if (formArea) formArea.scrollIntoView({ behavior: "smooth" });
    }, 50);

    // 4. Concurrently fetch full details, anomalies, and attachments in parallel
    (async () => {
      try {
        const sourceIds = [recordId];
        const initialAnomId = initialAnomalyObj?.anomaly_id || fullRecord.anomaly_id;
        if (initialAnomId && !sourceIds.includes(initialAnomId)) sourceIds.push(initialAnomId);

        const [fullRecRes, attsRes, mediaRes] = await Promise.all([
          supabase
            .from("insp_records")
            .select("*, inspection_type(id, code, name), insp_anomalies(*), structure_components(*), insp_video_tapes:tape_id!left(tape_no, chapter_no), insp_dive_jobs:dive_job_id!left(job_no:dive_no, name:diver_name), insp_rov_jobs:rov_job_id!left(job_no:deployment_no, name:rov_operator)")
            .eq("insp_id", recordId)
            .maybeSingle(),
          supabase
            .from("attachment")
            .select("*")
            .in("source_id", sourceIds)
            .in("source_type", ["inspection", "INSPECTION", "anomaly", "ANOMALY", "defect", "DEFECT", "insp_record", "INSP_RECORD"]),
          supabase
            .from("insp_media" as any)
            .select("*")
            .in("inspection_id", [recordId]),
        ]);

        // If fresh data was returned by fullRecRes
        if (fullRecRes.data) {
          const freshRecord = fullRecRes.data;

          // Check if the record was modified compared to the initial in-memory state
          const isModified = 
            (freshRecord.md_date && freshRecord.md_date !== fullRecord.md_date) ||
            String(freshRecord.tape_count_no ?? "") !== String(fullRecord.tape_count_no ?? "") ||
            String(freshRecord.inspection_date ?? "") !== String(fullRecord.inspection_date ?? "") ||
            String(freshRecord.inspection_time ?? "") !== String(fullRecord.inspection_time ?? "");

          if (isModified) {
            // Parse fresh inspection_data
            let freshParsedData: Record<string, any> = {};
            if (freshRecord.inspection_data) {
              try {
                let raw = typeof freshRecord.inspection_data === 'string' 
                  ? JSON.parse(freshRecord.inspection_data) 
                  : freshRecord.inspection_data;
                if (Array.isArray(raw)) {
                  const lastItem = raw[raw.length - 1];
                  if (lastItem && typeof lastItem === 'object' && !Array.isArray(lastItem) && (lastItem.inspno || lastItem.insp_id || lastItem.scan_type || lastItem.ut_3_o_clock)) {
                    raw = lastItem;
                  } else {
                    raw = {};
                  }
                }
                Object.keys(raw).forEach(key => {
                  if (/^\d+$/.test(key)) delete raw[key];
                });
                freshParsedData = raw;
              } catch (e) {
                console.error('[handleEditRecord] Failed to parse fresh inspection_data:', e);
              }
            }

            let freshParsedArchive: Record<string, any> = {};
            try {
              if (freshRecord.archived_data) {
                freshParsedArchive = typeof freshRecord.archived_data === 'string'
                  ? JSON.parse(freshRecord.archived_data)
                  : freshRecord.archived_data;
                Object.keys(freshParsedArchive).forEach(key => {
                  if (/^\d+$/.test(key) || SYSTEM_RECORD_KEYS.includes(key)) delete freshParsedArchive[key];
                });
              }
            } catch (e) {
              console.error('[handleEditRecord] Failed to parse fresh archived_data:', e);
            }

            const freshProps: Record<string, any> = { ...freshParsedArchive, ...freshParsedData };
            if (freshRecord.tape_count_no !== undefined && freshRecord.tape_count_no !== null) {
              freshProps.tape_count_no = formatTime(Number(freshRecord.tape_count_no));
            }
            if (freshRecord.inspection_date) freshProps.inspection_date = freshRecord.inspection_date;
            if (freshRecord.inspection_time) freshProps.inspection_time = freshRecord.inspection_time;

            if (freshRecord.tape_id !== undefined && freshRecord.tape_id !== null && freshRecord.tape_id !== "") {
              freshProps.tape_id = Number(freshRecord.tape_id);
            }
            const freshTapeNo = freshRecord.insp_video_tapes?.tape_no || freshRecord.tape_no || jobTapes?.find((t: any) => String(t.tape_id) === String(freshRecord.tape_id))?.tape_no;
            if (freshTapeNo) freshProps.tape_no = freshTapeNo;
            const freshChapter = freshRecord.insp_video_tapes?.chapter_no ?? freshRecord.inspection_data?.chapter_no ?? freshRecord.chapter_no ?? jobTapes?.find((t: any) => String(t.tape_id) === String(freshRecord.tape_id))?.chapter_no;
            if (freshChapter !== undefined && freshChapter !== null && freshChapter !== "") {
              freshProps.chapter_no = Number(freshChapter);
            }
            if (freshRecord.dive_job_id) freshProps.dive_job_id = Number(freshRecord.dive_job_id);
            if (freshRecord.rov_job_id) freshProps.rov_job_id = Number(freshRecord.rov_job_id);
            const freshDiveNo = freshRecord.insp_dive_jobs?.job_no || freshRecord.insp_dive_jobs?.dive_no || freshRecord.dive_no || deployments?.find((d: any) => String(d.id) === String(freshRecord.dive_job_id))?.jobNo;
            const freshDepNo = freshRecord.insp_rov_jobs?.job_no || freshRecord.insp_rov_jobs?.deployment_no || freshRecord.deployment_no || deployments?.find((d: any) => String(d.id) === String(freshRecord.rov_job_id))?.jobNo;
            if (freshDiveNo) freshProps.dive_no = freshDiveNo;
            if (freshDepNo) freshProps.deployment_no = freshDepNo;

            if (freshRecord.elevation !== undefined && freshRecord.elevation !== null && !freshProps.verification_depth) {
              freshProps.verification_depth = String(freshRecord.elevation);
            }

            setDynamicProps((prev: any) => ({ ...prev, ...freshProps }));
            setDebouncedProps((prev: any) => ({ ...prev, ...freshProps }));
            setRecordNotes(freshRecord.description || freshRecord.observation || "");

            // Update in-memory currentRecords list so subsequent access is instant and up to date
            setCurrentRecords((prev: any[]) =>
              (prev || []).map((r: any) => (r.insp_id === freshRecord.insp_id ? { ...r, ...freshRecord } : r))
            );
          }

          const resolvedCtxTapeNo = freshRecord.insp_video_tapes?.tape_no || freshRecord.tape_no || jobTapes?.find((t: any) => String(t.tape_id) === String(freshRecord.tape_id))?.tape_no;
          const resolvedCtxChapter = freshRecord.insp_video_tapes?.chapter_no ?? freshRecord.chapter_no ?? freshRecord.inspection_data?.chapter_no ?? freshRecord.inspection_data?.chapter ?? jobTapes?.find((t: any) => String(t.tape_id) === String(freshRecord.tape_id))?.chapter_no;
          const resolvedCtxDiveNo = freshRecord.insp_dive_jobs?.job_no || freshRecord.insp_dive_jobs?.dive_no || freshRecord.dive_no || deployments?.find((d: any) => String(d.id) === String(freshRecord.dive_job_id))?.jobNo;
          const resolvedCtxDepNo = freshRecord.insp_rov_jobs?.job_no || freshRecord.insp_rov_jobs?.deployment_no || freshRecord.deployment_no || deployments?.find((d: any) => String(d.id) === String(freshRecord.rov_job_id))?.jobNo;

          setOriginalRecordContext((prev: any) => ({
            ...prev,
            insp_id: freshRecord.insp_id || prev?.insp_id,
            component_id: freshRecord.component_id ?? prev?.component_id,
            inspection_type_id: freshRecord.inspection_type_id ?? prev?.inspection_type_id,
            inspection_type_code: freshRecord.inspection_type?.code || freshRecord.inspection_type_code || prev?.inspection_type_code,
            sow_report_no: freshRecord.sow_report_no ?? prev?.sow_report_no,
            dive_job_id: freshRecord.dive_job_id ?? prev?.dive_job_id,
            rov_job_id: freshRecord.rov_job_id ?? prev?.rov_job_id,
            tape_id: freshRecord.tape_id ?? prev?.tape_id,
            dive_no: resolvedCtxDiveNo || resolvedCtxDepNo || prev?.dive_no,
            deployment_no: resolvedCtxDepNo || resolvedCtxDiveNo || prev?.deployment_no,
            tape_no: resolvedCtxTapeNo || prev?.tape_no,
            chapter_no: resolvedCtxChapter || prev?.chapter_no,
            raw: freshRecord,
          }));

          const freshIsIncomplete =
            freshRecord.status === "INCOMPLETE" ||
            freshRecord.inspection_data?._meta_status === "Incomplete";
          setIsIncomplete(freshIsIncomplete);
          setIncompleteReason(freshRecord.inspection_data?.incomplete_reason || "");

          const freshAnomalyObj = freshRecord.insp_anomalies?.[0] || freshRecord.anomaly_details;
          if (freshRecord.has_anomaly && freshAnomalyObj) {
            const isFinding =
              freshAnomalyObj?.record_category === "FINDING" ||
              freshRecord.inspection_data?._meta_status === "Finding";
            setFindingType(isFinding ? "Finding" : "Anomaly");
            setAnomalyData({
              defectCode: freshAnomalyObj.defect_type_code || freshAnomalyObj.defect_code || "",
              priority: freshAnomalyObj.priority_code || freshAnomalyObj.priority || "",
              defectType: freshAnomalyObj.defect_category_code || freshAnomalyObj.defect_type || "",
              description: freshAnomalyObj.defect_description || freshAnomalyObj.description || "",
              recommendedAction: freshAnomalyObj.recommended_action || "",
              rectify: freshAnomalyObj.status === "CLOSED" || freshAnomalyObj.rectified || false,
              rectifiedDate: freshAnomalyObj.rectified_date ? freshAnomalyObj.rectified_date.substring(0, 10) : "",
              rectifiedRemarks: freshAnomalyObj.rectified_remarks || "",
              severity: (freshAnomalyObj.severity || "MINOR").toUpperCase(),
              referenceNo: freshAnomalyObj.anomaly_ref_no || "",
            });
          }
        }

        // Combine and map attachments
        const combinedList: any[] = [...(attsRes.data || [])];
        if (mediaRes.data && mediaRes.data.length > 0) {
          for (const m of mediaRes.data as any[]) {
            if (!combinedList.some((a) => a.path === m.file_path || String(a.id) === `media-${m.media_id}`)) {
              combinedList.push({
                id: `media-${m.media_id}`,
                name: m.name || `Photo ${m.media_id}`,
                path: m.file_path,
                source_type: "INSPECTION",
                source_id: m.inspection_id,
                meta: {
                  ...m.meta,
                  bucket: "inspection-media",
                  is_insp_media: true,
                },
                created_at: m.captured_at,
              });
            }
          }
        }

        if (combinedList.length > 0) {
          // Sort attachments by sort_order if present, fallback to creation/capture time
          combinedList.sort((a: any, b: any) => {
            const orderA = a.meta?.sort_order !== undefined ? Number(a.meta.sort_order) : (a.sort_order !== undefined ? Number(a.sort_order) : 999999);
            const orderB = b.meta?.sort_order !== undefined ? Number(b.meta.sort_order) : (b.sort_order !== undefined ? Number(b.sort_order) : 999999);
            if (orderA !== orderB) return orderA - orderB;
            return new Date(a.created_at || a.captured_at || 0).getTime() - new Date(b.created_at || b.captured_at || 0).getTime();
          });

          const mapped = combinedList.map((a: any, idx: number) => {
            const publicUrl = getAttachmentUrl(a, supabase);
            const fileType = a.meta?.file_type || "";
            const isVideo = fileType.startsWith("video/") || a.meta?.type === "VIDEO" || a.type === "video";
            const isDoc = fileType.includes("pdf") || fileType.includes("document") || a.meta?.type === "DOCUMENT";
            const assignedOrder = a.meta?.sort_order !== undefined ? Number(a.meta.sort_order) : (a.sort_order !== undefined ? Number(a.sort_order) : idx);
            return {
              id: String(a.id),
              name: a.name,
              title: a.meta?.title || a.name,
              description: a.meta?.description || "",
              type: (isVideo ? "VIDEO" : isDoc ? "DOCUMENT" : "PHOTO") as "PHOTO" | "VIDEO" | "DOCUMENT",
              source: a.source_type,
              previewUrl: publicUrl,
              path: a.path,
              sort_order: assignedOrder,
              meta: {
                ...(a.meta || {}),
                sort_order: assignedOrder,
              },
              isExisting: true,
            };
          });
          setPendingAttachments(mapped);
        } else {
          setPendingAttachments([]);
        }
      } catch (err) {
        console.error("[handleEditRecord] Parallel load error:", err);
      }
    })();
  };

  const handleCompSpecSuccess = async (updatedRaw: any) => {
    if (!selectedComp) return;

    // Fetch latest component record from DB to ensure all modified fields are fresh
    let latestRaw = updatedRaw;
    const compIdToFetch = updatedRaw?.id || selectedComp.id || selectedComp.raw?.id;
    if (compIdToFetch) {
      try {
        const { data: freshComp } = await supabase
          .from("structure_components")
          .select("*")
          .eq("id", compIdToFetch)
          .single();
        if (freshComp) {
          latestRaw = freshComp;
        }
      } catch (err) {
        console.warn("[handleCompSpecSuccess] Fallback to dialog payload:", err);
      }
    }

    const md =
      (typeof latestRaw?.metadata === "string"
        ? JSON.parse(latestRaw.metadata)
        : latestRaw?.metadata) || {};

    // Re-derive derived fields to maintain consistency with list view
    const startElev = md.elv_1 || md.start_elevation || "-";
    const endElev = md.elv_2 || md.end_elevation || "-";
    const elv1Num = parseFloat(String(startElev).replace(/[^\d.-]/g, ""));
    const elv2Num = parseFloat(String(endElev).replace(/[^\d.-]/g, ""));
    let lowestElev = "-";
    let displayDepth = selectedComp.depth || "-0.0m";

    if (!isNaN(elv1Num) && !isNaN(elv2Num)) {
      lowestElev = String(Math.min(elv1Num, elv2Num));
      displayDepth = `${lowestElev}m`;
    } else if (!isNaN(elv1Num)) {
      lowestElev = String(elv1Num);
      displayDepth = `${elv1Num}m`;
    } else if (!isNaN(elv2Num)) {
      lowestElev = String(elv2Num);
      displayDepth = `${elv2Num}m`;
    }

    const resolvedStructureGroup =
      md.structure_group ||
      md.comp_group ||
      md.s_group ||
      latestRaw?.structure_group ||
      selectedComp.structureGroup ||
      "Primary";

    const updatedComp = {
      ...selectedComp,
      name: latestRaw?.q_id || md.q_id || selectedComp.name,
      q_id: latestRaw?.q_id || md.q_id || selectedComp.q_id,
      description: md.description || latestRaw?.description || selectedComp.description,
      structureGroup: resolvedStructureGroup,
      level: md.level || md.elv_1 || selectedComp.level,
      nominalDia:
        md.additionalInfo?.dia || md.dia || md.nominal_diameter || selectedComp.nominalDia,
      nominalThk:
        md.additionalInfo?.wall_thk || md.wall_thk || md.nominal_thickness || md.nominal_thk || "-",
      wallThickness: md.additionalInfo?.wall_thk || md.wall_thk || md.nominal_thk || "-",
      startNode: md.s_node || md.f_node || "-",
      endNode: md.f_node || md.s_node || "-",
      startLeg: md.s_leg || "-",
      endLeg: md.f_leg || "-",
      startElev,
      endElev,
      lowestElev,
      depth: displayDepth,
      raw: latestRaw,
    };

    setSelectedComp(updatedComp);

    // Keep dynamicProps.structure_group in sync with updated component spec
    if (resolvedStructureGroup) {
      setDynamicProps((prev) => ({
        ...prev,
        structure_group: resolvedStructureGroup,
      }));
    }

    // Update all local lists to reflect the change globally in the workspace
    const matchId = latestRaw?.id || updatedComp.id;
    setAllComps((prev) => prev.map((c: any) => (c.id === matchId ? updatedComp : c)));
    setComponentsSow((prev) => prev.map((c: any) => (c.id === matchId ? updatedComp : c)));
    setComponentsNonSow((prev) => prev.map((c: any) => (c.id === matchId ? updatedComp : c)));

    // Real-time synchronization for Nominal/Wall Thickness
    if (activeSpec && activeFormProps.length > 0) {
      const compNT =
        updatedComp.nominalThk && updatedComp.nominalThk !== "-" ? updatedComp.nominalThk : null;
      if (compNT) {
        // Find thickness field in current form
        const ntField = activeFormProps.find((p: any) => {
          const label = String(p.label || "").toLowerCase();
          const name = String(p.name || "").toLowerCase();
          return (
            label === "nominal" ||
            label.includes("nominal thickness") ||
            name === "nt" ||
            name === "nominal_thickness" ||
            label.includes("wall thickness") ||
            name === "wt" ||
            name === "wall_thk"
          );
        });

        if (ntField) {
          const fieldKey = ntField.name || ntField.label;
          const unitFieldKey = `${fieldKey}_unit`;

          // Check if current value is "empty-ish" (including numeric zero placeholders)
          const isValueEmpty = (val: any) => {
            if (val === null || val === undefined || val === "") return true;
            const s = String(val).trim();
            return (
              s === "0" || s === "0.00" || s === "0.0" || s === "--" || s === "-" || s === "0.000"
            );
          };

          const currentValue = dynamicProps[fieldKey];
          if (isValueEmpty(currentValue)) {
            const updates: any = { [fieldKey]: compNT };

            // Also auto-fill unit if available in field definition
            const defaultUnit =
              (unitSystem === "IMPERIAL" ? ntField.defaultImperial : ntField.defaultMetric) ||
              ntField.defaultUnit;
            if (defaultUnit && isValueEmpty(dynamicProps[unitFieldKey])) {
              updates[unitFieldKey] = defaultUnit;
            }

            setDynamicProps((prev) => ({
              ...prev,
              ...updates,
            }));
            toast.success(`Auto-filled ${fieldKey.replace(/_/g, " ")} with ${compNT}`);
            console.log(
              `[Auto-fill Sync] Populating ${fieldKey} with ${compNT} and unit from component data update.`
            );
          }
        }
      }
    }
  };

  const handlePrintAnomaly = async (recordOrId?: any) => {
    let targetRecord: any = null;
    let targetId: number | null = null;

    if (recordOrId && typeof recordOrId === "object") {
      targetRecord = recordOrId;
      targetId = Number(recordOrId.insp_id || recordOrId.id || recordOrId.inspection_id || 0) || null;
    } else if (recordOrId && !isNaN(Number(recordOrId))) {
      targetId = Number(recordOrId);
    } else if (editingRecordId && !isNaN(Number(editingRecordId))) {
      targetId = Number(editingRecordId);
    }

    if (!targetId && !targetRecord) {
      toast.warning("Please save this inspection record first before generating or printing the report.");
      return;
    }

    // Try finding the record in currentRecords or allWorkspaceRecords if not provided or incomplete
    if (targetId) {
      if (!targetRecord) {
        targetRecord = (currentRecords || []).find((rec: any) => Number(rec.insp_id) === targetId) ||
          (allWorkspaceRecords || []).find((rec: any) => Number(rec.insp_id) === targetId);
      }
    }

    // If still not found or doesn't have insp_anomalies, query supabase directly
    if (!targetRecord || (!targetRecord.insp_anomalies && !targetRecord.anomaly_id)) {
      if (targetId) {
        try {
          const { data: fetched } = await supabase
            .from("insp_records")
            .select("*, inspection_type(id, code, name), insp_anomalies(*), structure_components(*)")
            .eq("insp_id", targetId)
            .maybeSingle();
          if (fetched) {
            targetRecord = {
              ...fetched,
              has_anomaly: (fetched.insp_anomalies && fetched.insp_anomalies.length > 0) || fetched.has_anomaly,
            };
          }
        } catch (err) {
          console.error("Error fetching full record for anomaly print:", err);
        }
      }
    }

    if (!targetRecord && targetId) {
      targetRecord = { insp_id: targetId };
    }

    if (!targetRecord) {
      toast.error("Inspection record not found.");
      return;
    }

    // Ensure category/findingType is attached so report knows whether it is Anomaly or Finding
    if (!targetRecord.record_category) {
      const anomCat = targetRecord.insp_anomalies?.[0]?.record_category;
      if (anomCat) {
        targetRecord.record_category = anomCat;
      } else if (findingType === "Finding") {
        targetRecord.record_category = "FINDING";
      } else if (findingType === "Anomaly") {
        targetRecord.record_category = "ANOMALY";
      }
    }

    if (!targetRecord.anomaly_ref_no && targetRecord.insp_anomalies?.[0]?.anomaly_ref_no) {
      targetRecord.anomaly_ref_no = targetRecord.insp_anomalies[0].anomaly_ref_no;
    } else if (!targetRecord.anomaly_ref_no && anomalyData?.referenceNo) {
      targetRecord.anomaly_ref_no = anomalyData.referenceNo;
    }

    if (!targetRecord.anomaly_id && targetRecord.insp_anomalies?.[0]?.anomaly_id) {
      targetRecord.anomaly_id = targetRecord.insp_anomalies[0].anomaly_id;
    }

    setPreviewRecord(targetRecord);
    setPreviewOpen(true);
  };

  const handleAddNewInspectionSpec = async (typeIdStr: string) => {
    if (!typeIdStr) return;

    if (!selectedComp || !activeDep?.id) {
      return;
    }

    const it = allInspectionTypes.find((t: any) => t.id.toString() === typeIdStr);
    if (!it) {
      return;
    }

    const specName = it.code || it.name;
    const userId = (await supabase.auth.getUser()).data.user?.id || "system";

    let targetSowId = sowId && !isNaN(parseInt(sowId)) ? parseInt(sowId) : null;
    let sowReportNo = headerData.sowReportNo;

    // If no strict sowId is passed or valid, refer to u_sow table based on jobpack and structure
    if (!targetSowId && jobPackId && structureId) {
      const { data: existingSow } = await supabase
        .from("u_sow")
        .select("id, report_numbers")
        .eq("jobpack_id", Number(jobPackId))
        .eq("structure_id", Number(structureId))
        .limit(1)
        .maybeSingle();

      if (existingSow) {
        targetSowId = existingSow.id;
        if (!sowReportNo) {
          const firstReport = existingSow.report_numbers?.[0];
          sowReportNo = firstReport ? firstReport.number : null;
        }
      } else {
        const resolvedReport = sowReportNo || `SOW-${new Date().getFullYear()}`;
        const { data: newSow, error: newSowError } = await supabase
          .from("u_sow")
          .insert({
            jobpack_id: Number(jobPackId),
            structure_id: Number(structureId),
            structure_type: headerData.structureType === "pipeline" ? "PIPELINE" : "PLATFORM",
            structure_title: headerData.platformName,
            report_numbers: [{ number: resolvedReport, job_type: jtParam || "UNKNOWN" }],
            total_items: 0,
            completed_items: 0,
            incomplete_items: 0,
            pending_items: 0,
            status: "pending",
            created_by: userId,
          })
          .select("id")
          .single();

        if (newSow) {
          targetSowId = newSow.id;
        } else {
          console.error("Failed to auto-create u_sow entry:", newSowError);
          toast.error("Could not link or create SOW index record.");
          return;
        }
      }
    }

    if (!targetSowId) {
      toast.error("Error: Could not determine active SOW.");
      return;
    }

    // Check if combination already exists
    const { data: existingItem } = await supabase
      .from("u_sow_items")
      .select("id")
      .eq("sow_id", targetSowId)
      .eq("component_id", selectedComp.id)
      .eq("inspection_type_id", it.id)
      .eq("report_number", sowReportNo)
      .maybeSingle();

    let error: any = null;
    if (!existingItem) {
      const { error: insertError } = await supabase.from("u_sow_items").insert({
        sow_id: targetSowId,
        component_id: selectedComp.id,
        component_qid: selectedComp.name || selectedComp.q_id || selectedComp.raw?.name || null,
        component_type: selectedComp.raw?.type || null,
        inspection_type_id: it.id,
        status: "pending",
        report_number: sowReportNo,
        inspection_code: it.code,
        inspection_name: it.name,
        elevation_required: false,
        created_by: userId,
      });
      error = insertError;
    }

    if (!error && !existingItem) {
      // Keep totals synchronized (only for NEW items)
      const { data: sowData } = await supabase
        .from("u_sow")
        .select("total_items, pending_items, report_numbers")
        .eq("id", targetSowId)
        .maybeSingle();

      if (sowData) {
        const currentReports = sowData.report_numbers || [];
        const hasReport = currentReports.some((r: any) => r.number === sowReportNo);

        const updatePayload: any = {
          total_items: (sowData.total_items || 0) + 1,
          pending_items: (sowData.pending_items || 0) + 1,
          updated_by: userId,
          updated_at: new Date().toISOString(),
        };

        if (!hasReport && sowReportNo && sowReportNo !== "N/A") {
          updatePayload.report_numbers = [
            ...currentReports,
            {
              number: sowReportNo,
              job_type: headerData.jobType || "Unassigned",
              date: new Date().toISOString(),
            },
          ];
        }

        await supabase.from("u_sow").update(updatePayload).eq("id", targetSowId);
      }

      // Sync to Jobpack Metadata to ensure badges show up in modify screen
      const { data: jobPack } = await supabase
        .from("jobpack")
        .select("metadata")
        .eq("id", Number(jobPackId))
        .single();
      if (jobPack) {
        const metadata = jobPack.metadata || {};
        const inspections = metadata.inspections || {};
        const structType = headerData.structureType === "pipeline" ? "PIPELINE" : "PLATFORM";
        const key = `${structType}-${structureId}`;

        const currentList = inspections[key] || [];
        if (!currentList.some((item: any) => item.code === it.code)) {
          inspections[key] = [
            ...currentList,
            { id: it.id, code: it.code, name: it.name, metadata: it.metadata },
          ];

          // Ensure structure is also in the list
          const structures = metadata.structures || [];
          if (!structures.some((s: any) => s.id == structureId && s.type === structType)) {
            structures.push({
              id: Number(structureId),
              type: structType,
              title: headerData.platformName,
            });
          }

          await supabase
            .from("jobpack")
            .update({
              metadata: { ...metadata, inspections, structures },
            })
            .eq("id", Number(jobPackId));
        }
      }
    }

    if (!error) {
      const specName = it.code || it.name;
      const currentTasks = selectedComp.tasks || [];

      if (currentTasks.includes(specName)) {
        toast.info(`The inspection type ${it.name} is already in the UI scope.`);
        return;
      }

      const newTaskStatus = { code: specName, status: "pending" };
      const newTasks = [...currentTasks, specName];
      const newStatuses = [...(selectedComp.taskStatuses || []), newTaskStatus];

      // Optimistically update the main component lists (SOW vs Non-SOW)
      const updatedComp = { ...selectedComp, tasks: newTasks, taskStatuses: newStatuses };

      setComponentsSow((prev) => {
        const isAlreadyInSow = prev.some((comp) => comp.id === selectedComp.id);
        if (isAlreadyInSow) {
          return prev.map((comp) => (comp.id === selectedComp.id ? updatedComp : comp));
        } else {
          return [...prev, updatedComp];
        }
      });

      setComponentsNonSow((prev) => prev.filter((comp) => comp.id !== selectedComp.id));
      setAllComps((prev) => prev.map((comp) => (comp.id === selectedComp.id ? updatedComp : comp)));
      setSelectedComp(updatedComp);

      toast.success(`Successfully added ${it.name} to scope!`);

      // CRITICAL: Refresh the component list to show the new scope
      queryClient.invalidateQueries({ queryKey: ["sow-data"] });
    } else {
      console.error(
        "Failed to insert u_sow_item:",
        error.message,
        error.details,
        error.hint,
        error
      );
      toast.error(
        "Failed to add inspection type: " +
          (error.message || error.details || JSON.stringify(error))
      );
    }
  };

  const handleDeleteInspectionSpec = async (specCode: string) => {
    if (!specCode || !selectedComp) return;

    try {
      // 1. Database-level check: ensure no records exist for this component and inspection type across ALL scopes
      const { data: existingRecords, error: recordError } = await supabase
        .from("insp_records")
        .select("insp_id")
        .eq("component_id", Number(selectedComp.id))
        .or(`inspection_type_code.eq.${specCode},inspection_type_code.eq.${specCode.toUpperCase()}`)
        .limit(1);

      if (recordError) {
        toast.error("Error verifying inspection data integrity.");
        return;
      }

      if (existingRecords && existingRecords.length > 0) {
        toast.error(`Cannot delete ${specCode} because inspection data exists.`);
        return;
      }

      // 2. Resolve active SOW entry
      let targetSowId = sowId && !isNaN(parseInt(sowId)) ? parseInt(sowId) : null;
      if (!targetSowId && jobPackId && structureId) {
        const { data: existingSow } = await supabase
          .from("u_sow")
          .select("id")
          .eq("jobpack_id", Number(jobPackId))
          .eq("structure_id", Number(structureId))
          .limit(1)
          .maybeSingle();

        if (existingSow) targetSowId = existingSow.id;
      }

      if (!targetSowId) {
        toast.error("Error determining active SOW.");
        return;
      }

      // 3. Delete from u_sow_items
      const { error: deleteError } = await supabase
        .from("u_sow_items")
        .delete()
        .eq("sow_id", targetSowId)
        .eq("component_id", selectedComp.id)
        .or(`inspection_code.eq.${specCode},inspection_code.eq.${specCode.toUpperCase()}`);

      if (deleteError) {
        console.error("Failed to delete u_sow_item:", deleteError);
        toast.error("Failed to delete from SOW items.");
        return;
      }

      // 4. Decrement u_sow counters (total_items, pending_items)
      const { data: sowData } = await supabase
        .from("u_sow")
        .select("total_items, pending_items")
        .eq("id", targetSowId)
        .maybeSingle();

      if (sowData) {
        const updatePayload: any = {
          total_items: Math.max(0, (sowData.total_items || 0) - 1),
          pending_items: Math.max(0, (sowData.pending_items || 0) - 1),
          updated_by: (await supabase.auth.getUser()).data.user?.id || "system",
          updated_at: new Date().toISOString(),
        };
        await supabase.from("u_sow").update(updatePayload).eq("id", targetSowId);
      }

      // 5. Update local component state
      const newTasks = (selectedComp.tasks || []).filter((t: string) => t !== specCode);
      const newStatuses = (selectedComp.taskStatuses || []).filter(
        (ts: any) => ts.code !== specCode
      );

      const updatedComp = { ...selectedComp, tasks: newTasks, taskStatuses: newStatuses };

      setComponentsSow((prev) =>
        prev.map((comp) => (comp.id === selectedComp.id ? updatedComp : comp))
      );
      setAllComps((prev) => prev.map((comp) => (comp.id === selectedComp.id ? updatedComp : comp)));
      setSelectedComp(updatedComp);

      toast.success(`Successfully removed ${specCode} from scope.`);
      queryClient.invalidateQueries({ queryKey: ["sow-data"] });
    } catch (err) {
      console.error("Error executing scope deletion:", err);
      toast.error("An error occurred while deleting the inspection type.");
    }
  };

  const handleToggleStreamRecording = () => {
    if (isStreamRecording) {
      handleStopStreamRecording();
    } else {
      handleStartStreamRecording();
    }
  };

  // Shared pipeline event select handler – used by both PipelineEventMenuPanel and QuickShortcutsPanel
  const handlePipelineEventSelect = useCallback(async (evtData: {
    eventName: string; eventType: string; eventPosition?: string; actionName?: string;
    eventCategory: string; description: string; eventDescription?: string; findingType?: string;
    findings?: string; kp?: string | number; kpSource?: "ROV_DATA_STRING" | "CALCULATED";
    northing?: string; easting?: string; depth?: string; cp_reading?: string; cp_rdg?: string;
    cp_fg?: string; cp_fg_rdg?: string; cp_gradient?: string; heading?: string; rov_heading?: string;
    pitch?: string; roll?: string; altitude?: string;
  }) => {
    if (!manualOverride) {
      if (!activeDep?.id || activeDep?.id === "AWAITING") {
        toast.error("Cannot capture event: Active Dive No. / ROV Job is required in Live Mode.");
        return;
      }
      if (!tapeId || !tapeNo || vidState !== "RECORDING") {
        toast.error("Cannot capture event: Active Video Tape and active Video Log recording are required in Live Mode.");
        return;
      }
    }

    const currentCounter = formatTime(vidTimer);
    const navigSpec = allInspectionTypes.find(
      (t: any) => t.id === 30 || (t.code && (t.code === "NAVIG" || t.code === "RNAVIG")) || (t.name && t.name.toLowerCase().includes("pipeline navigation"))
    );
    const specCode = navigSpec?.code || "NAVIG";
    const specId = (navigSpec?.id && navigSpec.id !== 1) ? navigSpec.id : 30;
    setActiveSpec(specCode);

    const parsedEventKp = evtData.kp !== undefined && evtData.kp !== null && evtData.kp !== ""
      ? parseFloat(String(evtData.kp))
      : (headerData.kp ? parseFloat(String(headerData.kp)) : 0);

    const targetComp = await resolvePipelineComponent(parsedEventKp);
    if (targetComp) {
      setSelectedComp(targetComp);
    }

    if (!targetComp?.id || targetComp.id === 999999) {
      toast.error("Cannot save inspection event: A registered Component is required.");
      return;
    }

    const validCompId = targetComp.id;
    const validCompType = (isPipeline || headerData.structureType === "pipeline")
      ? "PP"
      : (targetComp?.raw?.code || targetComp?.raw?.metadata?.comp_type || targetComp?.type || "PP");

    const now = new Date();
    const formattedDate = toLocalDateString(now);
    const formattedTime = toLocalTimeString(now, true);

    const eventProps = {
      event_name: evtData.eventName, event_type: evtData.eventType,
      event_position: evtData.eventPosition || evtData.actionName || evtData.eventCategory,
      event_description: evtData.eventDescription || evtData.description,
      findings: evtData.findings || "",
      inspection_date: formattedDate, inspection_time: formattedTime,
      flow_direction: inspectionDirection, insp_mode: inspectionLocation,
      inspection_direction: inspectionDirection, inspection_location: inspectionLocation,
      kp: evtData.kp || headerData.kp || "0.0000",
      fp_kp: evtData.kp || headerData.kp || "0.0000",
      northing: evtData.northing || "", easting: evtData.easting || "",
      depth: evtData.depth || "", verification_depth: evtData.depth || "",
      cp_reading: evtData.cp_reading || evtData.cp_rdg || "",
      cp_rdg: evtData.cp_reading || evtData.cp_rdg || "",
      cp_gradient: evtData.cp_gradient || evtData.cp_fg_rdg || evtData.cp_fg || "",
      cp_fg_rdg: evtData.cp_gradient || evtData.cp_fg_rdg || evtData.cp_fg || "",
      cp_fg: evtData.cp_gradient || evtData.cp_fg_rdg || evtData.cp_fg || "",
      rov_heading: evtData.rov_heading || evtData.heading || "",
      heading: evtData.rov_heading || evtData.heading || "",
      pitch: evtData.pitch || "",
      roll: evtData.roll || "",
      altitude: evtData.altitude || "",
      tape_count_no: currentCounter, counter: currentCounter, _meta_timecode: currentCounter,
    };

    setDynamicProps((prev: any) => ({ ...prev, ...eventProps }));

    try {
      const userRes = await supabase.auth.getUser();
      const user = userRes?.data?.user;
      const evAny = evtData as any;
      const isAnomaly = Boolean(evAny?.isAnomaly || evAny?.hasAnomaly || String(evAny?.status || "").toUpperCase() === "ANOMALY");

      const recordPayload: Record<string, any> = {
        company_id: activeCompanyId,
        [inspMethod === "DIVING" ? "dive_job_id" : "rov_job_id"]: activeDep?.id ? Number(activeDep.id) : null,
        structure_id: structureId ? parseInt(structureId) : null,
        component_id: validCompId,
        component_type: validCompType,
        jobpack_id: jobPackId ? parseInt(jobPackId) : null,
        sow_report_no: headerData.sowReportNo || null,
        inspection_type_id: specId,
        inspection_type_code: specCode,
        inspection_date: formattedDate, inspection_time: formattedTime,
        status: isAnomaly ? "Anomaly" : "COMPLETED",
        has_anomaly: isAnomaly,
        tape_id: tapeId || null, tape_count_no: vidTimer,
        elevation: eventProps.depth || null,
        fp_kp: parseFloat(String(eventProps.kp)) || 0,
        cr_user: user?.id || "system",
        cr_date: now.toISOString(),
        inspection_data: eventProps,
      };

      const { data: newRecord, error: insErr } = await supabase
        .from("insp_records").insert(recordPayload).select("insp_id").single();

      if (insErr) {
        console.error("[handlePipelineEventSelect] Error inserting insp_records row:", insErr);
        toast.error(`Event captured, but database insert failed: ${insErr.message}`);
      } else if (newRecord) {
        setEditingRecordId(newRecord.insp_id);
        syncDeploymentState();
        queryClient.invalidateQueries({ queryKey: ["inspection-records"] });
        queryClient.invalidateQueries({ queryKey: ["sow-data"] });
        toast.success(`Event captured & record #${newRecord.insp_id} created: ${evtData.eventName} > ${evtData.eventType}`);
      }
    } catch (err: any) {
      console.error("[handlePipelineEventSelect] Unexpected error:", err);
      toast.error(`Event captured locally: ${evtData.eventName}`);
    }
  }, [
    manualOverride, activeDep, tapeId, tapeNo, vidState, vidTimer, formatTime,
    allInspectionTypes, resolvePipelineComponent, isPipeline, headerData, structureId,
    supabase, inspectionDirection, inspectionLocation, activeCompanyId, inspMethod,
    jobPackId, setDynamicProps, setActiveSpec, setSelectedComp, setEditingRecordId,
    syncDeploymentState, queryClient,
  ]);


  const layoutFactory = useCallback((node: TabNode) => {
    const component = node.getComponent();
    let name = node.getName();
    if (component === "opsLog") name = inspMethod === "DIVING" ? "Diver Log" : "ROV Log";
    if (component === "videoPreview") name = "Photo / Video Grab";
    if (component === "components") name = isPipe ? "Event Menu" : "Component List";
    if (component === "form") name = "Inspection Form";
    if (component === "events") name = "Captured Events";
    if (component === "history") name = "History Data";

    let panelContent: React.ReactNode = null;

    switch (component) {
      case "opsLog":
        panelContent = isPipeline ? (
          <DiverLogPanelPipeline
            inspMethod={inspMethod === "DIVING" ? "DIVING" : "ROV"}
            activeDep={activeDep}
            timeInWater={timeInWater}
            currentMovement={currentMovement}
            diveStartTime={diveStartTime}
            diveEndTime={diveEndTime}
            setIsDiveSetupForNew={setIsDiveSetupForNew}
            setIsDiveSetupOpen={setIsDiveSetupOpen}
            setIsMovementLogOpen={setIsMovementLogOpen}
            handleMovementPrev={handleMovementPrev}
            handleMovementNext={handleMovementNext}
            handleMovementLog={handleMovementLog}
            handlePrevDep={handlePrevDep}
            handleNextDep={handleNextDep}
            diveActionsList={diveActionsList}
            ROV_MOVEMENT_BRANCHES={ROV_MOVEMENT_BRANCHES}
            deployments={deployments}
            setActiveDep={setActiveDep}
            onOpenCalibration={handleOpenCalibration}
          />
        ) : (
          <DiverLogPanel
            inspMethod={inspMethod === "DIVING" ? "DIVING" : "ROV"}
            activeDep={activeDep}
            timeInWater={timeInWater}
            currentMovement={currentMovement}
            diveStartTime={diveStartTime}
            diveEndTime={diveEndTime}
            setIsDiveSetupForNew={setIsDiveSetupForNew}
            setIsDiveSetupOpen={setIsDiveSetupOpen}
            setIsMovementLogOpen={setIsMovementLogOpen}
            handleMovementPrev={handleMovementPrev}
            handleMovementNext={handleMovementNext}
            handleMovementLog={handleMovementLog}
            handlePrevDep={handlePrevDep}
            handleNextDep={handleNextDep}
            diveActionsList={diveActionsList}
            ROV_MOVEMENT_BRANCHES={ROV_MOVEMENT_BRANCHES}
            deployments={deployments}
            setActiveDep={setActiveDep}
            onOpenCalibration={handleOpenCalibration}
          />
        );
        break;
      case "videoLog":
        panelContent = (
          <div className="flex flex-col h-full w-full bg-white dark:bg-[#090d16] overflow-y-auto custom-scrollbar min-w-0">
            {isPipeline ? (
              <TapeManagementCardPipeline
                vidState={vidState}
                vidTimer={vidTimer}
                tapeId={tapeId}
                tapeNo={tapeNo}
                activeChapter={activeChapter}
                jobTapes={jobTapes}
                handleLogEvent={handleLogEvent}
                setTapeId={setTapeId}
                setTapeNo={setTapeNo}
                setActiveChapter={setActiveChapter}
                setIsNewTapeOpen={setIsNewTapeOpen}
                handleOpenEditTape={handleOpenEditTape}
                formatTime={formatTime}
                onSelectTape={handleSelectTape}
                onOpenHistory={() => {
                  setVideoLogExpanded(true);
                  syncDeploymentState(true);
                }}
                onSetVidTimer={(secs) => {
                  setVidTimer(secs);
                  saveUserSession({ vidTimer: secs });
                }}
              />
            ) : (
              <TapeManagementCard
                vidState={vidState}
                vidTimer={vidTimer}
                tapeId={tapeId}
                tapeNo={tapeNo}
                activeChapter={activeChapter}
                jobTapes={jobTapes}
                handleLogEvent={handleLogEvent}
                setTapeId={setTapeId}
                setTapeNo={setTapeNo}
                setActiveChapter={setActiveChapter}
                setIsNewTapeOpen={setIsNewTapeOpen}
                handleOpenEditTape={handleOpenEditTape}
                formatTime={formatTime}
                onSelectTape={handleSelectTape}
                onOpenHistory={() => {
                  setVideoLogExpanded(true);
                  syncDeploymentState(true);
                }}
                onSetVidTimer={(secs) => {
                  setVidTimer(secs);
                  saveUserSession({ vidTimer: secs });
                }}
              />
            )}
            <Dialog
              open={videoLogExpanded}
              onOpenChange={async (open) => {
                setVideoLogExpanded(open);
                if (!open) {
                  await refreshAllWorkspaceData();
                }
              }}
            >
              <DialogContent className="max-w-4xl max-h-[90vh] flex flex-col p-0 overflow-hidden bg-white dark:bg-slate-950 border-slate-300 dark:border-slate-800 shadow-2xl">
                <DialogHeader className="p-4 border-b border-slate-300 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 shrink-0">
                  <DialogTitle className="flex items-center gap-2 text-sm font-black uppercase tracking-widest text-slate-700 dark:text-slate-200">
                    <History className="w-4 h-4 text-blue-600 dark:text-blue-400" /> Video Log Event History
                  </DialogTitle>
                </DialogHeader>
                <div className="flex-1 overflow-y-auto custom-scrollbar bg-slate-50/50 dark:bg-slate-900/50 p-4">
                   <TapeLogEvents
                    videoEvents={videoEvents}
                    jobTapes={jobTapes}
                    handleDeleteEvent={handleDeleteEvent}
                    onEditEvent={(ev) => setEditingEvent(ev)}
                    expanded={videoLogExpanded}
                    setExpanded={setVideoLogExpanded}
                    inline={true}
                    onRefresh={refreshAllWorkspaceData}
                    deployments={deployments}
                    activeDep={activeDep}
                    inspMethod={inspMethod}
                    jobPackId={jobPackId}
                    structureId={structureId}
                    activeTapeNo={tapeNo}
                    activeTapeId={tapeId}
                    activeChapter={activeChapter}
                  />
                </div>
              </DialogContent>
            </Dialog>
          </div>
        );
        break;
      case "videoPreview":
        panelContent = (
          <VideoInterface
            videoRef={videoRef}
            canvasRef={canvasRef}
            vidState={vidState}
            streamActive={streamActive}
            setStreamActive={setStreamActive}
            vidTimer={vidTimer}
            tapeNo={tapeNo}
            videoVisible={videoVisible}
            setVideoVisible={setVideoVisible}
            isStreamRecording={isStreamRecording}
            isStreamPaused={isStreamPaused}
            previewStream={previewStream}
            onStartRecording={handleStartStreamRecording}
            onPauseRecording={handlePauseStreamRecording}
            onResumeRecording={handleResumeStreamRecording}
            onStopRecording={handleStopStreamRecording}
            onCapturePhoto={handleGrabPhoto}
            onToggleRecording={handleToggleStreamRecording}
            onPopOut={handlePopOutStream}
            onStopStream={() => setStreamActive(false)}
            pipActive={!!pipWindow}
            pipWindow={pipWindow}
            formatTime={formatTime}
            showDrawingTools={showDrawingTools}
            setShowDrawingTools={setShowDrawingTools}
            currentTool={currentTool}
            setCurrentTool={setCurrentTool}
            currentColor={currentColor}
            setCurrentColor={setCurrentColor}
            lineWidth={lineWidth}
            setLineWidth={setLineWidth}
            overlayManager={overlayManager}
          />
        );
        break;
      case "form":
        panelContent = (
          <InspectionFormPanel
            inspMethod={inspMethod}
            selectedComp={selectedComp}
            editingRecordId={editingRecordId}
            activeSpec={activeSpec}
            resetForm={resetForm}
            FORM_AREA_ID={FORM_AREA_ID}
            setIsAddInspOpen={setIsAddInspOpen}
            activeMGIProfile={activeMGIProfile}
            allInspectionTypes={allInspectionTypes}
            activeFormProps={activeFormProps}
            findingType={findingType}
            setFindingType={setFindingType}
            isIncomplete={isIncomplete}
            setIsIncomplete={setIsIncomplete}
            renderInspectionField={renderInspectionField}
            dynamicProps={dynamicProps}
            handleDynamicPropChange={handleDynamicPropChange}
            anomalyData={anomalyData}
            setAnomalyData={setAnomalyData}
            defectCodes={defectCodes}
            allDefectTypes={allDefectTypes}
            availableDefectTypes={availableDefectTypes}
            priorities={priorities}
            headerData={headerData}
            manualOverride={manualOverride}
            setManualOverride={setManualOverride}
            setLastAutoMatchedRuleId={setLastAutoMatchedRuleId}
            handleCommitRecord={handleCommitRecord}
            handleGrabPhoto={handleGrabPhoto}
            isCommitting={isCommitting}
            vidTimer={vidTimer}
            formatTime={formatTime}
            setCompSpecDialogOpen={setCompSpecDialogOpen}
            incompleteReason={incompleteReason}
            setIncompleteReason={setIncompleteReason}
            recordNotes={recordNotes}
            setRecordNotes={setRecordNotes}
            pendingAttachments={pendingAttachments}
            setPendingAttachments={setPendingAttachments}
            deletedAttachmentIds={deletedAttachmentIds}
            setDeletedAttachmentIds={setDeletedAttachmentIds}
            setEditingAttachment={setEditingAttachment}
            setIsAttachmentManagerOpen={setIsAttachmentManagerOpen}
            recordedFiles={recordedFiles}
            activeDep={activeDep}
            currentMovement={currentMovement}
            tapeId={tapeId}
            jobTapes={jobTapes}
            originalRecordContext={originalRecordContext}
            tapeNo={tapeNo}
            activeChapter={activeChapter}
            deployments={deployments}
            vidState={vidState}
            setShowTaskSelector={setShowTaskSelector}
            setShowCompSelector={setShowCompSelector}
            libOptionsMap={libOptionsMap}
            handleDeleteRecord={handleDeleteRecord}
            currentRecords={currentRecords}
            handlePrintAnomaly={handlePrintAnomaly}
            handleTaskChange={handleTaskChange}
            handleDeleteTaskFromScope={handleDeleteTaskFromScope}
            validateAnomalyRef={validateAnomalyRef}
            setPrevRefNo={setPrevRefNo}
            criteriaRules={criteriaRules}
            onVoiceActionCommand={(actionIntent: any) => {
              if (!actionIntent) return;
              if (actionIntent.target_component_id || actionIntent.action === "SWITCH_COMPONENT") {
                const target = actionIntent.target_component_id;
                if (target && componentsSow && componentsSow.length > 0) {
                  const cleanTarget = String(target).toLowerCase().replace(/[^a-z0-9]/g, "");
                  const matched = componentsSow.find((c: any) => {
                    const cName = String(c.name || "").toLowerCase().replace(/[^a-z0-9]/g, "");
                    const cQid = String(c.q_id || "").toLowerCase().replace(/[^a-z0-9]/g, "");
                    const cCode = String(c.raw?.code || "").toLowerCase().replace(/[^a-z0-9]/g, "");
                    return cName.includes(cleanTarget) || cQid.includes(cleanTarget) || cCode.includes(cleanTarget);
                  });
                  if (matched) {
                    setSelectedComp(matched);
                    toast.success(`🎯 Voice Command: Switched component to ${matched.name || matched.q_id}`);
                  }
                }
              }
              if (actionIntent.action === "NEXT_COMPONENT" || actionIntent.action === "PREV_COMPONENT") {
                if (componentsSow && componentsSow.length > 0) {
                  const currentIdx = componentsSow.findIndex((c: any) => c.id === selectedComp?.id || c.name === selectedComp?.name);
                  if (actionIntent.action === "NEXT_COMPONENT") {
                    const nextIdx = currentIdx >= 0 && currentIdx < componentsSow.length - 1 ? currentIdx + 1 : 0;
                    setSelectedComp(componentsSow[nextIdx]);
                    toast.info(`Next component selected: ${componentsSow[nextIdx].name}`);
                  } else {
                    const prevIdx = currentIdx > 0 ? currentIdx - 1 : componentsSow.length - 1;
                    setSelectedComp(componentsSow[prevIdx]);
                    toast.info(`Previous component selected: ${componentsSow[prevIdx].name}`);
                  }
                }
              }
              if (actionIntent.action === "SWITCH_DIVING") {
                setInspMethod("DIVING");
                setHeaderData((prev: any) => ({ ...prev, mode: "DIVING", inspMethod: "DIVING" }));
                toast.success("Switched inspection mode to DIVING");
              } else if (actionIntent.action === "SWITCH_ROV") {
                setInspMethod("ROV");
                setHeaderData((prev: any) => ({ ...prev, mode: "ROV", inspMethod: "ROV" }));
                toast.success("Switched inspection mode to ROV");
              }
              if (actionIntent.target_inspection_type && allInspectionTypes && allInspectionTypes.length > 0) {
                const cleanType = String(actionIntent.target_inspection_type).toLowerCase();
                const matchedType = allInspectionTypes.find((t: any) => {
                  const tName = String(t.name || "").toLowerCase();
                  const tCode = String(t.code || "").toLowerCase();
                  return tName.includes(cleanType) || cleanType.includes(tName) || tCode === cleanType;
                });
                if (matchedType) {
                  setActiveSpec(matchedType.code);
                  toast.info(`Active spec set to: ${matchedType.name || matchedType.code}`);
                }
              }
            }}
            calculateAutoCounter={calculateAutoCounter}
          />
        );
        break;
      case "events":
        panelContent = (
          <EventsTablePanel
            syncLoading={syncLoading}
            recordSearchQuery={recordSearchQuery}
            setRecordSearchQuery={setRecordSearchQuery}
            searchMode={searchMode}
            setSearchMode={setSearchMode}
            displayRecords={pagedDisplayRecords}
            sortedRecords={sortedRecords}
            capturedEventsPipWindow={capturedEventsPipWindow}
            handlePopoutCapturedEvents={handlePopoutCapturedEvents}
            activeTableColumns={activeTableColumns}
            columnSettings={columnSettings}
            setColumnSettings={setColumnSettings}
            handleMoveColumn={handleMoveColumn}
            toggleColumnVisibility={toggleColumnVisibility}
            handleSort={handleSort}
            sortConfig={sortConfig}
            handleEditRecord={handleEditRecord}
            handlePrintAnomaly={handlePrintAnomaly}
            handleDeleteRecord={handleDeleteRecord}
            setViewingRecordAttachments={setViewingRecordAttachments}
            supabase={supabase}
            recordsOffset={recordsOffset}
            setRecordsOffset={setRecordsOffset}
            recordsLimit={recordsLimit}
            setRecordsLimit={setRecordsLimit}
            totalRecords={sortedRecords.length}
            matchingCount={displayRecords.length}
            editingRecordId={editingRecordId}
            isPipe={isPipe}
            allComps={[...(componentsSow || []), ...(componentsNonSow || [])]}
            jobTapes={jobTapes}
            deployments={deployments}
            activeDep={activeDep}
            inspMethod={inspMethod}
            onTransferComplete={syncDeploymentState}
          />
        );
        break;
      case "components":
        if (isPipeline || headerData.structureType === "pipeline") {
          panelContent = (
            <PipelineEventMenuPanel
              currentKp={headerData.kp || "0.000"}
              inspMethod={inspMethod}
              isRovDataConnected={dataAcqConnected}
              unitSystem={unitSystem}
              totalPipelineLength={selectedComp?.raw?.metadata?.length || selectedComp?.raw?.length || (headerData as any).totalLength || 0}
              inspectionDirection={inspectionDirection}
              inspectionLocation={inspectionLocation}
              structureId={structureId || undefined}
              sowReportNo={headerData.sowReportNo}
              jobPackId={jobPackId || undefined}
              onSelectEvent={handlePipelineEventSelect}
            />
          );
        } else {
          panelContent = (
            <ComponentListPanel
              compView={compView}
              setCompView={setCompView}
              compSearchTerm={compSearchTerm}
              setCompSearchTerm={setCompSearchTerm}
              componentsSow={componentsSow}
              componentsNonSow={componentsNonSow}
              selectedComp={selectedComp}
              handleComponentSelection={handleComponentSelection}
              setCompSpecDialogOpen={setCompSpecDialogOpen}
              currentRecords={allWorkspaceRecords && allWorkspaceRecords.length > 0 ? allWorkspaceRecords : currentRecords}
              currentCompRecords={currentCompRecords}
              historicalRecords={historicalRecords}
              historyLoading={historyLoading}
              inspMethod={inspMethod}
              supabase={supabase}
              structureId={structureId ? Number(structureId) : 0}
              onRefreshComponents={() => { queryClient.invalidateQueries({ queryKey: ["sow-data"] }); }}
              allInspectionTypes={allInspectionTypes}
              structureType={(headerData.structureType as string) === "pipeline" ? "pipeline" : "platform"}
              unitSystem={unitSystem}
              handleEditRecord={handleEditRecord}
              handleTaskChange={handleTaskChange}
              setShowTaskSelector={setShowTaskSelector}
              isFormDirty={Boolean(isFormModified)}
              handleCommitRecord={handleCommitRecord}
              resetForm={resetForm}
              onDirectSelectTask={(comp: any, taskCode: string) => {
                const currentTasks = comp.taskStatuses || comp.tasks || [];
                const taskExists = currentTasks.some((t: any) => (t.code || t) === taskCode);
                if (!taskExists) {
                  const updatedTasks = [...currentTasks, { code: taskCode, status: "INCOMPLETE" }];
                  comp.taskStatuses = updatedTasks;
                  comp.tasks = updatedTasks;
                }

                resetForm();
                setSelectedComp({ ...comp });
                setActiveSpec(taskCode);
                setShowTaskSelector(false);
                setShowCompSelector(false);
                setEditingRecordId(null);
                setIsFormModified(false);
              }}
            />
          );
        }
        break;
      case "history":
        panelContent = (
          <HistoryDataPanel
            selectedComp={selectedComp}
            historicalRecords={historicalRecords}
            historyLoading={historyLoading}
            handleEditRecord={handleEditRecord}
            allInspectionTypes={allInspectionTypes}
            jobPackId={jobPackId}
            structureId={structureId}
          />
        );
        break;
      case "inspectionInfo":
        if (!isPipeline) return null;
        panelContent = (
          <PipelineInspectionInfoPanel
            currentKp={headerData?.kp || "0.000"}
            inspectionDirection={inspectionDirection}
            inspectionLocation={inspectionLocation}
            totalPipelineLength={selectedComp?.raw?.metadata?.length || selectedComp?.raw?.length || (headerData as any)?.totalLength || 0}
            unitSystem={unitSystem}
          />
        );
        break;
      case "quickShortcuts":
        if (!isPipeline) return null;
        panelContent = (
          <QuickShortcutsPanel
            onSelectEvent={handlePipelineEventSelect}
            currentKp={headerData?.kp || "0.000"}
            inspMethod={inspMethod}
          />
        );
        break;
      default:
        panelContent = <div className="p-4 text-slate-500">Panel {name} under construction</div>;
    }

    if (!panelContent) return null;
    return renderPanelWithPopout(component || "", name || "", panelContent);
  }, [
    inspMethod, isPipeline, headerData, renderPanelWithPopout,
    activeDep, timeInWater, currentMovement, diveStartTime, diveEndTime,
    setIsDiveSetupForNew, setIsDiveSetupOpen, setIsMovementLogOpen, handleMovementPrev,
    handleMovementNext, handleMovementLog, handlePrevDep, handleNextDep, diveActionsList,
    vidState, vidTimer, tapeId, tapeNo, activeChapter, jobTapes, handleLogEvent,
    setTapeId, setTapeNo, setActiveChapter, setIsNewTapeOpen, handleOpenEditTape,
    formatTime, videoLogExpanded, setVideoLogExpanded, videoEvents, handleDeleteEvent,
    setEditingEvent, videoRef, canvasRef, streamActive, setStreamActive, videoVisible,
    setVideoVisible, isStreamRecording, isStreamPaused, previewStream, handleStartStreamRecording,
    handlePauseStreamRecording, handleResumeStreamRecording, handleStopStreamRecording, handleGrabPhoto,
    handleToggleStreamRecording, handlePopOutStream, pipWindow, showDrawingTools, setShowDrawingTools,
    currentTool, setCurrentTool, currentColor, setCurrentColor, lineWidth, setLineWidth, overlayManager,
    selectedComp, editingRecordId, activeSpec, resetForm, FORM_AREA_ID, setIsAddInspOpen,
    activeMGIProfile, allInspectionTypes, activeFormProps, findingType, setFindingType, isIncomplete, setIsIncomplete,
    renderInspectionField, dynamicProps, handleDynamicPropChange, anomalyData, setAnomalyData,
    defectCodes, allDefectTypes, availableDefectTypes, priorities, manualOverride, setManualOverride,
    setLastAutoMatchedRuleId, handleCommitRecord, isCommitting, setCompSpecDialogOpen,
    incompleteReason, setIncompleteReason, recordNotes, setRecordNotes, pendingAttachments,
    setPendingAttachments, deletedAttachmentIds, setDeletedAttachmentIds, setEditingAttachment,
    setIsAttachmentManagerOpen, recordedFiles, setShowTaskSelector, setShowCompSelector,
    libOptionsMap, handleDeleteRecord, currentRecords, handlePrintAnomaly, handleTaskChange,
    handleDeleteTaskFromScope, validateAnomalyRef, setPrevRefNo, syncLoading, recordSearchQuery,
    setRecordSearchQuery, searchMode, setSearchMode, displayRecords, sortedRecords,
    capturedEventsPipWindow, handlePopoutCapturedEvents, activeTableColumns, columnSettings,
    handleMoveColumn, toggleColumnVisibility, handleSort, sortConfig, setViewingRecordAttachments,
    supabase, recordsOffset, setRecordsOffset, recordsLimit, setRecordsLimit, totalRecords,
    dataAcqConnected, unitSystem, inspectionDirection, inspectionLocation, structureId, jobPackId,
    setActiveSpec, componentsSow, setSelectedComp, activeCompanyId, syncDeploymentState, queryClient,
    compView, setCompView, compSearchTerm, setCompSearchTerm, componentsNonSow, currentCompRecords,
    historicalRecords, historyLoading, handleEditRecord, handlePipelineEventSelect, calculateAutoCounter,
  ]);

  // --- AUTO-EDIT FROM URL PARAMETERS ---
  useEffect(() => {
    if (recordIdParam && isReadyForComps && allComps.length > 0 && !hasAutoEditedRef.current) {
      hasAutoEditedRef.current = true;
      const targetRecordId = Number(recordIdParam);
      console.log(`[Auto-Edit] Triggering edit mode for record: ${targetRecordId}`);
      
      // If we don't have the record locally yet, handleEditRecord will fetch it
      // we just need to pass an object with insp_id
      handleEditRecord({ insp_id: targetRecordId });

      // Clean up the URL so it doesn't trigger again on re-renders
      const newParams = new URLSearchParams(window.location.search);
      newParams.delete("recordId");
      newParams.delete("compId");
      router.replace(`${window.location.pathname}?${newParams.toString()}`, { scroll: false });
    } else if (!recordIdParam && compIdParam && isReadyForComps && allComps.length > 0 && !hasAutoEditedRef.current) {
      hasAutoEditedRef.current = true;
      const targetComp = allComps.find(
        (c: any) => String(c.id || c.comp_id) === String(compIdParam) || 
                    (c.q_id && String(c.q_id).toUpperCase() === String(compIdParam).toUpperCase())
      );
      if (targetComp) {
        setSelectedComp(targetComp);
      }
      const newParams = new URLSearchParams(window.location.search);
      newParams.delete("compId");
      router.replace(`${window.location.pathname}?${newParams.toString()}`, { scroll: false });
    }
  }, [recordIdParam, compIdParam, isReadyForComps, allComps, handleEditRecord, setSelectedComp, router]);

  const flexLayoutStyles = (
    <style dangerouslySetInnerHTML={{ __html: `
      .flexlayout__layout { background-color: #0f172a !important; }
      .flexlayout__tabset { background-color: #0f172a !important; }
      .flexlayout__tabset_header { background-color: #1e293b !important; color: #94a3b8 !important; }
      .flexlayout__tab_button { background-color: transparent !important; color: #94a3b8 !important; }
      .flexlayout__tab_button--selected { background-color: #334155 !important; color: #fff !important; }
      .flexlayout__tab_button_trailing {
        margin-left: 6px !important;
        display: inline-flex !important;
        align-items: center !important;
        justify-content: center !important;
        opacity: 0.65 !important;
        border-radius: 4px !important;
        padding: 2px !important;
        transition: all 0.15s ease-in-out !important;
        cursor: pointer !important;
      }
      .flexlayout__tab_button_trailing:hover {
        opacity: 1 !important;
        background-color: rgba(239, 68, 68, 0.25) !important;
        color: #f87171 !important;
      }
      .flexlayout__splitter { background-color: #334155 !important; }
      .flexlayout__tab { background-color: #0f172a !important; overflow: hidden; border: 1px solid #334155 !important; }
      .custom-scrollbar::-webkit-scrollbar { width: 6px; }
      .custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
      .custom-scrollbar::-webkit-scrollbar-thumb { background: #334155; border-radius: 10px; }
      .custom-scrollbar::-webkit-scrollbar-thumb:hover { background: #475569; }
    `}} />
  );

  return (

    <div className="flex flex-col h-[calc(100vh)] bg-slate-100 dark:bg-slate-950 font-sans text-slate-900 overflow-hidden">
      <InspectionHeader
        headerData={headerData}
        inspMethod={inspMethod}
        setInspMethod={setInspMethod}
        inspectionDirection={inspectionDirection}
        setInspectionDirection={setInspectionDirection}
        inspectionLocation={inspectionLocation}
        setInspectionLocation={setInspectionLocation}
        router={router}
        searchParams={searchParams}
        allInspectionTypes={allInspectionTypes}
        currentRecords={currentRecords}
        generateInspectionReportByType={generateInspectionReportByType}
        generateSeabedReport={generateSeabedReport}
        generateMGIReport={generateMGIReport}
        generateRMGIReport={generateRMGIReport}
        generateFMDReport={generateFMDReport}
        generateSZCIReport={generateSZCIReport}
        generateUTWTReport={generateUTWTReport}
        generateRSCORReport={() => setRscorPreviewOpen(true)}
        generateRSCORSurveyReport={() => setRscorSurveyPreviewOpen(true)}
        generateRRISIReport={() => setRrisiPreviewOpen(true)}
        generateJTISIReport={() => setJtisiPreviewOpen(true)}
        generateITISIReport={() => setItisiPreviewOpen(true)}
        generateAnodeReport={() => setAnodePreviewOpen(true)}
        generateCPReport={() => setCpPreviewOpen(true)}
        generateRSWNIReport={() => setRswniPreviewOpen(true)}
        generateRGVIReport={() => setRgviPreviewOpen(true)}
        generateGVINSReport={() => setGvinsPreviewOpen(true)}
        generateSZONEReport={() => setSzonePreviewOpen(true)}
        generateCPCLBReport={() => setCpclbPreviewOpen(true)}
        generateUTCLBReport={() => setUtclbPreviewOpen(true)}
        generateDivingAnodeReport={() => setDivingAnodePreviewOpen(true)}
        generateDivingACFMCReport={() => setDivingAcfmcPreviewOpen(true)}
        generateDivingPLCOReport={() => setDivingPlcoPreviewOpen(true)}
        generateROVRWDIReport={() => setRovRwdiPreviewOpen(true)}
        generateIncompleteFlaggedReport={() => setIncompleteFlaggedPreviewOpen(true)}
        generateRCASNReport={() => setRcasnPreviewOpen(true)}
        generateRCASNSketchReport={() => setRcasnSketchPreviewOpen(true)}
        generateRCONDReport={() => setRcondPreviewOpen(true)}
        generateRCONDSketchReport={() => setRcondSketchPreviewOpen(true)}
        generatePipelineEventSketchReport={() => setPipelineEventSketchPreviewOpen(true)}
        generateBLReport={() => setBlPreviewOpen(true)}
        generateRGReport={generateRGReport}
        generateSGReport={generateSGReport}
        generateCUReport={generateCUReport}
        generatePhotographyReport={() => setPhotographyPreviewOpen(true)}
        generatePhotographyLogReport={() => setPhotographyLogPreviewOpen(true)}
        generateFullInspectionReport={generateFullInspectionReport}
        jobPackId={jobPackId}
        structureId={structureId}
        onSummaryOpen={() => setIsSummaryOpen(true)}
        onOpenGeodetic={() => setIsGeodeticDialogOpen(true)}
        setIsReportWizardOpen={setIsReportWizardOpen}
        onResetLayout={handleResetLayout}
        closedPanels={closedPanels}
        onRestorePanel={handleRestorePanel}
        onRestoreAllPanels={handleRestoreAllPanels}
        isCollapsed={isHeaderCollapsed}
        onToggleCollapse={handleToggleHeaderCollapse}
        activeDep={activeDep}
        onGlobalVoiceCommand={(parsed: any) => {
          if (!parsed) return;
          const actionIntent = parsed.action_intent || {};
          const extractedFields = parsed.extracted_fields || {};
          const rawTranscript = parsed.raw_transcript || "";

          let targetComp: any = null;

          if (actionIntent.target_component_id || actionIntent.action === "SWITCH_COMPONENT") {
            const target = actionIntent.target_component_id;
            if (target && componentsSow && componentsSow.length > 0) {
              const cleanTarget = String(target).toLowerCase().replace(/[^a-z0-9]/g, "");
              const matched = componentsSow.find((c: any) => {
                const cName = String(c.name || "").toLowerCase().replace(/[^a-z0-9]/g, "");
                const cQid = String(c.q_id || "").toLowerCase().replace(/[^a-z0-9]/g, "");
                const cCode = String(c.raw?.code || "").toLowerCase().replace(/[^a-z0-9]/g, "");
                return cName.includes(cleanTarget) || cQid.includes(cleanTarget) || cCode.includes(cleanTarget);
              });
              if (matched) {
                targetComp = matched;
                setSelectedComp(matched);
                toast.success(`🎯 Voice Command: Selected component ${matched.name || matched.q_id}`);
              }
            }
          }

          if (!targetComp) {
            targetComp = selectedComp;
          }

          if (actionIntent.target_inspection_type && allInspectionTypes && allInspectionTypes.length > 0) {
            const cleanType = String(actionIntent.target_inspection_type).toLowerCase();
            const matchedType = allInspectionTypes.find((t: any) => {
              const tName = String(t.name || "").toLowerCase();
              const tCode = String(t.code || "").toLowerCase();
              return tName.includes(cleanType) || cleanType.includes(tName) || tCode === cleanType;
            });
            if (matchedType) {
              setActiveSpec(matchedType.code);
              toast.info(`Active spec set to: ${matchedType.name || matchedType.code}`);
            }
          }

          if (Object.keys(extractedFields).length > 0) {
            setDynamicProps((prev: any) => ({
              ...prev,
              raw_voice_transcript: rawTranscript,
              ...extractedFields,
            }));
          }

          if (parsed.findings_summary) {
            setRecordNotes(parsed.findings_summary);
          }

          if (parsed.finding_type) {
            if (parsed.finding_type === 'Incomplete') {
              setIsIncomplete(true);
            } else {
              if (parsed.finding_type === 'Complete') {
                setIsIncomplete(false);
              }
              setFindingType(parsed.finding_type);
              if (parsed.finding_type === 'Anomaly' || parsed.finding_type === 'Finding') {
                setManualOverride(true);
              }
            }
          }

          if (parsed.defect_code || parsed.recommendations || parsed.priority || parsed.defect_type) {
            setAnomalyData((prev: any) => ({
              ...prev,
              defectCode: parsed.defect_code || prev.defectCode,
              defectType: parsed.defect_type || prev.defectType,
              priority: parsed.priority || prev.priority || 'Medium',
              recommendedAction: parsed.recommendations || prev.recommendedAction,
            }));
          }

          if (actionIntent.action === "REGISTER_EVENT" || actionIntent.action === "SAVE_RECORD") {
            toast.success("✨ Voice Command: Auto-Registering Event...", {
              description: `Component: ${targetComp?.name || selectedComp?.name || 'Active Component'}`,
            });
            setTimeout(() => {
              handleCommitRecord();
            }, 400);
          } else if (actionIntent.action === "NEXT_COMPONENT" || actionIntent.action === "PREV_COMPONENT") {
            if (componentsSow && componentsSow.length > 0) {
              const currentIdx = componentsSow.findIndex((c: any) => c.id === selectedComp?.id || c.name === selectedComp?.name);
              if (actionIntent.action === "NEXT_COMPONENT") {
                const nextIdx = currentIdx >= 0 && currentIdx < componentsSow.length - 1 ? currentIdx + 1 : 0;
                setSelectedComp(componentsSow[nextIdx]);
              } else {
                const prevIdx = currentIdx > 0 ? currentIdx - 1 : componentsSow.length - 1;
                setSelectedComp(componentsSow[prevIdx]);
              }
            }
          } else if (actionIntent.action === "SWITCH_DIVING") {
            setInspMethod("DIVING");
            setHeaderData((prev: any) => ({ ...prev, mode: "DIVING", inspMethod: "DIVING" }));
          } else if (actionIntent.action === "SWITCH_ROV") {
            setInspMethod("ROV");
            setHeaderData((prev: any) => ({ ...prev, mode: "ROV", inspMethod: "ROV" }));
          } else if (actionIntent.action === "OPEN_SUMMARY") {
            setIsSummaryOpen(true);
          }
        }}
      />

      {/* -- GEODETIC PARAMETERS DIALOG -------------------------------------- */}
      <GeodeticParametersDialog
        open={isGeodeticDialogOpen}
        onOpenChange={setIsGeodeticDialogOpen}
        jobpackId={jobPackId}
        structureId={structureId}
        jobpackName={headerData?.jobpackName || headerData?.platformName}
      />

      {/* -- INSPECTION SUMMARY PANEL ----------------------------------------- */}
      <InspectionSummaryPanel
        open={isSummaryOpen}
        onClose={() => setIsSummaryOpen(false)}
        sowId={sowId || null}
        structureId={structureId || null}
        jobpackId={jobPackId || null}
        sowReportNo={headerData.sowReportNo}
        headerData={headerData}
        isPipeline={isPipeline || headerData.structureType === "pipeline"}
      />

      {/* DEPLOYMENTS SUB-HEADER */}
      {!isHeaderCollapsed && (
        <div className="bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-3 py-1.5 flex items-center gap-3 shrink-0 transition-all duration-300">
        {deployments.length === 0 && !activeDep && isFetchingDeps && (
          <div className="flex items-center gap-2 text-slate-400 px-2 py-1">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            <span className="text-[10px] font-bold uppercase tracking-wider">
              Loading {inspMethod === "DIVING" ? "dives" : "deployments"}...
            </span>
          </div>
        )}
        {deployments.length === 0 && !activeDep && !isFetchingDeps && (
          <div className="flex items-center gap-2 text-slate-500 px-2 py-1">
            <Info className="w-3.5 h-3.5" />
            <span className="text-[10px] font-bold uppercase tracking-wider">
              No {inspMethod === "DIVING" ? "Dive" : "ROV"} Action Recorded
            </span>
          </div>
        )}

        {/* Active Dive Display */}
        {activeDep && (
          <div className="flex items-center gap-2.5 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 rounded-lg px-3 py-1.5 shadow-sm">
            <span className="w-2.5 h-2.5 rounded-full bg-green-500 shadow-[0_0_8px_rgba(34,197,94,0.6)] animate-pulse shrink-0" />
            <div className="flex flex-col">
              <span className="font-black uppercase text-sm leading-none text-blue-900 dark:text-blue-200">
                {activeDep.jobNo || activeDep.id}
              </span>
              <span className="text-[10px] font-semibold leading-none text-slate-500 dark:text-blue-400/70 mt-0.5">
                {activeDep.name || "Unknown"}
              </span>
            </div>
            {activeDep.raw?.status && (
              <span
                className={`text-[8px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded-full ml-1 ${
                  activeDep.raw.status === "COMPLETED"
                    ? "bg-slate-200 text-slate-600"
                    : "bg-green-100 text-green-700 border border-green-200"
                }`}
              >
                {activeDep.raw.status === "COMPLETED" ? "Done" : "Active"}
              </span>
            )}
          </div>
        )}

        {/* Inspection Readiness Traffic Light */}

        {(() => {
          const isDepActive = !!activeDep && activeDep.raw?.status !== "COMPLETED";
          const isAtWorksite = [
            "Arrived Bottom",
            "Diver at Worksite",
            "Diver Locked Out",
            "DIVER_EXITING_BELL",
            "Diver Left Bell",
            "AT_WORKSITE",
            "At Worksite",
            "Rov at the Worksite",
          ].some((ws) => currentMovement?.toUpperCase().includes(ws.toUpperCase()));
          const hasTape = !!tapeId;
          const isRecording = vidState === "RECORDING";
          const allGreen =
            (isDepActive && isAtWorksite && hasTape && isRecording) || manualOverride;

          const items = [
            {
              label: inspMethod === "DIVING" ? "Dive Active" : "ROV Active",
              ok: isDepActive,
              hint: `Start a new ${inspMethod === "DIVING" ? "Dive" : "ROV Deployment"} from the left panel`,
            },
            {
              label: "At Worksite",
              ok: isAtWorksite,
              hint: "Progress movement to At Worksite state",
            },
            { label: "Tape Ready", ok: hasTape, hint: "Create or select a video tape" },
            {
              label: "Recording",
              ok: isRecording,
              hint: "Press START in the Video Log to begin recording",
            },
          ];

          return (
            <div className="flex items-center gap-2 ml-auto">
              <div className="flex items-center gap-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1 shadow-sm">
                {/* Overall Signal */}
                <div
                  className={`w-3 h-3 rounded-full shrink-0 transition-all duration-300 ${
                    allGreen
                      ? "bg-green-500 shadow-[0_0_8px_rgba(34,197,94,0.6)]"
                      : isDepActive && hasTape
                        ? "bg-amber-400 shadow-[0_0_6px_rgba(251,191,36,0.5)]"
                        : "bg-red-500 shadow-[0_0_6px_rgba(239,68,68,0.5)]"
                  }`}
                />
                <span
                  className={`text-[9px] font-black uppercase tracking-wider ${
                    allGreen
                      ? "text-green-700 dark:text-green-400"
                      : isDepActive && hasTape
                        ? "text-amber-600 dark:text-amber-400"
                        : "text-red-600 dark:text-red-400"
                  }`}
                >
                  {allGreen ? "Ready" : "Not Ready"}
                </span>

                <div className="w-px h-4 bg-slate-200 dark:bg-slate-600 mx-0.5" />

                {/* Individual Checks */}
                {items.map((item, i) => (
                  <div key={i} className="relative group">
                    <div
                      className={`w-2 h-2 rounded-full transition-all ${
                        item.ok ? "bg-green-500" : "bg-slate-300 dark:bg-slate-600"
                      }`}
                    />
                    {/* Tooltip */}
                    <div className="absolute top-full mt-2 left-1/2 -translate-x-1/2 hidden group-hover:block z-50">
                      <div
                        className={`whitespace-nowrap text-[9px] font-bold px-2 py-1 rounded shadow-lg border ${
                          item.ok
                            ? "bg-green-50 text-green-700 border-green-200"
                            : "bg-red-50 text-red-700 border-red-200"
                        }`}
                      >
                        {item.ok ? `✓ ${item.label}` : `✗ ${item.label} — ${item.hint}`}
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Manual Override Toggle */}
              <button
                onClick={() => {
                  if (!manualOverride) {
                    if (
                      confirm(
                        "Enable Manual Entry mode?\n\nThis allows inserting inspection records without live recording prerequisites.\nUse this only to add missing events after inspection is complete."
                      )
                    ) {
                      setManualOverride(true);
                      toast.success("Manual Entry mode enabled. Live checks bypassed.", {
                        duration: 3000,
                      });
                    }
                  } else {
                    setManualOverride(false);
                    toast.info?.("Switched back to Live mode.") ||
                      toast.success("Switched back to Live mode.");
                  }
                }}
                className={`text-[9px] font-black uppercase tracking-wider px-2.5 py-1.5 rounded-lg border transition-all shadow-sm ${
                  manualOverride
                    ? "bg-amber-50 text-amber-700 border-amber-300 hover:bg-amber-100"
                    : "bg-white dark:bg-slate-800 text-slate-500 border-slate-200 dark:border-slate-700 hover:text-blue-600 hover:border-blue-300"
                }`}
                title={
                  manualOverride
                    ? "Currently in Manual Entry mode (click to switch to Live)"
                    : "Switch to Manual Entry mode to insert missing records"
                }
              >
                {manualOverride ? (
                  <span className="flex items-center gap-1.5">
                    <span className="text-[10px]">⚡</span> MANUAL
                  </span>
                ) : (
                  <span className="flex items-center gap-1.5">
                    <span className="text-red-500 text-[8px]">●</span> LIVE
                  </span>
                )}
              </button>
            </div>
          );
        })()}

        {/* INSERT SEABED SURVEY MAP BUTTON */}
        {inspMethod === "ROV" && (
          <Button
            variant="default"
            size="sm"
            className="ml-auto bg-blue-600 hover:bg-blue-700 text-white h-7 px-3 shadow-blue-500/20 shadow-lg text-[10px] font-black uppercase tracking-wider"
            onClick={async () => {
              if (isPipeline || headerData?.structureType === "pipeline") {
                setIsPipelineMapOpen(true);
              } else {
                // Pre-fetch check for Inspection Type (optional, fallbacks exist)
                const { data, error } = await supabase
                  .from("inspection_type")
                  .select("id")
                  .eq("code", "RSEAB")
                  .maybeSingle();
                if (error || !data?.id) {
                  console.warn(
                    "Seabed Inspection Type (RSEAB) is missing from the database. Falling back to active deployment inspection type."
                  );
                }

                setIsSeabedGuiOpen(true);
              }
            }}
          >
            <MapPin className="w-3.5 h-3.5 mr-1.5" /> {isPipeline || headerData?.structureType === "pipeline" ? "Pipeline Seabed Map" : "Seabed Map"}
          </Button>
        )}

        {/* Quick Collapse Header Button on sub-bar */}
        <Button
          variant="ghost"
          size="sm"
          onClick={handleToggleHeaderCollapse}
          className="text-slate-400 hover:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-800 h-7 px-2 text-[10px] font-bold rounded flex items-center gap-1 shrink-0 ml-1"
          title="Collapse Header & Sub-bar (Maximize Workspace Screen Space)"
        >
          <ChevronUp className="w-3.5 h-3.5 text-cyan-400" />
          <span className="hidden sm:inline">Compact</span>
        </Button>
      </div>
      )}

      {/* ROV Data String Bar (Dynamic based on Data Acquisition settings) */}
      {inspMethod === "ROV" && (
        <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 dark:from-slate-900 dark:via-slate-800 dark:to-slate-900 border-b-2 border-cyan-700/30 px-3 py-1.5 flex items-center gap-3 shrink-0">
          <span className="text-[10px] font-black uppercase tracking-widest text-cyan-300 dark:text-cyan-300 shrink-0">
            ROV Data
          </span>
          <div className="w-px h-5 bg-cyan-700/50 shrink-0" />

          {/* Field Blocks */}
          <div className="flex-1 flex items-center gap-1.5 overflow-x-auto">
            {dataAcqFields.length > 0 ? (
              dataAcqFields.map((field, i) => (
                <div
                  key={i}
                  className="flex items-center gap-1.5 bg-slate-700/80 dark:bg-slate-700/80 px-3 py-1 rounded-md border border-slate-600 dark:border-slate-500 shrink-0 min-w-[80px]"
                >
                  <span className="text-[9px] font-black uppercase text-amber-300 dark:text-amber-300 tracking-wide">
                    {field.targetField?.replace(/_/g, " ") || "Field"}
                  </span>
                  <span className="text-[12px] font-mono font-black text-white dark:text-white">
                    {field.value ?? "0"}
                  </span>
                </div>
              ))
            ) : (
              <span className="text-[10px] text-amber-300 dark:text-amber-300 italic font-semibold">
                No fields configured — Go to Settings → Data Acquisition
              </span>
            )}
          </div>

          {/* Right Controls */}
          <div className="flex items-center gap-2 shrink-0">
            {/* Structure Type Badge */}
            <span
              className={`text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full ${
                headerData.structureType === "pipeline"
                  ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                  : "bg-blue-500/20 text-blue-300 border border-blue-500/40"
              }`}
            >
              {headerData.structureType}
            </span>

            {/* Connect / Disconnect Button */}
            <button
              onClick={dataAcqConnected ? handleDataAcqDisconnect : handleDataAcqConnect}
              disabled={dataAcqConnecting}
              className={`relative flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider px-3 py-1 rounded-md border transition-all ${
                dataAcqConnecting
                  ? "bg-amber-600/30 text-amber-300 border-amber-500/40 cursor-wait"
                  : dataAcqConnected
                    ? "bg-green-600/30 text-green-300 border-green-500/50 hover:bg-red-600/30 hover:text-red-300 hover:border-red-500/50"
                    : "bg-slate-600/50 text-slate-300 border-slate-500/50 hover:bg-cyan-600/30 hover:text-cyan-300 hover:border-cyan-500/50"
              }`}
              title={
                dataAcqConnected
                  ? "Click to disconnect"
                  : dataAcqError || "Click to connect to data source"
              }
            >
              {dataAcqConnecting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" /> Connecting...
                </>
              ) : dataAcqConnected ? (
                <>
                  <span className="w-2 h-2 rounded-full bg-green-400 shadow-[0_0_6px_rgba(74,222,128,0.8)] animate-pulse" />{" "}
                  Online
                </>
              ) : (
                <>
                  <Wifi className="w-3.5 h-3.5" /> Connect
                </>
              )}
            </button>

            {/* Error indicator */}
            {dataAcqError && !dataAcqConnected && (
              <div className="relative group">
                <span className="text-red-400 text-sm cursor-help">⚠</span>
                <div className="absolute bottom-full mb-2 right-0 hidden group-hover:block z-50">
                  <div className="whitespace-nowrap text-[10px] font-bold px-3 py-1.5 rounded-lg shadow-xl bg-red-900 text-red-200 border border-red-700 max-w-[300px] whitespace-normal">
                    {dataAcqError}
                  </div>
                </div>
              </div>
            )}

            {/* Settings Link */}
            <Link
              href={`/dashboard/settings/data-acquisition?returnTo=${encodeURIComponent(
                "/dashboard/inspection-v2/workspace?" +
                  new URLSearchParams({
                    ...Object.fromEntries(searchParams.entries()),
                    mode: inspMethod,
                  }).toString()
              )}`}
              className="p-1.5 bg-slate-700 hover:bg-slate-600 rounded-md border border-slate-600 transition-colors"
              title="Data Acquisition Settings"
            >
              <Settings className="w-3.5 h-3.5 text-slate-300" />
            </Link>
          </div>
        </div>
      )}

      {/* MAIN DOCKABLE LAYOUT */}
      {flexLayoutStyles}
      <div className="flex-1 relative bg-[#0f172a] min-h-0 w-full h-full text-xs overflow-hidden">
        {!isReadyForComps ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-900/80 backdrop-blur-sm z-50">
            <div className="w-12 h-12 border-4 border-blue-500 border-t-transparent rounded-full animate-spin mb-4"></div>
            <div className="text-blue-400 font-black uppercase tracking-[0.3em] text-sm animate-pulse">Initializing Workspace</div>
            <div className="text-slate-500 text-[10px] font-bold uppercase mt-2 tracking-widest">Restoring Dockable Environment</div>
          </div>
        ) : null}
        
        {layoutModel && (
          <Layout 
            model={layoutModel} 
            factory={layoutFactory} 
            onModelChange={onLayoutChange} 
            onRenderTab={(node: TabNode, renderValues: any) => {
              const componentId = node.getComponent() || "";
              if (componentId === "videoPreview") {
                renderValues.content = "Photo / Video Grab";
              }
              if (componentId === "opsLog") {
                renderValues.content = inspMethod === "DIVING" ? "Diver Log" : "ROV Log";
              }
              if (componentId === "components") {
                renderValues.content = isPipe ? "Event Menu" : "Component List";
              }

              const isPopped = !!poppedOutWindows[componentId];
              renderValues.buttons.push(
                <button
                  key="popout-btn"
                  title={isPopped ? "Restore panel to dock layout" : "Pop out panel to extended screen"}
                  className={`flex items-center justify-center w-4 h-4 ml-1 rounded transition-all ${
                    isPopped 
                      ? "text-amber-400 bg-amber-500/20 hover:bg-amber-500/30" 
                      : "text-slate-400 hover:text-blue-400 hover:bg-slate-700/50"
                  }`}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleTogglePanelPopout(componentId, node.getName() || "");
                  }}
                >
                  {isPopped ? <Minimize2 className="w-3 h-3" /> : <ExternalLink className="w-3 h-3" />}
                </button>
              );
            }}
          />
        )}
      </div>
      <WorkspaceDialogs
        supabase={supabase}
        jobPackId={jobPackId}
        structureId={structureId}
        sowId={sowId}
        sowIdFull={sowIdFull}
        headerData={headerData}
        inspMethod={inspMethod}
        currentRecords={allWorkspaceRecords && allWorkspaceRecords.length > 0 ? allWorkspaceRecords : currentRecords}
        recordedFiles={recordedFiles}
        pendingAttachments={pendingAttachments}
        setPendingAttachments={setPendingAttachments}
        onCompSpecSuccess={handleCompSpecSuccess}
        setActiveDep={setActiveDep}
        states={{
          isDiveSetupOpen,
          isDiveSetupForNew,
          activeDep,
          editingAttachment,
          editingEvent,
          lastStartEventForEdit,
          isMovementLogOpen,
          isEditTapeOpen,
          jobTapes,
          deployments,
          editTapeDeploymentId,
          editTapeNo,
          editTapeChapter,
          editTapeStatus,
          editTapeRemarks,
          isNewTapeOpen,
          newTapeNo,
          newTapeChapter,
          newTapeRemarks,
          isCommitting,
          calibrationDialogOpen,
          rovCalibrationDialogOpen,
          specDialogOpen: false,
          compSpecDialogOpen,
          selectedComp,
          previewOpen,
          previewRecord,
          mPreviewOpen,
          rmgiPreviewOpen,
          fmdPreviewOpen,
          divingFmdPreviewOpen,
          divingScourPreviewOpen,
          divingScourSketchPreviewOpen,
          divingScourSketchV2PreviewOpen,
          divingMeasuPreviewOpen,
          divingRrisiPreviewOpen,
          divingRrisiDetailPreviewOpen,
          utwtPreviewOpen,
          szciPreviewOpen,
          isGalleryOpen,
          viewingRecordAttachments,
          isAttachmentManagerOpen,
          findingType,
          anomalyData,
          showCriteriaConfirm,
          pendingRule,
          rscorPreviewOpen,
          rscorV2PreviewOpen,
          rscorSurveyPreviewOpen,
          anodePreviewOpen,
          anodeRsaniPreviewOpen,
          cpPreviewOpen,
          rswniPreviewOpen,
          rovRicmiPreviewOpen,
          divingAnmainPreviewOpen,
          rgviPreviewOpen,
          rcondSketchPreviewOpen,
          pipelineDefectSummaryPreviewOpen,
          pipelineEventSketchPreviewOpen,
          navigPreviewOpen,
          showRemovalConfirm,
          editingRecordId,
          pendingReclass,
          elevationSuggestion,
          showTaskSelector,
          activeSpec,
          allInspectionTypes,
          addTaskSearch,
          showCompSelector,
          compSelectorSearch,
          componentsSow,
          allComps,
          selectorShowAll,
          isSeabedGuiOpen,
          isPipelineMapOpen,
          inspectionDirection,
          tapeId,
          vidTimer,
          dataAcqFields,
          manualOverride,
          vidState,
          blPreviewOpen,
          rgPreviewOpen,
          sgPreviewOpen,
          cuPreviewOpen,
          photographyPreviewOpen,
          photographyLogPreviewOpen,
          videoLogPreviewOpen,
          seabedPreviewOpen,
          seabedDetailPreviewOpen,
          seabedGasDetailPreviewOpen,
          seabedCraterDetailPreviewOpen,
          rcondPreviewOpen,
          rcasnPreviewOpen,
          rcasnSketchPreviewOpen,
          rrisiPreviewOpen,
          rrisiDetailPreviewOpen,
          jtisiPreviewOpen,
          jtisiDetailPreviewOpen,
          itisiPreviewOpen,
          itisiDetailPreviewOpen,
          gvinsPreviewOpen,
          bsinsPreviewOpen,
          cvinsPreviewOpen,
          cleanPreviewOpen,
          mpinsPreviewOpen,
          utwtkPreviewOpen,
          szonePreviewOpen,
          cpsurvDivingPreviewOpen,
          cpclbPreviewOpen,
          utclbPreviewOpen,
          divingAnodePreviewOpen,
          divingMgiPreviewOpen,
          divingAcfmcPreviewOpen,
          divingPlcoPreviewOpen,
          rovRwdiPreviewOpen,
          incompleteFlaggedPreviewOpen,
          divingDcasnUwPreviewOpen,
          divingDcasnTsPreviewOpen,
          divingDcondUwPreviewOpen,
          divingDcondTsPreviewOpen,
          divingJtisiPreviewOpen,
          divingJtisiDetailPreviewOpen,
          divingItisiPreviewOpen,
          divingItisiDetailPreviewOpen,
          divingItemReportPreviewOpen,
          divingItmainReportPreviewOpen,
          isReportWizardOpen,
          reportConfig,
          seabedTemplateType,
        }}
        setters={{
          setIsDiveSetupOpen,
          setEditingAttachment,
          setEditingEvent,
          setLastStartEventForEdit,
          setIsMovementLogOpen,
          setIsEditTapeOpen,
          setEditTapeDeploymentId,
          setEditTapeNo,
          setEditTapeChapter,
          setEditTapeStatus,
          setEditTapeRemarks,
          setIsNewTapeOpen,
          setIsPipelineMapOpen,
          setNewTapeNo,
          setNewTapeChapter,
          setNewTapeRemarks,
          setCalibrationDialogOpen,
          setRovCalibrationDialogOpen,
          setCompSpecDialogOpen,
          setPreviewOpen,
          setMPreviewOpen,
          setRmgiPreviewOpen,
          setFmdPreviewOpen,
          setDivingFmdPreviewOpen,
          setDivingScourPreviewOpen,
          setDivingScourSketchPreviewOpen,
          setDivingScourSketchV2PreviewOpen,
          setDivingMeasuPreviewOpen,
          setDivingRrisiPreviewOpen,
          setDivingRrisiDetailPreviewOpen,
          setDivingJtisiPreviewOpen,
          setDivingJtisiDetailPreviewOpen,
          setDivingItisiPreviewOpen,
          setDivingItisiDetailPreviewOpen,
          setDivingItemReportPreviewOpen,
          setDivingItmainReportPreviewOpen,
          setUtwtPreviewOpen,
          setSzciPreviewOpen,
          setIsGalleryOpen,
          setViewingRecordAttachments,
          setIsAttachmentManagerOpen,
          setShowCriteriaConfirm,
          setRscorPreviewOpen,
          setRscorV2PreviewOpen,
          setRscorSurveyPreviewOpen,
          setAnodePreviewOpen,
          setAnodeRsaniPreviewOpen,
          setCpPreviewOpen,
          setRswniPreviewOpen,
          setRovRicmiPreviewOpen,
          setDivingAnmainPreviewOpen,
          setRgviPreviewOpen,
          setRcondSketchPreviewOpen,
          setShowRemovalConfirm,
          setPendingReclass,
          setElevationSuggestion,
          setShowTaskSelector,
          setAddTaskSearch,
          setShowCompSelector,
          setCompSelectorSearch,
          setSelectorShowAll,
          setIsSeabedGuiOpen,
          setBlPreviewOpen,
          setRgPreviewOpen,
          setSgPreviewOpen,
          setCuPreviewOpen,
          setPhotographyPreviewOpen,
          setPhotographyLogPreviewOpen,
          setVideoLogPreviewOpen,
          setSeabedPreviewOpen,
          setSeabedDetailPreviewOpen,
          setSeabedGasDetailPreviewOpen,
          setSeabedCraterDetailPreviewOpen,
          setRcondPreviewOpen,
          setRcasnPreviewOpen,
          setRcasnSketchPreviewOpen,
          setPipelineDefectSummaryPreviewOpen,
          setPipelineEventSketchPreviewOpen,
          setNavigPreviewOpen,
          setRrisiPreviewOpen,
          setRrisiDetailPreviewOpen,
          setJtisiPreviewOpen,
          setJtisiDetailPreviewOpen,
          setItisiPreviewOpen,
          setItisiDetailPreviewOpen,
          setGvinsPreviewOpen,
          setBsinsPreviewOpen,
          setCvinsPreviewOpen,
          setCleanPreviewOpen,
          setMpinsPreviewOpen,
          setUtwtkPreviewOpen,
          setSzonePreviewOpen,
          setCpsurvDivingPreviewOpen,
          setCpclbPreviewOpen,
          setUtclbPreviewOpen,
          setDivingAnodePreviewOpen,
          setDivingMgiPreviewOpen,
          setDivingAcfmcPreviewOpen,
          setDivingPlcoPreviewOpen,
          setRovRwdiPreviewOpen,
          setIncompleteFlaggedPreviewOpen,
          setDivingDcasnUwPreviewOpen,
          setDivingDcasnTsPreviewOpen,
          setDivingDcondUwPreviewOpen,
          setDivingDcondTsPreviewOpen,
          setIsReportWizardOpen,
          setReportConfig,
        }}
        handlers={{
          handleEditEventSave,
          handleSaveTapeEdit,
          handleRegisterAnomaly,
          handleConfirmRemoval,
          confirmReclassification,
          applyComponentChange,
          handleTaskChange,
          handleComponentSelection,
          handleExternalFileUpload,
          handleLinkToRecord,
          syncDeploymentState,
          fetchDeployments,
          queryClient,
          generateAnomalyReport,
          generateAnomalyReportBlob,
          generateMGIReportBlob,
          generateRMGIReportBlob,
          generateFMDReportBlob,
          generateDivingFMDReport,
          generateDivingFMDReportBlob,
          generateDivingScourReport,
          generateDivingScourReportBlob,
          generateDivingScourSketchReport,
          generateDivingScourSketchReportBlob,
          generateDivingScourSketchV2Report,
          generateDivingScourSketchV2ReportBlob,
          generateDivingMEASUReport,
          generateDivingMEASUReportBlob,
          generateDivingRRISIReport,
          generateDivingRRISIReportBlob,
          generateDivingRRISIDetailReport,
          generateDivingRRISIDetailReportBlob,
          generateDivingJTISIReport,
          generateDivingJTISIReportBlob,
          generateDivingJTISIDetailReport,
          generateDivingJTISIDetailReportBlob,
          generateDivingITISIReport,
          generateDivingITISIReportBlob,
          generateDivingITISIDetailReport,
          generateDivingITISIDetailReportBlob,
          generateUTWTReportBlob,
          generateSZCIReportBlob,
          generateRGReportBlob,
          generateSGReportBlob,
          generateCUReportBlob,
          generateBLReportBlob,
          generateRSCORReportBlob,
          generateRSCORV2ReportBlob,
          generateRSCORSurveyReportBlob,
          generateRRISIReportBlob,
          generateRRISIDetailReportBlob,
          generateJTISIReportBlob,
          generateJTISIDetailReportBlob,
          generateITISIReportBlob,
          generateITISIDetailReportBlob,
          generateAnodeReportBlob,
          generateAnodeRsaniReportBlob,
          generateCPReportBlob,
          generateRSWNIReport,
          generateRSWNIReportBlob,
          generateROVRICMIReport,
          generateROVRICMIReportBlob,
          generateDivingANMAINReport,
          generateDivingANMAINReportBlob,
          generateDivingItemReport,
          generateDivingItemReportBlob,
          generateDivingITMAINReport,
          generateDivingITMAINReportBlob,
          generateRGVIReportBlob,
          generateRCASNReportBlob,
          generateRCASNSketchReportBlob,
          generateRCONDReportBlob,
          generateRCONDSketchReportBlob,
          generatePipelineEventSketchReportBlob,
          generatePipelineDefectSummaryReport,
          generatePipelineDefectSummaryReportBlob,
          generateROVNavigReport,
          generateROVNavigReportBlob,
          generateSeabedReport,
          generateSeabedReportBlob,
          generateSeabedDetailReportBlob,
          generateSeabedGasDetailReportBlob,
          generateSeabedCraterDetailReportBlob,
          generatePhotographyReportBlob,
          generatePhotographyLogReportBlob,
          generateVideoLogReport,
          generateVideoLogReportBlob,
          generateGVINSReport,
          generateGVINSReportBlob,
          generateBSINSReport,
          generateBSINSReportBlob,
          generateCVINSReport,
          generateCVINSReportBlob,
          generateCLEANReport,
          generateCLEANReportBlob,
          generateMPINSReport,
          generateMPINSReportBlob,
          generateUTWTKReport,
          generateUTWTKReportBlob,
          generateJobPackSummaryReportBlob,
          generateInspectionSummaryReportBlob,
          generateInspectionSummaryGraphReportBlob,
          generateSZONEReportBlob,
          generateDivingCPSURVReport,
          generateDivingCPSURVReportBlob,
          generateCPCLBReportBlob,
          generateUTCLBReportBlob,
          generateDivingAnodeReportBlob,
          generateDivingMGIReportBlob,
          generateDivingACFMCReportBlob,
          generateDivingPLCOReportBlob,
          generateROVRWDIReportBlob,
          generateIncompleteFlaggedReport,
          generateIncompleteFlaggedReportBlob,
          generateDivingDCASNUWReport,
          generateDivingDCASNUWReportBlob,
          generateDivingDCASNTSReport,
          generateDivingDCASNTSReportBlob,
          generateDivingDCASNReport,
          generateDivingDCASNReportBlob,
          generateDivingDCONDUWReport,
          generateDivingDCONDUWReportBlob,
          generateDivingDCONDTSReport,
          generateDivingDCONDTSReportBlob,
          generateDivingDCONDReport,
          generateDivingDCONDReportBlob,
        }}
        refs={{
          fileInputRef,
        }}
      />

      <Dialog open={showVideoActionPrompt} onOpenChange={setShowVideoActionPrompt}>
        <DialogContent className="max-w-md bg-white dark:bg-slate-950 border-2 border-amber-500/30 shadow-2xl p-0 overflow-hidden">
          <DialogHeader className="p-4 bg-amber-500 dark:bg-amber-600/20 text-white dark:text-amber-400 space-y-1">
            <DialogTitle className="text-xs font-black uppercase tracking-widest opacity-80 mb-0 flex items-center gap-1.5">
              <Video className="w-4 h-4 animate-pulse" /> Video Recording Alert
            </DialogTitle>
            <DialogDescription className="text-sm font-bold text-slate-100 dark:text-slate-300">
              Diver or ROV action has left the worksite, but the video is still recording. How would you like to proceed?
            </DialogDescription>
          </DialogHeader>
          <div className="p-5 flex flex-col gap-3 bg-white dark:bg-slate-950">
            <Button
              className="w-full h-11 text-xs font-black uppercase tracking-wider bg-red-600 hover:bg-red-700 text-white shadow-lg shadow-red-600/20 border-b-4 border-red-800 transition-all active:scale-95"
              onClick={async () => {
                setShowVideoActionPrompt(false);
                await handleLogEvent("Stop Tape");
                if (isStreamRecording) {
                  handleStopStreamRecording();
                }
                toast.success("Stopped recording and logged STOP event.");
              }}
            >
              <Square className="w-4 h-4 mr-2" /> Stop Recording & Log Stop Event
            </Button>
            <Button
              className="w-full h-11 text-xs font-black uppercase tracking-wider bg-amber-500 hover:bg-amber-600 text-white shadow-lg shadow-amber-500/20 border-b-4 border-amber-700 transition-all active:scale-95"
              onClick={async () => {
                setShowVideoActionPrompt(false);
                await handleLogEvent("Pause");
                if (isStreamRecording) {
                  handlePauseStreamRecording();
                }
                toast.success("Paused recording and logged PAUSE event.");
              }}
            >
              <Pause className="w-4 h-4 mr-2" /> Pause Recording & Log Pause Event
            </Button>
            <Button
              variant="outline"
              className="w-full h-11 text-xs font-black uppercase tracking-wider border-slate-300 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-900 transition-all active:scale-95"
              onClick={() => {
                setShowVideoActionPrompt(false);
                toast.info("Continuing video recording (no event logged).");
              }}
            >
              <Play className="w-4 h-4 mr-2" /> Continue Recording
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
