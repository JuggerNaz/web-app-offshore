import { parseClientDate } from "@/utils/client-date";

export type VideoLogIssueType =
  | "Missing Video Log"
  | "Outside Job Timeline"
  | "Inconsistent Sequence"
  | "Unlinked Inspection Record"
  | "Timestamp / Counter Error";

export interface VideoLogIssue {
  id: string;
  mode: "ROV" | "Diving";
  issueType: VideoLogIssueType;
  jobNo: string;
  tapeNo: string;
  chapterNo: string;
  componentQid: string;
  inspId?: number | null;
  videoLogId?: number | null;
  timestamp: string;
  timeline: string;
  details: string;
  rovJobId?: number | null;
  diveJobId?: number | null;
  rawRecord?: any;
  rawLog?: any;
  jobInfo?: any;
  jobTapes?: any[];
  jobRecords?: any[];
}

function formatLocalDateTime(ts: string | null | undefined): string {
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

function formatCounterTime(sec: number | null | undefined): string {
  if (sec === null || sec === undefined || isNaN(Number(sec))) return "—";
  const total = Math.max(0, Math.floor(Number(sec)));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function normalizeTimeToSeconds(timeStr: string | null | undefined): number | null {
  if (!timeStr) return null;
  // Handle ISO timestamp or HH:MM:SS / HH:MM
  const str = String(timeStr).trim();
  const timeMatch = str.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (!timeMatch) return null;
  const h = parseInt(timeMatch[1], 10);
  const m = parseInt(timeMatch[2], 10);
  const s = timeMatch[3] ? parseInt(timeMatch[3], 10) : 0;
  if (isNaN(h) || isNaN(m) || isNaN(s)) return null;
  return h * 3600 + m * 60 + s;
}

function isTimeInRange(targetSec: number, startSec: number, endSec: number): boolean {
  if (endSec >= startSec) {
    return targetSec >= startSec && targetSec <= endSec;
  }
  // Overnight job (e.g. 23:00 -> 02:00)
  return targetSec >= startSec || targetSec <= endSec;
}

export function validateVideoLogs(params: {
  records: any[];
  diveJobs: any[];
  rovJobs: any[];
  tapes: any[];
  videoLogs: any[];
}): VideoLogIssue[] {
  const { records, diveJobs, rovJobs, tapes, videoLogs } = params;
  const issues: VideoLogIssue[] = [];

  const diveJobMap = new Map<number, any>();
  (diveJobs || []).forEach((j) => diveJobMap.set(Number(j.dive_job_id), j));

  const rovJobMap = new Map<number, any>();
  (rovJobs || []).forEach((j) => rovJobMap.set(Number(j.rov_job_id), j));

  const tapeMap = new Map<number, any>();
  (tapes || []).forEach((t) => tapeMap.set(Number(t.tape_id), t));

  const recMap = new Map<number, any>();
  (records || []).forEach((r) => recMap.set(Number(r.insp_id), r));

  const logsByInspectionId = new Map<number, any[]>();
  const logsByTapeId = new Map<number, any[]>();

  (videoLogs || []).forEach((log) => {
    if (log.inspection_id) {
      const iid = Number(log.inspection_id);
      if (!logsByInspectionId.has(iid)) logsByInspectionId.set(iid, []);
      logsByInspectionId.get(iid)!.push(log);
    }
    if (log.tape_id) {
      const tid = Number(log.tape_id);
      if (!logsByTapeId.has(tid)) logsByTapeId.set(tid, []);
      logsByTapeId.get(tid)!.push(log);
    }
  });

  // 1. Check Dive Jobs & ROV Jobs for missing video logs or missing timeline bounds
  (diveJobs || []).forEach((job) => {
    const jobTapes = (tapes || []).filter((t) => Number(t.dive_job_id) === Number(job.dive_job_id));
    const jobLogsCount = jobTapes.reduce(
      (acc, t) => acc + (logsByTapeId.get(Number(t.tape_id))?.length || 0),
      0
    );
    const jobRecs = (records || []).filter((r) => Number(r.dive_job_id) === Number(job.dive_job_id));

    if (jobRecs.length > 0 && jobLogsCount === 0) {
      issues.push({
        id: `dive-nolog-${job.dive_job_id}`,
        mode: "Diving",
        issueType: "Missing Video Log",
        jobNo: job.dive_no || `DIVE #${job.dive_job_id}`,
        tapeNo: jobTapes.map((t) => t.tape_no).join(", ") || "No Tape",
        chapterNo: jobTapes.map((t) => t.chapter_no).filter(Boolean).join(", ") || "—",
        componentQid: `${jobRecs.length} record(s)`,
        timestamp: job.dive_date || "—",
        timeline: `${job.start_time || "?"} - ${job.end_time || "?"}`,
        details: `Dive ${job.dive_no || job.dive_job_id} has ${jobRecs.length} inspection record(s) but 0 video log entries.`,
        diveJobId: job.dive_job_id,
        jobInfo: job,
        jobTapes,
        jobRecords: jobRecs,
      });
    }
  });

  (rovJobs || []).forEach((job) => {
    const jobTapes = (tapes || []).filter((t) => Number(t.rov_job_id) === Number(job.rov_job_id));
    const jobLogsCount = jobTapes.reduce(
      (acc, t) => acc + (logsByTapeId.get(Number(t.tape_id))?.length || 0),
      0
    );
    const jobRecs = (records || []).filter((r) => Number(r.rov_job_id) === Number(job.rov_job_id));

    if (jobRecs.length > 0 && jobLogsCount === 0) {
      issues.push({
        id: `rov-nolog-${job.rov_job_id}`,
        mode: "ROV",
        issueType: "Missing Video Log",
        jobNo: job.deployment_no || `ROV #${job.rov_job_id}`,
        tapeNo: jobTapes.map((t) => t.tape_no).join(", ") || "No Tape",
        chapterNo: jobTapes.map((t) => t.chapter_no).filter(Boolean).join(", ") || "—",
        componentQid: `${jobRecs.length} record(s)`,
        timestamp: job.deployment_date || "—",
        timeline: `${job.start_time || "?"} - ${job.end_time || "?"}`,
        details: `ROV Deployment ${job.deployment_no || job.rov_job_id} has ${jobRecs.length} inspection record(s) but 0 video log entries.`,
        rovJobId: job.rov_job_id,
        jobInfo: job,
        jobTapes,
        jobRecords: jobRecs,
      });
    }
  });

  // 2. Check each Inspection Record for:
  //    a) Link to a Video Log (inspection_id match)
  //    b) Record timestamp within Dive/ROV start & end timeline
  (records || []).forEach((rec) => {
    const isRov = Boolean(rec.rov_job_id);
    const isDive = Boolean(rec.dive_job_id);
    if (!isRov && !isDive) return;

    const mode: "ROV" | "Diving" = isRov ? "ROV" : "Diving";
    const job = isRov ? rovJobMap.get(Number(rec.rov_job_id)) : diveJobMap.get(Number(rec.dive_job_id));
    const jobNo = isRov
      ? job?.deployment_no || `ROV #${rec.rov_job_id}`
      : job?.dive_no || `DIVE #${rec.dive_job_id}`;
    const tape = rec.tape_id ? tapeMap.get(Number(rec.tape_id)) : null;
    const tapeNo = tape?.tape_no || rec.inspection_data?.tape_no || "Unassigned";
    const chapterNo = String(tape?.chapter_no ?? rec.inspection_data?.chapter_no ?? rec.inspection_data?.chapter ?? "—");
    const compObj = Array.isArray(rec.component) ? rec.component[0] : rec.component;
    const componentQid = compObj?.q_id || `REC #${rec.insp_id}`;
    const timeline = job ? `${job.start_time || "?"} - ${job.end_time || "?"}` : "No Job Timeline";
    const recTimeDisplay =
      rec.inspection_date && /^\d{4}-\d{2}-\d{2}$/.test(String(rec.inspection_date))
        ? `${String(rec.inspection_date).split("-").reverse().join("-")} ${rec.inspection_time || ""}`.trim()
        : `${rec.inspection_date || ""} ${rec.inspection_time || ""}`.trim() || "No Timestamp";

    // 2a. Check if inspection record is linked to a video log
    const linkedLogs = logsByInspectionId.get(Number(rec.insp_id)) || [];
    if (linkedLogs.length === 0) {
      issues.push({
        id: `unlinked-rec-${rec.insp_id}`,
        mode,
        issueType: "Unlinked Inspection Record",
        jobNo,
        tapeNo,
        chapterNo,
        componentQid,
        inspId: rec.insp_id,
        timestamp: recTimeDisplay,
        timeline,
        details: `Inspection #${rec.insp_id} (${componentQid}) is not linked to any video log entry.`,
        rovJobId: rec.rov_job_id,
        diveJobId: rec.dive_job_id,
        rawRecord: rec,
      });
    } else if (rec.tape_id) {
      const hasTapeMismatch = linkedLogs.some((l) => Number(l.tape_id) !== Number(rec.tape_id));
      if (hasTapeMismatch) {
        issues.push({
          id: `tape-mismatch-${rec.insp_id}`,
          mode,
          issueType: "Unlinked Inspection Record",
          jobNo,
          tapeNo,
          chapterNo,
          componentQid,
          inspId: rec.insp_id,
          timestamp: recTimeDisplay,
          timeline,
          details: `Inspection #${rec.insp_id} tape_id (${rec.tape_id}) does not match its linked video log tape.`,
          rovJobId: rec.rov_job_id,
          diveJobId: rec.dive_job_id,
          rawRecord: rec,
        });
      }
    }

    // 2b. Check if inspection record falls within Dive/ROV start & end timeline
    if (job && job.start_time && job.end_time) {
      const startSec = normalizeTimeToSeconds(job.start_time);
      const endSec = normalizeTimeToSeconds(job.end_time);
      const recSec = normalizeTimeToSeconds(rec.inspection_time);

      if (recSec === null) {
        issues.push({
          id: `missing-time-${rec.insp_id}`,
          mode,
          issueType: "Timestamp / Counter Error",
          jobNo,
          tapeNo,
          chapterNo,
          componentQid,
          inspId: rec.insp_id,
          timestamp: recTimeDisplay,
          timeline,
          details: `Inspection #${rec.insp_id} (${componentQid}) is missing a valid inspection_time to verify against ${jobNo} timeline.`,
          rovJobId: rec.rov_job_id,
          diveJobId: rec.dive_job_id,
          rawRecord: rec,
        });
      } else if (startSec !== null && endSec !== null && !isTimeInRange(recSec, startSec, endSec)) {
        issues.push({
          id: `outside-timeline-${rec.insp_id}`,
          mode,
          issueType: "Outside Job Timeline",
          jobNo,
          tapeNo,
          chapterNo,
          componentQid,
          inspId: rec.insp_id,
          timestamp: recTimeDisplay,
          timeline,
          details: `Inspection #${rec.insp_id} time (${rec.inspection_time}) is outside ${jobNo} timeline (${job.start_time} – ${job.end_time}).`,
          rovJobId: rec.rov_job_id,
          diveJobId: rec.dive_job_id,
          rawRecord: rec,
        });
      }
    }
  });

  // 3. Check Video Log timestamps & sequence consistency per tape
  logsByTapeId.forEach((tapeLogs, tapeId) => {
    const tape = tapeMap.get(tapeId);
    const isRov = Boolean(tape?.rov_job_id);
    const mode: "ROV" | "Diving" = isRov ? "ROV" : "Diving";
    const job = isRov ? rovJobMap.get(Number(tape?.rov_job_id)) : diveJobMap.get(Number(tape?.dive_job_id));
    const jobNo = isRov
      ? job?.deployment_no || (tape?.rov_job_id ? `ROV #${tape.rov_job_id}` : "N/A")
      : job?.dive_no || (tape?.dive_job_id ? `DIVE #${tape.dive_job_id}` : "N/A");
    const tapeNo = tape?.tape_no || `TAPE #${tapeId}`;
    const chapterNo = String(tape?.chapter_no ?? "—");
    const timeline = job ? `${job.start_time || "?"} - ${job.end_time || "?"}` : "—";

    const sorted = [...tapeLogs].sort((a, b) =>
      String(a.event_time || "").localeCompare(String(b.event_time || ""))
    );

    let prevCounter: number | null = null;
    let prevEventType = "";

    sorted.forEach((log) => {
      const linkedRec = log.inspection_id ? recMap.get(Number(log.inspection_id)) : null;
      const compObj = linkedRec ? (Array.isArray(linkedRec.component) ? linkedRec.component[0] : linkedRec.component) : null;
      const componentQid = compObj?.q_id || (log.inspection_id ? `REC #${log.inspection_id}` : log.event_type || "LOG");
      const evUpper = String(log.event_type || "").toUpperCase();
      const isNewChapter =
        evUpper === "NEW_LOG_START" ||
        evUpper === "CHAPTER_START" ||
        evUpper === "START" ||
        prevEventType === "END";

      if (isNewChapter) {
        prevCounter = null;
      }

      // Check timecode_end < timecode_start or counter_end < counter_start
      if (
        log.tape_counter_start !== null &&
        log.tape_counter_end !== null &&
        Number(log.tape_counter_end) < Number(log.tape_counter_start)
      ) {
        issues.push({
          id: `counter-rev-${log.video_log_id}`,
          mode,
          issueType: "Timestamp / Counter Error",
          jobNo,
          tapeNo,
          chapterNo,
          componentQid,
          inspId: log.inspection_id,
          videoLogId: log.video_log_id,
          timestamp: formatLocalDateTime(log.event_time),
          timeline,
          details: `Video log #${log.video_log_id} on ${tapeNo} has counter_end (${formatCounterTime(log.tape_counter_end)}) < counter_start (${formatCounterTime(log.tape_counter_start)}).`,
          rovJobId: tape?.rov_job_id,
          diveJobId: tape?.dive_job_id,
          rawLog: log,
        });
      }

      // Check NEW_LOG_START should start at 00:00:00
      const currStart = log.tape_counter_start !== null ? Number(log.tape_counter_start) : null;
      if (evUpper === "NEW_LOG_START" && currStart !== null && currStart !== 0) {
        issues.push({
          id: `start-nonzero-${log.video_log_id}`,
          mode,
          issueType: "Timestamp / Counter Error",
          jobNo,
          tapeNo,
          chapterNo,
          componentQid,
          inspId: log.inspection_id,
          videoLogId: log.video_log_id,
          timestamp: formatLocalDateTime(log.event_time),
          timeline,
          details: `NEW_LOG_START #${log.video_log_id} on ${tapeNo} should start at 00:00:00 (currently ${formatCounterTime(currStart)}).`,
          rovJobId: tape?.rov_job_id,
          diveJobId: tape?.dive_job_id,
          rawLog: log,
        });
      }

      // Check backward counter sequence across chronological logs within the same chapter
      if (!isNewChapter && currStart !== null && prevCounter !== null && currStart < prevCounter) {
        issues.push({
          id: `seq-back-${log.video_log_id}`,
          mode,
          issueType: "Inconsistent Sequence",
          jobNo,
          tapeNo,
          chapterNo,
          componentQid,
          inspId: log.inspection_id,
          videoLogId: log.video_log_id,
          timestamp: formatLocalDateTime(log.event_time),
          timeline,
          details: `Video log #${log.video_log_id} counter (${formatCounterTime(currStart)}) goes backward after previous log (${formatCounterTime(prevCounter)}) on ${tapeNo}.`,
          rovJobId: tape?.rov_job_id,
          diveJobId: tape?.dive_job_id,
          rawLog: log,
        });
      }
      if (log.tape_counter_end !== null) {
        prevCounter = Number(log.tape_counter_end);
      } else if (currStart !== null) {
        prevCounter = currStart;
      }
      prevEventType = evUpper;
    });
  });

  return issues;
}
