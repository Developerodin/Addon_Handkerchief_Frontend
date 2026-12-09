import React from 'react';
import { PurchaseOrderLine, PurchaseOrderRow } from '@/shared/services/factoryApi';
import { formatInr } from './add/purchaseOrderFormModel';

/**
 * Ordered quantity grouped by measurement unit.
 */
function quantityByUnit(lines: PurchaseOrderLine[]): Array<[string, number]> {
  const groups = new Map<string, number>();
  lines.forEach((line) => {
    const unit = line.unitName || '';
    groups.set(unit, (groups.get(unit) || 0) + (line.quantity || 0));
  });
  return [...groups.entries()];
}

/**
 * Compact quantity for summary lines.
 */
function formatMeasure(value: number): string {
  return value.toLocaleString('en-IN', { maximumFractionDigits: 3 });
}

/**
 * Qty × rate, plus GST. Same figure on All PO, PO received, Fabric QC, and the process screen.
 * @param lines Purchase order fabric lines
 */
function amountWithGst(lines: PurchaseOrderLine[]): number {
  return lines.reduce((sum, line) => {
    const sub = (line.quantity || 0) * (line.rate || 0);
    return sum + sub + (sub * (line.gstPercent || 0)) / 100;
  }, 0);
}

/**
 * Summary cell. `amount` is the PO received and Fabric QC list: total, received, ordered, pending.
 */
export function PurchaseOrderSummary({ order, variant = 'rate' }: { order: PurchaseOrderRow; variant?: 'rate' | 'amount' }) {
  const lines = order.lines || [];
  const ordered = quantityByUnit(lines);
  const unit = ordered.length === 1 ? ordered[0][0] : '';
  const orderedQty = lines.reduce((sum, line) => sum + (line.quantity || 0), 0);
  const total = amountWithGst(lines);
  if (variant === 'amount') {
    const received = order.goodsReceivedQuantity || 0;
    const pending = Math.max(0, orderedQty - received);
    const suffix = unit ? ` ${unit}` : '';
    return (
      <div className="flex flex-col gap-0.5 text-[11px] leading-tight">
        <span className="text-xs font-bold text-gray-800">{formatInr(total)}</span>
        {received > 0 ? <span className="font-medium text-gray-500">Rec: {formatMeasure(received)}{suffix}</span> : null}
        <span className="font-medium text-gray-500">Ord: {formatMeasure(orderedQty)}{suffix}</span>
        {pending > 0 ? <span className="font-medium text-orange-600">Pending: {formatMeasure(pending)}{suffix}</span> : null}
      </div>
    );
  }
  const received = order.goodsReceivedQuantity || 0;
  const pending = Math.max(0, orderedQty - received);
  const suffix = unit ? ` ${unit}` : '';
  return (
    <div className="flex flex-col gap-0.5 text-[11px] leading-tight">
      <span className="text-xs font-bold text-gray-800">{formatInr(total)}</span>
      <span className="font-medium text-gray-500">Rec: {formatMeasure(received)}{suffix}</span>
      <span className="font-medium text-gray-500">Ord: {formatMeasure(orderedQty)}{suffix}</span>
      {pending > 0 ? <span className="font-medium text-orange-600">Pending: {formatMeasure(pending)}{suffix}</span> : null}
    </div>
  );
}
