'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { PRODUCTION_STOCK_TYPE_OPTIONS } from '@/shared/constants/handkerchiefCatalog';
import {
  FLOOR_CODE_BY_STAGE,
  FLOOR_DEFAULT_STOCK_TYPE,
  PRODUCTION_FLOOR_OPTIONS,
  formatProductionRackCode,
  normalizeRackBlock,
  productionFloorLabel,
  productionRackCodePrefix,
} from '@/shared/constants/productionFloors';
import { ProductionRack } from '@/shared/services/phase3CatalogService';

export type ProductionRackCreateValues = {
  floor: string;
  block: string;
  count: number;
  stockType: NonNullable<ProductionRack['stockType']>;
};

export type ProductionRackEditValues = {
  code: string;
  floor: string;
  zone: string;
  stockType: NonNullable<ProductionRack['stockType']> | '';
  status: 'active' | 'inactive';
};

export type ProductionRackFormValues = ProductionRackCreateValues | ProductionRackEditValues;

type Props = {
  open: boolean;
  mode: 'create' | 'edit';
  initial?: Partial<ProductionRackEditValues>;
  saving?: boolean;
  onClose: () => void;
  onSubmit: (values: ProductionRackFormValues) => Promise<void> | void;
};

const MAX_BULK = 200;

/**
 * Side drawer for bulk-create or edit of a production rack.
 * Create codes: ST-{floorCode}-{block}-{nnn} e.g. ST-VTC-01-001.
 */
