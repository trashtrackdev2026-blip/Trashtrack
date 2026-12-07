import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { PDFDocument } from "pdf-lib";
import { buildAnalyticsPdf, prepareAnalyticsPdf, downloadPreparedAnalyticsPdf, openPreparedAnalyticsPdf } from "../src/lib/analytics-pdf.ts";
import { matchesReportInsightEvidence } from "../src/lib/analytics-pdf-model.ts";
import { analyticsPdfResults, percentage } from "../src/lib/analytics-pdf-results.ts";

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

test("PDF findings use the selected totals and recommendations follow the recorded outcomes", () => {
  const summary = { kind: "summary", rows: [
    { name: "Total reports", value: 137 }, { name: "Resolved", value: 43 },
    { name: "Pending (all active stages)", value: 86 }, { name: "Rejected", value: 8 },
  ] };
  const categories = { kind: "categories", rows: [
    { name: "Garbage Overflow", value: 55 }, { name: "Missed Collection", value: 55 }, { name: "Other", value: 27 },
  ] };
  const collections = { kind: "collections", rows: [
    { name: "Completed", value: 15 }, { name: "Active", value: 8 },
    { name: "Unfinished", value: 3 }, { name: "Failed", value: 1 },
  ] };
  const report = analyticsPdfResults([summary, categories, collections]);
  assert.match(report.results[0], /43 were resolved \(31\.4%\), 86 remain pending \(62\.8%\), and 8 were rejected \(5\.8%\)/);
  assert.match(report.results[1], /Garbage Overflow, Missed Collection tied .*55 submissions each \(40\.1% each of categorized reports\)/);
  assert.match(report.results[2], /15 of 27 .*\(55\.6%\).*4 were failed or unfinished \(14\.8%\)/);
  assert.match(report.solutions.join(" "), /oldest pending reports/);
  assert.match(report.solutions.join(" "), /replacement schedule/);
  assert.equal(analyticsPdfResults([collections]).results.length, 1);
  assert.match(analyticsPdfResults([{ kind: "collections", rows: [] }]).results[0], /No reports or collection outcomes/);
  assert.deepEqual(analyticsPdfResults([{ kind: "records", rows: [], records: [record] }]), { results: [], solutions: [] });
  assert.equal(percentage(0, 0), "N/A");
  assert.equal(percentage(0, 27), "0%");
});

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

test("preview, download and print share one complete PDF and its real page count", async t => {
  const prepared = await prepareAnalyticsPdf([{kind:"records",title:"Complete register",rows:[],
    records:Array.from({length:75},(_,index)=>({...record,reference:`DEMO-${index + 1}`}))}],[],{assets,periodLabel:"December 2026"});
  const bytes = new Uint8Array(await prepared.blob.arrayBuffer());
  assert.equal(prepared.blob.type,"application/pdf");
  assert.equal(prepared.pageCount,(await PDFDocument.load(bytes)).getPageCount());
  assert.ok(prepared.pageCount > 1);

  const blobs = [], revoked = [], delays = [];
  t.mock.method(URL,"createObjectURL",blob => {blobs.push(blob);return `blob:pdf-${blobs.length}`;});
  t.mock.method(URL,"revokeObjectURL",url => revoked.push(url));
  t.mock.method(globalThis,"setTimeout",(callback,delay) => {delays.push({callback,delay});return 0;});
  const previousDocument = Object.getOwnPropertyDescriptor(globalThis,"document");
  const link = {clicks:0,click(){this.clicks++;}};
  Object.defineProperty(globalThis,"document",{configurable:true,value:{createElement:()=>link}});
  t.after(() => {if(previousDocument) Object.defineProperty(globalThis,"document",previousDocument);else delete globalThis.document;});

  downloadPreparedAnalyticsPdf(prepared,"Complete-Register");
  let opened;
  const preview = {opener:{},location:{replace:url=>{opened=url;}}};
  openPreparedAnalyticsPdf(prepared,preview);
  assert.deepEqual(blobs,[prepared.blob,prepared.blob]);
  assert.equal(link.download,"TrashTrack-Complete-Register.pdf");
  assert.equal(link.href,"blob:pdf-1");assert.equal(link.clicks,1);
  assert.equal(opened,"blob:pdf-2");assert.equal(preview.opener,null);
  assert.deepEqual(delays.map(item=>item.delay),[10_000,600_000]);
  delays.forEach(item=>item.callback());
  assert.deepEqual(revoked,["blob:pdf-1","blob:pdf-2"]);
});

test("an unavailable print tab releases the temporary PDF URL", async t => {
  const revoked = [];
  t.mock.method(URL,"createObjectURL",()=>"blob:failed-print");
  t.mock.method(URL,"revokeObjectURL",url=>revoked.push(url));
  assert.throws(()=>openPreparedAnalyticsPdf({blob:new Blob(),pageCount:1},{location:{replace(){throw new Error("Tab closed");}}}),/Tab closed/);
  assert.deepEqual(revoked,["blob:failed-print"]);
});
