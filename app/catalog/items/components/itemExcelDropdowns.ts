import * as XLSX from 'xlsx';

/** One dropdown column on an Excel sheet. */
export interface ExcelDropdown {
  /** Header text of the column that receives the dropdown. */
  header: string;
  /** Allowed values shown in the dropdown. */
  values: string[];
  /** When true, Excel warns instead of blocking values outside the list. */
  allowOther?: boolean;
}

const LISTS_SHEET = 'Lists';
const DROPDOWN_ROWS = 5000;

/**
 * Converts a zero-based column index into an Excel column letter.
 * @param index - Zero-based column index
 */
const columnLetter = (index: number): string => {
  let n = index + 1;
  let label = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    label = String.fromCharCode(65 + rem) + label;
    n = Math.floor((n - 1) / 26);
  }
  return label;
};

/**
 * Escapes text for XML.
 * @param value - Raw text
 */
const escapeXml = (value: string): string =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * Unique, non-empty values in stable order.
 * @param values - Candidate dropdown values
 */
export const uniqueValues = (values: Array<unknown>): string[] => {
  const seen = new Set<string>();
  const out: string[] = [];
  values.forEach((value) => {
    const text = value == null ? '' : String(value).trim();
    if (!text) return;
    const key = text.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push(text);
  });
  return out;
};

/**
 * Reads the header row of a worksheet.
 * @param sheet - Worksheet
 */
const sheetHeaders = (sheet: XLSX.WorkSheet): string[] => {
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' });
  return (rows[0] || []).map((cell) => String(cell ?? '').trim());
};

/**
 * Inserts dataValidations in the worksheet element order Excel expects.
 * @param xml - Worksheet XML
 * @param block - dataValidations XML
 */
const insertDataValidations = (xml: string, block: string): string => {
  const following = [
    '<hyperlinks',
    '<printOptions',
    '<pageMargins',
    '<pageSetup',
    '<headerFooter',
    '<ignoredErrors',
    '<drawing',
    '<legacyDrawing',
    '<tableParts',
    '<extLst',
    '</worksheet>',
  ];
  for (const marker of following) {
    const index = xml.indexOf(marker);
    if (index >= 0) return `${xml.slice(0, index)}${block}${xml.slice(index)}`;
  }
  return xml.replace('</sheetData>', `</sheetData>${block}`);
};

/**
 * Adds list dropdowns to selected columns of existing sheets.
 * Options are stored on a hidden Lists sheet so long lists such as fabric sorts work.
 * @param workbook - Workbook to update
 * @param dropdownsBySheet - Dropdown columns keyed by sheet name
 * @returns xlsx bytes
 */
export const workbookWithDropdowns = (
  workbook: XLSX.WorkBook,
  dropdownsBySheet: Record<string, ExcelDropdown[]>,
): ArrayBuffer => {
  const listColumns: string[][] = [];
  const sheetRules: Record<string, Array<{ column: number; listColumn: number; count: number; allowOther: boolean }>> = {};

  Object.entries(dropdownsBySheet).forEach(([sheetName, dropdowns]) => {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) return;
    const headers = sheetHeaders(sheet);
    dropdowns.forEach((dropdown) => {
      const column = headers.findIndex((header) => header.toLowerCase() === dropdown.header.toLowerCase());
      const values = uniqueValues(dropdown.values);
      if (column < 0 || values.length === 0) return;
      const listColumn = listColumns.length;
      listColumns.push([dropdown.header, ...values]);
      if (!sheetRules[sheetName]) sheetRules[sheetName] = [];
      sheetRules[sheetName].push({ column, listColumn, count: values.length, allowOther: Boolean(dropdown.allowOther) });
    });
  });

  if (listColumns.length > 0 && !workbook.Sheets[LISTS_SHEET]) {
    const height = Math.max(...listColumns.map((col) => col.length));
    const aoa: string[][] = [];
    for (let r = 0; r < height; r++) {
      aoa.push(listColumns.map((col) => col[r] ?? ''));
    }
    const lists = XLSX.utils.aoa_to_sheet(aoa);
    XLSX.utils.book_append_sheet(workbook, lists, LISTS_SHEET);
    workbook.Workbook = workbook.Workbook || {};
    workbook.Workbook.Sheets = workbook.SheetNames.map((name) => ({
      Hidden: name === LISTS_SHEET ? 1 : 0,
    }));
  }

  const bytes = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
  const cfb = XLSX.CFB.read(new Uint8Array(bytes), { type: 'array' });

  workbook.SheetNames.forEach((sheetName, sheetIndex) => {
    const rules = sheetRules[sheetName];
    if (!rules?.length) return;
    const entry = XLSX.CFB.find(cfb, `Root Entry/xl/worksheets/sheet${sheetIndex + 1}.xml`);
    if (!entry?.content) return;
    const decoder = new TextDecoder();
    let xml = decoder.decode(Uint8Array.from(entry.content as ArrayLike<number>));
    const validations = rules
      .map((rule) => {
        const col = columnLetter(rule.column);
        const listCol = columnLetter(rule.listColumn);
        const formula = escapeXml(`${LISTS_SHEET}!$${listCol}$2:$${listCol}$${rule.count + 1}`);
        const style = rule.allowOther ? ' errorStyle="warning"' : '';
        const message = rule.allowOther ? 'Pick a value from the list, or keep a custom value.' : 'Select a value from the list.';
        return `<dataValidation type="list" allowBlank="1" showInputMessage="1" showErrorMessage="1"${style} errorTitle="Invalid value" error="${message}" sqref="${col}2:${col}${DROPDOWN_ROWS}"><formula1>${formula}</formula1></dataValidation>`;
      })
      .join('');
    const block = `<dataValidations count="${rules.length}">${validations}</dataValidations>`;
    xml = insertDataValidations(xml, block);
    const encoded = new TextEncoder().encode(xml);
    entry.content = Array.from(encoded);
    entry.size = encoded.length;
  });

  const written = XLSX.CFB.write(cfb, { fileType: 'zip', type: 'array' }) as ArrayBuffer;
  return written;
};

/**
 * Downloads a workbook that includes dropdowns.
 * @param workbook - Workbook
 * @param dropdownsBySheet - Dropdown columns keyed by sheet name
 * @returns Blob ready for file-saver
 */
export const excelBlobWithDropdowns = (
  workbook: XLSX.WorkBook,
  dropdownsBySheet: Record<string, ExcelDropdown[]>,
): Blob => {
  const bytes = workbookWithDropdowns(workbook, dropdownsBySheet);
  return new Blob([bytes], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
};
