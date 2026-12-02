import * as XLSX from 'xlsx'
import { saveAs } from 'file-saver'
import type { StyleCodePairCreatePayload } from '@/shared/services/styleCodePairsService'

/**
 * Normalize an Excel status cell to active|inactive.
 * @param value - Raw cell value
 */
export const parseStatus = (value: unknown): 'active' | 'inactive' =>
  String(value || '').toLowerCase() === 'inactive' ? 'inactive' : 'active'

/**
 * Extract style codes from row columns like Style Code 1 / styleCode1.
 * @param row - Spreadsheet row
 */
export const extractStyleCodesFromRow = (row: Record<string, unknown>): string[] => {
  const entries: { idx: number; value: string }[] = []
  for (const k of Object.keys(row)) {
    const normalized = k.replace(/_/g, ' ').trim()
    const m = normalized.match(/style\s*code\s*(\d+)/i) || k.match(/styleCode(\d+)/i)
    if (m) {
      const v = String(row[k] ?? '').trim()
      if (v) entries.push({ idx: parseInt(m[1], 10), value: v })
    }
  }
  return entries.sort((a, b) => a.idx - b.idx).map((e) => e.value)
}

/**
 * Extract BOM rows from columns like BOM 1 Raw Material / BOM 1 Quantity.
 * @param row - Spreadsheet row
 */
export const extractBomFromRow = (
  row: Record<string, unknown>
): Array<{ rawMaterial: string; quantity: number }> => {
  const bom: Array<{ rawMaterial: string; quantity: number }> = []
  const keys = Object.keys(row)
  const indices = new Set<number>()
  for (const k of keys) {
    const m = k.match(/bom\s*(\d+)/i)
    if (m) indices.add(parseInt(m[1], 10))
  }
  for (const i of Array.from(indices).sort((a, b) => a - b)) {
    const qtyKey = keys.find((k) => {
      const n = k.replace(/_/g, ' ').toLowerCase()
      return n.includes(`bom ${i}`) && (n.includes('quantity') || n.includes('qty'))
    })
    const rawKey = keys.find((k) => {
      const n = k.replace(/_/g, ' ').toLowerCase()
      if (!n.includes(`bom ${i}`) || n.includes('quantity') || n.includes('qty')) return false
      return true
    })
    const rawMaterial = rawKey ? String(row[rawKey] ?? '').trim() : ''
    const quantity = qtyKey ? Number(row[qtyKey] ?? 0) : 0
    if (rawMaterial && !Number.isNaN(quantity) && quantity >= 0) {
      bom.push({ rawMaterial, quantity })
    }
  }
  return bom
}

/**
 * Map a spreadsheet row into a bulk-import create payload, or null if invalid.
 * @param row - Spreadsheet row
 */
export const mapRowToPairImportItem = (
  row: Record<string, unknown>
): StyleCodePairCreatePayload | null => {
  const pairStyleCode = String(row.pairStyleCode ?? row['Pair Style Code'] ?? '').trim()
  const eanCode = String(row.eanCode ?? row.EAN ?? row['EAN Code'] ?? '').trim()
  const mrpRaw = row.mrp ?? row.MRP
  const packRaw = row.pack ?? row.Pack
  const mrp = mrpRaw === '' || mrpRaw === undefined || mrpRaw === null ? NaN : Number(mrpRaw)
  const pack = packRaw === '' || packRaw === undefined || packRaw === null ? NaN : Number(packRaw)
  const status = parseStatus(row.status ?? row.Status)
  const styleCodes = extractStyleCodesFromRow(row)
  const bom = extractBomFromRow(row)

  if (
    !pairStyleCode ||
    !eanCode ||
    Number.isNaN(mrp) ||
    Number.isNaN(pack) ||
    !Number.isInteger(pack) ||
    pack < 1 ||
    styleCodes.length === 0
  ) {
    return null
  }

  return {
    pairStyleCode,
    eanCode,
    mrp,
    pack,
    status,
    styleCodes,
    bom: bom.length > 0 ? bom : undefined,
  }
}

