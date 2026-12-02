'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Seo from '@/shared/layout-components/seo/seo';
import { whmGet, whmPost, type WhmInvoice, type WhmPage, type WhmReturn } from '@/shared/services/whmService';

/**
 * Return billed pieces. Restock adds saleable qty. Damaged does not.
 */
export default function WhmReturnsPage() {
  const [invoices, setInvoices] = useState<WhmInvoice[]>([]);
  const [returns, setReturns] = useState<WhmReturn[]>([]);
  const [invoiceId, setInvoiceId] = useState('');
  const [styleCode, setStyleCode] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [disposition, setDisposition] = useState<'restock' | 'damaged'>('restock');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const [issued, existing] = await Promise.all([
      whmGet<WhmPage<WhmInvoice>>('/invoices?limit=50&sortBy=createdAt:desc'),
      whmGet<WhmPage<WhmReturn>>('/returns?limit=50&sortBy=createdAt:desc'),
    ]);
    setInvoices(issued.results || []);
    setReturns(existing.results || []);
  }, []);

  useEffect(() => {
    load().catch((err: Error) => setError(err.message));
  }, [load]);

  const invoice = invoices.find((row) => row.id === invoiceId);

  const create = async () => {
    setError('');
    try {
      const created = await whmPost<WhmReturn>('/returns', {
        invoiceId,
        items: [{ styleCode, quantity, disposition }],
      });
      await whmPost(`/returns/${created.id}/verify`, {});
      setQuantity(1);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not verify the return');
    }
  };

  return (
    <div className="main-content !p-[10px]">
      <Seo title="WHM returns" />
      <div className="bg-white border border-gray-100 shadow-sm p-[10px]">
        <h1 className="text-sm font-bold text-gray-800 mb-3">Returns</h1>
        {error ? <p className="text-[11px] text-red-700 mb-2" role="alert">{error}</p> : null}
        <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-2 mb-4">
          <select className="border border-gray-200 rounded px-2 py-1.5 text-[12px]" value={invoiceId} onChange={(e) => { setInvoiceId(e.target.value); setStyleCode(''); }} aria-label="Invoice">
            <option value="">Invoice</option>
            {invoices.map((row) => <option key={row.id} value={row.id}>{row.invoiceNumber}</option>)}
          </select>
          <select className="border border-gray-200 rounded px-2 py-1.5 text-[12px]" value={styleCode} onChange={(e) => setStyleCode(e.target.value)} aria-label="Style code">
            <option value="">Style</option>
            {(invoice?.items || []).map((item) => <option key={item.styleCode} value={item.styleCode}>{item.styleCode}</option>)}
          </select>
          <input type="number" min={1} className="border border-gray-200 rounded px-2 py-1.5 text-[12px]" value={quantity} onChange={(e) => setQuantity(Number(e.target.value))} aria-label="Return quantity" />
          <select className="border border-gray-200 rounded px-2 py-1.5 text-[12px]" value={disposition} onChange={(e) => setDisposition(e.target.value as 'restock' | 'damaged')} aria-label="Disposition">
            <option value="restock">Restock</option>
            <option value="damaged">Damaged</option>
          </select>
          <button type="button" disabled={!invoiceId || !styleCode} className="px-3 py-1.5 text-[11px] font-bold rounded bg-purple-600 text-white disabled:opacity-40" onClick={create}>Verify return</button>
        </div>
        <table className="w-full text-[12px] border-collapse">
          <thead>
            <tr className="bg-gray-50 text-left">
              <th className="p-2 border border-gray-200">Return</th>
              <th className="p-2 border border-gray-200">Status</th>
              <th className="p-2 border border-gray-200">Lines</th>
            </tr>
          </thead>
          <tbody>
            {returns.map((row) => (
              <tr key={row.id}>
                <td className="p-2 border border-gray-200 font-semibold">{row.returnNumber}</td>
                <td className="p-2 border border-gray-200">{row.status}</td>
                <td className="p-2 border border-gray-200">{row.items.map((item) => `${item.styleCode} ${item.quantity} ${item.disposition}`).join(', ')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
