"use client";
import { useMemo } from "react";
import useSWR from "swr";
import { fetcher } from "@/utils/utils";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis, Pie, PieChart, Cell, LabelList } from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ChartConfig, ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";

const PRIORITY_COLORS: Record<string, string> = {
    P1: "#ef4444",
    "PRIORITY 1": "#ef4444",
    ANOMALOUS: "#dc2626",
    P2: "#f97316",
    "PRIORITY 2": "#f97316",
    P3: "#eab308",
    "PRIORITY 3": "#eab308",
    P4: "#3b82f6",
    "PRIORITY 4": "#3b82f6",
    OBSERVATION: "#3b82f6",
    P5: "#6b7280",
};
const PIE_COLORS = ["#10b981", "#ef4444"];

interface AnomalyData {
    total: number; rectified: number; open: number;
    byPriority: Record<string, number>;
    byDefectType: Record<string, number>;
}

const priorityConfig: ChartConfig = {
    P1: { label: "P1 - Critical", color: "#ef4444" },
    P2: { label: "P2 - High", color: "#f97316" },
    P3: { label: "P3 - Medium", color: "#eab308" },
    P4: { label: "P4 - Low", color: "#3b82f6" },
    P5: { label: "P5 - Info", color: "#6b7280" },
};

const statusConfig: ChartConfig = {
    open: { label: "Open", color: "#ef4444" },
    rectified: { label: "Rectified", color: "#10b981" },
};

