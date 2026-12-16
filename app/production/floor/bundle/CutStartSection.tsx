'use client';

import React from 'react';
import { DrawerSection } from '@/shared/components/factory/FactoryDrawer';
import { DrawerJobItem, DrawerNote, DrawerPickField, DrawerPrimaryButton, DrawerReadField } from '@/shared/components/factory/DrawerFields';
import { Machine } from '@/shared/services/phase3CatalogService';
import { CutPieceRow } from './types';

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
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          onStart();
        }}
      >
        <DrawerNote>This job is one piece on one table. Other pieces stay on the rack until you open them (or add them below).</DrawerNote>
        <ul className="grid gap-3" aria-label="Pieces in this job">
          {pieces.map((row) => (
            <li key={row.barcode} className="flex items-center justify-between gap-2">
              <DrawerJobItem icon="ri-shirt-line" code={row.barcode} meta={row.rollBarcode ? [`roll ${row.rollBarcode}`] : []} />
              {pieces.length > 1 && row.barcode !== openedBarcode ? (
                <button
                  type="button"
                  className="rounded-lg border border-[#e5e5ea] bg-white px-2.5 py-1 text-xs font-semibold text-[#6e6e73] hover:bg-[#f5f5f7]"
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
          <div className="grid gap-2 rounded-xl border border-dashed border-[#d2d2d7] p-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-[#8e8e93]">Also on this rack (optional)</p>
            {rackSiblings.map((row) => (
              <button
                key={row.barcode}
                type="button"
                className="rounded-lg border border-[#e5e5ea] bg-white px-3 py-2 text-left font-mono text-sm font-medium text-[rgb(var(--primary))] hover:bg-[rgb(var(--primary)/0.06)]"
                onClick={() => onAddPiece(row)}
                aria-label={`Add ${row.barcode} to this table job`}
              >
                + {row.barcode}
              </button>
            ))}
          </div>
        ) : null}
        <DrawerReadField id="spRack" label="Current rack" value={rackCode} />
        <DrawerPickField
          id="spTable"
          label="Table"
          hint="Pick the cutting table. A machine from another floor is not filled in."
          value={tableBarcode}
          onChange={onTableChange}
          searchPlaceholder="Search table"
          pickPlaceholder="Pick a table"
          options={machines
            .filter((machine) => machine.barcode)
            .map((machine) => ({
              id: machine.id,
              value: machine.barcode || '',
              label: `${machine.name} · ${machine.barcode}`,
            }))}
        />
        <DrawerPrimaryButton
          disabled={loading || !tableBarcode.trim()}
          title={tableBarcode.trim() ? 'Put this piece on the table' : 'Pick or scan a table first'}
        >
          {pieces.length > 1 ? `Start ${pieces.length} pieces on this table` : 'Start this piece'}
        </DrawerPrimaryButton>
      </form>
    </DrawerSection>
  );
}
