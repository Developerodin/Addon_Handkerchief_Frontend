'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Seo from '@/shared/layout-components/seo/seo';
import WhmWarehouseOrdersTable from './components/WhmWarehouseOrdersTable';
import { type WhmOrderStatus, type WhmWarehouseOrder } from './mockWarehouseOrders';
import Link from 'next/link';
import WhmManagePanel from '../components/WhmManagePanel';
import { listWhmOrders, whmDelete, whmOrderCounts, whmPost, type WhmOrder } from '@/shared/services/whmService';

const STATUS_TABS: Array<{ id: 'all' | WhmOrderStatus; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'draft', label: 'Draft' },
  { id: 'pending', label: 'Pending' },
  { id: 'in-progress', label: 'In-Progress' },
  { id: 'packed', label: 'Packed' },
  { id: 'dispatched', label: 'Dispatched' },
  { id: 'cancelled', label: 'Cancelled' },
];

const toRow = (order: WhmOrder): WhmWarehouseOrder => ({
  id: order.id,
  orderNumber: order.orderNumber,
  motherWhRef: order.lines.map((line) => line.styleCode).join(', '),
  clientName: order.clientName,
  billCode: String(order.lines.length),
  clientType: order.clientType,
  qty: order.lines.reduce((sum, line) => sum + Number(line.quantity || 0), 0),
  singleRows: order.lines.length,
  multiRows: 0,
  status: order.status as WhmOrderStatus,
  flowStage: order.flowStatus,
  createdAt: order.createdAt || new Date().toISOString(),
});

export default function WhmOrdersPage() {
  const [statusTab, setStatusTab] = useState<'all' | WhmOrderStatus>('all');
  const [clientType, setClientType] = useState('');
  const [q, setQ] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [limit, setLimit] = useState(20);
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<WhmWarehouseOrder[]>([]);
  const [totalResults, setTotalResults] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [selectedOrderIds, setSelectedOrderIds] = useState<Set<string>>(new Set());
  const [manageId, setManageId] = useState<string | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    const [list, cards] = await Promise.all([
      listWhmOrders({
        page,
        limit,
        q,
        status: statusTab === 'all' ? undefined : statusTab,
        clientType: clientType || undefined,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
      }),
      whmOrderCounts(),
    ]);
    setRows((list.results || []).map(toRow));
    setTotalResults(list.totalResults || 0);
    setTotalPages(list.totalPages || 1);
    setCounts(cards);
  }, [page, limit, q, statusTab, clientType, dateFrom, dateTo]);

  useEffect(() => {
    load().catch((err: Error) => setError(err.message));
  }, [load]);

  const generatePick = async () => {
    if (!selectedOrderIds.size) return;
    try {
      await whmPost('/pick-list-batches', { orderIds: Array.from(selectedOrderIds) });
      setSelectedOrderIds(new Set());
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not generate the pick list');
    }
  };

  const remove = async (id: string) => {
    try {
      await whmDelete(`/warehouse-orders/${id}`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete the order');
    }
  };

  return (
    <div className="main-content !p-[10px]">
      <Seo title="Dispatch orders" />
      <div className="bg-white shadow-sm border border-gray-100 overflow-hidden mx-0">
        <div className="p-[10px]">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <div className="w-[3px] h-5 bg-purple-600 rounded-full" />
              <h1 className="text-sm font-bold text-gray-800">Dispatch orders</h1>
              <span className="bg-gray-100 text-gray-500 text-[10px] font-bold px-1.5 py-0.5 rounded shadow-sm">{totalResults}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input type="text" className="bg-white border border-gray-200 px-3 py-1.5 text-[11px] rounded w-44" placeholder="Search order or client" value={q} aria-label="Search orders" onChange={(e) => { setQ(e.target.value); setPage(1); }} />
              <select value={clientType} onChange={(e) => { setClientType(e.target.value); setPage(1); }} aria-label="Filter by client type" className="bg-white border border-gray-200 text-[11px] rounded px-2 py-1.5">
                <option value="">All client types</option>
                <option value="buyer">Buyer</option>
                <option value="holding">Holding</option>
                <option value="internal">Internal</option>
              </select>
              <input type="date" value={dateFrom} onChange={(e) => { setDateFrom(e.target.value); setPage(1); }} aria-label="From date" className="border border-gray-200 rounded px-2 py-1.5 text-[11px]" />
              <input type="date" value={dateTo} onChange={(e) => { setDateTo(e.target.value); setPage(1); }} aria-label="To date" className="border border-gray-200 rounded px-2 py-1.5 text-[11px]" />
              <select value={limit} onChange={(e) => { setLimit(Number(e.target.value)); setPage(1); }} aria-label="Page size" className="border border-gray-200 rounded px-2 py-1.5 text-[11px]">
                <option value={20}>Show 20</option>
                <option value={50}>Show 50</option>
              </select>
              <button type="button" disabled={selectedOrderIds.size === 0} onClick={generatePick} className="px-3 py-1.5 bg-amber-600 text-white text-[11px] font-bold rounded disabled:opacity-40">
                Generate pick list{selectedOrderIds.size ? ` (${selectedOrderIds.size})` : ''}
              </button>
              <Link href="/whm/orders/add/" className="px-3 py-1.5 bg-purple-600 text-white text-[11px] font-bold rounded">Add order</Link>
            </div>
          </div>
          {error ? <p className="mt-2 text-[11px] text-red-700" role="alert">{error}</p> : null}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 mt-4" aria-label="Order counts">
            <Stat label="Draft" value={counts.draft || 0} />
            <Stat label="Pending" value={counts.pending || 0} />
            <Stat label="In-Prog" value={counts['in-progress'] || 0} />
            <Stat label="Packed" value={counts.packed || 0} />
            <Stat label="Dispatch" value={counts.dispatched || 0} />
            <Stat label="Cancelled" value={counts.cancelled || 0} />
          </div>
          <div className="flex flex-wrap border-b border-gray-200 mt-4" role="tablist" aria-label="Order status">
            {STATUS_TABS.map(({ id, label }) => (
              <button key={id} type="button" role="tab" aria-selected={statusTab === id} className={`px-3 py-2 text-[11px] font-bold border-b-2 ${statusTab === id ? 'border-purple-600 text-purple-600' : 'border-transparent text-gray-500'}`} onClick={() => { setStatusTab(id); setPage(1); }}>{label}</button>
            ))}
          </div>
        </div>
        <WhmWarehouseOrdersTable rows={rows} selectedIds={selectedOrderIds} onSelectionChange={setSelectedOrderIds} onView={setManageId} onDelete={remove} />
        <div className="p-[10px] flex justify-between text-[11px] border-t border-gray-100">
          <span>Page {page} of {totalPages}</span>
          <div className="flex gap-2">
            <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Prev</button>
            <button type="button" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>Next</button>
          </div>
        </div>
      </div>
      <WhmManagePanel orderId={manageId} onClose={() => setManageId(null)} onChanged={() => load()} />
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="bg-gray-50 border border-gray-100 rounded p-2 flex items-center justify-between">
      <span className="text-[10px] font-bold text-gray-600 uppercase">{label}</span>
      <span className="text-sm font-bold text-gray-900">{value}</span>
    </div>
  );
}
