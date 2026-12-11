import React from 'react';
import { FabricIssueSummary } from '@/shared/services/factoryApi';
import { formatKg, formatMetres, metresLeft } from './fabricIssueMath';

/**
 * Issued rolls and weight, then issued metres against the bill. An order qty names the piece quantity those metres were issued for.
 */
export function FabricIssueFigures({ summary, orderQty }: { summary: FabricIssueSummary; orderQty?: number }) {
  const rolls = summary.rolls === 1 ? '1 roll issued' : `${summary.rolls} rolls issued`;
  const issued = summary.issuedMetres == null ? null : formatMetres(summary.issuedMetres);
  return (
    <span className="block text-[10px] leading-4 text-[#4B5563]">
      <span className="block">
        {rolls} · {formatKg(summary.weightKg)}
      </span>
      {issued != null && orderQty != null ? (
        <span className="block font-semibold text-[#111827]">
          {issued} issued for order qty {orderQty.toLocaleString('en-IN')}
        </span>
      ) : null}
      {summary.requiredMetres > 0 ? (
        <span className="block">{orderQty != null && summary.issuedMetres != null ? leftOfBill(summary) : metresLine(summary)}</span>
      ) : null}
    </span>
  );
}

/**
 * Leftover metres against the bill, once the issued amount is already named with the order qty.
 */
function leftOfBill(summary: FabricIssueSummary): string {
  const left = metresLeft(summary.requiredMetres, summary.issuedMetres || 0);
  if (left < 0) return `0 m left · ${formatMetres(-left)} over`;
  return `${formatMetres(left)} left of ${formatMetres(summary.requiredMetres)}`;
}

/**
 * Issued and leftover metres once the rolls are loaded. Before that, the bill is the requirement.
 */
function metresLine(summary: FabricIssueSummary): string {
  if (summary.issuedMetres == null) return `${formatMetres(summary.requiredMetres)} required`;
  const left = metresLeft(summary.requiredMetres, summary.issuedMetres);
  const issued = `${formatMetres(summary.issuedMetres)} issued`;
  if (left < 0) return `${issued} · 0 m left · ${formatMetres(-left)} over`;
  return `${issued} · ${formatMetres(left)} left`;
}
