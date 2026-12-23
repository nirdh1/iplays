/**
// i18n-ignore-file (parser: Hebrew words here match imported data)
 * Read a list of people that a coach brings from elsewhere: an Excel or CSV file, contacts exported
 * from the phone (.vcf), a WhatsApp chat export (.txt), or text pasted from anywhere.
 * Everything runs in the browser; nothing is uploaded. The coach checks every row before it is saved.
 */
export type ImportRow = { first: string; last: string; year: number | null; phone: string; contact: string };

const MAX_ROWS = 200;
// WhatsApp writes numbers with non-breaking hyphens (+972 54‑123‑4567) and members who are not in the phone's
// contacts as "~ Name"; both became junk names ("~", "+972") in a real import (user 2026-12-09).
const clean = (s: unknown) => String(s ?? '').replace(/[‎‏‪-‮⁦-⁩]/g, '').replace(/[‐-―−]/g, '-').replace(/\s+/g, ' ').trim();
/** A display name from a chat: without WhatsApp's leading "~" and stray symbols. */
const cleanWho = (s: string) => clean(s).replace(/^[~\s.\-_*•·]+/, '').trim();
/** A first name must hold at least one letter (not "~", "+972" or a stray number). */
export const hasLetter = (s: string) => /\p{L}/u.test(s);

/** Israeli numbers as 05X-XXXXXXX; other numbers as typed (digits and a leading +). */
export function normalizePhone(raw: string): string {
  const s = clean(raw);
  let d = s.replace(/[^\d+]/g, '');
  if (d.startsWith('+972')) d = '0' + d.slice(4);
  else if (d.startsWith('972') && d.length >= 11) d = '0' + d.slice(3);
  d = d.replace(/^00972/, '0');
  if (/^05\d{8}$/.test(d)) return `${d.slice(0, 3)}-${d.slice(3)}`;
  if (/^0\d{8,9}$/.test(d)) return d;
  return d.replace(/\D/g, '').length >= 7 ? d.slice(0, 30) : '';
}
const looksLikePhone = (s: string) => /^[+\d][\d\s\-().]{6,}$/.test(clean(s)) && clean(s).replace(/\D/g, '').length >= 7;

function splitName(full: string): { first: string; last: string } {
  const parts = clean(full).split(' ').filter(Boolean);
  return { first: (parts[0] ?? '').slice(0, 40), last: parts.slice(1).join(' ').slice(0, 40) };
}
function yearOf(v: string): number | null {
  const m = clean(v).match(/(20[0-3]\d|19[89]\d)/);
  if (!m) return null;
  const y = Number(m[1]);
  return y >= 2000 && y <= 2030 ? y : null;
}

/* ------------------------------------------------------------ tables (Excel, CSV) */
type Col = 'name' | 'first' | 'last' | 'phone' | 'year' | 'contact' | null;
function colOf(header: string): Col {
  const h = clean(header).toLowerCase();
  if (!h) return null;
  if (/הורה|parent|guardian|איש קשר|contact name/.test(h)) return 'contact';
  if (/טלפון|נייד|פלאפון|phone|mobile|tel|cell/.test(h)) return 'phone';
  if (/שנת|שנתון|שנה|year|birth|לידה/.test(h)) return 'year';
  if (/פרטי|first|given/.test(h)) return 'first';
  if (/משפחה|last|family|surname/.test(h)) return 'last';
  if (/שם|name|display/.test(h)) return 'name';
  return null;
}

/** Rows of cells to people. The first row is a header when it names columns; otherwise columns are guessed. */
export function tableToRows(table: string[][]): ImportRow[] {
  const rows = table.map((r) => r.map(clean)).filter((r) => r.some(Boolean));
  if (!rows.length) return [];
  const cols = rows[0].map(colOf);
  const hasHeader = cols.some((c) => c === 'name' || c === 'first') || cols.filter(Boolean).length >= 2;
  const body = hasHeader ? rows.slice(1) : rows;
  const out: ImportRow[] = [];
  for (const r of body) {
    let first = '', last = '', phone = '', contact = '';
    let year: number | null = null;
    if (hasHeader) {
      cols.forEach((c, i) => {
        const v = r[i] ?? '';
        if (!v) return;
        if (c === 'name') ({ first, last } = splitName(v));
        else if (c === 'first') first = v.slice(0, 40);
        else if (c === 'last') last = v.slice(0, 40);
        else if (c === 'phone' && !phone) phone = normalizePhone(v);
        else if (c === 'year') year = yearOf(v);
        else if (c === 'contact') contact = v.slice(0, 80);
      });
    } else {
      // no header: a phone-looking cell is the phone, a year-looking cell the birth year, the first other text the name
      for (const v of r) {
        if (!phone && looksLikePhone(v)) phone = normalizePhone(v);
        else if (year === null && /^(20[0-3]\d)$/.test(v)) year = yearOf(v);
        else if (!first && /\p{L}/u.test(v)) ({ first, last } = splitName(v));
      }
    }
    if (first || phone) out.push({ first, last, year, phone, contact });
  }
  return dedupe(out);
}

