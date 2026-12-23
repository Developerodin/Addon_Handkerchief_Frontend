'use client'

import React, { useEffect, useMemo, useRef, useState } from 'react'
import { toast, Toaster } from 'react-hot-toast'
import {
  styleCodePairsService,
  StyleCodePair,
} from '@/shared/services/styleCodePairsService'
import { useCatalogCrud } from '@/shared/hooks/useCatalogCrud'
import CatalogListShell from '@/shared/components/catalog/CatalogListShell'
import { buildCatalogTableColumns, catalogHelpBlock } from '@/shared/components/catalog/catalogListHelpers'
import { UiButton, UiTableColumn } from '@/shared/components/ui'
import { downloadStyleCodePairsWorkbook, getPairId } from './utils/styleCodePairsExport'
import {
  duplicateStyleCodesInFile,
  excelErrorMessage,
  importSummaryMessage,
} from '../style-codes/components/styleCodeExcel'
import {
  downloadBomImportTemplate,
  downloadPairsImportTemplate,
  mapRowToBomImportItem,
  mapRowToPairImportItem,
  readWorkbookRows,
} from './utils/styleCodePairsImport'

type Status = 'active' | 'inactive' | ''

/**
 * Format MRP for list display.
 * @param value - Numeric MRP
 */
const formatMoney = (value?: number | null) => {
  if (value === undefined || value === null) return '-'
  return value.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 })
}

/**
 * Render joined style-code labels for a pair row.
 * @param pair - Style code pair
 */
const getStyleCodesDisplay = (pair: StyleCodePair) => {
  const sc = pair.styleCodes || []
  return (
    sc
      .map((s) => (typeof s === 'string' ? s : s?.styleCode || s?.eanCode || s?.id))
      .filter(Boolean)
      .join(', ') || '-'
  )
}

const dataColumns: UiTableColumn<StyleCodePair>[] = [
  {
    key: 'pairStyleCode',
    label: 'Pair Style Code',
    render: (row) => <span className="font-bold text-gray-900">{row.pairStyleCode}</span>,
  },
  { key: 'eanCode', label: 'EAN', render: (row) => row.eanCode || '-' },
  { key: 'mrp', label: 'MRP', render: (row) => formatMoney(row.mrp) },
  {
    key: 'styleCodes',
    label: 'Style Codes',
    render: (row) => (
      <span className="text-[11px] font-medium text-gray-600 max-w-[220px] inline-block truncate">
        {getStyleCodesDisplay(row)}
      </span>
    ),
  },
]

