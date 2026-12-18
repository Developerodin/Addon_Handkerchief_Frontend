'use client';

import React, { useEffect, useRef, useState } from 'react';
import { PurchaseOrderLine } from '@/shared/services/factoryApi';
import { cutoffKey } from './cutoffApproval';
import { PackingCartonTable } from './PackingListPdfPreview';
import {
  autoTransitQuantity,
  lineLabel,
  PackingCarton,
  TransitPackEntry,
} from './markInTransitModel';

const cell = 'border border-gray-300 px-2 py-1.5 text-left text-[10px] font-bold uppercase tracking-wider text-gray-700';
const inputClass = 'w-full min-w-[4.5rem] border-0 bg-transparent px-1.5 py-1 text-xs text-gray-900 focus:bg-primary/5 focus:outline-none';
const lockedClass = `${inputClass} cursor-default bg-gray-50 text-gray-700 focus:bg-gray-50`;

/**
 * Formats a numeric qty for display in the selected-items summary.
 */
function formatQty(value: number): string {
  return Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
}

/** Quantity on this packing list for one purchase-order line (from carton rows). */
function packedQuantity(line: PurchaseOrderLine, cartons: PackingCarton[]): number {
  return cartons.reduce((sum, row) => sum + (row.lineId === line.lineId ? Number(row.totalQty) || 0 : 0), 0);
}

/**
 * Shipment qty shown next to a selected line: carton sum, or the manual entry.
 */
function shipmentQty(line: PurchaseOrderLine, entry: TransitPackEntry): number {
  if (entry.cartons.length) return packedQuantity(line, entry.cartons);
  return Number(entry.lineQuantities[line.lineId]) || 0;
}

/**
 * Selected-items total line: uses entered/carton shipment qty, never the PO ordered qty.
 */
function selectedTotal(lines: PurchaseOrderLine[], entry: TransitPackEntry): string {
  const itemLabel = lines.length === 1 ? '1 item' : `${lines.length} items`;
  const amount = lines.reduce((sum, line) => sum + shipmentQty(line, entry), 0);
  const units = Array.from(new Set(lines.map((line) => line.unitName).filter(Boolean)));
  const unit = units.length === 1 ? ` ${units[0]}` : '';
  return `Total · ${itemLabel} · ${formatQty(amount)}${unit}`;
}

/**
 * True when carton packing covers only part of the ordered quantity.
 */
function packingIsPartial(lines: PurchaseOrderLine[], cartons: PackingCarton[]): boolean {
  if (!cartons.length) return false;
  return lines.some((line) => {
    const packed = packedQuantity(line, cartons);
    const ordered = Number(line.quantity || 0);
    return packed > 0 && packed + 0.001 < ordered;
  });
}

/**
 * One packlist entry table: PO lines, courier fields, and shipment qty per selected line.
 */
