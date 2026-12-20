import { parseClientDate } from "@/utils/client-date";
import { ROV_MOVEMENT_BRANCHES, BELL_MOVEMENT_BRANCHES } from "@/app/dashboard/inspection-v2/workspace/constants";

export type MovementIssueType =
  | "Missing Movement Log"
  | "Missing Worksite Window"
  | "Movement Sequence Error"
  | "Inspection Outside Worksite Window";

export interface WorksiteWindow {
  startEpoch: number;
  endEpoch: number | null;
  startLabel: string;
  endLabel: string;
  startMovementType: string;
  endMovementType: string | null;
}

export interface MovementValidationIssue {
  id: string;
  mode: "ROV" | "Diving";
  diveCategory: "ROV" | "Air" | "Bell";
  issueType: MovementIssueType;
  jobNo: string;
  worksiteWindowLabel: string;
  componentQid: string;
  inspId?: number | null;
  movementId?: number | null;
  timestamp: string;
  details: string;
  recommendedDate?: string | null;
  recommendedTime?: string | null;
  rovJobId?: number | null;
  diveJobId?: number | null;
  jobInfo?: any;
  jobMovements?: any[];
  worksiteWindows?: WorksiteWindow[];
  rawRecord?: any;
  rawMovement?: any;
}

export function formatMovementDateTime(ts: string | null | undefined): string {
  if (!ts) return "—";
  const d = parseClientDate(ts);
  if (isNaN(d.getTime())) return String(ts);
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, "0");
  const min = String(d.getMinutes()).padStart(2, "0");
  const ss = String(d.getSeconds()).padStart(2, "0");
  return `${dd}-${mm}-${yyyy} ${hh}:${min}:${ss}`;
}

