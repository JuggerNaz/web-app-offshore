"use client";

import React, { useState, useMemo, useRef, useEffect } from "react";
import useSWR from "swr";
import { fetcher } from "@/utils/utils";
import { 
    Box, 
    Building2, 
    ArrowLeft, 
    Search, 
    Layers, 
    Activity, 
    Maximize2, 
    ChevronRight,
    Waves,
    RefreshCw,
    X,
    AlertTriangle,
    Printer,
    LayoutGrid,
    List,
    Boxes,
    Loader2,
    ArrowUpDown,
    ArrowUp,
    ArrowDown,
    Eye,
    ClipboardCheck,
    ShieldAlert
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { useInfiniteList } from "@/hooks/use-infinite-list";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { ScrollSentinel } from "@/components/data-table/scroll-sentinel";
import dynamic from "next/dynamic";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table";

const Structural3DViewer = dynamic(
    () => import("./_components/Structural3DViewer").then((mod) => mod.Structural3DViewer),
    {
        ssr: false,
        loading: () => (
            <div className="w-full h-full flex flex-col items-center justify-center bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800 rounded-3xl min-h-[450px]">
                <div className="w-8 h-8 border-2 border-slate-200 border-t-blue-600 rounded-full animate-spin mb-2" />
                <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-400">Loading 3D Engine...</p>
            </div>
        )
    }
);
import { ComponentSpecDialog } from "@/components/dialogs/component-spec-dialog";
import { WincairsFallbackDialog } from "@/components/dialogs/wincairs-fallback-dialog";
import { PrintFaceDialog } from "@/components/dialogs/print-face-dialog";
import { PlatformSpecsDialog } from "@/components/dialogs/platform-specs-dialog";
import { InspectionStatusDialog } from "@/components/dialogs/inspection-status-dialog";
import { InspectionTaskDialog } from "@/components/dialogs/inspection-task-dialog";
import { AnomalyStatusDialog } from "@/components/dialogs/anomaly-status-dialog";
import { InspectionStatusOverlay } from "./_components/InspectionStatusOverlay";
import { ExternalLink } from "lucide-react";
import { useAtom } from "jotai";
import { urlId, urlType } from "@/utils/client-state";
import { createClient } from "@/utils/supabase/client";
import {
    getActivePlatformId,
    setActivePlatformId,
    loadPlatform3DSession,
    savePlatform3DSession,
} from "./utils/platform-3d-storage";

interface Platform {
    plat_id: number;
    title: string;
    pfield: string;
    ptype: string | null;
    plegs?: number | null;
    process?: string | null;
    field_name?: string;
    images?: Array<{
        id: number;
        path: string;
        meta?: {
            file_url?: string;
        };
    }>;
}

interface Component {
    id: number;
    comp_id: number;
    structure_id: number;
    q_id: string;
    id_no: string;
    code: string | null;
    metadata: any;
    created_at: string | null;
    updated_at: string | null;
    created_by: string | null;
    modified_by: string | null;
}

type ViewMode = "card" | "list";
type SortField = "title" | "field_name" | "plegs" | "process" | "ptype";
type SortOrder = "asc" | "desc";

export default function Platform3DPage() {
    const [selectedPlatform, setSelectedPlatform] = useState<Platform | null>(null);
    const [searchQuery, setSearchQuery] = useState("");
    const [selectedComponent, setSelectedComponent] = useState<Component | null>(null);
    const [isSpecOpen, setIsSpecOpen] = useState(false);
    const [isPlatformSpecsOpen, setIsPlatformSpecsOpen] = useState(false);

    // View Mode State (Icon / Card view vs Listing / Table view)
    const [viewMode, setViewMode] = useState<ViewMode>(() => {
        if (typeof window !== "undefined") {
            const saved = localStorage.getItem("platform_3d_view_mode");
            if (saved === "card" || saved === "list" || saved === "grid") {
                return saved === "grid" ? "card" : (saved as ViewMode);
            }
        }
        return "card";
    });
    const [sortField, setSortField] = useState<SortField>("title");
    const [sortOrder, setSortOrder] = useState<SortOrder>("asc");

    const handleViewModeChange = (mode: ViewMode) => {
        setViewMode(mode);
        try {
            localStorage.setItem("platform_3d_view_mode", mode);
        } catch (e) {
            console.error("Failed to save view mode to localStorage", e);
        }
    };

    const handleSort = (field: SortField) => {
        if (sortField === field) {
            setSortOrder(sortOrder === "asc" ? "desc" : "asc");
        } else {
            setSortField(field);
            setSortOrder("asc");
        }
    };

    const SortIcon = ({ field }: { field: SortField }) => {
        if (sortField !== field) {
            return <ArrowUpDown className="w-3.5 h-3.5 ml-1 opacity-40 group-hover:opacity-100 transition-opacity inline-block" />;
        }
        return sortOrder === "asc" ? (
            <ArrowUp className="w-3.5 h-3.5 ml-1 text-blue-500 inline-block" />
        ) : (
            <ArrowDown className="w-3.5 h-3.5 ml-1 text-blue-500 inline-block" />
        );
    };

    // Component Search state for Top Header
    const [componentSearchQuery, setComponentSearchQuery] = useState("");
    const [showComponentSearchDropdown, setShowComponentSearchDropdown] = useState(false);
    const searchRef = useRef<HTMLDivElement>(null);

    // Inspection Status state
    const [isInspectionDialogOpen, setIsInspectionDialogOpen] = useState(false);
    const [inspectionJobpackId, setInspectionJobpackId] = useState<number | null>(null);
    const [inspectionSowReportNo, setInspectionSowReportNo] = useState<string | null>(null);
    const [inspectionFilters, setInspectionFilters] = useState<string[]>(["Completed", "Incomplete", "Pending"]);

    // Fetch SOW items for active inspection Jobpack to synchronize 3D component status colors
    const { data: inspectionSowResponse } = useSWR(
        selectedPlatform && inspectionJobpackId ? `/api/sow?jobpack_id=${inspectionJobpackId}&structure_id=${selectedPlatform.plat_id}` : null,
        fetcher
    );
    const inspectionSowItems = useMemo(() => {
        if (!inspectionSowResponse?.data) return [];
        const s = Array.isArray(inspectionSowResponse.data) ? inspectionSowResponse.data[0] : inspectionSowResponse.data;
        return s?.items || [];
    }, [inspectionSowResponse]);

    // Inspection Task state
    const [isInspectionTaskDialogOpen, setIsInspectionTaskDialogOpen] = useState(false);
    const [inspectionTaskJobpackId, setInspectionTaskJobpackId] = useState<number | null>(null);
    const [inspectionTaskSowReportNo, setInspectionTaskSowReportNo] = useState<string | null>(null);
    const [selectedInspectionTaskCode, setSelectedInspectionTaskCode] = useState<string | null>("ALL");

    // Fetch SOW items for active inspection Task Jobpack
    const { data: inspectionTaskSowResponse } = useSWR(
        selectedPlatform && inspectionTaskJobpackId ? `/api/sow?jobpack_id=${inspectionTaskJobpackId}&structure_id=${selectedPlatform.plat_id}` : null,
        fetcher
    );
    const inspectionTaskSowItems = useMemo(() => {
        if (!inspectionTaskSowResponse?.data) return [];
        const s = Array.isArray(inspectionTaskSowResponse.data) ? inspectionTaskSowResponse.data[0] : inspectionTaskSowResponse.data;
        return s?.items || [];
    }, [inspectionTaskSowResponse]);

    // Anomaly Status state
    const [isAnomalyStatusDialogOpen, setIsAnomalyStatusDialogOpen] = useState(false);
    const [anomalyJobpackId, setAnomalyJobpackId] = useState<number | null>(null);
    const [anomalySowReportNo, setAnomalySowReportNo] = useState<string | null>(null);
    const [anomalyStatusFilters, setAnomalyStatusFilters] = useState<string[]>(["Open", "Rectified"]);

    // Fetch Anomaly Records & SOW items for active Anomaly Status Jobpack
    const { data: anomalyRecordsResponse } = useSWR(
        selectedPlatform && anomalyJobpackId
            ? `/api/reports/anomaly-report?jobpack_id=${anomalyJobpackId}&structure_id=${selectedPlatform.plat_id}`
            : null,
        fetcher
    );
    const anomalyItems = useMemo(() => {
        return Array.isArray(anomalyRecordsResponse?.data) ? anomalyRecordsResponse.data : [];
    }, [anomalyRecordsResponse]);

    const { data: anomalySowResponse } = useSWR(
        selectedPlatform && anomalyJobpackId
            ? `/api/sow?jobpack_id=${anomalyJobpackId}&structure_id=${selectedPlatform.plat_id}`
            : null,
        fetcher
    );
    const anomalySowItems = useMemo(() => {
        if (!anomalySowResponse?.data) return [];
        const s = Array.isArray(anomalySowResponse.data) ? anomalySowResponse.data[0] : anomalySowResponse.data;
        return s?.items || [];
    }, [anomalySowResponse]);

    // Fetch Jobpacks for selected platform to resolve names & active detection
    const { data: platformJobpacksData } = useSWR(
        selectedPlatform ? `/api/jobpack?structure_id=${selectedPlatform.plat_id}&pageSize=50` : null,
        fetcher
    );
    const platformJobpacks = useMemo(() => platformJobpacksData?.data || [], [platformJobpacksData]);

    // QID Details / Inspection Status Bottom Semi-Transparent Overlay state
    const [isInspectionOverlayDismissed, setIsInspectionOverlayDismissed] = useState(false);
    const activeInspectionJobpackId = anomalyJobpackId || inspectionJobpackId || inspectionTaskJobpackId;
    const activeInspectionSowReportNo = anomalySowReportNo || inspectionSowReportNo || inspectionTaskSowReportNo;
    const activeInspectionSowItems = anomalyJobpackId
        ? anomalySowItems
        : inspectionJobpackId
        ? inspectionSowItems
        : inspectionTaskJobpackId
        ? inspectionTaskSowItems
        : [];

    const activeJobpackName = useMemo(() => {
        if (!activeInspectionJobpackId) return null;
        const match = platformJobpacks.find((j: any) => Number(j.id) === Number(activeInspectionJobpackId));
        return match?.jobpack_no || match?.name || `Jobpack #${activeInspectionJobpackId}`;
    }, [activeInspectionJobpackId, platformJobpacks]);

    const isInspectionOverlayVisible = Boolean(
        selectedComponent && !isInspectionOverlayDismissed
    );

    // WINCAIRS Mode state & Fallback Dialog state
    const [useWincairsMode, setUseWincairsMode] = useState(false);
    const [fallbackComponents, setFallbackComponents] = useState<any[]>([]);
    const [isFallbackDialogOpen, setIsFallbackDialogOpen] = useState(false);
    const [isPrintFaceDialogOpen, setIsPrintFaceDialogOpen] = useState(false);
    const [isResyncing3D, setIsResyncing3D] = useState(false);
    const [isRestructuring3D, setIsRestructuring3D] = useState(false);
    const [sceneVersion, setSceneVersion] = useState(0);
    const [useWebapp3dConnection, setUseWebapp3dConnection] = useState(true);

    const [, setGlobalUrlId] = useAtom(urlId);
    const [, setGlobalUrlType] = useAtom(urlType);

    useEffect(() => {
        function handleClickOutside(event: MouseEvent) {
            if (searchRef.current && !searchRef.current.contains(event.target as Node)) {
                setShowComponentSearchDropdown(false);
            }
        }
        document.addEventListener("mousedown", handleClickOutside);
        return () => document.removeEventListener("mousedown", handleClickOutside);
    }, []);

    React.useEffect(() => {
        if (selectedPlatform) {
            setGlobalUrlId(selectedPlatform.plat_id);
            setGlobalUrlType(selectedPlatform.ptype === "PIPELINE" ? "pipeline" : "platform");
        } else {
            setGlobalUrlId(0);
            setGlobalUrlType("");
        }
    }, [selectedPlatform, setGlobalUrlId, setGlobalUrlType]);

    const [targetPlatformId, setTargetPlatformId] = useState<number | null>(null);
    const initialPlatformIdRef = useRef<number | null>(null);
    const [isMounted, setIsMounted] = useState(false);
    const [initialCheckDone, setInitialCheckDone] = useState(false);

    // 1. Fetch Platforms (scroll-to-load; title search moves server-side via ?q=)
    const debouncedSearch = useDebouncedValue(searchQuery, 300);
    const {
        items: platforms,
        totalItems: platformsTotalItems,
        isLoading: isPlatformsLoading,
        hasNextPage: platformsHasNextPage,
        isFetchingNextPage: platformsFetchingNext,
        fetchNextPage: fetchNextPlatforms,
    } = useInfiniteList<Platform>({
        queryKey: ["platform-3d", "platforms", debouncedSearch],
        getPageUrl: (page) =>
            `/api/platform?page=${page}&pageSize=50${
                debouncedSearch ? `&q=${encodeURIComponent(debouncedSearch)}` : ""
            }`,
    });

    // When auto-restoring a platform by id (URL / localStorage) that is not in
    // the loaded window, resolve its row via the slim ?ids= lookup.
    const [restoredPlatform, setRestoredPlatform] = useState<Platform | null>(null);
    const restoredIdRef = useRef<number | null>(null);
    useEffect(() => {
        const targetId = targetPlatformId || initialPlatformIdRef.current;
        if (!targetId || selectedPlatform || isPlatformsLoading) return;
        if (restoredIdRef.current === targetId) return;
        const inWindow = platforms.some(
            (p) => p.plat_id === targetId || String(p.plat_id) === String(targetId)
        );
        if (inWindow) return;
        restoredIdRef.current = targetId;
        let cancelled = false;
        fetch(`/api/platform?ids=${targetId}`)
            .then((res) => res.json())
            .then((json) => {
                if (cancelled) return;
                const row = json?.data?.[0];
                if (row) setRestoredPlatform(row as Platform);
            })
            .catch(() => {
                // Restore stays pending until the platform scrolls into a page.
            });
        return () => {
            cancelled = true;
        };
    }, [targetPlatformId, selectedPlatform, platforms, isPlatformsLoading]);

    const allPlatforms = useMemo(() => {
        if (!restoredPlatform) return platforms;
        const exists = platforms.some(
            (p) => p.plat_id === restoredPlatform.plat_id || String(p.plat_id) === String(restoredPlatform.plat_id)
        );
        return exists ? platforms : [restoredPlatform, ...platforms];
    }, [platforms, restoredPlatform]);

    // Read initial target platform from URL or localStorage ONCE on client mount
    useEffect(() => {
        setIsMounted(true);
        if (typeof window !== "undefined") {
            const params = new URLSearchParams(window.location.search);
            const rawParam = params.get("platformId") || params.get("plat_id") || params.get("id");
            let targetId: number | null = null;
            if (rawParam && !isNaN(Number(rawParam))) {
                targetId = Number(rawParam);
            } else {
                targetId = getActivePlatformId();
            }
            if (targetId) {
                setTargetPlatformId(targetId);
                initialPlatformIdRef.current = targetId;
            }
        }
        setInitialCheckDone(true);
    }, []);

    // Auto-restore selected platform as soon as platforms array is populated
    useEffect(() => {
        if (selectedPlatform) return;

        const targetId = targetPlatformId || initialPlatformIdRef.current;
        if (targetId) {
            const matched = allPlatforms.find((p) => p.plat_id === targetId || String(p.plat_id) === String(targetId));
            if (matched) {
                setSelectedPlatform(matched);
            }
        }
    }, [allPlatforms, selectedPlatform, targetPlatformId]);

    // 2. Fetch Components for Selected Platform
    const { 
        data: componentsData, 
        isLoading: isComponentsLoading, 
        isValidating: isComponentsValidating, 
        mutate: mutateComponents 
    } = useSWR(
        selectedPlatform ? `/api/structure-components/${selectedPlatform.plat_id}` : null,
        fetcher,
        {
            revalidateOnFocus: true,
            revalidateOnReconnect: true,
            revalidateIfStale: true,
            refreshInterval: 12000,
            dedupingInterval: 1000,
        }
    );

    const handleResync3DCache = async () => {
        if (!selectedPlatform) return;
        setIsResyncing3D(true);
        try {
            const res = await fetch(`/api/platform/webapp-3d/${selectedPlatform.plat_id}?resync=true`, { method: "POST" });
            if (res.ok) {
                toast.success("3D cache resynchronized successfully!", { position: "bottom-right" });
                await mutateComponents();
                if (mutateWebapp3d) await mutateWebapp3d();
            } else {
                toast.error("Failed to resynchronize 3D cache.", { position: "bottom-right" });
            }
        } catch (e) {
            toast.error("Error resynchronizing 3D cache.", { position: "bottom-right" });
        } finally {
            setIsResyncing3D(false);
        }
    };

    const handleRestructure3D = async () => {
        if (!selectedPlatform) return;
        setIsRestructuring3D(true);
        try {
            const res = await fetch(`/api/platform/webapp-3d/${selectedPlatform.plat_id}?resync=true`, { method: "POST" });
            if (!res.ok) {
                toast.error("Failed to resynchronize server 3D cache.", { position: "bottom-right" });
            }
            await mutateComponents();
            if (mutateWebapp3d) await mutateWebapp3d();

            setSceneVersion(prev => prev + 1);

            toast.success("Platform 3D structure rebuilt & remounted successfully!", { position: "bottom-right" });
        } catch (e) {
            toast.error("Error restructuring 3D model.", { position: "bottom-right" });
        } finally {
            setIsRestructuring3D(false);
        }
    };
    const components: Component[] = useMemo(() => {
        const all = componentsData?.data || [];
        // FV (Flood Valve), HS (Hose / Flexible Riser) and RB (Riser Support Beam) are drawn in 3D, so they are no longer excluded
        const excludeCodes = ["IT", "GP", "PG", "PC", "RC", "SD", "FA"];
        return all
            .filter((c: any) => {
                if (c.is_deleted) return false;
                const code = (c.code || "").trim().toUpperCase();
                const qIdUpper = (c.q_id || "").toUpperCase();
                const isRiserSupport = qIdUpper.includes("SUPP") || qIdUpper.includes("CLP") || code === "CL" || code === "RC" || code.includes("CLAM");
                if ((excludeCodes.includes(code) || code.startsWith("FA") || code.includes("FACE")) && !isRiserSupport) {
                    return false;
                }

                if (qIdUpper.startsWith("FACE") || /^FACE[\s\-]/i.test(qIdUpper)) {
                    return false;
                }

                // Exclude intermediate member seam welds (keep only primary junction node welds)
                if (code === "WN") {
                    const md = c.metadata || c;
                    const el1 = Number(md?.elev_1 ?? md?.elevation1 ?? md?.elevation_1 ?? md?.elev1 ?? 0);
                    const el2 = Number(md?.elev_2 ?? md?.elevation2 ?? md?.elevation_2 ?? md?.elev2 ?? 0);
                    if (Math.abs(el1 - el2) > 0.05) {
                        return false;
                    }
                }

                // Exclude fender/boatlanding support components like FEND 1-SUPP-A2 / BL 1-SUPP-A2
                if (/^(?:FEND|BL|BOAT)\s+\d+-SUPP-/i.test(qIdUpper)) {
                    return false;
                }
                // Exclude components whose q_id ends with TERM
                if (qIdUpper.endsWith("TERM")) {
                    return false;
                }
                return true;
            })
            .map((c: any) => ({
                ...c,
                created_at: c.created_at || null,
                updated_at: c.updated_at || null,
                created_by: c.created_by || null,
                modified_by: c.modified_by || null,
            }));
    }, [componentsData]);

    // 3. Fetch Platform Details
    const { data: platformDetailData, isLoading: isPlatformDetailLoading } = useSWR(
        selectedPlatform ? `/api/platform/${selectedPlatform.plat_id}` : null,
        fetcher,
        {
            revalidateOnFocus: true,
            refreshInterval: 30000,
        }
    );
    const platformDetails = platformDetailData?.data;

    // Fetch WebApp 3D Coordinates (Automatically revalidates on focus, live poll and database updates)
    const { data: webapp3dResponse, isLoading: isWebapp3dLoading, mutate: mutateWebapp3d } = useSWR(
        selectedPlatform ? `/api/platform/webapp-3d/${selectedPlatform.plat_id}` : null,
        fetcher,
        {
            revalidateOnFocus: true,
            revalidateOnReconnect: true,
            revalidateIfStale: true,
            refreshInterval: 12000,
            dedupingInterval: 1000,
        }
    );
    const webapp3dData = webapp3dResponse?.data;

    // 4. Fetch Elevations
    const { data: elevationsData, isLoading: isElevationsLoading } = useSWR(
        selectedPlatform ? `/api/platform/elevation/${selectedPlatform.plat_id}` : null,
        fetcher,
        {
            revalidateOnFocus: true,
            refreshInterval: 30000,
        }
    );
    const elevations = elevationsData?.data || [];

    // 5. Fetch Structural Faces
    const { data: facesData, isLoading: isFacesLoading } = useSWR(
        selectedPlatform ? `/api/platform/faces/${selectedPlatform.plat_id}` : null,
        fetcher,
        {
            revalidateOnFocus: true,
            refreshInterval: 30000,
        }
    );
    const faces = facesData?.data || [];

    // 6. Fetch WINCAIRS 3D Parameters (u_obj3d_param)
    const { data: wincairsData, isLoading: isWincairsLoading } = useSWR(
        selectedPlatform ? `/api/platform/obj3d-param/${selectedPlatform.plat_id}` : null,
        fetcher,
        {
            revalidateOnFocus: true,
            refreshInterval: 30000,
        }
    );
    const wincairsParams = useMemo(() => wincairsData?.data || [], [wincairsData]);

    // Live Supabase PostgreSQL CDC real-time synchronization
    useEffect(() => {
        if (!selectedPlatform?.plat_id) return;
        const supabase = createClient();
        const channelName = `realtime_plat_${selectedPlatform.plat_id}_${Date.now()}`;
        const channel = supabase
            .channel(channelName)
            .on(
                "postgres_changes",
                {
                    event: "*",
                    schema: "public",
                    table: "structure_components",
                    filter: `structure_id=eq.${selectedPlatform.plat_id}`,
                },
                () => {
                    mutateComponents();
                    if (mutateWebapp3d) mutateWebapp3d();
                }
            )
            .on(
                "postgres_changes",
                {
                    event: "*",
                    schema: "public",
                    table: "webapp_3d",
                    filter: `structure_id=eq.${selectedPlatform.plat_id}`,
                },
                () => {
                    if (mutateWebapp3d) mutateWebapp3d();
                }
            )
            .subscribe();

        return () => {
            supabase.removeChannel(channel);
        };
    }, [selectedPlatform?.plat_id, mutateComponents, mutateWebapp3d]);

    // Background session activity synchronization
    useEffect(() => {
        if (!selectedPlatform?.plat_id) return;
        const syncSessionActivity = async () => {
            try {
                await fetch("/api/platform/telemetry", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        platform_id: selectedPlatform.plat_id,
                        action: "VIEWER_SESSION_INIT",
                        session_id: `plat_3d_${selectedPlatform.plat_id}`,
                    }),
                });
            } catch (e) {
                // non-blocking
            }
        };
        syncSessionActivity();
    }, [selectedPlatform?.plat_id]);

    const isPlatformDataLoading = Boolean(
        isComponentsLoading ||
        isPlatformDetailLoading ||
        isWebapp3dLoading ||
        isElevationsLoading ||
        isFacesLoading ||
        (selectedPlatform && (!componentsData || !platformDetailData))
    );

    // Sort the loaded window (search moved server-side via ?q=)
    const filteredAndSortedPlatforms = useMemo(() => {
        const list = [...allPlatforms];

        list.sort((a, b) => {
            let aVal: any = a[sortField];
            let bVal: any = b[sortField];

            if (sortField === "plegs") {
                const numA = Number(aVal || 0);
                const numB = Number(bVal || 0);
                return sortOrder === "asc" ? numA - numB : numB - numA;
            }

            aVal = String(aVal || "").toLowerCase();
            bVal = String(bVal || "").toLowerCase();

            if (sortOrder === "asc") {
                return aVal.localeCompare(bVal);
            } else {
                return bVal.localeCompare(aVal);
            }
        });

        return list;
    }, [allPlatforms, sortField, sortOrder]);

    const filteredComponents = useMemo(() => {
        if (!componentSearchQuery.trim()) return [];
        const query = componentSearchQuery.toLowerCase();
        return components
            .filter((c: any) => 
                (c?.q_id || "").toLowerCase().includes(query) || 
                (c?.code || "").toLowerCase().includes(query)
            )
            .slice(0, 15);
    }, [components, componentSearchQuery]);

    // Auto-restore selected component and spec open state from URL query parameter or session storage
    useEffect(() => {
        if (!selectedPlatform || components.length === 0) return;

        let targetCompId: number | null = null;
        if (typeof window !== "undefined") {
            const params = new URLSearchParams(window.location.search);
            const rawComp = params.get("comp") || params.get("componentId");
            if (rawComp && !isNaN(Number(rawComp))) {
                targetCompId = Number(rawComp);
            }
        }

        const session = loadPlatform3DSession(selectedPlatform.plat_id);
        if (!targetCompId && session?.selectedCompId) {
            targetCompId = Number(session.selectedCompId);
        }

        if (targetCompId && !selectedComponent) {
            const matched = components.find(
                (c: any) => c.id === targetCompId || c.comp_id === targetCompId
            );
            if (matched) {
                setSelectedComponent(matched);
                if (session?.isSpecOpen) {
                    setIsSpecOpen(true);
                }
            }
        }
    }, [selectedPlatform, components, selectedComponent]);

    // Synchronize URL and storage when component or spec dialog state changes
    useEffect(() => {
        if (typeof window === "undefined" || !selectedPlatform) return;
        const url = new URL(window.location.href);

        if (selectedComponent) {
            url.searchParams.set("comp", String(selectedComponent.id || selectedComponent.comp_id));
            savePlatform3DSession(selectedPlatform.plat_id, {
                selectedCompId: selectedComponent.id,
                isSpecOpen,
            });
        } else {
            url.searchParams.delete("comp");
            savePlatform3DSession(selectedPlatform.plat_id, {
                selectedCompId: null,
                isSpecOpen: false,
            });
        }
        window.history.replaceState({}, "", url.toString());
    }, [selectedPlatform, selectedComponent, isSpecOpen]);

    const handleSelectComponent = (comp: any) => {
        if (!comp) {
            setSelectedComponent(null);
            return;
        }
        const compId = comp.id || comp.comp_id;
        const compQId = String(comp.q_id || "").trim().toUpperCase();
        const fullMatch = components.find((c: any) => {
            if (compId && (Number(c.id) === Number(compId) || Number(c.comp_id) === Number(compId))) return true;
            if (compQId && String(c.q_id || "").trim().toUpperCase() === compQId) return true;
            return false;
        });
        setSelectedComponent(fullMatch ? { ...comp, ...fullMatch } : comp);
        setIsSpecOpen(true);
        setIsInspectionOverlayDismissed(false);
    };

    const handleSelectPlatform = (p: Platform) => {
        setSelectedPlatform(p);
        setTargetPlatformId(p.plat_id);
        setActivePlatformId(p.plat_id);
        initialPlatformIdRef.current = p.plat_id;
        if (typeof window !== "undefined") {
            const url = new URL(window.location.href);
            url.searchParams.set("platformId", String(p.plat_id));
            window.history.replaceState({}, "", url.toString());
        }
    };

    const handleBackToPlatforms = () => {
        setSelectedPlatform(null);
        setSelectedComponent(null);
        setIsSpecOpen(false);
        setTargetPlatformId(null);
        setActivePlatformId(null);
        initialPlatformIdRef.current = null;
        if (typeof window !== "undefined") {
            const url = new URL(window.location.href);
            url.searchParams.delete("platformId");
            url.searchParams.delete("comp");
            url.searchParams.delete("componentId");
            window.history.replaceState({}, "", url.toString());
        }
    };

    if (isMounted && targetPlatformId && !selectedPlatform && isPlatformsLoading) {
        return (
            <div className="flex-1 w-full h-[calc(100vh-64px)] flex flex-col items-center justify-center bg-slate-50 dark:bg-slate-950">
                <div className="flex flex-col items-center gap-4 p-8 rounded-3xl bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 shadow-2xl backdrop-blur-xl">
                    <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
                    <div className="text-center">
                        <h3 className="text-sm font-black text-slate-800 dark:text-slate-100 uppercase tracking-wider">Restoring Platform 3D Explorer...</h3>
                        <p className="text-xs text-slate-400 mt-1">Loading platform data and camera position</p>
                    </div>
                </div>
            </div>
        );
    }

    if (selectedPlatform) {
        return (
            <div className="flex-1 flex flex-col overflow-hidden bg-slate-50 dark:bg-slate-950 animate-in fade-in duration-500">
                {/* Header */}
                <div className="px-6 py-4 bg-white dark:bg-slate-900 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between shadow-sm relative z-[100]">
                    <div className="flex items-center gap-4 shrink-0">
                        <Button 
                            variant="ghost" 
                            size="icon" 
                            onClick={handleBackToPlatforms}
                            className="rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                            <ArrowLeft className="h-5 w-5" />
                        </Button>
                        <div>
                            <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.3em] text-slate-400 mb-0.5">
                                <span className="text-blue-600">3D Explorer</span>
                            </div>
                            <button
                                type="button"
                                onClick={() => setIsPlatformSpecsOpen(true)}
                                className="group flex items-center gap-2 text-left cursor-pointer transition-all focus:outline-none"
                                title="Click to view Platform Specifications"
                            >
                                <h1 className="text-xl font-black tracking-tighter text-slate-900 dark:text-white uppercase leading-none group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                                    {selectedPlatform.title}
                                </h1>
                                <span className="p-1 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 border border-blue-100 dark:border-blue-800/60 opacity-80 group-hover:opacity-100 group-hover:scale-110 transition-all">
                                    <ExternalLink className="h-3.5 w-3.5" />
                                </span>
                            </button>
                        </div>
                    </div>

                    {/* Component Search Bar in Top Header */}
                    <div ref={searchRef} className="relative flex-1 max-w-md mx-6">
                        <div className="relative">
                            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                            <input
                                type="text"
                                placeholder="SEARCH COMPONENTS"
                                value={componentSearchQuery}
                                onChange={(e) => {
                                    setComponentSearchQuery(e.target.value);
                                    setShowComponentSearchDropdown(true);
                                }}
                                onFocus={() => setShowComponentSearchDropdown(true)}
                                onKeyDown={(e) => {
                                    if (e.key === "Enter") {
                                        if (filteredComponents.length > 0) {
                                            handleSelectComponent(filteredComponents[0]);
                                            setComponentSearchQuery("");
                                            setShowComponentSearchDropdown(false);
                                        }
                                    }
                                }}
                                className="w-full bg-slate-100 dark:bg-slate-800/80 h-10 pl-10 pr-9 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-100 uppercase focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-all placeholder:normal-case placeholder:font-bold placeholder:text-slate-400 shadow-xs"
                            />
                            {componentSearchQuery && (
                                <button
                                    onClick={() => {
                                        setComponentSearchQuery("");
                                        setShowComponentSearchDropdown(false);
                                    }}
                                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                                >
                                    <X className="h-3.5 w-3.5" />
                                </button>
                            )}
                        </div>

                        {showComponentSearchDropdown && componentSearchQuery.trim().length > 0 && (
                            <div className="absolute top-full left-0 right-0 mt-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl max-h-72 overflow-y-auto z-[1000] animate-in fade-in slide-in-from-top-2 duration-200 p-1">
                                {filteredComponents.length > 0 ? (
                                    filteredComponents.map((comp: any, sIdx: number) => (
                                        <button
                                            key={`search-top-${comp.id || comp.q_id || "item"}-${sIdx}`}
                                            onClick={() => {
                                                handleSelectComponent(comp);
                                                setComponentSearchQuery("");
                                                setShowComponentSearchDropdown(false);
                                            }}
                                            className="w-full text-left px-4 py-2.5 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800/80 flex items-center justify-between group transition-colors border-b border-slate-100 dark:border-slate-800/40 last:border-0"
                                        >
                                            <div>
                                                <div className="text-xs font-black text-slate-800 dark:text-slate-100">{comp.q_id}</div>
                                                <div className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{comp.code || "COMPONENT"}</div>
                                            </div>
                                            <ChevronRight className="h-4 w-4 text-slate-300 group-hover:text-blue-500 transition-colors" />
                                        </button>
                                    ))
                                ) : (
                                    <div className="px-4 py-3 text-xs text-slate-400 text-center font-medium">
                                        No component found matching "{componentSearchQuery}"
                                    </div>
                                )}
                            </div>
                        )}
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                        {/* 1. Re-sync 3D Cache Button */}
                        <Button 
                            variant="outline"
                            size="sm"
                            onClick={handleResync3DCache}
                            disabled={isResyncing3D || isRestructuring3D}
                            className="h-9 px-3 gap-2 rounded-xl border border-blue-200 dark:border-blue-800/60 bg-blue-50/50 dark:bg-blue-950/40 hover:bg-blue-100 dark:hover:bg-blue-900/60 text-xs font-bold text-blue-700 dark:text-blue-300 transition-all shadow-xs"
                            title="Re-sync 3D positioning cache for all platform components"
                        >
                            <RefreshCw className={cn("h-3.5 w-3.5", isResyncing3D && "animate-spin")} />
                            <span>{isResyncing3D ? "Resynchronizing..." : "Re-sync 3D Cache"}</span>
                        </Button>

                        {/* 2. Restructure 3D Button */}
                        <Button 
                            variant="outline"
                            size="sm"
                            onClick={handleRestructure3D}
                            disabled={isResyncing3D || isRestructuring3D}
                            className="h-9 px-3 gap-2 rounded-xl border border-indigo-200 dark:border-indigo-800/60 bg-indigo-50/50 dark:bg-indigo-950/40 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-xs font-bold text-indigo-700 dark:text-indigo-300 transition-all shadow-xs"
                            title="Re-render and restructure all 3D components in their updated positions"
                        >
                            <Boxes className={cn("h-3.5 w-3.5", isRestructuring3D && "animate-spin")} />
                            <span>{isRestructuring3D ? "Restructuring..." : "Restructure 3D"}</span>
                        </Button>

                        {/* Fallback Warning Badge */}
                        {useWincairsMode && fallbackComponents.length > 0 && (
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={() => setIsFallbackDialogOpen(true)}
                                className="h-9 px-3 gap-1.5 rounded-xl border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/60 text-xs font-bold transition-all shadow-xs animate-in fade-in"
                                title="Click to view components using standard procedural fallback"
                            >
                                <AlertTriangle className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                                <span>{fallbackComponents.length} Fallback(s)</span>
                            </Button>
                        )}

                        {/* 3. Print Face Button */}
                        <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setIsPrintFaceDialogOpen(true)}
                            className="h-9 px-3 gap-2 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white border-transparent shadow-[0_0_15px_rgba(37,99,235,0.25)] transition-all"
                            title="Print 2D CAD Structural Elevation Sketch for Selected Platform Face"
                        >
                            <Printer className="h-3.5 w-3.5" />
                            <span>Print Face</span>
                        </Button>

                        {/* 4. Inspection Status Button */}
                        <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setIsInspectionDialogOpen(true)}
                            className={cn(
                                "h-9 px-3 gap-2 rounded-xl text-xs font-bold transition-all relative overflow-hidden",
                                inspectionJobpackId
                                    ? "bg-purple-50 hover:bg-purple-100 text-purple-700 border-purple-200 dark:bg-purple-900/30 dark:hover:bg-purple-900/50 dark:border-purple-800/50 dark:text-purple-300 shadow-xs"
                                    : "bg-white hover:bg-slate-50 text-slate-700 border-slate-200 dark:bg-slate-900 dark:hover:bg-slate-800 dark:border-slate-800 dark:text-slate-300 shadow-xs"
                            )}
                            title="View and filter platform structural anomalies & SOW component status by Inspection Jobpack"
                        >
                            <Activity className={cn("h-3.5 w-3.5", inspectionJobpackId ? "text-purple-500" : "")} />
                            <span>
                                {inspectionJobpackId 
                                    ? `Jobpack #${inspectionJobpackId}${inspectionSowReportNo ? ` • ${inspectionSowReportNo}` : ""}` 
                                    : "Inspection Status"}
                            </span>
                            
                            {/* Active Filter Badge */}
                            {inspectionJobpackId !== null && (
                                <div className="absolute top-0 right-0 -mt-1 -mr-1 w-3 h-3 bg-purple-500 rounded-full border-2 border-white dark:border-slate-950 animate-pulse" />
                            )}
                        </Button>

                        {/* 5. Inspection Task Button */}
                        <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setIsInspectionTaskDialogOpen(true)}
                            className={cn(
                                "h-9 px-3 gap-2 rounded-xl text-xs font-bold transition-all relative overflow-hidden",
                                inspectionTaskJobpackId
                                    ? "bg-teal-50 hover:bg-teal-100 text-teal-700 border-teal-200 dark:bg-teal-900/30 dark:hover:bg-teal-900/50 dark:border-teal-800/50 dark:text-teal-300 shadow-xs"
                                    : "bg-white hover:bg-slate-50 text-slate-700 border-slate-200 dark:bg-slate-900 dark:hover:bg-slate-800 dark:border-slate-800 dark:text-slate-300 shadow-xs"
                            )}
                            title="View, filter and highlight 3D platform components by specific Inspection Tasks (GVI, Conductor Inspection, UT, MPI, etc.)"
                        >
                            <ClipboardCheck className={cn("h-3.5 w-3.5", inspectionTaskJobpackId ? "text-teal-500" : "")} />
                            <span>
                                {inspectionTaskJobpackId 
                                    ? `Jobpack #${inspectionTaskJobpackId}${inspectionTaskSowReportNo ? ` • ${inspectionTaskSowReportNo}` : ""}${selectedInspectionTaskCode && selectedInspectionTaskCode !== "ALL" ? ` • ${selectedInspectionTaskCode}` : ""}` 
                                    : "Inspection Task"}
                            </span>
                            
                            {/* Active Filter Badge */}
                            {inspectionTaskJobpackId !== null && (
                                <div className="absolute top-0 right-0 -mt-1 -mr-1 w-3 h-3 bg-teal-500 rounded-full border-2 border-white dark:border-slate-950 animate-pulse" />
                            )}
                        </Button>

                        {/* 6. Anomaly Status Button */}
                        <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setIsAnomalyStatusDialogOpen(true)}
                            className={cn(
                                "h-9 px-3 gap-2 rounded-xl text-xs font-bold transition-all relative overflow-hidden",
                                anomalyJobpackId
                                    ? "bg-red-50 hover:bg-red-100 text-red-700 border-red-200 dark:bg-red-950/40 dark:hover:bg-red-900/50 dark:border-red-800/60 dark:text-red-300 shadow-xs"
                                    : "bg-white hover:bg-slate-50 text-slate-700 border-slate-200 dark:bg-slate-900 dark:hover:bg-slate-800 dark:border-slate-800 dark:text-slate-300 shadow-xs"
                            )}
                            title="Filter 3D platform components by Anomaly Status (Open in Red / Rectified in Green) for a selected Jobpack and SOW Report Scope"
                        >
                            <ShieldAlert className={cn("h-3.5 w-3.5", anomalyJobpackId ? "text-red-500" : "")} />
                            <span>
                                {anomalyJobpackId
                                    ? `Anomaly • JP #${anomalyJobpackId}${anomalySowReportNo ? ` • ${anomalySowReportNo}` : ""}`
                                    : "Anomaly Status"}
                            </span>

                            {/* Active Filter Badge */}
                            {anomalyJobpackId !== null && (
                                <div className="absolute top-0 right-0 -mt-1 -mr-1 w-3 h-3 bg-red-500 rounded-full border-2 border-white dark:border-slate-950 animate-pulse" />
                            )}
                        </Button>
                    </div>
                </div>

                {/* Viewer Container */}
                <div className="flex-1 p-6 flex gap-6 relative overflow-hidden h-[calc(100vh-130px)]">
                    <div className="flex-1 h-full min-w-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-[2rem] relative overflow-hidden">
                        <Structural3DViewer 
                            key={`scene-v-${sceneVersion}`}
                            platformId={selectedPlatform.plat_id}
                            components={components} 
                            platformDetails={platformDetails}
                            elevations={elevations}
                            faces={faces}
                            selectedCompId={selectedComponent?.id}
                            onSelectComponent={handleSelectComponent}
                            useWincairsMode={useWincairsMode}
                            wincairsParams={wincairsParams}
                            onFallbackComponentsChange={setFallbackComponents}
                            webapp3dData={useWebapp3dConnection ? webapp3dData : null}
                            isInspectionMode={inspectionJobpackId !== null && inspectionFilters.length > 0}
                            selectedInspectionFilters={inspectionFilters}
                            inspectionSowItems={inspectionSowItems}
                            selectedSowReportNo={inspectionSowReportNo}
                            isInspectionTaskMode={inspectionTaskJobpackId !== null}
                            selectedInspectionTaskCode={selectedInspectionTaskCode}
                            inspectionTaskSowItems={inspectionTaskSowItems}
                            selectedTaskSowReportNo={inspectionTaskSowReportNo}
                            isAnomalyStatusMode={anomalyJobpackId !== null}
                            selectedAnomalyStatusFilters={anomalyStatusFilters}
                            anomalyItems={anomalyItems}
                            anomalySowItems={anomalySowItems}
                            selectedAnomalySowReportNo={anomalySowReportNo}
                            isLoading={isPlatformDataLoading}
                        />

                        {/* Bottom Semi-Transparent Inspection Status Overlay */}
                        {isInspectionOverlayVisible && selectedComponent && (
                            <InspectionStatusOverlay
                                platformId={selectedPlatform.plat_id}
                                platformTitle={selectedPlatform.title}
                                component={selectedComponent}
                                jobpackId={activeInspectionJobpackId}
                                jobpackName={activeJobpackName}
                                sowReportNo={activeInspectionSowReportNo}
                                sowItems={activeInspectionSowItems}
                                onClose={() => setIsInspectionOverlayDismissed(true)}
                            />
                        )}
                    </div>

                    {isSpecOpen && selectedComponent && (
                        <div className="w-[400px] shrink-0 h-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-[2rem] overflow-hidden shadow-2xl flex flex-col animate-in slide-in-from-right duration-300 relative">
                            {/* Close button for inline panel */}
                            <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => setIsSpecOpen(false)}
                                className="absolute top-6 right-6 z-50 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                                <X className="h-5 w-5" />
                            </Button>
                            <div className="flex-1 min-h-0 h-full flex flex-col">
                                <ComponentSpecDialog 
                                    component={selectedComponent}
                                    open={isSpecOpen}
                                    onOpenChange={setIsSpecOpen}
                                    mode="view"
                                    inline={true}
                                    onSuccess={(updatedComponent) => {
                                        mutateComponents();
                                        setSelectedComponent(updatedComponent);
                                        handleResync3DCache();
                                    }}
                                />
                            </div>
                        </div>
                    )}
                </div>

                {/* WINCAIRS Fallback Inspector Dialog */}
                <WincairsFallbackDialog
                    open={isFallbackDialogOpen}
                    onOpenChange={setIsFallbackDialogOpen}
                    fallbackComponents={fallbackComponents}
                    platformTitle={selectedPlatform.title}
                    onSelectComponent={handleSelectComponent}
                />

                {/* Print Face Selection Dialog */}
                <PrintFaceDialog
                    isOpen={isPrintFaceDialogOpen}
                    onClose={() => setIsPrintFaceDialogOpen(false)}
                    platformTitle={selectedPlatform.title}
                    faces={faces}
                    componentLayouts={webapp3dData?.components && webapp3dData.components.length > 0 ? webapp3dData.components : (components || [])}
                    foundationMembers={webapp3dData?.foundationMembers || []}
                    elevations={elevations}
                />

                {/* Inspection Status Dialog */}
                <InspectionStatusDialog
                    isOpen={isInspectionDialogOpen}
                    onClose={() => setIsInspectionDialogOpen(false)}
                    platformId={selectedPlatform.plat_id}
                    platformTitle={selectedPlatform.title}
                    selectedFilters={inspectionFilters}
                    onFiltersChange={setInspectionFilters}
                    selectedJobpackId={inspectionJobpackId}
                    onJobpackChange={(id) => {
                        setInspectionJobpackId(id);
                        if (id !== null) {
                            setInspectionTaskJobpackId(null);
                            setAnomalyJobpackId(null);
                        }
                    }}
                    selectedSowReportNo={inspectionSowReportNo}
                    onSowReportChange={setInspectionSowReportNo}
                    onSelectComponent={handleSelectComponent}
                />

                {/* Inspection Task Dialog */}
                <InspectionTaskDialog
                    isOpen={isInspectionTaskDialogOpen}
                    onClose={() => setIsInspectionTaskDialogOpen(false)}
                    platformId={selectedPlatform.plat_id}
                    platformTitle={selectedPlatform.title}
                    selectedJobpackId={inspectionTaskJobpackId}
                    onJobpackChange={(id) => {
                        setInspectionTaskJobpackId(id);
                        if (id !== null) {
                            setInspectionJobpackId(null);
                            setAnomalyJobpackId(null);
                        }
                    }}
                    selectedSowReportNo={inspectionTaskSowReportNo}
                    onSowReportChange={setInspectionTaskSowReportNo}
                    selectedTaskCode={selectedInspectionTaskCode}
                    onTaskCodeChange={setSelectedInspectionTaskCode}
                    onSelectComponent={handleSelectComponent}
                    onResetColors={() => {
                        setInspectionTaskJobpackId(null);
                        setInspectionTaskSowReportNo(null);
                        setSelectedInspectionTaskCode("ALL");
                    }}
                />

                {/* Anomaly Status Dialog */}
                <AnomalyStatusDialog
                    isOpen={isAnomalyStatusDialogOpen}
                    onClose={() => setIsAnomalyStatusDialogOpen(false)}
                    platformId={selectedPlatform.plat_id}
                    platformTitle={selectedPlatform.title}
                    selectedJobpackId={anomalyJobpackId}
                    onJobpackChange={(id) => {
                        setAnomalyJobpackId(id);
                        if (id !== null) {
                            setInspectionJobpackId(null);
                            setInspectionTaskJobpackId(null);
                        }
                    }}
                    selectedSowReportNo={anomalySowReportNo}
                    onSowReportChange={setAnomalySowReportNo}
                    selectedStatusFilters={anomalyStatusFilters}
                    onStatusFiltersChange={setAnomalyStatusFilters}
                    onSelectComponent={handleSelectComponent}
                    onResetColors={() => {
                        setAnomalyJobpackId(null);
                        setAnomalySowReportNo(null);
                        setAnomalyStatusFilters(["Open", "Rectified"]);
                    }}
                />

                {/* Platform Specifications & Extended Data Modal */}
                <PlatformSpecsDialog
                    open={isPlatformSpecsOpen}
                    onOpenChange={setIsPlatformSpecsOpen}
                    platformDetails={platformDetails}
                    isLoading={isPlatformDetailLoading}
                    onSuccess={(updatedPlatform) => {
                        if (updatedPlatform) {
                            setSelectedPlatform((prev) => prev ? { ...prev, ...updatedPlatform } : updatedPlatform);
                        }
                        mutateComponents();
                        if (mutateWebapp3d) mutateWebapp3d();
                    }}
                />
            </div>
        );
    }

    return (
        <div className="flex-1 w-full flex flex-col overflow-y-auto custom-scrollbar bg-slate-50/50 dark:bg-transparent animate-in fade-in duration-700">
            <div className="max-w-7xl mx-auto w-full p-8 space-y-8">
                {/* Header Section */}
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
                    <div className="flex items-center gap-4">
                        <div className="h-14 w-14 rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white flex items-center justify-center shadow-lg shadow-blue-500/20">
                            <Box className="h-7 w-7" />
                        </div>
                        <div>
                            <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.3em] text-slate-400 mb-1">
                                <span className="opacity-50">Utilities</span>
                                <div className="h-1 w-1 rounded-full bg-blue-500" />
                                <span className="text-blue-600/80">3D Models</span>
                            </div>
                            <h1 className="text-3xl font-black tracking-tighter text-slate-900 dark:text-white uppercase leading-none">Platform 3D</h1>
                        </div>
                    </div>

                    {/* Controls Bar: Search & View Toggle */}
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 flex-1 max-w-xl justify-end">
                        <div className="relative flex-1">
                            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                            <Input
                                placeholder="Search platforms by name..."
                                className="pl-10 pr-10 h-11 bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 rounded-xl font-medium shadow-sm ring-0 focus-visible:ring-2 focus-visible:ring-blue-500/20 transition-all text-xs"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                            />
                            {searchQuery && (
                                <button
                                    onClick={() => setSearchQuery("")}
                                    className="absolute right-3.5 top-1/2 -translate-y-1/2 h-5 w-5 rounded-full bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 flex items-center justify-center text-slate-500 transition-colors"
                                >
                                    <X className="h-3 w-3" />
                                </button>
                            )}
                        </div>

                        {/* View Mode Toggle: Cards vs List */}
                        <div className="flex p-1 bg-slate-100 dark:bg-slate-800/80 rounded-xl border border-slate-200 dark:border-slate-700/60 shadow-inner shrink-0">
                            <button
                                onClick={() => handleViewModeChange("card")}
                                className={cn(
                                    "flex items-center justify-center px-3.5 h-9 rounded-lg transition-all gap-1.5 text-xs font-bold uppercase tracking-wider",
                                    viewMode === "card"
                                        ? "bg-white dark:bg-slate-900 shadow-sm text-blue-600 dark:text-blue-400 font-black"
                                        : "text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
                                )}
                                title="Button / Card Grid View"
                            >
                                <LayoutGrid className="w-3.5 h-3.5" />
                                <span>Cards</span>
                            </button>
                            <button
                                onClick={() => handleViewModeChange("list")}
                                className={cn(
                                    "flex items-center justify-center px-3.5 h-9 rounded-lg transition-all gap-1.5 text-xs font-bold uppercase tracking-wider",
                                    viewMode === "list"
                                        ? "bg-white dark:bg-slate-900 shadow-sm text-blue-600 dark:text-blue-400 font-black"
                                        : "text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
                                )}
                                title="List / Table View"
                            >
                                <List className="w-3.5 h-3.5" />
                                <span>List</span>
                            </button>
                        </div>
                    </div>
                </div>

                {/* Main View Section (Grid / Icon vs Listing) */}
                {(isPlatformsLoading || (initialPlatformIdRef.current && !selectedPlatform)) ? (
                    <div className="flex-1 flex flex-col items-center justify-center p-20 space-y-4">
                        <div className="w-16 h-16 border-4 border-slate-100 border-t-blue-600 rounded-full animate-spin" />
                        <p className="text-xs font-black uppercase tracking-widest text-slate-400">
                            {initialPlatformIdRef.current ? "Restoring 3D Environment..." : "Loading Fleet Library..."}
                        </p>
                    </div>
                ) : viewMode === "card" ? (
                    /* Button / Card Grid View */
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6 animate-in fade-in slide-in-from-bottom-4 duration-700">
                        {filteredAndSortedPlatforms.map((p) => (
                            <button
                                key={p.plat_id}
                                onClick={() => handleSelectPlatform(p)}
                                className="group text-left"
                            >
                                <div className="relative h-[20rem] flex flex-col rounded-[2.5rem] overflow-hidden border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl shadow-slate-200/50 dark:shadow-black/20 hover:shadow-2xl hover:scale-[1.02] transition-all duration-500">
                                    {/* Visual Area */}
                                    <div className="relative flex-1 flex items-center justify-center p-6 bg-slate-50/50 dark:bg-slate-950/30 overflow-hidden">
                                        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                                            <div className="w-40 h-40 rounded-full bg-gradient-to-br from-blue-400/10 to-indigo-400/10 group-hover:scale-125 transition-transform duration-1000" />
                                            <div className="absolute w-28 h-28 rounded-full bg-gradient-to-br from-blue-500/15 to-indigo-500/15 group-hover:scale-150 transition-transform duration-700" />
                                        </div>
                                        <div className="relative z-10 text-blue-600 dark:text-blue-400 group-hover:text-blue-500 group-hover:scale-110 transition-all duration-500 drop-shadow-2xl">
                                            <Layers className="w-16 h-16 stroke-[1.5]" />
                                        </div>
                                        <div className="absolute top-4 right-4">
                                            <div className="h-10 w-10 rounded-xl bg-white/50 dark:bg-slate-800/50 backdrop-blur-sm border border-white dark:border-slate-700 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                                                <Maximize2 className="h-5 w-5 text-blue-600" />
                                            </div>
                                        </div>
                                    </div>

                                    {/* Content */}
                                    <div className="p-6 pb-8 bg-white dark:bg-slate-900 relative flex flex-col items-center">
                                        <div className="px-3 py-1 rounded-full bg-blue-50 dark:bg-blue-900/30 text-[9px] font-black text-blue-600 dark:text-blue-400 uppercase tracking-widest mb-3 border border-blue-100 dark:border-blue-800/50">
                                            {p.ptype || "Structure"}
                                        </div>
                                        <h3 className="text-sm font-black text-center uppercase tracking-tight text-slate-900 dark:text-white group-hover:text-blue-600 transition-colors leading-tight mb-4">
                                            {p.title}
                                        </h3>
                                        <div className="w-full h-px bg-slate-50 dark:bg-slate-800 mb-4" />
                                        <div className="flex items-center gap-2 text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                                            View 3D Model <ChevronRight className="h-3 w-3" />
                                        </div>
                                    </div>

                                    {/* ID Badge */}
                                    <div className="absolute top-4 left-4">
                                        <div className="px-2.5 py-1 rounded-lg bg-slate-900/90 text-[8px] font-black text-white uppercase tracking-[0.2em]">
                                            ID: {p.plat_id}
                                        </div>
                                    </div>
                                </div>
                            </button>
                        ))}
                    </div>
                ) : (
                    /* List / Table View with Column Sorting */
                    <div className="rounded-[2rem] overflow-hidden border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl shadow-slate-200/50 dark:shadow-black/20 animate-in fade-in slide-in-from-bottom-4 duration-700">
                        <Table>
                            <TableHeader>
                                <TableRow className="hover:bg-transparent border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 h-16">
                                    <TableHead className="w-[70px] px-6 text-[10px] font-black uppercase tracking-[0.2em] text-slate-400">
                                        Icon
                                    </TableHead>
                                    <TableHead className="px-6">
                                        <button
                                            onClick={() => handleSort("title")}
                                            className="group flex items-center text-[10px] font-black uppercase tracking-[0.2em] text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
                                        >
                                            Platform Name
                                            <SortIcon field="title" />
                                        </button>
                                    </TableHead>
                                    <TableHead className="px-6">
                                        <button
                                            onClick={() => handleSort("field_name")}
                                            className="group flex items-center text-[10px] font-black uppercase tracking-[0.2em] text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
                                        >
                                            Oil Field
                                            <SortIcon field="field_name" />
                                        </button>
                                    </TableHead>
                                    <TableHead className="px-6">
                                        <button
                                            onClick={() => handleSort("plegs")}
                                            className="group flex items-center text-[10px] font-black uppercase tracking-[0.2em] text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
                                        >
                                            Legs
                                            <SortIcon field="plegs" />
                                        </button>
                                    </TableHead>
                                    <TableHead className="px-6">
                                        <button
                                            onClick={() => handleSort("process")}
                                            className="group flex items-center text-[10px] font-black uppercase tracking-[0.2em] text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
                                        >
                                            Process
                                            <SortIcon field="process" />
                                        </button>
                                    </TableHead>
                                    <TableHead className="px-6">
                                        <button
                                            onClick={() => handleSort("ptype")}
                                            className="group flex items-center text-[10px] font-black uppercase tracking-[0.2em] text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
                                        >
                                            Type
                                            <SortIcon field="ptype" />
                                        </button>
                                    </TableHead>
                                    <TableHead className="px-6 text-right text-[10px] font-black uppercase tracking-[0.2em] text-slate-400">
                                        Action
                                    </TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {filteredAndSortedPlatforms.map((p) => (
                                    <TableRow
                                        key={`platform-3d-${p.plat_id}`}
                                        className="group cursor-pointer border-b border-slate-50 dark:border-slate-800/50 hover:bg-blue-50/40 dark:hover:bg-blue-900/20 transition-all duration-300"
                                        onClick={() => setSelectedPlatform(p)}
                                    >
                                        <TableCell className="px-6 py-3.5">
                                            <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/50 border border-blue-100 dark:border-blue-900/40 flex items-center justify-center text-blue-600 dark:text-blue-400 group-hover:scale-110 group-hover:bg-blue-600 group-hover:text-white transition-all shadow-sm">
                                                <Layers className="w-5 h-5 stroke-[1.75]" />
                                            </div>
                                        </TableCell>
                                        <TableCell className="px-6 py-3.5">
                                            <div className="flex flex-col">
                                                <span className="text-sm font-black text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors uppercase tracking-tight">
                                                    {p.title}
                                                </span>
                                            </div>
                                        </TableCell>
                                        <TableCell className="px-6 py-3.5">
                                            <span className="text-xs font-bold text-slate-600 dark:text-slate-300 uppercase">
                                                {p.field_name || p.pfield || "—"}
                                            </span>
                                        </TableCell>
                                        <TableCell className="px-6 py-3.5">
                                            <div className="flex items-center gap-1.5">
                                                <div className="h-1.5 w-1.5 rounded-full bg-blue-500" />
                                                <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                                                    {p.plegs !== null && p.plegs !== undefined ? p.plegs : "—"}
                                                </span>
                                            </div>
                                        </TableCell>
                                        <TableCell className="px-6 py-3.5">
                                            <span className="text-xs font-bold text-slate-600 dark:text-slate-300 uppercase">
                                                {p.process || "—"}
                                            </span>
                                        </TableCell>
                                        <TableCell className="px-6 py-3.5">
                                            <span className="px-2.5 py-1 rounded-full bg-blue-50 dark:bg-blue-900/30 text-[9px] font-black text-blue-600 dark:text-blue-400 uppercase tracking-widest border border-blue-100 dark:border-blue-800/50">
                                                {p.ptype || "Structure"}
                                            </span>
                                        </TableCell>
                                        <TableCell className="px-6 py-3.5 text-right">
                                            <Button
                                                size="sm"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    setSelectedPlatform(p);
                                                }}
                                                className="rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-md shadow-blue-500/20 gap-1.5 transition-transform group-hover:scale-105"
                                            >
                                                <Eye className="w-3.5 h-3.5" />
                                                <span>View 3D</span>
                                            </Button>
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </div>
                )}

                {!isPlatformsLoading && (
                    <ScrollSentinel
                        hasNextPage={platformsHasNextPage}
                        isFetchingNextPage={platformsFetchingNext}
                        onLoadMore={fetchNextPlatforms}
                        loadedCount={filteredAndSortedPlatforms.length}
                        totalItems={platformsTotalItems}
                    />
                )}

                {filteredAndSortedPlatforms.length === 0 && !isPlatformsLoading && (
                    <div className="text-center py-24 bg-white dark:bg-slate-900 rounded-[2.5rem] border border-dashed border-slate-200 dark:border-slate-800 shadow-sm animate-in fade-in zoom-in duration-500">
                        <Waves className="w-16 h-16 mx-auto text-slate-200 dark:text-slate-800 mb-4" />
                        <p className="text-slate-400 font-bold uppercase tracking-widest text-xs">No matching platform model found</p>
                    </div>
                )}
            </div>
        </div>
    );
}
