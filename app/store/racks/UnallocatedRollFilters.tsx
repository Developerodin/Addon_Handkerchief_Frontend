'use client';

import React from 'react';
import { UnallocatedRollFilter } from './unallocatedRollQuery';

interface UnallocatedRollFiltersProps {
  filter: UnallocatedRollFilter;
  lots: string[];
  sorts: string[];
  fabrics: string[];
  searchLabel?: string;
  searchPlaceholder?: string;
  onChange: (next: UnallocatedRollFilter) => void;
  onClear: () => void;
}

/**
 * Search and dropdowns for a storage roll list: barcode, sort number, lot, fabric.
 */
export function UnallocatedRollFilters({
  filter,
  lots,
  sorts,
  fabrics,
  searchLabel = 'Search unallocated rolls',
  searchPlaceholder = 'Roll, barcode, sort no, lot',
  onChange,
  onClear,
}: UnallocatedRollFiltersProps) {
  const active = Boolean(filter.query.trim() || filter.lot || filter.sortNo || filter.fabric);

  return (
    <div className="mb-3 flex flex-wrap items-end gap-2" role="search" aria-label={searchLabel}>
      <label className="min-w-[14rem] flex-1">
        <span className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-gray-500">Search</span>
        <span className="relative block">
          <i className="ri-search-line pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" aria-hidden />
          <input
            type="search"
            value={filter.query}
            placeholder={searchPlaceholder}
            aria-label={searchLabel}
            className="w-full rounded-md border border-gray-200 py-2 pl-8 pr-2 text-xs focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
            onChange={(event) => onChange({ ...filter, query: event.target.value })}
          />
        </span>
      </label>
      <label>
        <span className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-gray-500">Sort no</span>
        <select
          aria-label="Filter by sort number"
          value={filter.sortNo}
          className="min-w-[8rem] rounded-md border border-gray-200 px-2 py-2 text-xs"
          onChange={(event) => onChange({ ...filter, sortNo: event.target.value })}
        >
          <option value="">All sorts</option>
          {sorts.map((sortNo) => (
            <option key={sortNo} value={sortNo}>{sortNo}</option>
          ))}
        </select>
      </label>
      <label>
        <span className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-gray-500">Lot</span>
        <select
          aria-label="Filter by lot number"
          value={filter.lot}
          className="min-w-[12rem] rounded-md border border-gray-200 px-2 py-2 text-xs"
          onChange={(event) => onChange({ ...filter, lot: event.target.value })}
        >
          <option value="">All lots</option>
          {lots.map((lot) => (
            <option key={lot} value={lot}>{lot}</option>
          ))}
        </select>
      </label>
      <label>
        <span className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-gray-500">Fabric</span>
        <select
          aria-label="Filter by fabric"
          value={filter.fabric}
          className="min-w-[10rem] rounded-md border border-gray-200 px-2 py-2 text-xs"
          onChange={(event) => onChange({ ...filter, fabric: event.target.value })}
        >
          <option value="">All fabrics</option>
          {fabrics.map((fabric) => (
            <option key={fabric} value={fabric}>{fabric}</option>
          ))}
        </select>
      </label>
      {active ? (
        <button
          type="button"
          className="rounded-md border border-gray-300 px-3 py-2 text-[11px] font-bold text-gray-700"
          onClick={onClear}
        >
          Clear filters
        </button>
      ) : null}
    </div>
  );
}
