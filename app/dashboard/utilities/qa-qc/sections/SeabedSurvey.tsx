"use client";

import React, { useState, useEffect, useMemo } from "react";
import { createClient } from "@/utils/supabase/client";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Waves, Edit3, Search, Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { QaqcSectionProps } from "../qaqc-types";
import { QaqcSectionShell } from "../components/QaqcSectionShell";
import { SortableTableHead, SortState, toggleSortState, compareValues } from "../components/SortableTableHead";
import { InspectionModeBadge } from "../components/InspectionModeBadge";
import { cn } from "@/lib/utils";

export default function SeabedSurveySection({
  jobpackId,
  structureId,
  sowId,
  reportNo,
  onCountChange,
  globalSearch,
}: QaqcSectionProps) {
  const [loading, setLoading] = useState(false);
  const [records, setRecords] = useState<any[]>([]);
  const [searchTerm, setSearchTerm] = useState(globalSearch || "");

  useEffect(() => {
    if (globalSearch !== undefined) {
      setSearchTerm(globalSearch);
    }
  }, [globalSearch]);
  const [typeFilter, setTypeFilter] = useState<string>("ALL");
  const [sortConfig, setSortConfig] = useState<SortState<"id" | "code" | "data"> | null>({
    key: "id",
    direction: "asc",
  });
  const [editingRecord, setEditingRecord] = useState<any>(null);
  const [debrisType, setDebrisType] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const supabase = createClient();

  useEffect(() => {
    if (sowId) {
      fetchSeabedIssues();
    }
  }, [sowId, reportNo, jobpackId, structureId]);

  const fetchSeabedIssues = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from("insp_records")
        .select("insp_id, component_id, inspection_data, inspection_type_code, rov_job_id, dive_job_id")
        .eq("jobpack_id", jobpackId)
        .eq("structure_id", structureId)
        .eq("sow_report_no", reportNo)
        .in("inspection_type_code", ["SB", "SS", "SBS"]);

      if (error) throw error;

      const missing = (data || []).filter((rec) => {
        const d = rec.inspection_data || {};
        const dt = d.debris_type || d.debris_material || d.debris;
        return !dt || String(dt).trim() === "";
      });

      setRecords(missing);
      onCountChange?.("seabed", missing.length);
    } catch (err) {
      toast.error("Failed to check for seabed survey issues");
    } finally {
      setLoading(false);
    }
  };

  const typeCodeOptions = useMemo(() => {
    const codes = new Set<string>();
    records.forEach((r) => {
      if (r.inspection_type_code) codes.add(r.inspection_type_code);
    });
    return Array.from(codes).sort();
  }, [records]);

  const filteredRecords = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const list = records.filter((rec) => {
      const matchesSearch =
        !q ||
        (rec.inspection_type_code || "").toLowerCase().includes(q) ||
        JSON.stringify(rec.inspection_data || {}).toLowerCase().includes(q);
      if (!matchesSearch) return false;
      if (typeFilter !== "ALL" && rec.inspection_type_code !== typeFilter) return false;
      return true;
    });

    if (!sortConfig) return list;
    return [...list].sort((a, b) => {
      if (sortConfig.key === "id") return compareValues(Number(a.insp_id), Number(b.insp_id), sortConfig.direction);
      if (sortConfig.key === "code") return compareValues(a.inspection_type_code, b.inspection_type_code, sortConfig.direction);
      return compareValues(JSON.stringify(a.inspection_data || {}), JSON.stringify(b.inspection_data || {}), sortConfig.direction);
    });
  }, [records, searchTerm, typeFilter, sortConfig]);

  const handleSaveDebris = async () => {
    if (!editingRecord || !debrisType.trim()) return;
    setIsSaving(true);
    try {
      const iData = editingRecord.inspection_data || {};
      const { error } = await supabase
        .from("insp_records")
        .update({
          inspection_data: {
            ...iData,
            debris_type: debrisType.trim(),
          },
        })
        .eq("insp_id", editingRecord.insp_id);

      if (error) throw error;

      toast.success(`Debris classification updated for #${editingRecord.insp_id}`);
      setEditingRecord(null);
      setDebrisType("");
      fetchSeabedIssues();
    } catch (err) {
      toast.error("Failed to update seabed survey record");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <>
      <QaqcSectionShell
        title="Seabed Survey Validation"
        description="Seabed survey records missing debris type or material classification."
        icon={<Waves className="h-4 w-4 text-cyan-600 dark:text-cyan-400" />}
        badgeText={`${records.length} Missing Debris Info`}
        badgeTone="cyan"
        filteredCount={filteredRecords.length}
        totalCount={records.length}
        loading={loading}
        loadingText="Checking seabed survey records..."
        isEmpty={records.length === 0}
        emptyTitle="Survey Complete"
        emptyDescription="All seabed records have debris classifications."
        toolbar={
          records.length > 0 ? (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="relative flex-1 max-w-sm">
                <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                <Input
                  placeholder="Search record ID, code, or metadata..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-8 h-8.5 text-xs rounded-xl bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800"
                />
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  variant={typeFilter === "ALL" ? "default" : "outline"}
                  size="sm"
                  onClick={() => setTypeFilter("ALL")}
                  className={cn(
                    "h-7.5 px-2.5 rounded-lg text-xs font-semibold",
                    typeFilter === "ALL"
                      ? "bg-cyan-600 hover:bg-cyan-700 text-white"
                      : "bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800"
                  )}
                >
                  All Codes
                </Button>
                {typeCodeOptions.map((code) => (
                  <Button
                    key={code}
                    variant={typeFilter === code ? "default" : "outline"}
                    size="sm"
                    onClick={() => setTypeFilter(code)}
                    className={cn(
                      "h-7.5 px-2.5 rounded-lg text-xs font-semibold",
                      typeFilter === code
                        ? "bg-cyan-600 hover:bg-cyan-700 text-white"
                        : "bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800"
                    )}
                  >
                    {code}
                  </Button>
                ))}
              </div>
            </div>
          ) : undefined
        }
      >
        <ScrollArea className="h-[520px]">
          <Table>
            <TableHeader className="bg-slate-50/90 dark:bg-slate-800/60 sticky top-0 z-10">
              <TableRow>
                <SortableTableHead
                  label="Record ID"
                  sortKey="id"
                  sortConfig={sortConfig}
                  onSort={(k) => setSortConfig((prev) => toggleSortState(prev, k))}
                />
                <SortableTableHead
                  label="Type Code"
                  sortKey="code"
                  sortConfig={sortConfig}
                  onSort={(k) => setSortConfig((prev) => toggleSortState(prev, k))}
                />
                <SortableTableHead
                  label="Inspection Data Summary"
                  sortKey="data"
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
                    No seabed records match your search.
                  </TableCell>
                </TableRow>
              ) : (
                filteredRecords.map((rec) => (
                  <TableRow key={rec.insp_id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                    <TableCell className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100">
                      #{rec.insp_id}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1.5">
                        <Badge
                          variant="outline"
                          className="text-cyan-700 dark:text-cyan-300 border-cyan-200 dark:border-cyan-800 bg-cyan-50 dark:bg-cyan-950/50 font-bold text-[10px]"
                        >
                          {rec.inspection_type_code}
                        </Badge>
                        <InspectionModeBadge rovJobId={rec.rov_job_id} diveJobId={rec.dive_job_id} />
                      </div>
                    </TableCell>
                    <TableCell className="text-xs italic text-slate-500 dark:text-slate-400 truncate max-w-[360px]">
                      {JSON.stringify(rec.inspection_data)}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7.5 px-3 gap-1.5 rounded-lg text-xs font-semibold text-cyan-700 dark:text-cyan-300 border-cyan-200 dark:border-cyan-800 hover:bg-cyan-50 dark:hover:bg-cyan-950/40"
                        onClick={() => {
                          setEditingRecord(rec);
                          setDebrisType("");
                        }}
                      >
                        <Edit3 className="h-3 w-3" /> Set Debris Type
                      </Button>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </ScrollArea>
      </QaqcSectionShell>

      <Dialog open={!!editingRecord} onOpenChange={(open) => !open && setEditingRecord(null)}>
        <DialogContent className="sm:max-w-[420px] rounded-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Waves className="h-5 w-5 text-cyan-600 dark:text-cyan-400" />
              Set Debris Classification
            </DialogTitle>
            <DialogDescription>
              Specify debris type or material for seabed survey record #{editingRecord?.insp_id}.
            </DialogDescription>
          </DialogHeader>
          <div className="py-3 space-y-2">
            <Label htmlFor="debris_type" className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Debris Type / Material
            </Label>
            <Input
              id="debris_type"
              placeholder="e.g., Metallic, Concrete Mattress, None Observed..."
              value={debrisType}
              onChange={(e) => setDebrisType(e.target.value)}
              className="h-10 rounded-xl"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditingRecord(null)} className="rounded-xl">
              Cancel
            </Button>
            <Button
              onClick={handleSaveDebris}
              disabled={isSaving || !debrisType.trim()}
              className="bg-cyan-600 hover:bg-cyan-700 text-white gap-1.5 rounded-xl"
            >
              {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Save Debris Type
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
