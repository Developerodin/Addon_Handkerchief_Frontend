'use client';

import React from 'react';
import type { WhmOrder } from '@/shared/services/whmService';

type Props = {
  order: WhmOrder;
  onCreateInvoice: () => Promise<void>;
  onPrintInvoice: () => Promise<void>;
};

const heading = 'text-[11px] font-bold uppercase tracking-wide text-gray-500 mb-2';
const btn = 'px-3 py-1.5 text-[11px] font-bold rounded';
const btnEmerald = `${btn} bg-emerald-600 text-white`;
const btnOutline = `${btn} border border-gray-200 text-gray-800`;

/**
 * Invoice generation and print for a warehouse order.
 */
export default function WhmManageInvoiceSection({ order, onCreateInvoice, onPrintInvoice }: Props) {
  return (
    <section className="mb-4 border-b border-gray-100 pb-4" aria-labelledby="whm-section-invoice">
      <h3 id="whm-section-invoice" className={heading}>
        Invoice
      </h3>
      <p className="text-[11px] text-gray-500 mb-2">
        {order.invoiceId ? 'Invoice linked to this order.' : 'Create invoice after scanning is complete.'}
      </p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={btnEmerald}
          aria-label="Create invoice from order"
          disabled={Boolean(order.invoiceId)}
          onClick={() => onCreateInvoice()}
        >
          Create invoice
        </button>
        <button
          type="button"
          className={btnOutline}
          aria-label="Print invoice"
          disabled={!order.invoiceId}
          onClick={() => onPrintInvoice()}
        >
          Print invoice
        </button>
      </div>
    </section>
  );
}