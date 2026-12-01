"use client";

import { useEffect, useMemo, useState } from "react";
import {
  GitCommit,
  GitBranch,
  History,
  CheckCircle2,
  Clock,
  Info,
  Tag,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { formatPatchNotes } from "@/utils/format-patch-notes";

interface PatchEntry {
  hash: string;
  date: string;
  message: string;
}

interface AppVersionBadgeProps {
  isCollapsed?: boolean;
}

const APP_VERSION = process.env.NEXT_PUBLIC_APP_VERSION || "2.4.0";
const APP_ENV = process.env.NEXT_PUBLIC_APP_ENV || "development";
const PROD_PATCH_DATE = process.env.NEXT_PUBLIC_PROD_PATCH_DATE || "";
const PROD_COMMIT = process.env.NEXT_PUBLIC_PROD_COMMIT || "";
const DEV_BRANCH = process.env.NEXT_PUBLIC_DEV_BRANCH || "";
const DEV_COMMIT = process.env.NEXT_PUBLIC_DEV_COMMIT || "";
const DEV_DATE = process.env.NEXT_PUBLIC_DEV_DATE || "";
const RAW_RECENT_PATCHES = process.env.NEXT_PUBLIC_RECENT_PATCHES || "[]";

function formatShortDate(iso: string, useLocal: boolean): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  try {
    return new Intl.DateTimeFormat("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      ...(useLocal ? {} : { timeZone: "UTC" }),
    }).format(d);
  } catch {
    return iso.slice(0, 10);
  }
}

function formatFullDateTime(iso: string, useLocal: boolean): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  try {
    return new Intl.DateTimeFormat("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZoneName: "short",
      ...(useLocal ? {} : { timeZone: "UTC" }),
    }).format(d);
  } catch {
    return iso;
  }
}

