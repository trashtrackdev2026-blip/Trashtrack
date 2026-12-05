import type { AnalyticsPoint, ReportInsightEvidence } from "./analytics-data.ts";
import type { AnalyticsRecordRow } from "./analytics-period.ts";

export type AnalyticsPdfSection = {
  title: string;
  kind?: "summary" | "trend" | "categories" | "events" | "collections" | "barangays" | "resolutions" | "records";
  rows: AnalyticsPoint[];
  records?: AnalyticsRecordRow[];
  barangays?: { name: string; total: number; resolved: number; pending: number }[];
};
export type AnalyticsPdfOptions = {
  title?: string;
  periodLabel?: string;
  interpretation?: string;
  assets?: { logo: Uint8Array; landscape: Uint8Array };
};
export type AnalyticsInterpretation = { text: string; evidence: ReportInsightEvidence };

/** Reject a stale AI answer, including a status-only change with unchanged report totals. */
export function matchesReportInsightEvidence(expected: ReportInsightEvidence, actual: unknown): boolean {
  if (!actual || typeof actual !== "object") return false;
  const value = actual as Record<string, unknown>;
  if (value.totalReports !== expected.totalReports || !expected.counts || !value.counts || typeof value.counts !== "object") return false;
  const counts = value.counts as Record<string, unknown>;
  for (const key of ["pendingReports", "resolvedReports", "rejectedReports"] as const) {
    if (counts[key] !== expected.counts[key]) return false;
  }
  const points = (input: unknown): string | null => {
    if (!Array.isArray(input) || input.some(point => !point || typeof point.name !== "string" || !Number.isSafeInteger(point.value) || point.value < 0)) return null;
    return JSON.stringify(input.map(({ name, value }) => [name, value]).sort((a, b) => String(a[0]).localeCompare(String(b[0]))));
  };
  return points(value.categories) !== null && points(value.categories) === points(expected.categories) &&
    points(value.months) !== null && points(value.months) === points(expected.months);
}
