"use client";

import React from "react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export function getInspectionMode(rec: any): "ROV" | "Diving" | "N/A" {
  if (!rec) return "N/A";
  if (rec.rov_job_id) return "ROV";
  if (rec.dive_job_id) return "Diving";
  return "N/A";
}

export function InspectionModeBadge({
  rovJobId,
  diveJobId,
  className,
}: {
  rovJobId?: number | string | null;
  diveJobId?: number | string | null;
  className?: string;
}) {
  const mode = rovJobId ? "ROV" : diveJobId ? "Diving" : null;
  if (!mode) return null;

  return (
    <Badge
      variant="outline"
      className={cn(
        "text-[10px] px-1.5 py-0 h-4 font-semibold shrink-0",
        mode === "ROV"
          ? "text-blue-600 border-blue-200 bg-blue-50 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800"
          : "text-emerald-600 border-emerald-200 bg-emerald-50 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800",
        className
      )}
    >
      {mode}
    </Badge>
  );
}
