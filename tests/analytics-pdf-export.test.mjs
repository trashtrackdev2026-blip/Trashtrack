import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { PDFDocument } from "pdf-lib";
import { buildAnalyticsPdf } from "../src/lib/analytics-pdf.ts";
import { matchesReportInsightEvidence } from "../src/lib/analytics-pdf-model.ts";

const evidence = {
  totalReports: 3, counts: {pendingReports: 1, resolvedReports: 1, rejectedReports: 1},
  categories: [{name: "Other", value: 2, color: "green"}, {name: "Illegal Dumping", value: 1, color: "gold"}],
  months: [{name: "Nov 26", value: 1}, {name: "Dec 26", value: 2}],
};
const assets = {
  logo: new Uint8Array(fs.readFileSync(new URL("../public/images/pdf-brand.png", import.meta.url))),
  landscape: new Uint8Array(fs.readFileSync(new URL("../public/images/pdf-balete.jpg", import.meta.url))),
};
const date = new Date("2026-12-05T10:00:00+08:00");
const record = {date:"Dec 5, 2026, 8:30 AM",reference:"DEMO-001",barangay:"Poblacion",type:"Other",status:"Resolved"};

test("PDF interpretations must match counts, including status-only changes", () => {
  assert.equal(matchesReportInsightEvidence(evidence, structuredClone(evidence)), true);
  assert.equal(matchesReportInsightEvidence(evidence, {...evidence, categories:[...evidence.categories].reverse()}), true);
  for (const input of [null, {}, {...evidence, totalReports:4}, {...evidence, counts:{...evidence.counts,pendingReports:2,resolvedReports:0}},
    {...evidence, months:[{name:"Dec 26",value:3}]}, {...evidence, categories:[{name:"Other",value:3}]},
    {...evidence, counts:undefined}, {...evidence, months:[{name:"Dec 26",value:"2"}]}]) {
    assert.equal(matchesReportInsightEvidence(evidence, input), false);
  }
});

test("the standalone register has no empty cover and embeds the real brand artwork", async () => {
  const bytes = await buildAnalyticsPdf([{title:"Report records - December 2026",kind:"records",rows:[],records:[record]}],[],date,{assets,periodLabel:"December 2026"});
  const pdf = await PDFDocument.load(bytes);
  assert.equal(pdf.getPageCount(),1);
  assert.equal(pdf.getTitle(),"TrashTrack Report Records");
  assert.equal(pdf.getAuthor(),"TrashTrack - Balete MENRO");
  assert.ok(bytes.length > 20_000);
});

test("long AI answers and oversized record cells continue across PDF pages", async () => {
  const sections = [
    {kind:"summary",title:"Report summary",rows:[{name:"Total reports",value:3},{name:"Resolved",value:1},{name:"Pending",value:1},{name:"Rejected",value:1}]},
    {kind:"trend",title:"Submissions in 2026",rows:evidence.months},
    {kind:"categories",title:"Report categories",rows:evidence.categories},
    {kind:"collections",title:"Collections",rows:[{name:"Active",value:0},{name:"Completed",value:1}]},
    {kind:"barangays",title:"Barangay totals",rows:[],barangays:[{name:"Poblacion",total:2,resolved:1,pending:1}]},
    {kind:"records",title:"All selected records",rows:[],records:[{...record,reference:"REFERENCE".repeat(300)},...Array.from({length:55},(_,index)=>({...record,reference:`DEMO-${index}`}))]},
  ];
  const bytes = await buildAnalyticsPdf(sections,["Selected period: 2026.","Pending includes all active stages."],date,{assets,interpretation:"Counts describe reported concerns. ".repeat(90)+"FINAL INTERPRETATION LINE."});
  const pdf = await PDFDocument.load(bytes);
  assert.ok(pdf.getPageCount() >= 6);
  for (const page of pdf.getPages()) {
    assert.equal(Math.round(page.getWidth()),595);
    assert.equal(Math.round(page.getHeight()),842);
  }
});

test("empty analytics and a twelve-month trend generate valid PDFs", async () => {
  const bytes = await buildAnalyticsPdf([
    {kind:"summary",title:"Summary",rows:[]},
    {kind:"trend",title:"2026 submissions",rows:Array.from({length:12},(_,i)=>({name:`Month ${i+1}`,value:0}))},
    {kind:"categories",title:"Categories",rows:[{name:"Other",value:0}]},
  ],[],date,{assets});
  assert.equal((await PDFDocument.load(bytes)).getPageCount(),1);
});
