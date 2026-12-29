"use client";

import React, { useState, useEffect, useMemo } from "react";
import {
  ClipboardCheck,
  Search,
  AlertCircle,
  CheckCircle2,
  Image as ImageIcon,
  Link as LinkIcon,
  Zap,
  Waves,
  SpellCheck,
  Database,
  Check,
  ChevronsUpDown,
  Building2,
  Boxes,
  RefreshCw,
  FileText,
  Sparkles,
  ClipboardList,
  AlertTriangle,
  CopyCheck,
  Video,
  Navigation,
  Eye,
  EyeOff,
  X,
} from "lucide-react";
import { useAtom } from "jotai";
import { urlId, urlType } from "@/utils/client-state";
import { createClient } from "@/utils/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

import { QaqcPriority, QaqcSectionId } from "./qaqc-types";
import { useQaqcSummary, GLOBAL_SEARCH_APPLICABLE } from "./useQaqcSummary";

// --- Section Components ---
import SpellCheckSection from "./sections/SpellCheck";
import AttachmentSection from "./sections/AttachmentMissing";
import AssociationSection from "./sections/AssociationMissing";
import CPReadingSection from "./sections/CPReading";
import EmptyFindingsSection from "./sections/EmptyFindings";
import MissingRequiredFieldsSection from "./sections/MissingRequiredFields";
import AnomalyValidationSection from "./sections/AnomalyValidation";
import DuplicateInconsistentSection from "./sections/DuplicateInconsistent";
import VideoLogValidationSection from "./sections/VideoLogValidation";
import DiveMovementValidationSection from "./sections/DiveMovementValidation";
import SowValidationSection from "./sections/SowValidation";
import SeabedSurveySection from "./sections/SeabedSurvey";
import InventoryCheckingSection from "./sections/InventoryChecking";
import ExecutiveSummaryValidationSection from "./sections/ExecutiveSummaryValidation";

interface DashboardCardConfig {
  id: QaqcSectionId;
  label: string;
  shortDesc: string;
  priority: QaqcPriority;
  icon: React.ComponentType<{ className?: string }>;
  accentText: string;
  accentBg: string;
  activeRing: string;
}

const PRIORITY_STYLES: Record<
  QaqcPriority,
  {
    badge: string;
    dot: string;
    pillActive: string;
    pillIdle: string;
    cardTint: string;
  }
> = {
  Critical: {
    badge:
      "bg-rose-100 text-rose-700 border-rose-200 dark:bg-rose-950/70 dark:text-rose-300 dark:border-rose-800/80",
    dot: "bg-rose-500",
    pillActive:
      "bg-rose-600 text-white border-rose-600 hover:bg-rose-700",
    pillIdle:
      "bg-rose-50/70 text-rose-700 border-rose-200 hover:bg-rose-100 dark:bg-rose-950/30 dark:text-rose-300 dark:border-rose-800/70 dark:hover:bg-rose-950/50",
    cardTint: "border-rose-200/80 dark:border-rose-900/60",
  },
  Warning: {
    badge:
      "bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/70 dark:text-amber-300 dark:border-amber-800/80",
    dot: "bg-amber-500",
    pillActive:
      "bg-amber-600 text-white border-amber-600 hover:bg-amber-700",
    pillIdle:
      "bg-amber-50/70 text-amber-800 border-amber-200 hover:bg-amber-100 dark:bg-amber-950/30 dark:text-amber-300 dark:border-amber-800/70 dark:hover:bg-amber-950/50",
    cardTint: "border-amber-200/80 dark:border-amber-900/60",
  },
  Suggestion: {
    badge:
      "bg-blue-100 text-blue-700 border-blue-200 dark:bg-blue-950/70 dark:text-blue-300 dark:border-blue-800/80",
    dot: "bg-blue-500",
    pillActive:
      "bg-blue-600 text-white border-blue-600 hover:bg-blue-700",
    pillIdle:
      "bg-blue-50/70 text-blue-700 border-blue-200 hover:bg-blue-100 dark:bg-blue-950/30 dark:text-blue-300 dark:border-blue-800/70 dark:hover:bg-blue-950/50",
    cardTint: "border-blue-200/80 dark:border-blue-900/60",
  },
};

