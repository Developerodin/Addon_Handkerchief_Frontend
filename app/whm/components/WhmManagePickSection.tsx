'use client';

import React from 'react';
import type { WhmBatch, WhmOrder } from '@/shared/services/whmService';

type Props = {
  order: WhmOrder;
  batch: WhmBatch | null;
  picks: Record<string, number>;
  setPicks: React.Dispatch<React.SetStateAction<Record<string, number>>>;
  onSavePick: () => Promise<void>;
  onSendToScanning: () => Promise<void>;
  onPrintPickList: () => Promise<void>;
  onPrintStickers: () => Promise<void>;
};

const heading = 'text-[11px] font-bold uppercase tracking-wide text-gray-500 mb-2';
const btn = 'px-3 py-1.5 text-[11px] font-bold rounded';
const btnPrimary = `${btn} bg-purple-600 text-white`;
const btnOutline = `${btn} border border-gray-200 text-gray-800`;

/**
 * Pick quantities, pick-list print, and barcode stickers for one order.
 */
export default function WhmManagePickSection({
  order,
  batch,
  picks,
  setPicks,
  onSavePick,
  onSendToScanning,
  onPrintPickList,
  onPrintStickers,
}: Props) {
  return (
    <section className="mb-4 border-b border-gray-100 pb-4" aria-labelledby="whm-section-pick">
      <h3 id="whm-section-pick" className={heading}>
        Pick &amp; stickers
      </h3>
      <div className="flex flex-wrap gap-2 mb-2">
        <button type="button" className={btnOutline} aria-label="Print pick list" onClick={() => onPrintPickList()}>
          Print pick list
        </button>
        <button
          type="button"
          className={btnOutline}
          aria-label="Print pick stickers"
          disabled={!order.activeBatchId}
          onClick={() => onPrintStickers()}
        >
          Print stickers
        </button>
      </div>
      {batch && batch.status === 'active' ? (
        <div className="space-y-2">
          {batch.items.map((item) => (
            <label key={item.itemKey} className="flex items-center justify-between gap-2 text-[12px]">
              <span>
                Pick {item.styleCode}
                <span className="text-gray-400 ml-1">/ {item.requiredQty}</span>
              </span>
              <input
                type="number"
                min={0}
                max={item.requiredQty}
                className="w-20 border border-gray-200 rounded px-2 py-1"
                value={picks[item.itemKey] ?? 0}
                aria-label={`Picked qty ${item.styleCode}`}
                onChange={(e) => setPicks((current) => ({ ...current, [item.itemKey]: Number(e.target.value) }))}
              />
            </label>
          ))}
          <div className="flex flex-wrap gap-2">
            <button type="button" className={btnPrimary} aria-label="Save pick quantities" onClick={() => onSavePick()}>
              Save pick
            </button>
            <button type="button" className={btnOutline} aria-label="Send batch to scanning" onClick={() => onSendToScanning()}>
              Send to scanning
            </button>
          </div>
        </div>
      ) : (
        <p className="text-[11px] text-gray-500">No active pick batch — create one from Pick &amp; pack.</p>
      )}
    </section>
  );
}