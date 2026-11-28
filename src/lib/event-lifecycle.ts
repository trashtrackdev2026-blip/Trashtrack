import { eventDate } from "./certificate-data.ts";

function eventTimestamp(value: unknown) {
  if (value && typeof value === "object" && "toMillis" in value && typeof value.toMillis === "function") return value.toMillis() as number;
  return value instanceof Date ? value.getTime() : typeof value === "number" ? value
    : typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value) ? Date.parse(value) : NaN;
}

export function newestEventsFirst<T extends { id: string; status: string; date: string; dateISO?: string; createdAt?: unknown; publishedAt?: unknown }>(events: T[]): T[] {
  return events.map(event => {
    const published = eventTimestamp(event.publishedAt);
    const created = eventTimestamp(event.createdAt);
    if (event.status.toLowerCase() !== "draft" && Number.isFinite(published)) return { event, time: published, dated: true };
    if (Number.isFinite(created)) return { event, time: created, dated: true };
    // Older events may only have a scheduled date. Order them after timestamped posts.
    let time = 0;
    try { time = Date.parse(eventDate(event).iso); } catch { /* Missing legacy date. */ }
    return { event, time, dated: false };
  }).sort((a, b) => Number(b.dated) - Number(a.dated) || b.time - a.time || a.event.id.localeCompare(b.event.id))
    .map(({ event }) => event);
}

export function eventRegistrationClosed(event: Record<string, unknown>, now = Date.now()) {
  if (["draft", "completed", "complete", "finished", "archived", "cancelled", "canceled"].includes(String(event.status).trim().toLowerCase())) return true;
  try {
    const date = eventDate(event).iso;
    const times = String(event.time || "").match(/\b(?:[01]?\d|2[0-3]):[0-5]\d\b/g) || [];
    const end = typeof event.endTime === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(event.endTime) ? event.endTime : times.length >= 2 ? times.at(-1)! : "23:59";
    return Date.parse(date + "T" + end.padStart(5, "0") + ":00+08:00") < now;
  } catch { return false; }
}
