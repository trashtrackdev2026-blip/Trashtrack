import { copyFile, cp, mkdir, readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const source = path.dirname(require.resolve("pdfjs-dist/package.json"));
const { version } = JSON.parse(await readFile(path.join(source, "package.json"), "utf8"));
const destination = path.resolve(import.meta.dirname, "../public/pdfjs");
await mkdir(destination, { recursive: true });
await copyFile(path.join(source, "build/pdf.worker.min.mjs"), path.join(destination, `pdf.worker-${version}.min.mjs`));
await cp(path.join(source, "standard_fonts"), path.join(destination, "standard_fonts"), { recursive: true });
console.log(`PDF preview assets prepared for PDF.js ${version}.`);