function formatDateYYYYMMDD(d: Date): string {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function formatTimeHHMMSS(d: Date): string {
  const hh = String(d.getHours()).padStart(2, "0");
  const min = String(d.getMinutes()).padStart(2, "0");
  const ss = String(d.getSeconds()).padStart(2, "0");
  return `${hh}:${min}:${ss}`;
}

export function normalizeMovementType(raw: string | null | undefined, category: "ROV" | "Air" | "Bell"): string {
  const s = String(raw || "").trim();
  const upper = s.toUpperCase();

  if (category === "ROV") {
    if (upper === "ROV_ON_HIRE" || upper === "ROV ON HIRE") return "Rov On Hire";
    if (upper === "ROV_DEPLOYED" || upper === "ROV_TRANSITING" || upper === "ROV LAUNCHED") return "Rov Launched";
    if (upper === "ROV_AT_WORKSITE" || upper === "ROV_WORKING" || upper === "ROV AT THE WORKSITE" || upper === "ROV AT WORKSITE")
      return "Rov at the Worksite";
    if (upper === "ROV_LEAVING_WORKSITE" || upper === "ROV LEAVING THE WORKSITE" || upper === "ROV LEAVING WORKSITE")
      return "Rov Leaving the Worksite";
    if (upper === "ROV_BACK_TO_TMS" || upper === "ROV BACK TO TMS") return "Rov Back to TMS";
    if (upper === "ROV_RECOVERED" || upper === "ROV RECOVERED") return "Rov Recovered";
    if (upper === "ROV_OFF_HIRE" || upper === "ROV OFF HIRE") return "Rov Off Hire";
    return s;
  }

  if (category === "Bell") {
    if (upper === "BELL_LAUNCHED" || upper === "LEFT SURFACE") return "Left Surface";
    if (upper === "BELL_AT_DEPTH" || upper === "BELL AT WORKING DEPTH") return "Bell at Working Depth";
    if (upper === "DIVER_EXITING_BELL" || upper === "DIVER LEFT BELL" || upper === "DIVER LOCKED OUT") return "Diver Locked Out";
    if (upper === "DIVER_RETURNING_TO_BELL" || upper === "DIVER RETURN BELL" || upper === "DIVER LOCKED IN") return "Diver Locked In";
    if (upper === "BELL_ASCENDING" || upper === "LEFT BOTTOM" || upper === "BELL LEFT BOTTOM") return "Bell Left Bottom";
    if (upper === "BELL_AT_SURFACE" || upper === "BELL ON SURFACE") return "Bell on Surface";
    if (upper === "BELL_MATED_TO_CHAMBER" || upper === "TUP COMPLETE") return "TUP Complete";
    return s;
  }

  // Air dive
  if (upper === "LEAVING_SURFACE" || upper === "LEFT SURFACE") return "Left Surface";
  if (upper === "AT_WORKSITE" || upper === "ARRIVED BOTTOM" || upper === "DIVER AT WORKSITE") {
    return upper === "ARRIVED BOTTOM" ? "Arrived Bottom" : "Diver at Worksite";
  }
  if (upper === "LEAVING_WORKSITE" || upper === "DIVER LEFT WORKSITE" || upper === "LEFT BOTTOM") {
    return upper === "LEFT BOTTOM" ? "Left Bottom" : "Diver Left Worksite";
  }
  if (upper === "BACK_TO_SURFACE" || upper === "ARRIVED SURFACE") return "Arrived Surface";
  return s;
}

export const AIR_MOVEMENT_BRANCHES: Record<string, string[]> = {
  "Awaiting Deployment": ["Left Surface"],
  "Left Surface": ["Arrived Bottom", "Diver at Worksite"],
  "Arrived Bottom": ["Diver at Worksite", "Diver Left Worksite", "Left Bottom"],
  "Diver at Worksite": ["Diver Left Worksite", "Left Bottom"],
  "Diver Left Worksite": ["Left Bottom", "Arrived Surface"],
  "Left Bottom": ["Arrived Surface"],
  "Arrived Surface": [],
};

export function getAllowedBranches(category: "ROV" | "Air" | "Bell"): Record<string, string[]> {
  if (category === "ROV") return ROV_MOVEMENT_BRANCHES;
  if (category === "Bell") return BELL_MOVEMENT_BRANCHES;
  return AIR_MOVEMENT_BRANCHES;
}

export function getStandardMovementOptions(category: "ROV" | "Air" | "Bell"): string[] {
  if (category === "ROV") {
    return [
      "Rov On Hire",
      "Rov Launched",
      "Rov at the Worksite",
      "Rov Leaving the Worksite",
      "Rov Back to TMS",
      "Rov Recovered",
      "Rov Off Hire",
    ];
  }
  if (category === "Bell") {
    return [
      "Left Surface",
      "Bell at Working Depth",
      "Diver Locked Out",
      "Diver Locked In",
      "Bell Left Bottom",
      "Bell on Surface",
      "TUP Complete",
    ];
  }
  return [
    "Left Surface",
    "Arrived Bottom",
    "Diver at Worksite",
    "Diver Left Worksite",
    "Left Bottom",
    "Arrived Surface",
  ];
}

export function isWorksiteStartMovement(rawType: string, category: "ROV" | "Air" | "Bell"): boolean {
  const norm = normalizeMovementType(rawType, category);
  if (category === "ROV") return norm === "Rov at the Worksite";
  if (category === "Bell") return norm === "Diver Locked Out";
  return norm === "Diver at Worksite" || norm === "Arrived Bottom";
}

export function isWorksiteEndMovement(rawType: string, category: "ROV" | "Air" | "Bell"): boolean {
  const norm = normalizeMovementType(rawType, category);
  if (category === "ROV") return norm === "Rov Leaving the Worksite";
  if (category === "Bell") return norm === "Diver Locked In";
  return norm === "Diver Left Worksite" || norm === "Left Bottom";
}

export function extractWorksiteWindows(sortedMovements: any[], category: "ROV" | "Air" | "Bell"): WorksiteWindow[] {
  const windows: WorksiteWindow[] = [];
  let openStart: { epoch: number; label: string; type: string } | null = null;

  for (const m of sortedMovements) {
    const d = parseClientDate(m.movement_time);
    if (isNaN(d.getTime())) continue;
    const epoch = d.getTime();
    const label = formatMovementDateTime(m.movement_time);

    if (isWorksiteStartMovement(m.movement_type, category)) {
      if (!openStart) {
        openStart = { epoch, label, type: m.movement_type };
      }
    } else if (isWorksiteEndMovement(m.movement_type, category)) {
      if (openStart) {
        windows.push({
          startEpoch: openStart.epoch,
          endEpoch: epoch,
          startLabel: openStart.label,
          endLabel: label,
          startMovementType: openStart.type,
          endMovementType: m.movement_type,
        });
        openStart = null;
      }
    }
  }

  if (openStart) {
    windows.push({
      startEpoch: openStart.epoch,
      endEpoch: null,
      startLabel: openStart.label,
      endLabel: "Active / Not Left",
      startMovementType: openStart.type,
      endMovementType: null,
    });
  }

  return windows;
}

export function analyzeMovementSequence(
  sortedMovements: any[],
  category: "ROV" | "Air" | "Bell"
): Map<number, { hasError: boolean; reasons: string[]; suggestedInsertBefore?: string }> {
  const result = new Map<number, { hasError: boolean; reasons: string[]; suggestedInsertBefore?: string }>();
  const branches = getAllowedBranches(category);

  let prevNorm: string | null = null;
  let prevEpoch: number | null = null;
  let prevLabel = "";
  let prevId: number | null = null;

  for (const m of sortedMovements) {
    const reasons: string[] = [];
    let suggestedInsertBefore: string | undefined;
    const norm = normalizeMovementType(m.movement_type, category);
    const d = parseClientDate(m.movement_time);
    const epoch = isNaN(d.getTime()) ? null : d.getTime();

    if (epoch !== null && prevEpoch !== null && epoch < prevEpoch) {
      reasons.push(`Timestamp (${formatMovementDateTime(m.movement_time)}) is earlier than previous movement #${prevId} (${prevLabel}).`);
    }

    if (prevNorm) {
      const allowedNext = branches[prevNorm];
      if (allowedNext && allowedNext.length > 0 && !allowedNext.includes(norm)) {
        // Check if it's a duplicate of the same state
        if (norm === prevNorm) {
          reasons.push(`Duplicate consecutive movement "${norm}" after #${prevId}.`);
        } else {
          reasons.push(
            `Sequence jump: "${norm}" cannot directly follow "${prevNorm}". Expected: ${allowedNext.join(" or ")}.`
          );
          suggestedInsertBefore = allowedNext[0];
        }
      } else if (allowedNext && allowedNext.length === 0) {
        reasons.push(`"${norm}" recorded after final movement "${prevNorm}" (#${prevId}).`);
      }
    } else {
      // First movement check
      const validStarts = branches["Awaiting Deployment"] || [];
      if (validStarts.length > 0 && !validStarts.includes(norm)) {
        reasons.push(
          `First movement is "${norm}", expected ${validStarts.join(" or ")} to start.`
        );
        suggestedInsertBefore = validStarts[0];
      }
    }

    result.set(Number(m.movement_id), {
      hasError: reasons.length > 0,
      reasons,
      suggestedInsertBefore,
    });

    prevNorm = norm;
    if (epoch !== null) {
      prevEpoch = epoch;
      prevLabel = formatMovementDateTime(m.movement_time);
    }
    prevId = Number(m.movement_id);
  }

  return result;
}

function parseInspectionDateTime(rec: any): Date | null {
  const dateStr = rec.inspection_date ? String(rec.inspection_date).trim() : "";
  const timeStr = rec.inspection_time ? String(rec.inspection_time).trim() : "";
  if (!dateStr && !timeStr) return null;

  // If inspection_time is already an ISO timestamp
  if (timeStr && (timeStr.includes("T") || /\d{4}-\d{2}-\d{2}/.test(timeStr))) {
    const d = parseClientDate(timeStr);
    if (!isNaN(d.getTime())) return d;
  }

  const timeMatch = timeStr.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  const dateMatch = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})/);

  if (dateMatch && timeMatch) {
    const d = new Date(
      Number(dateMatch[1]),
      Number(dateMatch[2]) - 1,
      Number(dateMatch[3]),
      Number(timeMatch[1]),
      Number(timeMatch[2]),
      Number(timeMatch[3] || 0)
    );
    return isNaN(d.getTime()) ? null : d;
  }

  if (dateStr) {
    const d = parseClientDate(dateStr);
    if (!isNaN(d.getTime())) {
      if (timeMatch) {
        d.setHours(Number(timeMatch[1]), Number(timeMatch[2]), Number(timeMatch[3] || 0), 0);
      }
      return d;
    }
  }
  return null;
}