export function PacklistEntry({
  index,
  entry,
  lines,
  approvedKeys,
  canRemove,
  onChange,
  onRemove,
  onPdf,
  readingPdf,
  onCartons,
}: {
  index: number;
  entry: TransitPackEntry;
  lines: PurchaseOrderLine[];
  approvedKeys: Set<string>;
  canRemove: boolean;
  onChange: (next: Partial<TransitPackEntry>) => void;
  onRemove: () => void;
  onPdf: (file: File) => void;
  readingPdf: boolean;
  onCartons: (cartons: PackingCarton[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLTableCellElement>(null);
  const selected = lines.filter((line) => entry.lineIds.includes(line.lineId));

  useEffect(() => {
    if (!open) return undefined;
    const close = (event: MouseEvent) => {
      if (!boxRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  /**
   * Toggles a PO line on the packlist and drops its shipment qty when removed.
   */
  const toggleLine = (line: PurchaseOrderLine, checked: boolean) => {
    const lineIds = checked ? entry.lineIds.filter((id) => id !== line.lineId) : [...entry.lineIds, line.lineId];
    const lineQuantities = { ...entry.lineQuantities };
    if (checked) delete lineQuantities[line.lineId];
    onChange({
      lineIds,
      lineQuantities,
      quantity: autoTransitQuantity(lineIds, lineQuantities, entry.cartons),
    });
  };

  /**
   * Updates manual shipment qty for one selected line and refreshes the locked total.
   */
  const setLineQty = (lineId: string, raw: string) => {
    const lineQuantities = { ...entry.lineQuantities, [lineId]: raw.replace(/[^\d.]/g, '') };
    onChange({
      lineQuantities,
      quantity: autoTransitQuantity(entry.lineIds, lineQuantities, entry.cartons),
    });
  };

  return (
    <section className="overflow-hidden rounded border border-gray-300">
      <div className="flex items-center justify-between bg-gray-50 px-3 py-1.5">
        <h3 className="text-[11px] font-bold uppercase tracking-wide text-gray-700">Packlist entry {index + 1}</h3>
        {canRemove ? (
          <button type="button" className="text-[11px] font-semibold text-red-600" onClick={onRemove} aria-label={`Remove packlist entry ${index + 1}`}>
            Remove
          </button>
        ) : null}
      </div>
      <div className="overflow-x-auto">
        <table className="min-w-full border-collapse">
          <thead>
            <tr>
              {['PO items', 'Packing #', 'Courier name', 'Courier number', 'Vehicle #', 'Challan #', 'Dispatch', 'Est. delivery', 'Rolls', 'Wt (kg)', 'Total qty'].map((label, column) => (
                <th key={label} className={cell}>{label}{column === 0 || column === 1 || column === 2 || (column >= 6 && column <= 9) ? ' *' : ''}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <td ref={boxRef} className="relative border border-gray-300 p-1 align-top">
                <button type="button" aria-expanded={open} aria-label="Select PO lines" className="w-40 px-1.5 py-1 text-left text-xs text-gray-700" onClick={() => setOpen((value) => !value)}>
                  {selected.length ? `${selected.length} selected` : 'Select PO lines...'}
                </button>
                {open ? (
                  <ul className="absolute left-0 z-20 mt-1 max-h-40 w-64 overflow-auto rounded border border-gray-200 bg-white shadow-lg" role="listbox" aria-label="PO lines" aria-multiselectable="true">
                    {lines.map((line) => {
                      const approved = approvedKeys.has(cutoffKey(line));
                      const checked = approved && entry.lineIds.includes(line.lineId);
                      return (
                        <li key={line.lineId}>
                          <label className={`flex items-start gap-2 px-2 py-1.5 text-xs ${approved ? 'cursor-pointer hover:bg-gray-50' : 'cursor-not-allowed text-gray-400'}`}>
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={!approved}
                              aria-label={approved ? lineLabel(line) : `${lineLabel(line)}, cutoff not approved`}
                              onChange={() => {
                                if (!approved) return;
                                toggleLine(line, checked);
                              }}
                            />
                            <span>
                              {lineLabel(line)}
                              {approved ? null : <span className="mt-0.5 block text-[10px] font-semibold text-amber-700">Cutoff not approved</span>}
                            </span>
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                ) : null}
              </td>
              <td className="border border-gray-300 p-0"><input aria-label="Packing number" className={inputClass} value={entry.packingNumber} onChange={(event) => onChange({ packingNumber: event.target.value })} /></td>
              <td className="border border-gray-300 p-0"><input aria-label="Courier name" className={inputClass} value={entry.courierName} onChange={(event) => onChange({ courierName: event.target.value })} /></td>
              <td className="border border-gray-300 p-0"><input aria-label="Courier number" className={inputClass} value={entry.courierNumber} onChange={(event) => onChange({ courierNumber: event.target.value })} /></td>
              <td className="border border-gray-300 p-0"><input aria-label="Vehicle number" className={inputClass} value={entry.vehicleNumber} onChange={(event) => onChange({ vehicleNumber: event.target.value })} /></td>
              <td className="border border-gray-300 p-0"><input aria-label="Challan number" className={inputClass} value={entry.challanNumber} onChange={(event) => onChange({ challanNumber: event.target.value })} /></td>
              <td className="border border-gray-300 p-0"><input aria-label="Dispatch date" type="date" className={inputClass} value={entry.dispatchDate} onChange={(event) => onChange({ dispatchDate: event.target.value })} /></td>
              <td className="border border-gray-300 p-0"><input aria-label="Estimated delivery" type="date" className={inputClass} value={entry.estimatedDelivery} onChange={(event) => onChange({ estimatedDelivery: event.target.value })} /></td>
              <td className="border border-gray-300 p-0"><input aria-label="Rolls" inputMode="numeric" readOnly={entry.cartons.length > 0} className={entry.cartons.length ? lockedClass : inputClass} value={entry.rolls} onChange={(event) => onChange({ rolls: event.target.value.replace(/[^\d]/g, '') })} /></td>
              <td className="border border-gray-300 p-0"><input aria-label="Weight" inputMode="decimal" readOnly={entry.cartons.length > 0} className={entry.cartons.length ? lockedClass : inputClass} value={entry.weight} onChange={(event) => onChange({ weight: event.target.value.replace(/[^\d.]/g, '') })} /></td>
              <td className="border border-gray-300 p-0">
                <input
                  aria-label="Total quantity"
                  inputMode="decimal"
                  readOnly
                  className={lockedClass}
                  value={entry.quantity}
                  title="Auto-calculated from selected item qty"
                />
              </td>
            </tr>
            <tr>
              <td className="border border-gray-300 bg-gray-50 px-2 py-1 text-[10px] font-bold uppercase text-gray-600">Notes</td>
              <td className="border border-gray-300 p-0" colSpan={10}>
                <textarea aria-label="Packlist notes" rows={2} placeholder="Optional remarks..." className={`${inputClass} resize-y`} value={entry.notes} onChange={(event) => onChange({ notes: event.target.value })} />
              </td>
            </tr>
            <tr>
              <td className="border border-gray-300 bg-gray-50 px-2 py-1 text-[10px] font-bold uppercase text-gray-600">Selected</td>
              <td className="border border-gray-300 px-2 py-1.5" colSpan={10}>
                {selected.length ? (
                  <>
                    <ul className="space-y-2 text-xs text-gray-800">
                      {selected.map((line) => {
                        const ordered = Number(line.quantity || 0);
                        const unit = line.unitName || '';
                        const label = [line.fabricName, line.fabricSortNo, line.fabricTypeName, line.colourName].filter(Boolean).join(' · ') || line.lineId;
                        return (
                          <li key={line.lineId} className="flex flex-wrap items-center gap-2">
                            <span className="min-w-0 flex-1">{label}</span>
                            <span className="text-[10px] text-gray-500">Ordered {formatQty(ordered)}{unit ? ` ${unit}` : ''}</span>
                            {entry.cartons.length ? (
                              <span className="font-semibold text-gray-900" aria-label={`Shipment quantity for ${label}`}>
                                Shipping {formatQty(packedQuantity(line, entry.cartons))}{unit ? ` ${unit}` : ''}
                              </span>
                            ) : (
                              <label className="inline-flex items-center gap-1">
                                <span className="text-[10px] font-bold uppercase text-gray-600">Ship qty</span>
                                <input
                                  aria-label={`Shipment quantity for ${label}`}
                                  inputMode="decimal"
                                  className="w-24 rounded border border-gray-300 px-1.5 py-1 text-xs text-gray-900 focus:border-primary focus:outline-none"
                                  value={entry.lineQuantities[line.lineId] || ''}
                                  placeholder="0"
                                  onChange={(event) => setLineQty(line.lineId, event.target.value)}
                                />
                                {unit ? <span className="text-[10px] text-gray-500">{unit}</span> : null}
                              </label>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                    <p className="mt-1 text-xs font-semibold text-gray-900">{selectedTotal(selected, entry)}</p>
                    {packingIsPartial(selected, entry.cartons) ? (
                      <p className="mt-1 text-[11px] text-amber-800">This packing list covers part of the order. Add another entry for the rest.</p>
                    ) : null}
                  </>
                ) : (
                  <p className="text-xs text-gray-400">No PO items selected</p>
                )}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div className="border-t border-gray-200 px-3 py-2">
        <p className="mb-1 text-[10px] font-bold uppercase text-gray-600">Packing list PDF</p>
        <label className="mb-3 flex cursor-pointer flex-col items-center rounded border border-dashed border-primary/40 px-3 py-3 text-xs text-gray-600 hover:bg-primary/5">
          <i className={readingPdf ? 'ri-loader-4-line mb-1 animate-spin text-base' : 'ri-file-pdf-line mb-1 text-base'} aria-hidden />
          {readingPdf ? 'Reading packing list…' : 'Upload packing list PDF'}
          <input
            type="file"
            accept="application/pdf,.pdf"
            className="sr-only"
            aria-label="Upload packing list PDF"
            disabled={readingPdf}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) onPdf(file);
            }}
          />
        </label>
        {entry.cartons.length ? (
          <div className="mb-3">
            <PackingCartonTable cartons={entry.cartons} lines={lines} onChange={onCartons} />
          </div>
        ) : null}
        <p className="mb-1 text-[10px] font-bold uppercase text-gray-600">Files</p>
        <label className="flex cursor-pointer flex-col items-center rounded border border-dashed border-gray-300 px-3 py-3 text-xs text-gray-500 hover:bg-gray-50">
          <i className="ri-upload-2-line mb-1 text-base" aria-hidden />
          Upload files
          <input
            type="file"
            multiple
            className="sr-only"
            aria-label="Upload packlist files"
            onChange={(event) => onChange({ files: [...entry.files, ...Array.from(event.target.files || [])] })}
          />
        </label>
        {entry.savedFiles.length || entry.files.length ? (
          <ul className="mt-2 space-y-1">
            {entry.savedFiles.map((file) => (
              <li key={file.url || file.originalName} className="flex items-center justify-between text-xs text-gray-700">
                <span>{file.originalName}</span>
                <button type="button" className="text-red-600" aria-label={`Remove ${file.originalName}`} onClick={() => onChange({ savedFiles: entry.savedFiles.filter((item) => item !== file) })}>
                  Remove
                </button>
              </li>
            ))}
            {entry.files.map((file) => (
              <li key={`${file.name}-${file.size}`} className="flex items-center justify-between text-xs text-gray-700">
                <span>{file.name}</span>
                <button type="button" className="text-red-600" aria-label={`Remove ${file.name}`} onClick={() => onChange({ files: entry.files.filter((item) => item !== file) })}>
                  Remove
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </section>
  );
}
