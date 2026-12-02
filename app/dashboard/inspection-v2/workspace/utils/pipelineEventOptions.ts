import pipelineEventDefaultsConfig from "@/utils/types/pipeline-event-defaults.json";

export interface PipelineEventDefaultEntry {
  eventName?: string;
  eventType?: string;
  eventPosition?: string;
  eventDescription?: string;
  findingType?: string;
  findings?: string;
}

const getDefaultEntries = (): PipelineEventDefaultEntry[] => {
  const raw = (pipelineEventDefaultsConfig as any)?.defaults;
  return raw ? Object.values(raw) : [];
};

const norm = (val?: string) => String(val || "").trim().toUpperCase();
const normCompact = (val?: string) => norm(val).replace(/\s+/g, "");

/**
 * Returns all unique Event Name options from the pipeline event menu defaults.
 */
export const getPipelineEventNameOptions = (): string[] => {
  const names = new Set<string>();
  for (const entry of getDefaultEntries()) {
    const n = norm(entry.eventName);
    if (n) names.add(n);
  }
  return Array.from(names);
};

/**
 * Returns unique Event Type options filtered by the selected Event Name
 * (or all Event Types if no Event Name is selected).
 */
export const getPipelineEventTypeOptions = (eventName?: string): string[] => {
  const evtName = norm(eventName);
  const entries = getDefaultEntries();
  const types = new Set<string>();

  for (const entry of entries) {
    if (evtName && norm(entry.eventName) !== evtName) continue;
    const t = norm(entry.eventType);
    if (!t) continue;
    // Skip typo duplicate "PHYSICALDAMAGE" when "PHYSICAL DAMAGE" exists
    if (t === "PHYSICALDAMAGE") continue;
    types.add(t);
  }

  if (evtName === "LINE CROSSING") {
    types.add("CONVENTIONAL");
  }

  return Array.from(types);
};

/**
 * Returns unique Event Position options for the given Event Name and Event Type.
 */
export const getPipelineEventPositionOptions = (eventName?: string, eventType?: string): string[] => {
  const evtName = norm(eventName);
  const evtType = norm(eventType);
  if (!evtName && !evtType) return [];

  const entries = getDefaultEntries();
  let matchedPositions: string[] = [];

  if (evtType) {
    const exactMatches = evtName
      ? entries.filter(
          (d) =>
            norm(d.eventName) === evtName &&
            (norm(d.eventType) === evtType || normCompact(d.eventType) === normCompact(evtType))
        )
      : [];

    const typeMatches =
      exactMatches.length > 0
        ? exactMatches
        : entries.filter(
            (d) => norm(d.eventType) === evtType || normCompact(d.eventType) === normCompact(evtType)
          );

    matchedPositions = typeMatches
      .map((d) => String(d.eventPosition || "").trim())
      .filter(Boolean);
  }

  // Dynamic modal positions from PipelineEventMenuPanel for Debris and Line Crossing
  if (evtName === "DEBRIS") {
    matchedPositions = [...matchedPositions, "PORT SIDE", "STARBOARD SIDE", "OVER", "UNDER"];
  } else if (
    evtName === "LINE CROSSING" ||
    evtType === "CROSSINGS & SUPPORTS" ||
    evtType === "CONVENTIONAL"
  ) {
    matchedPositions = [...matchedPositions, "OVER", "UNDER"];
  }

  return Array.from(new Set(matchedPositions));
};

/**
 * Resolves the matching default entry (description, findings, etc.) for a given
 * Event Name, Event Type, and optional Event Position.
 */
export const resolvePipelineEventDefault = (
  eventName?: string,
  eventType?: string,
  eventPosition?: string
): PipelineEventDefaultEntry | null => {
  const evtName = norm(eventName);
  const evtType = norm(eventType);
  const evtPos = norm(eventPosition);
  if (!evtName && !evtType) return null;

  const entries = getDefaultEntries();

  const candidates = entries.filter((d) => {
    const nameMatch = !evtName || norm(d.eventName) === evtName;
    const typeMatch =
      !evtType || norm(d.eventType) === evtType || normCompact(d.eventType) === normCompact(evtType);
    return nameMatch && typeMatch;
  });

  if (candidates.length === 0) return null;

  if (evtPos) {
    const posMatch = candidates.find((d) => norm(d.eventPosition) === evtPos);
    if (posMatch) return posMatch;
  }

  if (candidates.length === 1) return candidates[0];

  const emptyPosMatch = candidates.find((d) => !String(d.eventPosition || "").trim());
  return emptyPosMatch || null;
};

/**
 * Formats an event description template with KP and inspection method.
 */
export const formatPipelineEventDescription = (
  template?: string,
  kp?: string | number,
  inspMethod?: string
): string => {
  if (!template) return "";
  const kpStr = kp !== undefined && kp !== null && kp !== "" ? String(kp) : "0.000";
  return template
    .replace(/\{kp\}/g, kpStr)
    .replace(/\{inspMethod\}/g, inspMethod || "Visual");
};