const DASHBOARD_CARDS: DashboardCardConfig[] = [
  {
    id: "findings",
    label: "Empty Findings",
    shortDesc: "Missing observations",
    priority: "Critical",
    icon: AlertCircle,
    accentText: "text-rose-600 dark:text-rose-400",
    accentBg: "bg-rose-50 dark:bg-rose-950/60",
    activeRing: "ring-2 ring-rose-500 border-rose-500 dark:border-rose-400 bg-rose-50/40 dark:bg-rose-950/30",
  },
  {
    id: "required_fields",
    label: "Missing Fields",
    shortDesc: "Required task fields",
    priority: "Critical",
    icon: ClipboardList,
    accentText: "text-rose-600 dark:text-rose-400",
    accentBg: "bg-rose-50 dark:bg-rose-950/60",
    activeRing: "ring-2 ring-rose-500 border-rose-500 dark:border-rose-400 bg-rose-50/40 dark:bg-rose-950/30",
  },
  {
    id: "anomalies",
    label: "Anomaly Check",
    shortDesc: "Ref, priority & match",
    priority: "Critical",
    icon: AlertTriangle,
    accentText: "text-rose-600 dark:text-rose-400",
    accentBg: "bg-rose-50 dark:bg-rose-950/60",
    activeRing: "ring-2 ring-rose-500 border-rose-500 dark:border-rose-400 bg-rose-50/40 dark:bg-rose-950/30",
  },
  {
    id: "sow_validation",
    label: "SOW & Tasks",
    shortDesc: "SOW status & QID sync",
    priority: "Critical",
    icon: ClipboardCheck,
    accentText: "text-rose-600 dark:text-rose-400",
    accentBg: "bg-rose-50 dark:bg-rose-950/60",
    activeRing: "ring-2 ring-rose-500 border-rose-500 dark:border-rose-400 bg-rose-50/40 dark:bg-rose-950/30",
  },
  {
    id: "cp",
    label: "CP Readings",
    shortDesc: "Polarity & missing",
    priority: "Critical",
    icon: Zap,
    accentText: "text-rose-600 dark:text-rose-400",
    accentBg: "bg-rose-50 dark:bg-rose-950/60",
    activeRing: "ring-2 ring-rose-500 border-rose-500 dark:border-rose-400 bg-rose-50/40 dark:bg-rose-950/30",
  },
  {
    id: "attachments",
    label: "Attachments",
    shortDesc: "Photo & video media",
    priority: "Critical",
    icon: ImageIcon,
    accentText: "text-purple-600 dark:text-purple-400",
    accentBg: "bg-purple-50 dark:bg-purple-950/60",
    activeRing: "ring-2 ring-purple-500 border-purple-500 dark:border-purple-400 bg-purple-50/40 dark:bg-purple-950/30",
  },
  {
    id: "inventory",
    label: "Inventory Check",
    shortDesc: "Spec vs DB vs SOW",
    priority: "Warning",
    icon: Boxes,
    accentText: "text-amber-600 dark:text-amber-400",
    accentBg: "bg-amber-50 dark:bg-amber-950/60",
    activeRing: "ring-2 ring-amber-500 border-amber-500 dark:border-amber-400 bg-amber-50/40 dark:bg-amber-950/30",
  },
  {
    id: "association",
    label: "QID Association",
    shortDesc: "Secondary comp links",
    priority: "Warning",
    icon: LinkIcon,
    accentText: "text-amber-600 dark:text-amber-400",
    accentBg: "bg-amber-50 dark:bg-amber-950/60",
    activeRing: "ring-2 ring-amber-500 border-amber-500 dark:border-amber-400 bg-amber-50/40 dark:bg-amber-950/30",
  },
  {
    id: "duplicates",
    label: "Duplicates & Conflicts",
    shortDesc: "Repeats & mismatches",
    priority: "Warning",
    icon: CopyCheck,
    accentText: "text-amber-600 dark:text-amber-400",
    accentBg: "bg-amber-50 dark:bg-amber-950/60",
    activeRing: "ring-2 ring-amber-500 border-amber-500 dark:border-amber-400 bg-amber-50/40 dark:bg-amber-950/30",
  },
  {
    id: "video_logs",
    label: "Video Logs",
    shortDesc: "ROV & Diving timelines",
    priority: "Warning",
    icon: Video,
    accentText: "text-amber-600 dark:text-amber-400",
    accentBg: "bg-amber-50 dark:bg-amber-950/60",
    activeRing: "ring-2 ring-amber-500 border-amber-500 dark:border-amber-400 bg-amber-50/40 dark:bg-amber-950/30",
  },
  {
    id: "dive_movements",
    label: "Dive Movements",
    shortDesc: "ROV & Diver sequences",
    priority: "Warning",
    icon: Navigation,
    accentText: "text-amber-600 dark:text-amber-400",
    accentBg: "bg-amber-50 dark:bg-amber-950/60",
    activeRing: "ring-2 ring-amber-500 border-amber-500 dark:border-amber-400 bg-amber-50/40 dark:bg-amber-950/30",
  },
  {
    id: "seabed",
    label: "Seabed Survey",
    shortDesc: "Debris classification",
    priority: "Warning",
    icon: Waves,
    accentText: "text-cyan-600 dark:text-cyan-400",
    accentBg: "bg-cyan-50 dark:bg-cyan-950/60",
    activeRing: "ring-2 ring-cyan-500 border-cyan-500 dark:border-cyan-400 bg-cyan-50/40 dark:bg-cyan-950/30",
  },
  {
    id: "spellcheck",
    label: "Spelling & Grammar",
    shortDesc: "Sentence & typo check",
    priority: "Suggestion",
    icon: SpellCheck,
    accentText: "text-blue-600 dark:text-blue-400",
    accentBg: "bg-blue-50 dark:bg-blue-950/60",
    activeRing: "ring-2 ring-blue-500 border-blue-500 dark:border-blue-400 bg-blue-50/40 dark:bg-blue-950/30",
  },
  {
    id: "exsum",
    label: "Executive Summary",
    shortDesc: "EXSUM pre-final check",
    priority: "Warning",
    icon: FileText,
    accentText: "text-amber-600 dark:text-amber-400",
    accentBg: "bg-amber-50 dark:bg-amber-950/60",
    activeRing: "ring-2 ring-amber-500 border-amber-500 dark:border-amber-400 bg-amber-50/40 dark:bg-amber-950/30",
  },
];

