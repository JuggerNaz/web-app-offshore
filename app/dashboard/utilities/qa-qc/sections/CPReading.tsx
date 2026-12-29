"use client";

import React, { useState, useEffect, useMemo } from "react";
import { createClient } from "@/utils/supabase/client";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Loader2, Zap, RefreshCcw, Edit, Save, Search } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { QaqcSectionProps } from "../qaqc-types";
import { QaqcSectionShell } from "../components/QaqcSectionShell";
import { SortableTableHead, SortState, toggleSortState, compareValues } from "../components/SortableTableHead";
import { InspectionModeBadge } from "../components/InspectionModeBadge";

export default function CPReadingSection({
  jobpackId,
  structureId,
  sowId,
  reportNo,
  onCountChange,
  globalSearch,
}: QaqcSectionProps) {
  const [loading, setLoading] = useState(false);
  const [records, setRecords] = useState<any[]>([]);
  const [fixingRecord, setFixingRecord] = useState<any>(null);
  const [manualCP, setManualCP] = useState("");
  const [isUpdating, setIsUpdating] = useState(false);
  const [searchTerm, setSearchTerm] = useState(globalSearch || "");

  useEffect(() => {
    if (globalSearch !== undefined) {
      setSearchTerm(globalSearch);
    }
  }, [globalSearch]);
  const [issueFilter, setIssueFilter] = useState<"ALL" | "Missing Negative Sign" | "Mentioned in Finding, Field Empty">("ALL");
  const [sortConfig, setSortConfig] = useState<SortState<"type" | "qid" | "cp" | "status"> | null>({
    key: "qid",
    direction: "asc",
  });

  const supabase = createClient();

  useEffect(() => {
    if (sowId) {
      fetchCPIssues();
    }
  }, [sowId, reportNo, jobpackId, structureId]);

  const fetchCPIssues = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from("insp_records")
        .select(`
          insp_id,
          component_id,
          inspection_data,
          status,
          description,
          rov_job_id,
          dive_job_id,
          inspection_type:inspection_type_id (
            name,
            code
          ),
          component:component_id (
            q_id,
            id_no
          )
        `)
        .eq("jobpack_id", jobpackId)
        .eq("structure_id", structureId)
        .eq("sow_report_no", reportNo);

      if (error) throw error;

      const issues = (data || [])
        .map((rec) => {
          const iData = rec.inspection_data || {};
          const cpKeys = ["cp_reading", "cp_rdg", "CP Rdg (mV)", "cp_reading_mv", "cp"];
          let cp: any = null;
          let activeCpKey = "";

          for (const key of cpKeys) {
            if (iData[key] !== undefined && iData[key] !== null && iData[key] !== "") {
              cp = iData[key];
              activeCpKey = key;
              break;
            }
          }

          const findings =
            iData.findings ||
            iData.finding ||
            iData.observation ||
            iData.component_condition ||
            rec.description ||
            "";

          let type = "";
          if (cp && !cp.toString().startsWith("-") && !isNaN(parseFloat(cp)) && parseFloat(cp) > 0) {
            type = "Missing Negative Sign";
          } else if (!cp && findings.toLowerCase().includes("cp") && rec.status !== "INCOMPLETE") {
            type = "Mentioned in Finding, Field Empty";
          }

          const typeData = Array.isArray(rec.inspection_type) ? rec.inspection_type[0] : rec.inspection_type;
          return type
            ? {
                ...rec,
                issueType: type,
                cpValue: cp,
                cpKey: activeCpKey,
                findings,
                inspectionTypeName: typeData?.name || typeData?.code || "Unknown",
                inspectionTypeCode: typeData?.code || "",
                componentQid: (rec as any).component?.q_id || "N/A",
              }
            : null;
        })
        .filter((x) => x !== null);

      setRecords(issues);
      onCountChange?.("cp", issues.length);
    } catch (err) {
      toast.error("Failed to check for CP reading issues");
    } finally {
      setLoading(false);
    }
  };

  const filteredRecords = useMemo(() => {
    const list = records.filter((rec) => {
      const matchesSearch =
        !searchTerm.trim() ||
        rec.componentQid.toLowerCase().includes(searchTerm.toLowerCase()) ||
        rec.inspectionTypeName.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (rec.inspectionTypeCode || "").toLowerCase().includes(searchTerm.toLowerCase()) ||
        (rec.findings || "").toLowerCase().includes(searchTerm.toLowerCase());

      if (!matchesSearch) return false;
      if (issueFilter !== "ALL" && rec.issueType !== issueFilter) return false;
      return true;
    });

    if (!sortConfig) return list;
    return [...list].sort((a, b) => {
      if (sortConfig.key === "type") return compareValues(a.inspectionTypeName, b.inspectionTypeName, sortConfig.direction);
      if (sortConfig.key === "qid") return compareValues(a.componentQid, b.componentQid, sortConfig.direction);
      if (sortConfig.key === "cp") {
        const nA = a.cpValue !== null && a.cpValue !== undefined ? parseFloat(a.cpValue) : -Infinity;
        const nB = b.cpValue !== null && b.cpValue !== undefined ? parseFloat(b.cpValue) : -Infinity;
        return compareValues(nA, nB, sortConfig.direction);
      }
      return compareValues(a.issueType, b.issueType, sortConfig.direction);
    });
  }, [records, searchTerm, issueFilter, sortConfig]);

  const fixSign = async (rec: any) => {
    setIsUpdating(true);
    try {
      const val = String(rec.cpValue);
      const newVal = val.startsWith("-") ? val : `-${val}`;
      const iData = rec.inspection_data || {};
      const cpKey = rec.cpKey || (iData["CP Rdg (mV)"] !== undefined ? "CP Rdg (mV)" : "cp_reading");

      const { error } = await supabase
        .from("insp_records")
        .update({
          inspection_data: {
            ...iData,
            [cpKey]: newVal,
          },
        })
        .eq("insp_id", rec.insp_id);

      if (error) throw error;

      toast.success(`Fixed sign for record #${rec.insp_id}`);
      fetchCPIssues();
    } catch (err) {
      console.error(err);
      toast.error("Failed to update record");
    } finally {
      setIsUpdating(false);
    }
  };

  const handleManualUpdate = async () => {
    if (!fixingRecord || !manualCP) return;

    setIsUpdating(true);
    try {
      const iData = fixingRecord.inspection_data || {};
      const cpKey = fixingRecord.cpKey || (iData["CP Rdg (mV)"] !== undefined ? "CP Rdg (mV)" : "cp_reading");

      const { error } = await supabase
        .from("insp_records")
        .update({
          inspection_data: {
            ...iData,
            [cpKey]: manualCP,
          },
        })
        .eq("insp_id", fixingRecord.insp_id);

      if (error) throw error;

      toast.success("CP reading updated");
      setFixingRecord(null);
      fetchCPIssues();
    } catch (err) {
      toast.error("Failed to update record");
    } finally {
      setIsUpdating(false);
    }
  };

  return (
    <>
      <QaqcSectionShell
        title="CP Reading Integrity"
        description="Validating Cathodic Protection readings for missing negative signs and inconsistent data."
        icon={<Zap className="h-4 w-4 text-amber-500" />}
        badgeText={`${records.length} ${records.length === 1 ? "Issue" : "Issues"}`}
        badgeTone="amber"
        filteredCount={filteredRecords.length}
        totalCount={records.length}
        loading={loading}
        loadingText="Validating CP readings..."
        isEmpty={records.length === 0}
        emptyTitle="CP Data Verified"
        emptyDescription="All CP readings follow standard negative polarity conventions."
        toolbar={
          records.length > 0 ? (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="relative flex-1 max-w-sm">
                <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                <Input
                  placeholder="Search component QID, type, or findings..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-8 h-8.5 text-xs rounded-xl bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800"
                />
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { id: "ALL", label: "All Issues" },
                  { id: "Missing Negative Sign", label: "Sign Error" },
                  { id: "Mentioned in Finding, Field Empty", label: "Missing Data" },
                ].map((tab) => (
                  <Button
                    key={tab.id}
                    variant={issueFilter === tab.id ? "default" : "outline"}
                    size="sm"
                    onClick={() => setIssueFilter(tab.id as any)}
                    className={cn(
                      "h-7.5 px-2.5 rounded-lg text-xs font-semibold",
                      issueFilter === tab.id
                        ? "bg-amber-600 hover:bg-amber-700 text-white"
                        : "bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800"
                    )}
                  >
                    {tab.label}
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
                  label="Type"
                  sortKey="type"
                  sortConfig={sortConfig}
                  onSort={(k) => setSortConfig((prev) => toggleSortState(prev, k))}
                />
                <SortableTableHead
                  label="Component"
                  sortKey="qid"
                  sortConfig={sortConfig}
                  onSort={(k) => setSortConfig((prev) => toggleSortState(prev, k))}
                />
                <SortableTableHead
                  label="CP Reading"
                  sortKey="cp"
                  sortConfig={sortConfig}
                  onSort={(k) => setSortConfig((prev) => toggleSortState(prev, k))}
                />
                <TableHead className="text-xs font-bold">Findings</TableHead>
                <SortableTableHead
                  label="Status"
                  sortKey="status"
                  sortConfig={sortConfig}
                  onSort={(k) => setSortConfig((prev) => toggleSortState(prev, k))}
                />
                <TableHead className="text-xs font-bold text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredRecords.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-12 text-xs text-slate-400">
                    No CP issues match your search criteria.
                  </TableCell>
                </TableRow>
              ) : (
                filteredRecords.map((rec) => (
                  <TableRow key={rec.insp_id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                    <TableCell>
                      <div className="flex flex-col">
                        <span className="font-bold text-slate-900 dark:text-slate-100 text-xs uppercase">
                          {rec.inspectionTypeName}
                        </span>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <span className="text-[10px] text-slate-400">ID: #{rec.insp_id}</span>
                          <InspectionModeBadge rovJobId={rec.rov_job_id} diveJobId={rec.dive_job_id} />
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-col">
                        <span className="font-mono text-xs font-bold text-blue-600 dark:text-blue-400">
                          {rec.componentQid}
                        </span>
                        <span className="text-[10px] text-slate-400 truncate max-w-[120px]">
                          {(rec as any).component?.id_no}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant="outline"
                        className={cn(
                          "font-mono font-bold text-xs",
                          rec.issueType === "Missing Negative Sign"
                            ? "text-rose-600 border-rose-200 bg-rose-50 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800"
                            : "text-amber-600 border-amber-200 bg-amber-50 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800"
                        )}
                      >
                        {rec.cpValue || "EMPTY"}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs italic text-slate-600 dark:text-slate-300 max-w-[240px] truncate" title={rec.findings}>
                      "{rec.findings || "No findings"}"
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className="text-[10px] uppercase font-bold tracking-tight">
                        {rec.issueType === "Missing Negative Sign" ? "Sign Error" : "Missing Data"}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      {rec.issueType === "Missing Negative Sign" ? (
                        <Button
                          onClick={() => fixSign(rec)}
                          disabled={isUpdating}
                          variant="outline"
                          size="sm"
                          className="h-7.5 px-3 gap-1.5 rounded-lg text-xs font-semibold border-emerald-200 dark:border-emerald-800 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                        >
                          {isUpdating ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCcw className="h-3 w-3" />}
                          Add -ve Sign
                        </Button>
                      ) : (
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7.5 px-3 gap-1.5 rounded-lg text-xs font-semibold text-amber-600 dark:text-amber-400 border-amber-200 dark:border-amber-800 hover:bg-amber-50 dark:hover:bg-amber-950/40"
                          onClick={() => {
                            setFixingRecord(rec);
                            setManualCP("");
                          }}
                        >
                          <Edit className="h-3 w-3" /> Fix Field
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </ScrollArea>
      </QaqcSectionShell>

      <Dialog open={!!fixingRecord} onOpenChange={(open) => !open && setFixingRecord(null)}>
        <DialogContent className="sm:max-w-[450px] rounded-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Zap className="h-5 w-5 text-amber-500" />
              Update CP Reading
            </DialogTitle>
            <DialogDescription>
              Enter the correct CP reading (mV) for record #{fixingRecord?.insp_id}.
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-4 py-4">
            <div className="p-3 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 text-sm italic text-slate-600 dark:text-slate-300">
              "{fixingRecord?.findings}"
            </div>
            <div className="space-y-2">
              <Label htmlFor="cp_val" className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                CP Value (mV)
              </Label>
              <Input
                id="cp_val"
                type="text"
                placeholder="-1050"
                value={manualCP}
                onChange={(e) => setManualCP(e.target.value)}
                className="font-mono h-10 rounded-xl"
              />
              <p className="text-[11px] text-slate-400">Standard readings are usually negative (e.g., -1050 mV).</p>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setFixingRecord(null)} className="rounded-xl">
              Cancel
            </Button>
            <Button
              className="bg-amber-600 hover:bg-amber-700 text-white gap-2 rounded-xl"
              onClick={handleManualUpdate}
              disabled={isUpdating || !manualCP}
            >
              {isUpdating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Save Reading
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