export function validateDiveMovements(params: {
  records: any[];
  diveJobs: any[];
  rovJobs: any[];
  diveMovements: any[];
  rovMovements: any[];
}): MovementValidationIssue[] {
  const { records, diveJobs, rovJobs, diveMovements, rovMovements } = params;
  const issues: MovementValidationIssue[] = [];

  const diveMovsByJob = new Map<number, any[]>();
  (diveMovements || []).forEach((m) => {
    const id = Number(m.dive_job_id);
    if (!diveMovsByJob.has(id)) diveMovsByJob.set(id, []);
    diveMovsByJob.get(id)!.push(m);
  });

  const rovMovsByJob = new Map<number, any[]>();
  (rovMovements || []).forEach((m) => {
    const id = Number(m.rov_job_id);
    if (!rovMovsByJob.has(id)) rovMovsByJob.set(id, []);
    rovMovsByJob.get(id)!.push(m);
  });

  const processJob = (
    job: any,
    mode: "ROV" | "Diving",
    category: "ROV" | "Air" | "Bell",
    rawMovs: any[],
    jobRecs: any[]
  ) => {
    const jobId = mode === "ROV" ? job.rov_job_id : job.dive_job_id;
    const jobNo = mode === "ROV" ? job.deployment_no || `ROV #${jobId}` : job.dive_no || `DIVE #${jobId}`;
    const sortedMovs = [...rawMovs].sort((a, b) => {
      const da = parseClientDate(a.movement_time).getTime() || 0;
      const db = parseClientDate(b.movement_time).getTime() || 0;
      if (da !== db) return da - db;
      return Number(a.movement_id) - Number(b.movement_id);
    });

    const windows = extractWorksiteWindows(sortedMovs, category);
    const windowLabel =
      windows.length > 0
        ? windows.map((w) => `${w.startLabel} → ${w.endLabel}`).join(" | ")
        : "No Worksite Window";

    // 1. Missing Movement Log
    if (sortedMovs.length === 0) {
      if (jobRecs.length > 0) {
        issues.push({
          id: `${mode.toLowerCase()}-nomov-${jobId}`,
          mode,
          diveCategory: category,
          issueType: "Missing Movement Log",
          jobNo,
          worksiteWindowLabel: "No Movements Recorded",
          componentQid: `${jobRecs.length} record(s)`,
          timestamp: mode === "ROV" ? job.deployment_date || "—" : job.dive_date || "—",
          details: `${mode} job ${jobNo} has ${jobRecs.length} inspection record(s) but 0 movement log entries.`,
          rovJobId: mode === "ROV" ? jobId : null,
          diveJobId: mode === "Diving" ? jobId : null,
          jobInfo: job,
          jobMovements: [],
          worksiteWindows: [],
        });
      }
      return;
    }

    // 2. Movement Sequence Errors
    const seqDiag = analyzeMovementSequence(sortedMovs, category);
    sortedMovs.forEach((m) => {
      const diag = seqDiag.get(Number(m.movement_id));
      if (diag?.hasError) {
        issues.push({
          id: `${mode.toLowerCase()}-seq-${m.movement_id}`,
          mode,
          diveCategory: category,
          issueType: "Movement Sequence Error",
          jobNo,
          worksiteWindowLabel: windowLabel,
          componentQid: m.movement_type,
          movementId: m.movement_id,
          timestamp: formatMovementDateTime(m.movement_time),
          details: diag.reasons.join(" "),
          rovJobId: mode === "ROV" ? jobId : null,
          diveJobId: mode === "Diving" ? jobId : null,
          jobInfo: job,
          jobMovements: sortedMovs,
          worksiteWindows: windows,
          rawMovement: m,
        });
      }
    });

    // 3. Missing Worksite Window (has movements, but no worksite start recorded)
    if (windows.length === 0 && jobRecs.length > 0) {
      issues.push({
        id: `${mode.toLowerCase()}-noworksite-${jobId}`,
        mode,
        diveCategory: category,
        issueType: "Missing Worksite Window",
        jobNo,
        worksiteWindowLabel: "Missing Worksite Arrival",
        componentQid: `${jobRecs.length} record(s)`,
        timestamp: formatMovementDateTime(sortedMovs[0]?.movement_time),
        details: `${mode} job ${jobNo} has ${sortedMovs.length} movement(s) but no worksite arrival movement (${
          category === "ROV" ? "Rov at the Worksite" : category === "Bell" ? "Diver Locked Out" : "Diver at Worksite"
        }), so ${jobRecs.length} inspection record(s) cannot be verified at worksite.`,
        rovJobId: mode === "ROV" ? jobId : null,
        diveJobId: mode === "Diving" ? jobId : null,
        jobInfo: job,
        jobMovements: sortedMovs,
        worksiteWindows: [],
      });
    }

    // 4. Inspection Records Outside Worksite Window
    if (windows.length > 0) {
      jobRecs.forEach((rec) => {
        const inspDate = parseInspectionDateTime(rec);
        if (!inspDate) return;
        const inspEpoch = inspDate.getTime();
        const qid = (Array.isArray(rec.component) ? rec.component[0]?.q_id : rec.component?.q_id) || `Insp #${rec.insp_id}`;

        const isInside = windows.some((w) => {
          if (w.endEpoch !== null) {
            return inspEpoch >= w.startEpoch && inspEpoch <= w.endEpoch;
          }
          return inspEpoch >= w.startEpoch;
        });

        if (!isInside) {
          // Find nearest worksite window to recommend an auto time frame
          let nearest = windows[0];
          let minDist = Infinity;
          for (const w of windows) {
            const distStart = Math.abs(inspEpoch - w.startEpoch);
            const distEnd = w.endEpoch !== null ? Math.abs(inspEpoch - w.endEpoch) : Infinity;
            const d = Math.min(distStart, distEnd);
            if (d < minDist) {
              minDist = d;
              nearest = w;
            }
          }

          let recEpoch = nearest.startEpoch + 10000;
          if (nearest.endEpoch !== null) {
            if (inspEpoch > nearest.endEpoch) {
              recEpoch = Math.max(nearest.startEpoch + 5000, nearest.endEpoch - 10000);
            } else {
              recEpoch = Math.min(nearest.endEpoch - 5000, nearest.startEpoch + 10000);
            }
          }
          const recDateObj = new Date(recEpoch);

          issues.push({
            id: `${mode.toLowerCase()}-outworksite-${rec.insp_id}`,
            mode,
            diveCategory: category,
            issueType: "Inspection Outside Worksite Window",
            jobNo,
            worksiteWindowLabel: `${nearest.startLabel} → ${nearest.endLabel}`,
            componentQid: qid,
            inspId: rec.insp_id,
            timestamp: formatMovementDateTime(inspDate.toISOString()),
            details: `Inspection #${rec.insp_id} (${qid}) recorded at ${formatMovementDateTime(
              inspDate.toISOString()
            )} is outside worksite window (${nearest.startLabel} → ${nearest.endLabel}).`,
            recommendedDate: formatDateYYYYMMDD(recDateObj),
            recommendedTime: formatTimeHHMMSS(recDateObj),
            rovJobId: mode === "ROV" ? jobId : null,
            diveJobId: mode === "Diving" ? jobId : null,
            jobInfo: job,
            jobMovements: sortedMovs,
            worksiteWindows: windows,
            rawRecord: rec,
          });
        }
      });
    }
  };

  (diveJobs || []).forEach((job) => {
    const rawType = String(job.dive_type || "").toUpperCase();
    const category: "Air" | "Bell" = rawType.includes("BELL") || rawType.includes("SAT") ? "Bell" : "Air";
    const movs = diveMovsByJob.get(Number(job.dive_job_id)) || [];
    const jobRecs = (records || []).filter((r) => Number(r.dive_job_id) === Number(job.dive_job_id));
    processJob(job, "Diving", category, movs, jobRecs);
  });

  (rovJobs || []).forEach((job) => {
    const movs = rovMovsByJob.get(Number(job.rov_job_id)) || [];
    const jobRecs = (records || []).filter((r) => Number(r.rov_job_id) === Number(job.rov_job_id));
    processJob(job, "ROV", "ROV", movs, jobRecs);
  });

  return issues;
}
