'use client';

import React, { useCallback, useEffect, useState } from 'react';
import WhmWarehouseInventoryTable from './WhmWarehouseInventoryTable';
import { whmGet, type WhmPage, type WhmStock } from '@/shared/services/whmService';

type SortKey = 'createdAt:desc' | 'createdAt:asc' | 'updatedAt:desc' | 'updatedAt:asc';

/**
 * Live style-code stock. The header count is the API total.
 */
export default function WhmWarehouseInventoryPanel() {
  const [searchInput, setSearchInput] = useState('');
  const [sortBy, setSortBy] = useState<SortKey>('createdAt:desc');
  const [limit, setLimit] = useState(25);
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<WhmStock[]>([]);
  const [totalResults, setTotalResults] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [error, setError] = useState('');
  const [logText, setLogText] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const params = new URLSearchParams({ page: String(page), limit: String(limit), sortBy });
      if (searchInput.trim()) params.set('q', searchInput.trim());
      const result = await whmGet<WhmPage<WhmStock>>(`/warehouse-inventory?${params.toString()}`);
      setRows(result.results || []);
      setTotalResults(result.totalResults || 0);
      setTotalPages(result.totalPages || 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load stock');
    }
  }, [page, limit, sortBy, searchInput]);

  useEffect(() => {
    load();
  }, [load]);

  const viewLog = async (row: WhmStock) => {
    try {
      const logs = await whmGet<WhmPage<{ action: string; message: string; createdAt?: string }>>(`/warehouse-inventory/${row.id}/logs?limit=5`);
      const text = (logs.results || []).map((entry) => `${entry.action}: ${entry.message}`).join('\n') || 'No movements yet';
      setLogText(`${row.styleCode}\n${text}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load the log');
    }
  };

  return (
    <>
      <div className="p-[10px] flex flex-wrap items-center gap-2 border-b border-gray-300 bg-white">
        <button type="button" className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-gray-300 text-[#495057] text-[11px] font-bold rounded hover:bg-gray-50" onClick={load}>
          <i className="ri-refresh-line text-xs" aria-hidden />
          Refresh
        </button>
        <div className="relative flex-1 min-w-[140px] max-w-[240px]">
          <i className="ri-search-line absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400 text-xs" aria-hidden />
          <input type="text" value={searchInput} onChange={(e) => { setSearchInput(e.target.value); setPage(1); }} placeholder="Style, EAN, brand…" aria-label="Search stock" className="bg-white border border-gray-300 pl-8 pr-3 py-1.5 text-[11px] rounded w-full" />
        </div>
        <select value={sortBy} onChange={(e) => { setSortBy(e.target.value as SortKey); setPage(1); }} aria-label="Sort stock" className="bg-white border border-gray-300 text-[11px] rounded px-2 py-1.5">
          <option value="createdAt:desc">Newest</option>
          <option value="createdAt:asc">Oldest</option>
          <option value="updatedAt:desc">Updated ↓</option>
          <option value="updatedAt:asc">Updated ↑</option>
        </select>
        <select value={limit} onChange={(e) => { setLimit(Number(e.target.value)); setPage(1); }} aria-label="Rows per page" className="bg-white border border-gray-300 text-[11px] rounded px-2 py-1.5">
          <option value={10}>10 / page</option>
          <option value={25}>25 / page</option>
          <option value={50}>50 / page</option>
        </select>
        <span className="text-[11px] font-medium text-gray-600 ml-auto">{totalResults} rows</span>
      </div>
      {error ? <p className="px-[10px] py-2 text-[11px] text-red-700" role="alert">{error}</p> : null}
      {logText ? <pre className="mx-[10px] my-2 text-[11px] bg-gray-50 border border-gray-200 rounded p-2 whitespace-pre-wrap">{logText}</pre> : null}
      <div className="border border-gray-300 border-t-0 overflow-hidden bg-white">
        <WhmWarehouseInventoryTable rows={rows} onView={viewLog} />
        <div className="p-3 flex items-center justify-between border-t border-gray-200 bg-gray-50 text-[11px]">
          <span>Page {page} of {totalPages}</span>
          <div className="flex gap-2">
            <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="px-3 py-1 font-bold disabled:opacity-30">Prev</button>
            <button type="button" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} className="px-3 py-1 font-bold disabled:opacity-30">Next</button>
          </div>
        </div>
      </div>
    </>
  );
}
