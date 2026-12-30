"use client";

import React, { useMemo, useState } from "react";
import {
    CheckCircle2,
    AlertTriangle,
    Activity,
    Waves,
    ShieldAlert,
    Plus,
    RefreshCw,
    Sparkles,
    Search,
    ClipboardList,
    Gauge,
    Layers,
    ChevronRight,
    Tag,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";

interface LiveInsightsPanelProps {
    insightData: any;
    isLoading: boolean;
    activeSectionId: string;
    activeSectionTitle: string;
    projectContext: {
        platform?: string;
        jobpack?: string;
        reportNo?: string;
        client?: string;
        vessel?: string;
        fieldName?: string;
        startDate?: string;
        endDate?: string;
    };
    onInsertText: (htmlSnippet: string, label: string) => void;
    onClose: () => void;
}

interface InsightCardItem {
    id: string;
    title: string;
    category: string;
    badge?: string;
    accent: "blue" | "emerald" | "amber" | "rose" | "indigo" | "slate";
    prioritySections: string[];
    summaryText: string;
    summaryHtml: string;
    content: React.ReactNode;
}

const ACCENT_STYLES: Record<InsightCardItem["accent"], string> = {
    blue: "border-blue-200/70 dark:border-blue-900/50 bg-blue-50/40 dark:bg-blue-950/20",
    emerald: "border-emerald-200/70 dark:border-emerald-900/50 bg-emerald-50/40 dark:bg-emerald-950/20",
    amber: "border-amber-200/70 dark:border-amber-900/50 bg-amber-50/40 dark:bg-amber-950/20",
    rose: "border-rose-200/70 dark:border-rose-900/50 bg-rose-50/40 dark:bg-rose-950/20",
    indigo: "border-indigo-200/70 dark:border-indigo-900/50 bg-indigo-50/40 dark:bg-indigo-950/20",
    slate: "border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40",
};

export function LiveInsightsPanel({
    insightData,
    isLoading,
    activeSectionId,
    activeSectionTitle,
    projectContext,
    onInsertText,
    onClose,
}: LiveInsightsPanelProps) {
    const [searchQuery, setSearchQuery] = useState("");
    const [filterMode, setFilterMode] = useState<"all" | "section">("all");

    const d = insightData?.data;

    const cards = useMemo<InsightCardItem[]>(() => {
        if (!d) return [];
        const list: InsightCardItem[] = [];

        // 1. Scope & Completion Overview
        if (d.sow || d.records) {
            const pct = Number(d.sow?.completionPct ?? 0);
            const totalRecords = Number(d.records?.total ?? 0);
            const completedTasks = d.sow?.completedCount ?? d.sow?.completed;
            const totalTasks = d.sow?.totalCount ?? d.sow?.total;
            const text = totalTasks
                ? `Overall inspection scope completion achieved ${pct}% (${completedTasks} of ${totalTasks} tasks completed, ${totalRecords} total inspection records logged).`
                : `Overall inspection scope completion achieved ${pct}%, with ${totalRecords} total inspection records logged.`;

            list.push({
                id: "scope",
                title: "Scope Completion",
                category: "Overview",
                badge: `${pct}%`,
                accent: pct >= 90 ? "emerald" : pct >= 60 ? "blue" : "amber",
                prioritySections: ["intro", "incomplete", "gvi"],
                summaryText: text,
                summaryHtml: `<p>${text}</p>`,
                content: (
                    <div className="flex items-center gap-3">
                        <svg className="w-11 h-11 shrink-0 -rotate-90" viewBox="0 0 36 36">
                            <circle cx="18" cy="18" r="15.5" fill="none" className="stroke-slate-200 dark:stroke-slate-700" strokeWidth="3.5" />
                            <circle
                                cx="18"
                                cy="18"
                                r="15.5"
                                fill="none"
                                className={pct >= 90 ? "stroke-emerald-500" : pct >= 60 ? "stroke-blue-500" : "stroke-amber-500"}
                                strokeWidth="3.5"
                                strokeDasharray={`${Math.min(100, Math.max(0, pct)) * 0.974} 97.4`}
                                strokeLinecap="round"
                            />
                        </svg>
                        <div className="min-w-0">
                            <div className="text-lg font-bold leading-tight tabular-nums text-slate-800 dark:text-slate-100">{pct}%</div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                {totalTasks ? `${completedTasks} / ${totalTasks} tasks · ` : ""}
                                {totalRecords} records
                            </div>
                        </div>
                    </div>
                ),
            });
        }

        // 2. CP Survey Summary
        if (d.cp && (d.cp.totalCount > 0 || d.cp.minVal !== undefined || d.cp.maxVal !== undefined)) {
            const minV = d.cp.minVal ?? "N/A";
            const maxV = d.cp.maxVal ?? "N/A";
            const count = d.cp.totalCount ?? 0;
            const primary = d.cp.primaryCount;
            const additional = d.cp.additionalCount;
            const text = `Measured CP potentials ranged from ${minV} mV to ${maxV} mV vs Ag/AgCl across ${count} reading(s)${primary !== undefined && additional !== undefined ? ` (${primary} primary, ${additional} additional)` : ""}.`;

            list.push({
                id: "cp",
                title: "CP Survey Summary",
                category: "Corrosion",
                badge: `${count} readings`,
                accent: "blue",
                prioritySections: ["cp", "anode_gen", "anode_sel"],
                summaryText: text,
                summaryHtml: `<p>${text}</p>`,
                content: (
                    <div className="grid grid-cols-2 gap-2">
                        <div className="bg-white dark:bg-slate-900 p-2 rounded-lg border border-slate-200/70 dark:border-slate-800 text-center">
                            <p className="text-[10px] text-slate-500 uppercase font-medium">Min mV</p>
                            <p className="text-sm font-bold text-blue-600 dark:text-blue-400 tabular-nums">{minV}</p>
                        </div>
                        <div className="bg-white dark:bg-slate-900 p-2 rounded-lg border border-slate-200/70 dark:border-slate-800 text-center">
                            <p className="text-[10px] text-slate-500 uppercase font-medium">Max mV</p>
                            <p className="text-sm font-bold text-blue-600 dark:text-blue-400 tabular-nums">{maxV}</p>
                        </div>
                    </div>
                ),
            });
        }

        // 3. FMD Findings
        if (d.fmd?.conditions) {
            const flooded = Number(d.fmd.conditions.flooded ?? 0);
            const dry = Number(d.fmd.conditions.dry ?? 0);
            const inconclusive = Number(d.fmd.conditions.inconclusive ?? 0);
            const total = flooded + dry + inconclusive;
            if (total > 0) {
                const text = `Flooded Member Detection (FMD) inspected ${total} member(s): ${dry} Dry, ${flooded} Flooded, and ${inconclusive} Inconclusive.`;
                list.push({
                    id: "fmd",
                    title: "FMD Findings",
                    category: "Integrity",
                    badge: `${total} members`,
                    accent: flooded > 0 ? "rose" : "emerald",
                    prioritySections: ["fmd", "gvi"],
                    summaryText: text,
                    summaryHtml: `<p>${text}</p>`,
                    content: (
                        <div className="space-y-1 text-xs">
                            <div className="flex justify-between">
                                <span className="text-slate-600 dark:text-slate-400">Flooded</span>
                                <span className="font-bold text-rose-600 dark:text-rose-400 tabular-nums">{flooded}</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-slate-600 dark:text-slate-400">Dry</span>
                                <span className="font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">{dry}</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-slate-600 dark:text-slate-400">Inconclusive</span>
                                <span className="font-semibold text-slate-500 tabular-nums">{inconclusive}</span>
                            </div>
                        </div>
                    ),
                });
            }
        }

        // 4. Anomalies & Findings Summary (dynamic actual priority names)
        if (d.anomalies && (Number(d.anomalies.total ?? 0) > 0 || (Array.isArray(d.anomalies.items) && d.anomalies.items.length > 0))) {
            const items: any[] = Array.isArray(d.anomalies.items)
                ? d.anomalies.items
                : Array.isArray(d.anomalies.list)
                ? d.anomalies.list
                : Array.isArray(d.anomalies.records)
                ? d.anomalies.records
                : [];
            const total = Number(d.anomalies.total ?? items.length);

            // Build dynamic map preserving actual priority names from records
            const priorityMap = new Map<string, number>();

            if (items.length > 0) {
                items.forEach((item: any) => {
                    const raw =
                        item?.priority ??
                        item?.priority_name ??
                        item?.priorityName ??
                        item?.priority_code ??
                        item?.priorityCode ??
                        item?.severity ??
                        item?.rating;
                    const label = raw !== undefined && raw !== null && String(raw).trim() !== ""
                        ? String(raw).trim()
                        : "Unspecified";
                    priorityMap.set(label, (priorityMap.get(label) || 0) + 1);
                });
            } else {
                const byPriority = d.anomalies.byPriority || d.anomalies.priority || {};
                Object.entries(byPriority).forEach(([k, v]) => {
                    const count = Number(v ?? 0);
                    if (k && count > 0) {
                        priorityMap.set(String(k).trim(), count);
                    }
                });
            }

            // Include Findings (e.g. P4 / Observations) if provided separately
            const findingsTotal = Number(d.findings?.total ?? 0);
            if (findingsTotal > 0 && !Array.from(priorityMap.keys()).some((k) => /p4|finding|obs/i.test(k))) {
                priorityMap.set("Findings (P4)", findingsTotal);
            }

            const priorityEntries = Array.from(priorityMap.entries()).sort((a, b) =>
                a[0].localeCompare(b[0], undefined, { numeric: true, sensitivity: "base" })
            );

            const hasCritical = priorityEntries.some(([k, v]) => v > 0 && /^(p1|1|critical|high|a)$/i.test(k));
            const hasMedium = priorityEntries.some(([k, v]) => v > 0 && /^(p2|2|medium|moderate|b)$/i.test(k));

            const getPriorityColorClass = (label: string) => {
                const l = label.toLowerCase();
                if (/^(p1|1)\b|critical|high|urgent/.test(l)) return "text-rose-600 dark:text-rose-400";
                if (/^(p2|2)\b|medium|moderate|major/.test(l)) return "text-amber-600 dark:text-amber-400";
                if (/^(p3|3)\b|low|minor/.test(l)) return "text-yellow-600 dark:text-yellow-400";
                if (/^(p4|4)\b|finding|obs|info|note/.test(l)) return "text-blue-600 dark:text-blue-400";
                return "text-slate-600 dark:text-slate-300";
            };

            const openCount = d.anomalies.open ?? d.anomalies.openCount;
            const rectCount = d.anomalies.rectified;
            const breakdownText = priorityEntries.map(([k, v]) => `${k}: ${v}`).join(", ");
            const text = `A total of ${total} anomaly(ies) were recorded during the campaign${breakdownText ? ` (${breakdownText})` : ""}${openCount !== undefined ? `, with ${openCount} open` : ""}${rectCount !== undefined ? ` and ${rectCount} rectified` : ""}.`;

            list.push({
                id: "anomalies",
                title: "Anomalies Summary",
                category: "Findings",
                badge: `${total} total`,
                accent: hasCritical ? "rose" : hasMedium ? "amber" : "slate",
                prioritySections: ["anomaly_finding", "gvi", "intro"],
                summaryText: text,
                summaryHtml: `<p>${text}</p>`,
                content: (
                    <div className="space-y-2">
                        {priorityEntries.length > 0 ? (
                            <div className="grid grid-cols-2 gap-1.5">
                                {priorityEntries.map(([label, count]) => (
                                    <div
                                        key={label}
                                        className="flex items-center justify-between gap-2 bg-white dark:bg-slate-900 px-2.5 py-1.5 rounded-lg border border-slate-200/70 dark:border-slate-800"
                                        title={label}
                                    >
                                        <span className={`text-[11px] font-semibold truncate ${getPriorityColorClass(label)}`}>
                                            {label}
                                        </span>
                                        <span className="text-sm font-bold tabular-nums shrink-0 text-slate-800 dark:text-slate-100">
                                            {count}
                                        </span>
                                    </div>
                                ))}
                            </div>
                        ) : (
                            <p className="text-[11px] text-slate-500 italic px-1">
                                No priority breakdown available.
                            </p>
                        )}
                        {(openCount !== undefined || rectCount !== undefined) && (
                            <div className="flex items-center justify-between text-[11px] px-1 text-slate-500">
                                <span>Open: <strong className="text-rose-600 dark:text-rose-400 tabular-nums">{openCount ?? 0}</strong></span>
                                <span>Rectified: <strong className="text-emerald-600 dark:text-emerald-400 tabular-nums">{rectCount ?? 0}</strong></span>
                            </div>
                        )}
                    </div>
                ),
            });
        }

        // 5. Anode Inspection / Depletion
        const anodeData = d.anode || d.anodes || d.anodeDepletion;
        const depletionBuckets = anodeData?.depletionBuckets || anodeData?.buckets || d.anodeDepletionBuckets;
        const anodeCount = anodeData?.totalCount ?? anodeData?.total ?? anodeData?.inspectedCount;
        if (anodeData && (anodeCount > 0 || (depletionBuckets && Object.keys(depletionBuckets).length > 0))) {
            const b0 = depletionBuckets?.["0-25%"] ?? 0;
            const b1 = depletionBuckets?.["26-50%"] ?? 0;
            const b2 = depletionBuckets?.["50-75%"] ?? 0;
            const b3 = depletionBuckets?.["76-100%"] ?? 0;
            const text = `Anode inspection covered ${anodeCount || b0 + b1 + b2 + b3} anode(s). Depletion distribution: ${b0} (0–25%), ${b1} (26–50%), ${b2} (50–75%), and ${b3} (76–100%).`;

            list.push({
                id: "anodes",
                title: "Anode Depletion",
                category: "Corrosion",
                badge: `${anodeCount || b0 + b1 + b2 + b3} anodes`,
                accent: b3 > 0 ? "amber" : "indigo",
                prioritySections: ["anode_gen", "anode_sel", "anode_maint", "cp"],
                summaryText: text,
                summaryHtml: `<p>${text}</p>`,
                content: (
                    <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                        <div className="flex justify-between px-2 py-1 rounded bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800">
                            <span className="text-slate-500">0–25%</span>
                            <span className="font-bold text-emerald-600 tabular-nums">{b0}</span>
                        </div>
                        <div className="flex justify-between px-2 py-1 rounded bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800">
                            <span className="text-slate-500">26–50%</span>
                            <span className="font-bold text-blue-600 tabular-nums">{b1}</span>
                        </div>
                        <div className="flex justify-between px-2 py-1 rounded bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800">
                            <span className="text-slate-500">50–75%</span>
                            <span className="font-bold text-amber-600 tabular-nums">{b2}</span>
                        </div>
                        <div className="flex justify-between px-2 py-1 rounded bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800">
                            <span className="text-slate-500">76–100%</span>
                            <span className="font-bold text-rose-600 tabular-nums">{b3}</span>
                        </div>
                    </div>
                ),
            });
        }

        // 6. Anode Maintenance / Replacement
        if (Array.isArray(d.anodeMaintenance?.prePostComparison) && d.anodeMaintenance.prePostComparison.length > 0) {
            const count = d.anodeMaintenance.prePostComparison.length;
            const text = `${count} sacrificial anode(s) underwent maintenance/replacement during this campaign, with pre- and post-replacement CP and depletion readings verified.`;
            list.push({
                id: "anode_maint",
                title: "Anode Maintenance",
                category: "Corrosion",
                badge: `${count} replaced`,
                accent: "amber",
                prioritySections: ["anode_maint", "anode_gen", "cp"],
                summaryText: text,
                summaryHtml: `<p>${text}</p>`,
                content: (
                    <div className="text-xs text-slate-600 dark:text-slate-300">
                        <strong>{count}</strong> anode(s) replaced with recorded pre/post verification readings.
                    </div>
                ),
            });
        }

        // 7. Marine Growth (MGI)
        if (Array.isArray(d.mgi_items) && d.mgi_items.length > 0) {
            const thicknesses = d.mgi_items
                .map((m: any) => parseFloat(String(m.thickness)))
                .filter((n: number) => !isNaN(n) && n >= 0);
            const avg = thicknesses.length ? (thicknesses.reduce((a: number, b: number) => a + b, 0) / thicknesses.length).toFixed(1) : "N/A";
            const max = thicknesses.length ? Math.max(...thicknesses).toFixed(1) : "N/A";
            const text = `Marine Growth Inspection (MGI) recorded ${d.mgi_items.length} reading(s), with an average thickness of ${avg} mm and maximum of ${max} mm.`;

            list.push({
                id: "mgi",
                title: "Marine Growth (MGI)",
                category: "Surveys",
                badge: `${d.mgi_items.length} readings`,
                accent: "emerald",
                prioritySections: ["mgi", "gvi"],
                summaryText: text,
                summaryHtml: `<p>${text}</p>`,
                content: (
                    <div className="grid grid-cols-2 gap-2 text-center">
                        <div className="bg-white dark:bg-slate-900 p-2 rounded-lg border border-slate-200/70 dark:border-slate-800">
                            <p className="text-[10px] text-slate-500 uppercase">Avg mm</p>
                            <p className="text-sm font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">{avg}</p>
                        </div>
                        <div className="bg-white dark:bg-slate-900 p-2 rounded-lg border border-slate-200/70 dark:border-slate-800">
                            <p className="text-[10px] text-slate-500 uppercase">Max mm</p>
                            <p className="text-sm font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">{max}</p>
                        </div>
                    </div>
                ),
            });
        }

        // 8. Incomplete & Outstanding Scope
        const incompleteCount = Array.isArray(d.incomplete_records) ? d.incomplete_records.length : 0;
        const outstandingCount = Array.isArray(d.outstanding_tasks) ? d.outstanding_tasks.length : 0;
        if (incompleteCount > 0 || outstandingCount > 0) {
            const text = `Outstanding/incomplete scope summary: ${incompleteCount} incomplete inspection record(s) and ${outstandingCount} outstanding task(s) remain pending follow-up.`;
            list.push({
                id: "incomplete",
                title: "Incomplete Scope",
                category: "Scope",
                badge: `${incompleteCount + outstandingCount} pending`,
                accent: "amber",
                prioritySections: ["incomplete", "intro"],
                summaryText: text,
                summaryHtml: `<p>${text}</p>`,
                content: (
                    <div className="space-y-1 text-xs">
                        <div className="flex justify-between">
                            <span className="text-slate-600 dark:text-slate-400">Incomplete records</span>
                            <span className="font-bold text-amber-600 tabular-nums">{incompleteCount}</span>
                        </div>
                        <div className="flex justify-between">
                            <span className="text-slate-600 dark:text-slate-400">Outstanding tasks</span>
                            <span className="font-bold text-slate-700 dark:text-slate-300 tabular-nums">{outstandingCount}</span>
                        </div>
                    </div>
                ),
            });
        }

        // 9. Inspection Record Breakdown by Type (Dynamic!)
        const byType = d.records?.byType || d.byType;
        if (byType && typeof byType === "object" && Object.keys(byType).length > 0) {
            const entries = Object.entries(byType)
                .map(([k, v]) => [k, Number(v)] as [string, number])
                .filter(([, v]) => v > 0)
                .sort((a, b) => b[1] - a[1]);
            if (entries.length > 0) {
                const topText = entries
                    .slice(0, 6)
                    .map(([k, v]) => `${k}: ${v}`)
                    .join(", ");
                const htmlItems = entries
                    .slice(0, 8)
                    .map(([k, v]) => `<li><strong>${k}</strong>: ${v} record(s)</li>`)
                    .join("");
                list.push({
                    id: "by_type",
                    title: "Records by Task Type",
                    category: "Records",
                    badge: `${entries.length} types`,
                    accent: "slate",
                    prioritySections: ["intro", "gvi"],
                    summaryText: `Inspection records breakdown — ${topText}.`,
                    summaryHtml: `<ul>${htmlItems}</ul>`,
                    content: (
                        <div className="space-y-1 max-h-36 overflow-y-auto pr-1 text-xs">
                            {entries.slice(0, 10).map(([type, count]) => (
                                <div key={type} className="flex items-center justify-between gap-2">
                                    <span className="text-slate-600 dark:text-slate-400 truncate">{type}</span>
                                    <Badge variant="secondary" className="text-[10px] font-mono px-1.5 py-0 h-4 shrink-0">
                                        {count}
                                    </Badge>
                                </div>
                            ))}
                        </div>
                    ),
                });
            }
        }

        // 10. Pipeline Summary (when pipeline structure)
        if (d.pipeline?.isPipeline) {
            const p = d.pipeline;
            const pct = Number(p.completionPct ?? 0).toFixed(1);
            const text = `Pipeline ${p.pipelineName} (${p.pipelineCode}): ${Number(p.netCompletedLengthKm ?? 0).toFixed(3)} km of ${Number(p.totalLength ?? 0).toFixed(3)} km completed (${pct}%). Free spans recorded: ${p.totalSpanCount ?? 0}; burial segments: ${p.totalBurialCount ?? 0}.`;
            list.push({
                id: "pipeline",
                title: "Pipeline Summary",
                category: "Pipeline",
                badge: `${pct}%`,
                accent: "blue",
                prioritySections: ["intro", "gvi", "scour", "seabed"],
                summaryText: text,
                summaryHtml: `<p>${text}</p>`,
                content: (
                    <div className="space-y-1 text-xs">
                        <div className="flex justify-between">
                            <span className="text-slate-500">Length Completed</span>
                            <span className="font-bold tabular-nums">{Number(p.netCompletedLengthKm ?? 0).toFixed(2)} / {Number(p.totalLength ?? 0).toFixed(2)} km</span>
                        </div>
                        <div className="flex justify-between">
                            <span className="text-slate-500">Free Spans / Burial</span>
                            <span className="font-semibold tabular-nums">{p.totalSpanCount ?? 0} / {p.totalBurialCount ?? 0}</span>
                        </div>
                    </div>
                ),
            });
        }

        return list;
    }, [d]);

    const visibleCards = useMemo(() => {
        return cards
            .filter((card) => {
                if (filterMode === "section" && !card.prioritySections.includes(activeSectionId)) {
                    return false;
                }
                if (searchQuery.trim()) {
                    const q = searchQuery.toLowerCase();
                    return (
                        card.title.toLowerCase().includes(q) ||
                        card.category.toLowerCase().includes(q) ||
                        card.summaryText.toLowerCase().includes(q)
                    );
                }
                return true;
            })
            .sort((a, b) => {
                const aMatch = a.prioritySections.includes(activeSectionId) ? 0 : 1;
                const bMatch = b.prioritySections.includes(activeSectionId) ? 0 : 1;
                return aMatch - bMatch;
            });
    }, [cards, filterMode, activeSectionId, searchQuery]);

    const projectChips = useMemo(() => {
        const chips: { label: string; value: string }[] = [];
        if (projectContext.platform) chips.push({ label: "Platform", value: projectContext.platform });
        if (projectContext.fieldName && projectContext.fieldName !== "N/A") chips.push({ label: "Field", value: projectContext.fieldName });
        if (projectContext.vessel && projectContext.vessel !== "NONE") chips.push({ label: "Vessel", value: projectContext.vessel });
        if (projectContext.reportNo) chips.push({ label: "Report No", value: projectContext.reportNo });
        if (projectContext.startDate && projectContext.startDate !== "N/A") chips.push({ label: "Start Date", value: projectContext.startDate });
        if (projectContext.endDate && projectContext.endDate !== "N/A") chips.push({ label: "End Date", value: projectContext.endDate });
        return chips;
    }, [projectContext]);

    return (
        <div className="flex flex-col h-full">
            {/* Panel Header */}
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50/70 dark:bg-slate-900/70 shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                    <div className="p-1.5 rounded-lg bg-blue-600/10 text-blue-600 dark:text-blue-400">
                        <Sparkles className="h-3.5 w-3.5" />
                    </div>
                    <div className="min-w-0">
                        <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-100 truncate">
                            Live Insights
                        </h2>
                        <p className="text-[10px] text-slate-500 truncate">
                            {cards.length} task card(s) ready
                        </p>
                    </div>
                </div>
                <Button variant="ghost" size="icon" onClick={onClose} className="h-7 w-7 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200">
                    <ChevronRight className="h-4 w-4" />
                </Button>
            </div>

            {/* Search & Filter */}
            <div className="p-3 border-b border-slate-200/80 dark:border-slate-800 space-y-2 shrink-0 bg-white dark:bg-slate-950/40">
                <div className="relative">
                    <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <Input
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Filter insights..."
                        className="h-8 pl-8 text-xs"
                    />
                </div>
                <div className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800/80 text-[11px] font-medium">
                    <button
                        type="button"
                        onClick={() => setFilterMode("all")}
                        className={`py-1 rounded-md transition ${
                            filterMode === "all"
                                ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs"
                                : "text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                        }`}
                    >
                        All ({cards.length})
                    </button>
                    <button
                        type="button"
                        onClick={() => setFilterMode("section")}
                        className={`py-1 rounded-md transition ${
                            filterMode === "section"
                                ? "bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-2xs"
                                : "text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                        }`}
                    >
                        For Section
                    </button>
                </div>
            </div>

            {/* Scrollable Insight Cards */}
            <ScrollArea className="flex-1">
                <div className="p-3 space-y-3">
                    {isLoading ? (
                        <div className="flex flex-col items-center justify-center h-40 space-y-2.5">
                            <RefreshCw className="h-5 w-5 animate-spin text-blue-500" />
                            <p className="text-xs text-slate-500">Aggregating inspection data...</p>
                        </div>
                    ) : !d ? (
                        <div className="text-center py-10 px-4">
                            <ClipboardList className="h-8 w-8 text-slate-300 dark:text-slate-700 mx-auto mb-2" />
                            <p className="text-xs text-slate-500">No live data found for this context yet.</p>
                        </div>
                    ) : (
                        <>
                            {visibleCards.length === 0 ? (
                                <div className="text-center py-6 px-3 rounded-xl border border-dashed border-slate-200 dark:border-slate-800">
                                    <p className="text-xs text-slate-500">No insights match this filter.</p>
                                    {filterMode === "section" && (
                                        <button
                                            type="button"
                                            onClick={() => setFilterMode("all")}
                                            className="text-xs text-blue-600 hover:underline mt-1 font-medium"
                                        >
                                            Show all {cards.length} insights
                                        </button>
                                    )}
                                </div>
                            ) : (
                                visibleCards.map((card) => (
                                    <div
                                        key={card.id}
                                        className={`rounded-xl border p-3 space-y-2.5 transition ${ACCENT_STYLES[card.accent]}`}
                                    >
                                        <div className="flex items-center justify-between gap-2">
                                            <div className="min-w-0">
                                                <div className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                                                    {card.title}
                                                </div>
                                                <div className="text-[10px] text-slate-500 uppercase tracking-wider font-medium">
                                                    {card.category}
                                                    {card.prioritySections.includes(activeSectionId) && (
                                                        <span className="ml-1.5 text-blue-600 dark:text-blue-400">· Relevant</span>
                                                    )}
                                                </div>
                                            </div>
                                            {card.badge && (
                                                <Badge variant="secondary" className="text-[10px] font-semibold px-1.5 py-0 h-5 bg-white/80 dark:bg-slate-900/80 shrink-0">
                                                    {card.badge}
                                                </Badge>
                                            )}
                                        </div>

                                        {card.content}

                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            className="w-full h-7 text-[11px] font-medium gap-1.5 bg-white/90 dark:bg-slate-900/90 hover:border-blue-400 hover:text-blue-600 dark:hover:text-blue-400"
                                            onClick={() => onInsertText(card.summaryHtml, card.title)}
                                        >
                                            <Plus className="h-3 w-3" />
                                            Insert into {activeSectionTitle ? activeSectionTitle.split(" ")[0] : "section"}
                                        </Button>
                                    </div>
                                ))
                            )}

                            {/* Quick Project Chips */}
                            {projectChips.length > 0 && (
                                <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900/50 p-3 space-y-2">
                                    <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-200">
                                        <Tag className="h-3 w-3 text-blue-500" />
                                        Quick Project Tags
                                    </div>
                                    <div className="flex flex-wrap gap-1.5">
                                        {projectChips.map((chip) => (
                                            <button
                                                key={chip.label}
                                                type="button"
                                                title={`Click to insert ${chip.label}: ${chip.value}`}
                                                onClick={() => onInsertText(`<strong>${chip.value}</strong>`, chip.label)}
                                                className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border border-blue-200/70 dark:border-blue-800/60 hover:bg-blue-100 dark:hover:bg-blue-900/50 transition"
                                            >
                                                {chip.value}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </>
                    )}
                </div>
            </ScrollArea>
        </div>
    );
}
