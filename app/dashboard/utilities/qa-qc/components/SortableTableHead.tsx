"use client";

import React from "react";
import { TableHead } from "@/components/ui/table";
import { ArrowUpDown, ArrowUp, ArrowDown } from "lucide-react";
import { cn } from "@/lib/utils";

export type SortDirection = "asc" | "desc";

export interface SortState<K extends string = string> {
  key: K;
  direction: SortDirection;
}

export function toggleSortState<K extends string>(
  prev: SortState<K> | null,
  key: K
): SortState<K> {
  if (prev && prev.key === key) {
    return { key, direction: prev.direction === "asc" ? "desc" : "asc" };
  }
  return { key, direction: "asc" };
}

export function compareValues(a: any, b: any, direction: SortDirection): number {
  const dir = direction === "asc" ? 1 : -1;
  if (typeof a === "number" && typeof b === "number") {
    return (a - b) * dir;
  }
  const strA = String(a ?? "").trim();
  const strB = String(b ?? "").trim();
  return strA.localeCompare(strB, undefined, { numeric: true, sensitivity: "base" }) * dir;
}

interface SortableTableHeadProps<K extends string> {
  label: string;
  sortKey: K;
  sortConfig: SortState<K> | null;
  onSort: (key: K) => void;
  className?: string;
  align?: "left" | "center" | "right";
}

export function SortableTableHead<K extends string>({
  label,
  sortKey,
  sortConfig,
  onSort,
  className,
  align = "left",
}: SortableTableHeadProps<K>) {
  const isActive = sortConfig?.key === sortKey;
  const Icon = isActive
    ? sortConfig.direction === "asc"
      ? ArrowUp
      : ArrowDown
    : ArrowUpDown;

  return (
    <TableHead
      onClick={() => onSort(sortKey)}
      className={cn(
        "cursor-pointer select-none hover:bg-slate-100/80 dark:hover:bg-slate-800/80 transition-colors text-xs font-bold",
        className
      )}
    >
      <div
        className={cn(
          "inline-flex items-center gap-1.5",
          align === "center" && "justify-center w-full",
          align === "right" && "justify-end w-full"
        )}
      >
        <span>{label}</span>
        <Icon
          className={cn(
            "h-3 w-3 shrink-0",
            isActive ? "text-blue-600 dark:text-blue-400" : "opacity-45"
          )}
        />
      </div>
    </TableHead>
  );
}