export default function StyleCodePairsPage() {
  const { canCreate, canUpdate, canDelete, canImport, guardDelete } =
    useCatalogCrud('style-code-pairs')
  const [rows, setRows] = useState<StyleCodePair[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(10)
  const [totalPages, setTotalPages] = useState(1)
  const [totalResults, setTotalResults] = useState(0)
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<Status>('')
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [isImporting, setIsImporting] = useState(false)
  const [isBomImporting, setIsBomImporting] = useState(false)
  const [isExporting, setIsExporting] = useState(false)
  const importInputRef = useRef<HTMLInputElement>(null)
  const bomImportInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    setPage(1)
  }, [search, status])

  useEffect(() => {
    void fetchPairs()
  }, [page, limit, search, status])

  /**
   * Load paginated style code pairs for the current filters.
   */
  const fetchPairs = async () => {
    try {
      setIsLoading(true)
      const resp = await styleCodePairsService.list({
        search: search || undefined,
        status: status || undefined,
        sortBy: 'pairStyleCode:asc',
        limit,
        page,
      })
      setRows(resp.results || [])
      setTotalPages(resp.totalPages || 1)
      setTotalResults(resp.totalResults || 0)
    } catch (error) {
      console.error('Failed to load style code pairs', error)
      toast.error('Failed to load style code pairs')
      setRows([])
      setTotalPages(1)
      setTotalResults(0)
    } finally {
      setIsLoading(false)
    }
  }

  /**
   * Delete a single style code pair after confirmation.
   * @param id - Pair id
   */
  const handleDelete = async (id: string) => {
    if (!guardDelete()) return
    if (!window.confirm('Delete this style code pair?')) return
    try {
      setDeletingId(id)
      await styleCodePairsService.remove(id)
      toast.success('Style code pair deleted')
      await fetchPairs()
    } catch (error) {
      console.error('Delete failed', error)
      toast.error('Failed to delete')
    } finally {
      setDeletingId(null)
    }
  }

  /**
   * Export all pairs matching current filters via workbook helper.
   */
  const handleExport = async () => {
    setIsExporting(true)
    try {
      const exportLimit = 100
      let allRows: StyleCodePair[] = []
      let currentPage = 1
      let totalToFetch = 1

      do {
        const resp = await styleCodePairsService.list({
          search: search || undefined,
          status: status || undefined,
          sortBy: 'pairStyleCode:asc',
          limit: exportLimit,
          page: currentPage,
        })
        const results = resp.results || []
        allRows = allRows.concat(results)
        totalToFetch = resp.totalResults ?? allRows.length
        if (results.length < exportLimit || allRows.length >= totalToFetch) break
        currentPage += 1
      } while (allRows.length < totalToFetch)

      if (allRows.length === 0) {
        toast.error('No style code pairs to export')
        return
      }

      downloadStyleCodePairsWorkbook(allRows)
      toast.success(`Exported ${allRows.length} pair(s)`)
    } catch (error) {
      console.error('Export failed', error)
      toast.error('Export failed')
    } finally {
      setIsExporting(false)
    }
  }

  /**
   * Import pairs Excel via server bulk-import endpoint.
   * @param e - File input change event
   */
  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setIsImporting(true)
    try {
      const rowsJson = await readWorkbookRows(file)
      if (!rowsJson.length) {
        toast.error('No rows found in file')
        return
      }
      const items = rowsJson
        .map((row) => mapRowToPairImportItem(row))
        .filter((x): x is NonNullable<typeof x> => x !== null)

      if (items.length === 0) {
        toast.error('No valid rows. Need pairStyleCode.')
        return
      }

      const duplicates = duplicateStyleCodesInFile(items.map((item) => ({ styleCode: item.pairStyleCode })))
      if (duplicates.length) {
        toast.error(`Pair style code "${duplicates[0]}" is repeated in this file`)
        return
      }

      const summary = await styleCodePairsService.bulkImport({
        items,
        batchSize: Math.min(items.length, 50),
      })
      const message = importSummaryMessage(summary)
      if (summary.failed && !summary.created) toast.error(message)
      else toast.success(message)
      await fetchPairs()
    } catch (error) {
      console.error('Import failed', error)
      toast.error(excelErrorMessage(error, 'Import failed'))
    } finally {
      setIsImporting(false)
    }
  }

  /**
   * Import BOM Excel via server bulk-import-bom endpoint.
   * @param e - File input change event
   */
  const handleBomImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setIsBomImporting(true)
    try {
      const rowsJson = await readWorkbookRows(file)
      if (!rowsJson.length) {
        toast.error('No rows found in file')
        return
      }
      const items = rowsJson
        .map((row) => mapRowToBomImportItem(row))
        .filter((x): x is NonNullable<typeof x> => x !== null)

      if (items.length === 0) {
        toast.error('No valid rows. Need styleCodePairsId and bom.')
        return
      }

      const summary = await styleCodePairsService.bulkImportBom({
        items,
        batchSize: Math.min(items.length, 50),
      })
      toast.success(`BOM imported: ${summary.updated} updated. Failed: ${summary.failed}`)
      await fetchPairs()
    } catch (error) {
      console.error('BOM import failed', error)
      toast.error('BOM import failed')
    } finally {
      setIsBomImporting(false)
    }
  }

  const columns = useMemo(
    () =>
      buildCatalogTableColumns<StyleCodePair>({
        dataColumns,
        segment: 'style-code-pairs',
        basePath: '/catalog/style-code-pairs',
        canUpdate,
        canDelete,
        onDelete: handleDelete,
        getEditHref: (row) => `/catalog/style-code-pairs/edit/${getPairId(row)}`,
        deleteDisabled: (row) => deletingId === getPairId(row),
        deleteLoading: (row) => deletingId === getPairId(row),
      }),
    [canUpdate, canDelete, deletingId]
  )

  const busy = isImporting || isBomImporting || isExporting

  const extraToolbarActions = (
    <>
      <UiButton variant="secondary" href="/catalog/style-codes" icon="ri-arrow-left-line">
        Style Codes
      </UiButton>
      <select
        value={status}
        onChange={(e) => setStatus(e.target.value as Status)}
        className="bg-white border border-gray-200 text-[11px] font-medium rounded px-3 py-1.5 pr-8 focus:ring-0 focus:border-gray-300"
        aria-label="Filter by status"
      >
        <option value="">All Status</option>
        <option value="active">Active</option>
        <option value="inactive">Inactive</option>
      </select>
      {/* Packaging materials are hidden for now.
      {canImport ? (
        <>
          <UiButton
            variant="secondary"
            icon="ri-download-line"
            onClick={downloadBomImportTemplate}
            disabled={busy}
          >
            BOM Template
          </UiButton>
          <UiButton
            variant="secondary"
            icon={isBomImporting ? 'ri-loader-4-line' : 'ri-upload-cloud-2-line'}
            onClick={() => bomImportInputRef.current?.click()}
            disabled={busy}
          >
            BOM Import
          </UiButton>
        </>
      ) : null}
      <input
        ref={bomImportInputRef}
        type="file"
        accept=".xlsx,.xls"
        className="hidden"
        onChange={handleBomImport}
        aria-label="Import BOM Excel"
      />
      */}
    </>
  )

  return (
    <>
      <Toaster position="top-right" />
      <CatalogListShell
        seoTitle="Style Code Pairs"
        title="Style Code Pairs"
        count={totalResults}
        searchQuery={search}
        onSearchChange={setSearch}
        itemsPerPage={limit}
        onItemsPerPageChange={(value) => {
          setLimit(value)
          setPage(1)
        }}
        helpContent={catalogHelpBlock(
          'Style Code Pairs',
          'Group style codes into sellable pairs with shared EAN and MRP.',
          [
            'Search pairs by pair style code or EAN',
            'Filter by active/inactive status',
            'Import or export pairs via Excel',
            'Duplicate style codes are allowed in a pair',
          ]
        )}
        extraToolbarActions={extraToolbarActions}
        canImport={canImport}
        fileInputRef={importInputRef}
        onImportClick={() => importInputRef.current?.click()}
        onImportChange={handleImport}
        onExportTemplate={downloadPairsImportTemplate}
        onExport={() => void handleExport()}
        canCreate={canCreate}
        addHref="/catalog/style-code-pairs/add"
        addLabel="Add Pair"
        isLoading={isLoading}
        error={null}
        rows={rows}
        columns={columns}
        rowKey={(row) => getPairId(row)}
        currentPage={page}
        totalPages={totalPages}
        totalResults={totalResults}
        onPageChange={setPage}
        emptyIcon="ri-link"
        emptyAddLabel="Add First Pair"
      >
        {busy ? (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-white/90 rounded">
            <div className="animate-spin rounded-full h-8 w-8 border-2 border-purple-200 border-t-purple-600 mb-3" />
            <p className="text-[11px] font-bold text-gray-700">
              {isExporting
                ? 'Exporting data…'
                : isBomImporting
                  ? 'Importing BOM…'
                  : 'Importing Excel…'}
            </p>
          </div>
        ) : null}
      </CatalogListShell>
    </>
  )
}
