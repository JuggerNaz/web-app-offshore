"use client";

import React from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { CheckCircle2, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

interface QaqcSectionShellProps {
  title: string;
  description: string;
  icon: React.ReactNode;
  badgeText: string;
  badgeTone?: "blue" | "purple" | "amber" | "emerald" | "cyan" | "slate" | "rose";
  filteredCount?: number;
  totalCount?: number;
  headerActions?: React.ReactNode;
  toolbar?: React.ReactNode;
  loading?: boolean;
  loadingText?: string;
  isEmpty?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
  children: React.ReactNode;
  className?: string;
}

const TONE_MAP: Record<NonNullable<QaqcSectionShellProps["badgeTone"]>, string> = {
  blue: "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800/80",
  purple: "bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/50 dark:text-purple-300 dark:border-purple-800/80",
  amber: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/80",
  emerald: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/80",
  cyan: "bg-cyan-50 text-cyan-700 border-cyan-200 dark:bg-cyan-950/50 dark:text-cyan-300 dark:border-cyan-800/80",
  slate: "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700",
  rose: "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800/80",
};

export function QaqcSectionShell({
  title,
  description,
  icon,
  badgeText,
  badgeTone = "blue",
  filteredCount,
  totalCount,
  headerActions,
  toolbar,
  loading = false,
  loadingText = "Validating records...",
  isEmpty = false,
  emptyTitle = "All Clear!",
  emptyDescription = "No issues detected in this category.",
  children,
  className,
}: QaqcSectionShellProps) {
  return (
    <Card
      className={cn(
        "border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm rounded-2xl overflow-hidden",
        className
      )}
    >
      <CardHeader className="border-b border-slate-100 dark:border-slate-800/80 bg-slate-50/60 dark:bg-slate-900/60 px-6 py-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <CardTitle className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 flex items-center gap-2.5">
              <span className="p-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 shadow-xs">
                {icon}
              </span>
              <span>{title}</span>
              <Badge variant="outline" className={cn("ml-1 font-bold text-xs", TONE_MAP[badgeTone])}>
                {badgeText}
              </Badge>
              {typeof totalCount === "number" &&
                typeof filteredCount === "number" &&
                filteredCount !== totalCount && (
                  <Badge
                    variant="secondary"
                    className="text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700"
                  >
                    Showing {filteredCount} of {totalCount}
                  </Badge>
                )}
            </CardTitle>
            <CardDescription className="text-xs text-slate-500 dark:text-slate-400">
              {description}
            </CardDescription>
          </div>
          {headerActions && <div className="flex items-center gap-2 shrink-0">{headerActions}</div>}
        </div>
        {toolbar && <div className="pt-3">{toolbar}</div>}
      </CardHeader>

      <CardContent className="p-0">
        {loading ? (
          <div className="flex flex-col items-center justify-center py-16 gap-3">
            <Loader2 className="h-8 w-8 animate-spin text-blue-600 dark:text-blue-400" />
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{loadingText}</p>
          </div>
        ) : isEmpty ? (
          <div className="flex flex-col items-center justify-center py-16 px-6 text-center">
            <div className="p-3.5 bg-emerald-100 dark:bg-emerald-950/60 rounded-full mb-3 border border-emerald-200 dark:border-emerald-800/60">
              <CheckCircle2 className="h-7 w-7 text-emerald-600 dark:text-emerald-400" />
            </div>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">{emptyTitle}</h3>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-md">{emptyDescription}</p>
          </div>
        ) : (
          children
        )}
      </CardContent>
    </Card>
  );
}
