'use client';

import React from 'react';
import { DrawerSection } from '@/shared/components/factory/FactoryDrawer';
import { Machine } from '@/shared/services/phase3CatalogService';
import { floorActionClass } from '../shared/floorStepUi';
import { CutPieceRow } from './types';

const fieldClass =
  'w-full rounded border border-gray-200 px-3 py-1.5 text-[11px] font-medium text-[#495057] focus:border-purple-300 focus:ring-0';

/**
 * Start phase: put one (or optionally more) pieces onto a single table.
 */
export function CutStartSection({
  pieces,
  openedBarcode,
  rackSiblings,
  rackCode,
  tableBarcode,
  machines,
  loading,
  onTableChange,
  onAddPiece,
  onRemovePiece,
  onStart,
}: {
  pieces: CutPieceRow[];
  openedBarcode?: string;
  rackSiblings: CutPieceRow[];
  rackCode: string;
  tableBarcode: string;
  machines: Machine[];
  loading: boolean;
  onTableChange: (value: string) => void;
  onAddPiece: (row: CutPieceRow) => void;
  onRemovePiece: (barcode: string) => void;
  onStart: () => void;
}) {
  return (
    <DrawerSection title="Start">
      <form
        className="grid gap-3 p-3"
        onSubmit={(event) => {
          event.preventDefault();
          onStart();
        }}
      >
        <p className="text-[12px] text-gray-600">
          This job is one piece on one table. Other pieces stay on the rack until you open them (or add them below).
        </p>
        <ul className="grid gap-1" aria-label="Pieces in this job">
          {pieces.map((row) => (
            <li key={row.barcode} className="flex items-center justify-between gap-2 font-mono text-[12px] font-bold text-gray-900">
              <span>{row.barcode}</span>
              {pieces.length > 1 && row.barcode !== openedBarcode ? (
                <button
                  type="button"
                  className="rounded border border-gray-200 bg-white px-2 py-0.5 text-[10px] font-bold text-gray-600 hover:bg-gray-50"
                  onClick={() => onRemovePiece(row.barcode)}
                  aria-label={`Remove ${row.barcode} from this job`}
                >
                  Remove
                </button>
              ) : null}
            </li>
          ))}
        </ul>
        {rackSiblings.length ? (
          <div className="grid gap-1 rounded border border-dashed border-gray-200 p-2">
            <p className="text-[10px] font-bold uppercase tracking-wide text-gray-500">Also on this rack (optional)</p>
            {rackSiblings.map((row) => (
              <button
                key={row.barcode}
                type="button"
                className="rounded border border-gray-200 bg-white px-2 py-1 text-left font-mono text-[11px] font-medium text-purple-700 hover:bg-purple-50"
                onClick={() => onAddPiece(row)}
                aria-label={`Add ${row.barcode} to this table job`}
              >
                + {row.barcode}
              </button>
            ))}
          </div>
        ) : null}
        <label className="text-[11px] font-bold text-[#495057]" htmlFor="spRack">
          Current rack
        </label>
        <input
          id="spRack"
          aria-label="Current rack"
          className={`${fieldClass} cursor-not-allowed bg-gray-50`}
          value={rackCode}
          autoComplete="off"
          readOnly
          disabled
        />
        <label className="text-[11px] font-bold text-[#495057]" htmlFor="spTable">
          Table
        </label>
        <input
          id="spTable"
          aria-label="Table barcode"
          className={fieldClass}
          value={tableBarcode}
          autoComplete="off"
          placeholder="Scan table"
          onChange={(event) => onTableChange(event.target.value)}
          required
        />
        <select aria-label="Table" className={fieldClass} value={tableBarcode} onChange={(event) => onTableChange(event.target.value)}>
          <option value="">Select table</option>
          {machines.map((machine) => (
            <option key={machine.id} value={machine.barcode || ''}>
              {machine.name} · {machine.barcode}
            </option>
          ))}
        </select>
        <button
          type="submit"
          className={floorActionClass}
          disabled={loading || !tableBarcode.trim()}
          title={tableBarcode.trim() ? 'Put this piece on the table' : 'Pick or scan a table first'}
        >
          {pieces.length > 1 ? `Start ${pieces.length} pieces on this table` : 'Start this piece'}
        </button>
      </form>
    </DrawerSection>
  );
}
