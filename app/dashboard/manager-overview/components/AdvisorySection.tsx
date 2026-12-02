"use client";
import { AlertTriangle, Shield, Zap, Gauge, TrendingUp, Clock, ArrowRight, CheckCircle2, AlertCircle } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

interface Predictions {
    corrosion_risk: { structure: string; score: number; level: string; factors: any }[];
    anode_life: { structure: string; current_depletion: number; rate_per_year: number; estimated_years_remaining: number; alert: boolean }[];
    cp_forecast: { structure: string; current_avg: number; trend_per_year: number; direction: string; years_to_threshold: number; alert: boolean }[];
    anomaly_recurrence: { structure: string; campaigns_with_anomalies: number; total_campaigns: number; latest_anomaly_count: number; trend: string; chronic: boolean }[];
    inspection_priority: { structure: string; urgency_score: number; classification: string; years_since_last: number; last_inspection: string }[];
    integrity_scores: { structure: string; score: number; grade: string; sow_completion: number }[];
}

const RISK_COLORS: Record<string, { bg: string; border: string; text: string; icon: string }> = {
    CRITICAL: { bg: "bg-red-50 dark:bg-red-500/10", border: "border-red-200 dark:border-red-500/30", text: "text-red-700 dark:text-red-400", icon: "text-red-500" },
    HIGH: { bg: "bg-orange-50 dark:bg-orange-500/10", border: "border-orange-200 dark:border-orange-500/30", text: "text-orange-700 dark:text-orange-400", icon: "text-orange-500" },
    MODERATE: { bg: "bg-amber-50 dark:bg-amber-500/10", border: "border-amber-200 dark:border-amber-500/30", text: "text-amber-700 dark:text-amber-400", icon: "text-amber-500" },
    LOW: { bg: "bg-emerald-50 dark:bg-emerald-500/10", border: "border-emerald-200 dark:border-emerald-500/30", text: "text-emerald-700 dark:text-emerald-400", icon: "text-emerald-500" },
};

const GRADE_COLORS: Record<string, string> = { A: "text-emerald-500", B: "text-blue-500", C: "text-amber-500", D: "text-orange-500", F: "text-red-500" };
const PRIORITY_COLORS: Record<string, { bg: string; text: string }> = {
    "INSPECT FIRST": { bg: "bg-red-100 dark:bg-red-500/20", text: "text-red-700 dark:text-red-400" },
    "MONITOR": { bg: "bg-amber-100 dark:bg-amber-500/20", text: "text-amber-700 dark:text-amber-400" },
    "LOW PRIORITY": { bg: "bg-emerald-100 dark:bg-emerald-500/20", text: "text-emerald-700 dark:text-emerald-400" },
};

