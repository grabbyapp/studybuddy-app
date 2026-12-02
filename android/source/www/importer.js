// ============================================================
// Import notes from files — all free, all on the student's phone.
//   PDF (.pdf)              → text with pdf.js (scanned PDFs are read with OCR)
//   PowerPoint (.pptx)      → slide text
//   Word (.docx)            → paragraphs
//   Excel (.xlsx) / CSV     → 2 columns become ready-made cards (Question | Answer)
//   Text (.txt, .md)        → as is
//   Photos (jpg, png, …)    → OCR with Tesseract.js
// Old formats (.ppt, .doc, .xls) can't be read in a browser: save them as the new format first.
// ============================================================

export const ACCEPT = '.pdf,.pptx,.docx,.xlsx,.csv,.txt,.md,image/*';
const MAX_MB = 30;
const MAX_OCR_PAGES = 15;

const libs = {};
function loadScript(src, timeoutMs = 20000) {
  return libs[src] = libs[src] || new Promise((ok, bad) => {
    const s = document.createElement('script');
    let done = false, timer;
    const fail = msg => {
      if (done) return; done = true; clearTimeout(timer); delete libs[src]; bad(new Error(msg));
    };
    timer = setTimeout(() => fail('The text reader did not load. Check your internet connection and try again.'), timeoutMs);
    s.src = src;
    s.onload = () => { if (done) return; done = true; clearTimeout(timer); ok(); };
    s.onerror = () => fail('Could not load a reader. Check your internet connection.');
    document.head.appendChild(s);
  });
}
async function pdfjs() {
  await loadScript('https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js');
  window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js';
  return window.pdfjsLib;
}
async function jszip() { await loadScript('https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js'); return window.JSZip; }
const TESSERACT_CDNS = [
  'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js',
  'https://unpkg.com/tesseract.js@5/dist/tesseract.min.js',
];
let tesseractLoading = null;
async function tesseract() {
  if (window.Tesseract) return window.Tesseract;
  if (!tesseractLoading) {
    tesseractLoading = (async () => {
      let lastErr;
      for (const src of TESSERACT_CDNS) {
        try { await loadScript(src, 20000); if (window.Tesseract) return window.Tesseract; }
        catch (e) { lastErr = e; }
      }
      tesseractLoading = null;
      throw lastErr || new Error('Could not load the text reader. Check your internet connection and try again.');
    })();
  }
  return tesseractLoading;
}

export async function ocrImage(img, onProgress = () => { }, label = 'Reading photo', shouldStop = () => false) {
  onProgress(0.02, 'Loading text reader…');
  const T = await tesseract();
  if (shouldStop()) throw new Error('Cancelled');

  const TOTAL_MS = 180000;
  let worker = null, stopped = false, last = 0.02;
  const started = Date.now();
  const say = (p, text) => {
    if (stopped) return;
    last = Math.max(last, Math.min(0.99, p));
    onProgress(last, text);
  };
  // Keep the message moving so a slow phone never looks frozen at 2%.
  const heartbeat = setInterval(() => {
    if (stopped) return;
    const secs = Math.round((Date.now() - started) / 1000);
    onProgress(last, last < 0.45 ? `Loading text reader… ${secs}s (first time is slow)` : `${label}… ${secs}s`);
  }, 5000);

  let cancelPoll;
  const work = (async () => {
    worker = await T.createWorker('eng', 1, {
      logger: m => {
        const p = typeof m.progress === 'number' ? m.progress : 0;
        if (m.status === 'loading tesseract core') say(0.05 + p * 0.1, 'Loading text reader…');
        else if (m.status === 'initializing tesseract') say(0.15 + p * 0.05, 'Starting text reader…');
        else if (m.status === 'loading language traineddata') say(0.2 + p * 0.25, 'Downloading reading language (first time may take a while)…');
        else if (m.status === 'initializing api') say(0.45 + p * 0.05, 'Preparing reader…');
        else if (m.status === 'recognizing text') say(0.5 + p * 0.5, `${label}… ${Math.round(p * 100)}%`);
        else if (m.status) say(Math.min(0.45, 0.1 + p * 0.3), `${label}…`);
      },
    });
    if (shouldStop()) throw new Error('Cancelled');
    const { data } = await worker.recognize(img);
    return data.text;
  })();

  const cleanupWorker = () => { try { worker?.terminate(); } catch { } };
  const cancelled = new Promise((_, rej) => {
    cancelPoll = setInterval(() => { if (shouldStop() && !stopped) { stopped = true; cleanupWorker(); rej(new Error('Cancelled')); } }, 250);
  });
  const timeout = new Promise((_, rej) => setTimeout(() => {
    if (!stopped) { stopped = true; cleanupWorker(); rej(new Error('Reading the photo took too long. Check your internet, try again, or use a clearer photo.')); }
  }, TOTAL_MS));

  try {
    const text = await Promise.race([work, cancelled, timeout]);
    if (shouldStop()) throw new Error('Cancelled');
    return text;
  } finally {
    stopped = true;
    clearInterval(heartbeat); clearInterval(cancelPoll);
    try { await worker?.terminate(); } catch { }
  }
}

