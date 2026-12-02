'use client';

import React, { useCallback, useEffect, useState } from 'react';
import WhmInwardReceivedTable from './WhmInwardReceivedTable';
import { printWhmSheet } from '@/shared/utils/whmPrint';
import { searchWhmStyles, whmGet, whmPatch, whmPost, type WhmInward, type WhmPage, type WhmStyleOption } from '@/shared/services/whmService';

type Props = { fixedStatus?: string };

/**
 * Inward list. Pending lines are the upcoming queue. Accept credits stock once.
 */
export default function WhmInwardReceivedPanel({ fixedStatus }: Props) {
  const [search, setSearch] = useState('');
  const [source, setSource] = useState('');
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<WhmInward[]>([]);
  const [totalResults, setTotalResults] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [error, setError] = useState('');
  const [styleQuery, setStyleQuery] = useState('');
  const [styles, setStyles] = useState<WhmStyleOption[]>([]);
  const [styleCodeId, setStyleCodeId] = useState('');
  const [receivedQty, setReceivedQty] = useState(1);
  const [inwardSource, setInwardSource] = useState<'production' | 'transfer'>('production');
  const [productionOrderNumber, setProductionOrderNumber] = useState('');

  const load = useCallback(async () => {
    const params = new URLSearchParams({ page: String(page), limit: '25', sortBy: 'createdAt:desc' });
    if (fixedStatus) params.set('status', fixedStatus);
    if (source) params.set('source', source);
    if (search.trim()) params.set('q', search.trim());
    const result = await whmGet<WhmPage<WhmInward>>(`/inward-receives?${params.toString()}`);
    setRows(result.results || []);
    setTotalResults(result.totalResults || 0);
    setTotalPages(result.totalPages || 1);
  }, [page, fixedStatus, source, search]);

  useEffect(() => {
    load().catch((err: Error) => setError(err.message));
  }, [load]);

  useEffect(() => {
    if (styleQuery.trim().length < 1) return;
    const handle = window.setTimeout(() => {
      searchWhmStyles(styleQuery.trim()).then((result) => setStyles(result.results || [])).catch((err: Error) => setError(err.message));
    }, 250);
    return () => window.clearTimeout(handle);
  }, [styleQuery]);

  const create = async () => {
    setError('');
    try {
      await whmPost('/inward-receives', { styleCodeId, receivedQty, source: inwardSource, productionOrderNumber });
      setStyleCodeId('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not receive');
    }
  };

  /**
   * Moves an inward line to a new status (accept credits stock once).
   */
  const setStatus = async (row: WhmInward, status: WhmInward['status']) => {
    try {
      await whmPatch(`/inward-receives/${row.id}`, { status });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : `Could not set ${status}`);
    }
  };

  const accept = async (row: WhmInward) => setStatus(row, 'accepted');

  const note = async (row: WhmInward) => {
    const payload = await whmGet<{ inwardNumber: string; styleCode: string; eanCode: string; brand: string; pack: string; receivedQty: number; source: string; productionOrderNumber: string }>(`/inward-receives/${row.id}/note`);
    printWhmSheet(`Inward ${payload.inwardNumber}`, [
      payload.styleCode,
      payload.eanCode,
      payload.brand,
      payload.pack,
      `${payload.receivedQty} pcs`,
      payload.source,
      payload.productionOrderNumber,
    ]);
  };

  return (
    <>
      <div className="p-[10px] flex flex-wrap items-end gap-2 border-b border-gray-200">
        <input className="border border-gray-200 rounded px-2 py-1.5 text-[11px] w-36" placeholder="Find style" value={styleQuery} onChange={(e) => setStyleQuery(e.target.value)} aria-label="Find style to receive" />
        <select className="border border-gray-200 rounded px-2 py-1.5 text-[11px]" value={styleCodeId} onChange={(e) => setStyleCodeId(e.target.value)} aria-label="Style to receive">
          <option value="">Style</option>
          {styles.map((style) => <option key={style.id} value={style.id}>{style.styleCode}</option>)}
        </select>
        <input type="number" min={1} className="border border-gray-200 rounded px-2 py-1.5 text-[11px] w-20" value={receivedQty} onChange={(e) => setReceivedQty(Number(e.target.value))} aria-label="Received pieces" />
        <select className="border border-gray-200 rounded px-2 py-1.5 text-[11px]" value={inwardSource} onChange={(e) => setInwardSource(e.target.value as 'production' | 'transfer')} aria-label="Inward source">
          <option value="production">Production</option>
          <option value="transfer">Transfer</option>
        </select>
        <input className="border border-gray-200 rounded px-2 py-1.5 text-[11px] w-28" placeholder="Order no" value={productionOrderNumber} onChange={(e) => setProductionOrderNumber(e.target.value)} aria-label="Production order number" />
        <button type="button" className="px-3 py-1.5 text-[11px] font-bold rounded bg-teal-600 text-white" onClick={create}>Receive</button>
        <button type="button" className="px-3 py-1.5 text-[11px] font-bold rounded border border-gray-200" onClick={() => load()}>Refresh</button>
        <input className="border border-gray-200 rounded px-2 py-1.5 text-[11px]" placeholder="Search" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} aria-label="Search inward" />
        {!fixedStatus ? (
          <select className="border border-gray-200 rounded px-2 py-1.5 text-[11px]" value={source} onChange={(e) => { setSource(e.target.value); setPage(1); }} aria-label="Source filter">
            <option value="">All sources</option>
            <option value="production">Production</option>
            <option value="transfer">Transfer</option>
          </select>
        ) : null}
        <span className="text-[11px] text-gray-600 ml-auto">{totalResults} rows</span>
      </div>
      {error ? <p className="px-[10px] py-2 text-[11px] text-red-700" role="alert">{error}</p> : null}
      <WhmInwardReceivedTable
        rows={rows}
        onAccept={accept}
        onHold={(row) => setStatus(row, 'onhold')}
        onReject={(row) => setStatus(row, 'rejected')}
        onNote={(row) => note(row).catch((err: Error) => setError(err.message))}
      />
      <div className="p-3 flex justify-between text-[11px] border-t border-gray-100">
        <span>Page {page} of {totalPages}</span>
        <div className="flex gap-2">
          <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Prev</button>
          <button type="button" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>Next</button>
        </div>
      </div>
    </>
  );
}
