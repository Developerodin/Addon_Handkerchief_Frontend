'use client';

import React from 'react';

export type WhmDispatchForm = {
  courierName: string;
  trackingNumber: string;
  vehicleDetails: string;
  shippingRemarks: string;
  boxCount: number;
  grossWeightKg: number;
  netWeightKg: number;
};

type Props = {
  form: WhmDispatchForm;
  setForm: React.Dispatch<React.SetStateAction<WhmDispatchForm>>;
  onSaveDetails: () => Promise<void>;
  onDispatch: () => Promise<void>;
  onPrintPacking: () => Promise<void>;
  onPrintCartonLabels: () => Promise<void>;
};

const heading = 'text-[11px] font-bold uppercase tracking-wide text-gray-500 mb-2';
const btn = 'px-3 py-1.5 text-[11px] font-bold rounded';
const btnTeal = `${btn} bg-teal-700 text-white`;
const btnOutline = `${btn} border border-gray-200 text-gray-800`;
const input = 'border border-gray-200 rounded px-2 py-1.5 text-[12px] w-full';

/**
 * Packing weights, dispatch details, and outbound prints.
 */
export default function WhmManageDispatchSection({
  form,
  setForm,
  onSaveDetails,
  onDispatch,
  onPrintPacking,
  onPrintCartonLabels,
}: Props) {
  const patch = (part: Partial<WhmDispatchForm>) => setForm((current) => ({ ...current, ...part }));

  return (
    <section aria-labelledby="whm-section-dispatch">
      <h3 id="whm-section-dispatch" className={heading}>
        Pack &amp; dispatch
      </h3>
      <div className="grid grid-cols-2 gap-2 mb-2">
        <input className={input} placeholder="Courier" value={form.courierName} aria-label="Courier name" onChange={(e) => patch({ courierName: e.target.value })} />
        <input className={input} placeholder="Tracking #" value={form.trackingNumber} aria-label="Tracking number" onChange={(e) => patch({ trackingNumber: e.target.value })} />
        <input className={input} placeholder="Vehicle" value={form.vehicleDetails} aria-label="Vehicle details" onChange={(e) => patch({ vehicleDetails: e.target.value })} />
        <input className={input} placeholder="Shipping remarks" value={form.shippingRemarks} aria-label="Shipping remarks" onChange={(e) => patch({ shippingRemarks: e.target.value })} />
        <input type="number" min={1} className={input} value={form.boxCount} aria-label="Box count" onChange={(e) => patch({ boxCount: Number(e.target.value) })} />
        <input
          type="number"
          min={0}
          step={0.01}
          className={input}
          placeholder="Gross kg"
          value={form.grossWeightKg}
          aria-label="Gross weight in kilograms"
          onChange={(e) => patch({ grossWeightKg: Number(e.target.value) })}
        />
        <input
          type="number"
          min={0}
          step={0.01}
          className={input}
          placeholder="Net kg"
          value={form.netWeightKg}
          aria-label="Net weight in kilograms"
          onChange={(e) => patch({ netWeightKg: Number(e.target.value) })}
        />
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={btnOutline} aria-label="Save dispatch details" onClick={() => onSaveDetails()}>
          Save dispatch details
        </button>
        <button type="button" className={btnTeal} aria-label="Mark order dispatched" onClick={() => onDispatch()}>
          Dispatch
        </button>
        <button type="button" className={btnOutline} aria-label="Print packing list" onClick={() => onPrintPacking()}>
          Packing list
        </button>
        <button type="button" className={btnOutline} aria-label="Print carton labels" onClick={() => onPrintCartonLabels()}>
          Carton labels
        </button>
      </div>
    </section>
  );
}