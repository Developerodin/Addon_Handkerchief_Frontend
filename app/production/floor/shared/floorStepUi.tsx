'use client';

import Link from 'next/link';
import React from 'react';
import { ProductionRack } from '@/shared/services/phase3CatalogService';

export const floorActionClass =
  'rounded bg-purple-600 px-3 py-1.5 text-[11px] font-bold text-white shadow-sm hover:bg-purple-700 disabled:cursor-not-allowed disabled:bg-gray-300 disabled:text-gray-600';

export const receivedEmpty = 'Nothing is on the table. Finished work is under Completed.';

type JobRow = {
  orderId: string;
  status: string;
  rackCode: string;
  machineBarcode: string;
};

/**
 * Pieces from the same order that are still on the same rack, or already on the same machine.
 * @param {T} piece
 * @param {T[]} queue
 */
export function groupSameJob<T extends JobRow>(piece: T, queue: T[]): T[] {
  const same = queue.filter((row) => {
    if (row.orderId !== piece.orderId || row.status !== piece.status) return false;
    if (piece.status === 'in-work') return row.machineBarcode === piece.machineBarcode;
    return row.rackCode === piece.rackCode;
  });
  return same.length ? same : [piece];
}

/**
 * Racks that belong to one floor and one stock type.
 * @param {ProductionRack[]} racks
 * @param {string} floor
 * @param {NonNullable<ProductionRack['stockType']>} stockType
 */
export function racksOnFloor(
  racks: ProductionRack[],
  floor: string,
  stockType: NonNullable<ProductionRack['stockType']>
): ProductionRack[] {
  return racks.filter((rack) => rack.stockType === stockType && rack.floor === floor);
}

/**
 * One choice: pick a saved code or scan it. Both write the same value.
 */
export function PickOrScan({
  id,
  label,
  hint,
  value,
  onChange,
  options,
  empty,
}: {
  id: string;
  label: string;
  hint?: string;
  value: string;
  onChange: (value: string) => void;
  options: { id: string; value: string; label: string }[];
  empty?: React.ReactNode;
}) {
  const listed = options.some((option) => option.value === value);
  return (
    <div className="grid gap-1.5">
      <label className="text-[11px] font-bold text-[#495057]" htmlFor={id}>
        {label}
      </label>
      {hint ? <p className="text-[11px] text-gray-600">{hint}</p> : null}
      <div className="grid gap-1.5 rounded border border-gray-200 bg-gray-50/70 p-2">
        <select
          aria-label={label}
          className="w-full cursor-pointer rounded border border-gray-200 bg-white px-3 py-1.5 text-[11px] font-medium text-[#495057]"
          value={listed ? value : ''}
          onChange={(event) => onChange(event.target.value)}
        >
          <option value="">{options.length ? 'Pick one' : 'Nothing saved for this floor'}</option>
          {options.map((option) => (
            <option key={option.id} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <input
          id={id}
          aria-label={`${label} code`}
          className="w-full rounded border border-gray-200 bg-white px-3 py-1.5 text-[11px] font-medium text-[#495057] placeholder:text-gray-400 focus:border-purple-300 focus:ring-0"
          value={value}
          autoComplete="off"
          placeholder="or scan the code"
          onChange={(event) => onChange(event.target.value)}
        />
      </div>
      {!options.length && empty ? empty : null}
    </div>
  );
}

/**
 * Rack name plus code when the catalog has a different name.
 */
export function rackDisplay(racks: ProductionRack[], code: string): string {
  const trimmed = code.trim();
  const match = racks.find((rack) => rack.code === trimmed || rack.barcode === trimmed);
  if (!match) return trimmed;
  if (match.name && match.name !== match.code) return `${match.name} (${match.code})`;
  return match.code;
}

/**
 * Names the floor that receives this work.
 */
export function NextFloor({ href, label }: { href: string; label: string }) {
  return (
    <p className="text-[12px] text-gray-800">
      Next floor:{' '}
      <Link className="font-bold text-purple-700 hover:text-purple-800" href={href}>
        {label}
      </Link>
    </p>
  );
}
