// Reads an academic calendar PDF into events. Scanned PDFs go through OCR.
const path = require('path');
const { HttpError } = require('../utils/http');
const { startOfDay } = require('../utils/dates');

const ROOT = path.join(__dirname, '../..');
const MAX_PAGES = 12;
const DATE = /\b(\d{1,2})[./-](\d{1,2})[./-](\d{4})\b/g;
// The weekday column only, so names such as "Good Friday" stay whole.
const DAY_COLUMN = /^(?:[\W_]*(?:(?:to|and)\b\W*)?(?:mon|tues|wednes|thurs|fri|satur|sun)day\b)+/i;
const HOLIDAYS = /holiday|vacation|no instructional|new year|ramzan|ramadan|\beid\b|bakrid|muharram|diwali|deepavali|pongal|thai poosam|\bholi\b|onam|dussehra|p(oo|u)ja|jayanti|christmas|good friday|republic day|independence day/i;
const REFERENCE = /^\w+(\/[\w-]+){2,}$/; // a circular number such as VIT/VLR/Acad/2026/011

// Rebuilds table rows from positioned text.
function toLines(items) {
  const rows = [];
  for (const item of items) {
    if (!item.str?.trim()) continue;
    const [x, y] = [item.transform[4], item.transform[5]];
    let row = rows.find((r) => Math.abs(r.y - y) < 3);
    if (!row) rows.push(row = { y, cells: [] });
    row.cells.push({ x, text: item.str.trim() });
  }
  return rows.sort((a, b) => b.y - a.y).map((r) => r.cells.sort((a, b) => a.x - b.x).map((c) => c.text).join(' '));
}

async function ocrPages(pdf, pageCount) {
  const { createCanvas } = require('@napi-rs/canvas');
  const { createWorker } = require('tesseract.js');
  const worker = await createWorker('eng', 1, { langPath: ROOT, gzip: false, cacheMethod: 'none' });
  const lines = [];
  try {
    // Read the page as one column of rows. The default layout guess drops short cells in ruled tables.
    await worker.setParameters({ tessedit_pageseg_mode: '4' });
    for (let n = 1; n <= pageCount; n += 1) {
      const page = await pdf.getPage(n);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: Math.min(2.2, 2400 / Math.max(base.width, base.height)) });
      const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
      await page.render({ canvas, canvasContext: canvas.getContext('2d'), viewport }).promise;
      const { data } = await worker.recognize(canvas.toBuffer('image/png'));
      lines.push(...data.text.split('\n'));
      page.cleanup();
    }
  } finally {
    await worker.terminate();
  }
  return lines;
}

async function extractLines(buffer) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const assets = path.join(ROOT, 'node_modules/pdfjs-dist').replace(/\\/g, '/');
  let pdf;
  const task = pdfjs.getDocument({
    data: new Uint8Array(buffer), verbosity: 0, isEvalSupported: false,
    standardFontDataUrl: `${assets}/standard_fonts/`, cMapUrl: `${assets}/cmaps/`, cMapPacked: true, wasmUrl: `${assets}/wasm/`
  });
  try {
    pdf = await task.promise;
  } catch {
    throw new HttpError(400, 'That file could not be read as a PDF.');
  }
  try {
    if (pdf.numPages > MAX_PAGES) throw new HttpError(400, `Please upload a PDF of at most ${MAX_PAGES} pages.`);
    const lines = [];
    for (let n = 1; n <= pdf.numPages; n += 1) lines.push(...toLines((await (await pdf.getPage(n)).getTextContent()).items));
    if (lines.join('').length >= 50) return { lines, usedOcr: false };
    return { lines: await ocrPages(pdf, pdf.numPages), usedOcr: true };
  } finally {
    await task.destroy();
  }
}

function eventType(text) {
  if (HOLIDAYS.test(text)) return 'holiday';
  if (/\b(exams?|examinations?|tests?|fat|cat|assessments?)\b/i.test(text)) return 'exam';
  if (/last date|deadline|last day (to|for)/i.test(text)) return 'deadline';
  if (/registration|wish ?list|allocation|add.?drop|withdrawal/i.test(text)) return 'registration';
  if (/instructional|commencement|classes begin|semester (begins|starts)/i.test(text)) return 'academic';
  return 'event';
}

const priorityFor = (type) => (['exam', 'deadline'].includes(type) ? 'high' : ['holiday', 'academic'].includes(type) ? 'low' : 'medium');

function toDay([, d, m, y]) {
  const key = `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  const date = new Date(`${key}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(key) ? startOfDay(key) : null;
}

const describe = (line) => line.replace(DATE, ' ').replace(/[|"“”]/g, ' ').replace(/[‘’]/g, "'")
  .replace(/^\W*\d{1,3}[.)]?\s+/, ' ').replace(/^(\s*(to|and|&|-|–)\s+)+/gi, ' ').replace(DAY_COLUMN, ' ')
  .replace(/^\s*[a-z•]\s+(?=[A-Z])/, ' ') // a bullet, which OCR often reads as "e"
  .replace(/(\s+(is|on|by))?\s*\(\s*(?:mon|tues|wednes|thurs|fri|satur|sun)day\s*\)\W*$/i, '')
  .replace(/\b(test|cat)\s*[-–—]\s*(IT|Il|ll)\b/gi, '$1 - II')
  .replace(/\s+/g, ' ').replace(/^(\W|to\b)+/i, '').replace(/\s+to$/i, '').trim();

// A table cell that wrapped: "(Holiday)" or a line that carries on in lower case.
const isWrapped = (line) => /^\([^)]{3,40}\)?$/.test(line) || /^[a-z]{2,}/.test(line);

function parseEvents(rawLines) {
  const lines = rawLines.map((l) => l.trim()).filter(Boolean);
  const hasDate = (line) => new RegExp(DATE.source).test(line);
  const events = [];
  const unread = [];
  let joined = -1; // the last line already used to finish a title
  lines.forEach((line, i) => {
    const dates = [...line.matchAll(DATE)].map(toDay).filter(Boolean);
    if (!dates.length || /circular|^ref\b|^page\b/i.test(line)) return;
    let title = describe(line);
    for (let j = i + 1; title.length < 4 && j <= i + 3 && j < lines.length && !hasDate(lines[j]); j += 1) title = describe(lines[j]);
    if (title.length < 4 && i > 0 && joined !== i - 1 && !hasDate(lines[i - 1])) title = describe(lines[i - 1]);
    const [startDate, endDate = startDate] = dates;
    if (REFERENCE.test(title)) return;
    if (title.length < 4) { unread.push(startDate); return; }
    const next = lines[i + 1];
    if (next && !hasDate(next) && isWrapped(next) && !title.includes(next)) {
      title = `${title} ${next}`;
      joined = i + 1;
    }
    const type = eventType(title);
    events.push({ title: title.slice(0, 200), startDate, endDate: endDate < startDate ? startDate : endDate, type, priority: priorityFor(type) });
  });
  return { events, unread };
}

let queue = Promise.resolve();
// One file at a time: OCR is memory-hungry and small servers have little.
function readCalendar(buffer) {
  const job = queue.then(async () => {
    const { lines, usedOcr } = await extractLines(buffer);
    return { ...parseEvents(lines), usedOcr };
  });
  queue = job.catch(() => {});
  return job;
}

module.exports = { readCalendar, parseEvents };
