import 'server-only';
import ExcelJS from 'exceljs';
import { IMPORT_COLUMNS, IMPORT_SHEET, MAX_IMPORT_ROWS, type ImportColumnKey } from '@/lib/import/columns';
import { PRIORITY_LABELS, TASK_PRIORITIES, TASK_TYPE_LABELS } from '@/lib/tasks/constants';
import { CREATABLE_TYPES } from '@/lib/tasks/creatable';

const WIDTHS: Record<ImportColumnKey, number> = {
  type: 12,
  title: 44,
  priority: 12,
  description: 48,
  acceptanceCriteria: 40,
  assignee: 32,
  epic: 34,
  storyPoints: 13,
  dueDate: 14,
  labels: 24,
};
const REQUIRED_FILL = 'FF5B4CE0';
const OPTIONAL_FILL = 'FF52525B';
const MISSING_FILL = 'FFFECACA';
const solid = (argb: string): ExcelJS.FillPattern => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
const heading = (column: (typeof IMPORT_COLUMNS)[number]) => `${column.header}${column.required ? ' *' : ''}`;

/** The sample workbook: a sheet to fill in with dropdowns for this project, and a sheet that explains each column. */
export async function buildSampleWorkbook(options: { people: string[]; epics: string[] }): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Cadence';
  const sheet = workbook.addWorksheet(IMPORT_SHEET, { views: [{ state: 'frozen', ySplit: 1 }] });
  const guide = workbook.addWorksheet('How to fill');
  const lists = workbook.addWorksheet('Lists', { state: 'hidden' });

  // Dropdown choices live on the hidden sheet: Excel limits lists written inside a cell to 255 characters.
  const choices: Partial<Record<ImportColumnKey, string[]>> = {
    type: CREATABLE_TYPES.map((type) => TASK_TYPE_LABELS[type]),
    priority: TASK_PRIORITIES.map((priority) => PRIORITY_LABELS[priority]),
    assignee: options.people,
    epic: options.epics,
  };

  const lastRow = MAX_IMPORT_ROWS + 1;
  IMPORT_COLUMNS.forEach((column, index) => {
    const letter = sheet.getColumn(index + 1).letter;
    sheet.getColumn(index + 1).width = WIDTHS[column.key];
    const cell = sheet.getCell(1, index + 1);
    cell.value = heading(column);
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = solid(column.required ? REQUIRED_FILL : OPTIONAL_FILL);
    cell.alignment = { vertical: 'middle' };
    cell.note = `${column.required ? 'Required' : 'Optional'}. ${column.help}`;

    const values = choices[column.key] ?? [];
    values.forEach((value, at) => {
      lists.getCell(at + 1, index + 1).value = value;
    });
    for (let row = 2; row <= lastRow; row += 1) {
      const target = sheet.getCell(row, index + 1);
      target.alignment = { vertical: 'top', wrapText: true };
      if (values.length > 0) {
        target.dataValidation = {
          type: 'list',
          allowBlank: true,
          formulae: [`Lists!$${letter}$1:$${letter}$${values.length}`],
          // People and epics can also be typed another way (an email, or an epic that is new in this file).
          showErrorMessage: column.required,
          errorTitle: column.header,
          error: 'Choose from the list.',
        };
      } else if (column.key === 'storyPoints') {
        target.dataValidation = {
          type: 'whole',
          operator: 'between',
          allowBlank: true,
          formulae: [0, 999],
          showErrorMessage: true,
          errorTitle: column.header,
          error: 'Enter a whole number from 0 to 999.',
        };
      } else if (column.key === 'dueDate') {
        target.numFmt = 'dd mmm yyyy';
      } else {
        // Text, so Excel doesn't turn a summary like "1/2" into a date.
        target.numFmt = '@';
      }
    }
    if (column.required) {
      const lastLetter = sheet.getColumn(IMPORT_COLUMNS.length).letter;
      sheet.addConditionalFormatting({
        ref: `${letter}2:${letter}${lastRow}`,
        rules: [
          {
            type: 'expression',
            priority: index + 1,
            formulae: [`AND(COUNTA($A2:$${lastLetter}2)>0,LEN(TRIM($${letter}2))=0)`],
            style: { fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: MISSING_FILL } } },
          },
        ],
      });
    }
  });
  sheet.getRow(1).height = 22;

  guide.columns = [{ width: 22 }, { width: 12 }, { width: 78 }, { width: 48 }];
  guide.addRow([`Fill in the “${IMPORT_SHEET}” sheet, one ticket per row, then upload this file in Cadence.`]).font = {
    bold: true,
    size: 13,
  };
  guide.addRow([
    `Columns marked * are required; a required cell you miss turns red. Up to ${MAX_IMPORT_ROWS} tickets per file. Don’t rename the headings.`,
  ]);
  guide.addRow([]);
  const top = guide.addRow(['Column', 'Required', 'What to enter', 'Example']);
  top.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = solid(REQUIRED_FILL);
  });
  for (const column of IMPORT_COLUMNS) {
    const example =
      column.key === 'assignee'
        ? (options.people[0] ?? '')
        : column.key === 'epic'
          ? (options.epics[0] ?? '')
          : column.example;
    const row = guide.addRow([column.header, column.required ? 'Yes' : 'No', column.help, example]);
    row.alignment = { vertical: 'top', wrapText: true };
    row.getCell(1).font = { bold: true };
  }

  return Buffer.from(await workbook.xlsx.writeBuffer());
}
