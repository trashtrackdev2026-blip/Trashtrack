import { PDFDocument, StandardFonts, rgb, pushGraphicsState, popGraphicsState, rectangle, clip, endPath, type PDFFont, type PDFPage, type RGB } from "pdf-lib";
import type { AnalyticsPoint } from "./analytics-data.ts";
import type { AnalyticsPdfOptions, AnalyticsPdfSection } from "./analytics-pdf-model.ts";
import { analyticsPdfResults, percentage, reportCounts, sumCounts } from "./analytics-pdf-results.ts";

const W = 595.28, H = 841.89, M = 34, WIDTH = W - M * 2, LIMIT = 786;
const hex = (value: string) => rgb(parseInt(value.slice(1, 3), 16) / 255, parseInt(value.slice(3, 5), 16) / 255, parseInt(value.slice(5, 7), 16) / 255);
const green = hex("#174c39"), ink = hex("#213f32"), muted = hex("#647466"), paper = hex("#fdfcf6"), pale = hex("#edf2e5"), sage = hex("#dce7bb"), rule = hex("#d7dfce");
const palette = [green, hex("#c78e4e"), hex("#8a9d6a"), hex("#a6b0a2"), hex("#7d879c"), hex("#b3a17c")];
const outcomeColors: Record<string, RGB> = { Completed: green, Active: hex("#a4ba7c"), Unfinished: hex("#c78e4e"), Failed: hex("#a65042") };
const outcomeColor = (name: string) => outcomeColors[name] || muted;

