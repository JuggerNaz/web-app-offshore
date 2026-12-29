"use client";

import {
  FileBarChart2,
  FileText,
  Film,
  FolderArchive,
  Image as ImageIcon,
  Compass,
  Radio,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { CategoryTab } from "./types";

interface FileSummaryCardsProps {
  counts: {
    total: number;
    reports: number;
    photos: number;
    videos: number;
    drawings: number;
    documents: number;
  };
  liveReportCount: number;
  activeTab: CategoryTab;
  onSelectTab: (tab: CategoryTab) => void;
  scopeLabel?: string;
}

export function FileSummaryCards({
  counts,
  liveReportCount,
  activeTab,
  onSelectTab,
}: FileSummaryCardsProps) {
  const cards: {
    key: CategoryTab;
    label: string;
    value: number;
    icon: any;
    gradient: string;
    iconBg: string;
    iconColor: string;
    activeRing: string;
    badge?: string;
  }[] = [
    {
      key: "ALL",
      label: "Total Files",
      value: counts.total,
      icon: FolderArchive,
      gradient: "from-slate-500/10 to-blue-500/5",
      iconBg: "bg-slate-900 dark:bg-blue-600",
      iconColor: "text-white",
      activeRing: "ring-2 ring-slate-900/20 dark:ring-blue-500/40 border-slate-400 dark:border-blue-500",
    },
    {
      key: "REPORT",
      label: "Reports",
      value: counts.reports,
      icon: FileBarChart2,
      gradient: "from-emerald-500/10 to-teal-500/5",
      iconBg: "bg-emerald-500/15 dark:bg-emerald-500/20",
      iconColor: "text-emerald-600 dark:text-emerald-400",
      activeRing: "ring-2 ring-emerald-500/30 border-emerald-400 dark:border-emerald-500",
      badge: liveReportCount > 0 ? `${liveReportCount} live` : undefined,
    },
    {
      key: "PHOTO",
      label: "Photos",
      value: counts.photos,
      icon: ImageIcon,
      gradient: "from-blue-500/10 to-cyan-500/5",
      iconBg: "bg-blue-500/15 dark:bg-blue-500/20",
      iconColor: "text-blue-600 dark:text-blue-400",
      activeRing: "ring-2 ring-blue-500/30 border-blue-400 dark:border-blue-500",
    },
    {
      key: "VIDEO",
      label: "Videos",
      value: counts.videos,
      icon: Film,
      gradient: "from-violet-500/10 to-purple-500/5",
      iconBg: "bg-violet-500/15 dark:bg-violet-500/20",
      iconColor: "text-violet-600 dark:text-violet-400",
      activeRing: "ring-2 ring-violet-500/30 border-violet-400 dark:border-violet-500",
    },
    {
      key: "DRAWING",
      label: "Drawings",
      value: counts.drawings,
      icon: Compass,
      gradient: "from-amber-500/10 to-orange-500/5",
      iconBg: "bg-amber-500/15 dark:bg-amber-500/20",
      iconColor: "text-amber-600 dark:text-amber-400",
      activeRing: "ring-2 ring-amber-500/30 border-amber-400 dark:border-amber-500",
    },
    {
      key: "DOCUMENT",
      label: "Documents",
      value: counts.documents,
      icon: FileText,
      gradient: "from-sky-500/10 to-indigo-500/5",
      iconBg: "bg-sky-500/15 dark:bg-sky-500/20",
      iconColor: "text-sky-600 dark:text-sky-400",
      activeRing: "ring-2 ring-sky-500/30 border-sky-400 dark:border-sky-500",
    },
  ];

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
      {cards.map((card) => {
        const Icon = card.icon;
        const isActive = activeTab === card.key;
        return (
          <button
            key={card.key}
            type="button"
            onClick={() => onSelectTab(card.key)}
            className={cn(
              "group relative overflow-hidden rounded-xl border p-3.5 text-left transition-all duration-200",
              "bg-white dark:bg-slate-900/90 hover:shadow-md hover:-translate-y-0.5",
              isActive
                ? card.activeRing + " shadow-sm"
                : "border-slate-200/80 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700"
            )}
          >
            <div
              className={cn(
                "pointer-events-none absolute inset-0 bg-gradient-to-br opacity-60 transition-opacity",
                card.gradient,
                isActive ? "opacity-100" : "opacity-40 group-hover:opacity-80"
              )}
            />
            <div className="relative flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 truncate">
                  {card.label}
                </p>
                <p className="mt-1 text-2xl font-black tracking-tight text-slate-900 dark:text-white tabular-nums">
                  {card.value.toLocaleString()}
                </p>
              </div>
              <div
                className={cn(
                  "h-9 w-9 rounded-lg flex items-center justify-center shrink-0 transition-transform group-hover:scale-105",
                  card.iconBg,
                  card.iconColor
                )}
              >
                <Icon className="h-4 w-4" />
              </div>
            </div>
            {card.badge && (
              <div className="relative mt-2 inline-flex items-center gap-1 rounded-full bg-emerald-500/15 dark:bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                <Radio className="h-2.5 w-2.5 animate-pulse" />
                {card.badge}
              </div>
            )}
          </button>
        );
      })}
    </div>
  );
}