export default function ProductionRackFormDrawer({
  open,
  mode,
  initial,
  saving,
  onClose,
  onSubmit,
}: Props) {
  const [floor, setFloor] = useState('');
  const [block, setBlock] = useState('01');
  const [count, setCount] = useState('4');
  const [stockType, setStockType] = useState<string>('pieces');
  const [code, setCode] = useState('');
  const [zone, setZone] = useState('');
  const [status, setStatus] = useState<'active' | 'inactive'>('active');

  useEffect(() => {
    if (!open) return;
    if (mode === 'edit') {
      setCode(initial?.code || '');
      setFloor(initial?.floor || '');
      setZone(initial?.zone || '');
      setStockType(initial?.stockType || 'pieces');
      setStatus(initial?.status || 'active');
      return;
    }
    setFloor('');
    setBlock('01');
    setCount('4');
    setStockType('pieces');
  }, [open, mode, initial]);

  useEffect(() => {
    if (!open || mode !== 'create' || !floor) return;
    const def = FLOOR_DEFAULT_STOCK_TYPE[floor];
    if (def) setStockType(def);
  }, [floor, open, mode]);

  const floorCode = floor ? FLOOR_CODE_BY_STAGE[floor] || '' : '';
  const blockNorm = normalizeRackBlock(block);
  const qtyPreview = Math.max(1, parseInt(count, 10) || 0);
  const prefix = productionRackCodePrefix(floor, blockNorm);

  const previewCodes = useMemo(() => {
    if (!prefix) return [];
    const n = Math.min(qtyPreview, 3);
    return Array.from({ length: n }, (_, i) => formatProductionRackCode(floor, blockNorm, i + 1));
  }, [prefix, qtyPreview, floor, blockNorm]);

  if (!open) return null;

  /**
   * Validates and submits create or edit payload.
   */
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === 'edit') {
      const nextCode = code.trim();
      if (!nextCode) {
        window.alert('Code is required');
        return;
      }
      await onSubmit({
        code: nextCode,
        floor: floor.trim(),
        zone: zone.trim(),
        stockType: (stockType || '') as ProductionRackEditValues['stockType'],
        status,
      });
      return;
    }
    if (!floor || !floorCode) {
      window.alert('Select a production floor');
      return;
    }
    const qty = parseInt(count, 10);
    if (!Number.isInteger(qty) || qty < 1 || qty > MAX_BULK) {
      window.alert(`Enter a count between 1 and ${MAX_BULK}`);
      return;
    }
    if (!stockType) {
      window.alert('Select a stock type');
      return;
    }
    await onSubmit({
      floor,
      block: blockNorm,
      count: qty,
      stockType: stockType as NonNullable<ProductionRack['stockType']>,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="presentation">
      <button
        type="button"
        className="absolute inset-0 bg-black/50"
        aria-label="Close drawer"
        onClick={onClose}
      />
      <div
        className="relative flex h-full w-full max-w-md flex-col overflow-hidden bg-white shadow-xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="production-rack-form-drawer-title"
      >
        <div className="flex items-center justify-between border-b border-gray-200 p-[10px]">
          <h2 id="production-rack-form-drawer-title" className="text-sm font-bold text-gray-800">
            {mode === 'edit' ? 'Edit Production Rack' : 'Add Production Racks'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-gray-500 hover:text-gray-700"
            aria-label="Close"
          >
            <i className="ri-close-line text-lg" aria-hidden />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="flex flex-1 flex-col gap-4 overflow-auto p-[10px]">
          {mode === 'edit' ? (
            <>
              <div>
                <label htmlFor="rack-code" className="mb-1 block text-[11px] font-bold text-gray-700">
                  Code
                </label>
                <input
                  id="rack-code"
                  type="text"
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  className="w-full rounded border border-gray-200 bg-white px-3 py-2 text-[12px] font-medium focus:border-primary focus:ring-0"
                />
              </div>
              <div>
                <label htmlFor="rack-floor" className="mb-1 block text-[11px] font-bold text-gray-700">
                  Production floor
                </label>
                <select
                  id="rack-floor"
                  value={floor}
                  onChange={(e) => setFloor(e.target.value)}
                  className="w-full rounded border border-gray-200 bg-white px-3 py-2 text-[12px] font-medium focus:border-primary focus:ring-0"
                >
                  <option value="">Select floor</option>
                  {PRODUCTION_FLOOR_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                      {FLOOR_CODE_BY_STAGE[opt.value] ? ` (${FLOOR_CODE_BY_STAGE[opt.value]})` : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="rack-zone" className="mb-1 block text-[11px] font-bold text-gray-700">
                  Zone
                </label>
                <input
                  id="rack-zone"
                  type="text"
                  value={zone}
                  onChange={(e) => setZone(e.target.value)}
                  className="w-full rounded border border-gray-200 bg-white px-3 py-2 text-[12px] font-medium focus:border-primary focus:ring-0"
                />
              </div>
              <div>
                <label htmlFor="rack-stock-type" className="mb-1 block text-[11px] font-bold text-gray-700">
                  Stock type
                </label>
                <select
                  id="rack-stock-type"
                  value={stockType}
                  onChange={(e) => setStockType(e.target.value)}
                  className="w-full rounded border border-gray-200 bg-white px-3 py-2 text-[12px] font-medium focus:border-primary focus:ring-0"
                >
                  <option value="">Select stock type</option>
                  {PRODUCTION_STOCK_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <fieldset>
                <legend className="mb-1 block text-[11px] font-bold text-gray-700">Status</legend>
                <div className="flex gap-4" role="radiogroup" aria-label="Status">
                  <label className="flex cursor-pointer items-center gap-2 text-[12px] font-medium text-gray-800">
                    <input
                      type="radio"
                      name="rack-status"
                      value="active"
                      checked={status === 'active'}
                      onChange={() => setStatus('active')}
                      className="h-3.5 w-3.5 border-gray-300 text-primary focus:ring-primary"
                    />
                    Active
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 text-[12px] font-medium text-gray-800">
                    <input
                      type="radio"
                      name="rack-status"
                      value="inactive"
                      checked={status === 'inactive'}
                      onChange={() => setStatus('inactive')}
                      className="h-3.5 w-3.5 border-gray-300 text-primary focus:ring-primary"
                    />
                    Inactive
                  </label>
                </div>
              </fieldset>
            </>
          ) : (
            <>
              <div>
                <label htmlFor="rack-floor" className="mb-1 block text-[11px] font-bold text-gray-700">
                  Production floor
                </label>
                <select
                  id="rack-floor"
                  required
                  value={floor}
                  onChange={(e) => setFloor(e.target.value)}
                  className="w-full rounded border border-gray-200 bg-white px-3 py-2 text-[12px] font-medium focus:border-primary focus:ring-0"
                  aria-describedby="rack-floor-hint"
                >
                  <option value="">Select floor</option>
                  {PRODUCTION_FLOOR_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                      {FLOOR_CODE_BY_STAGE[opt.value] ? ` (${FLOOR_CODE_BY_STAGE[opt.value]})` : ''}
                    </option>
                  ))}
                </select>
                <p id="rack-floor-hint" className="mt-1 text-[11px] text-gray-500">
                  {floorCode
                    ? `${productionFloorLabel(floor)} → code ${floorCode}`
                    : 'Floor short code becomes part of the rack code.'}
                </p>
              </div>

              <div>
                <label htmlFor="rack-block" className="mb-1 block text-[11px] font-bold text-gray-700">
                  Block
                </label>
                <input
                  id="rack-block"
                  type="text"
                  inputMode="numeric"
                  maxLength={2}
                  required
                  value={block}
                  onChange={(e) => setBlock(e.target.value.replace(/\D/g, '').slice(0, 2))}
                  className="w-full rounded border border-gray-200 bg-white px-3 py-2 text-[12px] font-medium focus:border-primary focus:ring-0"
                  aria-describedby="rack-block-hint"
                />
                <p id="rack-block-hint" className="mt-1 text-[11px] text-gray-500">
                  2-digit block (default 01).
                </p>
              </div>

              <div>
                <label htmlFor="rack-count" className="mb-1 block text-[11px] font-bold text-gray-700">
                  How many racks?
                </label>
                <input
                  id="rack-count"
                  type="number"
                  min={1}
                  max={MAX_BULK}
                  step={1}
                  required
                  value={count}
                  onChange={(e) => setCount(e.target.value)}
                  className="w-full rounded border border-gray-200 bg-white px-3 py-2 text-[12px] font-medium focus:border-primary focus:ring-0"
                  aria-describedby="rack-count-hint"
                />
                <p id="rack-count-hint" className="mt-1 text-[11px] text-gray-500">
                  Creates {qtyPreview} rack{qtyPreview === 1 ? '' : 's'} with auto codes. Max {MAX_BULK}.
                  Continues from the next free number on this floor/block.
                </p>
              </div>

              <div>
                <label htmlFor="rack-stock-type" className="mb-1 block text-[11px] font-bold text-gray-700">
                  Stock type
                </label>
                <select
                  id="rack-stock-type"
                  required
                  value={stockType}
                  onChange={(e) => setStockType(e.target.value)}
                  className="w-full rounded border border-gray-200 bg-white px-3 py-2 text-[12px] font-medium focus:border-primary focus:ring-0"
                >
                  {PRODUCTION_STOCK_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {prefix ? (
                <div className="rounded border border-gray-100 bg-gray-50 p-3" aria-live="polite">
                  <p className="text-[10px] font-bold uppercase tracking-wide text-gray-500">Code format</p>
                  <p className="mt-1 font-mono text-[12px] font-bold text-gray-900">
                    {prefix}001 … {prefix}
                    {String(qtyPreview).padStart(3, '0')}
                  </p>
                  <p className="mt-1 text-[11px] text-gray-500">
                    Example: {previewCodes[0] || `${prefix}001`}. Sequence continues after existing racks on
                    this floor/block.
                  </p>
                </div>
              ) : null}
            </>
          )}

          <div className="mt-auto flex gap-2 border-t border-gray-100 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded border border-gray-200 bg-white px-3 py-1.5 text-[11px] font-bold hover:bg-gray-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || (mode === 'create' && !floor)}
              className="flex-1 rounded bg-primary px-3 py-1.5 text-[11px] font-bold text-white hover:opacity-90 disabled:opacity-50"
            >
              {saving ? (
                <i className="ri-loader-4-line inline-block animate-spin" aria-hidden />
              ) : mode === 'edit' ? (
                'Update'
              ) : (
                `Create ${qtyPreview}`
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
