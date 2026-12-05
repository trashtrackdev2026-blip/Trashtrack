"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { AlertCircle, CalendarDays, CheckCircle2, Download, FileText, Layers3, LoaderCircle, Printer, RefreshCw, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import type { AnalyticsPdfSection } from "@/lib/analytics-pdf";
import type { ReportInsightEvidence } from "@/lib/analytics-data";
import { matchesReportInsightEvidence } from "@/lib/analytics-pdf-model";
import type { AnalyticsInterpretation } from "@/lib/analytics-pdf-model";
import { staffRequest } from "@/lib/staff-client";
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

export default function AnalyticsPdfDialog({ report, onClose }: {
  report: AnalyticsPdfExport;
  onClose: () => void;
}) {
  const cached = report.insightEvidence && report.interpretation?.period === report.period && matchesReportInsightEvidence(report.insightEvidence, report.interpretation.evidence) ? report.interpretation : undefined;
  const [sectionIndex, setSectionIndex] = useState(0);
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
  const section = report.sections[sectionIndex];
  const records = section?.records;
  const rows = section?.rows ?? [];
  const largest = Math.max(1, ...rows.map(row => row.value));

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

  async function exportDocument(action: "download" | "print") {
    if (inFlight.current || aiPending || (includeInterpretation && aiError)) return;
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
      const { downloadAnalyticsPdf, openPrintableAnalyticsPdf } = await import("@/lib/analytics-pdf");
      const options = { title: report.title, periodLabel: report.periodLabel, interpretation: includeInterpretation ? aiText : undefined };
      if (action === "print") {
        await openPrintableAnalyticsPdf(report.sections, report.notes, printWindow!, options);
        setReceipt("Print view opened. Use the print button in the PDF tab.");
      } else {
        await downloadAnalyticsPdf(report.sections, report.notes, report.filename, options);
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
      disabled={busy !== null || aiPending || (includeInterpretation && !!aiError)} onClick={() => void exportDocument(action)}>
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
          <label className={styles.sectionPicker}>Preview a section
            <select value={sectionIndex} onChange={event => setSectionIndex(Number(event.target.value))}>
              {report.sections.map((item, index) => <option key={index} value={index}>{item.title}</option>)}
            </select>
          </label>
          <p className={styles.help}>Your selected reporting period and applicable map filters are preserved in the PDF.</p>
          {report.insightEvidence && <div className={styles.aiOption}>
            <label><input type="checkbox" checked={includeInterpretation} disabled={busy !== null} onChange={event => setIncludeInterpretation(event.target.checked)} /><span>Include AI interpretation</span></label>
            <p>Explains the report counts for this reporting period.</p>
          </div>}
        </aside>

        <section className={styles.preview} aria-label="Report data preview">
          <div className={styles.previewLabel}><span>REPORT PREVIEW</span><span>{sectionIndex + 1} / {report.sections.length}</span></div>
          <article className={styles.paper}>
            <header className={styles.paperHeader}><span>TRASHTRACK / BALETE, BATANGAS</span><FileText aria-hidden="true" /></header>
            <h2>{section?.title}</h2>
            <p className={styles.paperPeriod}>{report.periodLabel} · Philippine time</p>
            {records ? <>
              <div className={styles.tableScroll}><table>
                <thead><tr>{["Submitted", "Reference", "Barangay", "Concern", "Status"].map(label => <th key={label}>{label}</th>)}</tr></thead>
                <tbody>{records.slice(0, 6).map((record, index) => <tr key={index}><td>{record.date}</td><td>{record.reference}</td><td>{record.barangay}</td><td>{record.type}</td><td>{record.status}</td></tr>)}</tbody>
              </table></div>
              <p className={styles.previewNote}>{records.length ? `Showing ${Math.min(6, records.length)} of ${records.length} records. Every record is included in the PDF.` : "No report records for this period."}</p>
            </> : rows.length ? <>
              <dl className={styles.chart}>{rows.slice(0, 8).map((row, index) => <div key={index}>
                <dt>{row.name}</dt><dd>{row.value.toLocaleString("en-PH")}</dd>
                <div className={styles.track} aria-hidden="true"><span style={{ width: `${Math.max(0, row.value / largest * 100)}%` }} /></div>
              </div>)}</dl>
              {rows.length > 8 && <p className={styles.previewNote}>Showing 8 of {rows.length} entries. Every entry is included in the PDF.</p>}
            </> : <p className={styles.previewNote}>No data for this period.</p>}
            <footer className={styles.paperFooter}>Municipal Environment and Natural Resources Office</footer>
          </article>
          {includeInterpretation && report.insightEvidence && <section className={styles.aiPreview} aria-label="PDF AI interpretation">
            <h3><Sparkles aria-hidden="true" />AI interpretation</h3>
            {aiPending && <p role="status"><LoaderCircle className={styles.spinner} aria-hidden="true" />Reading report trends…</p>}
            {aiText && !aiError && <p className={styles.aiAnswer}>{aiText}</p>}
            {aiError && <><p role="alert" className={styles.error}>{aiError}</p><Button type="button" variant="outline" size="sm" onClick={() => {aiRequest.current=null;setAiText("");setAiError("");setAiAttempt(value=>value+1);}}><RefreshCw aria-hidden="true" />Retry interpretation</Button><p>You can uncheck “Include AI interpretation” to export the report on its own.</p></>}
          </section>}
          <p className={styles.previewCaption}>Data preview. The PDF includes all selected sections and explanatory notes.</p>
        </section>
      </div>

      <footer className={styles.footer}>
        <div className={styles.status}>
          {error ? <p role="alert" className={styles.error}><AlertCircle aria-hidden="true" />{error}</p> :
            <p role="status">{receipt ? <CheckCircle2 aria-hidden="true" /> : <FileText aria-hidden="true" />}{aiPending ? "Preparing AI interpretation…" : includeInterpretation && aiError ? "AI interpretation needs attention." : busy ? "Preparing your PDF…" : receipt || "Ready to export from TrashTrack."}</p>}
        </div>
        <div className={styles.actions}>
          {actionButton(report.preferredAction === "download" ? "print" : "download", false)}
          {actionButton(report.preferredAction, true)}
        </div>
      </footer>
    </DialogContent>
  </Dialog>;
}
