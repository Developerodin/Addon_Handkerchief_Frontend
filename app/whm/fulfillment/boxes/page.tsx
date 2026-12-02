'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Seo from '@/shared/layout-components/seo/seo';
import WhmBoxesQueueTable from './components/WhmBoxesQueueTable';
import WhmBoxesHistoryTable from './components/WhmBoxesHistoryTable';
import WhmManagePanel from '../../components/WhmManagePanel';
import { listWhmOrders, type WhmOrder } from '@/shared/services/whmService';
import type { WhmBoxHistoryRow, WhmBoxQueueRow } from './mockBoxesQueue';

type BoxesTab = 'active' | 'history';

const excelButtonClass =
  'inline-flex items-center gap-1.5 rounded border border-emerald-600/40 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-emerald-700 shadow-sm transition-colors hover:bg-emerald-50 disabled:opacity-50 disabled:cursor-not-allowed';

export default function WhmFulfillmentBoxesPage() {
  const [tab, setTab] = useState<BoxesTab>('active');
  const [q, setQ] = useState('');
  const [limit, setLimit] = useState(20);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [queue, setQueue] = useState<WhmBoxQueueRow[]>([]);
  const [history, setHistory] = useState<WhmBoxHistoryRow[]>([]);
  const [totalPages, setTotalPages] = useState(1);
  const [totalResults, setTotalResults] = useState(0);
  const [manageId, setManageId] = useState<string | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const flowStatus = tab === 'active'
      ? 'sent-to-scanning,scanning-in-progress,scanning-done,sent-to-billing,billed,ready-to-dispatch'
      : 'dispatched,partial-dispatched,delivered';
    const list = await listWhmOrders({ page, limit, q, flowStatus });
    if (tab === 'active') {
      setQueue((list.results || []).map((order: WhmOrder) => ({
        id: order.id,
        orderNumber: order.orderNumber,
        motherWhRef: order.lines.map((line) => line.styleCode).join(', '),
        clientName: order.clientName,
        batch: order.activeBatchId || '—',
        stage: order.flowStatus,
        scanner: '',
        date: order.createdAt || new Date().toISOString(),
        scanningInProgress: order.flowStatus === 'scanning-in-progress',
        active: true,
      })));
    } else {
      setHistory((list.results || []).map((order: WhmOrder) => ({
        id: order.id,
        orderNumber: order.orderNumber,
        motherWhRef: order.lines.map((line) => line.styleCode).join(', '),
        completedBy: order.dispatch?.courierName || '',
        completedAt: order.dispatch?.dispatchDate || order.createdAt,
        matchSummary: `${order.dispatch?.boxCount || 1} carton${(order.dispatch?.boxCount || 1) === 1 ? '' : 's'}`,
      })));
    }
    setTotalPages(list.totalPages || 1);
    setTotalResults(list.totalResults || 0);
  }, [tab, page, limit, q]);

  useEffect(() => {
    load().catch((err: Error) => setError(err.message));
  }, [load]);

  const pageRows = tab === 'active' ? queue : history;
  const pageIds = pageRows.map((r) => r.id);
  const allPageChecked = pageIds.length > 0 && pageIds.every((id) => selected.has(id));

  const toggleSelected = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const togglePage = (allChecked: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      pageIds.forEach((id) => {
        if (allChecked) next.delete(id);
        else next.add(id);
      });
      return next;
    });
  };

  const handleTabChange = (next: BoxesTab) => {
    setTab(next);
    setPage(1);
    setSelected(new Set());
  };

  const itemLabel = tab === 'active' ? 'orders' : 'sessions';

  return (
    <div className="main-content !p-[10px]">
      <Seo title="Boxes" />
      <div className="bg-white shadow-sm border border-gray-100 overflow-hidden mx-0">
        <div className="p-[10px] border-b border-gray-100 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-lg font-semibold text-gray-800">Boxes</h1>
            <p className="text-[11px] text-gray-500 mt-0.5">Scan packs, label cartons & master cartons for Mumbai dispatch</p>
          </div>
          <button
            type="button"
            onClick={() => load()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-semibold rounded border border-gray-200 bg-white hover:bg-gray-50"
          >
            <i className="ri-refresh-line" aria-hidden />
            Refresh
          </button>
        </div>

        <div className="p-[10px]">
          <div className="flex gap-2 mb-4 border-b border-gray-100 pb-2" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'active'}
              onClick={() => handleTabChange('active')}
              className={`px-3 py-1.5 text-[12px] font-semibold rounded ${
                tab === 'active' ? 'bg-violet-100 text-violet-800' : 'text-gray-600 hover:bg-gray-50'
              }`}
            >
              Active Queue
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'history'}
              onClick={() => handleTabChange('history')}
              className={`px-3 py-1.5 text-[12px] font-semibold rounded ${
                tab === 'history' ? 'bg-violet-100 text-violet-800' : 'text-gray-600 hover:bg-gray-50'
              }`}
            >
              History
            </button>
          </div>

          <div className="flex flex-wrap items-end gap-3 mb-4">
            <div className="flex-1 min-w-[180px] max-w-xs">
              <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">Search</label>
              <input
                type="search"
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  setPage(1);
                }}
                placeholder="Search order #, client…"
                className="w-full border border-gray-200 rounded px-3 py-1.5 text-[12px] focus:ring-1 focus:ring-purple-300 focus:border-purple-400"
              />
            </div>
            <div className="w-28">
              <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">Per page</label>
              <select
                value={limit}
                onChange={(e) => {
                  setLimit(Number(e.target.value));
                  setPage(1);
                }}
                className="w-full border border-gray-200 rounded px-2 py-1.5 text-[12px]"
              >
                <option value={10}>10</option>
                <option value={20}>20</option>
                <option value={50}>50</option>
              </select>
            </div>
            <div className="flex flex-wrap items-center gap-2 ml-auto">
              <button
                type="button"
                disabled={selected.size === 0}
                className={excelButtonClass}
              >
                <i className="ri-file-excel-2-line text-sm" aria-hidden />
                Download selected{selected.size ? ` (${selected.size})` : ''}
              </button>
              <button type="button" disabled={totalResults === 0} className={excelButtonClass}>
                <i className="ri-file-excel-2-line text-sm" aria-hidden />
                Download all
              </button>
            </div>
          </div>

          {tab === 'active' ? (
            <WhmBoxesQueueTable
              rows={queue}
              selected={selected}
              onToggle={toggleSelected}
              onTogglePage={togglePage}
              allPageChecked={allPageChecked}
              onOpen={setManageId}
            />
          ) : (
            <WhmBoxesHistoryTable
              rows={history}
              selected={selected}
              onToggle={toggleSelected}
              onTogglePage={togglePage}
              allPageChecked={allPageChecked}
            />
          )}

          <div className="pt-4 flex flex-wrap items-center justify-between gap-2 text-[11px] text-gray-500">
            <span>
              Page {page} of {totalPages} ({totalResults} {itemLabel})
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="font-semibold disabled:opacity-40"
              >
                Prev
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="font-semibold disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        </div>
      </div>
      {error ? <p className="text-[11px] text-red-700" role="alert">{error}</p> : null}
      <WhmManagePanel orderId={manageId} onClose={() => setManageId(null)} onChanged={() => load()} />
    </div>
  );
}