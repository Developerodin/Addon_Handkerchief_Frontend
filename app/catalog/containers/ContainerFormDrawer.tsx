'use client';

import React, { useEffect, useState } from 'react';
import { CONTAINER_TYPE_TEAR_WEIGHT_DEFAULTS } from '@/shared/constants/handkerchiefCatalog';
import { Container } from '@/shared/services/phase3CatalogService';

export type ContainerFormValues = {
  type: NonNullable<Container['type']>;
  tearWeight: string;
  status: 'active' | 'inactive';
  /** Create only — how many to create (1–500). */
  count?: number;
};

type LockedType = 'container' | 'trolley';

type Props = {
  open: boolean;
  mode: 'create' | 'edit';
  /** Type is fixed by the list tab (Container | Trolley) — no picker. */
  lockedType: LockedType;
  initial?: Partial<ContainerFormValues>;
  saving?: boolean;
  onClose: () => void;
  onSubmit: (values: ContainerFormValues) => Promise<void> | void;
};

const MAX_BULK = 500;

/**
 * Side drawer for create/edit. Create asks how many; type comes from the active tab.
 */
export default function ContainerFormDrawer({
  open,
  mode,
  lockedType,
  initial,
  saving,
  onClose,
  onSubmit,
}: Props) {
  const [count, setCount] = useState('1');
  const [tearWeight, setTearWeight] = useState('');
  const [status, setStatus] = useState<'active' | 'inactive'>('active');

  const entityLabel = lockedType === 'trolley' ? 'Trolley' : 'Container';
  const entityPlural = lockedType === 'trolley' ? 'trolleys' : 'containers';

  useEffect(() => {
    if (!open) return;
    setCount('1');
    setTearWeight(
      initial?.tearWeight != null && initial.tearWeight !== ''
        ? String(initial.tearWeight)
        : String(CONTAINER_TYPE_TEAR_WEIGHT_DEFAULTS[lockedType] ?? ''),
    );
    setStatus(initial?.status ?? 'active');
  }, [open, initial, lockedType]);

  if (!open) return null;

  /**
   * Submits create (bulk) or edit payload.
   */
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === 'create') {
      const qty = parseInt(count, 10);
      if (!Number.isInteger(qty) || qty < 1 || qty > MAX_BULK) {
        window.alert(`Enter a count between 1 and ${MAX_BULK}`);
        return;
      }
      await onSubmit({
        type: lockedType,
        tearWeight: tearWeight.trim(),
        status: 'active',
        count: qty,
      });
      return;
    }
    await onSubmit({
      type: lockedType,
      tearWeight: tearWeight.trim(),
      status,
    });
  };

  const qtyPreview = Math.max(1, parseInt(count, 10) || 0);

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
        aria-labelledby="container-form-drawer-title"
      >
        <div className="flex items-center justify-between border-b border-gray-200 p-[10px]">
          <h2 id="container-form-drawer-title" className="text-sm font-bold text-gray-800">
            {mode === 'edit' ? `Edit ${entityLabel}` : `Add ${entityLabel}`}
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
          {mode === 'create' ? (
            <div>
              <label htmlFor="container-count" className="mb-1 block text-[11px] font-bold text-gray-700">
                How many {entityPlural}?
              </label>
              <input
                id="container-count"
                type="number"
                min={1}
                max={MAX_BULK}
                step={1}
                required
                value={count}
                onChange={(e) => setCount(e.target.value)}
                className="w-full rounded border border-gray-200 bg-white px-3 py-2 text-[12px] font-medium focus:border-primary focus:ring-0"
                aria-describedby="container-count-hint"
              />
              <p id="container-count-hint" className="mt-1 text-[11px] text-gray-500">
                Creates {qtyPreview} {qtyPreview === 1 ? entityLabel.toLowerCase() : entityPlural} with auto names
                ({entityLabel} 1…). Max {MAX_BULK}.
              </p>
            </div>
          ) : null}
          <div>
            <label htmlFor="container-tear-weight" className="mb-1 block text-[11px] font-bold text-gray-700">
              Tear Weight (kg)
            </label>
            <input
              id="container-tear-weight"
              type="number"
              step="0.001"
              min="0"
              value={tearWeight}
              onChange={(e) => setTearWeight(e.target.value)}
              placeholder={lockedType === 'trolley' ? 'e.g. 4.12' : 'e.g. 1.98'}
              className="w-full rounded border border-gray-200 bg-white px-3 py-2 text-[12px] font-medium focus:border-primary focus:ring-0"
            />
          </div>
          {mode === 'edit' ? (
            <fieldset>
              <legend className="mb-1 block text-[11px] font-bold text-gray-700">Status</legend>
              <div className="flex gap-4" role="radiogroup" aria-label="Status">
                <label className="flex cursor-pointer items-center gap-2 text-[12px] font-medium text-gray-800">
                  <input
                    type="radio"
                    name="container-status"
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
                    name="container-status"
                    value="inactive"
                    checked={status === 'inactive'}
                    onChange={() => setStatus('inactive')}
                    className="h-3.5 w-3.5 border-gray-300 text-primary focus:ring-primary"
                  />
                  Inactive
                </label>
              </div>
            </fieldset>
          ) : null}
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
              disabled={saving}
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