export default function QAQCPage() {
  const [loading, setLoading] = useState(true);
  const [activeSection, setActiveSection] = useState<QaqcSectionId>("findings");
  const [priorityFilter, setPriorityFilter] = useState<"ALL" | QaqcPriority>("ALL");
  const [hideClean, setHideClean] = useState(true);
  const [globalSearch, setGlobalSearch] = useState("");

  // Raw data from Supabase
  const [rawSows, setRawSows] = useState<any[]>([]);
  const [rawJobpacks, setRawJobpacks] = useState<any[]>([]);
  const [allStructures, setAllStructures] = useState<any[]>([]);

  // Selection states
  const [selectedStructure, setSelectedStructure] = useState<string>("");
  const [selectedJobpack, setSelectedJobpack] = useState<string>("");
  const [selectedReportId, setSelectedReportId] = useState<string>("");

  // Search & Popover states
  const [structSearch, setStructSearch] = useState("");
  const [structOpen, setStructOpen] = useState(false);

  const [jpSearch, setJpSearch] = useState("");
  const [jpOpen, setJpOpen] = useState(false);

  // Derived arrays
  const [jobpacks, setJobpacks] = useState<any[]>([]);
  const [reportItems, setReportItems] = useState<any[]>([]);

  // Global state sync
  const [, setGlobalStructureId] = useAtom(urlId);
  const [, setGlobalStructureType] = useAtom(urlType);

  const supabase = createClient();

  useEffect(() => {
    fetchInitialData();
  }, []);

  const fetchInitialData = async () => {
    setLoading(true);
    try {
      const { data: sows, error: sowErr } = await supabase
        .from("u_sow")
        .select("id, jobpack_id, structure_id, structure_title, structure_type, report_numbers");
      if (sowErr) throw sowErr;
      setRawSows(sows || []);

      const { data: jps, error: jpErr } = await supabase
        .from("jobpack")
        .select("id, name, metadata, created_at");
      if (jpErr) throw jpErr;
      setRawJobpacks(jps || []);

      const structMap = new Map<string, { id: string; name: string; type: string }>();
      (sows || []).forEach((sow) => {
        if (sow.structure_id) {
          const idStr = sow.structure_id.toString();
          if (!structMap.has(idStr)) {
            const rawType = (sow.structure_type || "Platform").trim();
            const typeNorm = rawType.charAt(0).toUpperCase() + rawType.slice(1).toLowerCase();
            structMap.set(idStr, {
              id: idStr,
              name: sow.structure_title || `Structure ${idStr}`,
              type: typeNorm,
            });
          }
        }
      });

      setAllStructures(Array.from(structMap.values()));
    } catch (err: any) {
      toast.error("Failed to load QA-QC data");
    } finally {
      setLoading(false);
    }
  };

  // 1. Grouped & Sorted Structures
  const filteredStructures = allStructures.filter(
    (s) =>
      s.name.toLowerCase().includes(structSearch.toLowerCase()) ||
      s.type.toLowerCase().includes(structSearch.toLowerCase())
  );

  const groupedStructureTypes = useMemo(() => {
    const map = new Map<string, typeof allStructures>();
    filteredStructures.forEach((s) => {
      const t = s.type || "Platform";
      if (!map.has(t)) map.set(t, []);
      map.get(t)!.push(s);
    });
    map.forEach((items) => {
      items.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true }));
    });
    const sortedTypes = Array.from(map.keys()).sort((a, b) => a.localeCompare(b));
    return sortedTypes.map((type) => ({ type, items: map.get(type)! }));
  }, [filteredStructures]);

  const selectedStructureName = allStructures.find((s) => s.id === selectedStructure)?.name || "Select Structure";

  // 2. When Structure is selected -> populate assigned jobpacks
  useEffect(() => {
    if (selectedStructure) {
      setSelectedJobpack("");
      setSelectedReportId("");
      setGlobalStructureId(parseInt(selectedStructure));

      const struct = allStructures.find((s) => s.id === selectedStructure);
      if (struct) {
        setGlobalStructureType(struct.type || "platform");
      }

      const assignedSows = rawSows.filter((s) => s.structure_id?.toString() === selectedStructure);
      const assignedJpIds = new Set(assignedSows.map((s) => s.jobpack_id?.toString()).filter(Boolean));

      const assignedJps = rawJobpacks
        .filter((jp) => assignedJpIds.has(jp.id.toString()))
        .map((jp: any) => {
          const meta = jp.metadata || {};
          const start_date = meta.istart || meta.start_date || jp.start_date;
          let year = "Unknown Year";
          if (start_date) {
            const match = String(start_date).match(/^(\d{4})/);
            if (match) year = match[1];
          }
          if (year === "Unknown Year" && jp.year) year = String(jp.year);
          if (year === "Unknown Year" && jp.name) {
            const match = String(jp.name).match(/\b(19\d{2}|20\d{2})\b/);
            if (match) year = match[1];
          }
          if (year === "Unknown Year" && jp.created_at) {
            const match = String(jp.created_at).match(/^(\d{4})/);
            if (match) year = match[1];
          }
          return { ...jp, year, rawDate: start_date || jp.created_at || "" };
        });

      assignedJps.sort((a: any, b: any) => {
        if (a.rawDate && b.rawDate) return b.rawDate.localeCompare(a.rawDate);
        return Number(b.id) - Number(a.id);
      });

      setJobpacks(assignedJps);
      if (assignedJps.length === 1) {
        setSelectedJobpack(assignedJps[0].id.toString());
      }
    } else {
      setJobpacks([]);
      setSelectedJobpack("");
      setSelectedReportId("");
      setGlobalStructureId(0);
      setGlobalStructureType("");
    }
  }, [selectedStructure, rawSows, rawJobpacks, allStructures]);

  // 3. Grouped & Sorted Jobpacks
  const filteredJobpacks = jobpacks.filter(
    (jp) =>
      jp.name.toLowerCase().includes(jpSearch.toLowerCase()) ||
      jp.year.toLowerCase().includes(jpSearch.toLowerCase())
  );

  const groupedYears = useMemo(() => {
    const map = new Map<string, any[]>();
    filteredJobpacks.forEach((jp) => {
      const y = jp.year || "Unknown Year";
      if (!map.has(y)) map.set(y, []);
      map.get(y)!.push(jp);
    });
    const sortedYears = Array.from(map.keys()).sort((a, b) => {
      if (a === "Unknown Year") return 1;
      if (b === "Unknown Year") return -1;
      return b.localeCompare(a, undefined, { numeric: true });
    });
    return sortedYears.map((year) => ({ year, items: map.get(year)! }));
  }, [filteredJobpacks]);

  const selectedJobpackName = jobpacks.find((jp) => jp.id.toString() === selectedJobpack)?.name || "Select Jobpack";

  // 4. When Jobpack is selected -> populate SOW report numbers
  useEffect(() => {
    if (selectedStructure && selectedJobpack) {
      setSelectedReportId("");
      const matchedSows = rawSows.filter(
        (s) => s.structure_id?.toString() === selectedStructure && s.jobpack_id?.toString() === selectedJobpack
      );

      const exploded: any[] = [];
      matchedSows.forEach((sow) => {
        if (Array.isArray(sow.report_numbers)) {
          sow.report_numbers.forEach((r: any) => {
            exploded.push({
              sowId: sow.id,
              reportNumber: r.number || r.date,
              label: r.number || r.date,
              fullId: `${sow.id}:${r.number || r.date}`,
            });
          });
        } else if (typeof sow.report_numbers === "string" && sow.report_numbers) {
          exploded.push({
            sowId: sow.id,
            reportNumber: sow.report_numbers,
            label: sow.report_numbers,
            fullId: `${sow.id}:${sow.report_numbers}`,
          });
        }
      });

      setReportItems(exploded);
      if (exploded.length === 1) {
        setSelectedReportId(exploded[0].fullId);
      }
    } else {
      setReportItems([]);
      setSelectedReportId("");
    }
  }, [selectedStructure, selectedJobpack, rawSows]);

  const [currentSowId, currentReportNo] = selectedReportId ? selectedReportId.split(":") : ["", ""];
  const hasContext = Boolean(selectedStructure && selectedJobpack && selectedReportId);

  const hasGlobalSearch = globalSearch.trim().length > 0;

  // Live summary counts for the top dashboard (filtered instantaneously when globalSearch is set)
  const { counts, rawCounts, loadingCounts, updateCount, refreshSummary } = useQaqcSummary(
    selectedJobpack,
    selectedStructure,
    currentSowId,
    currentReportNo,
    globalSearch
  );

  const summaryStats = useMemo(() => {
    const rawValues = Object.values(rawCounts);
    const loadedRaw = rawValues.filter((v): v is number => v !== null);
    const cleanCategories = loadedRaw.filter((v) => v === 0).length;
    const progressPct =
      loadedRaw.length > 0 ? Math.round((cleanCategories / DASHBOARD_CARDS.length) * 100) : 0;

    let totalIssues = 0;
    let hiddenCleanCount = 0;
    let excludedCount = 0;
    const byPriority: Record<QaqcPriority, number> = {
      Critical: 0,
      Warning: 0,
      Suggestion: 0,
    };

    DASHBOARD_CARDS.forEach((card) => {
      if (hasGlobalSearch && !GLOBAL_SEARCH_APPLICABLE[card.id]) {
        excludedCount++;
        return;
      }
      const c = counts[card.id];
      if (typeof c === "number") {
        totalIssues += c;
        byPriority[card.priority] += c;
        if (c === 0) hiddenCleanCount++;
      }
    });

    return {
      totalIssues,
      cleanCategories,
      hiddenCleanCount,
      excludedCount,
      progressPct,
      isReady: loadedRaw.length === DASHBOARD_CARDS.length,
      byPriority,
    };
  }, [counts, rawCounts, hasGlobalSearch]);

  const visibleDashboardCards = useMemo(() => {
    return DASHBOARD_CARDS.filter((card) => {
      // 1. Skip tools where global search is not applicable
      if (hasGlobalSearch && !GLOBAL_SEARCH_APPLICABLE[card.id]) return false;
      // 2. Priority filter
      if (priorityFilter !== "ALL" && card.priority !== priorityFilter) return false;
      // 3. Hide 0-count (clean / no match) tools when hideClean is enabled
      const c = counts[card.id];
      if (hideClean && c === 0) return false;
      return true;
    });
  }, [priorityFilter, hideClean, counts, hasGlobalSearch]);

  // Keep activeSection pointing to a visible card whenever filters/counts change
  useEffect(() => {
    if (!hasContext) return;
    if (visibleDashboardCards.length === 0) return;
    const stillVisible = visibleDashboardCards.some((c) => c.id === activeSection);
    if (!stillVisible) {
      setActiveSection(visibleDashboardCards[0].id);
    }
  }, [visibleDashboardCards, activeSection, hasContext]);

  return (
    <div className="flex flex-col h-full overflow-y-auto bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 w-full border-b border-slate-200/80 dark:border-slate-800/80 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md px-6 py-3.5">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="p-2.5 bg-gradient-to-br from-blue-600 to-indigo-600 rounded-xl shadow-md shadow-blue-600/20">
                <ClipboardCheck className="h-5 w-5 text-white" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
                    QA-QC Workbench
                  </h1>
                  <Badge
                    variant="outline"
                    className="hidden sm:inline-flex text-[10px] font-bold uppercase tracking-wider bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800"
                  >
                    Data Integrity
                  </Badge>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Inspection Data Validation, Grammar Review & Inventory Audit
                </p>
              </div>
            </div>
          </div>

          {/* Context Selectors */}
          <div className="flex flex-wrap items-center gap-2.5">
            {/* 1. Structure Popover */}
            <Popover open={structOpen} onOpenChange={setStructOpen}>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  role="combobox"
                  aria-expanded={structOpen}
                  disabled={loading}
                  className="w-[230px] justify-between h-9 bg-white dark:bg-slate-800/90 border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 rounded-xl"
                >
                  <span className="truncate flex items-center gap-2">
                    <Building2 className="h-3.5 w-3.5 text-blue-500 shrink-0" />
                    <span className="truncate">{selectedStructureName}</span>
                  </span>
                  <ChevronsUpDown className="ml-2 h-3.5 w-3.5 shrink-0 opacity-50" />
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-[300px] p-0" align="start">
                <div className="flex items-center border-b border-slate-200 dark:border-slate-800 px-3 py-2 bg-slate-50 dark:bg-slate-900">
                  <Search className="mr-2 h-4 w-4 shrink-0 opacity-50 text-slate-500" />
                  <input
                    placeholder="Search structure..."
                    className="flex h-8 w-full rounded-md bg-transparent text-sm outline-none placeholder:text-muted-foreground"
                    value={structSearch}
                    onChange={(e) => setStructSearch(e.target.value)}
                  />
                  {structSearch && (
                    <button
                      onClick={() => setStructSearch("")}
                      className="text-xs text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 font-semibold px-1"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <div className="max-h-[350px] overflow-y-auto p-1.5 custom-scrollbar">
                  {groupedStructureTypes.length === 0 ? (
                    <p className="p-4 text-center text-sm text-muted-foreground">No structure found.</p>
                  ) : (
                    groupedStructureTypes.map(({ type, items }) => (
                      <div key={type} className="mb-2 last:mb-0">
                        <div className="px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 rounded-md mb-1 flex justify-between items-center">
                          <span>{type}</span>
                          <Badge variant="secondary" className="text-[9px] px-1.5 py-0 h-3.5 font-bold">
                            {items.length}
                          </Badge>
                        </div>
                        {items.map((s) => {
                          const isSelected = selectedStructure === s.id;
                          return (
                            <div
                              key={s.id}
                              className={cn(
                                "relative flex cursor-pointer select-none items-center justify-between rounded-md px-2.5 py-2 text-sm outline-none hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors my-0.5",
                                isSelected && "bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 font-bold"
                              )}
                              onClick={() => {
                                setSelectedStructure(s.id);
                                setStructOpen(false);
                                setStructSearch("");
                              }}
                            >
                              <div className="flex items-center min-w-0 pr-2">
                                <Check
                                  className={cn(
                                    "mr-2 h-4 w-4 shrink-0",
                                    isSelected ? "opacity-100 text-blue-600 dark:text-blue-400" : "opacity-0"
                                  )}
                                />
                                <span className="truncate">{s.name}</span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ))
                  )}
                </div>
              </PopoverContent>
            </Popover>

            {/* 2. Jobpack Popover */}
            <Popover open={jpOpen} onOpenChange={setJpOpen}>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  role="combobox"
                  aria-expanded={jpOpen}
                  disabled={!selectedStructure}
                  className="w-[230px] justify-between h-9 bg-white dark:bg-slate-800/90 border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 rounded-xl disabled:opacity-50"
                >
                  <span className="truncate">{selectedJobpackName}</span>
                  <ChevronsUpDown className="ml-2 h-3.5 w-3.5 shrink-0 opacity-50" />
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-[300px] p-0" align="start">
                <div className="flex items-center border-b border-slate-200 dark:border-slate-800 px-3 py-2 bg-slate-50 dark:bg-slate-900">
                  <Search className="mr-2 h-4 w-4 shrink-0 opacity-50 text-slate-500" />
                  <input
                    placeholder="Search jobpack or year..."
                    className="flex h-8 w-full rounded-md bg-transparent text-sm outline-none placeholder:text-muted-foreground"
                    value={jpSearch}
                    onChange={(e) => setJpSearch(e.target.value)}
                  />
                  {jpSearch && (
                    <button
                      onClick={() => setJpSearch("")}
                      className="text-xs text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 font-semibold px-1"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <div className="max-h-[350px] overflow-y-auto p-1.5 custom-scrollbar">
                  {groupedYears.length === 0 ? (
                    <p className="p-4 text-center text-sm text-muted-foreground">No jobpacks assigned to this structure.</p>
                  ) : (
                    groupedYears.map(({ year, items }) => (
                      <div key={year} className="mb-2 last:mb-0">
                        <div className="px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 rounded-md mb-1 flex justify-between items-center">
                          <span>{year === "Unknown Year" ? year : `Year ${year}`}</span>
                          <Badge variant="secondary" className="text-[9px] px-1.5 py-0 h-3.5 font-bold">
                            {items.length}
                          </Badge>
                        </div>
                        {items.map((jp) => {
                          const isSelected = selectedJobpack === jp.id.toString();
                          return (
                            <div
                              key={jp.id}
                              className={cn(
                                "relative flex cursor-pointer select-none items-center justify-between rounded-md px-2.5 py-2 text-sm outline-none hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors my-0.5",
                                isSelected && "bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 font-bold"
                              )}
                              onClick={() => {
                                setSelectedJobpack(jp.id.toString());
                                setJpOpen(false);
                                setJpSearch("");
                              }}
                            >
                              <div className="flex items-center min-w-0 pr-2">
                                <Check
                                  className={cn(
                                    "mr-2 h-4 w-4 shrink-0",
                                    isSelected ? "opacity-100 text-blue-600 dark:text-blue-400" : "opacity-0"
                                  )}
                                />
                                <span className="truncate">{jp.name}</span>
                              </div>
                              {jp.rawDate && (
                                <span className="text-[10px] text-slate-400 dark:text-slate-500 font-normal shrink-0 font-mono">
                                  {jp.rawDate.substring(0, 10)}
                                </span>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    ))
                  )}
                </div>
              </PopoverContent>
            </Popover>

            {/* 3. Report No Select */}
            <div className="w-[185px]">
              <Select value={selectedReportId} onValueChange={setSelectedReportId} disabled={!selectedJobpack}>
                <SelectTrigger className="h-9 rounded-xl bg-white dark:bg-slate-800/90 border-slate-200 dark:border-slate-700 text-xs font-semibold disabled:opacity-50">
                  <div className="flex items-center gap-1.5 truncate">
                    <FileText className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                    <SelectValue placeholder="Select Report No" />
                  </div>
                </SelectTrigger>
                <SelectContent>
                  {reportItems.map((item) => (
                    <SelectItem key={item.fullId} value={item.fullId}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 p-4 sm:p-6 max-w-[1600px] w-full mx-auto space-y-5">
        {!hasContext ? (
          <div className="flex flex-col items-center justify-center py-24 text-center space-y-4 rounded-2xl border border-dashed border-slate-300 dark:border-slate-800 bg-white/60 dark:bg-slate-900/40">
            <div className="p-5 bg-blue-50 dark:bg-blue-950/50 rounded-2xl border border-blue-100 dark:border-blue-900/60">
              <Database className="h-10 w-10 text-blue-600 dark:text-blue-400" />
            </div>
            <div className="max-w-md px-4">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                Select Inspection Context
              </h3>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-1.5">
                Choose a <span className="font-semibold text-slate-700 dark:text-slate-300">Structure</span>,{" "}
                <span className="font-semibold text-slate-700 dark:text-slate-300">Jobpack</span>, and{" "}
                <span className="font-semibold text-slate-700 dark:text-slate-300">Report No</span> above to load the QA-QC summary dashboard and run validation checks.
              </p>
            </div>
          </div>
        ) : (
          <>
            {/* Top QA-QC Summary Dashboard */}
            <section className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm p-4 sm:p-5 space-y-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/70 dark:border-emerald-800/60">
                    <Sparkles className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                        QA-QC Summary Dashboard
                      </h2>
                      <Badge variant="secondary" className="text-[11px] font-semibold">
                        {selectedStructureName} • {currentReportNo}
                      </Badge>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {summaryStats.isReady
                        ? hasGlobalSearch
                          ? `${summaryStats.totalIssues} matching issue${summaryStats.totalIssues === 1 ? "" : "s"} for "${globalSearch.trim()}" across ${DASHBOARD_CARDS.length - summaryStats.excludedCount - summaryStats.hiddenCleanCount} applicable check${DASHBOARD_CARDS.length - summaryStats.excludedCount - summaryStats.hiddenCleanCount === 1 ? "" : "s"}${summaryStats.excludedCount > 0 ? ` (${summaryStats.excludedCount} non-applicable skipped)` : ""}.`
                          : summaryStats.totalIssues === 0
                            ? `All ${DASHBOARD_CARDS.length} validation checks passed with zero open issues.`
                            : `${summaryStats.totalIssues} total issue${summaryStats.totalIssues === 1 ? "" : "s"} detected across ${DASHBOARD_CARDS.length - summaryStats.cleanCategories} check${DASHBOARD_CARDS.length - summaryStats.cleanCategories === 1 ? "" : "s"}. Select a card below to review and fix.`
                        : "Scanning inspection records and calculating issue counts..."}
                    </p>
                  </div>
                </div>

                {/* Progress Bar + Refresh */}
                <div className="flex items-center gap-3">
                  <div className="flex items-center gap-2.5 min-w-[180px]">
                    <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      Clean Checks
                    </span>
                    <div className="flex-1 h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-emerald-500 dark:bg-emerald-400 transition-all duration-500 rounded-full"
                        style={{ width: `${summaryStats.progressPct}%` }}
                      />
                    </div>
                    <span className="text-xs font-bold font-mono text-emerald-600 dark:text-emerald-400">
                      {summaryStats.cleanCategories}/{DASHBOARD_CARDS.length}
                    </span>
                  </div>

                  <Button
                    variant="outline"
                    size="sm"
                    onClick={refreshSummary}
                    disabled={loadingCounts}
                    className="h-8 rounded-lg text-xs font-semibold gap-1.5 border-slate-200 dark:border-slate-700"
                  >
                    <RefreshCw className={cn("h-3.5 w-3.5", loadingCounts && "animate-spin")} />
                    <span className="hidden sm:inline">Recalculate</span>
                  </Button>
                </div>
              </div>

              {/* Global Search + Priority Filter + Show/Hide Clean Bar */}
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800/80">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mr-1">
                    Priority:
                  </span>
                  <button
                    type="button"
                    onClick={() => setPriorityFilter("ALL")}
                    className={cn(
                      "px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors",
                      priorityFilter === "ALL"
                        ? "bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900 dark:border-slate-100"
                        : "bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800"
                    )}
                  >
                    All ({summaryStats.totalIssues})
                  </button>
                  {(["Critical", "Warning", "Suggestion"] as QaqcPriority[]).map((prio) => {
                    const st = PRIORITY_STYLES[prio];
                    const isSelected = priorityFilter === prio;
                    return (
                      <button
                        key={prio}
                        type="button"
                        onClick={() => {
                          setPriorityFilter(prio);
                        }}
                        className={cn(
                          "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors",
                          isSelected ? st.pillActive : st.pillIdle
                        )}
                      >
                        <span className={cn("h-2 w-2 rounded-full", isSelected ? "bg-white" : st.dot)} />
                        <span>{prio}</span>
                        <span className="font-mono font-bold">({summaryStats.byPriority[prio]})</span>
                      </button>
                    );
                  })}
                </div>

                {/* Right controls: Global Item Search & Hide/Show Clean Toggle */}
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative flex-1 sm:flex-none sm:w-[260px]">
                    <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400 pointer-events-none" />
                    <input
                      type="text"
                      value={globalSearch}
                      onChange={(e) => setGlobalSearch(e.target.value)}
                      placeholder="Global search (e.g. Ban001, ref no)..."
                      className="h-8 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/60 pl-8 pr-7 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-500"
                    />
                    {hasGlobalSearch && (
                      <button
                        type="button"
                        onClick={() => setGlobalSearch("")}
                        title="Clear global search"
                        className="absolute right-2 top-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  <Button
                    type="button"
                    variant={hideClean ? "outline" : "secondary"}
                    size="sm"
                    onClick={() => setHideClean((prev) => !prev)}
                    className={cn(
                      "h-8 rounded-lg text-xs font-semibold gap-1.5 whitespace-nowrap border-slate-200 dark:border-slate-700",
                      !hideClean && "bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200"
                    )}
                  >
                    {hideClean ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                    <span>
                      {hideClean
                        ? `Show All${summaryStats.hiddenCleanCount > 0 ? ` (+${summaryStats.hiddenCleanCount} clean)` : ""}`
                        : "Hide Clean (0)"}
                    </span>
                  </Button>
                </div>
              </div>

              {/* Interactive KPI Cards */}
              {visibleDashboardCards.length === 0 ? (
                <div className="flex flex-col sm:flex-row items-center justify-between gap-3 rounded-xl border border-dashed border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/40 dark:bg-emerald-950/20 px-4 py-3">
                  <div className="flex items-center gap-2.5 text-xs text-emerald-800 dark:text-emerald-300">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>
                      {hasGlobalSearch
                        ? `No issues found matching "${globalSearch.trim()}" across applicable QA-QC checks.`
                        : priorityFilter !== "ALL"
                          ? `No ${priorityFilter.toLowerCase()} issues remaining — all matching checks are clean.`
                          : "All validation checks are clean with zero issues!"}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {hasGlobalSearch && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setGlobalSearch("")}
                        className="h-7 text-xs rounded-lg"
                      >
                        Clear Search
                      </Button>
                    )}
                    {hideClean && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setHideClean(false)}
                        className="h-7 text-xs rounded-lg"
                      >
                        Show All Tools
                      </Button>
                    )}
                  </div>
                </div>
              ) : (
                <div className={cn(
                  "grid gap-2.5",
                  visibleDashboardCards.length <= 4
                    ? "grid-cols-2 sm:grid-cols-4"
                    : "grid-cols-2 sm:grid-cols-4 lg:grid-cols-6"
                )}>
                  {visibleDashboardCards.map((card) => {
                    const Icon = card.icon;
                    const count = counts[card.id];
                    const isActive = activeSection === card.id;
                    const isClean = count === 0;
                    const prioStyle = PRIORITY_STYLES[card.priority];

                    return (
                      <button
                        key={card.id}
                        type="button"
                        onClick={() => setActiveSection(card.id)}
                        className={cn(
                          "group text-left rounded-xl border p-3 transition-all duration-150 focus:outline-none",
                          isActive
                            ? card.activeRing
                            : cn(
                                "bg-slate-50/60 dark:bg-slate-950/40 hover:bg-white dark:hover:bg-slate-800/70",
                                !isClean && count !== null
                                  ? prioStyle.cardTint
                                  : "border-slate-200/80 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700"
                              )
                        )}
                      >
                        <div className="flex items-center justify-between gap-2 mb-2">
                          <span className={cn("p-1.5 rounded-lg", card.accentBg)}>
                            <Icon className={cn("h-4 w-4", card.accentText)} />
                          </span>
                          {count === null ? (
                            <span className="h-5 w-7 rounded-md bg-slate-200 dark:bg-slate-800 animate-pulse" />
                          ) : isClean ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60 px-1.5 py-0.5 rounded-md">
                              <CheckCircle2 className="h-3 w-3" /> 0
                            </span>
                          ) : (
                            <span className="text-lg font-extrabold font-mono leading-none text-slate-900 dark:text-white">
                              {count}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="font-bold text-xs text-slate-900 dark:text-slate-100 truncate">
                            {card.label}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-1.5 mt-1">
                          <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {card.shortDesc}
                          </span>
                          <Badge
                            variant="outline"
                            className={cn(
                              "text-[9px] px-1.5 py-0 h-4 font-bold shrink-0",
                              isClean
                                ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800"
                                : prioStyle.badge
                            )}
                          >
                            {isClean ? "Clean" : card.priority}
                          </Badge>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Active Section Content */}
            <section>
              {activeSection === "spellcheck" && (
                <SpellCheckSection
                  jobpackId={selectedJobpack}
                  structureId={selectedStructure}
                  sowId={currentSowId}
                  reportNo={currentReportNo}
                  onCountChange={updateCount}
                  globalSearch={globalSearch}
                />
              )}
              {activeSection === "inventory" && (
                <InventoryCheckingSection
                  jobpackId={selectedJobpack}
                  structureId={selectedStructure}
                  sowId={currentSowId}
                  reportNo={currentReportNo}
                  onCountChange={updateCount}
                />
              )}
              {activeSection === "attachments" && (
                <AttachmentSection
                  jobpackId={selectedJobpack}
                  structureId={selectedStructure}
                  sowId={currentSowId}
                  reportNo={currentReportNo}
                  onCountChange={updateCount}
                  globalSearch={globalSearch}
                />
              )}
              {activeSection === "association" && (
                <AssociationSection
                  jobpackId={selectedJobpack}
                  structureId={selectedStructure}
                  sowId={currentSowId}
                  reportNo={currentReportNo}
                  onCountChange={updateCount}
                  globalSearch={globalSearch}
                />
              )}
              {activeSection === "cp" && (
                <CPReadingSection
                  jobpackId={selectedJobpack}
                  structureId={selectedStructure}
                  sowId={currentSowId}
                  reportNo={currentReportNo}
                  onCountChange={updateCount}
                  globalSearch={globalSearch}
                />
              )}
              {activeSection === "findings" && (
                <EmptyFindingsSection
                  jobpackId={selectedJobpack}
                  structureId={selectedStructure}
                  sowId={currentSowId}
                  reportNo={currentReportNo}
                  onCountChange={updateCount}
                  globalSearch={globalSearch}
                />
              )}
              {activeSection === "required_fields" && (
                <MissingRequiredFieldsSection
                  jobpackId={selectedJobpack}
                  structureId={selectedStructure}
                  sowId={currentSowId}
                  reportNo={currentReportNo}
                  onCountChange={updateCount}
                  globalSearch={globalSearch}
                />
              )}
              {activeSection === "anomalies" && (
                <AnomalyValidationSection
                  jobpackId={selectedJobpack}
                  structureId={selectedStructure}
                  sowId={currentSowId}
                  reportNo={currentReportNo}
                  onCountChange={updateCount}
                  globalSearch={globalSearch}
                />
              )}
              {activeSection === "duplicates" && (
                <DuplicateInconsistentSection
                  jobpackId={selectedJobpack}
                  structureId={selectedStructure}
                  sowId={currentSowId}
                  reportNo={currentReportNo}
                  onCountChange={updateCount}
                  globalSearch={globalSearch}
                />
              )}
              {activeSection === "video_logs" && (
                <VideoLogValidationSection
                  jobpackId={selectedJobpack}
                  structureId={selectedStructure}
                  sowId={currentSowId}
                  reportNo={currentReportNo}
                  onCountChange={updateCount}
                  globalSearch={globalSearch}
                />
              )}
              {activeSection === "dive_movements" && (
                <DiveMovementValidationSection
                  jobpackId={selectedJobpack}
                  structureId={selectedStructure}
                  sowId={currentSowId}
                  reportNo={currentReportNo}
                  onCountChange={updateCount}
                  globalSearch={globalSearch}
                />
              )}
              {activeSection === "sow_validation" && (
                <SowValidationSection
                  jobpackId={selectedJobpack}
                  structureId={selectedStructure}
                  sowId={currentSowId}
                  reportNo={currentReportNo}
                  onCountChange={updateCount}
                  globalSearch={globalSearch}
                />
              )}
              {activeSection === "seabed" && (
                <SeabedSurveySection
                  jobpackId={selectedJobpack}
                  structureId={selectedStructure}
                  sowId={currentSowId}
                  reportNo={currentReportNo}
                  onCountChange={updateCount}
                  globalSearch={globalSearch}
                />
              )}
              {activeSection === "exsum" && (
                <ExecutiveSummaryValidationSection
                  jobpackId={selectedJobpack}
                  structureId={selectedStructure}
                  sowId={currentSowId}
                  reportNo={currentReportNo}
                  onCountChange={updateCount}
                  globalSearch={globalSearch}
                />
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
