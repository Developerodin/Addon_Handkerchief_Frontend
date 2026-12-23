import axios from 'axios'
import * as XLSX from 'xlsx'
import { API_BASE_URL } from '@/shared/data/utilities/api'
import type { StyleCode } from '@/shared/services/styleCodeService'
import { excelBlobWithDropdowns, uniqueValues, type ExcelDropdown } from '../../items/components/itemExcelDropdowns'

export const STYLE_CODE_EXCEL_HEADERS = ['Style Code', 'EAN', 'MRP', 'Brand', 'Status'] as const

export interface StyleCodeExcelRow {
  styleCode: string
  eanCode: string
  mrp: number | null
  brand?: string
  status: 'active' | 'inactive'
}

interface BrandPackOptions {
  brands: string[]
}

/**
 * Normalize a header so "Style Code", "styleCode", and "style_code" match.
 * @param value - Raw header
 */
const headerKey = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, '')

/**
 * Read a cell by any accepted header alias.
 * @param row - Spreadsheet row
 * @param aliases - Accepted header names
 */
export const excelCell = (row: Record<string, unknown>, aliases: string[]): unknown => {
  const wanted = new Set(aliases.map(headerKey))
  const key = Object.keys(row).find((name) => wanted.has(headerKey(name)))
  return key ? row[key] : ''
}

/**
 * Read a trimmed text cell.
 * @param value - Raw cell
 */
export const cellText = (value: unknown): string => String(value ?? '').trim()

/**
 * Normalize an Excel status cell.
 * @param value - Raw cell
 */
export const parseExcelStatus = (value: unknown): 'active' | 'inactive' =>
  cellText(value).toLowerCase() === 'inactive' ? 'inactive' : 'active'

/**
 * Pull the API error message out of a failed request.
 * @param error - Caught error
 * @param fallback - Message used when the response has no message
 */
export const excelErrorMessage = (error: unknown, fallback: string): string => {
  const message = error instanceof Error ? error.message : ''
  const jsonStart = message.indexOf('{')
  if (jsonStart >= 0) {
    try {
      const body = JSON.parse(message.slice(jsonStart))
      if (body?.message) return String(body.message)
    } catch (parseError) {
      console.error('Failed to read API error', parseError)
    }
  }
  return message || fallback
}

/**
 * Load Brand option names from the attributes master.
 */
export const loadBrandPackOptions = async (): Promise<BrandPackOptions> => {
  const { data } = await axios.get(`${API_BASE_URL}/product-attributes?limit=1000`)
  const attributes = data?.results || []
  const valuesFor = (name: string) =>
    uniqueValues(
      attributes
        .filter((attr: any) => cellText(attr?.name).toLowerCase() === name.toLowerCase())
        .flatMap((attr: any) => (attr?.optionValues || []).map((val: any) => val?.name ?? val?.value))
    )
  return { brands: valuesFor('Brand') }
}

/**
 * Dropdown columns for the style-code Excel sheet.
 * @param options - Brand master values
 */
export const styleCodeExcelDropdowns = (options: BrandPackOptions): ExcelDropdown[] => [
  { header: 'Brand', values: options.brands, allowOther: true },
  { header: 'Status', values: ['active', 'inactive'] },
]

/**
 * Build a style-code Excel workbook row.
 * @param row - Style code values
 */
export const toStyleCodeExcelRow = (row: Partial<StyleCode> | StyleCodeExcelRow) => ({
  'Style Code': cellText(row.styleCode),
  EAN: cellText(row.eanCode),
  MRP: row.mrp ?? '',
  Brand: cellText(row.brand),
  Status: row.status || 'active',
})

/**
 * Write a style-code workbook with Brand and Status dropdowns.
 * @param rows - Excel rows
 * @param options - Brand master values
 */
export const styleCodeWorkbookBlob = (
  rows: Array<Record<string, unknown>>,
  options: BrandPackOptions
): Blob => {
  const sheetRows = rows.length ? rows : [toStyleCodeExcelRow({ status: 'active' })]
  const ws = XLSX.utils.json_to_sheet(sheetRows, { header: [...STYLE_CODE_EXCEL_HEADERS] })
  ws['!cols'] = STYLE_CODE_EXCEL_HEADERS.map((header) => ({ wch: Math.max(16, header.length + 4) }))
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Style Codes')
  return excelBlobWithDropdowns(wb, { 'Style Codes': styleCodeExcelDropdowns(options) })
}

/**
 * Map spreadsheet rows into style-code import payloads.
 * @param rows - Spreadsheet rows
 */
export const parseStyleCodeExcelRows = (rows: Record<string, unknown>[]): StyleCodeExcelRow[] =>
  rows
    .map((row) => {
      const mrpRaw = excelCell(row, ['MRP', 'mrp'])
      const mrpBlank = mrpRaw === '' || mrpRaw === undefined || mrpRaw === null
      return {
        styleCode: cellText(excelCell(row, ['Style Code', 'styleCode', 'Style code'])),
        eanCode: cellText(excelCell(row, ['EAN', 'eanCode', 'EAN Code'])),
        mrp: mrpBlank ? null : Number(mrpRaw),
        brand: cellText(excelCell(row, ['Brand', 'brand'])) || undefined,
        status: parseExcelStatus(excelCell(row, ['Status', 'status'])),
      }
    })
    .filter((row) => row.styleCode)

/**
 * Find style codes repeated inside one import file.
 * @param rows - Parsed import rows
 */
export const duplicateStyleCodesInFile = (rows: Array<{ styleCode: string }>): string[] => {
  const seen = new Set<string>()
  const duplicates = new Set<string>()
  for (const row of rows) {
    const key = row.styleCode.toLowerCase()
    if (seen.has(key)) duplicates.add(row.styleCode)
    seen.add(key)
  }
  return Array.from(duplicates)
}

/**
 * Summarize a bulk import result, including the first failure reason.
 * @param summary - Import summary
 */
export const importSummaryMessage = (summary: {
  created?: number
  failed?: number
  errors?: unknown[]
}): string => {
  const first = summary.errors?.[0] as { error?: string; message?: string } | string | undefined
  const reason = typeof first === 'string' ? first : first?.error || first?.message || ''
  const base = `Imported: ${summary.created ?? 0} new. Failed: ${summary.failed ?? 0}`
  return reason ? `${base}. ${reason}` : base
}
