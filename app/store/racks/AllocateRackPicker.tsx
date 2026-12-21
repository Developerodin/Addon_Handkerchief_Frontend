'use client';

import React, { useMemo, useState } from 'react';
import { StorageRackCard } from './RackDetailsDrawer';

export interface AllocateRackPickerProps {
  racks: StorageRackCard[];
  selectedCode: string;
  loading: boolean;
  onSelect: (code: string) => void;
}

const OCCUPANCY = [
  { id: '', label: 'All' },
  { id: 'empty', label: 'Empty' },
  { id: 'occupied', label: 'Occupied' },
] as const;

/**
 * Keeps racks that match search, occupancy, and section.
 */
function filterRacks(
  racks: StorageRackCard[],
  filters: { query: string; occupancy: string; section: string },
): StorageRackCard[] {
  const code = filters.query.trim().toLowerCase();
  return racks.filter((rack) => {
    if (filters.occupancy === 'empty' && rack.count) return false;
    if (filters.occupancy === 'occupied' && !rack.count) return false;
    if (filters.section && rack.zone !== filters.section) return false;
    if (!code) return true;
    return (
      rack.code.toLowerCase().includes(code) ||
      (rack.barcode || '').toLowerCase().includes(code) ||
      (rack.name || '').toLowerCase().includes(code)
    );
  });
}

/**
 * Groups filtered racks by section so the picker stacks like Rolls storage.
 */
function groupBySection(racks: StorageRackCard[]): Array<[string, StorageRackCard[]]> {
  const groups = new Map<string, StorageRackCard[]>();
  racks.forEach((rack) => {
    const key = rack.zone || rack.floor || 'Unsectioned';
    const list = groups.get(key) || [];
    list.push(rack);
    groups.set(key, list);
  });
  return [...groups.entries()].sort(([left], [right]) => left.localeCompare(right));
}

/**
 * Searchable rack grid for allocating a roll. Same section/occupancy idea as Rolls storage.
 */
export function AllocateRackPicker({ racks, selectedCode, loading, onSelect }: AllocateRackPickerProps) {
  const [query, setQuery] = useState('');
  const [occupancy, setOccupancy] = useState('');
  const [section, setSection] = useState('');

  const sections = useMemo(
    () => [...new Set(racks.map((rack) => rack.zone).filter(Boolean))].sort(),
    [racks],
  );
  const filtered = useMemo(
    () => filterRacks(racks, { query, occupancy, section }),
    [racks, query, occupancy, section],
  );
  const groups = useMemo(() => groupBySection(filtered), [filtered]);
  const selected = racks.find((rack) => rack.code === selectedCode) || null;

  return (
    <div className="space-y-3">
      <input type="hidden" id="allocate-rack" value={selectedCode} />
      <div className="flex flex-wrap gap-2">
        <input
          type="search"
          value={query}
          placeholder="Rack code or barcode"
          aria-label="Search rack"
          className="min-w-0 flex-1 rounded-md border border-gray-200 px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
          onChange={(event) => setQuery(event.target.value)}
        />
        <select
          aria-label="Section"
          value={section}
          className="rounded-md border border-gray-200 px-2 py-2 text-xs"
          onChange={(event) => setSection(event.target.value)}
        >
          <option value="">All sections</option>
          {sections.map((zone) => (
            <option key={zone} value={zone}>{zone}</option>
          ))}
        </select>
      </div>
      <div className="flex flex-wrap gap-1" role="group" aria-label="Occupancy">
        {OCCUPANCY.map((option) => (
          <button
            key={option.id || 'all'}
            type="button"
            aria-pressed={occupancy === option.id}
            className={`rounded-md px-2.5 py-1.5 text-[11px] font-bold ${occupancy === option.id ? 'bg-primary text-white' : 'border border-gray-200 text-gray-600'}`}
            onClick={() => setOccupancy(option.id)}
          >
            {option.label}
          </button>
        ))}
      </div>
      <p className="text-[11px] text-gray-500">
        {selected
          ? `Selected ${selected.code} · ${selected.count} roll${selected.count === 1 ? '' : 's'} stacked`
          : `${filtered.length} rack${filtered.length === 1 ? '' : 's'} · pick one to stack this roll`}
      </p>
      {loading ? <p className="py-6 text-center text-xs text-gray-500" role="status">Loading racks…</p> : null}
      {!loading && !filtered.length ? <p className="py-6 text-center text-xs text-gray-500">No racks match.</p> : null}
      <div className="max-h-[52vh] space-y-3 overflow-y-auto pr-1" role="listbox" aria-label="Rack">
        {groups.map(([zone, rows]) => (
          <section key={zone} aria-label={`Section ${zone}`}>
            <h3 className="mb-1.5 text-[10px] font-bold uppercase tracking-wide text-gray-400">{zone}</h3>
            <div className="grid grid-cols-2 gap-2">
              {rows.map((rack) => {
                const active = rack.code === selectedCode;
                return (
                  <button
                    key={rack.code}
                    type="button"
                    role="option"
                    aria-selected={active}
                    aria-label={`Select rack ${rack.code}, ${rack.count} stacked`}
                    className={`rounded-lg border px-2 py-2 text-left text-xs font-medium transition-colors ${
                      active
                        ? 'border-primary bg-primary/10 text-primary'
                        : rack.count
                          ? 'border-emerald-300 bg-emerald-100 text-emerald-950 hover:border-emerald-400'
                          : 'border-emerald-200 bg-emerald-50 text-emerald-900 hover:border-emerald-300'
                    }`}
                    onClick={() => onSelect(rack.code)}
                  >
                    <span className="block truncate">{rack.code}</span>
                    <span className="mt-0.5 block text-[10px] font-normal text-gray-500">
                      {rack.count ? `${rack.count} stacked` : 'Empty'}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
