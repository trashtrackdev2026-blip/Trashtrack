"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { AlertCircle, CalendarDays, CheckCircle2, Download, FileText, Layers3, LoaderCircle, Printer, RefreshCw, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import type { AnalyticsPdfSection, PreparedAnalyticsPdf } from "@/lib/analytics-pdf";
import type { ReportInsightEvidence } from "@/lib/analytics-data";
import { matchesReportInsightEvidence } from "@/lib/analytics-pdf-model";
import type { AnalyticsInterpretation } from "@/lib/analytics-pdf-model";
import { staffRequest } from "@/lib/staff-client";
import AnalyticsPdfPage from "./AnalyticsPdfPage";
import styles from "./analytics-pdf-dialog.module.css";

export type AnalyticsPdfExport = {
  title: string;
  filename: string;
  period: string;
  periodLabel: string;
  sections: AnalyticsPdfSection[];
  notes: string[];
  preferredAction: "download" | "print";
  insightEvidence?: ReportInsightEvidence;
  interpretation?: AnalyticsInterpretation & {period: string};
};

type PdfPreview = {
  report: AnalyticsPdfExport;
  interpretation: string | undefined;
  attempt: number;
} & ({ document: PreparedAnalyticsPdf; error?: never } | { error: string; document?: never });

export default function AnalyticsPdfDialog({ report, onClose }: {
  report: AnalyticsPdfExport;
  onClose: () => void;
}) {
  const cached = report.insightEvidence && report.interpretation?.period === report.period && matchesReportInsightEvidence(report.insightEvidence, report.interpretation.evidence) ? report.interpretation : undefined;
  const [page, setPage] = useState(1);
  const [preview, setPreview] = useState<PdfPreview | null>(null);
  const [previewAttempt, setPreviewAttempt] = useState(0);
  const [busy, setBusy] = useState<"download" | "print" | null>(null);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState("");
  const [includeInterpretation, setIncludeInterpretation] = useState(Boolean(report.insightEvidence));
  const [aiText, setAiText] = useState(cached?.text.trim() || "");
  const [aiError, setAiError] = useState("");
  const [aiAttempt, setAiAttempt] = useState(0);
  const aiRequest = useRef<Promise<AnalyticsInterpretation> | null>(cached ? Promise.resolve(cached) : null);
  const inFlight = useRef(false);
  const aiPending = includeInterpretation && !!report.insightEvidence && !aiText && !aiError;
  const interpretation = includeInterpretation ? aiText : undefined;
  const aiBlocked = aiPending || (includeInterpretation && !!aiError);
  const currentPreview = !aiBlocked && preview?.report === report && preview.interpretation === interpretation && preview.attempt === previewAttempt ? preview : null;
  const pdfPreview = currentPreview?.document ? currentPreview : null;
  const previewError = currentPreview?.error;
  const previewPending = !aiBlocked && !currentPreview;
  const currentPage = Math.min(page, pdfPreview?.document.pageCount ?? 1);

  useEffect(() => {
    if (!includeInterpretation || !report.insightEvidence) return;
    let active = true;
    // Keep Strict Mode and checkbox changes from sending duplicate AI requests.
    aiRequest.current ??= staffRequest<{text: string; evidence: ReportInsightEvidence}>("/api/analytics/insights", {period: report.period}).then(result => {
      if (!matchesReportInsightEvidence(report.insightEvidence!, result.evidence)) throw new Error("Report data changed. Close this export and reopen it to include an interpretation of the latest counts.");
      if (typeof result.text !== "string" || !result.text.trim()) throw new Error("No AI interpretation was returned. Retry or export without AI interpretation.");
      return result;
    });
    void aiRequest.current.then(result => { if (active) setAiText(result.text); }).catch(failure => {
      if (active) setAiError(failure instanceof Error ? failure.message : "AI interpretation could not be generated.");
    });
    return () => { active = false; };
  }, [includeInterpretation, report.period, report.insightEvidence, aiAttempt]);

  useEffect(() => {
    if (aiBlocked) return;
    let active = true;
    void import("@/lib/analytics-pdf").then(async ({ prepareAnalyticsPdf }) => {
      const document = await prepareAnalyticsPdf(report.sections, report.notes, {
        title: report.title, periodLabel: report.periodLabel, interpretation,
      });
      if (!active) return;
      setPreview({ report, interpretation, attempt: previewAttempt, document });
    }).catch(failure => {
      if (active) setPreview({ report, interpretation, attempt: previewAttempt,
        error: failure instanceof Error ? failure.message : "The PDF preview could not be prepared. Please try again." });
    });
    return () => { active = false; };
  }, [report, interpretation, aiBlocked, previewAttempt]);

  async function exportDocument(action: "download" | "print") {
    if (inFlight.current || !pdfPreview) return;
    inFlight.current = true;
    setBusy(action);
    setError("");
    setReceipt("");
    let printWindow: Window | null = null;
    try {
      // Reserve the print tab during the click so lazy loading cannot trigger popup blocking.
      if (action === "print") {
        printWindow = window.open("about:blank", "_blank");
        if (!printWindow) throw new Error("Your browser blocked the print view. Allow popups for TrashTrack or download the PDF instead.");
        printWindow.opener = null;
      }
      const { downloadPreparedAnalyticsPdf, openPreparedAnalyticsPdf } = await import("@/lib/analytics-pdf");
      if (action === "print") {
        openPreparedAnalyticsPdf(pdfPreview.document, printWindow!);
        setReceipt("Print view opened. Use the print button in the PDF tab.");
      } else {
        downloadPreparedAnalyticsPdf(pdfPreview.document, report.filename);
        setReceipt("Download started. Check your browser’s downloads for the PDF.");
      }
    } catch (failure) {
      printWindow?.close();
      setError(failure instanceof Error ? failure.message : "The PDF could not be prepared. Please try again.");
    } finally {
      inFlight.current = false;
      setBusy(null);
    }
  }

  const actionButton = (action: "download" | "print", primary: boolean) => (
    <Button type="button" variant={primary ? "default" : "outline"} className={primary ? styles.primary : styles.secondary}
      disabled={busy !== null || !pdfPreview} onClick={() => void exportDocument(action)}>
      {busy === action ? <LoaderCircle className={styles.spinner} aria-hidden="true" /> : action === "download" ? <Download aria-hidden="true" /> : <Printer aria-hidden="true" />}
      {busy === action ? "Preparing PDF…" : action === "download" ? "Download PDF" : "Open print view"}
    </Button>
  );

  return <Dialog open onOpenChange={open => { if (!open && !inFlight.current) onClose(); }}>
    <DialogContent className={`tt-themed-dialog ${styles.dialog}`} showCloseButton={busy === null}>
      <header className={styles.hero}>
        <div className={styles.brand}>
          <Image src="/images/trashtrack-brand.png" alt="" width={42} height={42} />
          <div><strong>TrashTrack</strong><span>BALETE MENRO</span></div>
        </div>
        <DialogTitle>{report.title}</DialogTitle>
        <DialogDescription>Review your report, then save a copy or open the print view.</DialogDescription>
      </header>

      <div className={styles.content} aria-busy={busy !== null}>
        <aside className={styles.details} aria-label="PDF export details">
          <div className={styles.file}><span className={styles.fileIcon}><FileText aria-hidden="true" /></span><div><strong>PDF document</strong><span>A4 · All selected data included</span></div></div>
          <dl className={styles.facts}>
            <div><dt><CalendarDays aria-hidden="true" />Reporting period</dt><dd>{report.periodLabel}</dd></div>
            <div><dt><Layers3 aria-hidden="true" />Included sections</dt><dd>{report.sections.length} {report.sections.length === 1 ? "section" : "sections"}</dd></div>
            <div><dt>File name</dt><dd className={styles.filename}>TrashTrack-{report.filename}.pdf</dd></div>
          </dl>
          <label className={styles.pagePicker}>Jump to a PDF page
            <select value={currentPage} disabled={!pdfPreview} onChange={event => setPage(Number(event.target.value))}>
              {pdfPreview ? Array.from({length: pdfPreview.document.pageCount}, (_, index) => <option key={index} value={index + 1}>Page {index + 1} of {pdfPreview.document.pageCount}</option>) : <option value={1}>Preparing pages…</option>}
            </select>
          </label>
          <p className={styles.help}>Your selected reporting period and applicable map filters are preserved in the PDF.</p>
          {report.insightEvidence && <div className={styles.aiOption}>
            <label><input type="checkbox" checked={includeInterpretation} disabled={busy !== null} onChange={event => setIncludeInterpretation(event.target.checked)} /><span>Include AI interpretation</span></label>
            <p>Explains the report counts for this reporting period.</p>
          </div>}
        </aside>

        <section className={styles.preview} aria-label="PDF document preview" aria-busy={aiPending || previewPending}>
          <div className={styles.previewLabel}><span>PDF PREVIEW</span><span>{pdfPreview ? `${pdfPreview.document.pageCount} ${pdfPreview.document.pageCount === 1 ? "PAGE" : "PAGES"}` : "PREPARING"}</span></div>
          {pdfPreview ? <div className={styles.paper}>
            <AnalyticsPdfPage key={`${includeInterpretation}-${currentPage}`} pdf={pdfPreview.document} page={currentPage} />
          </div> : <div className={styles.previewState}>
            {aiBlocked && aiError ? <>
              <Sparkles aria-hidden="true" /><h2>AI interpretation needs attention</h2>
              <p role="alert" className={styles.error}>{aiError}</p>
              <Button type="button" variant="outline" size="sm" onClick={() => {aiRequest.current=null;setAiText("");setAiError("");setAiAttempt(value=>value+1);}}><RefreshCw aria-hidden="true" />Retry interpretation</Button>
              <p>You can uncheck “Include AI interpretation” to preview and export the report on its own.</p>
            </> : previewError ? <>
              <AlertCircle aria-hidden="true" /><h2>Unable to prepare the PDF</h2><p role="alert" className={styles.error}>{previewError}</p>
              <Button type="button" variant="outline" size="sm" onClick={() => setPreviewAttempt(value => value + 1)}><RefreshCw aria-hidden="true" />Retry preview</Button>
            </> : <>
              <LoaderCircle className={styles.spinner} aria-hidden="true" /><h2>{aiPending ? "Reading report trends…" : "Preparing your report…"}</h2>
              <p role="status">{aiPending ? "The interpretation will appear inside your PDF." : "Laying out the charts, tables and report pages."}</p>
            </>}
          </div>}
          <p className={styles.previewCaption}>This is the PDF used for download and print, including every selected record{includeInterpretation && report.insightEvidence ? " and the AI interpretation" : ""}.</p>
        </section>
      </div>

      <footer className={styles.footer}>
        <div className={styles.status}>
          {error ? <p role="alert" className={styles.error}><AlertCircle aria-hidden="true" />{error}</p> :
            <p role="status">{receipt ? <CheckCircle2 aria-hidden="true" /> : <FileText aria-hidden="true" />}{aiPending ? "Preparing AI interpretation…" : includeInterpretation && aiError ? "AI interpretation needs attention." : previewError ? "PDF preview needs attention." : previewPending || busy ? "Preparing your PDF…" : receipt || "Ready to export from TrashTrack."}</p>}
        </div>
        <div className={styles.actions}>
          {actionButton(report.preferredAction === "download" ? "print" : "download", false)}
          {actionButton(report.preferredAction, true)}
        </div>
      </footer>
    </DialogContent>
  </Dialog>;
}