export function AppVersionBadge({ isCollapsed = false }: AppVersionBadgeProps) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const recentPatches = useMemo<PatchEntry[]>(() => {
    try {
      const parsed = JSON.parse(RAW_RECENT_PATCHES);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }, []);

  const isProd = APP_ENV === "production";
  const envLabel = isProd ? "PROD" : APP_ENV === "preview" ? "PREVIEW" : "DEV";
  const shortProdDate = formatShortDate(PROD_PATCH_DATE, mounted);
  const fullProdDate = formatFullDateTime(PROD_PATCH_DATE, mounted);
  const fullDevDate = formatFullDateTime(DEV_DATE, mounted);
  const shortVersion = APP_VERSION.split(".").slice(0, 2).join(".");

  return (
    <>
      <div className="px-4 pt-1">
        <button
          type="button"
          onClick={() => setOpen(true)}
          title={`v${APP_VERSION} • Production (main) updated ${shortProdDate}${!isProd ? ` (${envLabel} build)` : ""} — Click for patch history`}
          className={cn(
            "w-full flex items-center rounded-xl transition-all border border-slate-200/70 dark:border-slate-800/80 bg-slate-50/70 dark:bg-slate-900/50 hover:bg-slate-100 dark:hover:bg-slate-800/80 group",
            isCollapsed
              ? "justify-center px-1.5 py-2 flex-col gap-0.5"
              : "justify-between px-3 py-2 gap-2"
          )}
        >
          {isCollapsed ? (
            <>
              <div className="flex items-center gap-1">
                <span
                  className={cn(
                    "h-1.5 w-1.5 rounded-full shrink-0",
                    isProd ? "bg-emerald-500" : "bg-amber-500"
                  )}
                />
                <span className="text-[10px] font-bold text-slate-600 dark:text-slate-300 tabular-nums">
                  v{shortVersion}
                </span>
              </div>
              {!isProd && (
                <span className="text-[8px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                  {envLabel}
                </span>
              )}
            </>
          ) : (
            <>
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={cn(
                    "h-2 w-2 rounded-full shrink-0",
                    isProd ? "bg-emerald-500" : "bg-amber-500"
                  )}
                />
                <div className="flex flex-col items-start min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200 tabular-nums">
                      v{APP_VERSION}
                    </span>
                    {!isProd && (
                      <span className="px-1.5 py-0.2 rounded text-[9px] font-bold uppercase tracking-wider bg-amber-100 text-amber-700 dark:bg-amber-950/70 dark:text-amber-300 border border-amber-200/70 dark:border-amber-800/60">
                        {envLabel}
                      </span>
                    )}
                  </div>
                  <span className="text-[10px] text-slate-400 dark:text-slate-500 truncate">
                    Patched {shortProdDate}
                  </span>
                </div>
              </div>
              <History className="h-3.5 w-3.5 text-slate-400 group-hover:text-blue-500 transition-colors shrink-0" />
            </>
          )}
        </button>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg max-h-[85vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <Tag className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              <span>System Version &amp; Patch History</span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              Official production release date tracks the{" "}
              <code className="px-1 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-[11px]">
                main
              </code>{" "}
              branch.
            </DialogDescription>
          </DialogHeader>

          {/* Official Production Summary Card */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/60 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                <span className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                  Production Release (main)
                </span>
              </div>
              <span
                className={cn(
                  "px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border",
                  isProd
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800"
                    : "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800"
                )}
              >
                {isProd ? "Production" : `${envLabel} Environment`}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <div className="space-y-0.5">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  App Version
                </span>
                <p className="text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                  v{APP_VERSION}
                </p>
              </div>
              <div className="space-y-0.5">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Production Commit
                </span>
                <p className="text-sm font-mono font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1">
                  <GitCommit className="h-3.5 w-3.5 text-slate-400" />
                  {PROD_COMMIT || "—"}
                </p>
              </div>
              <div className="col-span-2 space-y-0.5">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Latest Production Patch Date
                </span>
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-blue-500" />
                  <span>{fullProdDate}</span>
                </p>
              </div>
            </div>
          </div>

          {/* Non-production environment notice */}
          {!isProd && (
            <div className="rounded-lg border border-amber-200/80 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/30 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-200 flex items-start gap-2">
              <Info className="h-3.5 w-3.5 mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
              <div className="space-y-0.5">
                <p className="font-semibold">
                  Running {envLabel} build on branch{" "}
                  <code className="font-mono bg-amber-100/80 dark:bg-amber-900/60 px-1 rounded">
                    {DEV_BRANCH || "unknown"}
                  </code>
                  {DEV_COMMIT ? ` (${DEV_COMMIT})` : ""}
                </p>
                {DEV_DATE && DEV_COMMIT !== PROD_COMMIT && (
                  <p className="text-[10px] opacity-85">
                    Local/preview commit date: {fullDevDate} (not counted as a production release)
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Recent Production Patches */}
          <div className="flex flex-col min-h-0 flex-1 space-y-2 pt-1">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <GitBranch className="h-3.5 w-3.5" />
                Recent Production (main) Updates
              </span>
              <span className="text-[10px] text-slate-400">
                Latest {recentPatches.length} updates
              </span>
            </div>

            <div className="overflow-y-auto pr-1 space-y-2 max-h-[280px] custom-scrollbar">
              {recentPatches.length === 0 ? (
                <p className="text-xs text-slate-400 italic py-4 text-center">
                  No patch history available for this build.
                </p>
              ) : (
                recentPatches.map((patch, idx) => {
                  const bullets = formatPatchNotes(patch.hash, patch.message);
                  return (
                    <div
                      key={`${patch.hash}-${idx}`}
                      className={cn(
                        "rounded-lg border p-2.5 text-xs transition-colors",
                        idx === 0
                          ? "border-blue-200/80 bg-blue-50/40 dark:border-blue-900/60 dark:bg-blue-950/20"
                          : "border-slate-200/70 bg-white dark:border-slate-800 dark:bg-slate-950/40"
                      )}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <div className="flex items-center gap-1.5">
                          <code className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-[10px] font-semibold text-slate-700 dark:text-slate-300">
                            {patch.hash}
                          </code>
                          {idx === 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-blue-100 dark:bg-blue-900/60 text-blue-700 dark:text-blue-300 text-[9px] font-bold uppercase">
                              Latest
                            </span>
                          )}
                        </div>
                        <span className="text-[10px] text-slate-400 tabular-nums">
                          {formatFullDateTime(patch.date, mounted)}
                        </span>
                      </div>
                      <ul className="space-y-1 text-slate-700 dark:text-slate-300 leading-relaxed text-[11px]">
                        {bullets.map((b, i) => (
                          <li key={i} className="flex items-start gap-1.5">
                            <span className="mt-1.5 h-1 w-1 rounded-full bg-slate-400 dark:bg-slate-500 shrink-0" />
                            <span>
                              {b.module && (
                                <span className="font-semibold text-slate-900 dark:text-slate-100">
                                  {b.module}:{" "}
                                </span>
                              )}
                              {b.text}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
