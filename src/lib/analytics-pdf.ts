import { renderAnalyticsPdf } from "./analytics-pdf-layout.ts";
import type { AnalyticsPdfOptions, AnalyticsPdfSection } from "./analytics-pdf-model.ts";
export type { AnalyticsPdfOptions, AnalyticsPdfSection } from "./analytics-pdf-model.ts";

export function buildAnalyticsPdf(sections: AnalyticsPdfSection[], notes: string[] = [], now = new Date(), options: AnalyticsPdfOptions = {}) {
  return renderAnalyticsPdf(sections, notes, now, options);
}

let artwork: Promise<NonNullable<AnalyticsPdfOptions["assets"]>> | undefined;
async function browserOptions(options: AnalyticsPdfOptions): Promise<AnalyticsPdfOptions> {
  if (options.assets) return options;
  artwork ??= Promise.all(["/images/pdf-brand.png", "/images/pdf-balete.jpg"].map(async path => {
    const response = await fetch(path);
    if (!response.ok) throw new Error("The report artwork could not load. Check your connection and try again.");
    return new Uint8Array(await response.arrayBuffer());
  })).then(([logo, landscape]) => ({ logo, landscape })).catch(error => { artwork = undefined; throw error; });
  return { ...options, assets: await artwork };
}

export async function downloadAnalyticsPdf(sections: AnalyticsPdfSection[], notes: string[] = [], name = "Analytics", options: AnalyticsPdfOptions = {}) {
  const bytes = await buildAnalyticsPdf(sections, notes, new Date(), await browserOptions(options));
  const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: "application/pdf" }));
  const anchor = document.createElement("a"); anchor.href = url; anchor.download = `TrashTrack-${name}.pdf`; anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export async function openPrintableAnalyticsPdf(sections: AnalyticsPdfSection[], notes: string[] = [], reservedPreview?: Window, options: AnalyticsPdfOptions = {}) {
  const preview = reservedPreview || window.open("about:blank", "_blank");
  if (!preview) throw new Error("Allow the PDF preview window to print selected records.");
  preview.opener = null;
  try {
    const bytes = await buildAnalyticsPdf(sections, notes, new Date(), await browserOptions(options));
    const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: "application/pdf" }));
    preview.location.replace(url);
    setTimeout(() => URL.revokeObjectURL(url), 10 * 60 * 1000);
  } catch (error) { preview.close(); throw error; }
}
