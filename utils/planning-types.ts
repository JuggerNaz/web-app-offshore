import { differenceInCalendarDays, startOfDay, addDays, format, isValid, parseISO } from "date-fns";

export type PlanStatus = "DRAFT" | "PENDING" | "ACTIVE";
export type PlanningRecordType = "PLAN" | "TASK_GROUP";
export type InspectionMode = "ROV" | "DIVING" | "BOTH";
export type PlanTaskType = "STRUCTURE" | "COMPONENT";

export interface PlannedStructure {
  id?: number;
  title: string;
  fieldName?: string | null;
  structureType: "PLATFORM" | "PIPELINE";
}

export interface PlannedTask {
  id?: number;
  code: string;
  name: string;
  sname?: string | null;
  mode?: InspectionMode;
}

export interface TaskGroupMetadata {
  recordType: "TASK_GROUP";
  description?: string;
  inspectionMode: InspectionMode;
  scope: {
    topside: boolean;
    subsea: boolean;
  };
  tasks: PlannedTask[];
  lastSaved?: string;
}

export interface TaskGroupRecord {
  id: number;
  name: string;
  metadata: TaskGroupMetadata;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface PlanLinkedJobpack {
  id: number;
  name: string;
  assignedAt: string;
  structureKeys?: string[];
}

export interface PlanHistoryEntry {
  jobpackId?: number;
  jobpackName?: string;
  completedAt: string;
  previousDate: string;
  nextDate: string;
}

export interface PlanningMetadata {
  recordType?: "PLAN";
  status: PlanStatus;
  description?: string;
  tasktype?: PlanTaskType;
  inspectionMode: InspectionMode;
  scope: {
    topside: boolean;
    subsea: boolean;
  };
  /** Optional legacy program code */
  inspectionProgram?: string;
  /** IDs/names of task groups applied to this plan */
  taskGroupIds?: number[];
  taskGroupNames?: string[];
  /** Individual inspection tasks included in this plan */
  tasks: PlannedTask[];
  /** Structures assigned to this plan */
  selectedStructures: PlannedStructure[];
  /** Component type IDs per structure key (`${structureType}-${id || title}`) when tasktype === "COMPONENT" */
  compTypes?: Record<string, string[]>;
  /** Cycle frequency in days (e.g. 365 = 1 year, 180 = 6 months) */
  frequency: number;
  /** ISO date string (YYYY-MM-DD or full ISO) for the next planned inspection */
  inspectionDate: string;
  /** Populated when status === "ACTIVE" (assigned to a Jobpack) */
  linkedJobpack?: PlanLinkedJobpack | null;
  /** History of completed jobpack cycles & auto-reschedules */
  history?: PlanHistoryEntry[];
  lastSaved?: string;
}

export interface PlanningRecord {
  id: number;
  name: string;
  metadata: PlanningMetadata;
  created_at?: string | null;
  updated_at?: string | null;
}

export type ComputedScheduleState = "OVERDUE" | "DUE_SOON" | "SCHEDULED" | "ACTIVE" | "DRAFT";

export interface ScheduleStateInfo {
  state: ComputedScheduleState;
  label: string;
  daysDelta: number | null;
  relativeText: string;
  isLocked: boolean;
}

/**
 * Safely parse a date string or Date into a local start-of-day Date.
 */
export function parsePlanDate(value?: string | Date | null): Date | null {
  if (!value) return null;
  if (value instanceof Date) {
    return isValid(value) ? startOfDay(value) : null;
  }
  const iso = parseISO(value);
  if (isValid(iso)) return startOfDay(iso);
  const fallback = new Date(value);
  return isValid(fallback) ? startOfDay(fallback) : null;
}

/**
 * Compute the display & alert state of a planning record.
 * - ACTIVE: Assigned to a Jobpack (locked from editing/deleting)
 * - DRAFT: Not yet scheduled
 * - OVERDUE: PENDING and next inspection date < today
 * - DUE_SOON: PENDING and within 30 days
 * - SCHEDULED: PENDING and > 30 days in the future
 */
export function getPlanScheduleState(plan: PlanningRecord, referenceDate = new Date()): ScheduleStateInfo {
  const meta = plan?.metadata || ({} as PlanningMetadata);
  const rawStatus: PlanStatus =
    meta.status === "ACTIVE" || meta.linkedJobpack?.id
      ? "ACTIVE"
      : meta.status === "DRAFT"
      ? "DRAFT"
      : "PENDING";

  if (rawStatus === "ACTIVE") {
    return {
      state: "ACTIVE",
      label: "Active in Jobpack",
      daysDelta: null,
      relativeText: meta.linkedJobpack?.name ? `Linked: ${meta.linkedJobpack.name}` : "Assigned to Jobpack",
      isLocked: true,
    };
  }

  if (rawStatus === "DRAFT") {
    return {
      state: "DRAFT",
      label: "Draft",
      daysDelta: null,
      relativeText: "Not scheduled",
      isLocked: false,
    };
  }

  const target = parsePlanDate(meta.inspectionDate);
  if (!target) {
    return {
      state: "SCHEDULED",
      label: "Pending",
      daysDelta: null,
      relativeText: "No date set",
      isLocked: false,
    };
  }

  const today = startOfDay(referenceDate);
  const daysDelta = differenceInCalendarDays(target, today);

  if (daysDelta < 0) {
    const overdueDays = Math.abs(daysDelta);
    return {
      state: "OVERDUE",
      label: "Overdue",
      daysDelta,
      relativeText: `${overdueDays} ${overdueDays === 1 ? "day" : "days"} overdue`,
      isLocked: false,
    };
  }

  if (daysDelta === 0) {
    return {
      state: "DUE_SOON",
      label: "Due Today",
      daysDelta: 0,
      relativeText: "Due today",
      isLocked: false,
    };
  }

  if (daysDelta <= 30) {
    return {
      state: "DUE_SOON",
      label: "Due Soon",
      daysDelta,
      relativeText: `In ${daysDelta} ${daysDelta === 1 ? "day" : "days"}`,
      isLocked: false,
    };
  }

  return {
    state: "SCHEDULED",
    label: "Pending",
    daysDelta,
    relativeText: `In ${daysDelta} days`,
    isLocked: false,
  };
}

/**
 * Format frequency in days into a human-friendly cycle label.
 */
export function formatFrequencyDays(days?: number | null): string {
  if (!days || days <= 0) return "Not set";
  if (days === 30) return "30d (1 Month)";
  if (days === 90) return "90d (3 Months)";
  if (days === 180) return "180d (6 Months)";
  if (days === 365) return "365d (1 Year)";
  if (days === 730) return "730d (2 Years)";
  if (days === 1095) return "1095d (3 Years)";
  if (days === 1825) return "1825d (5 Years)";
  if (days % 365 === 0) {
    const yrs = days / 365;
    return `${days}d (${yrs} ${yrs === 1 ? "Year" : "Years"})`;
  }
  if (days % 30 === 0 && days < 365) {
    const mos = days / 30;
    return `${days}d (${mos} ${mos === 1 ? "Month" : "Months"})`;
  }
  return `${days} Days`;
}

export const FREQUENCY_PRESETS = [
  { label: "3 Months", days: 90 },
  { label: "6 Months", days: 180 },
  { label: "1 Year", days: 365 },
  { label: "2 Years", days: 730 },
  { label: "3 Years", days: 1095 },
  { label: "5 Years", days: 1825 },
];

/**
 * Compute next rescheduled date from a base date + frequency days.
 */
export function computeNextCycleDate(baseDate: string | Date, frequencyDays: number): string {
  const parsed = parsePlanDate(baseDate) || startOfDay(new Date());
  const safeFreq = Math.max(1, Number(frequencyDays) || 365);
  return format(addDays(parsed, safeFreq), "yyyy-MM-dd");
}

/**
 * Check if a date is strictly in the future (tomorrow or later).
 */
export function isFuturePlanDate(date: string | Date): boolean {
  const parsed = parsePlanDate(date);
  if (!parsed) return false;
  return differenceInCalendarDays(parsed, startOfDay(new Date())) > 0;
}

/**
 * Check if an inspection_type record from the database is strictly active.
 */
export function isInspectionTaskActive(insp: any): boolean {
  if (!insp) return false;
  const isActive =
    insp.is_active === true ||
    insp.is_active === 1 ||
    insp.is_active === "true" ||
    insp.is_active === "1";
  if (!isActive) return false;

  const meta = insp.metadata || {};
  if (
    meta.is_active === false ||
    meta.is_active === 0 ||
    meta.active === false ||
    meta.active === 0 ||
    meta.disabled === true
  ) {
    return false;
  }
  return true;
}

/**
 * Check if an inspection_type record matches the selected Topside/Subsea scope.
 */
export function isInspectionTaskInScope(
  insp: any,
  isTopsideActive: boolean,
  isSubseaActive: boolean
): boolean {
  if (!isInspectionTaskActive(insp)) return false;

  // If both or neither are selected, show all active inspection types
  if ((isTopsideActive && isSubseaActive) || (!isTopsideActive && !isSubseaActive)) {
    return true;
  }

  const meta = insp?.metadata || {};
  const code = String(insp?.code || "").toUpperCase();
  const name = String(insp?.name || "").toLowerCase();

  const metaTopside = meta.topside === 1 || meta.topside === "1" || meta.topside === true;
  const metaSubsea = meta.subsea === 1 || meta.subsea === "1" || meta.subsea === true;

  if (metaTopside && !metaSubsea) return isTopsideActive;
  if (metaSubsea && !metaTopside) return isSubseaActive;
  if (metaTopside && metaSubsea) return true;

  const scopeStr = String(meta.scope || meta.location || "").toLowerCase();
  if (scopeStr.includes("topside") || scopeStr.includes("above_water") || scopeStr.includes("above water")) {
    return isTopsideActive;
  }
  if (scopeStr.includes("subsea") || scopeStr.includes("underwater") || scopeStr.includes("below water")) {
    return isSubseaActive;
  }

  const isExplicitTopside =
    name.includes("above water") ||
    name.includes("topside") ||
    code.endsWith("-TS") ||
    code === "HSTAT" ||
    code === "EDDYC" ||
    code === "FLOOD";

  if (isExplicitTopside) return isTopsideActive;

  const isROV = meta.rov === 1 || meta.rov === "1" || meta.rov === true;
  const isDiving = meta.diving === 1 || meta.diving === "1" || meta.diving === true;

  const isSubseaByDefault =
    isROV ||
    isDiving ||
    code.startsWith("R") ||
    code.startsWith("D") ||
    name.includes("subsea") ||
    name.includes("underwater") ||
    name.includes("seabed") ||
    name.includes("scour") ||
    name.includes("anode") ||
    name.includes("fmd") ||
    name.includes("riser");

  if (isSubseaByDefault) return isSubseaActive;

  return true;
}

/**
 * Check if an inspection_type record applies to Platform, Pipeline, or All.
 */
export function isInspectionTaskForStructureType(
  insp: any,
  structureType: "ALL" | "PLATFORM" | "PIPELINE"
): boolean {
  const meta = insp?.metadata || {};
  const code = String(insp?.code || "").toUpperCase();
  const name = String(insp?.name || "").toLowerCase();

  const platAllowed =
    meta.platform !== 0 &&
    meta.platform !== "0" &&
    meta.platform !== false &&
    meta.platform !== "false" &&
    code !== "PIPEGI" &&
    !name.includes("pipeline only");

  const pipeAllowed =
    meta.pipeline !== 0 &&
    meta.pipeline !== "0" &&
    meta.pipeline !== false &&
    meta.pipeline !== "false" &&
    code !== "PLATGI" &&
    !name.includes("platform only");

  if (structureType === "PLATFORM") return platAllowed;
  if (structureType === "PIPELINE") return pipeAllowed;
  return platAllowed || pipeAllowed;
}

/**
 * Inspection task mode classifiers (consistent with Jobpack module).
 */
export function isDivingTask(insp: any): boolean {
  const meta = insp?.metadata || {};
  const code = String(insp?.code || "").toUpperCase();

  if (meta.diving === 1 || meta.diving === "1" || meta.diving === true || meta.diving === "true") return true;
  if (meta.diving === 0 || meta.diving === "0" || meta.diving === false || meta.diving === "false") return false;
  if (meta.job_type?.toUpperCase().includes("DIVING") || meta.mode?.toUpperCase().includes("DIVING")) return true;

  if (code.startsWith("D") && !["DENSO", "DEBRIS", "DAMAGE"].includes(code)) return true;
  if ((code.startsWith("R") && !code.startsWith("RISER") && !code.startsWith("RB")) || code.startsWith("ROV") || code === "NAVIG" || code === "JTISI" || code === "ITISI") {
    return false;
  }
  return true;
}

export function isRovTask(insp: any): boolean {
  const meta = insp?.metadata || {};
  const code = String(insp?.code || "").toUpperCase();

  if (meta.rov === 1 || meta.rov === "1" || meta.rov === true || meta.rov === "true") return true;
  if (meta.rov === 0 || meta.rov === "0" || meta.rov === false || meta.rov === "false") return false;
  if (meta.job_type?.toUpperCase().includes("ROV") || meta.mode?.toUpperCase().includes("ROV")) return true;

  if ((code.startsWith("R") && !code.startsWith("RISER") && !code.startsWith("RB")) || code.startsWith("ROV") || code === "NAVIG" || code === "JTISI" || code === "ITISI") {
    return true;
  }
  if (code.startsWith("D") && !["DENSO", "DEBRIS", "DAMAGE"].includes(code)) {
    return false;
  }
  if (code === "MPI" || code === "EDDYC" || code === "HSTAT") {
    return false;
  }
  return true;
}
