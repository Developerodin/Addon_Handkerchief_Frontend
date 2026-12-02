'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Seo from '@/shared/layout-components/seo/seo';
import { printWhmSheet } from '@/shared/utils/whmPrint';
import { listWhmOrders, whmGet, whmPost, type WhmInvoice, type WhmOrder, type WhmPage } from '@/shared/services/whmService';

/**
 * Bill a scanned order. Rate defaults to the style MRP unless overridden.
 */
export default function WhmBillingPage() {
  const [orders, setOrders] = useState<WhmOrder[]>([]);
  const [invoices, setInvoices] = useState<WhmInvoice[]>([]);
  const [orderId, setOrderId] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const [ready, issued] = await Promise.all([
      listWhmOrders({ flowStatus: 'sent-to-billing', limit: 50 }),
      whmGet<WhmPage<WhmInvoice>>('/invoices?limit=50&sortBy=createdAt:desc'),
    ]);
    setOrders(ready.results || []);
    setInvoices(issued.results || []);
  }, []);

  useEffect(() => {
    load().catch((err: Error) => setError(err.message));
  }, [load]);

  const bill = async () => {
    setError('');
    try {
      await whmPost(`/invoices/from-order/${orderId}`, {});
      setOrderId('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create the invoice');
    }
  };

  const printInvoice = (invoice: WhmInvoice) => {
    printWhmSheet(`Invoice ${invoice.invoiceNumber}`, [invoice.orderNumber, invoice.clientName], {
      headers: ['Style', 'EAN', 'Brand', 'Pack', 'Qty', 'Rate', 'Amount'],
      rows: invoice.items.map((item) => [
        item.styleCode,
        item.eanCode,
        item.brand,
        item.pack,
        String(item.quantity),
        String(item.rate),
        String(item.amount),
      ]),
    });
  };

  return (
    <div className="main-content !p-[10px]">
      <Seo title="WHM billing" />
      <div className="bg-white border border-gray-100 shadow-sm p-[10px]">
        <div className="flex items-center justify-between gap-2 mb-3">
          <h1 className="text-sm font-bold text-gray-800">Billing</h1>
          <button type="button" className="px-3 py-1.5 text-[11px] font-bold border border-gray-200 rounded" onClick={() => load()}>Refresh</button>
        </div>
        {error ? <p className="text-[11px] text-red-700 mb-2" role="alert">{error}</p> : null}
        <div className="flex flex-wrap gap-2 mb-4">
          <select className="border border-gray-200 rounded px-2 py-1.5 text-[12px] min-w-[220px]" value={orderId} onChange={(e) => setOrderId(e.target.value)} aria-label="Order ready to bill">
            <option value="">Order sent to billing</option>
            {orders.map((order) => <option key={order.id} value={order.id}>{order.orderNumber} — {order.clientName}</option>)}
          </select>
          <button type="button" disabled={!orderId} className="px-3 py-1.5 text-[11px] font-bold rounded bg-emerald-600 text-white disabled:opacity-40" onClick={bill}>Generate invoice</button>
        </div>
        <table className="w-full text-[12px] border-collapse">
          <thead>
            <tr className="bg-gray-50 text-left">
              <th className="p-2 border border-gray-200">Invoice</th>
              <th className="p-2 border border-gray-200">Order</th>
              <th className="p-2 border border-gray-200">Client</th>
              <th className="p-2 border border-gray-200">Amount</th>
              <th className="p-2 border border-gray-200">Print</th>
            </tr>
          </thead>
          <tbody>
            {invoices.map((invoice) => (
              <tr key={invoice.id}>
                <td className="p-2 border border-gray-200 font-semibold">{invoice.invoiceNumber}</td>
                <td className="p-2 border border-gray-200">{invoice.orderNumber}</td>
                <td className="p-2 border border-gray-200">{invoice.clientName}</td>
                <td className="p-2 border border-gray-200">{invoice.items.reduce((sum, item) => sum + Number(item.amount || 0), 0)}</td>
                <td className="p-2 border border-gray-200">
                  <button type="button" className="text-[11px] font-bold text-purple-700" onClick={() => printInvoice(invoice)}>Print</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {invoices.length === 0 ? <p className="text-[11px] text-gray-500 py-6 text-center">No invoices yet.</p> : null}
      </div>
    </div>
  );
}
