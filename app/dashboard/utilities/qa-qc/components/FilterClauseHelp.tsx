"use client";

import React from "react";
import { Info } from "lucide-react";
import { cn } from "@/lib/utils";

export interface FilterClauseItem {
  key: string;
  label: string;
  clause: string;
}

export function FilterClauseToggleButton({
  showAll,
  onToggle,
}: {
  showAll: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      title="Show filter rules & clauses"
      className={cn(
        "inline-flex items-center gap-1 h-7.5 px-2.5 rounded-lg text-[11px] font-semibold border transition-colors",
        showAll
          ? "bg-blue-600 text-white border-blue-600"
          : "bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800"
      )}
    >
      <Info className="h-3.5 w-3.5" />
      <span>Rules</span>
    </button>
  );
}

export function FilterClauseBanner({
  activeKey,
  clauses,
  showAll,
}: {
  activeKey: string;
  clauses: FilterClauseItem[];
  showAll: boolean;
}) {
  const activeItem = clauses.find((c) => c.key === activeKey);
  if (!showAll && (!activeItem || activeKey === "ALL")) return null;

  if (showAll) {
    return (
      <div className="mt-2 rounded-xl border border-blue-200/80 dark:border-blue-900/60 bg-blue-50/50 dark:bg-blue-950/25 p-3 space-y-1.5">
        <div className="flex items-center gap-1.5 text-[11px] font-bold text-blue-800 dark:text-blue-300">
          <Info className="h-3.5 w-3.5 shrink-0" />
          <span>Filter Conditions &amp; Validation Rules</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-1.5">
          {clauses.map((c) => {
            const isActive = c.key === activeKey;
            return (
              <div
                key={c.key}
                className={cn(
                  "rounded-lg px-2.5 py-1.5 text-[11px] border transition-colors",
                  isActive
                    ? "bg-white dark:bg-slate-900 border-blue-400 dark:border-blue-600 shadow-xs"
                    : "bg-white/70 dark:bg-slate-900/50 border-slate-200/70 dark:border-slate-800"
                )}
              >
                <span className="font-bold text-slate-900 dark:text-slate-100">{c.label}: </span>
                <span className="text-slate-600 dark:text-slate-300">{c.clause}</span>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="mt-2 rounded-lg border border-blue-200/80 dark:border-blue-900/60 bg-blue-50/60 dark:bg-blue-950/25 px-3 py-1.5 flex items-start gap-2 text-[11px]">
      <Info className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
      <div>
        <span className="font-bold text-blue-900 dark:text-blue-200">{activeItem!.label}: </span>
        <span className="text-blue-800 dark:text-blue-300">{activeItem!.clause}</span>
      </div>
    </div>
  );
}