/** CSV or TSV text (Excel "save as CSV", Google Sheets, Google Contacts export). */
export function parseCsv(text: string): string[][] {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? '';
  const delim = (['\t', ';', ','] as const).map((d) => [d, firstLine.split(d).length] as const).sort((a, b) => b[1] - a[1])[0][0];
  const rows: string[][] = [];
  let row: string[] = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"' && cell === '') q = true;
    else if (ch === delim) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

/* ------------------------------------------------------------ phone contacts (.vcf) */
export function parseVcf(text: string): ImportRow[] {
  const unfolded = text.replace(/\r?\n[ \t]/g, '');
  const out: ImportRow[] = [];
  for (const card of unfolded.split(/BEGIN:VCARD/i).slice(1)) {
    const line = (key: string) => card.split(/\r?\n/).find((l) => new RegExp(`^(item\\d+\\.)?${key}[;:]`, 'i').test(l));
    const value = (l?: string) => (l ? decodeVcf(l.slice(l.indexOf(':') + 1), /ENCODING=QUOTED-PRINTABLE/i.test(l)) : '');
    let name = value(line('FN'));
    if (!name) {
      const n = value(line('N')).split(';');
      name = [n[1], n[0]].filter(Boolean).join(' ');
    }
    const phone = normalizePhone(value(line('TEL')));
    const bday = value(line('BDAY'));
    const { first, last } = splitName(name);
    if (first || phone) out.push({ first, last, year: yearOf(bday), phone, contact: '' });
  }
  return dedupe(out);
}
function decodeVcf(v: string, qp: boolean) {
  let s = v;
  if (qp) {
    try {
      const bytes = s.replace(/=\r?\n/g, '').replace(/=([0-9A-F]{2})/gi, (_, h: string) => String.fromCharCode(parseInt(h, 16)));
      s = decodeURIComponent(escape(bytes));
    } catch { /* keep as is */ }
  }
  return clean(s.replace(/\\,/g, ',').replace(/\\;/g, ';'));
}

/* ------------------------------------------------------------ WhatsApp chat export, or pasted lines */
// "06/12/2026, 15:30 - דני כהן: הודעה"  |  "[6.12.2026, 15:30:12] ‪+972 50-123-4567‬: הודעה"
const waLine = /^\[?\d{1,2}[./-]\d{1,2}[./-]\d{2,4},?\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s?[APap][Mm])?\]?\s*(?:-\s*)?([^:]{1,60}):\s/;

/** WhatsApp chat export: everyone who wrote in the group (the export has no member list). */
export function parseWhatsApp(text: string): ImportRow[] {
  const seen = new Set<string>();
  const out: ImportRow[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const m = clean(raw).match(waLine);
    if (!m) continue;
    const who = cleanWho(m[1]);
    if (!who || seen.has(who)) continue;
    seen.add(who);
    if (looksLikePhone(who)) out.push({ first: '', last: '', year: null, phone: normalizePhone(who), contact: '' });
    else if (hasLetter(who)) out.push({ ...splitName(who), year: null, phone: '', contact: '' });
  }
  return dedupe(out);
}

/** Free text: a chat export, a pasted table, or one person per line ("דני כהן 050-1234567 2014"). */
export function parseText(text: string): ImportRow[] {
  const lines = text.split(/\r?\n/).filter((l) => clean(l));
  if (/BEGIN:VCARD/i.test(text)) return parseVcf(text);
  if (lines.filter((l) => waLine.test(clean(l))).length >= Math.min(3, lines.length)) return parseWhatsApp(text);
  if (lines.some((l) => /[\t,;]/.test(l))) return tableToRows(parseCsv(text));
  const out: ImportRow[] = [];
  for (const l of lines) {
    const s = clean(l);
    // an Israeli number (spaces or dashes allowed), else any run of digits without spaces, so a birth year stays apart
    const phoneM = s.match(/((?:\+972|972|0)[\s-]?\d{1,2}[\s-]?\d{3}[\s-]?\d{4})(?!\d)/) ?? s.match(/(\+?\d[\d\-().]{6,}\d)/);
    const phone = phoneM ? normalizePhone(phoneM[1]) : '';
    let rest = phoneM ? s.replace(phoneM[1], ' ') : s;
    const y = rest.match(/\b(20[0-3]\d)\b/);
    if (y) rest = rest.replace(y[1], ' ');
    const { first, last } = splitName(rest.replace(/[-–|:]/g, ' '));
    if (first || phone) out.push({ first, last, year: y ? yearOf(y[1]) : null, phone, contact: '' });
  }
  return dedupe(out);
}