export function AnomalyBreakdownChart({ data, findings }: { data: AnomalyData; findings?: { total: number; byPriority: Record<string, number> } }) {
    const { data: priorityLibData } = useSWR("/api/library/AMLY_TYP", fetcher, {
        revalidateOnFocus: false,
        dedupingInterval: 60000,
    });
    const { data: priorityColorsData } = useSWR("/api/library/combo/ANMLYCLR", fetcher, {
        revalidateOnFocus: false,
        dedupingInterval: 60000,
    });

    const { activePriorityMap, colorMap } = useMemo(() => {
        const active = new Map<string, string>();
        const idToDesc = new Map<string, string>();
        if (Array.isArray(priorityLibData?.data)) {
            priorityLibData.data.forEach((item: any) => {
                const desc = String(item.lib_desc || "").trim();
                const lid = String(item.lib_id || "").trim();
                if (desc) {
                    active.set(desc.toUpperCase(), desc);
                    if (lid) idToDesc.set(lid.toUpperCase(), desc.toUpperCase());
                }
            });
        }
        const toCssColor = (raw: string): string => {
            const v = raw.trim();
            if (!v) return "";
            if (/^\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}$/.test(v)) return `rgb(${v})`;
            if (/^[0-9A-Fa-f]{6}$/.test(v) || /^[0-9A-Fa-f]{3}$/.test(v)) return `#${v}`;
            return v;
        };
        const colors: Record<string, string> = {};
        if (Array.isArray(priorityColorsData?.data)) {
            priorityColorsData.data.forEach((item: any) => {
                if (item.lib_delete === 1 || item.lib_delete === "1") return;
                const key = String(item.code_1 || "").trim().toUpperCase();
                const cssColor = toCssColor(String(item.code_2 || ""));
                if (key && cssColor) {
                    colors[key] = cssColor;
                    const mappedDesc = idToDesc.get(key);
                    if (mappedDesc) colors[mappedDesc] = cssColor;
                }
            });
        }
        return { activePriorityMap: active, colorMap: colors };
    }, [priorityLibData, priorityColorsData]);

    const priorityData = useMemo(() => {
        const entries = Object.entries(data.byPriority || {}).filter(([k]) => {
            if (activePriorityMap.size === 0) return true;
            return activePriorityMap.has(k.trim().toUpperCase());
        });
        return entries
            .sort((a, b) => a[0].localeCompare(b[0]))
            .map(([k, v]) => {
                const upper = k.trim().toUpperCase();
                return {
                    priority: activePriorityMap.get(upper) || k,
                    count: v,
                    fill: colorMap[upper] || PRIORITY_COLORS[upper] || "#6b7280",
                };
            });
    }, [data.byPriority, activePriorityMap, colorMap]);

    const yAxisWidth = Math.min(140, Math.max(75, ...priorityData.map(p => p.priority.length * 7.2)));
    const statusData = [{ name: "Open", value: data.open, fill: "#ef4444" }, { name: "Rectified", value: data.rectified, fill: "#10b981" }].filter(d => d.value > 0);
    const defectData = Object.entries(data.byDefectType).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => ({ type: k, count: v }));

    return (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Priority Bar Chart */}
            <Card className="rounded-2xl border-slate-200 dark:border-slate-800 shadow-lg">
                <CardHeader className="pb-2">
                    <CardTitle className="text-xs font-black uppercase tracking-wider text-slate-600 dark:text-slate-400">By Priority</CardTitle>
                </CardHeader>
                <CardContent>
                    {priorityData.length > 0 ? (
                        <ChartContainer config={priorityConfig} className="h-[200px] w-full">
                            <BarChart data={priorityData} layout="vertical" margin={{ left: 4, right: 28 }}>
                                <CartesianGrid horizontal={false} strokeDasharray="3 3" stroke="rgba(100,116,139,0.15)" />
                                <XAxis type="number" tickLine={false} axisLine={false} />
                                <YAxis
                                    dataKey="priority"
                                    type="category"
                                    tickLine={false}
                                    axisLine={false}
                                    width={yAxisWidth}
                                    interval={0}
                                    tick={{ fontSize: 10, fontWeight: 700 }}
                                />
                                <ChartTooltip content={<ChartTooltipContent />} />
                                <Bar dataKey="count" radius={[0, 6, 6, 0]}>
                                    {priorityData.map((e, i) => <Cell key={i} fill={e.fill} />)}
                                    <LabelList dataKey="count" position="right" className="fill-slate-700 dark:fill-slate-200 text-[10px] font-black" />
                                </Bar>
                            </BarChart>
                        </ChartContainer>
                    ) : <div className="h-[200px] flex items-center justify-center text-slate-400 text-xs font-bold">No anomalies</div>}
                </CardContent>
            </Card>

            {/* Open vs Rectified Donut */}
            <Card className="rounded-2xl border-slate-200 dark:border-slate-800 shadow-lg">
                <CardHeader className="pb-2">
                    <CardTitle className="text-xs font-black uppercase tracking-wider text-slate-600 dark:text-slate-400">Open vs Rectified</CardTitle>
                </CardHeader>
                <CardContent>
                    {statusData.length > 0 ? (
                        <ChartContainer config={statusConfig} className="h-[200px] w-full mx-auto aspect-square max-w-[200px]">
                            <PieChart>
                                <ChartTooltip content={<ChartTooltipContent hideLabel />} />
                                <Pie data={statusData} dataKey="value" nameKey="name" innerRadius={50} strokeWidth={3}>
                                    {statusData.map((e, i) => <Cell key={i} fill={e.fill} />)}
                                </Pie>
                                <text x="50%" y="45%" textAnchor="middle" className="fill-foreground text-2xl font-black">{data.total}</text>
                                <text x="50%" y="58%" textAnchor="middle" className="fill-muted-foreground text-[10px] font-bold uppercase">Total</text>
                            </PieChart>
                        </ChartContainer>
                    ) : <div className="h-[200px] flex items-center justify-center text-slate-400 text-xs font-bold">No data</div>}
                </CardContent>
            </Card>

            {/* Defect Type Bar */}
            <Card className="rounded-2xl border-slate-200 dark:border-slate-800 shadow-lg">
                <CardHeader className="pb-2">
                    <CardTitle className="text-xs font-black uppercase tracking-wider text-slate-600 dark:text-slate-400">By Defect Type</CardTitle>
                </CardHeader>
                <CardContent>
                    {defectData.length > 0 ? (
                        <div className="space-y-2 h-[200px] overflow-y-auto pr-1">
                            {defectData.map((d, i) => {
                                const maxV = defectData[0].count;
                                const pct = maxV > 0 ? (d.count / maxV) * 100 : 0;
                                return (
                                    <div key={d.type} className="flex items-center gap-2">
                                        <span className="text-[9px] font-bold text-slate-500 dark:text-slate-400 w-20 truncate text-right">{d.type}</span>
                                        <div className="flex-1 h-5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                                            <div className="h-full rounded-full bg-gradient-to-r from-orange-500 to-red-500 transition-all duration-700" style={{ width: `${pct}%` }} />
                                        </div>
                                        <span className="text-[10px] font-black text-slate-700 dark:text-white w-6 text-right">{d.count}</span>
                                    </div>
                                );
                            })}
                        </div>
                    ) : <div className="h-[200px] flex items-center justify-center text-slate-400 text-xs font-bold">No defect data</div>}
                </CardContent>
            </Card>
        </div>
    );
}
