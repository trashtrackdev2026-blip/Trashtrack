import type { AnalyticsPoint } from "./analytics-data.ts";
import type { AnalyticsPdfSection } from "./analytics-pdf-model.ts";

const percent = new Intl.NumberFormat("en-PH", { style: "percent", maximumFractionDigits: 1 });

export function percentage(value: number, total: number) {
  return total > 0 ? percent.format(value / total) : "N/A";
}

export function sumCounts(rows: AnalyticsPoint[]) {
  return rows.reduce((total, row) => total + row.value, 0);
}

export function reportCounts(rows: AnalyticsPoint[]) {
  return {
    total: rows.find(row => row.name === "Total reports")?.value ?? 0,
    resolved: rows.find(row => row.name === "Resolved")?.value ?? 0,
    pending: rows.find(row => row.name.startsWith("Pending"))?.value ?? 0,
    rejected: rows.find(row => row.name === "Rejected")?.value ?? 0,
  };
}

const categorySolutions: Record<string, string> = {
  "Garbage Overflow": "Review repeat overflow locations and check whether bin capacity or collection frequency needs to change.",
  "Illegal Dumping": "Inspect verified dumping locations and coordinate cleanup and follow-up with the barangay.",
  "Missed Collection": "Compare missed pickups with route and truck assignments, then schedule and communicate make-up collections.",
  Other: "Review the subjects of Other reports for recurring concerns and assign follow-up to the appropriate office.",
};

export function analyticsPdfResults(sections: AnalyticsPdfSection[]) {
  const results: string[] = [];
  const solutions: string[] = [];
  const summary = sections.find(section => section.kind === "summary");
  const categories = sections.find(section => section.kind === "categories")?.rows ?? [];
  const trend = sections.find(section => section.kind === "trend")?.rows ?? [];
  const collections = sections.find(section => section.kind === "collections")?.rows ?? [];

  if (summary) {
    const { total, resolved, pending, rejected } = reportCounts(summary.rows);
    if (total > 0) {
      results.push(`Of ${total} reports, ${resolved} were resolved (${percentage(resolved, total)}), ${pending} remain pending (${percentage(pending, total)}), and ${rejected} were rejected (${percentage(rejected, total)}).`);
      if (pending > 0) solutions.push("Review the oldest pending reports, assign each one an owner, and set a follow-up date.");
    }
  }

  const categorized = sumCounts(categories);
  if (categorized > 0) {
    const largestCount = Math.max(...categories.map(row => row.value));
    const leading = categories.filter(row => row.value === largestCount);
    const names = leading.map(row => row.name).join(", ");
    const share = percentage(largestCount, categorized);
    results.push(leading.length === 1
      ? `${names} was the most reported concern, with ${largestCount} submissions (${share} of categorized reports).`
      : `${names} tied for the most reports, with ${largestCount} submissions each (${share} each of categorized reports).`);
    solutions.push(leading.length === 1
      ? categorySolutions[leading[0].name] || "Review recurring locations and assign follow-up for the most reported concern."
      : "Review recurring locations and assign follow-up for each of the most reported concerns.");
  }

  const recorded = sumCounts(collections);
  if (recorded > 0) {
    const completed = collections.find(row => row.name === "Completed")?.value ?? 0;
    const followUp = collections.filter(row => row.name === "Failed" || row.name === "Unfinished");
    const incomplete = sumCounts(followUp);
    results.push(`${completed} of ${recorded} collection schedules with a recorded status were completed (${percentage(completed, recorded)}). ${incomplete} were failed or unfinished (${percentage(incomplete, recorded)}).`);
    if (incomplete > 0) solutions.push("Review the notes for failed or unfinished collections and assign a replacement schedule where needed.");
  }

  if (!summary && trend.some(row => row.value > 0)) {
    const highest = Math.max(...trend.map(row => row.value));
    const peaks = trend.filter(row => row.value === highest).map(row => row.name);
    results.push(peaks.length === 1
      ? `The highest monthly count in the chart was ${highest} in ${peaks[0]}.`
      : `The highest monthly count in the chart was ${highest}, shared by ${peaks.join(", ")}.`);
    solutions.push("Review the reports from the highest-count months for recurring concerns. Use complete months when comparing submission volumes.");
  }

  if (results.length && !solutions.length) {
    solutions.push(recorded > 0
      ? "Review active schedules and track collection outcomes as they are recorded."
      : "Continue monitoring report counts and record the action taken for each resolved concern.");
  }

  if (!results.length && sections.some(section => section.kind === "summary" || section.kind === "trend" || section.kind === "collections" || section.kind === "categories")) {
    results.push("No reports or collection outcomes were recorded for the selected data in this period.");
    solutions.push("Check the reporting period and confirm that records are up to date before setting priorities.");
  }

  return { results, solutions };
}
