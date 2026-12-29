"use client";

import React, { useState, useEffect, useMemo } from "react";
import { createClient } from "@/utils/supabase/client";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Link as LinkIcon, Share2, Search } from "lucide-react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { toast } from "sonner";
import { ComponentEditDialog } from "@/components/dialogs/component-edit-dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { QaqcSectionProps } from "../qaqc-types";
import { QaqcSectionShell } from "../components/QaqcSectionShell";
import { SortableTableHead, SortState, toggleSortState, compareValues } from "../components/SortableTableHead";
import { InspectionModeBadge } from "../components/InspectionModeBadge";

export default function AssociationSection({
  jobpackId,
  structureId,
  sowId,
  reportNo,
  onCountChange,
  globalSearch,
}: QaqcSectionProps) {
  const [loading, setLoading] = useState(false);
  const [records, setRecords] = useState<any[]>([]);
  const [selectedRecord, setSelectedRecord] = useState<any>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState(globalSearch || "");

  useEffect(() => {
    if (globalSearch !== undefined) {
      setSearchTerm(globalSearch);
    }
  }, [globalSearch]);
  const [compTypeFilter, setCompTypeFilter] = useState<string>("ALL");
  const [sortConfig, setSortConfig] = useState<SortState<"inspType" | "qid" | "compType"> | null>({
    key: "qid",
    direction: "asc",
  });
  const supabase = createClient();

  useEffect(() => {
    fetchMissingAssociations();
  }, [jobpackId, structureId, sowId, reportNo]);

  const fetchMissingAssociations = async () => {
    setLoading(true);
    try {
      const { data: inspRecords, error: inspError } = await supabase
        .from("insp_records")
        .select(`
          insp_id,
          component_id,
          rov_job_id,
          dive_job_id,
          inspection_type:inspection_type_id (
            name,
            code
          ),
          component:component_id (
            id,
            q_id,
            code,
            comp_id,
            metadata
          )
        `)
        .eq("jobpack_id", jobpackId)
        .eq("structure_id", structureId)
        .eq("sow_report_no", reportNo);

      if (inspError) throw inspError;

      const typeMap: Record<string, string> = {
        CL: "Clamp",
        SW: "Support Weld",
        WN: "Support Weld",
        CG: "Conductor Guide",
        CGF: "Conductor Guide Frame",
        CF: "Conductor Guide Frame",
      };

      const missing = (inspRecords || [])
        .filter((rec) => {
          const comp = (rec as any).component;
          if (!comp) return false;
          if (!["CL", "SW", "WN", "CG", "CGF", "CF"].includes(comp.code)) return false;
          return !comp.metadata?.associated_comp_id;
        })
        .map((rec) => {
          const comp = (rec as any).component;
          const typeData = Array.isArray(rec.inspection_type) ? rec.inspection_type[0] : rec.inspection_type;
          return {
            ...comp,
            rov_job_id: rec.rov_job_id,
            dive_job_id: rec.dive_job_id,
            inspectionTypeName: typeData?.name || typeData?.code || "Unknown",
            inspectionTypeCode: typeData?.code || "",
            componentTypeName: typeMap[comp.code] || comp.code || "Unknown",
          };
        });

      const uniqueMap = new Map();
      missing.forEach((m) => {
        if (!uniqueMap.has(m.id)) uniqueMap.set(m.id, m);
      });

      const list = Array.from(uniqueMap.values());
      setRecords(list);
      onCountChange?.("association", list.length);
    } catch (err) {
      console.error("Association Error:", err);
      toast.error("Failed to check for component associations");
    } finally {
      setLoading(false);
    }
  };

  const componentTypeOptions = useMemo(() => {
    const types = new Set<string>();
    records.forEach((r) => {
      if (r.componentTypeName) types.add(r.componentTypeName);
    });
    return Array.from(types).sort((a, b) => a.localeCompare(b));
  }, [records]);

  const filteredRecords = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const list = records.filter((rec) => {
      const matchesSearch =
        !q ||
        (rec.q_id || "").toLowerCase().includes(q) ||
        (rec.comp_id || "").toString().toLowerCase().includes(q) ||
        (rec.componentTypeName || "").toLowerCase().includes(q) ||
        (rec.code || "").toLowerCase().includes(q) ||
        (rec.inspectionTypeName || "").toLowerCase().includes(q) ||
        (rec.inspectionTypeCode || "").toLowerCase().includes(q);
      if (!matchesSearch) return false;
      if (compTypeFilter !== "ALL" && rec.componentTypeName !== compTypeFilter) return false;
      return true;
    });

    if (!sortConfig) return list;
    return [...list].sort((a, b) => {
      if (sortConfig.key === "inspType") return compareValues(a.inspectionTypeName, b.inspectionTypeName, sortConfig.direction);
      if (sortConfig.key === "qid") return compareValues(a.q_id || a.comp_id, b.q_id || b.comp_id, sortConfig.direction);
      return compareValues(a.componentTypeName, b.componentTypeName, sortConfig.direction);
    });
  }, [records, searchTerm, compTypeFilter, sortConfig]);

  const handleFix = (rec: any) => {
    setSelectedRecord(rec);
    setDialogOpen(true);
  };

  return (
    <>
      <QaqcSectionShell
        title="Missing Component Association"
        description="Secondary components (Clamps, Welds, Guides) involved in current inspections that are not linked to a parent member."
        icon={<Share2 className="h-4 w-4 text-sky-600 dark:text-sky-400" />}
        badgeText={`${records.length} Unlinked`}
        badgeTone="blue"
        filteredCount={filteredRecords.length}
        totalCount={records.length}
        loading={loading}
        loadingText="Checking secondary component associations..."
        isEmpty={records.length === 0}
        emptyTitle="Full Integrity"
        emptyDescription="All secondary components are correctly associated with their parent members."
        toolbar={
          records.length > 0 ? (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="relative flex-1 max-w-sm">
                <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                <Input
                  placeholder="Search QID, component type, or inspection..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-8 h-8.5 text-xs rounded-xl bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800"
                />
              </div>
              <Select value={compTypeFilter} onValueChange={setCompTypeFilter}>
                <SelectTrigger className="h-8 w-[200px] text-xs rounded-xl bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800">
                  <SelectValue placeholder="All Component Types" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All Component Types</SelectItem>
                  {componentTypeOptions.map((t) => (
                    <SelectItem key={t} value={t}>
                      {t}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : undefined
        }
      >
        <ScrollArea className="h-[520px]">
          <Table>
            <TableHeader className="bg-slate-50/90 dark:bg-slate-800/60 sticky top-0 z-10">
              <TableRow>
                <SortableTableHead
                  label="Inspection Type"
                  sortKey="inspType"
                  sortConfig={sortConfig}
                  onSort={(k) => setSortConfig((prev) => toggleSortState(prev, k))}
                />
                <SortableTableHead
                  label="Component QID"
                  sortKey="qid"
                  sortConfig={sortConfig}
                  onSort={(k) => setSortConfig((prev) => toggleSortState(prev, k))}
                />
                <SortableTableHead
                  label="Component Type"
                  sortKey="compType"
                  sortConfig={sortConfig}
                  onSort={(k) => setSortConfig((prev) => toggleSortState(prev, k))}
                />
                <TableHead className="text-xs font-bold text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredRecords.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={4} className="text-center py-12 text-xs text-slate-400">
                    No unlinked components match your search.
                  </TableCell>
                </TableRow>
              ) : (
                filteredRecords.map((rec) => (
                  <TableRow key={rec.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                    <TableCell>
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-slate-900 dark:text-slate-100 text-xs uppercase">
                          {rec.inspectionTypeName}
                        </span>
                        <InspectionModeBadge rovJobId={rec.rov_job_id} diveJobId={rec.dive_job_id} />
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-col">
                        <span className="font-mono text-xs font-bold text-blue-600 dark:text-blue-400">
                          {rec.q_id || rec.comp_id}
                        </span>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 italic">
                          {rec.metadata?.description || "No description"}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant="secondary"
                        className="bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800 font-bold text-[10px] uppercase"
                      >
                        {rec.componentTypeName}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7.5 px-3 gap-1.5 rounded-lg text-xs font-semibold text-blue-600 dark:text-blue-400 border-blue-200 dark:border-blue-800 hover:bg-blue-50 dark:hover:bg-blue-950/40"
                        onClick={() => handleFix(rec)}
                      >
                        <LinkIcon className="h-3.5 w-3.5" /> Link Parent
                      </Button>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </ScrollArea>
      </QaqcSectionShell>

      <ComponentEditDialog
        component={selectedRecord}
        open={dialogOpen}
        onOpenChange={(open) => {
          setDialogOpen(open);
          if (!open) {
            fetchMissingAssociations();
          }
        }}
        defaultTab="specifications2"
      />
    </>
  );
}
