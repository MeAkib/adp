import { strFromU8, unzipSync } from 'fflate';
import { ImportError } from './types';
import { asArray, createParser, textOf } from './xml';

export interface Sheet {
  name: string;
  /** Rows of cell text. Empty trailing rows are removed. */
  rows: string[][];
}

type Node = Record<string, unknown>;
const parser = createParser(['sheet', 'Relationship', 'si', 'r', 'row', 'c']);

/** "AB12" → 27 (zero-based column index). */
function colIndex(ref: string): number {
  let n = 0;
  for (const ch of ref.replace(/\d+/g, '').toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

const trimRows = (rows: string[][]) => {
  let end = rows.length;
  while (end > 0 && rows[end - 1].every((c) => !c.trim())) end--;
  return rows.slice(0, end);
};

/**
 * Minimal .xlsx reader (a zip of XML). Reads the values Excel saved, so
 * formulas give their last result. Dates come out as Excel serial numbers.
 */
export function readXlsx(bytes: Uint8Array): Sheet[] {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes);
  } catch {
    throw new ImportError('This is not a valid .xlsx file. Old .xls files are not supported — save as .xlsx or .csv.');
  }
  const read = (p: string) => (files[p] ? (parser.parse(strFromU8(files[p])) as Node) : null);
  const workbook = read('xl/workbook.xml');
  if (!workbook) throw new ImportError('No workbook found in this file.');

  const rels = new Map<string, string>();
  for (const r of asArray(
    (read('xl/_rels/workbook.xml.rels')?.['Relationships'] as Node | undefined)?.['Relationship'] as Node[],
  )) {
    rels.set(String(r['Id']), String(r['Target']));
  }
  const shared = asArray((read('xl/sharedStrings.xml')?.['sst'] as Node | undefined)?.['si'] as Node[]).map((si) =>
    textOf(si),
  );

  const sheets: Sheet[] = [];
  const list = asArray(((workbook['workbook'] as Node)['sheets'] as Node | undefined)?.['sheet'] as Node[]);
  for (const [i, s] of list.entries()) {
    const target = rels.get(String(s['r:id'])) ?? `worksheets/sheet${i + 1}.xml`;
    const path = target.startsWith('/') ? target.slice(1) : `xl/${target}`;
    const ws = read(path);
    const rows: string[][] = [];
    for (const row of asArray(
      ((ws?.['worksheet'] as Node | undefined)?.['sheetData'] as Node | undefined)?.['row'] as Node[],
    )) {
      const rIdx = Number(row['r'] ?? rows.length + 1) - 1;
      const out: string[] = [];
      for (const c of asArray(row['c'] as Node[])) {
        const idx = c['r'] ? colIndex(String(c['r'])) : out.length;
        const t = c['t'];
        let v: string;
        if (t === 's') v = shared[Number(textOf(c['v']))] ?? '';
        else if (t === 'inlineStr') v = textOf(c['is']);
        else if (t === 'b') v = textOf(c['v']) === '1' ? 'TRUE' : 'FALSE';
        else v = textOf(c['v']);
        while (out.length < idx) out.push('');
        out[idx] = v.trim();
      }
      while (rows.length < rIdx) rows.push([]);
      rows[rIdx] = out;
    }
    sheets.push({ name: String(s['name'] ?? `Sheet${i + 1}`), rows: trimRows(rows) });
  }
  return sheets;
}

/** RFC 4180 CSV. Accepts comma or semicolon (Excel uses ";" in some locales). */
export function readCsv(text: string): Sheet[] {
  const src = text.replace(/^\uFEFF/, '');
  const firstLine = src.split(/\r?\n/, 1)[0] ?? '';
  const delim = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delim) {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(cell.trim());
      rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  if (cell || row.length) {
    row.push(cell.trim());
    rows.push(row);
  }
  return [{ name: 'CSV', rows: trimRows(rows) }];
}
