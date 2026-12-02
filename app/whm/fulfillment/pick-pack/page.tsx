'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Seo from '@/shared/layout-components/seo/seo';
import WhmPickBatchTable from './components/WhmPickBatchTable';
import WhmManagePanel from '../../components/WhmManagePanel';
import { whmGet, type WhmBatch, type WhmPage } from '@/shared/services/whmService';
import type { WhmPickBatch, WhmPickBatchStatus } from './mockPickBatches';

type PickPackTab = 'active' | 'history';

const toBatch = (batch: WhmBatch): WhmPickBatch => {
  const required = batch.items.reduce((sum, item) => sum + item.requiredQty, 0);
  const picked = batch.items.reduce((sum, item) => sum + item.pickedQty, 0);
  return {
    id: batch.id,
    batchNumber: batch.batchNumber,
    type: batch.orderIds.length > 1 ? 'combined' : 'single',
    orderNumbers: batch.orderNumbers || [],
    motherWhRefs: batch.clientNames || [],
    itemCount: batch.items.length,
    picked,
    required,
    status: batch.status === 'sent-to-scanning' ? 'sent-to-scanning' : 'picking',
    createdAt: batch.createdAt,
    active: batch.status === 'active',
  };
};

export default function WhmPickPackPage() {
  const [tab, setTab] = useState<PickPackTab>('active');
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState<'' | WhmPickBatchStatus>('');
  const [page, setPage] = useState(1);
  const [batches, setBatches] = useState<WhmPickBatch[]>([]);
  const [orderByBatch, setOrderByBatch] = useState<Record<string, string>>({});
  const [manageOrderId, setManageOrderId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const limit = 20;

  const load = useCallback(async () => {
    const params = new URLSearchParams({
      limit: '100',
      sortBy: 'createdAt:desc',
      status: tab === 'active' ? 'active' : 'sent-to-scanning',
    });
    if (q.trim()) params.set('q', q.trim());
    const result = await whmGet<WhmPage<WhmBatch>>(`/pick-list-batches?${params.toString()}`);
    const next: Record<string, string> = {};
    (result.results || []).forEach((batch) => {
      next[batch.id] = String(batch.orderIds?.[0] || '');
    });
    setOrderByBatch(next);
    setBatches((result.results || []).map(toBatch));
  }, [tab, q]);

  useEffect(() => {
    load().catch((err: Error) => setError(err.message));
  }, [load]);

  const filtered = useMemo(() => {
    if (tab !== 'history' || !statusFilter) return batches;
    return batches.filter((batch) => batch.status === statusFilter);
  }, [batches, tab, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / limit));
  const pageRows = filtered.slice((page - 1) * limit, page * limit);

  return (
    <div className="main-content !p-[10px]">
      <Seo title="Pick & Pack" />
      <div className="bg-white shadow-sm border border-gray-100 overflow-hidden">
        <div className="p-[10px] flex flex-wrap items-center justify-between gap-3 border-b border-gray-100">
          <h1 className="text-2xl font-semibold text-gray-800">Pick & Pack</h1>
          <div className="flex flex-wrap items-center gap-2">
            <input type="search" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="Search batch #" aria-label="Search pick lists" className="border border-gray-200 rounded px-3 py-1.5 text-sm" />
            <button type="button" className="px-3 py-1.5 text-[12px] font-semibold rounded border border-gray-200" onClick={() => load()}>Refresh</button>
          </div>
        </div>
        {error ? <p className="px-[10px] pt-2 text-[11px] text-red-700" role="alert">{error}</p> : null}
        <div className="p-[10px]">
          <div className="flex gap-2 mb-4" role="tablist" aria-label="Pick list views">
            <button type="button" role="tab" aria-selected={tab === 'active'} onClick={() => { setTab('active'); setPage(1); setStatusFilter(''); }} className={`px-3 py-1.5 text-[12px] font-semibold rounded ${tab === 'active' ? 'bg-violet-100 text-violet-800' : 'text-gray-600'}`}>Active</button>
            <button type="button" role="tab" aria-selected={tab === 'history'} onClick={() => { setTab('history'); setPage(1); }} className={`px-3 py-1.5 text-[12px] font-semibold rounded ${tab === 'history' ? 'bg-violet-100 text-violet-800' : 'text-gray-600'}`}>History</button>
          </div>
          <WhmPickBatchTable
            batches={pageRows}
            variant={tab}
            onOpen={(batch) => setManageOrderId(orderByBatch[batch.id] || null)}
          />
          <div className="flex justify-center gap-2 mt-4 text-sm">
            <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Prev</button>
            <span>Page {page} / {totalPages}</span>
            <button type="button" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>Next</button>
          </div>
        </div>
      </div>
      <WhmManagePanel orderId={manageOrderId} onClose={() => setManageOrderId(null)} onChanged={() => load()} />
    </div>
  );
}