export async function renderAnalyticsPdf(sections: AnalyticsPdfSection[], notes: string[], now: Date, options: AnalyticsPdfOptions = {}) {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica), bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const [logo, landscape] = options.assets ? await Promise.all([pdf.embedPng(options.assets.logo), pdf.embedJpg(options.assets.landscape)]) : [];
  const supported = new Set(font.getCharacterSet());
  const clean = (value: string) => [...String(value).replace(/[\u2010-\u2015]/g, "-").replace(/[\u200b-\u200d\ufeff]/g, "").replace(/\s+/g, " ").trim()]
    .map(character => supported.has(character.codePointAt(0)!) ? character : "?").join("");
  function wrap(value: string, width: number, size = 10, face: PDFFont = font) {
    const lines: string[] = []; let line = "";
    for (const word of clean(value).split(" ")) {
      if (face.widthOfTextAtSize(line ? line + " " + word : word, size) <= width) { line = line ? line + " " + word : word; continue; }
      if (line) lines.push(line);
      line = "";
      for (const character of word) {
        if (line && face.widthOfTextAtSize(line + character, size) > width) { lines.push(line); line = ""; }
        line += character;
      }
    }
    if (line || !lines.length) lines.push(line);
    return lines;
  }
  let page: PDFPage;
  let top = 0;
  function box(x: number, y: number, width: number, height: number, color: RGB, radius = 0) {
    const r = Math.max(0, Math.min(radius, width / 2, height / 2));
    if (!r) { page.drawRectangle({ x, y: H - y - height, width, height, color }); return; }
    page.drawRectangle({ x: x + r, y: H - y - height, width: width - 2 * r, height, color });
    page.drawRectangle({ x, y: H - y - height + r, width, height: height - 2 * r, color });
    for (const cx of [x + r, x + width - r]) for (const cy of [H - y - r, H - y - height + r]) page.drawCircle({ x: cx, y: cy, size: r, color });
  }
  function text(value: string | number, x: number, y: number, size = 10, face = font, color = ink) {
    page.drawText(clean(String(value)), { x, y: H - y - size, size, font: face, color });
  }
  function right(value: string | number, x: number, y: number, size = 10, face = font, color = ink) {
    const valueText = clean(String(value)); text(valueText, x - face.widthOfTextAtSize(valueText, size), y, size, face, color);
  }
  function center(value: string | number, x: number, y: number, size = 10, face = font, color = ink) {
    const valueText = clean(String(value)); text(valueText, x - face.widthOfTextAtSize(valueText, size) / 2, y, size, face, color);
  }
  function line(x1: number, y1: number, x2: number, y2: number, color = rule, thickness = .6) {
    page.drawLine({ start: { x: x1, y: H - y1 }, end: { x: x2, y: H - y2 }, color, thickness });
  }
  const period = options.periodLabel || notes.find(note => note.startsWith("Selected period:"))?.replace(/^Selected period:\s*/, "").replace(/\.$/, "") || "All recorded dates";
  const prepared = now.toLocaleString("en-PH", { timeZone: "Asia/Manila", dateStyle: "medium", timeStyle: "short" });
  const isRegister = sections.length === 1 && Boolean(sections[0].records);
  function newPage(title: string, scenic = false) {
    page = pdf.addPage([W, H]); box(0, 0, W, H, paper);
    if (scenic) {
      box(0, 0, W, 176, green);
      if (landscape) {
        page.pushOperators(pushGraphicsState(), rectangle(0, H - 176, W, 176), clip(), endPath());
        page.drawImage(landscape, { x: 0, y: H - 269, width: W, height: W * landscape.height / landscape.width });
        page.drawRectangle({ x: 0, y: H - 176, width: W, height: 176, color: hex("#073422"), opacity: .7 });
        page.pushOperators(popGraphicsState());
      }
    }
    if (logo) page.drawImage(logo, { x: M, y: H - 62, width: 37, height: 37 });
    const brandX = logo ? M + 47 : M;
    text("TrashTrack", brandX, 24, 20, bold, scenic ? paper : green);
    text("BALETE MENRO", brandX + 1, 51, 8, bold, scenic ? sage : muted);
    if (!scenic) line(M, 80, W - M, 80);
    const titleLines = wrap(title, WIDTH, scenic ? 30 : 27, bold);
    titleLines.forEach((value, index) => text(value, M, (scenic ? 86 : 103) + index * 32, scenic ? 30 : 27, bold, scenic ? paper : green));
    if (scenic) {
      text("Community waste management / Municipality of Balete, Batangas", M, Math.max(142, 120 + titleLines.length * 23), 9.5, font, sage);
      text(period, M, 193, 11, bold, green);
      right("Prepared " + prepared + " (PH)", W - M, 195, 8, font, muted);
      top = 225;
    } else {
      const subtitleY = Math.max(147, 109 + titleLines.length * 32);
      text(period + " / Philippine time", M, subtitleY, 9.5, font, muted);
      top = subtitleY + 37;
    }
  }
  function ensure(height: number, title: string) { if (top + height > LIMIT) newPage(title + " (continued)"); }
  function heading(title: string, room = 35) {
    const lines = wrap(title, WIDTH, 15, bold);
    ensure(lines.length * 19 + 15 + room, title);
    for (const value of lines) { text(value, M, top, 15, bold, green); top += 19; }
    top += 15;
  }
  function paragraph(value: string, title = "Report notes", size = 9.5) {
    for (const valueLine of wrap(value, WIDTH, size)) { ensure(14, title); text(valueLine, M, top, size, font, muted); top += 14; }
    top += 8;
  }
  function metrics(rows: AnalyticsPoint[]) {
    const { total, resolved, pending, rejected } = reportCounts(rows);
    const values = [
      [total, "Total reports"], [resolved, "Resolved"], [pending, "Pending"], [rejected, "Rejected"],
    ] as const;
    box(M, top, WIDTH, 83, green, 13);
    values.forEach(([value, label], index) => {
      const x = M + index * WIDTH / 4;
      text(value, x + 19, top + 10, String(value).length > 7 ? 21 : 29, bold, paper);
      text(label, x + 19, top + 51, 9.3, font, sage);
      if (index) {
        text(percentage(value, total), x + 19, top + 64, 9, bold, paper);
        line(x, top + 18, x, top + 65, hex("#4b6e50"));
      }
    });
    top += 107;
  }
  function monthlyChart(rows: AnalyticsPoint[], x: number, y: number, width: number, height: number) {
    const currentMonth = now.toLocaleDateString("en-US", {timeZone:"Asia/Manila",month:"short",year:"2-digit"});
    const max = Math.max(1, ...rows.map(row => row.value));
    const target = Math.max(1, Math.ceil(max / 3)), power = 10 ** Math.floor(Math.log10(target));
    const step = Math.ceil(target / power) * power, ceiling = Math.ceil(max / step) * step;
    const axisWidth = font.widthOfTextAtSize(String(ceiling), 8) + 9;
    const left = x + axisWidth, plotWidth = width - axisWidth - 3, bottom = y + height;
    for (let tick = 0; tick <= ceiling; tick += step) {
      const yy = bottom - tick / ceiling * height;
      line(left, yy, x + width, yy, hex("#e1e6db")); right(tick, left - 6, yy - 4, 8, font, muted);
    }
    const gap = plotWidth / Math.max(1, rows.length), barWidth = Math.min(27, gap * .58);
    rows.forEach((row, index) => {
      const xx = left + gap * index + gap / 2, barHeight = row.value / ceiling * height;
      if (barHeight > 0) box(xx - barWidth / 2, bottom - barHeight, barWidth, barHeight, row.name === currentMonth ? sage : row.value === max ? green : hex("#7d9b6f"), 3);
      center(row.value, xx, bottom - barHeight - 15, rows.length > 8 ? 7.5 : 9, bold, green);
      const label = wrap(row.name + (row.name === currentMonth ? "*" : ""), gap - 3, rows.length > 8 ? 7.8 : 8.5);
      label.forEach((part, lineIndex) => center(part, xx, bottom + 9 + lineIndex * 10, rows.length > 8 ? 7.8 : 8.5, font, muted));
    });
    if (rows.some(row => row.name === currentMonth)) text("* Current month is incomplete.", left, bottom + 32, 8, font, muted);
  }
  function categoryChart(rows: AnalyticsPoint[], x: number, y: number, width: number) {
    const total = sumCounts(rows), cx = x + width / 2, cy = y + 55, radius = 48;
    let angle = -Math.PI / 2;
    if (!total) page.drawCircle({ x: cx, y: H - cy, size: radius, color: rule });
    rows.forEach((row, index) => {
      if (!row.value || !total) return;
      const extent = row.value / total * Math.PI * 2, points = Math.max(2, Math.ceil(extent * 24));
      let path = "M 0 0";
      for (let i = 0; i <= points; i++) {
        const value = angle + extent * i / points;
        path += ` L ${(Math.cos(value) * radius).toFixed(3)} ${(Math.sin(value) * radius).toFixed(3)}`;
      }
      page.drawSvgPath(path + " Z", { x: cx, y: H - cy, color: palette[index % palette.length] });
      angle += extent;
    });
    page.drawCircle({ x: cx, y: H - cy, size: radius - 14, color: paper });
    center(total, cx, cy - 20, 24, bold, green); center("reports", cx, cy + 14, 8, font, muted);
    rows.forEach((row, index) => {
      const yy = y + 115 + index * 17;
      box(x, yy + 3, 6, 6, palette[index % palette.length], 2);
      text(row.name, x + 13, yy, 8.5);
      right(`${row.value} (${percentage(row.value, total)})`, x + width, yy, 9, bold, green);
    });
  }
  function resultsAndSolutions() {
    const { results, solutions } = analyticsPdfResults(sections);
    if (!results.length) return;
    const title = "Results and recommended solutions";
    const padding = 14, gap = 22, columnWidth = (WIDTH - padding * 2 - gap) / 2;
    const columns = [results, solutions].map(items => items.map(item => wrap(item, columnWidth, 9)));
    const bodyHeight = Math.max(...columns.map(items => items.reduce((height, lines) => height + lines.length * 12 + 7, 0)));
    const startsPage = top + 47 + bodyHeight + padding > LIMIT;
    if (startsPage) newPage(title);
    const columnTop = startsPage ? 14 : 32;
    const height = columnTop + 15 + bodyHeight + padding;
    box(M, top, WIDTH, height, pale, 11);
    if (!startsPage) text(title, M + padding, top + 12, 14, bold, green);
    columns.forEach((items, index) => {
      const x = M + padding + index * (columnWidth + gap);
      let y = top + columnTop;
      text(index === 0 ? "RECORDED RESULTS" : "RECOMMENDED ACTIONS", x, y, 8.5, bold, green);
      y += 15;
      for (const lines of items) {
        lines.forEach((value, lineIndex) => text(value, x, y + lineIndex * 12, 9));
        y += lines.length * 12 + 7;
      }
    });
    top += height + 16;
  }
  function interpretation(value: string) {
    const lines = wrap(value, WIDTH - 30, 9.8);
    let offset = 0;
    while (offset < lines.length) {
      const startsPage = top + 91 > LIMIT;
      const title = offset ? "AI interpretation (continued)" : "AI interpretation";
      if (startsPage) newPage(title);
      const textInset = startsPage ? 14 : 35;
      const padding = textInset + 9;
      const capacity = Math.max(1, Math.floor((LIMIT - top - padding) / 13));
      const visible = Math.min(capacity, lines.length - offset), height = visible * 13 + padding;
      box(M, top, WIDTH, height, pale, 11);
      if (!startsPage) text(title, M + 15, top + 12, 14, bold, green);
      lines.slice(offset, offset + visible).forEach((valueLine, index) => text(valueLine, M + 15, top + textInset + index * 13, 9.8));
      top += height + 14; offset += visible;
    }
  }
  function collections(section: AnalyticsPdfSection) {
    const title = "Collection outcomes";
    const startsPage = top + 62 + Math.ceil(section.rows.length / 4) * 20 > LIMIT;
    if (startsPage) newPage(title);
    else text(title, M, top, 14, bold, green);
    const total = sumCounts(section.rows);
    right(total + " schedules with a recorded status", W - M, top + 5, 8.5, font, muted); top += 29;
    let x = M;
    box(M, top, WIDTH, 11, pale);
    for (const row of section.rows) {
      const width = total ? WIDTH * row.value / total : 0;
      if (width > 0) box(x, top, width, 11, outcomeColor(row.name)); x += width;
    }
    top += 28;
    section.rows.forEach((row, index) => {
      const xx = M + index % 4 * WIDTH / 4, yy = top + Math.floor(index / 4) * 20;
      box(xx, yy + 4, 6, 6, outcomeColor(row.name), 2);
      text(`${row.name} ${row.value} (${percentage(row.value, total)})`, xx + 12, yy, 9, bold, green);
    });
    top += Math.ceil(section.rows.length / 4) * 20 + 5;
  }
  function barRows(section: AnalyticsPdfSection) {
    heading(section.title, 40);
    if (!section.rows.length) { paragraph("No data for this period."); return; }
    const shareTotal = section.kind === "resolutions" || section.kind === "categories" ? sumCounts(section.rows) : undefined;
    const scale = shareTotal || Math.max(1, ...section.rows.map(row => row.value));
    if (section.kind === "resolutions") paragraph("Shares are based on resolved reports with a recorded office.", section.title);
    for (const row of section.rows) {
      const value = shareTotal === undefined ? row.value : `${row.value} (${percentage(row.value, shareTotal)})`;
      const valueWidth = bold.widthOfTextAtSize(String(value), 10);
      const lines = wrap(row.name, WIDTH - valueWidth - 16, 10), height = lines.length * 13 + 22;
      ensure(height, section.title);
      lines.forEach((value, index) => text(value, M, top + index * 13));
      right(value, W - M, top, 10, bold, green);
      box(M, top + lines.length * 13 + 5, WIDTH, 5, pale, 2);
      if (row.value > 0) box(M, top + lines.length * 13 + 5, WIDTH * row.value / scale, 5, green, 2);
      top += height;
    }
    top += 13;
  }
  function barangayTable(section: AnalyticsPdfSection) {
    const data = section.barangays || [];
    newPage("Barangay breakdown");
    const totals = data.reduce((sum, row) => [sum[0] + row.total, sum[1] + row.resolved, sum[2] + row.pending], [0, 0, 0]);
    ["Mapped reports", "Resolved", "Pending"].forEach((label, index) => {
      const x = M + index * WIDTH / 3; text(totals[index], x, top, 28, bold, green); text(label, x, top + 38, 9.5, font, muted);
    });
    top += 83; heading(section.title, 70);
    const anchors = [M + 301, M + 401, W - M - 13];
    function tableHead() {
      box(M, top, WIDTH, 29, green, 5); text("Barangay", M + 13, top + 9, 9, bold, paper);
      ["Total", "Resolved", "Pending"].forEach((label, index) => right(label, anchors[index], top + 9, 9, bold, paper)); top += 29;
    }
    tableHead();
    data.forEach((row, index) => {
      const label = wrap(row.name, 230, 10), height = Math.max(27, label.length * 13 + 12);
      if (top + height > LIMIT) { newPage("Barangay breakdown (continued)"); tableHead(); }
      if (index % 2 === 0) box(M, top, WIDTH, height, pale);
      label.forEach((value, lineIndex) => text(value, M + 13, top + 7 + lineIndex * 13));
      [row.total, `${row.resolved} (${percentage(row.resolved, row.total)})`, row.pending].forEach((value, column) => right(value, anchors[column], top + 7));
      top += height; line(M, top, W - M, top);
    });
    if (top + 33 > LIMIT) { newPage("Barangay breakdown (continued)"); tableHead(); }
    box(M, top, WIDTH, 33, hex("#dfe9d1")); text("Total in this view", M + 13, top + 10, 10, bold, green);
    [totals[0], `${totals[1]} (${percentage(totals[1], totals[0])})`, totals[2]].forEach((value, index) => right(value, anchors[index], top + 10, 10, bold, green)); top += 51;
    paragraph("Resolved percentages are based on the mapped total in each row. Mapped totals exclude rejected reports and records without a verified barangay. Map filters may further narrow this table.");
  }
  function recordTable(section: AnalyticsPdfSection) {
    newPage("Report register");
    heading(section.title, 80);
    const widths = [94, 112, 77, 118, WIDTH - 401];
    const columns = ["Submitted (PH)", "Reference", "Barangay", "Concern", "Current status"];
    const statusColors: Record<string, [RGB, RGB]> = {
      Reported: [hex("#f3eed1"), hex("#796020")], "Under Review": [hex("#ede8f2"), hex("#665278")],
      "Under MENRO Review": [hex("#e3eaf0"), hex("#3e6178")], "In Progress": [hex("#e8eedb"), hex("#557140")],
      Resolved: [hex("#dfead9"), hex("#2f633d")], Rejected: [hex("#f2e3dd"), hex("#9c5040")],
    };
    function tableHead() {
      box(M, top, WIDTH, 29, green, 5); let x = M;
      columns.forEach((label, index) => { text(label, x + 7, top + 10, 8.2, bold, paper); x += widths[index]; }); top += 29;
    }
    tableHead();
    if (!section.records?.length) { paragraph("No report records for this period."); return; }
    section.records.forEach((record, rowIndex) => {
      const values = [record.date, record.reference, record.barangay, record.type, record.status];
      const cells = values.map((value, index) => {
        const dateParts = index === 0 ? value.match(/^(.*?)[,\s]+(\d{1,2}:\d{2}(?:\s*[ap]m)?)$/i) : null;
        return dateParts ? [...wrap(dateParts[1], widths[index] - 14, 9), ...wrap(dateParts[2], widths[index] - 14, 9)] : wrap(value, widths[index] - 14, 9);
      });
      const lines = Math.max(...cells.map(cell => cell.length)), rowHeight = lines * 12 + 14;
      if (rowHeight <= 560 && top + rowHeight > LIMIT) { newPage("Report register (continued)"); tableHead(); }
      let offset = 0;
      while (offset < lines) {
        if (LIMIT - top < 26) { newPage("Report register (continued)"); tableHead(); }
        const count = Math.min(lines - offset, Math.max(1, Math.floor((LIMIT - top - 14) / 12))), height = count * 12 + 14;
        if (rowIndex % 2 === 0) box(M, top, WIDTH, height, pale);
        let x = M;
        cells.forEach((cell, column) => {
          const colors = column === 4 ? statusColors[record.status] : undefined;
          if (colors && cell.length === 1 && offset === 0) {
            const width = bold.widthOfTextAtSize(clean(record.status), 8.3) + 14;
            box(x + 7, top + 6, Math.min(widths[column] - 12, width), 20, colors[0], 7); text(record.status, x + 14, top + 10, 8.3, bold, colors[1]);
          } else cell.slice(offset, offset + count).forEach((value, index) => text(value, x + 7, top + 7 + index * 12, 9, colors ? bold : font, colors?.[1] || ink));
          x += widths[column];
        });
        top += height; line(M, top, W - M, top); offset += count;
      }
    });
    top += 15;
  }

  const summary = sections.find(section => section.kind === "summary"), trend = sections.find(section => section.kind === "trend"), categories = sections.find(section => section.kind === "categories"), collection = sections.find(section => section.kind === "collections");
  const consumed = new Set<AnalyticsPdfSection>();
  if (!sections.length || sections.some(section => !section.records && !section.barangays)) newPage(options.title || (isRegister ? "Report register" : "Reports & analytics"), true);
  const overview = summary && trend && categories && trend.rows.length <= 12 && categories.rows.length <= 5;
  if (overview) {
    metrics(summary.rows); text("Waste concerns at a glance", M, top, 15.7, bold, green); top += 28;
    text(trend.title, M, top, 9.4, bold); text("Reported categories", M + 337, top, 10, bold);
    monthlyChart(trend.rows, M, top + 32, 300, 113); categoryChart(categories.rows, M + 337, top + 17, WIDTH - 337);
    top += 211;
    [summary, trend, categories].forEach(section => consumed.add(section));
    resultsAndSolutions();
    if (options.interpretation?.trim()) interpretation(options.interpretation);
    if (collection) { collections(collection); consumed.add(collection); }
  } else {
    for (const section of sections.filter(section => section.kind === "trend" && section.rows.length <= 12)) {
      heading(section.title, 232); monthlyChart(section.rows, M, top + 10, WIDTH, 170); top += 232; consumed.add(section);
    }
    if (options.interpretation?.trim()) interpretation(options.interpretation);
  }
  // Finish the charts before starting the dedicated barangay and register pages.
  for (const section of sections) {
    if (consumed.has(section) || section.records || section.barangays) continue;
    if (section.kind === "summary") { heading(section.title, 83); metrics(section.rows); }
    else if (section.kind === "collections") collections(section);
    else barRows(section);
  }
  if (!overview) resultsAndSolutions();
  for (const section of sections.filter(section => section.barangays)) barangayTable(section);
  for (const section of sections.filter(section => section.records)) recordTable(section);
  const remainingNotes = notes.filter(note => !note.startsWith("Selected period:"));
  if (remainingNotes.length) { top += 8; heading("How to read this report", 35); remainingNotes.forEach(note => paragraph(note)); }
  for (const [index, sheet] of pdf.getPages().entries()) {
    page = sheet; line(M, 797, W - M, 797); text("TRASHTRACK", M, 809, 7.4, bold, green);
    text("Municipal Environment and Natural Resources Office", M + 77, 809, 7.4, font, muted);
    right(`Page ${index + 1} of ${pdf.getPageCount()}`, W - M - 2, 809, 8, bold, green);
  }
  pdf.setTitle(isRegister ? "TrashTrack Report Records" : "TrashTrack Reports and Analytics");
  pdf.setAuthor("TrashTrack - Balete MENRO"); pdf.setCreationDate(now);
  return pdf.save();
}
