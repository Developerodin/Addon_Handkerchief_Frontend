import { escapeHtml, printHtmlDocument } from '@/shared/utils/printHtmlDocument';

export interface WhmPrintTable {
  headers: string[];
  rows: string[][];
}

/**
 * Open the same HTML print window the factory challan uses.
 */
export function printWhmSheet(title: string, lines: string[], table?: WhmPrintTable) {
  const meta = lines.map((line) => `<p>${escapeHtml(line)}</p>`).join('');
  const grid = table
    ? `<table><thead><tr>${table.headers.map((header) => `<th>${escapeHtml(header)}</th>`).join('')}</tr></thead><tbody>${table.rows
        .map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`)
        .join('')}</tbody></table>`
    : '';
  printHtmlDocument(title, `<h1>${escapeHtml(title)}</h1>${meta}${grid}`);
}