const ext = name => (name.split('.').pop() || '').toLowerCase();
export function kindOf(file) {
  const e = ext(file.name);
  if (file.type.startsWith('image/')) return 'image';
  if (e === 'pdf' || file.type === 'application/pdf') return 'pdf';
  if (['pptx', 'docx', 'xlsx', 'csv', 'txt', 'md'].includes(e)) return e;
  if (['ppt', 'doc', 'xls'].includes(e)) return 'old';
  return 'unknown';
}

// Main entry: returns { text, pairs } — pairs are ready-made cards from tables
export async function extractFromFiles(files, onProgress = () => { }, shouldStop = () => false) {
  let text = '', pairs = [];
  for (let i = 0; i < files.length; i++) {
    if (shouldStop()) throw new Error('Cancelled');
    const f = files[i];
    const k = kindOf(f);
    const step = (p, label) => { if (!shouldStop()) onProgress((i + Math.min(1, p)) / files.length, files.length > 1 ? `File ${i + 1}/${files.length}: ${label}` : label); };
    if (f.size > MAX_MB * 1024 * 1024) throw new Error(`${f.name} is bigger than ${MAX_MB} MB.`);
    if (k === 'old') throw new Error(`${f.name} is an old Office format. Open it and "Save as" .${{ ppt: 'pptx', doc: 'docx', xls: 'xlsx' }[ext(f.name)]} first.`);
    if (k === 'unknown') throw new Error(`${f.name}: this file type isn't supported yet.`);
    step(0.02, `Opening ${f.name}…`);
    let out;
    if (k === 'image') out = { text: await ocrImage(f, step, 'Reading photo', shouldStop) };
    else if (k === 'pdf') out = await readPdf(f, step, shouldStop);
    else if (k === 'pptx') out = await readPptx(f, step);
    else if (k === 'docx') out = await readDocx(f, step);
    else if (k === 'xlsx') out = await readXlsx(f, step);
    else if (k === 'csv') out = readCsv(await f.text());
    else out = { text: await f.text() };
    if (shouldStop()) throw new Error('Cancelled');
    if (out.text) text += (text ? '\n\n' : '') + out.text.trim();
    if (out.pairs) pairs = pairs.concat(out.pairs);
  }
  onProgress(1, 'Done!');
  return { text: tidy(text), pairs };
}

