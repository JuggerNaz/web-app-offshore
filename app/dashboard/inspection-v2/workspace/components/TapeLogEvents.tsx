"use client";

import React, { useState, useMemo, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { 
    History, 
    Trash2, 
    Edit, 
    Clock, 
    Video, 
    Film,
    Folder,
    FolderOpen,
    ChevronRight,
    ChevronDown,
    Layers,
    AlertCircle,
    CheckCircle2,
    Play,
    Square,
    Pause,
    Bookmark,
    FileText,
    Eye,
    EyeOff,
    Search,
    X,
    Filter,
    ChevronsUpDown,
    ArrowUpDown,
    Camera,
    Plus,
    RefreshCw,
    Calendar,
    Sparkles,
    Check,
    ArrowRight,
    ArrowRightLeft,
    Loader2,
    Anchor
} from "lucide-react";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue
} from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Badge } from "@/components/ui/badge";
import { 
    formatClientDateTime, 
    toLocalDateString,
    toLocalTimeString,
    combineLocalDateAndTimeToUtcIso,
    parseClientDate, 
    parseDbDate 
} from "@/utils/client-date";
import { SmartTimeInput } from "@/components/ui/smart-time-input";
import { createClient } from "@/utils/supabase/client";
import { toast } from "sonner";
import { format } from "date-fns";
import { useUserProfile } from "@/components/user-profile-provider";

interface TapeLogEventsProps {
    videoEvents: any[];
    handleDeleteEvent: (id: string, logType: string, realId: number) => Promise<void> | void;
    onEditEvent: (ev: any) => void;
    expanded?: boolean;
    setExpanded?: (v: boolean) => void;
    isFloating?: boolean;
    inline?: boolean;
    onRefresh?: () => Promise<void> | void;
    deployments?: any[];
    activeDep?: any;
    inspMethod?: "DIVING" | "ROV";
    jobPackId?: string | number | null;
    structureId?: string | number | null;
    jobTapes?: any[];
    activeTapeNo?: string | null;
    activeTapeId?: number | string | null;
    activeChapter?: number | string | null;
}

const STANDARD_ACTIONS = [
    { value: "START TAPE", dbCode: "NEW_LOG_START", label: "Start Tape", color: "emerald", icon: Play },
    { value: "STOP TAPE", dbCode: "END", label: "Stop Tape", color: "rose", icon: Square },
    { value: "PAUSE", dbCode: "PAUSE", label: "Pause Tape", color: "amber", icon: Pause },
    { value: "RESUME", dbCode: "RESUME", label: "Resume Tape", color: "blue", icon: Play },
    { value: "START TASK", dbCode: "START_TASK", label: "Start Task", color: "cyan", icon: Bookmark },
    { value: "STOP TASK", dbCode: "STOP_TASK", label: "Stop Task", color: "indigo", icon: Bookmark },
    { value: "NOTE", dbCode: "NOTE", label: "Note / Remark", color: "purple", icon: FileText },
    { value: "PRE-INSPECTION", dbCode: "PRE_INSPECTION", label: "Pre-Inspection", color: "sky", icon: Camera },
    { value: "POST-INSPECTION", dbCode: "POST_INSPECTION", label: "Post-Inspection", color: "teal", icon: Camera },
    { value: "INTRODUCTION", dbCode: "INTRODUCTION", label: "Introduction", color: "slate", icon: Video },
    { value: "CUSTOM", dbCode: "CUSTOM", label: "Custom Event", color: "violet", icon: Layers },
];