export function AdvisorySection({ predictions }: { predictions: any | null }) {
    const integrityScores = predictions?.integrity_scores || predictions?.component_health_scores || [];
    const wallThicknessForecast = predictions?.wall_thickness_forecast || [];
    const corrosionRisk = predictions?.corrosion_risk || [];
    const anodeLife = predictions?.anode_life || [];
    const cpForecast = predictions?.cp_forecast || [];
    const subseaFoundation = predictions?.subsea_foundation || [];
    const inspectionPriority = predictions?.inspection_priority || [];
    const anomalyRecurrence = predictions?.anomaly_recurrence || [];

    const hasAnyData =
        integrityScores.length > 0 ||
        wallThicknessForecast.length > 0 ||
        corrosionRisk.length > 0 ||
        anodeLife.length > 0 ||
        cpForecast.length > 0 ||
        subseaFoundation.length > 0 ||
        inspectionPriority.length > 0 ||
        anomalyRecurrence.length > 0;

    if (!predictions || !hasAnyData) return (
        <div className="flex items-center justify-center h-48 text-slate-400 text-xs font-bold">
            Insufficient data for predictions. Need at least 1 inspection campaign.
        </div>
    );

    return (
        <div className="space-y-6 animate-in fade-in duration-700">
            {/* Structural Integrity Scores */}
            {integrityScores.length > 0 && (
                <Card className="rounded-2xl border-slate-200 dark:border-slate-800 shadow-lg overflow-hidden">
                    <CardHeader className="pb-3 bg-gradient-to-r from-blue-50 dark:from-blue-500/5 to-transparent">
                        <CardTitle className="text-xs font-black uppercase tracking-wider text-slate-600 dark:text-slate-400 flex items-center gap-2">
                            <Shield className="w-4 h-4 text-blue-500" /> Structural Integrity Scores
                        </CardTitle>
                    </CardHeader>
                    <CardContent className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
                        {integrityScores.map((s: any, idx: number) => {
                            const scoreVal = s.overall_score ?? s.score ?? 0;
                            return (
                                <div key={`integrity-${s.structure}-${idx}`} className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 text-center transition-all hover:scale-[1.02]">
                                    <div className={cn("text-3xl font-black", GRADE_COLORS[s.grade] || "text-slate-500")}>{s.grade}</div>
                                    <div className="text-lg font-black text-slate-700 dark:text-white">{scoreVal}/100</div>
                                    <div className="text-[9px] font-bold text-slate-500 uppercase tracking-wider mt-1 truncate">{s.structure}</div>
                                    {s.sow_completion !== undefined && (
                                        <div className="text-[8px] text-slate-400 mt-0.5">SOW: {s.sow_completion}%</div>
                                    )}
                                </div>
                            );
                        })}
                    </CardContent>
                </Card>
            )}

            {/* Wall Thickness & RUL Forecast */}
            {wallThicknessForecast.length > 0 && (
                <Card className="rounded-2xl border-slate-200 dark:border-slate-800 shadow-lg overflow-hidden">
                    <CardHeader className="pb-3 bg-gradient-to-r from-indigo-50 dark:from-indigo-500/5 to-transparent">
                        <CardTitle className="text-xs font-black uppercase tracking-wider text-slate-600 dark:text-slate-400 flex items-center gap-2">
                            <TrendingUp className="w-4 h-4 text-indigo-500" /> Wall Thickness &amp; Remaining Useful Life (RUL)
                        </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-2">
                        {wallThicknessForecast.map((w: any, idx: number) => {
                            const isCrit = w.status === "CRITICAL";
                            const isWarn = w.status === "WARNING";
                            return (
                                <div key={`wt-${w.structure}-${idx}`} className={cn("flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl border",
                                    isCrit ? "bg-red-50 dark:bg-red-500/10 border-red-200 dark:border-red-500/30"
                                        : isWarn ? "bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30"
                                        : "bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700")}>
                                    <div>
                                        <div className="text-xs font-bold text-slate-800 dark:text-white">{w.structure}</div>
                                        <div className="text-[10px] text-slate-500 mt-0.5">
                                            Nominal: {w.nominal_thickness}mm · Current: {w.current_thickness}mm · Min Allow: {w.min_allowable_thickness}mm · Rate: {w.corrosion_rate_mm_yr} mm/yr
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-3">
                                        <div className="text-right">
                                            <div className={cn("text-lg font-black", isCrit ? "text-red-500" : isWarn ? "text-amber-500" : "text-emerald-500")}>
                                                {w.rul_years} yrs RUL
                                            </div>
                                            <div className="text-[9px] text-slate-400">Est. Limit Year: {w.predicted_failure_year}</div>
                                        </div>
                                        <span className={cn("text-[9px] font-black uppercase px-2 py-1 rounded-lg",
                                            isCrit ? "bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-400"
                                                : isWarn ? "bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-400"
                                                : "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-400")}>
                                            {w.status}
                                        </span>
                                    </div>
                                </div>
                            );
                        })}
                    </CardContent>
                </Card>
            )}

            {/* Corrosion Risk */}
            {corrosionRisk.length > 0 && (
                <Card className="rounded-2xl border-slate-200 dark:border-slate-800 shadow-lg overflow-hidden">
                    <CardHeader className="pb-3 bg-gradient-to-r from-red-50 dark:from-red-500/5 to-transparent">
                        <CardTitle className="text-xs font-black uppercase tracking-wider text-slate-600 dark:text-slate-400 flex items-center gap-2">
                            <AlertTriangle className="w-4 h-4 text-red-500" /> Corrosion Risk Assessment
                        </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-2">
                        {corrosionRisk.map((r, idx) => {
                            const colors = RISK_COLORS[r.level] || RISK_COLORS.LOW;
                            return (
                                <div key={`corrosion-${r.structure}-${idx}`} className={cn("flex items-center gap-4 p-3 rounded-xl border transition-all hover:scale-[1.005]", colors.bg, colors.border)}>
                                    <div className="flex-shrink-0 w-12 text-center">
                                        <div className={cn("text-xl font-black", colors.text)}>{r.score}</div>
                                        <div className="text-[8px] font-bold text-slate-400 uppercase">/100</div>
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <div className="text-sm font-bold text-slate-800 dark:text-white truncate">{r.structure}</div>
                                        <div className={cn("text-[9px] font-black uppercase tracking-wider", colors.text)}>{r.level} RISK</div>
                                    </div>
                                    <div className="flex-1 h-2.5 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                                        <div className={cn("h-full rounded-full transition-all duration-1000",
                                            r.level === "CRITICAL" ? "bg-red-500" : r.level === "HIGH" ? "bg-orange-500" : r.level === "MODERATE" ? "bg-amber-500" : "bg-emerald-500"
                                        )} style={{ width: `${r.score}%` }} />
                                    </div>
                                </div>
                            );
                        })}
                    </CardContent>
                </Card>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* Anode Life */}
                {anodeLife.length > 0 && (
                    <Card className="rounded-2xl border-slate-200 dark:border-slate-800 shadow-lg overflow-hidden">
                        <CardHeader className="pb-3 bg-gradient-to-r from-amber-50 dark:from-amber-500/5 to-transparent">
                            <CardTitle className="text-xs font-black uppercase tracking-wider text-slate-600 dark:text-slate-400 flex items-center gap-2">
                                <Zap className="w-4 h-4 text-amber-500" /> Anode Remaining Life
                            </CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-2">
                            {anodeLife.map((a: any, idx: number) => {
                                const yrsRem = a.years_remaining ?? a.estimated_years_remaining ?? 0;
                                const curDep = a.current_depletion_pct ?? a.current_depletion ?? 0;
                                const rateYr = a.depletion_rate_pct_yr ?? a.rate_per_year ?? 0;
                                return (
                                    <div key={`anode-${a.structure}-${idx}`} className={cn("p-3 rounded-xl border transition-all",
                                        a.alert ? "bg-red-50 dark:bg-red-500/10 border-red-200 dark:border-red-500/30" : "bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700")}>
                                        <div className="flex items-center justify-between mb-1">
                                            <span className="text-xs font-bold text-slate-800 dark:text-white truncate">{a.structure}</span>
                                            <span className={cn("text-lg font-black", a.alert ? "text-red-500" : "text-emerald-500")}>
                                                {yrsRem}y
                                            </span>
                                        </div>
                                        <div className="flex items-center gap-2 text-[10px] text-slate-500">
                                            <span>Depletion: {curDep}%</span>
                                            <span>·</span>
                                            <span>Rate: {rateYr}%/yr</span>
                                            {a.recommended_replacement_year && (
                                                <>
                                                    <span>·</span>
                                                    <span>Retrofit: {a.recommended_replacement_year}</span>
                                                </>
                                            )}
                                            {a.alert && <AlertCircle className="w-3 h-3 text-red-500 ml-auto" />}
                                        </div>
                                    </div>
                                );
                            })}
                        </CardContent>
                    </Card>
                )}

                {/* CP Forecast */}
                {cpForecast.length > 0 && (
                    <Card className="rounded-2xl border-slate-200 dark:border-slate-800 shadow-lg overflow-hidden">
                        <CardHeader className="pb-3 bg-gradient-to-r from-emerald-50 dark:from-emerald-500/5 to-transparent">
                            <CardTitle className="text-xs font-black uppercase tracking-wider text-slate-600 dark:text-slate-400 flex items-center gap-2">
                                <Gauge className="w-4 h-4 text-emerald-500" /> CP Protection Forecast
                            </CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-2">
                            {cpForecast.map((c: any, idx: number) => {
                                const avgMv = c.current_avg_mv ?? c.current_avg ?? "N/A";
                                const statusLabel = c.protection_status ?? c.direction ?? "OPTIMAL";
                                const isWarn = statusLabel === "UNDER_PROTECTED" || statusLabel === "MARGINAL" || statusLabel === "DEGRADING";
                                return (
                                    <div key={`cp-${c.structure}-${idx}`} className={cn("p-3 rounded-xl border transition-all",
                                        c.alert || statusLabel === "UNDER_PROTECTED" ? "bg-red-50 dark:bg-red-500/10 border-red-200 dark:border-red-500/30" : "bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700")}>
                                        <div className="flex items-center justify-between mb-1">
                                            <span className="text-xs font-bold text-slate-800 dark:text-white truncate">{c.structure}</span>
                                            <span className={cn("text-[10px] font-black px-2 py-0.5 rounded uppercase",
                                                isWarn ? "bg-red-100 dark:bg-red-500/20 text-red-600 dark:text-red-400" : "bg-emerald-100 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400"
                                            )}>{String(statusLabel).replace(/_/g, " ")}</span>
                                        </div>
                                        <div className="flex items-center gap-3 text-[10px] text-slate-500">
                                            <span>Current Avg: <strong className="text-slate-700 dark:text-slate-200">{avgMv} mV</strong></span>
                                            {c.underprotected_points_count !== undefined && (
                                                <span>Under-protected: {c.underprotected_points_count} pts ({c.underprotected_pct ?? 0}%)</span>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </CardContent>
                    </Card>
                )}
            </div>

            {/* Subsea & Foundation Risk Advisory */}
            {subseaFoundation.length > 0 && (
                <Card className="rounded-2xl border-slate-200 dark:border-slate-800 shadow-lg overflow-hidden">
                    <CardHeader className="pb-3 bg-gradient-to-r from-cyan-50 dark:from-cyan-500/5 to-transparent">
                        <CardTitle className="text-xs font-black uppercase tracking-wider text-slate-600 dark:text-slate-400 flex items-center gap-2">
                            <AlertCircle className="w-4 h-4 text-cyan-500" /> Subsea &amp; Foundation Advisory
                        </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-2">
                        {subseaFoundation.map((sf: any, idx: number) => {
                            const isCrit = sf.scour_risk_level === "CRITICAL" || sf.flooded_members_count > 0;
                            return (
                                <div key={`sf-${sf.structure}-${idx}`} className={cn("flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl border",
                                    isCrit ? "bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30" : "bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700")}>
                                    <div>
                                        <div className="text-xs font-bold text-slate-800 dark:text-white">{sf.structure}</div>
                                        <div className="text-[10px] text-slate-500 mt-0.5">
                                            Max Scour: {sf.max_scour_depth_m}m · Flooded Members: {sf.flooded_members_count} · Action: <strong className="text-slate-700 dark:text-slate-200">{sf.action_recommended}</strong>
                                        </div>
                                    </div>
                                    <span className={cn("text-[9px] font-black uppercase px-2 py-1 rounded-lg",
                                        sf.scour_risk_level === "CRITICAL" ? "bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-400"
                                            : sf.scour_risk_level === "WARNING" ? "bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-400"
                                            : "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-400")}>
                                        {sf.scour_risk_level}
                                    </span>
                                </div>
                            );
                        })}
                    </CardContent>
                </Card>
            )}

            {/* Inspection Priority Ranking */}
            {inspectionPriority.length > 0 && (
                <Card className="rounded-2xl border-slate-200 dark:border-slate-800 shadow-lg overflow-hidden">
                    <CardHeader className="pb-3 bg-gradient-to-r from-violet-50 dark:from-violet-500/5 to-transparent">
                        <CardTitle className="text-xs font-black uppercase tracking-wider text-slate-600 dark:text-slate-400 flex items-center gap-2">
                            <Clock className="w-4 h-4 text-violet-500" /> Next Inspection Priority
                        </CardTitle>
                    </CardHeader>
                    <CardContent>
                        <div className="space-y-2">
                            {inspectionPriority.map((p, i) => {
                                const colors = PRIORITY_COLORS[p.classification] || PRIORITY_COLORS["LOW PRIORITY"];
                                return (
                                    <div key={`priority-${p.structure}-${i}`} className="flex items-center gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 transition-all hover:scale-[1.005]">
                                        <span className="text-lg font-black text-slate-300 dark:text-slate-600 w-6 text-center">#{i + 1}</span>
                                        <div className="flex-1 min-w-0">
                                            <div className="text-sm font-bold text-slate-800 dark:text-white truncate">{p.structure}</div>
                                            <div className="text-[9px] text-slate-500">Last: {p.last_inspection || "Unknown"} · {p.years_since_last}yr ago</div>
                                        </div>
                                        <span className={cn("text-[9px] font-black uppercase tracking-wider px-2.5 py-1 rounded-lg", colors.bg, colors.text)}>
                                            {p.classification}
                                        </span>
                                        <div className="w-10 text-right text-sm font-black text-slate-600 dark:text-slate-300">{p.urgency_score}</div>
                                    </div>
                                );
                            })}
                        </div>
                    </CardContent>
                </Card>
            )}

            {/* Anomaly Recurrence */}
            {anomalyRecurrence.length > 0 && (
                <Card className="rounded-2xl border-slate-200 dark:border-slate-800 shadow-lg overflow-hidden">
                    <CardHeader className="pb-3 bg-gradient-to-r from-pink-50 dark:from-pink-500/5 to-transparent">
                        <CardTitle className="text-xs font-black uppercase tracking-wider text-slate-600 dark:text-slate-400 flex items-center gap-2">
                            <TrendingUp className="w-4 h-4 text-pink-500" /> Anomaly Recurrence Analysis
                        </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-2">
                        {anomalyRecurrence.map((r, idx) => (
                            <div key={`recurrence-${r.structure}-${idx}`} className={cn("p-3 rounded-xl border transition-all",
                                r.chronic ? "bg-red-50 dark:bg-red-500/10 border-red-200 dark:border-red-500/30" : "bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700")}>
                                <div className="flex items-center justify-between">
                                    <span className="text-xs font-bold text-slate-800 dark:text-white">{r.structure}</span>
                                    <div className="flex items-center gap-2">
                                        {r.chronic && <span className="text-[8px] font-black bg-red-100 dark:bg-red-500/20 text-red-600 dark:text-red-400 px-1.5 py-0.5 rounded uppercase">Chronic</span>}
                                        <span className={cn("text-[9px] font-black px-1.5 py-0.5 rounded",
                                            r.trend === "INCREASING" ? "bg-red-100 dark:bg-red-500/20 text-red-600 dark:text-red-400" : "bg-emerald-100 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400"
                                        )}>↕ {r.trend}</span>
                                    </div>
                                </div>
                                <div className="text-[9px] text-slate-500 mt-1">
                                    {r.campaigns_with_anomalies}/{r.total_campaigns} campaigns had anomalies · Latest: {r.latest_anomaly_count}
                                </div>
                            </div>
                        ))}
                    </CardContent>
                </Card>
            )}
        </div>
    );
}
