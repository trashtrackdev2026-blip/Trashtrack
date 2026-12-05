"use client";

import { useEffect, useId, useRef, useState } from "react";
import { AlertCircle, LoaderCircle, RefreshCw } from "lucide-react";
import type { PDFDocumentLoadingTask, RenderTask } from "pdfjs-dist";
import type { PreparedAnalyticsPdf } from "@/lib/analytics-pdf";
import { Button } from "@/components/ui/button";
import styles from "./analytics-pdf-dialog.module.css";

type PageResult = { pdf: PreparedAnalyticsPdf; page: number; attempt: number } & ({ text: string; error?: never } | { error: string; text?: never });

export default function AnalyticsPdfPage({ pdf, page }: { pdf: PreparedAnalyticsPdf; page: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const textId = useId();
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<PageResult | null>(null);
  const current = result?.pdf === pdf && result.page === page && result.attempt === attempt ? result : null;
  const ready = current?.text !== undefined;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let active = true;
    let loading: PDFDocumentLoadingTask | undefined;
    let rendering: RenderTask | undefined;
    void (async () => {
      // Load the renderer only when the report dialog has a PDF to display.
      const pdfjs = await import("pdfjs-dist");
      if (!active) return;
      pdfjs.GlobalWorkerOptions.workerSrc = `/pdfjs/pdf.worker-${pdfjs.version}.min.mjs`;
      const data = new Uint8Array(await pdf.blob.arrayBuffer());
      if (!active) return;
      loading = pdfjs.getDocument({ data, standardFontDataUrl: "/pdfjs/standard_fonts/", useSystemFonts: false });
      const document = await loading.promise;
      if (!active) return;
      const sheet = await document.getPage(page);
      if (!active) return;
      const viewport = sheet.getViewport({ scale: 2 });
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      rendering = sheet.render({ canvas, viewport });
      const [, content] = await Promise.all([rendering.promise, sheet.getTextContent()]);
      if (active) setResult({ pdf, page, attempt, text: content.items.map(item => "str" in item ? item.str : "").join(" ") });
    })().catch(failure => {
      if (active) setResult({ pdf, page, attempt, error: failure instanceof Error ? failure.message : "This page could not be displayed." });
    });
    return () => {
      active = false;
      rendering?.cancel();
      void loading?.destroy().catch(() => {});
    };
  }, [pdf, page, attempt]);

  return <div className={styles.pdfPage} aria-busy={!current}>
    <canvas ref={canvasRef} className={styles.pdfCanvas} hidden={!ready} role="img" aria-label={`Report page ${page} of ${pdf.pageCount}`} aria-describedby={textId} />
    <p id={textId} className="sr-only">{current?.text}</p>
    {!ready && <div className={styles.pageState}>
      {current?.error ? <>
        <AlertCircle aria-hidden="true" /><h2>This page could not load</h2><p role="alert" className={styles.error}>{current.error}</p>
        <Button type="button" variant="outline" size="sm" onClick={() => setAttempt(value => value + 1)}><RefreshCw aria-hidden="true" />Retry page</Button>
        <p>You can still download the complete PDF or open its print view.</p>
      </> : <><LoaderCircle className={styles.spinner} aria-hidden="true" /><p role="status">Displaying page {page}…</p></>}
    </div>}
  </div>;
}