export const TapeLogEvents: React.FC<TapeLogEventsProps> = ({
    videoEvents: initialVideoEvents,
    handleDeleteEvent,
    onEditEvent,
    expanded,
    setExpanded,
    isFloating = false,
    inline = false,
    onRefresh,
    deployments = [],
    activeDep,
    inspMethod = "DIVING",
    jobPackId,
    structureId,
    jobTapes = [],
    activeTapeNo,
    activeTapeId,
    activeChapter,
}) => {
    const { activeCompanyId } = useUserProfile();
    const supabase = useMemo(() => createClient(), []);

    const currentTapeName = useMemo(() => {
        if (activeTapeNo && activeTapeNo.trim() && activeTapeNo !== "N/A") return activeTapeNo.trim();
        if (activeTapeId && jobTapes && jobTapes.length > 0) {
            const found = jobTapes.find((t: any) => String(t.tape_id) === String(activeTapeId));
            if (found?.tape_no) return found.tape_no.trim();
        }
        return "";
    }, [activeTapeNo, activeTapeId, jobTapes]);

    const currentChapterStr = useMemo(() => {
        if (activeChapter != null && String(activeChapter) !== "N/A" && String(activeChapter).trim() !== "") {
            return String(activeChapter).trim();
        }
        if (activeTapeId && jobTapes && jobTapes.length > 0) {
            const found = jobTapes.find((t: any) => String(t.tape_id) === String(activeTapeId));
            if (found?.chapter_no != null && String(found.chapter_no) !== "N/A") {
                return String(found.chapter_no).trim();
            }
        }
        return "1";
    }, [activeChapter, activeTapeId, jobTapes]);

    // Local events list synchronized with initial prop
    const [localEvents, setLocalEvents] = useState<any[]>(initialVideoEvents || []);

    useEffect(() => {
        setLocalEvents(initialVideoEvents || []);
    }, [initialVideoEvents]);

    const [selectedTapeFilter, setSelectedTapeFilter] = useState<string>(() => {
        if (activeTapeNo && activeTapeNo.trim() && activeTapeNo !== "N/A") return activeTapeNo.trim();
        return "ALL";
    });
    const [showInspectionLogs, setShowInspectionLogs] = useState<boolean>(true);
    const [sortOrder, setSortOrder] = useState<"desc" | "asc">("desc");
    const [searchQuery, setSearchQuery] = useState<string>("");
    const [expandedTapes, setExpandedTapes] = useState<Set<string>>(new Set());
    const [expandedChapters, setExpandedChapters] = useState<Set<string>>(new Set());
    const [hasInitializedExpand, setHasInitializedExpand] = useState<boolean>(false);

    // Add Missing Tape Log Dialog State
    const [isAddModalOpen, setIsAddModalOpen] = useState<boolean>(false);
    const [isEditModalOpen, setIsEditModalOpen] = useState<boolean>(false);
    const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

    // Move Tape to Another Dive Dialog State
    const [isMoveTapeModalOpen, setIsMoveTapeModalOpen] = useState<boolean>(false);
    const [moveTargetTapeNo, setMoveTargetTapeNo] = useState<string>("");
    const [moveCurrentDiveNo, setMoveCurrentDiveNo] = useState<string>("");
    const [moveTargetDiveId, setMoveTargetDiveId] = useState<string>("");
    const [isMovingTape, setIsMovingTape] = useState<boolean>(false);
    const [fetchedDeployments, setFetchedDeployments] = useState<any[]>([]);

    // Fetch fallback deployments if not provided via props
    useEffect(() => {
        if (deployments && deployments.length > 0) {
            setFetchedDeployments(deployments);
            return;
        }

        let isMounted = true;
        async function loadDeployments() {
            try {
                const table = inspMethod === "ROV" ? "insp_rov_jobs" : "insp_dive_jobs";
                const idCol = inspMethod === "ROV" ? "rov_job_id" : "dive_job_id";
                let query = supabase.from(table).select("*").order(idCol, { ascending: false });
                if (jobPackId && !isNaN(Number(jobPackId))) query = query.eq("jobpack_id", Number(jobPackId));
                if (structureId && !isNaN(Number(structureId))) query = query.eq("structure_id", Number(structureId));

                const { data, error } = await query;
                if (!error && data && isMounted) {
                    const mapped = data.map((d: any) => {
                        const rawId = d.dive_job_id || d.rov_job_id || d.id;
                        const jNo = d.dive_no || d.deployment_no || d.rov_job_no || `JOB-${rawId}`;
                        const dName = d.diver_name || d.rov_system || d.rov_operator || "Unnamed";
                        const dDate = d.created_at || d.date || d.dive_date || d.start_date || d.start_time;
                        return { id: String(rawId), jobNo: jNo, name: dName, created_at: dDate, raw: d };
                    });
                    setFetchedDeployments(mapped);
                }
            } catch (err) {
                console.warn("[TapeLogEvents] Could not fetch deployments:", err);
            }
        }
        loadDeployments();
        return () => { isMounted = false; };
    }, [deployments, inspMethod, jobPackId, structureId, supabase]);

    const availableDeployments = useMemo(() => {
        return deployments && deployments.length > 0 ? deployments : fetchedDeployments;
    }, [deployments, fetchedDeployments]);

    // Form State for Add / Edit
    const [formTapeNo, setFormTapeNo] = useState<string>("");
    const [formCustomTapeNo, setFormCustomTapeNo] = useState<string>("");
    const [formChapterNo, setFormChapterNo] = useState<string>("1");
    const [formCustomChapterNo, setFormCustomChapterNo] = useState<string>("");
    const [formAction, setFormAction] = useState<string>("START TAPE");
    const [formDate, setFormDate] = useState<string>("");
    const [formTime, setFormTime] = useState<string>("");
    const [formTimecode, setFormTimecode] = useState<string>("00:00:00");
    const [formRemarks, setFormRemarks] = useState<string>("");
    const [formEditingId, setFormEditingId] = useState<{ id: string; realId: number; logType: string } | null>(null);
    const [formEditingEvent, setFormEditingEvent] = useState<any | null>(null);
    const [isAutoDateCalculated, setIsAutoDateCalculated] = useState<boolean>(true);

    const formatSecondsToTimecode = (totalSeconds: number): string => {
        const s = Math.max(0, Math.floor(totalSeconds));
        const hrs = Math.floor(s / 3600);
        const mins = Math.floor((s % 3600) / 60);
        const secs = s % 60;
        return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
    };

    const timecodeToSeconds = (tc: string): number => {
        if (!tc) return 0;
        const parts = tc.split(":").map(p => parseInt(p, 10) || 0);
        if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
        if (parts.length === 2) return parts[0] * 60 + parts[1];
        return parseInt(tc, 10) || 0;
    };

    // Sort events by Inspection Date & Time (local timezone), then Counter No (Timecode), then ID
    const sortedEvents = useMemo(() => {
        const normalized = (localEvents || []).map((ev) => {
            let tNo = ev.tapeNo;
            let chNo = ev.chapterNo;
            let dNo = ev.diveNo;
            let struct = ev.structure;

            const tId = ev.tapeId || ev.tape_id;
            if (tId && jobTapes && jobTapes.length > 0) {
                const matched = jobTapes.find((t: any) => String(t.tape_id) === String(tId));
                if (matched) {
                    if (!tNo || tNo === "Unassigned" || tNo === "N/A") tNo = matched.tape_no;
                    if (!chNo || chNo === "N/A" || chNo === "No Chapter") {
                        if (matched.chapter_no != null) chNo = String(matched.chapter_no);
                    }
                    if (!dNo || dNo === "N/A") dNo = matched.dive_job_no || matched.rov_job_no || activeDep?.jobNo || dNo;
                    if (!struct || struct === "N/A") struct = matched.structure_name || struct;
                }
            }
            const resolvedEventTime = (() => {
                if (ev.eventTime) return ev.eventTime;
                if (ev.rawRecord?.inspection_date && ev.rawRecord?.inspection_time) {
                    return combineLocalDateAndTimeToUtcIso(ev.rawRecord.inspection_date, ev.rawRecord.inspection_time);
                }
                if (ev.rawRecord?.inspection_date) {
                    return combineLocalDateAndTimeToUtcIso(ev.rawRecord.inspection_date, "00:00:00");
                }
                if (ev.rawRecord?.cr_date) {
                    return parseClientDate(ev.rawRecord.cr_date).toISOString();
                }
                return null;
            })();
            return {
                ...ev,
                tapeNo: tNo,
                chapterNo: chNo,
                diveNo: dNo,
                structure: struct,
                eventTime: resolvedEventTime,
            };
        });

        const dir = sortOrder === "asc" ? 1 : -1;
        return normalized.sort((a, b) => {
            const timeA = a.eventTime ? parseClientDate(a.eventTime).getTime() : 0;
            const timeB = b.eventTime ? parseClientDate(b.eventTime).getTime() : 0;
            if (timeA !== timeB) {
                return (timeA - timeB) * dir;
            }
            const counterA = a.tape_counter_start != null 
                ? Number(a.tape_counter_start) 
                : timecodeToSeconds(a.time || "00:00:00");
            const counterB = b.tape_counter_start != null 
                ? Number(b.tape_counter_start) 
                : timecodeToSeconds(b.time || "00:00:00");
            if (counterA !== counterB) {
                return (counterA - counterB) * dir;
            }
            const idA = Number(a.realId) || 0;
            const idB = Number(b.realId) || 0;
            if (idA !== idB) {
                return (idA - idB) * dir;
            }
            return String(a.id || "").localeCompare(String(b.id || "")) * dir;
        });
    }, [localEvents, jobTapes, activeDep, sortOrder]);

    // Distinct tapes summary
    const distinctTapes = useMemo(() => {
        const tapeCounts: Record<string, { total: number; tapeLogs: number; inspLogs: number; chapters: Set<string> }> = {};

        // Ensure all jobTapes are registered in distinctTapes so their tabs and chapters appear
        (jobTapes || []).forEach((jt: any) => {
            if (jt.tape_no) {
                const tName = jt.tape_no.trim();
                const ch = jt.chapter_no != null ? String(jt.chapter_no) : "1";
                if (!tapeCounts[tName]) {
                    tapeCounts[tName] = { total: 0, tapeLogs: 0, inspLogs: 0, chapters: new Set([ch]) };
                } else {
                    tapeCounts[tName].chapters.add(ch);
                }
            }
        });

        sortedEvents.forEach(ev => {
            const tNo = ev.tapeNo && ev.tapeNo !== "N/A" ? ev.tapeNo : "Unassigned";
            const chNo = ev.chapterNo != null && String(ev.chapterNo) !== "N/A" ? String(ev.chapterNo) : "1";
            if (!tapeCounts[tNo]) {
                tapeCounts[tNo] = { total: 0, tapeLogs: 0, inspLogs: 0, chapters: new Set() };
            }
            tapeCounts[tNo].total += 1;
            tapeCounts[tNo].chapters.add(chNo);
            const isInsp = ev.logType === "insp" || ev.action === "INSPECTION" || ev.action === "ANOMALY" || ev.action === "DEFECT";
            if (isInsp) {
                tapeCounts[tNo].inspLogs += 1;
            } else {
                tapeCounts[tNo].tapeLogs += 1;
            }
        });

        // Ensure current active tape & chapter is in distinctTapes
        if (currentTapeName) {
            if (!tapeCounts[currentTapeName]) {
                tapeCounts[currentTapeName] = { total: 0, tapeLogs: 0, inspLogs: 0, chapters: new Set([currentChapterStr]) };
            } else {
                tapeCounts[currentTapeName].chapters.add(currentChapterStr);
            }
        }

        return tapeCounts;
    }, [sortedEvents, jobTapes, currentTapeName, currentChapterStr]);

    // Available tape list for dropdowns
    const availableTapeList = useMemo(() => {
        return Object.keys(distinctTapes).filter(t => t !== "Unassigned").sort((a, b) => 
            a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" })
        );
    }, [distinctTapes]);

    // Filter events by selected tape, show/hide inspection logs, and search query
    const filteredEvents = useMemo(() => {
        let list = sortedEvents;

        // 1. Tape filter
        if (selectedTapeFilter !== "ALL") {
            list = list.filter(ev => {
                const tNo = ev.tapeNo && ev.tapeNo !== "N/A" ? ev.tapeNo : "Unassigned";
                return tNo === selectedTapeFilter;
            });
        }

        // 2. Inspection log show/hide
        if (!showInspectionLogs) {
            list = list.filter(ev => {
                const isInsp = ev.logType === "insp" || ev.action === "INSPECTION" || ev.action === "ANOMALY" || ev.action === "DEFECT";
                return !isInsp;
            });
        }

        // 3. Search query
        if (searchQuery.trim()) {
            const q = searchQuery.toLowerCase().trim();
            list = list.filter(ev => {
                const actionMatch = (ev.action || "").toLowerCase().includes(q);
                const tapeMatch = (ev.tapeNo || "").toLowerCase().includes(q);
                const chMatch = (String(ev.chapterNo || "")).toLowerCase().includes(q);
                const timeMatch = (ev.time || "").toLowerCase().includes(q);
                const remarksMatch = (ev.remarks || "").toLowerCase().includes(q);
                const diveMatch = (ev.diveNo || "").toLowerCase().includes(q);
                const structMatch = (ev.structure || "").toLowerCase().includes(q);
                const compMatch = (ev.componentQid || "").toLowerCase().includes(q) || (ev.compCode || "").toLowerCase().includes(q);
                const inspTypeMatch = (ev.inspTypeName || "").toLowerCase().includes(q) || (ev.inspTypeCode || "").toLowerCase().includes(q);
                const anomMatch = (ev.anomalyRef || "").toLowerCase().includes(q) || (ev.defectCode || "").toLowerCase().includes(q) || (ev.defectDesc || "").toLowerCase().includes(q);
                return actionMatch || tapeMatch || chMatch || timeMatch || remarksMatch || diveMatch || structMatch || compMatch || inspTypeMatch || anomMatch;
            });
        }

        return list;
    }, [sortedEvents, selectedTapeFilter, showInspectionLogs, searchQuery]);

    // Build hierarchical tree: Tape -> Chapter -> Events
    const treeData = useMemo(() => {
        const tapesMap: Record<string, {
            tapeNo: string;
            tapeId?: string | number;
            diveNo: string;
            structure: string;
            chapters: Record<string, typeof filteredEvents>;
            sortedChapterKeys: string[];
            totalCount: number;
            tapeCount: number;
            inspCount: number;
        }> = {};

        filteredEvents.forEach(ev => {
            const tNo = ev.tapeNo && ev.tapeNo !== "N/A" ? ev.tapeNo : "Unassigned";
            const chNo = ev.chapterNo != null && String(ev.chapterNo) !== "N/A" ? String(ev.chapterNo) : "No Chapter";

            if (!tapesMap[tNo]) {
                tapesMap[tNo] = {
                    tapeNo: tNo,
                    tapeId: ev.tapeId || ev.tape_id,
                    diveNo: ev.diveNo || "N/A",
                    structure: ev.structure || "N/A",
                    chapters: {},
                    sortedChapterKeys: [],
                    totalCount: 0,
                    tapeCount: 0,
                    inspCount: 0,
                };
            }

            if (!tapesMap[tNo].chapters[chNo]) {
                tapesMap[tNo].chapters[chNo] = [];
            }

            tapesMap[tNo].chapters[chNo].push(ev);
            tapesMap[tNo].totalCount += 1;

            const isInsp = ev.logType === "insp" || ev.action === "INSPECTION" || ev.action === "ANOMALY" || ev.action === "DEFECT";
            if (isInsp) tapesMap[tNo].inspCount += 1;
            else tapesMap[tNo].tapeCount += 1;
        });

        // Ensure jobTapes and active tape are represented in tapesMap (so newly added tapes or empty active chapters appear)
        (jobTapes || []).forEach((jt: any) => {
            if (jt.tape_no) {
                const tNo = jt.tape_no.trim();
                if (selectedTapeFilter !== "ALL" && selectedTapeFilter !== tNo) return;
                const chNo = jt.chapter_no != null && String(jt.chapter_no) !== "N/A" ? String(jt.chapter_no) : "1";

                if (!tapesMap[tNo]) {
                    tapesMap[tNo] = {
                        tapeNo: tNo,
                        tapeId: jt.tape_id,
                        diveNo: jt.dive_job_no || jt.rov_job_no || activeDep?.jobNo || "N/A",
                        structure: jt.structure_name || "N/A",
                        chapters: {},
                        sortedChapterKeys: [],
                        totalCount: 0,
                        tapeCount: 0,
                        inspCount: 0,
                    };
                }

                if (!tapesMap[tNo].chapters[chNo]) {
                    tapesMap[tNo].chapters[chNo] = [];
                }
            }
        });

        if (currentTapeName && (selectedTapeFilter === "ALL" || selectedTapeFilter === currentTapeName)) {
            if (!tapesMap[currentTapeName]) {
                tapesMap[currentTapeName] = {
                    tapeNo: currentTapeName,
                    tapeId: activeTapeId || undefined,
                    diveNo: activeDep?.jobNo || "N/A",
                    structure: "N/A",
                    chapters: {},
                    sortedChapterKeys: [],
                    totalCount: 0,
                    tapeCount: 0,
                    inspCount: 0,
                };
            }
            if (currentChapterStr && !tapesMap[currentTapeName].chapters[currentChapterStr]) {
                tapesMap[currentTapeName].chapters[currentChapterStr] = [];
            }
        }

        // Sort tapes
        const sortedTapeKeys = Object.keys(tapesMap).sort((a, b) => {
            if (a === "Unassigned") return 1;
            if (b === "Unassigned") return -1;
            return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
        });

        // Sort chapters in each tape descending
        sortedTapeKeys.forEach(tKey => {
            const chMap = tapesMap[tKey].chapters;
            tapesMap[tKey].sortedChapterKeys = Object.keys(chMap).sort((a, b) => {
                if (a === "No Chapter") return 1;
                if (b === "No Chapter") return -1;
                const numA = parseInt(a, 10);
                const numB = parseInt(b, 10);
                if (!isNaN(numA) && !isNaN(numB)) {
                    return numB - numA;
                }
                return b.localeCompare(a);
            });
        });

        return {
            tapesMap,
            sortedTapeKeys,
        };
    }, [filteredEvents, jobTapes, selectedTapeFilter, currentTapeName, currentChapterStr, activeTapeId, activeDep]);

    // When the history modal opens (expanded becomes true), default focus to current tape and chapter
    const prevExpandedRef = React.useRef(false);

    useEffect(() => {
        if (expanded && !prevExpandedRef.current) {
            if (currentTapeName) {
                setSelectedTapeFilter(currentTapeName);
                setExpandedTapes(prev => new Set(prev).add(currentTapeName));
            }
            if (currentTapeName && currentChapterStr) {
                const fullChKey = `${currentTapeName}___${currentChapterStr}`;
                setExpandedChapters(prev => new Set(prev).add(fullChKey));
            }

            // Smoothly scroll target tape/chapter into view and highlight it
            const timer = setTimeout(() => {
                const targetChId = currentTapeName && currentChapterStr 
                    ? `chapter-node-${currentTapeName}-${currentChapterStr}`.replace(/[^\w-]/g, "_")
                    : "";
                const el = targetChId ? document.getElementById(targetChId) : null;
                if (el) {
                    el.scrollIntoView({ behavior: "smooth", block: "center" });
                    el.classList.add("ring-2", "ring-cyan-400", "ring-offset-2", "ring-offset-slate-900");
                    setTimeout(() => {
                        el.classList.remove("ring-2", "ring-cyan-400", "ring-offset-2", "ring-offset-slate-900");
                    }, 2500);
                } else if (currentTapeName) {
                    const tapeEl = document.getElementById(`tape-node-${currentTapeName}`.replace(/[^\w-]/g, "_"));
                    if (tapeEl) {
                        tapeEl.scrollIntoView({ behavior: "smooth", block: "center" });
                    }
                }
            }, 300);

            return () => clearTimeout(timer);
        }
        prevExpandedRef.current = !!expanded;
    }, [expanded, currentTapeName, currentChapterStr]);

    // Ensure active chapter is expanded whenever currentTapeName or currentChapterStr updates
    useEffect(() => {
        if (expanded && currentTapeName && currentChapterStr) {
            const fullChKey = `${currentTapeName}___${currentChapterStr}`;
            setExpandedChapters(prev => {
                if (prev.has(fullChKey)) return prev;
                return new Set(prev).add(fullChKey);
            });
        }
    }, [expanded, currentTapeName, currentChapterStr]);

    // Auto-expand all top-level tapes on first load
    useEffect(() => {
        if (!hasInitializedExpand && treeData.sortedTapeKeys.length > 0) {
            setExpandedTapes(new Set(treeData.sortedTapeKeys));
            const allChs = new Set<string>();
            treeData.sortedTapeKeys.forEach(tKey => {
                treeData.tapesMap[tKey].sortedChapterKeys.forEach(ch => {
                    allChs.add(`${tKey}___${ch}`);
                });
            });
            setExpandedChapters(allChs);
            setHasInitializedExpand(true);
        }
    }, [treeData, hasInitializedExpand]);

    const toggleTapeExpand = (tapeKey: string) => {
        setExpandedTapes(prev => {
            const next = new Set(prev);
            if (next.has(tapeKey)) next.delete(tapeKey);
            else next.add(tapeKey);
            return next;
        });
    };

    const toggleChapterExpand = (tapeKey: string, chKey: string) => {
        const fullKey = `${tapeKey}___${chKey}`;
        setExpandedChapters(prev => {
            const next = new Set(prev);
            if (next.has(fullKey)) next.delete(fullKey);
            else next.add(fullKey);
            return next;
        });
    };

    const expandAll = () => {
        setExpandedTapes(new Set(treeData.sortedTapeKeys));
        const allChs = new Set<string>();
        treeData.sortedTapeKeys.forEach(tKey => {
            treeData.tapesMap[tKey].sortedChapterKeys.forEach(ch => {
                allChs.add(`${tKey}___${ch}`);
            });
        });
        setExpandedChapters(allChs);
    };

    const collapseAll = () => {
        setExpandedTapes(new Set());
        setExpandedChapters(new Set());
    };

    const firstEvent = localEvents.find(ev => ev.tapeNo && ev.tapeNo !== "N/A") || localEvents[0];
    const commonTapeNo = firstEvent?.tapeNo || "N/A";
    const commonDiveNo = firstEvent?.diveNo || "N/A";
    const commonStructure = firstEvent?.structure || "N/A";

    const totalTapeLogsCount = useMemo(() => {
        return sortedEvents.filter(ev => !(ev.logType === "insp" || ev.action === "INSPECTION" || ev.action === "ANOMALY" || ev.action === "DEFECT")).length;
    }, [sortedEvents]);

    const totalInspLogsCount = useMemo(() => {
        return sortedEvents.filter(ev => (ev.logType === "insp" || ev.action === "INSPECTION" || ev.action === "ANOMALY" || ev.action === "DEFECT")).length;
    }, [sortedEvents]);

    const formatEventTime = (timeStr?: string | null) => {
        if (!timeStr) return "-";
        return formatClientDateTime(timeStr, "MMM dd, yyyy • HH:mm:ss");
    };

    // Auto compute Date & Time and Timecode based on selected Tape No, Chapter No, and Action
    const computeAutoDateTimeAndCounter = (targetTape: string, targetChapter: string, targetAction: string) => {
        const effectiveTape = targetTape === "__NEW__" ? formCustomTapeNo : targetTape;
        const effectiveChapter = targetChapter === "__NEW__" ? formCustomChapterNo : targetChapter;

        // Find all events for this tape and chapter
        const matchingEvents = sortedEvents.filter(ev => {
            const tNo = ev.tapeNo && ev.tapeNo !== "N/A" ? ev.tapeNo : "";
            const chNo = ev.chapterNo != null ? String(ev.chapterNo) : "";
            return tNo.trim().toUpperCase() === (effectiveTape || "").trim().toUpperCase() &&
                   chNo.trim() === (effectiveChapter || "").trim();
        });

        const sortedChronological = [...matchingEvents].sort((a, b) => {
            const tA = a.eventTime ? parseClientDate(a.eventTime).getTime() : 0;
            const tB = b.eventTime ? parseClientDate(b.eventTime).getTime() : 0;
            return tA - tB;
        });

        const startEvent = sortedChronological.find(ev => 
            (ev.action || "").toUpperCase().includes("START") && (ev.action || "").toUpperCase().includes("TAPE")
        );

        let suggestedDate: Date;
        let suggestedTimecode = "00:00:00";

        if (targetAction === "START TAPE") {
            if (startEvent && startEvent.eventTime) {
                suggestedDate = parseClientDate(startEvent.eventTime);
                suggestedTimecode = startEvent.time || (startEvent.tape_counter_start != null ? formatSecondsToTimecode(Number(startEvent.tape_counter_start)) : "00:00:00");
            } else if (sortedChronological.length > 0 && sortedChronological[0].eventTime) {
                suggestedDate = new Date(parseClientDate(sortedChronological[0].eventTime).getTime() - 60000);
                suggestedTimecode = "00:00:00";
            } else {
                suggestedDate = new Date();
                suggestedTimecode = "00:00:00";
            }
        } else if (targetAction === "STOP TAPE") {
            if (sortedChronological.length > 0) {
                const latestEv = sortedChronological[sortedChronological.length - 1];
                const latestDate = latestEv.eventTime ? parseClientDate(latestEv.eventTime) : new Date();
                suggestedDate = new Date(latestDate.getTime() + 5 * 60000); // 5 mins after last event

                const latestCounter = latestEv.tape_counter_start != null 
                    ? Number(latestEv.tape_counter_start) 
                    : timecodeToSeconds(latestEv.time || "00:00:00");
                suggestedTimecode = formatSecondsToTimecode(latestCounter + 300);
            } else {
                suggestedDate = new Date();
                suggestedTimecode = "00:15:00";
            }
        } else {
            // General event, Pause, Resume, Task, Note, Pre/Post-Inspection
            if (sortedChronological.length > 0) {
                const latestEv = sortedChronological[sortedChronological.length - 1];
                const latestDate = latestEv.eventTime ? parseClientDate(latestEv.eventTime) : new Date();
                suggestedDate = new Date(latestDate.getTime() + 60000); // 1 min after last event

                const latestCounter = latestEv.tape_counter_start != null 
                    ? Number(latestEv.tape_counter_start) 
                    : timecodeToSeconds(latestEv.time || "00:00:00");
                suggestedTimecode = formatSecondsToTimecode(latestCounter + 60);
            } else {
                suggestedDate = new Date();
                suggestedTimecode = "00:00:00";
            }
        }

        return {
            eventDate: toLocalDateString(suggestedDate),
            eventTime: toLocalTimeString(suggestedDate, true),
            timecode: suggestedTimecode,
        };
    };

    // Calculate timecode counter based on user-entered Date & Time and preceding chronological events
    const calculateCounterForDateTime = (
        targetTape: string, 
        targetChapter: string, 
        dateStr: string, 
        timeStr: string, 
        action: string,
        currentEditId?: string
    ): string => {
        if (action === "START TAPE") return "00:00:00";
        if (!dateStr || !timeStr) return "00:00:00";

        const effectiveTape = targetTape === "__NEW__" ? formCustomTapeNo : targetTape;
        const effectiveChapter = targetChapter === "__NEW__" ? formCustomChapterNo : targetChapter;

        const matchingEvents = sortedEvents.filter(ev => {
            const tNo = ev.tapeNo && ev.tapeNo !== "N/A" ? ev.tapeNo : "";
            const chNo = ev.chapterNo != null ? String(ev.chapterNo) : "";
            return tNo.trim().toUpperCase() === (effectiveTape || "").trim().toUpperCase() &&
                   chNo.trim() === (effectiveChapter || "").trim();
        });

        if (matchingEvents.length === 0) return "00:00:00";

        const sortedChronological = [...matchingEvents].sort((a, b) => {
            const tA = a.eventTime ? parseClientDate(a.eventTime).getTime() : 0;
            const tB = b.eventTime ? parseClientDate(b.eventTime).getTime() : 0;
            return tA - tB;
        });

        const targetIso = combineLocalDateAndTimeToUtcIso(dateStr, timeStr);
        const targetMillis = parseClientDate(targetIso).getTime();

        // Find the most recent preceding event at or before targetMillis
        const precedingEvents = sortedChronological.filter(ev => {
            if (!ev.eventTime) return false;
            if (currentEditId && (ev.id === currentEditId || (formEditingId?.realId && ev.realId === formEditingId.realId))) return false;
            return parseClientDate(ev.eventTime).getTime() <= targetMillis;
        });

        if (precedingEvents.length > 0) {
            const prevEv = precedingEvents[precedingEvents.length - 1];
            const prevMillis = parseClientDate(prevEv.eventTime).getTime();
            const prevCounter = prevEv.tape_counter_start != null 
                ? Number(prevEv.tape_counter_start) 
                : timecodeToSeconds(prevEv.time || "00:00:00");
            const diffSecs = Math.max(0, Math.floor((targetMillis - prevMillis) / 1000));
            return formatSecondsToTimecode(prevCounter + diffSecs);
        }

        // If target is earlier than all events, reference the first event
        const firstEv = sortedChronological.find(ev => !currentEditId || (ev.id !== currentEditId && (!formEditingId?.realId || ev.realId !== formEditingId.realId))) || sortedChronological[0];
        if (firstEv && firstEv.eventTime) {
            const firstMillis = parseClientDate(firstEv.eventTime).getTime();
            const firstCounter = firstEv.tape_counter_start != null 
                ? Number(firstEv.tape_counter_start) 
                : timecodeToSeconds(firstEv.time || "00:00:00");
            const diffSecs = Math.floor((targetMillis - firstMillis) / 1000);
            return formatSecondsToTimecode(Math.max(0, firstCounter + diffSecs));
        }

        return "00:00:00";
    };

    // Open Add Modal with smart defaults
    const handleOpenAddModal = (defaultTape?: string, defaultChapter?: string) => {
        const tape = defaultTape || (availableTapeList.length > 0 ? availableTapeList[0] : commonTapeNo !== "N/A" ? commonTapeNo : "");
        const chaptersForTape = tape && distinctTapes[tape] ? Array.from(distinctTapes[tape].chapters) : ["1"];
        const chapter = defaultChapter || (chaptersForTape.length > 0 ? chaptersForTape[0] : "1");
        
        setFormTapeNo(tape);
        setFormCustomTapeNo("");
        setFormChapterNo(chapter);
        setFormCustomChapterNo("");
        setFormAction("START TAPE");
        setFormRemarks("");
        setFormEditingId(null);
        setIsAutoDateCalculated(true);

        const computed = computeAutoDateTimeAndCounter(tape, chapter, "START TAPE");
        setFormDate(computed.eventDate);
        setFormTime(computed.eventTime);
        setFormTimecode(computed.timecode);

        setIsAddModalOpen(true);
    };

    // Helper to robustly match any raw action or DB code to standard actions
    const isActionMatch = (currentFormAction: string, act: typeof STANDARD_ACTIONS[0]) => {
        if (!currentFormAction) return act.value === "START TAPE";
        const cur = currentFormAction.trim().toUpperCase();
        const val = (act.value || "").toUpperCase();
        const db = (act.dbCode || "").toUpperCase();
        const lbl = (act.label || "").toUpperCase();

        if (cur === val || cur === db || cur === lbl) return true;
        if (val === "START TAPE" && (cur === "NEW_LOG_START" || cur === "START" || cur === "START TAPE" || cur.includes("START TAPE"))) return true;
        if (val === "STOP TAPE" && (cur === "END" || cur === "STOP" || cur === "STOP TAPE" || cur.includes("STOP TAPE"))) return true;
        if (val === "PAUSE" && (cur === "PAUSE" || cur === "PAUSE TAPE" || cur.includes("PAUSE"))) return true;
        if (val === "RESUME" && (cur === "RESUME" || cur === "RESUME TAPE" || cur.includes("RESUME"))) return true;
        if (val === "START TASK" && (cur === "START_TASK" || cur === "START TASK")) return true;
        if (val === "STOP TASK" && (cur === "STOP_TASK" || cur === "STOP TASK")) return true;
        if (val === "NOTE" && (cur === "NOTE" || cur === "REMARK" || cur.includes("NOTE") || cur.includes("REMARK"))) return true;
        if (val === "PRE-INSPECTION" && (cur === "PRE_INSPECTION" || cur === "PRE-INSPECTION" || cur.includes("PRE-INSPECTION") || cur.includes("PRE_INSPECTION"))) return true;
        if (val === "POST-INSPECTION" && (cur === "POST_INSPECTION" || cur === "POST-INSPECTION" || cur.includes("POST-INSPECTION") || cur.includes("POST_INSPECTION"))) return true;
        if (val === "INTRODUCTION" && (cur === "INTRODUCTION" || cur.includes("INTRO"))) return true;
        if (val === "CUSTOM" && (cur === "CUSTOM" || cur === "CUSTOM EVENT")) return true;
        return false;
    };

    // Open Edit Modal for a specific event
    const handleOpenEditModal = (ev: any) => {
        const isInspection = ev.logType === "insp" || ev.action === "INSPECTION" || ev.action === "ANOMALY" || ev.action === "DEFECT";
        setFormEditingId({ id: ev.id, realId: ev.realId, logType: isInspection ? "insp" : (ev.logType || "video_log") });
        setFormEditingEvent(ev);
        setFormTapeNo(ev.tapeNo || commonTapeNo);
        setFormChapterNo(String(ev.chapterNo || "1"));
        
        const rawAction = ev.action || "START TAPE";
        const matched = STANDARD_ACTIONS.find(a => isActionMatch(rawAction, a));
        setFormAction(matched ? matched.value : (rawAction || "CUSTOM"));
        
        const initialTc = ev.time || (ev.tape_counter_start != null ? formatSecondsToTimecode(Number(ev.tape_counter_start)) : "00:00:00");
        setFormTimecode(initialTc);
        
        const initialRemarks = ev.remarks && ev.remarks !== "-" 
            ? ev.remarks 
            : (ev.rawRecord?.findings || ev.rawRecord?.inspection_data?.findings || ev.rawRecord?.inspection_data?.remarks || "");
        setFormRemarks(initialRemarks);
        setIsAutoDateCalculated(false);

        if (ev.rawRecord?.inspection_date) {
            setFormDate(ev.rawRecord.inspection_date);
            setFormTime(ev.rawRecord.inspection_time || (ev.eventTime ? toLocalTimeString(parseClientDate(ev.eventTime), true) : "00:00:00"));
        } else if (ev.eventTime) {
            const evDate = parseClientDate(ev.eventTime);
            setFormDate(toLocalDateString(evDate));
            setFormTime(toLocalTimeString(evDate, true));
        } else {
            const now = new Date();
            setFormDate(toLocalDateString(now));
            setFormTime(toLocalTimeString(now, true));
        }

        setIsEditModalOpen(true);
    };

    // When tape, chapter, or action changes in Add Modal, update auto suggestion
    const handleAddFormChange = (newTape: string, newChapter: string, newAction: string) => {
        setFormTapeNo(newTape);
        setFormChapterNo(newChapter);
        setFormAction(newAction);

        if (isAutoDateCalculated) {
            const computed = computeAutoDateTimeAndCounter(newTape, newChapter, newAction);
            setFormDate(computed.eventDate);
            setFormTime(computed.eventTime);
            setFormTimecode(computed.timecode);
        }
    };

    // When user manually edits Date or Time, recalculate timecode counter from preceding event
    const handleDateOrTimeChange = (newDateVal: string, newTimeVal: string) => {
        setFormDate(newDateVal);
        setFormTime(newTimeVal);
        setIsAutoDateCalculated(false);

        if (!newDateVal || !newTimeVal) return;
        const computedCounter = calculateCounterForDateTime(
            formTapeNo,
            formChapterNo,
            newDateVal,
            newTimeVal,
            formAction,
            formEditingId?.id
        );
        setFormTimecode(computedCounter);
    };

    // Recalculate button trigger
    const triggerRecalculate = () => {
        if (formDate && formTime) {
            const computedCounter = calculateCounterForDateTime(
                formTapeNo,
                formChapterNo,
                formDate,
                formTime,
                formAction,
                formEditingId?.id
            );
            setFormTimecode(computedCounter);
            toast.info(`Counter recalculated: ${computedCounter}`);
        } else {
            const computed = computeAutoDateTimeAndCounter(formTapeNo, formChapterNo, formAction);
            setFormDate(computed.eventDate);
            setFormTime(computed.eventTime);
            setFormTimecode(computed.timecode);
            setIsAutoDateCalculated(true);
            toast.info("Auto-calculated Date & Time from Chapter timeline");
        }
    };

    // Save Log Event (Add / Update)
    const handleSaveLogEvent = async () => {
        const effectiveTapeNo = (formTapeNo === "__NEW__" ? formCustomTapeNo : formTapeNo).trim();
        const effectiveChapterNo = parseInt((formChapterNo === "__NEW__" ? formCustomChapterNo : formChapterNo).trim(), 10) || 1;

        if (!effectiveTapeNo) {
            toast.error("Please specify a valid Tape Number");
            return;
        }

        if (!formDate) {
            toast.error("Please enter a valid Date");
            return;
        }

        if (!formTime) {
            toast.error("Please enter a valid Time");
            return;
        }

        setIsSubmitting(true);
        try {
            const isoEventTime = combineLocalDateAndTimeToUtcIso(formDate, formTime);
            const totalCounterSecs = timecodeToSeconds(formTimecode);

            // Map UI action to standard DB event_type code
            const ALLOWED_DB_TYPES = new Set([
                'NEW_LOG_START', 'INTRODUCTION', 'PRE_INSPECTION', 'POST_INSPECTION',
                'INSPECTION', 'ANOMALY', 'START_TASK', 'STOP_TASK', 'PAUSE_TASK',
                'RESUME_TASK', 'PAUSE', 'RESUME', 'END', 'NOTE', 'CUSTOM', 'SNAPSHOT'
            ]);

            const normalizedAction = (formAction || "").trim().toUpperCase();
            let dbEventType = "CUSTOM";

            if (normalizedAction === "START TAPE" || normalizedAction === "START" || normalizedAction === "NEW_LOG_START") {
                dbEventType = "NEW_LOG_START";
            } else if (normalizedAction === "STOP TAPE" || normalizedAction === "STOP" || normalizedAction === "END") {
                dbEventType = "END";
            } else if (normalizedAction === "PAUSE" || normalizedAction === "PAUSE TAPE") {
                dbEventType = "PAUSE";
            } else if (normalizedAction === "RESUME" || normalizedAction === "RESUME TAPE") {
                dbEventType = "RESUME";
            } else if (normalizedAction === "START TASK" || normalizedAction === "START_TASK") {
                dbEventType = "START_TASK";
            } else if (normalizedAction === "STOP TASK" || normalizedAction === "STOP_TASK") {
                dbEventType = "STOP_TASK";
            } else if (normalizedAction.includes("NOTE") || normalizedAction.includes("REMARK")) {
                dbEventType = "NOTE";
            } else if (normalizedAction.includes("PRE-INSPECTION") || normalizedAction === "PRE_INSPECTION") {
                dbEventType = "PRE_INSPECTION";
            } else if (normalizedAction.includes("POST-INSPECTION") || normalizedAction === "POST_INSPECTION") {
                dbEventType = "POST_INSPECTION";
            } else if (normalizedAction === "INTRODUCTION") {
                dbEventType = "INTRODUCTION";
            } else if (ALLOWED_DB_TYPES.has(normalizedAction)) {
                dbEventType = normalizedAction;
            } else {
                const matchedStandard = STANDARD_ACTIONS.find(a => a.value.toUpperCase() === normalizedAction || a.label.toUpperCase() === normalizedAction);
                dbEventType = matchedStandard?.dbCode || "CUSTOM";
            }

            if (isEditModalOpen && formEditingId) {
                // UPDATE existing event
                if (formEditingId.logType === "video_log") {
                    const { error: updErr } = await supabase
                        .from("insp_video_logs")
                        .update({
                            event_type: dbEventType,
                            event_time: isoEventTime,
                            timecode_start: formTimecode,
                            tape_counter_start: totalCounterSecs,
                            remarks: formRemarks,
                        })
                        .eq("video_log_id", formEditingId.realId);

                    if (updErr) throw updErr;

                    // Update local state
                    setLocalEvents(prev => prev.map(ev => {
                        if (ev.id === formEditingId.id) {
                            return {
                                ...ev,
                                action: formAction,
                                time: formTimecode,
                                eventTime: isoEventTime,
                                remarks: formRemarks,
                                tape_counter_start: totalCounterSecs,
                            };
                        }
                        return ev;
                    }));

                    toast.success("Tape log event updated successfully");
                } else if (formEditingId.logType === "insp") {
                    // Update insp_records directly in Supabase (Date, Time, Counter & inspection_data)
                    const user = (await supabase.auth.getUser()).data.user;

                    // Fetch existing record to safely preserve all other custom properties in inspection_data
                    const { data: currentRecord } = await supabase
                        .from("insp_records")
                        .select("insp_id, inspection_data, tape_id")
                        .eq("insp_id", formEditingId.realId)
                        .maybeSingle();

                    const existingData = (currentRecord?.inspection_data && typeof currentRecord.inspection_data === "object")
                        ? { ...currentRecord.inspection_data }
                        : {};

                    const updatedData = {
                        ...existingData,
                        date: formDate,
                        inspection_date: formDate,
                        time: formTime,
                        inspection_time: formTime,
                        timecode: formTimecode,
                        _meta_timecode: formTimecode,
                        counter: formTimecode,
                        tape_counter: formTimecode,
                        tape_count_no: totalCounterSecs,
                    };

                    const inspPayload: any = {
                        inspection_date: formDate,
                        inspection_time: formTime,
                        tape_count_no: totalCounterSecs,
                        inspection_data: updatedData,
                        md_date: new Date().toISOString(),
                        md_user: user?.id || "system",
                    };

                    const { error: inspUpdErr } = await supabase
                        .from("insp_records")
                        .update(inspPayload)
                        .eq("insp_id", formEditingId.realId);

                    if (inspUpdErr) throw inspUpdErr;

                    // Also update linked anomaly records if any exist
                    try {
                        await supabase
                            .from("insp_anomalies")
                            .update({
                                tape_count_no: totalCounterSecs,
                                md_date: new Date().toISOString(),
                            })
                            .eq("insp_id", formEditingId.realId);
                    } catch (anomErr) {
                        console.warn("[TapeLogEvents] Anomaly sync warning:", anomErr);
                    }

                    // Also update linked video log entry if one is linked
                    try {
                        await supabase
                            .from("insp_video_logs")
                            .update({
                                event_time: isoEventTime,
                                timecode_start: formTimecode,
                                tape_counter_start: totalCounterSecs,
                            })
                            .eq("inspection_id", formEditingId.realId);
                    } catch (vErr) {
                        console.warn("[TapeLogEvents] Video log sync warning:", vErr);
                    }

                    // Update local state
                    setLocalEvents(prev => prev.map(ev => {
                        if (ev.id === formEditingId.id || (ev.logType === "insp" && ev.realId === formEditingId.realId)) {
                            return {
                                ...ev,
                                time: formTimecode,
                                eventTime: isoEventTime,
                                tape_counter_start: totalCounterSecs,
                                rawRecord: {
                                    ...(ev.rawRecord || {}),
                                    ...inspPayload,
                                }
                            };
                        }
                        return ev;
                    }));

                    toast.success("Inspection record updated successfully");
                }
                setIsEditModalOpen(false);
            } else {
                // INSERT new tape log event
                // 1. Find or create matching tape in insp_video_tapes for the EXACT (tape_no, chapter_no)
                let targetTapeId: number | null = null;

                // A. Check local events first (must match BOTH tapeNo and chapterNo)
                const localMatch = localEvents.find(ev => 
                    (ev.tapeNo || "").trim().toUpperCase() === effectiveTapeNo.toUpperCase() && 
                    String(ev.chapterNo || "1").trim() === String(effectiveChapterNo).trim() &&
                    (ev.tapeId || ev.tape_id)
                );
                if (localMatch) {
                    targetTapeId = Number(localMatch.tapeId || localMatch.tape_id);
                }

                // B. Query database insp_video_tapes for exact tape_no AND chapter_no
                if (!targetTapeId) {
                    const { data: exactTapes } = await supabase
                        .from("insp_video_tapes")
                        .select("tape_id, chapter_no")
                        .eq("tape_no", effectiveTapeNo);

                    if (exactTapes && exactTapes.length > 0) {
                        const exactCh = exactTapes.find(t => String(t.chapter_no || "1").trim() === String(effectiveChapterNo).trim());
                        if (exactCh) {
                            targetTapeId = exactCh.tape_id;
                        }
                    }
                }

                // C. If no tape row exists for this specific chapter, insert a new tape record for this chapter
                if (!targetTapeId) {
                    const user = (await supabase.auth.getUser()).data.user;
                    const depId = activeDep?.id || (deployments && deployments[0]?.id);
                    const jobCol = (inspMethod === "ROV") ? "rov_job_id" : "dive_job_id";
                    
                    const newTapePayload: any = {
                        tape_no: effectiveTapeNo,
                        chapter_no: String(effectiveChapterNo),
                        tape_type: "DIGITAL - PRIMARY",
                        status: "ACTIVE",
                        cr_user: user?.id || "system",
                        company_id: activeCompanyId || null,
                    };
                    if (depId) {
                        newTapePayload[jobCol] = Number(depId);
                    }

                    const { data: newTape, error: tapeErr } = await supabase
                        .from("insp_video_tapes")
                        .insert(newTapePayload)
                        .select("tape_id")
                        .single();

                    if (tapeErr) {
                        console.warn("[TapeLogEvents] Could not insert new tape record for chapter:", tapeErr.message);
                        // Fallback query for exact chapter under ilike
                        const { data: fallbackTape } = await supabase
                            .from("insp_video_tapes")
                            .select("tape_id")
                            .ilike("tape_no", effectiveTapeNo)
                            .eq("chapter_no", String(effectiveChapterNo))
                            .limit(1)
                            .maybeSingle();
                        if (fallbackTape) {
                            targetTapeId = fallbackTape.tape_id;
                        }
                    } else if (newTape) {
                        targetTapeId = newTape.tape_id;
                    }
                }

                if (!targetTapeId) {
                    throw new Error(`Unable to link to Tape "${effectiveTapeNo}". Please ensure the tape exists or has a valid Tape ID.`);
                }

                // 2. Insert into insp_video_logs
                const insertPayload: any = {
                    tape_id: targetTapeId,
                    event_type: dbEventType,
                    event_time: isoEventTime,
                    timecode_start: formTimecode,
                    tape_counter_start: totalCounterSecs,
                    remarks: formRemarks,
                    company_id: activeCompanyId || null,
                };

                const { data: insertedLog, error: logErr } = await supabase
                    .from("insp_video_logs")
                    .insert(insertPayload)
                    .select("video_log_id")
                    .single();

                if (logErr) throw logErr;

                // Optimistically add to local state
                const optimisticNewEvent = {
                    id: `log_${insertedLog?.video_log_id || Date.now()}`,
                    realId: insertedLog?.video_log_id || 0,
                    time: formTimecode,
                    action: formAction,
                    logType: "video_log",
                    eventTime: isoEventTime,
                    tape_id: targetTapeId,
                    tapeNo: effectiveTapeNo,
                    chapterNo: String(effectiveChapterNo),
                    diveNo: commonDiveNo,
                    structure: commonStructure,
                    remarks: formRemarks,
                    tape_counter_start: totalCounterSecs,
                };

                setLocalEvents(prev => [optimisticNewEvent, ...prev]);
                
                // Ensure the tape and chapter are expanded in the tree
                setExpandedTapes(prev => new Set(prev).add(effectiveTapeNo));
                setExpandedChapters(prev => new Set(prev).add(`${effectiveTapeNo}___${effectiveChapterNo}`));

                toast.success(`Added ${formAction} to Tape: ${effectiveTapeNo} (Ch ${effectiveChapterNo})`);
                setIsAddModalOpen(false);
            }

            if (onRefresh) {
                await onRefresh();
            }
        } catch (err: any) {
            console.error("[TapeLogEvents] Save Error:", err);
            toast.error(`Failed to save log event: ${err?.message || "Unknown error"}`);
        } finally {
            setIsSubmitting(false);
        }
    };

    // Open Move Tape to Another Dive Modal
    const handleOpenMoveTapeModal = (tapeNo: string, currentDiveNo?: string) => {
        setMoveTargetTapeNo(tapeNo);
        setMoveCurrentDiveNo(currentDiveNo || "N/A");

        if (availableDeployments.length > 0) {
            const otherDep = availableDeployments.find((d: any) => {
                const dNo = String(d.jobNo || d.dive_no || d.deployment_no || "").trim().toUpperCase();
                const curNo = String(currentDiveNo || "").trim().toUpperCase();
                return dNo && curNo && dNo !== curNo;
            });
            setMoveTargetDiveId(String(otherDep?.id || availableDeployments[0]?.id || ""));
        } else {
            setMoveTargetDiveId("");
        }

        setIsMoveTapeModalOpen(true);
    };

    // Confirm Moving Tape and all its registered inspection events to another Dive
    const handleConfirmMoveTape = async () => {
        if (!moveTargetTapeNo) {
            toast.error("Invalid tape selection.");
            return;
        }

        if (!moveTargetDiveId) {
            toast.error("Please select a destination Dive / Deployment.");
            return;
        }

        const targetDepObj = availableDeployments.find((d: any) => String(d.id || d.dive_job_id || d.rov_job_id) === String(moveTargetDiveId));
        const targetDepIdNum = Number(moveTargetDiveId);
        const targetJobNo = targetDepObj?.jobNo || targetDepObj?.dive_no || targetDepObj?.deployment_no || `JOB-${targetDepIdNum}`;
        const jobCol = (inspMethod === "ROV") ? "rov_job_id" : "dive_job_id";

        setIsMovingTape(true);
        try {
            // 1. Find all tape_id entries in insp_video_tapes for this tape_no
            const { data: matchedTapes, error: tapeFetchErr } = await supabase
                .from("insp_video_tapes")
                .select("tape_id, tape_no, chapter_no")
                .eq("tape_no", moveTargetTapeNo);

            if (tapeFetchErr) throw tapeFetchErr;

            const tapeIds = (matchedTapes || []).map((t: any) => t.tape_id);

            // Also collect any tape_id from local events for this tape
            localEvents.forEach(ev => {
                if (ev.tapeNo === moveTargetTapeNo && (ev.tapeId || ev.tape_id)) {
                    const idVal = Number(ev.tapeId || ev.tape_id);
                    if (idVal && !tapeIds.includes(idVal)) {
                        tapeIds.push(idVal);
                    }
                }
            });

            // 2. Update insp_video_tapes with new dive_job_id / rov_job_id
            if (tapeIds.length > 0) {
                const { error: tapeUpdErr } = await supabase
                    .from("insp_video_tapes")
                    .update({
                        [jobCol]: targetDepIdNum,
                    })
                    .in("tape_id", tapeIds);

                if (tapeUpdErr) throw tapeUpdErr;
            } else {
                await supabase
                    .from("insp_video_tapes")
                    .update({
                        [jobCol]: targetDepIdNum,
                    })
                    .eq("tape_no", moveTargetTapeNo);
            }

            // 3. Find and update all insp_records registered on this tape
            let updatedRecordsCount = 0;
            let recQuery = supabase.from("insp_records").select("insp_id, inspection_data, tape_id");

            if (tapeIds.length > 0) {
                recQuery = recQuery.in("tape_id", tapeIds);
            } else {
                recQuery = recQuery.eq("tape_no", moveTargetTapeNo);
            }

            const { data: recordsToUpdate, error: recFetchErr } = await recQuery;
            if (recFetchErr) throw recFetchErr;

            if (recordsToUpdate && recordsToUpdate.length > 0) {
                updatedRecordsCount = recordsToUpdate.length;
                const nowIso = new Date().toISOString();
                await Promise.all(
                    recordsToUpdate.map(async (rec: any) => {
                        const updatedInspData = {
                            ...(rec.inspection_data || {}),
                            dive_no: targetJobNo,
                            rov_job_no: targetJobNo,
                        };
                        return supabase
                            .from("insp_records")
                            .update({
                                [jobCol]: targetDepIdNum,
                                inspection_data: updatedInspData,
                                md_date: nowIso,
                            })
                            .eq("insp_id", rec.insp_id);
                    })
                );
            }

            // 4. Update local state for immediate UI responsiveness
            setLocalEvents(prev => prev.map(ev => {
                if (ev.tapeNo === moveTargetTapeNo) {
                    return {
                        ...ev,
                        diveNo: targetJobNo,
                        dive_job_id: targetDepIdNum,
                        rov_job_id: targetDepIdNum,
                        rawRecord: ev.rawRecord ? {
                            ...ev.rawRecord,
                            [jobCol]: targetDepIdNum,
                            dive_no: targetJobNo,
                            inspection_data: {
                                ...(ev.rawRecord.inspection_data || {}),
                                dive_no: targetJobNo,
                                rov_job_no: targetJobNo,
                            }
                        } : undefined,
                    };
                }
                return ev;
            }));

            toast.success(`Successfully moved Tape "${moveTargetTapeNo}" and ${updatedRecordsCount} inspection event(s) to Dive ${targetJobNo}`);
            setIsMoveTapeModalOpen(false);

            // 5. Trigger workspace refresh
            if (onRefresh) {
                await onRefresh();
            }
        } catch (err: any) {
            console.error("[MoveTape] Error:", err);
            toast.error(`Failed to move tape: ${err?.message || "Unknown error"}`);
        } finally {
            setIsMovingTape(false);
        }
    };

    const getActionStyle = (action: string) => {
        const act = (action || "").toUpperCase();
        if (act.includes("START") && act.includes("TAPE")) {
            return {
                badge: "bg-emerald-500/10 text-emerald-400 border-emerald-500/30",
                dot: "bg-emerald-500 shadow-emerald-500/50 shadow-sm",
                icon: <Play className="w-3 h-3 text-emerald-400" />,
                textColor: "text-emerald-400 font-bold",
            };
        }
        if (act.includes("STOP") && act.includes("TAPE")) {
            return {
                badge: "bg-rose-500/10 text-rose-400 border-rose-500/30",
                dot: "bg-rose-500 shadow-rose-500/50 shadow-sm",
                icon: <Square className="w-3 h-3 text-rose-400" />,
                textColor: "text-rose-400 font-bold",
            };
        }
        if (act.includes("PAUSE") || act.includes("RESUME")) {
            return {
                badge: "bg-amber-500/10 text-amber-400 border-amber-500/30",
                dot: "bg-amber-500 shadow-amber-500/50 shadow-sm",
                icon: <Pause className="w-3 h-3 text-amber-400" />,
                textColor: "text-amber-400 font-bold",
            };
        }
        if (act.includes("ANOMALY") || act.includes("DEFECT")) {
            return {
                badge: "bg-red-500/15 text-red-400 border-red-500/40 shadow-sm",
                dot: "bg-red-500 animate-pulse shadow-red-500/50 shadow-sm",
                icon: <AlertCircle className="w-3 h-3 text-red-400" />,
                textColor: "text-red-400 font-black",
            };
        }
        if (act.includes("INSPECTION")) {
            return {
                badge: "bg-blue-500/15 text-blue-400 border-blue-500/30",
                dot: "bg-blue-500 shadow-blue-500/50 shadow-sm",
                icon: <Camera className="w-3 h-3 text-blue-400" />,
                textColor: "text-blue-400 font-bold",
            };
        }
        if (act.includes("CHAPTER") || act.includes("TASK")) {
            return {
                badge: "bg-purple-500/15 text-purple-400 border-purple-500/30",
                dot: "bg-purple-500 shadow-purple-500/50 shadow-sm",
                icon: <Bookmark className="w-3 h-3 text-purple-400" />,
                textColor: "text-purple-400 font-bold",
            };
        }
        return {
            badge: "bg-slate-800 text-slate-300 border-slate-700",
            dot: "bg-slate-400",
            icon: <Clock className="w-3 h-3 text-slate-400" />,
            textColor: "text-slate-300",
        };
    };

    const renderTreeView = () => {
        const tapeKeys = Object.keys(distinctTapes).sort((a, b) => {
            if (a === "Unassigned") return 1;
            if (b === "Unassigned") return -1;
            return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
        });

        return (
            <div className="flex flex-col gap-3 min-h-0">
                {/* 1. Header Toolbar: Search + Show/Hide Toggle + Add Log + Expand/Collapse */}
                <div className="bg-slate-900/90 dark:bg-slate-950/90 backdrop-blur-md p-2.5 rounded-xl border border-slate-800 shadow-lg flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center justify-between shrink-0">
                    <div className="flex items-center gap-2 flex-1 min-w-0 flex-wrap">
                        {/* Search Input */}
                        <div className="relative flex-1 min-w-[200px] max-w-sm">
                            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                            <Input
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                placeholder="Search events, chapters, timecodes, remarks..."
                                className="h-8 pl-8 pr-7 text-xs bg-slate-800/80 border-slate-700/80 text-slate-100 placeholder:text-slate-500 rounded-lg focus-visible:ring-1 focus-visible:ring-blue-500"
                            />
                            {searchQuery && (
                                <button
                                    onClick={() => setSearchQuery("")}
                                    className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded-full hover:bg-slate-700 text-slate-400 hover:text-white"
                                >
                                    <X className="w-3 h-3" />
                                </button>
                            )}
                        </div>

                        {/* Toggle Show/Hide Inspection Logs */}
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setShowInspectionLogs(!showInspectionLogs)}
                            className={`h-8 px-2.5 text-[11px] font-bold rounded-lg border transition-all flex items-center gap-1.5 shrink-0 ${
                                showInspectionLogs
                                    ? "bg-blue-600/20 text-blue-400 border-blue-500/40 hover:bg-blue-600/30 hover:text-blue-300 shadow-sm"
                                    : "bg-slate-800/80 text-slate-400 border-slate-700 hover:bg-slate-700 hover:text-slate-200"
                            }`}
                        >
                            {showInspectionLogs ? <Eye className="w-3.5 h-3.5 text-blue-400" /> : <EyeOff className="w-3.5 h-3.5 text-slate-400" />}
                            <span>{showInspectionLogs ? "Inspection Logs: Shown" : "Inspection Logs: Hidden"}</span>
                            <span className="text-[9px] px-1.5 py-0.2 rounded-full bg-blue-950/60 border border-blue-500/30 text-blue-300 font-mono">
                                {totalInspLogsCount}
                            </span>
                        </Button>

                        {/* Toggle Sort Order (Inspection Date & Time) */}
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setSortOrder(prev => prev === "desc" ? "asc" : "desc")}
                            className="h-8 px-2.5 text-[11px] font-bold rounded-lg border bg-slate-800/80 text-slate-300 border-slate-700 hover:bg-slate-700 hover:text-white transition-all flex items-center gap-1.5 shrink-0"
                            title="Sort by inspection date and time (local timezone)"
                        >
                            <ArrowUpDown className="w-3.5 h-3.5 text-cyan-400" />
                            <span>{sortOrder === "desc" ? "Newest First" : "Oldest First"}</span>
                        </Button>

                        {/* + Add Tape Log Button */}
                        <Button
                            type="button"
                            size="sm"
                            onClick={() => handleOpenAddModal()}
                            className="h-8 px-3 text-[11px] font-bold bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white rounded-lg shadow-md shadow-emerald-900/30 border border-emerald-500/30 flex items-center gap-1.5 shrink-0"
                        >
                            <Plus className="w-3.5 h-3.5 stroke-[3]" />
                            <span>Add Tape Log</span>
                        </Button>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0 justify-end">
                        {/* Expand / Collapse All */}
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={expandAll}
                            className="h-7 px-2 text-[10px] font-bold text-slate-400 hover:text-white hover:bg-slate-800 rounded-md"
                            title="Expand all tree branches"
                        >
                            Expand All
                        </Button>
                        <span className="text-slate-700">|</span>
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={collapseAll}
                            className="h-7 px-2 text-[10px] font-bold text-slate-400 hover:text-white hover:bg-slate-800 rounded-md"
                            title="Collapse all tree branches"
                        >
                            Collapse All
                        </Button>
                    </div>
                </div>

                {/* 2. Tape Pills Filter Bar */}
                {tapeKeys.length > 0 && (
                    <TooltipProvider delayDuration={100}>
                        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 shrink-0 custom-scrollbar">
                            <Tooltip>
                                <TooltipTrigger asChild>
                                    <button
                                        type="button"
                                        onClick={() => setSelectedTapeFilter("ALL")}
                                        title="Show all tapes"
                                        className={`px-3 py-1.5 text-[11px] font-black uppercase rounded-lg transition-all shrink-0 flex items-center gap-2 border ${
                                            selectedTapeFilter === "ALL"
                                                ? "bg-gradient-to-r from-blue-600 to-indigo-600 text-white border-blue-400 shadow-md shadow-blue-500/20"
                                                : "bg-slate-900/80 border-slate-800 text-slate-400 hover:bg-slate-800 hover:text-slate-200"
                                        }`}
                                    >
                                        <Video className="w-3.5 h-3.5" />
                                        All Tapes
                                        <span className={`text-[9px] px-1.5 py-0.5 rounded-full font-mono font-bold ${
                                            selectedTapeFilter === "ALL" ? "bg-white/20 text-white" : "bg-slate-800 text-slate-400"
                                        }`}>
                                            {filteredEvents.length}
                                        </span>
                                    </button>
                                </TooltipTrigger>
                                <TooltipContent side="bottom" className="bg-slate-950 text-white border border-slate-700 shadow-xl px-2.5 py-1.5 text-xs">
                                    Show all tapes ({filteredEvents.length} events)
                                </TooltipContent>
                            </Tooltip>

                            {tapeKeys.map(tNo => {
                                const stats = distinctTapes[tNo];
                                const isSelected = selectedTapeFilter === tNo;
                                const isCurrent = (tNo === currentTapeName);
                                return (
                                    <Tooltip key={tNo}>
                                        <TooltipTrigger asChild>
                                            <button
                                                type="button"
                                                onClick={() => setSelectedTapeFilter(tNo)}
                                                title={tNo}
                                                className={`px-3 py-1.5 text-[11px] font-black uppercase rounded-lg transition-all shrink-0 flex items-center gap-2 border ${
                                                    isSelected
                                                        ? "bg-gradient-to-r from-blue-600 to-indigo-600 text-white border-blue-400 shadow-md shadow-blue-500/20"
                                                        : isCurrent
                                                        ? "bg-cyan-950/40 border-cyan-500/50 text-cyan-300 hover:bg-cyan-900/40"
                                                        : "bg-slate-900/80 border-slate-800 text-slate-400 hover:bg-slate-800 hover:text-slate-200"
                                                }`}
                                            >
                                                <Film className="w-3.5 h-3.5 text-cyan-400 opacity-80 shrink-0" />
                                                <span className="truncate max-w-[220px]" title={tNo}>{tNo}</span>
                                                {isCurrent && (
                                                    <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse shrink-0" title="Active Recording Tape" />
                                                )}
                                                <span className={`text-[9px] px-1.5 py-0.5 rounded-full font-mono font-bold shrink-0 ${
                                                    isSelected ? "bg-white/20 text-white" : "bg-slate-800 text-slate-400"
                                                }`}>
                                                    {showInspectionLogs ? (stats?.total || 0) : (stats?.tapeLogs || 0)}
                                                </span>
                                            </button>
                                        </TooltipTrigger>
                                        <TooltipContent side="bottom" className="bg-slate-950 text-white border border-slate-700 shadow-2xl p-2.5 max-w-sm z-50">
                                            <div className="flex flex-col gap-1">
                                                <div className="flex items-center gap-1.5 text-cyan-400 font-mono font-bold text-xs break-all">
                                                    <Film className="w-3.5 h-3.5 shrink-0 text-cyan-400" />
                                                    <span>{tNo}</span>
                                                    {isCurrent && (
                                                        <span className="ml-1 text-[9px] bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 px-1.5 py-0.2 rounded font-bold">
                                                            ACTIVE TAPE
                                                        </span>
                                                    )}
                                                </div>
                                                {stats?.chapters && stats.chapters.size > 0 && (
                                                    <div className="text-[10px] text-slate-400">
                                                        Chapter(s): <span className="text-slate-200 font-mono font-bold">{Array.from(stats.chapters).sort().join(", ")}</span>
                                                    </div>
                                                )}
                                                <div className="text-[10px] text-slate-400">
                                                    Total Events: <span className="text-slate-200 font-bold">{stats?.total || 0}</span> ({stats?.tapeLogs || 0} tape logs, {stats?.inspLogs || 0} inspection logs)
                                                </div>
                                            </div>
                                        </TooltipContent>
                                    </Tooltip>
                                );
                            })}
                        </div>
                    </TooltipProvider>
                )}

                {/* 3. Tree View Container */}
                <div className="flex-1 overflow-y-auto custom-scrollbar pr-1 space-y-3 min-h-[300px]">
                    {treeData.sortedTapeKeys.length === 0 ? (
                        <div className="py-16 text-center flex flex-col items-center justify-center text-slate-500 gap-3 bg-slate-900/30 rounded-xl border border-dashed border-slate-800">
                            <History className="w-12 h-12 opacity-30 text-blue-400" />
                            <div className="space-y-1">
                                <p className="text-sm font-bold text-slate-400 uppercase tracking-wider">No Video Log Events Found</p>
                                <p className="text-xs text-slate-600">
                                    {searchQuery ? "No events match your search query." : "No records or tape events have been logged yet."}
                                </p>
                            </div>
                            <div className="flex items-center gap-2 mt-2">
                                <Button size="sm" onClick={() => handleOpenAddModal()} className="text-xs bg-emerald-600 hover:bg-emerald-500 text-white font-bold">
                                    <Plus className="w-3.5 h-3.5 mr-1" /> Add Missing Tape Log
                                </Button>
                                {searchQuery && (
                                    <Button size="sm" variant="outline" onClick={() => setSearchQuery("")} className="text-xs border-slate-700">
                                        Clear Search
                                    </Button>
                                )}
                            </div>
                        </div>
                    ) : (
                        treeData.sortedTapeKeys.map(tKey => {
                            const tapeData = treeData.tapesMap[tKey];
                            const isTapeExpanded = expandedTapes.has(tKey);
                            const isCurrentTape = (tKey === currentTapeName);
                            const tapeNodeId = `tape-node-${tKey}`.replace(/[^\w-]/g, "_");

                            return (
                                <div 
                                    key={tKey} 
                                    id={tapeNodeId}
                                    className={`rounded-xl overflow-hidden shadow-md transition-all ${
                                        isCurrentTape 
                                            ? "bg-slate-900/90 border border-cyan-500/50 ring-1 ring-cyan-500/30" 
                                            : "bg-slate-900/70 border border-slate-800"
                                    }`}
                                >
                                    {/* Level 1: Tape Header Node */}
                                    <div
                                        onClick={() => toggleTapeExpand(tKey)}
                                        className={`p-3 bg-gradient-to-r hover:bg-slate-800/80 cursor-pointer flex items-center justify-between border-b select-none transition-colors group ${
                                            isCurrentTape 
                                                ? "from-slate-900 via-slate-900/95 to-cyan-950/30 border-cyan-500/30" 
                                                : "from-slate-900 via-slate-900/90 to-slate-900/60 border-slate-800/80"
                                        }`}
                                    >
                                        <div className="flex items-center gap-2.5 min-w-0">
                                            <div className={`w-6 h-6 rounded-md flex items-center justify-center transition-colors ${
                                                isCurrentTape ? "bg-cyan-950/70 border border-cyan-500/50 text-cyan-400" : "bg-blue-950/60 border border-blue-500/30 text-blue-400 group-hover:border-blue-400"
                                            }`}>
                                                {isTapeExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                                            </div>
                                            {isTapeExpanded ? (
                                                <FolderOpen className="w-4 h-4 text-cyan-400 shrink-0" />
                                            ) : (
                                                <Folder className="w-4 h-4 text-cyan-400 shrink-0" />
                                            )}
                                            <div className="flex items-center gap-2 min-w-0 flex-wrap">
                                                <span className="text-xs font-black uppercase text-slate-100 tracking-wide truncate" title={tKey}>
                                                    Tape: <span className="text-cyan-400 font-mono" title={tKey}>{tKey}</span>
                                                </span>
                                                {isCurrentTape && (
                                                    <span className="text-[9px] px-2 py-0.5 rounded bg-cyan-950/80 text-cyan-300 border border-cyan-500/50 font-bold uppercase tracking-wider flex items-center gap-1 shadow-sm">
                                                        <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse shrink-0" />
                                                        Active Tape
                                                    </span>
                                                )}
                                                {tapeData.diveNo && tapeData.diveNo !== "N/A" && (
                                                    <span className="text-[9px] px-2 py-0.5 rounded bg-emerald-950/60 text-emerald-400 border border-emerald-500/30 font-bold uppercase">
                                                        Dive: {tapeData.diveNo}
                                                    </span>
                                                )}
                                                {tapeData.structure && tapeData.structure !== "N/A" && (
                                                    <span className="text-[9px] px-2 py-0.5 rounded bg-purple-950/60 text-purple-400 border border-purple-500/30 font-bold uppercase">
                                                        {tapeData.structure}
                                                    </span>
                                                )}
                                            </div>
                                        </div>

                                        <div className="flex items-center gap-2 shrink-0">
                                            {/* Move Tape to Another Dive Button */}
                                            {tKey !== "Unassigned" && (
                                                <button
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        handleOpenMoveTapeModal(tKey, tapeData.diveNo);
                                                    }}
                                                    className="px-2 py-0.5 text-[9px] font-bold rounded bg-blue-950/70 hover:bg-blue-900 text-blue-300 border border-blue-500/40 flex items-center gap-1 transition-colors shadow-sm"
                                                    title="Move this tape and its inspection events to another Dive No."
                                                >
                                                    <ArrowRightLeft className="w-3 h-3 text-blue-400" /> Move Dive
                                                </button>
                                            )}

                                            {/* Quick Add Log to this Tape */}
                                            <button
                                                type="button"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    handleOpenAddModal(tKey);
                                                }}
                                                className="px-2 py-0.5 text-[9px] font-bold rounded bg-emerald-950/60 hover:bg-emerald-900/80 text-emerald-400 border border-emerald-500/40 flex items-center gap-1 transition-colors"
                                                title="Add log to this tape"
                                            >
                                                <Plus className="w-3 h-3" /> Log
                                            </button>
                                            <span className="text-[10px] font-bold text-slate-400 bg-slate-800 px-2 py-0.5 rounded-full border border-slate-700">
                                                {tapeData.sortedChapterKeys.length} {tapeData.sortedChapterKeys.length === 1 ? "Chapter" : "Chapters"}
                                            </span>
                                            <span className="text-[10px] font-black text-blue-400 bg-blue-950/80 px-2.5 py-0.5 rounded-full border border-blue-800/60 font-mono">
                                                {tapeData.totalCount} {tapeData.totalCount === 1 ? "event" : "events"}
                                            </span>
                                        </div>
                                    </div>

                                    {/* Level 2 & 3: Chapters & Events Tree Body */}
                                    {isTapeExpanded && (
                                        <div className="p-3 space-y-3 bg-slate-950/40">
                                            {tapeData.sortedChapterKeys.map(chKey => {
                                                const chapterEvents = tapeData.chapters[chKey] || [];
                                                const fullChKey = `${tKey}___${chKey}`;
                                                const isChapterExpanded = expandedChapters.has(fullChKey);
                                                const isCurrentChapter = (tKey === currentTapeName && chKey === currentChapterStr);
                                                const chapterNodeId = `chapter-node-${tKey}-${chKey}`.replace(/[^\w-]/g, "_");

                                                return (
                                                    <div 
                                                        key={fullChKey}
                                                        id={chapterNodeId}
                                                        className={`ml-3 sm:ml-5 border-l-2 pl-3 sm:pl-4 space-y-2 relative transition-all rounded-r-lg ${
                                                            isCurrentChapter 
                                                                ? "border-cyan-500 bg-cyan-950/15 p-1.5 shadow-sm" 
                                                                : "border-slate-800"
                                                        } before:content-[''] before:absolute before:left-[-2px] before:top-3 before:w-3 before:h-[2px] ${
                                                            isCurrentChapter ? "before:bg-cyan-500" : "before:bg-slate-800"
                                                        }`}
                                                    >
                                                        {/* Chapter Node Header */}
                                                        <div
                                                            onClick={() => toggleChapterExpand(tKey, chKey)}
                                                            className={`p-2 rounded-lg border cursor-pointer flex items-center justify-between transition-all select-none group/ch shadow-sm ${
                                                                isCurrentChapter
                                                                    ? "bg-slate-900 border-cyan-500/50 shadow-cyan-950/40"
                                                                    : "bg-slate-900/90 hover:bg-slate-800/80 border-slate-800/90"
                                                            }`}
                                                        >
                                                            <div className="flex items-center gap-2 min-w-0">
                                                                <div className={`w-5 h-5 rounded flex items-center justify-center transition-colors ${
                                                                    isCurrentChapter ? "bg-cyan-950/60 text-cyan-400" : "bg-slate-800 text-slate-400 group-hover/ch:text-purple-400"
                                                                }`}>
                                                                    {isChapterExpanded ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                                                </div>
                                                                <Bookmark className={`w-3.5 h-3.5 shrink-0 ${isCurrentChapter ? "text-cyan-400" : "text-purple-400"}`} />
                                                                <span className="text-[11px] font-black uppercase text-slate-200 tracking-wider">
                                                                    {chKey === "No Chapter" ? "General Log" : `Chapter: ${chKey}`}
                                                                </span>
                                                                {isCurrentChapter && (
                                                                    <span className="text-[9px] px-1.5 py-0.5 rounded bg-cyan-950/80 text-cyan-300 border border-cyan-500/50 font-bold uppercase tracking-wider flex items-center gap-1 shadow-sm">
                                                                        <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse shrink-0" />
                                                                        Active Chapter
                                                                    </span>
                                                                )}
                                                            </div>

                                                            <div className="flex items-center gap-2">
                                                                <button
                                                                    type="button"
                                                                    onClick={(e) => {
                                                                        e.stopPropagation();
                                                                        handleOpenAddModal(tKey, chKey);
                                                                    }}
                                                                    className="px-2 py-0.5 text-[9px] font-bold rounded bg-purple-950/60 hover:bg-purple-900/80 text-purple-300 border border-purple-500/40 flex items-center gap-1 transition-colors"
                                                                    title="Add log to this chapter"
                                                                >
                                                                    <Plus className="w-2.5 h-2.5" /> Add
                                                                </button>
                                                                <span className={`text-[9px] font-bold px-2 py-0.5 rounded-full border ${
                                                                    isCurrentChapter ? "bg-cyan-950/50 text-cyan-300 border-cyan-800/40" : "bg-purple-950/50 text-purple-300 border-purple-800/40"
                                                                }`}>
                                                                    {chapterEvents.length} {chapterEvents.length === 1 ? "event" : "events"}
                                                                </span>
                                                            </div>
                                                        </div>

                                                        {/* Level 3: Leaf Event Items */}
                                                        {isChapterExpanded && (
                                                            <div className="space-y-1.5 ml-2 sm:ml-3 pl-2 sm:pl-3 border-l-2 border-slate-800/50">
                                                                {chapterEvents.length === 0 ? (
                                                                    <div className="p-3 text-center text-[11px] text-slate-500 border border-dashed border-slate-800/70 rounded-lg bg-slate-900/30 flex items-center justify-center gap-2">
                                                                        <Bookmark className="w-3.5 h-3.5 text-slate-600" />
                                                                        <span>No events recorded in Chapter {chKey} yet. Ready to log.</span>
                                                                    </div>
                                                                ) : (
                                                                    chapterEvents.map((ev, idx) => {
                                                                    const style = getActionStyle(ev.action);
                                                                    const isInsp = ev.logType === "insp" || ev.action === "INSPECTION" || ev.action === "ANOMALY" || ev.action === "DEFECT";

                                                                    return (
                                                                        <div
                                                                            key={ev.id || idx}
                                                                            className={`group/ev relative flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-2.5 rounded-lg border transition-all animate-in fade-in slide-in-from-top-1 ${
                                                                                isInsp
                                                                                    ? (ev.action === "ANOMALY"
                                                                                        ? "bg-red-950/25 hover:bg-red-950/40 border-red-800/40 hover:border-red-700/60 shadow-sm"
                                                                                        : "bg-blue-950/20 hover:bg-blue-950/35 border-blue-800/30 hover:border-blue-700/50 shadow-sm")
                                                                                    : "bg-slate-900/80 hover:bg-slate-850 rounded-lg border border-slate-800/90 hover:border-slate-700 shadow-sm"
                                                                            }`}
                                                                        >
                                                                            {/* Left: Timecode + Action Badge + Component / Inspection Metadata */}
                                                                            <div className="flex items-start sm:items-center gap-2.5 min-w-0 flex-1">
                                                                                {/* Timecode Pill */}
                                                                                <div className={`px-2 py-1 rounded font-mono text-[11px] font-black shrink-0 tracking-wider shadow-inner border ${
                                                                                    isInsp
                                                                                        ? "bg-slate-950 border-blue-900/60 text-cyan-300"
                                                                                        : "bg-slate-950 border-slate-800 text-cyan-400"
                                                                                }`}>
                                                                                    {ev.time || "00:00:00"}
                                                                                </div>

                                                                                <div className="flex flex-col min-w-0 flex-1">
                                                                                    <div className="flex items-center gap-1.5 flex-wrap">
                                                                                        {/* Action Pill */}
                                                                                        <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[10px] font-black uppercase border ${style.badge}`}>
                                                                                            <span className={`w-1.5 h-1.5 rounded-full ${style.dot}`} />
                                                                                            {ev.action}
                                                                                        </span>

                                                                                        {/* Inspection Specific Badges: Component QID, Inspection Type, Anomaly Ref */}
                                                                                        {isInsp && ev.componentQid && ev.componentQid !== "-" && (
                                                                                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-sky-300 bg-sky-950/80 px-2 py-0.5 rounded border border-sky-600/40 font-mono" title="Component QID">
                                                                                                <Bookmark className="w-2.5 h-2.5 text-sky-400" />
                                                                                                {ev.componentQid}
                                                                                            </span>
                                                                                        )}

                                                                                        {isInsp && (ev.inspTypeName || ev.inspTypeCode) && (
                                                                                            <span className="text-[9px] font-bold text-indigo-300 bg-indigo-950/80 px-1.5 py-0.5 rounded border border-indigo-600/40 uppercase">
                                                                                                {ev.inspTypeName || ev.inspTypeCode}
                                                                                            </span>
                                                                                        )}

                                                                                        {isInsp && ev.anomalyRef && (
                                                                                            <span className="text-[9px] font-black text-red-200 bg-red-950/90 px-2 py-0.5 rounded border border-red-500/60 uppercase flex items-center gap-1 shadow-sm">
                                                                                                <AlertCircle className="w-3 h-3 text-red-400" />
                                                                                                {ev.anomalyRef}
                                                                                            </span>
                                                                                        )}

                                                                                        {isInsp && ev.defectCode && (
                                                                                            <span className="text-[9px] font-bold text-orange-300 bg-orange-950/80 px-1.5 py-0.5 rounded border border-orange-600/40 uppercase">
                                                                                                {ev.defectCode}
                                                                                            </span>
                                                                                        )}

                                                                                        {/* Component Type Code if available */}
                                                                                        {ev.compCode && (
                                                                                            <span className="text-[8px] font-bold text-slate-400 uppercase bg-slate-800/80 px-1.5 py-0.5 rounded border border-slate-700/60">
                                                                                                {ev.compCode}
                                                                                            </span>
                                                                                        )}

                                                                                        {/* Structure Tag if available and not redundant */}
                                                                                        {!isInsp && ev.structure && ev.structure !== "N/A" && (
                                                                                            <span className="text-[8px] font-bold text-slate-400 uppercase bg-slate-800/80 px-1.5 py-0.5 rounded border border-slate-700/60">
                                                                                                {ev.structure}
                                                                                            </span>
                                                                                        )}
                                                                                    </div>

                                                                                    {/* Timestamp & Remarks / Findings */}
                                                                                    <div className="flex items-center gap-2 text-[10px] text-slate-400 font-medium mt-1 flex-wrap">
                                                                                        <div className="flex items-center gap-1 text-slate-500 shrink-0">
                                                                                            <Clock className="w-3 h-3" />
                                                                                            <span>{formatEventTime(ev.eventTime)}</span>
                                                                                        </div>

                                                                                        {ev.remarks && ev.remarks !== "-" && (
                                                                                            <span className="text-slate-200 font-normal truncate max-w-xl">
                                                                                                • {ev.remarks}
                                                                                            </span>
                                                                                        )}
                                                                                    </div>
                                                                                </div>
                                                                            </div>

                                                                            {/* Right: Actions */}
                                                                            <div className="flex items-center gap-1 shrink-0 self-end sm:self-auto opacity-80 sm:opacity-0 group-hover/ev:opacity-100 transition-opacity">
                                                                                <Button
                                                                                    variant="ghost"
                                                                                    size="sm"
                                                                                    onClick={() => handleOpenEditModal(ev)}
                                                                                    className="h-7 px-2 text-[10px] font-bold text-slate-400 hover:text-blue-400 hover:bg-blue-950/50 rounded-md border border-slate-800"
                                                                                    title="Edit event details"
                                                                                >
                                                                                    <Edit className="w-3 h-3 mr-1" /> Edit
                                                                                </Button>
                                                                                <Button
                                                                                    variant="ghost"
                                                                                    size="sm"
                                                                                    onClick={async () => {
                                                                                        await handleDeleteEvent(ev.id, ev.logType, ev.realId);
                                                                                        setLocalEvents(prev => prev.filter(x => x.id !== ev.id));
                                                                                    }}
                                                                                    className="h-7 px-2 text-[10px] font-bold text-slate-400 hover:text-red-400 hover:bg-red-950/50 rounded-md border border-slate-800"
                                                                                    title="Delete event"
                                                                                >
                                                                                    <Trash2 className="w-3 h-3 mr-1" /> Del
                                                                                </Button>
                                                                            </div>
                                                                        </div>
                                                                    );
                                                                })
                                                            )}
                                                        </div>
                                                        )}
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    )}
                                </div>
                            );
                        })
                    )}
                </div>
            </div>
        );
    };

    // Render Add / Edit Modal
    const renderAddEditModal = () => {
        const isOpen = isAddModalOpen || isEditModalOpen;
        const isEdit = isEditModalOpen;
        const availableChapters = formTapeNo && distinctTapes[formTapeNo] 
            ? Array.from(distinctTapes[formTapeNo].chapters) 
            : ["1"];

        return (
            <Dialog open={isOpen} onOpenChange={(open) => {
                if (!open) {
                    setIsAddModalOpen(false);
                    setIsEditModalOpen(false);
                }
            }}>
                <DialogContent className="max-w-xl bg-slate-950 border-slate-800 text-slate-100 shadow-2xl p-0 overflow-hidden">
                    <DialogHeader className="p-4 bg-slate-900 border-b border-slate-800">
                        <DialogTitle className="flex items-center gap-2 text-sm font-black uppercase tracking-wider text-slate-100">
                            <div className={`p-1.5 rounded-lg ${isEdit && formEditingId?.logType === "insp" ? "bg-blue-500/20 text-blue-400 border border-blue-500/30" : isEdit ? "bg-amber-500/20 text-amber-400 border border-amber-500/30" : "bg-emerald-500/20 text-emerald-400 border border-emerald-500/30"}`}>
                                {isEdit ? <Edit className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                            </div>
                            <span>
                                {isEdit && formEditingId?.logType === "insp"
                                    ? "Edit Inspection Record & Video Event"
                                    : isEdit
                                    ? "Edit Tape Log Event"
                                    : "Add Missing Tape Log Event"}
                            </span>
                        </DialogTitle>
                        <p className="text-[11px] text-slate-400 mt-1">
                            {isEdit && formEditingId?.logType === "insp"
                                ? "Modify Date, Time, or Video Counter timecode. Tape, Chapter, Action type, and Findings are display-only and synchronized with the database record."
                                : isEdit 
                                ? "Modify video counter timecode, status action, wall-clock date & time, or remarks." 
                                : "Select the target Tape, Chapter, standard action, and adjust the auto-calculated date & time."}
                        </p>
                    </DialogHeader>

                    <div className="p-5 space-y-4 max-h-[70vh] overflow-y-auto custom-scrollbar">
                        {/* Inspection Context Banner */}
                        {isEdit && formEditingId?.logType === "insp" && formEditingEvent && (
                            <div className="p-3 rounded-xl bg-blue-950/40 border border-blue-800/60 flex items-center justify-between flex-wrap gap-2">
                                <div className="flex items-center gap-2 flex-wrap">
                                    {formEditingEvent.componentQid && formEditingEvent.componentQid !== "-" && (
                                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-sky-300 bg-sky-950 px-2 py-0.5 rounded border border-sky-600/40 font-mono">
                                            <Bookmark className="w-3 h-3 text-sky-400" />
                                            {formEditingEvent.componentQid}
                                        </span>
                                    )}
                                    {(formEditingEvent.inspTypeName || formEditingEvent.inspTypeCode) && (
                                        <span className="text-[10px] font-bold text-indigo-300 bg-indigo-950 px-2 py-0.5 rounded border border-indigo-600/40 uppercase">
                                            {formEditingEvent.inspTypeName || formEditingEvent.inspTypeCode}
                                        </span>
                                    )}
                                    {formEditingEvent.anomalyRef && (
                                        <span className="text-[10px] font-black text-red-200 bg-red-950 px-2 py-0.5 rounded border border-red-500/60 uppercase flex items-center gap-1">
                                            <AlertCircle className="w-3.5 h-3.5 text-red-400" />
                                            {formEditingEvent.anomalyRef}
                                        </span>
                                    )}
                                    {formEditingEvent.defectCode && (
                                        <span className="text-[10px] font-bold text-orange-300 bg-orange-950 px-2 py-0.5 rounded border border-orange-600/40 uppercase">
                                            {formEditingEvent.defectCode}
                                        </span>
                                    )}
                                </div>
                                <span className="text-[10px] text-blue-400 font-mono font-bold uppercase tracking-wider bg-blue-900/40 px-2 py-0.5 rounded border border-blue-700/50">
                                    Record #{formEditingId.realId}
                                </span>
                            </div>
                        )}
                        {/* 1. Tape and Chapter Selection */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div className="space-y-1.5">
                                <Label className="text-[10px] font-black uppercase text-slate-400 tracking-wider">Tape Number</Label>
                                {isEdit ? (
                                    <Input 
                                        value={formTapeNo} 
                                        disabled 
                                        className="h-9 text-xs bg-slate-900/60 border-slate-800 text-slate-400 font-mono"
                                    />
                                ) : (
                                    <div className="space-y-2">
                                        <select
                                            value={formTapeNo}
                                            onChange={(e) => handleAddFormChange(e.target.value, formChapterNo, formAction)}
                                            className="w-full h-9 px-3 rounded-md bg-slate-900 border border-slate-800 text-xs font-mono text-cyan-400 font-bold focus:outline-none focus:ring-1 focus:ring-blue-500"
                                        >
                                            {availableTapeList.map(t => (
                                                <option key={t} value={t}>{t}</option>
                                            ))}
                                            <option value="__NEW__">+ Custom / New Tape No...</option>
                                        </select>
                                        {formTapeNo === "__NEW__" && (
                                            <Input
                                                value={formCustomTapeNo}
                                                onChange={(e) => setFormCustomTapeNo(e.target.value)}
                                                placeholder="Enter Tape Number (e.g. AM26-016-01 / BEP-A / V001R)"
                                                className="h-8 text-xs bg-slate-900 border-slate-700 text-slate-100 font-mono"
                                            />
                                        )}
                                    </div>
                                )}
                            </div>

                            <div className="space-y-1.5">
                                <Label className="text-[10px] font-black uppercase text-slate-400 tracking-wider">Chapter Number</Label>
                                {isEdit ? (
                                    <Input 
                                        value={formChapterNo} 
                                        disabled 
                                        className="h-9 text-xs bg-slate-900/60 border-slate-800 text-slate-400 font-mono"
                                    />
                                ) : (
                                    <div className="space-y-2">
                                        <select
                                            value={formChapterNo}
                                            onChange={(e) => handleAddFormChange(formTapeNo, e.target.value, formAction)}
                                            className="w-full h-9 px-3 rounded-md bg-slate-900 border border-slate-800 text-xs font-mono text-purple-400 font-bold focus:outline-none focus:ring-1 focus:ring-blue-500"
                                        >
                                            {availableChapters.map(ch => (
                                                <option key={ch} value={ch}>Chapter {ch}</option>
                                            ))}
                                            <option value="__NEW__">+ New Chapter Number...</option>
                                        </select>
                                        {formChapterNo === "__NEW__" && (
                                            <Input
                                                type="number"
                                                min="1"
                                                value={formCustomChapterNo}
                                                onChange={(e) => setFormCustomChapterNo(e.target.value)}
                                                placeholder="Chapter Number (e.g. 12)"
                                                className="h-8 text-xs bg-slate-900 border-slate-700 text-slate-100 font-mono"
                                            />
                                        )}
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* 2. Action Selector (Standard List or Display Only for Inspection) */}
                        {isEdit && formEditingId?.logType === "insp" ? (
                            <div className="space-y-1.5">
                                <Label className="text-[10px] font-black uppercase text-slate-400 tracking-wider flex items-center gap-1.5">
                                    <Video className="w-3.5 h-3.5 text-blue-400" />
                                    Action / Status Event <span className="text-[9px] text-slate-500 font-normal">(Display Only)</span>
                                </Label>
                                <div className="p-2.5 rounded-xl bg-slate-900/60 border border-slate-800 flex items-center justify-between">
                                    <div className="flex items-center gap-2">
                                        <CheckCircle2 className="w-4 h-4 text-blue-400" />
                                        <span className="text-xs font-bold text-slate-200">
                                            {formAction || "INSPECTION"}
                                        </span>
                                    </div>
                                    <span className="text-[10px] font-mono text-slate-500 bg-slate-950 px-2 py-0.5 rounded border border-slate-800">
                                        Fixed Event Type
                                    </span>
                                </div>
                            </div>
                        ) : (
                            <div className="space-y-2">
                                <div className="flex items-center justify-between">
                                    <Label className="text-[10px] font-black uppercase text-slate-300 tracking-wider flex items-center gap-1.5">
                                        <Video className="w-3.5 h-3.5 text-blue-400" />
                                        Action / Status Event
                                    </Label>
                                    {(() => {
                                        const currentSelected = STANDARD_ACTIONS.find(a => isActionMatch(formAction, a));
                                        const displayLabel = currentSelected ? currentSelected.label : (formAction || "Select Action");
                                        return (
                                            <div className="flex items-center gap-1.5 text-[10px] font-black text-white bg-blue-600 px-3 py-0.5 rounded-full shadow-md shadow-blue-500/30 border border-blue-400">
                                                <CheckCircle2 className="w-3.5 h-3.5 text-white" />
                                                <span>Current: {displayLabel}</span>
                                            </div>
                                        );
                                    })()}
                                </div>
                                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                                    {STANDARD_ACTIONS.map((act) => {
                                        const IconComp = act.icon;
                                        const isSelected = isActionMatch(formAction, act);
                                        return (
                                            <button
                                                key={act.value}
                                                type="button"
                                                onClick={() => {
                                                    if (isEdit) setFormAction(act.value);
                                                    else handleAddFormChange(formTapeNo, formChapterNo, act.value);
                                                }}
                                                className={`p-2.5 rounded-xl text-left text-xs font-bold transition-all flex items-center gap-2 border ${
                                                    isSelected
                                                        ? "bg-blue-600 border-blue-400 text-white font-black shadow-lg shadow-blue-500/40 ring-2 ring-blue-400 scale-[1.02]"
                                                        : "bg-slate-900/90 border-slate-800 text-slate-300 hover:bg-slate-800 hover:text-white hover:border-slate-700"
                                                }`}
                                            >
                                                <IconComp className={`w-4 h-4 shrink-0 ${isSelected ? "text-white" : "text-slate-400 opacity-80"}`} />
                                                <span className="truncate">{act.label}</span>
                                                {isSelected && <CheckCircle2 className="w-4 h-4 ml-auto text-white shrink-0 animate-in zoom-in-75" />}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        )}

                        {/* 3. Wall Clock Date & Time (Separated Local Date and Local Time) */}
                        <div className="space-y-2 p-3 rounded-xl bg-slate-900/90 border border-slate-800">
                            <div className="flex items-center justify-between">
                                <Label className="text-[10px] font-black uppercase text-slate-300 tracking-wider flex items-center gap-1.5">
                                    <Calendar className="w-3.5 h-3.5 text-blue-400" />
                                    Wall Clock (Date & Time)
                                </Label>
                                <div className="flex items-center gap-1.5">
                                    {isAutoDateCalculated && (
                                        <span className="inline-flex items-center gap-1 text-[9px] font-bold text-amber-400 bg-amber-950/60 px-2 py-0.5 rounded-full border border-amber-800/40">
                                            <Sparkles className="w-2.5 h-2.5" /> Auto-suggested
                                        </span>
                                    )}
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        onClick={triggerRecalculate}
                                        className="h-6 px-1.5 text-[9px] font-bold text-blue-400 hover:text-blue-300 hover:bg-blue-950/50 rounded"
                                        title="Recalculate counter from current Date & Time"
                                    >
                                        <RefreshCw className="w-2.5 h-2.5 mr-1" /> Recalculate Counter
                                    </Button>
                                </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                <div className="space-y-1">
                                    <Label className="text-[10px] font-bold uppercase text-slate-400 flex items-center gap-1">
                                        <Calendar className="w-3 h-3 text-blue-400" />
                                        Date (Local) *
                                    </Label>
                                    <Input
                                        type="date"
                                        value={formDate}
                                        onChange={(e) => handleDateOrTimeChange(e.target.value, formTime)}
                                        className="h-9 text-xs font-mono font-bold bg-slate-950 border-slate-700 text-slate-100 focus-visible:ring-blue-500"
                                    />
                                </div>
                                <div className="space-y-1">
                                    <Label className="text-[10px] font-bold uppercase text-slate-400 flex items-center gap-1">
                                        <Clock className="w-3 h-3 text-cyan-400" />
                                        Time (Local - 12h or 24h) *
                                    </Label>
                                    <SmartTimeInput
                                        value={formTime}
                                        onChange={(val) => handleDateOrTimeChange(formDate, val)}
                                        includeSeconds={true}
                                        className="h-9"
                                    />
                                </div>
                            </div>
                            <p className="text-[10px] text-slate-400 italic">
                                Timestamp auto-adapts in your local browser timezone; you can freely adjust it anytime.
                            </p>
                        </div>

                        {/* 4. Video Counter / Timecode */}
                        <div className="space-y-1.5">
                            <Label className="text-[10px] font-black uppercase text-slate-400 tracking-wider flex items-center gap-1.5">
                                <Clock className="w-3.5 h-3.5 text-cyan-400" />
                                Video Counter Timecode (HH:MM:SS)
                            </Label>
                            <Input
                                value={formTimecode}
                                onChange={(e) => setFormTimecode(e.target.value)}
                                placeholder="00:00:00"
                                className="h-9 text-sm font-mono font-black text-cyan-400 bg-slate-900 border-slate-800"
                            />
                        </div>

                        {/* 5. Remarks / Findings */}
                        <div className="space-y-1.5">
                            <div className="flex items-center justify-between">
                                <Label className="text-[10px] font-black uppercase text-slate-400 tracking-wider">
                                    {isEdit && formEditingId?.logType === "insp" ? "Remarks / Findings (Display Only)" : "Remarks / Notes (Optional)"}
                                </Label>
                                {isEdit && formEditingId?.logType === "insp" && (
                                    <span className="text-[9px] text-slate-500 font-mono">Display Only</span>
                                )}
                            </div>
                            {isEdit && formEditingId?.logType === "insp" ? (
                                <div className="p-2.5 rounded-md bg-slate-900/60 border border-slate-800 text-xs text-slate-300 font-sans min-h-[42px] whitespace-pre-wrap">
                                    {formRemarks || "(No remarks entered)"}
                                </div>
                            ) : (
                                <Textarea
                                    value={formRemarks}
                                    onChange={(e) => setFormRemarks(e.target.value)}
                                    placeholder="Add any details, reason for log entry, or notes..."
                                    rows={2}
                                    className="text-xs bg-slate-900 border-slate-800 text-slate-100 placeholder:text-slate-500 resize-none"
                                />
                            )}
                        </div>
                    </div>

                    <DialogFooter className="p-4 bg-slate-900 border-t border-slate-800 flex items-center justify-between sm:justify-between">
                        <Button
                            type="button"
                            variant="ghost"
                            onClick={() => {
                                setIsAddModalOpen(false);
                                setIsEditModalOpen(false);
                            }}
                            className="text-xs text-slate-400 hover:text-white"
                        >
                            Cancel
                        </Button>
                        <Button
                            type="button"
                            onClick={handleSaveLogEvent}
                            disabled={isSubmitting}
                            className="bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs shadow-lg shadow-blue-500/20"
                        >
                            {isSubmitting ? "Saving..." : isEdit ? "Update Event" : "Save Tape Log Event"}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        );
    };

    // Render Move Tape to Another Dive Modal
    const renderMoveTapeModal = () => {
        if (!isMoveTapeModalOpen) return null;

        const targetEvents = localEvents.filter(ev => (ev.tapeNo || "").trim().toUpperCase() === (moveTargetTapeNo || "").trim().toUpperCase());
        const matchingInspCount = targetEvents.filter(ev => ev.logType === "insp" || ev.action === "INSPECTION" || ev.action === "ANOMALY" || ev.action === "DEFECT").length;
        const distinctChCount = new Set(targetEvents.map(ev => String(ev.chapterNo || "1"))).size || 1;

        const selectedTargetDep = availableDeployments.find((d: any) => String(d.id || d.dive_job_id || d.rov_job_id) === String(moveTargetDiveId));
        const isSameDive = moveCurrentDiveNo && selectedTargetDep && (
            String(selectedTargetDep.jobNo || selectedTargetDep.dive_no || selectedTargetDep.deployment_no).trim().toUpperCase() === String(moveCurrentDiveNo).trim().toUpperCase()
        );

        return (
            <Dialog open={isMoveTapeModalOpen} onOpenChange={setIsMoveTapeModalOpen}>
                <DialogContent className="max-w-lg bg-slate-950 border border-slate-800 shadow-2xl text-slate-100 p-0 overflow-hidden">
                    <DialogHeader className="p-4 bg-gradient-to-r from-blue-950/80 via-slate-900 to-slate-900 border-b border-slate-800 flex flex-row items-center gap-3">
                        <div className="p-2 rounded-lg bg-blue-600/20 border border-blue-500/40 text-blue-400 shrink-0">
                            <ArrowRightLeft className="w-5 h-5" />
                        </div>
                        <div className="space-y-0.5 min-w-0">
                            <DialogTitle className="text-sm font-black uppercase tracking-wider text-slate-100">
                                Move Tape to Another Dive No.
                            </DialogTitle>
                            <p className="text-xs text-slate-400">
                                Reassign tape and its registered inspection events to another dive
                            </p>
                        </div>
                    </DialogHeader>

                    <div className="p-4 space-y-4">
                        {/* 1. Tape Info & Current Dive */}
                        <div className="p-3 rounded-xl bg-slate-900/80 border border-slate-800 space-y-2">
                            <div className="flex items-center justify-between text-xs">
                                <span className="text-slate-400 font-bold uppercase tracking-wider text-[10px]">Selected Tape:</span>
                                <span className="font-mono font-black text-cyan-400 bg-cyan-950/50 px-2 py-0.5 rounded border border-cyan-800/50">
                                    {moveTargetTapeNo}
                                </span>
                            </div>
                            <div className="flex items-center justify-between text-xs">
                                <span className="text-slate-400 font-bold uppercase tracking-wider text-[10px]">Current Dive / Job:</span>
                                <span className="font-bold text-emerald-400 bg-emerald-950/50 px-2 py-0.5 rounded border border-emerald-800/50">
                                    {moveCurrentDiveNo || "N/A"}
                                </span>
                            </div>
                        </div>

                        {/* 2. Destination Dive Selection */}
                        <div className="space-y-1.5">
                            <Label className="text-[10px] font-black uppercase text-slate-300 tracking-wider flex items-center gap-1.5">
                                <Anchor className="w-3.5 h-3.5 text-blue-400" />
                                Destination Dive No. *
                            </Label>
                            {availableDeployments.length > 0 ? (
                                <Select value={moveTargetDiveId} onValueChange={setMoveTargetDiveId}>
                                    <SelectTrigger className="h-10 text-xs font-bold bg-slate-900 border-slate-700 text-slate-100 focus:ring-blue-500">
                                        <SelectValue placeholder="Select destination dive number..." />
                                    </SelectTrigger>
                                    <SelectContent className="bg-slate-900 border-slate-800 text-slate-100 max-h-60">
                                        {availableDeployments.map((d: any) => {
                                            const depId = String(d.id || d.dive_job_id || d.rov_job_id);
                                            const depNo = d.jobNo || d.dive_no || d.deployment_no || `JOB-${depId}`;
                                            const depName = d.name || d.diver_name || d.rov_system || "";
                                            const isCur = String(depNo).trim().toUpperCase() === String(moveCurrentDiveNo).trim().toUpperCase();
                                            return (
                                                <SelectItem key={depId} value={depId} className="text-xs focus:bg-blue-600 focus:text-white">
                                                    <div className="flex items-center gap-2">
                                                        <span className="font-bold">{depNo}</span>
                                                        {depName && <span className="text-slate-400 text-[11px]">({depName})</span>}
                                                        {isCur && <span className="text-[9px] text-amber-400 bg-amber-950/60 px-1.5 py-0.2 rounded font-bold ml-1">Current</span>}
                                                    </div>
                                                </SelectItem>
                                            );
                                        })}
                                    </SelectContent>
                                </Select>
                            ) : (
                                <div className="p-3 rounded-lg bg-amber-950/30 border border-amber-800/40 text-xs text-amber-300">
                                    No other dives/deployments available in this project.
                                </div>
                            )}
                        </div>

                        {/* 3. Reassignment Impact Summary */}
                        <div className="p-3 rounded-xl bg-blue-950/20 border border-blue-900/40 space-y-2">
                            <div className="text-[10px] font-black uppercase text-blue-300 tracking-wider flex items-center gap-1.5">
                                <Sparkles className="w-3.5 h-3.5 text-blue-400" />
                                What will be updated:
                            </div>
                            <div className="grid grid-cols-2 gap-2 text-xs">
                                <div className="p-2 rounded bg-slate-900/70 border border-slate-800">
                                    <div className="text-slate-400 text-[9px] font-bold uppercase">Inspection Events</div>
                                    <div className="text-blue-400 font-mono font-black text-sm">{matchingInspCount}</div>
                                    <div className="text-[9px] text-slate-400">will follow to new dive</div>
                                </div>
                                <div className="p-2 rounded bg-slate-900/70 border border-slate-800">
                                    <div className="text-slate-400 text-[9px] font-bold uppercase">Tape Chapters</div>
                                    <div className="text-emerald-400 font-mono font-black text-sm">{distinctChCount}</div>
                                    <div className="text-[9px] text-slate-400">reassigned to new dive</div>
                                </div>
                            </div>
                            <p className="text-[10px] text-slate-400 leading-relaxed">
                                All {matchingInspCount} inspection event(s) registered on Tape <strong className="text-slate-200">{moveTargetTapeNo}</strong> will automatically be updated to match the new dive number.
                            </p>
                        </div>
                    </div>

                    <DialogFooter className="p-4 bg-slate-900 border-t border-slate-800 flex items-center justify-between sm:justify-between">
                        <Button
                            type="button"
                            variant="ghost"
                            onClick={() => setIsMoveTapeModalOpen(false)}
                            disabled={isMovingTape}
                            className="text-xs text-slate-400 hover:text-white"
                        >
                            Cancel
                        </Button>
                        <Button
                            type="button"
                            onClick={handleConfirmMoveTape}
                            disabled={isMovingTape || !moveTargetDiveId || !!isSameDive}
                            className="bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs shadow-lg shadow-blue-500/20 flex items-center gap-1.5"
                        >
                            {isMovingTape ? (
                                <>
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    <span>Moving Tape...</span>
                                </>
                            ) : (
                                <>
                                    <ArrowRightLeft className="w-3.5 h-3.5" />
                                    <span>Confirm Move Tape</span>
                                </>
                            )}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        );
    };

    if (inline) {
        return (
            <div className="h-full flex flex-col bg-slate-950/80">
                <div className="flex-1 overflow-y-auto custom-scrollbar p-3">
                    {renderTreeView()}
                </div>
                {renderAddEditModal()}
                {renderMoveTapeModal()}
            </div>
        );
    }

    return (
        <div className="border border-slate-800 rounded-lg bg-slate-950 flex flex-col transition-all duration-300">
            {/* Trigger Button / Header */}
            <div 
                className="bg-slate-900/90 px-3 py-2 flex items-center justify-between cursor-pointer hover:bg-slate-850 transition-colors border-b border-slate-800 rounded-t-lg"
                onClick={() => setExpanded?.(true)}
            >
                <div className="flex items-center gap-2">
                    <History className="w-3.5 h-3.5 text-blue-400" />
                    <span className="text-[10px] font-black uppercase text-slate-300 tracking-widest">Video Log Events</span>
                    {sortedEvents.length > 0 && (
                        <span className="bg-blue-900/40 text-blue-400 text-[9px] px-1.5 py-0.5 rounded-full font-bold border border-blue-800/40">{sortedEvents.length}</span>
                    )}
                </div>
                <div className="flex items-center gap-2">
                    {sortedEvents.length > 0 ? (
                        <div className="flex items-center gap-2 px-2 py-0.5 bg-blue-950/50 border border-blue-800/40 rounded text-[9px] font-bold text-blue-300 uppercase tracking-tight">
                            <span className="opacity-60">{sortedEvents[0].time}</span>
                            <span>{sortedEvents[0].action}</span>
                        </div>
                    ) : (
                        <span className="text-[10px] text-slate-500 italic font-medium px-2">Ready to record...</span>
                    )}
                </div>
            </div>

            {/* Popup Dialog with Tree View */}
            <Dialog open={expanded} onOpenChange={setExpanded}>
                <DialogContent className="max-w-4xl max-h-[90vh] flex flex-col p-0 overflow-hidden bg-slate-950 border-slate-800 shadow-2xl">
                    <DialogHeader className="p-4 border-b border-slate-800 bg-slate-900 shrink-0 flex flex-col gap-2">
                        <div className="flex items-center justify-between">
                            <DialogTitle className="flex items-center gap-2.5 text-sm font-black uppercase tracking-widest text-slate-100">
                                <div className="p-1.5 rounded-lg bg-blue-600/20 border border-blue-500/30 text-blue-400 shadow-sm">
                                    <History className="w-4 h-4" />
                                </div>
                                <span>Video Log Event History</span>
                            </DialogTitle>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-[10px] font-black uppercase">
                            <span className="px-2.5 py-0.5 rounded-md bg-blue-950 text-blue-400 border border-blue-800/60">Tape: {commonTapeNo}</span>
                            <span className="px-2.5 py-0.5 rounded-md bg-emerald-950 text-emerald-400 border border-emerald-800/60">Dive: {commonDiveNo}</span>
                            <span className="px-2.5 py-0.5 rounded-md bg-purple-950 text-purple-400 border border-purple-800/60">Struct: {commonStructure}</span>
                            <span className="ml-auto text-slate-500 font-mono text-[9px] font-bold">
                                Total Events: {sortedEvents.length} (Tape: {totalTapeLogsCount} | Insp: {totalInspLogsCount})
                            </span>
                        </div>
                    </DialogHeader>
                    
                    <div className="flex-1 overflow-y-auto custom-scrollbar bg-slate-950 p-4">
                        {renderTreeView()}
                    </div>
                </DialogContent>
            </Dialog>

            {renderAddEditModal()}
            {renderMoveTapeModal()}
        </div>
    );
};