/**
 * Map a spreadsheet row into a BOM bulk-import item, or null if invalid.
 * @param row - Spreadsheet row
 */
export const mapRowToBomImportItem = (
  row: Record<string, unknown>
): { styleCodePairsId: string; bom: Array<{ rawMaterial: string; quantity: number }> } | null => {
  const styleCodePairsId = String(
    row.styleCodePairsId ?? row['Style Code Pairs ID'] ?? ''
  ).trim()
  const bom = extractBomFromRow(row)
  if (!styleCodePairsId || bom.length === 0) return null
  return { styleCodePairsId, bom }
}

/**
 * Download the pairs Excel import template.
 */
export const downloadPairsImportTemplate = () => {
  const templateRows = [
    {
      pairStyleCode: 'PAIR001',
      eanCode: 'EAN9999',
      mrp: 500,
      pack: 2,
      status: 'active',
      'Style Code 1': '',
      'Style Code 2': '',
      'Style Code 3': '',
      'BOM 1 Raw Material': '',
      'BOM 1 Quantity': '',
      'BOM 2 Raw Material': '',
      'BOM 2 Quantity': '',
    },
  ]
  const instructions = [
    { Field: 'pairStyleCode', Description: 'Unique pair code (required). Upserts by this.' },
    { Field: 'eanCode', Description: 'EAN code (required)' },
    { Field: 'mrp', Description: 'MRP number (required)' },
    { Field: 'pack', Description: 'Pack integer >= 1 (required)' },
    { Field: 'status', Description: 'active or inactive (default: active)' },
    {
      Field: 'Style Code 1, 2, 3...',
      Description: 'Style code ids or codes. At least one required. Duplicates allowed.',
    },
    {
      Field: 'BOM 1 Raw Material, BOM 1 Quantity, BOM 2...',
      Description: 'Optional BOM raw material ObjectIds and quantities.',
    },
  ]
  const ws = XLSX.utils.json_to_sheet(templateRows)
  const wsInst = XLSX.utils.json_to_sheet(instructions)
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Style Code Pairs')
  XLSX.utils.book_append_sheet(wb, wsInst, 'Instructions')
  const wbout = XLSX.write(wb, { bookType: 'xlsx', type: 'array' })
  saveAs(new Blob([wbout], { type: 'application/octet-stream' }), 'style-code-pairs-template.xlsx')
}

/**
 * Download the BOM-only Excel import template.
 */
export const downloadBomImportTemplate = () => {
  const templateRows = [
    {
      styleCodePairsId: '',
      'BOM 1 Raw Material': '',
      'BOM 1 Quantity': '',
      'BOM 2 Raw Material': '',
      'BOM 2 Quantity': '',
    },
  ]
  const instructions = [
    { Field: 'styleCodePairsId', Description: 'Style code pair ID (required)' },
    {
      Field: 'BOM 1 Raw Material, BOM 1 Quantity, BOM 2...',
      Description: 'BOM raw material ObjectIds and quantities.',
    },
  ]
  const ws = XLSX.utils.json_to_sheet(templateRows)
  const wsInst = XLSX.utils.json_to_sheet(instructions)
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'BOM')
  XLSX.utils.book_append_sheet(wb, wsInst, 'Instructions')
  const wbout = XLSX.write(wb, { bookType: 'xlsx', type: 'array' })
  saveAs(
    new Blob([wbout], { type: 'application/octet-stream' }),
    'style-code-pairs-bom-template.xlsx'
  )
}

/**
 * Read the first sheet of an Excel file as JSON rows.
 * @param file - Uploaded workbook
 */
export const readWorkbookRows = async (file: File): Promise<Record<string, unknown>[]> => {
  const data = await file.arrayBuffer()
  const workbook = XLSX.read(data, { type: 'array' })
  const sheet = workbook.Sheets[workbook.SheetNames[0]]
  return XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet || {}, { defval: '' })
}
