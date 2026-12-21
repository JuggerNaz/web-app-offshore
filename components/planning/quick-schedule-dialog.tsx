"use client";

import { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  FREQUENCY_PRESETS,
  PlanningRecord,
  computeNextCycleDate,
  formatFrequencyDays,
  isFuturePlanDate,
  parsePlanDate,
} from "@/utils/planning-types";
import { CalendarIcon, Repeat } from "lucide-react";
import { format, startOfToday } from "date-fns";
import { cn } from "@/lib/utils";
import { fetcher } from "@/utils/utils";
import { toast } from "sonner";

interface QuickScheduleDialogProps {
  plan: PlanningRecord | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onUpdated: () => void;
}

export function QuickScheduleDialog({
  plan,
  open,
  onOpenChange,
  onUpdated,
}: QuickScheduleDialogProps) {
  const [frequency, setFrequency] = useState<number>(365);
  const [inspectionDate, setInspectionDate] = useState<Date | undefined>(undefined);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (plan) {
      setFrequency(Number(plan.metadata?.frequency) || 365);
      const parsed = parsePlanDate(plan.metadata?.inspectionDate);
      setInspectionDate(parsed || undefined);
    }
  }, [plan]);

  const handleSave = async () => {
    if (!plan) return;
    if (!frequency || frequency < 1) {
      toast.error("Frequency must be at least 1 day");
      return;
    }
    if (!inspectionDate) {
      toast.error("Please select a next inspection planned date");
      return;
    }
    const isoDate = format(inspectionDate, "yyyy-MM-dd");
    if (plan.metadata?.status === "PENDING" && !isFuturePlanDate(isoDate)) {
      toast.error("Next inspection planned date must be a future date");
      return;
    }

    setIsSaving(true);
    try {
      await fetcher("/api/inspection-planning", {
        method: "PATCH",
        body: JSON.stringify({
          id: plan.id,
          action: "UPDATE_SCHEDULE",
          frequency,
          inspectionDate: isoDate,
        }),
      });
      toast.success("Schedule parameters updated");
      onUpdated();
      onOpenChange(false);
    } catch (err: any) {
      toast.error(err?.message || "Failed to update schedule");
    } finally {
      setIsSaving(false);
    }
  };

  const today = startOfToday();
  const projectedNext =
    inspectionDate && frequency > 0
      ? computeNextCycleDate(inspectionDate, frequency)
      : null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md rounded-3xl border-border bg-background text-foreground">
        <DialogHeader>
          <DialogTitle className="text-base font-bold">
            Edit Schedule &amp; Cycle Frequency
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Update the next planned inspection date and repeat cycle for{" "}
            <span className="font-semibold text-foreground">{plan?.name}</span>.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5 py-2">
          <div className="space-y-2">
            <Label className="text-xs font-semibold">Next Planned Inspection Date</Label>
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  className={cn(
                    "w-full h-10 rounded-xl justify-start text-left font-medium text-xs",
                    !inspectionDate && "text-muted-foreground"
                  )}
                >
                  <CalendarIcon className="mr-2.5 h-4 w-4 text-blue-500" />
                  {inspectionDate ? format(inspectionDate, "dd MMM yyyy") : "Select future date..."}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0 rounded-2xl border-border bg-popover" align="start">
                <Calendar
                  mode="single"
                  selected={inspectionDate}
                  onSelect={(d) => d && setInspectionDate(d)}
                  disabled={(d) => d <= today}
                  initialFocus
                />
              </PopoverContent>
            </Popover>
            <p className="text-[11px] text-muted-foreground">
              Must be a future date (tomorrow or later).
            </p>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label className="text-xs font-semibold">Repeat Cycle Frequency (Days)</Label>
              <span className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 flex items-center gap-1">
                <Repeat className="h-3 w-3" />
                {formatFrequencyDays(frequency)}
              </span>
            </div>
            <Input
              type="number"
              min={1}
              value={frequency}
              onChange={(e) => setFrequency(Math.max(0, parseInt(e.target.value, 10) || 0))}
              className="h-10 rounded-xl text-xs font-semibold"
            />
            <div className="flex flex-wrap gap-1.5 pt-1">
              {FREQUENCY_PRESETS.map((preset) => (
                <button
                  key={preset.days}
                  type="button"
                  onClick={() => setFrequency(preset.days)}
                  className={cn(
                    "px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-all",
                    frequency === preset.days
                      ? "bg-blue-600 text-white border-blue-600"
                      : "bg-muted/50 border-border text-muted-foreground hover:text-foreground"
                  )}
                >
                  {preset.days}d ({preset.label})
                </button>
              ))}
            </div>
          </div>

          {projectedNext && (
            <div className="p-3 rounded-2xl bg-muted/50 border border-border text-xs flex items-center justify-between">
              <span className="text-muted-foreground">Auto-reschedule after completion:</span>
              <span className="font-bold text-foreground">
                {format(parsePlanDate(projectedNext)!, "dd MMM yyyy")}
              </span>
            </div>
          )}
        </div>

        <DialogFooter className="gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            className="rounded-xl h-9 text-xs"
          >
            Cancel
          </Button>
          <Button
            type="button"
            onClick={handleSave}
            disabled={isSaving}
            className="rounded-xl h-9 text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white"
          >
            {isSaving ? "Saving..." : "Save Schedule"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