function tidy(t) {
  return t.replace(/\r/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').replace(/[ \t]{2,}/g, ' ').trim();
}

// ---------- PDF ----------
async function readPdf(file, step, shouldStop = () => false) {
  const lib = await pdfjs();
  const pdf = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const pages = [];
  let chars = 0;
  for (let p = 1; p <= pdf.numPages; p++) {
    if (shouldStop()) throw new Error('Cancelled');
    const page = await pdf.getPage(p);
    const tc = await page.getTextContent();
    let line = '', lastY = null, out = '';
    for (const it of tc.items) {
      const y = it.transform?.[5];
      if (lastY !== null && Math.abs(y - lastY) > 4) { out += line.trim() + '\n'; line = ''; }
      line += it.str + (it.hasEOL ? '\n' : ' ');
      lastY = y;
    }
    out += line.trim();
    pages.push(out.trim()); chars += out.trim().length;
    step(p / pdf.numPages * 0.9, `Reading page ${p} of ${pdf.numPages}…`);
  }
  // Scanned PDF (pictures of pages, almost no text): read the pages with OCR
  if (chars < 40 * pdf.numPages) {
    const n = Math.min(pdf.numPages, MAX_OCR_PAGES);
    let ocr = '';
    for (let p = 1; p <= n; p++) {
      if (shouldStop()) throw new Error('Cancelled');
      const page = await pdf.getPage(p);
      const vp = page.getViewport({ scale: 2 });
      const c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
      await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
      ocr += await ocrImage(c, q => step((p - 1 + q) / n, ''), `Scanning page ${p} of ${n}`, shouldStop) + '\n\n';
    }
    return { text: ocr + (pdf.numPages > n ? `\n(Only the first ${n} pages were scanned.)` : '') };
  }
  return { text: pages.join('\n\n') };
}

// ---------- Office files (they are zip folders of XML) ----------
const xml = s => new DOMParser().parseFromString(s, 'application/xml');
const byNum = (a, b) => (+a.match(/(\d+)\.xml$/)[1]) - (+b.match(/(\d+)\.xml$/)[1]);

async function readPptx(file, step) {
  const Zip = await jszip();
  const zip = await Zip.loadAsync(await file.arrayBuffer());
  const slides = Object.keys(zip.files).filter(n => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort(byNum);
  let text = '';
  for (let i = 0; i < slides.length; i++) {
    const doc = xml(await zip.file(slides[i]).async('string'));
    const paras = [...doc.getElementsByTagName('a:p')].map(p => [...p.getElementsByTagName('a:t')].map(t => t.textContent).join('')).filter(s => s.trim());
    if (paras.length) {
      // First line of a slide is usually its title; following lines become "Title: point"
      const [title, ...rest] = paras;
      text += `${title}\n` + rest.map(r => (rest.length === 1 && !/[:\-–]/.test(r) ? `${title}: ${r}` : r)).join('\n') + '\n\n';
    }
    step((i + 1) / slides.length, `Reading slide ${i + 1} of ${slides.length}…`);
  }
  return { text };
}

async function readDocx(file, step) {
  const Zip = await jszip();
  const zip = await Zip.loadAsync(await file.arrayBuffer());
  const doc = xml(await zip.file('word/document.xml').async('string'));
  step(0.6, 'Reading document…');
  // Two-column tables become cards directly
  const pairs = [];
  for (const tr of doc.getElementsByTagName('w:tr')) {
    const cells = [...tr.getElementsByTagName('w:tc')].map(tc => [...tc.getElementsByTagName('w:t')].map(t => t.textContent).join(' ').trim());
    if (cells.length === 2 && cells[0] && cells[1]) pairs.push({ front: cells[0], back: cells[1] });
  }
  const text = [...doc.getElementsByTagName('w:p')].map(p => [...p.getElementsByTagName('w:t')].map(t => t.textContent).join('')).join('\n');
  return { text, pairs: pairs.length >= 2 ? dropHeader(pairs) : [] };
}

async function readXlsx(file, step) {
  const Zip = await jszip();
  const zip = await Zip.loadAsync(await file.arrayBuffer());
  const shared = zip.file('xl/sharedStrings.xml') ? [...xml(await zip.file('xl/sharedStrings.xml').async('string')).getElementsByTagName('si')].map(si => [...si.getElementsByTagName('t')].map(t => t.textContent).join('')) : [];
  const sheets = Object.keys(zip.files).filter(n => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort(byNum);
  const pairs = [];
  for (const s of sheets) {
    const doc = xml(await zip.file(s).async('string'));
    for (const row of doc.getElementsByTagName('row')) {
      const vals = {};
      for (const c of row.getElementsByTagName('c')) {
        const col = (c.getAttribute('r') || '').replace(/\d+/g, '');
        const v = c.getElementsByTagName('v')[0]?.textContent ?? c.getElementsByTagName('t')[0]?.textContent ?? '';
        vals[col] = c.getAttribute('t') === 's' ? (shared[+v] ?? '') : v;
      }
      if (vals.A && vals.B) pairs.push({ front: String(vals.A).trim(), back: String(vals.B).trim() });
    }
  }
  step(1, 'Reading spreadsheet…');
  return { text: '', pairs: dropHeader(pairs) };
}

function readCsv(t) {
  const rows = t.replace(/\r/g, '').split('\n').filter(Boolean).map(line => {
    const out = []; let cur = '', q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') { if (q && line[i + 1] === '"') { cur += '"'; i++; } else q = !q; }
      else if ((ch === ',' || ch === ';' || ch === '\t') && !q) { out.push(cur); cur = ''; }
      else cur += ch;
    }
    out.push(cur); return out.map(s => s.trim());
  });
  const pairs = rows.filter(r => r[0] && r[1]).map(r => ({ front: r[0], back: r[1] }));
  return pairs.length ? { text: '', pairs: dropHeader(pairs) } : { text: t };
}
// Remove a header row like "Question | Answer" or "Term | Definition"
function dropHeader(p) {
  return p.length && /^(question|term|word|front|q)$/i.test(p[0].front) && /^(answer|definition|meaning|back|a)$/i.test(p[0].back) ? p.slice(1) : p;
}
