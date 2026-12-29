"use client";

import { useMemo, useState } from "react";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Check,
  ChevronsUpDown,
  Globe,
  Layers,
  MapPin,
  Paperclip,
  Search,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { PlatformOption } from "./types";

interface StructureDropdownProps {
  platforms: PlatformOption[];
  counts: Record<number, number>;
  selectedValue: "all" | number;
  onChange: (value: "all" | number) => void;
  getFieldName: (p: PlatformOption) => string;
  isLoading?: boolean;
  /** Exact live total from the Attachment Hub feed for the currently selected structure */
  activeCountOverride?: number;
}

export function StructureDropdown({
  platforms,
  counts,
  selectedValue,
  onChange,
  getFieldName,
  isLoading,
  activeCountOverride,
}: StructureDropdownProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [onlyWithFiles, setOnlyWithFiles] = useState(false);

  const effectiveCounts = useMemo(() => {
    if (selectedValue !== "all" && typeof activeCountOverride === "number") {
      return { ...counts, [selectedValue]: activeCountOverride };
    }
    return counts;
  }, [counts, selectedValue, activeCountOverride]);

  const totalFilesAll = useMemo(
    () =>
      selectedValue === "all" && typeof activeCountOverride === "number"
        ? activeCountOverride
        : Object.values(effectiveCounts).reduce((acc, n) => acc + (Number(n) || 0), 0),
    [effectiveCounts, selectedValue, activeCountOverride]
  );

  const selectedPlatform = useMemo(() => {
    if (selectedValue === "all") return null;
    return platforms.find((p) => p.plat_id === selectedValue) || null;
  }, [platforms, selectedValue]);

  const filteredGrouped = useMemo(() => {
    const q = query.trim().toLowerCase();
    const groups: Record<string, PlatformOption[]> = {};

    platforms.forEach((p) => {
      const count = effectiveCounts[p.plat_id] || 0;
      if (onlyWithFiles && count === 0) return;

      const field = getFieldName(p);
      if (q) {
        const hit =
          (p.title || "").toLowerCase().includes(q) ||
          (p.ptype || "").toLowerCase().includes(q) ||
          field.toLowerCase().includes(q);
        if (!hit) return;
      }

      if (!groups[field]) groups[field] = [];
      groups[field].push(p);
    });

    return Object.entries(groups).sort(([a], [b]) => a.localeCompare(b));
  }, [platforms, effectiveCounts, query, onlyWithFiles, getFieldName]);

  const totalFilteredCount = useMemo(
    () => filteredGrouped.reduce((acc, [, list]) => acc + list.length, 0),
    [filteredGrouped]
  );

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          role="combobox"
          aria-expanded={open}
          className="h-10 min-w-[260px] max-w-[340px] justify-between bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 hover:border-blue-400 dark:hover:border-blue-500 shadow-xs px-3 transition-all"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            {selectedValue === "all" ? (
              <div className="h-6 w-6 rounded-md bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center text-white shrink-0">
                <Globe className="h-3.5 w-3.5" />
              </div>
            ) : (
              <div className="h-6 w-6 rounded-md bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 flex items-center justify-center text-blue-600 dark:text-blue-400 shrink-0">
                <Layers className="h-3.5 w-3.5" />
              </div>
            )}
            <div className="flex flex-col items-start min-w-0">
              <span className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate max-w-[180px]">
                {isLoading
                  ? "Loading structures..."
                  : selectedValue === "all"
                  ? "All Structures"
                  : selectedPlatform?.title || `Structure #${selectedValue}`}
              </span>
              <span className="text-[10px] text-slate-500 dark:text-slate-400 truncate max-w-[180px]">
                {selectedValue === "all"
                  ? `${platforms.length} platforms • ${totalFilesAll.toLocaleString()} files`
                  : selectedPlatform
                  ? `${getFieldName(selectedPlatform)} • ${(
                      effectiveCounts[selectedPlatform.plat_id] || 0
                    ).toLocaleString()} files`
                  : "Platform structure"}
              </span>
            </div>
          </div>
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 text-slate-400" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-[340px] p-0 border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 shadow-xl rounded-xl overflow-hidden"
      >
        {/* Search header */}
        <div className="p-3 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 space-y-2">
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
            <Input
              autoFocus
              placeholder="Search structure, field, or type..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="pl-8 pr-8 h-8 text-xs bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-700"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-slate-500 font-medium">
              {totalFilteredCount} structures
            </span>
            <button
              type="button"
              onClick={() => setOnlyWithFiles((v) => !v)}
              className={cn(
                "px-2 py-0.5 rounded-full font-semibold transition-colors border",
                onlyWithFiles
                  ? "bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800"
                  : "bg-white dark:bg-slate-900 text-slate-500 border-slate-200 dark:border-slate-700 hover:text-slate-700"
              )}
            >
              With files only
            </button>
          </div>
        </div>

        <ScrollArea className="h-[340px]">
          <div className="p-2 space-y-1">
            {/* All Structures Option */}
            <button
              type="button"
              onClick={() => {
                onChange("all");
                setOpen(false);
              }}
              className={cn(
                "w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left transition-all",
                selectedValue === "all"
                  ? "bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800"
                  : "hover:bg-slate-100 dark:hover:bg-slate-900 text-slate-700 dark:text-slate-200"
              )}
            >
              <div className="h-7 w-7 rounded-md bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center text-white shrink-0">
                <Globe className="h-3.5 w-3.5" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-xs font-bold">All Structures</p>
                <p className="text-[10px] text-slate-500 dark:text-slate-400">
                  Search & view across all {platforms.length} platforms
                </p>
              </div>
              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 shrink-0">
                {totalFilesAll.toLocaleString()}
              </span>
              {selectedValue === "all" && (
                <Check className="h-4 w-4 text-blue-600 shrink-0" />
              )}
            </button>

            <div className="h-px bg-slate-100 dark:bg-slate-800 my-2" />

            {/* Grouped by field */}
            {filteredGrouped.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">
                No matching structures found
              </div>
            ) : (
              filteredGrouped.map(([field, items]) => (
                <div key={field} className="mb-2">
                  <div className="flex items-center gap-1.5 px-2 py-1 text-[10px] font-black uppercase tracking-wider text-slate-400 dark:text-slate-500">
                    <MapPin className="h-3 w-3 text-blue-500/80" />
                    <span className="truncate">{field}</span>
                    <span className="ml-auto font-bold">{items.length}</span>
                  </div>
                  <div className="space-y-0.5">
                    {items.map((p) => {
                      const count = effectiveCounts[p.plat_id] || 0;
                      const active = selectedValue === p.plat_id;
                      return (
                        <button
                          key={p.plat_id}
                          type="button"
                          onClick={() => {
                            onChange(p.plat_id);
                            setOpen(false);
                          }}
                          className={cn(
                            "w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left transition-colors",
                            active
                              ? "bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-semibold"
                              : "hover:bg-slate-100 dark:hover:bg-slate-900 text-slate-700 dark:text-slate-300"
                          )}
                        >
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-semibold truncate">
                              {p.title}
                            </p>
                            <p className="text-[10px] text-slate-400 truncate uppercase">
                              {p.ptype || "Platform"}
                            </p>
                          </div>
                          {count > 0 && (
                            <span className="flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0">
                              <Paperclip className="h-2.5 w-2.5 text-blue-500" />
                              {count}
                            </span>
                          )}
                          {active && (
                            <Check className="h-3.5 w-3.5 text-blue-600 shrink-0" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))
            )}
          </div>
        </ScrollArea>
      </PopoverContent>
    </Popover>
  );
}