function dedupe(rows: ImportRow[]): ImportRow[] {
  const seen = new Set<string>();
  return rows.filter((r) => {
    const k = r.phone ? `p:${r.phone.replace(/\D/g, '')}` : `n:${r.first} ${r.last}`.toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  }).slice(0, MAX_ROWS);
}

/* ------------------------------------------------------------ Excel (.xlsx): a zip of XML files */
async function unzip(buf: ArrayBuffer, wanted: (name: string) => boolean): Promise<Map<string, string>> {
  const v = new DataView(buf);
  let eocd = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 66000); i--) if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('not a zip');
  const count = v.getUint16(eocd + 10, true);
  let p = v.getUint32(eocd + 16, true);
  const files = new Map<string, string>();
  const dec = new TextDecoder();
  for (let n = 0; n < count; n++) {
    if (v.getUint32(p, true) !== 0x02014b50) break;
    const method = v.getUint16(p + 10, true);
    const size = v.getUint32(p + 20, true);
    const nameLen = v.getUint16(p + 28, true), extraLen = v.getUint16(p + 30, true), commentLen = v.getUint16(p + 32, true);
    const local = v.getUint32(p + 42, true);
    const name = dec.decode(new Uint8Array(buf, p + 46, nameLen));
    p += 46 + nameLen + extraLen + commentLen;
    if (!wanted(name)) continue;
    const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    const raw = new Uint8Array(buf, start, size);
    if (method === 0) files.set(name, dec.decode(raw));
    else if (method === 8) {
      const stream = new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      files.set(name, await new Response(stream).text());
    }
  }
  return files;
}

/** The first sheet of an Excel file as rows of text. */
export async function parseXlsx(buf: ArrayBuffer): Promise<string[][]> {
  const files = await unzip(buf, (n) => n === 'xl/sharedStrings.xml' || n === 'xl/workbook.xml' || n === 'xl/_rels/workbook.xml.rels' || /^xl\/worksheets\/sheet\d+\.xml$/.test(n));
  const xml = (s?: string) => (s ? new DOMParser().parseFromString(s, 'application/xml') : null);
  const shared = Array.from(xml(files.get('xl/sharedStrings.xml'))?.getElementsByTagName('si') ?? []).map((si) =>
    Array.from(si.getElementsByTagName('t')).map((t) => t.textContent ?? '').join(''));
  // the first sheet in the workbook's order
  let sheetPath = 'xl/worksheets/sheet1.xml';
  const wb = xml(files.get('xl/workbook.xml'));
  const rels = xml(files.get('xl/_rels/workbook.xml.rels'));
  const firstSheet = wb?.getElementsByTagName('sheet')[0];
  const rid = firstSheet?.getAttribute('r:id') ?? firstSheet?.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
  const target = rid && Array.from(rels?.getElementsByTagName('Relationship') ?? []).find((r) => r.getAttribute('Id') === rid)?.getAttribute('Target');
  if (target) sheetPath = 'xl/' + target.replace(/^\/?xl\//, '').replace(/^\//, '');
  const sheet = xml(files.get(sheetPath) ?? [...files.entries()].find(([k]) => k.startsWith('xl/worksheets/'))?.[1]);
  if (!sheet) throw new Error('no sheet');
  const colIndex = (ref: string) => [...(ref.match(/^[A-Z]+/)?.[0] ?? 'A')].reduce((a, c) => a * 26 + c.charCodeAt(0) - 64, 0) - 1;
  const rows: string[][] = [];
  for (const r of Array.from(sheet.getElementsByTagName('row')).slice(0, MAX_ROWS + 1)) {
    const row: string[] = [];
    for (const c of Array.from(r.getElementsByTagName('c'))) {
      const t = c.getAttribute('t');
      const v = c.getElementsByTagName('v')[0]?.textContent ?? '';
      const text = t === 's' ? shared[Number(v)] ?? '' : t === 'inlineStr' ? Array.from(c.getElementsByTagName('t')).map((x) => x.textContent ?? '').join('') : v;
      row[colIndex(c.getAttribute('r') ?? '')] = text;
    }
    rows.push(Array.from(row, (x) => x ?? ''));
  }
  return rows;
}

/** Any supported file to people. */
export async function parseFile(file: File): Promise<ImportRow[]> {
  const name = file.name.toLowerCase();
  if (name.endsWith('.xlsx')) return tableToRows(await parseXlsx(await file.arrayBuffer()));
  if (name.endsWith('.xls')) throw new Error('old excel');
  const text = await file.text();
  if (name.endsWith('.vcf')) return parseVcf(text);
  if (name.endsWith('.csv') || name.endsWith('.tsv')) return tableToRows(parseCsv(text));
  return parseText(text);
}
