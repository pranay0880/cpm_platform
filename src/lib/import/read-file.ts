import 'server-only';
import ExcelJS from 'exceljs';
import {
  IMPORT_COLUMNS,
  IMPORT_SHEET,
  MAX_IMPORT_ROWS,
  normalizeHeader,
  type ImportColumnKey,
} from '@/lib/import/columns';

/** One filled-in row: its row number in the spreadsheet, and the text in each known column. */
export interface ImportRow {
  row: number;
  cells: Record<ImportColumnKey, string>;
}

export interface ImportFile {
  rows: ImportRow[];
  /** Headings we don't know; their values are not imported. */
  ignoredColumns: string[];
}

/** A problem with the file as a whole, worded for the person who uploaded it. */
export class ImportFileError extends Error {}

const ZIP_ENTRY = 0x02014b50;
const ZIP_END = 0x06054b50;
const ZIP_END_LENGTH = 22;
const MAX_UNZIPPED_BYTES = 30 * 1024 * 1024;
const DAY_MS = 24 * 60 * 60 * 1000;
/** Excel stores days as numbers counted from here. */
const EXCEL_EPOCH = Date.UTC(1899, 11, 30);

/** Reads an .xlsx file, recognised by its contents rather than its name. */
export async function readImportFile(bytes: Buffer): Promise<ImportFile> {
  if (bytes.length === 0) {
    throw new ImportFileError('That file is empty.');
  }
  if (bytes.subarray(0, 2).toString('latin1') === 'PK') {
    return toRows(await readXlsx(bytes));
  }
  if (bytes.subarray(0, 4).toString('hex') === 'd0cf11e0') {
    throw new ImportFileError(
      'That is an old .xls file or it has a password. In Excel, use Save As → Excel Workbook (.xlsx), without a password.',
    );
  }
  throw new ImportFileError('That isn’t an Excel file. Use the Excel sample (.xlsx).');
}

/** Total size once unpacked, from the zip's own index. A small file that unpacks to gigabytes is refused. */
function unzippedSize(bytes: Buffer): number {
  let end = bytes.length - ZIP_END_LENGTH;
  while (end >= 0 && bytes.readUInt32LE(end) !== ZIP_END) {
    end -= 1;
  }
  if (end < 0) {
    return Infinity;
  }
  let at = bytes.readUInt32LE(end + 16);
  let total = 0;
  for (let left = bytes.readUInt16LE(end + 10); left > 0; left -= 1) {
    if (at + 46 > bytes.length || bytes.readUInt32LE(at) !== ZIP_ENTRY) {
      return Infinity;
    }
    total += bytes.readUInt32LE(at + 24);
    at += 46 + bytes.readUInt16LE(at + 28) + bytes.readUInt16LE(at + 30) + bytes.readUInt16LE(at + 32);
  }
  return total;
}

async function readXlsx(bytes: Buffer): Promise<string[][]> {
  if (unzippedSize(bytes) > MAX_UNZIPPED_BYTES) {
    throw new ImportFileError(
      'That workbook is damaged or too large to read. Copy your tickets into a new sample file.',
    );
  }
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(bytes as unknown as ArrayBuffer);
  } catch {
    throw new ImportFileError('That Excel file couldn’t be read. Save it again as .xlsx, or use the sample file.');
  }
  const sheet = workbook.getWorksheet(IMPORT_SHEET) ?? workbook.worksheets[0];
  if (!sheet) {
    throw new ImportFileError('That workbook has no sheets.');
  }
  const table: string[][] = [];
  sheet.eachRow((row, number) => {
    const cells: string[] = [];
    row.eachCell((cell, column) => {
      cells[column - 1] = cellText(cell.value);
    });
    table[number - 1] = Array.from(cells, (text) => text ?? '');
  });
  return Array.from(table, (cells) => cells ?? []);
}

function cellText(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) {
    return '';
  }
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? '' : value.toISOString().slice(0, 10);
  }
  if (typeof value !== 'object') {
    return String(value).trim();
  }
  if ('richText' in value) {
    return value.richText
      .map((part) => part.text)
      .join('')
      .trim();
  }
  if ('text' in value) {
    // A link; its text can itself be rich text.
    return cellText(value.text as ExcelJS.CellValue);
  }
  if ('formula' in value || 'sharedFormula' in value) {
    return cellText(value.result as ExcelJS.CellValue);
  }
  return 'error' in value ? String(value.error) : '';
}

function toRows(table: string[][]): ImportFile {
  const headers = table[0] ?? [];
  const columnAt = new Map<ImportColumnKey, number>();
  const ignoredColumns: string[] = [];
  headers.forEach((header, index) => {
    const name = normalizeHeader(header);
    if (!name) {
      return;
    }
    const column = IMPORT_COLUMNS.find((item) => normalizeHeader(item.header) === name);
    if (!column) {
      ignoredColumns.push(header);
    } else if (columnAt.has(column.key)) {
      throw new ImportFileError(`The column “${column.header}” is there twice. Keep one.`);
    } else {
      columnAt.set(column.key, index);
    }
  });
  const missing = IMPORT_COLUMNS.filter((column) => column.required && !columnAt.has(column.key));
  if (missing.length > 0) {
    throw new ImportFileError(
      `Missing ${missing.length === 1 ? 'column' : 'columns'}: ${missing.map((column) => column.header).join(', ')}. The first row must hold the headings from the sample file.`,
    );
  }

  const rows: ImportRow[] = [];
  table.slice(1).forEach((cells, index) => {
    const values = Object.fromEntries(
      IMPORT_COLUMNS.map(({ key }) => {
        const at = columnAt.get(key);
        return [key, at === undefined ? '' : (cells[at] ?? '')];
      }),
    ) as Record<ImportColumnKey, string>;
    if (Object.values(values).every((value) => value === '')) {
      return;
    }
    rows.push({ row: index + 2, cells: values });
  });
  if (rows.length === 0) {
    throw new ImportFileError('There are no tickets in that file. Fill in at least one row under the headings.');
  }
  if (rows.length > MAX_IMPORT_ROWS) {
    throw new ImportFileError(
      `That file has ${rows.length} tickets. Import at most ${MAX_IMPORT_ROWS} at a time by splitting it into smaller files.`,
    );
  }
  return { rows, ignoredColumns };
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** The ways people and Excel write a day → "2026-12-31". Anything else comes back unchanged, to fail the date check. */
export function toIsoDay(text: string): string {
  const iso = (year: string, month: number, day: string) =>
    `${year.length === 2 ? `20${year}` : year}-${String(month).padStart(2, '0')}-${day.padStart(2, '0')}`;
  const numeric = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})$/.exec(text);
  if (numeric) {
    return iso(numeric[3]!, Number(numeric[2]), numeric[1]!);
  }
  const named = /^(\d{1,2})[ -]([a-z]{3,9})[ ,-]+(\d{4}|\d{2})$/i.exec(text);
  if (named) {
    const month = MONTHS.indexOf(named[2]!.slice(0, 3).toLowerCase()) + 1;
    return month ? iso(named[3]!, month, named[1]!) : text;
  }
  // A date cell formatted as a plain number.
  if (/^\d{5}$/.test(text)) {
    return new Date(EXCEL_EPOCH + Number(text) * DAY_MS).toISOString().slice(0, 10);
  }
  return text;
}
