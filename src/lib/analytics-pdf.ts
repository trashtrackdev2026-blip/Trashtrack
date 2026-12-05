import { renderAnalyticsPdf } from "./analytics-pdf-layout.ts";
import { PDFDocument } from "pdf-lib";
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

export type PreparedAnalyticsPdf = { blob: Blob; pageCount: number };

/** The preview, download and print view share this exact generated document. */
export async function prepareAnalyticsPdf(sections: AnalyticsPdfSection[], notes: string[] = [], options: AnalyticsPdfOptions = {}): Promise<PreparedAnalyticsPdf> {
  const bytes = await buildAnalyticsPdf(sections, notes, new Date(), await browserOptions(options));
  const pdf = await PDFDocument.load(bytes);
  return { blob: new Blob([new Uint8Array(bytes)], { type: "application/pdf" }), pageCount: pdf.getPageCount() };
}

export function downloadPreparedAnalyticsPdf(pdf: PreparedAnalyticsPdf, name = "Analytics") {
  const url = URL.createObjectURL(pdf.blob);
  const anchor = document.createElement("a"); anchor.href = url; anchor.download = `TrashTrack-${name}.pdf`; anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function openPreparedAnalyticsPdf(pdf: PreparedAnalyticsPdf, preview: Window) {
  preview.opener = null;
  const url = URL.createObjectURL(pdf.blob);
  try { preview.location.replace(url); }
  catch (error) { URL.revokeObjectURL(url); throw error; }
  setTimeout(() => URL.revokeObjectURL(url), 10 * 60 * 1000);
}

export async function downloadAnalyticsPdf(sections: AnalyticsPdfSection[], notes: string[] = [], name = "Analytics", options: AnalyticsPdfOptions = {}) {
  downloadPreparedAnalyticsPdf(await prepareAnalyticsPdf(sections, notes, options), name);
}

export async function openPrintableAnalyticsPdf(sections: AnalyticsPdfSection[], notes: string[] = [], reservedPreview?: Window, options: AnalyticsPdfOptions = {}) {
  const preview = reservedPreview || window.open("about:blank", "_blank");
  if (!preview) throw new Error("Allow the PDF preview window to print selected records.");
  preview.opener = null;
  try {
    openPreparedAnalyticsPdf(await prepareAnalyticsPdf(sections, notes, options), preview);
  } catch (error) { preview.close(); throw error; }
}
