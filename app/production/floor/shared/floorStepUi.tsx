'use client';

import Link from 'next/link';
import React from 'react';
import { DrawerPickField } from '@/shared/components/factory/DrawerFields';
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
 * Racks that belong to one floor (any stock type).
 * Stock type is not required — catalog rows are often created with the wrong type.
 */
export function racksForFloor(racks: ProductionRack[], floor: string): ProductionRack[] {
  return racks.filter((rack) => rack.floor === floor);
}

/**
 * Racks that belong to one floor and one stock type.
 * Prefer {@link racksForFloor} on floor consoles so mis-tagged stock types still appear.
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
  return (
    <DrawerPickField
      id={id}
      label={label}
      hint={hint}
      value={value}
      onChange={onChange}
      options={options}
      searchPlaceholder={`Search ${label.toLowerCase()}`}
      pickPlaceholder={options.length ? `Pick ${label.toLowerCase()}` : 'Nothing saved for this floor'}
      empty={empty}
    />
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
    <p className="text-sm text-[#1d1d1f]">
      Next floor:{' '}
      <Link className="font-semibold text-[rgb(var(--primary))] hover:opacity-80" href={href}>
        {label}
      </Link>
    </p>
  );
}
