'use client';

import React from 'react';
import { PurchaseOrderLine, RollRow } from '@/shared/services/factoryApi';
import { rollSortNo } from '@/app/store/po-received/goodsReceivedModel';
import { formatQcStatus, qcStatusClass } from '../../fabricQcLots';

export interface ScannedRollsSectionProps {
  rolls: RollRow[];
  lines: PurchaseOrderLine[];
  busyBarcode: string;
  onPass: (roll: RollRow) => void;
  onReject: (roll: RollRow) => void;
  onRemove: (roll: RollRow) => void;
}

/**
 * Date and time a person checked one roll.
 */
function formatCheckedAt(value?: string | null): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-IN');
}

/**
 * Rolls someone scanned and passed or rejected. A lot pass does not add rows here.
 */
export function ScannedRollsSection({ rolls, lines, busyBarcode, onPass, onReject, onRemove }: ScannedRollsSectionProps) {
  return (
    <section className="rounded border border-gray-200" aria-label="Roll QC">
      <header className="border-b border-gray-200 px-4 py-3">
        <h2 className="text-xs font-bold text-gray-800">Roll QC ({rolls.length})</h2>
        <p className="mt-1 text-[11px] text-gray-500">Rolls checked one by one. Pass lot does not add rolls here.</p>
      </header>
      {rolls.length === 0 ? (
        <p className="px-4 py-6 text-sm text-gray-500">Scan a roll, then pass or reject it. The person and time stay on that roll after you leave this page.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full border-collapse text-xs">
            <thead>
              <tr className="bg-gray-50 text-[10px] uppercase tracking-wide text-gray-500">
                {['Roll', 'Barcode', 'Lot', 'Fabric', 'Sort No', 'QC', 'Checked by', 'Checked at', 'Actions'].map((label) => (
                  <th key={label} className="border border-gray-200 px-2 py-2 text-left">{label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rolls.map((roll) => {
                const status = roll.qcStatus || 'pending';
                return (
                  <tr key={roll.id}>
                    <td className="border border-gray-200 px-2 py-2 font-semibold">{roll.rollCode || '—'}</td>
                    <td className="border border-gray-200 px-2 py-2 font-mono">{roll.barcode}</td>
                    <td className="border border-gray-200 px-2 py-2">{roll.receivedLotNumber || '—'}</td>
                    <td className="border border-gray-200 px-2 py-2">{roll.fabricName || '—'} {roll.colourName ? `· ${roll.colourName}` : ''}</td>
                    <td className="border border-gray-200 px-2 py-2">{rollSortNo(roll.lineId, lines) || '—'}</td>
                    <td className="border border-gray-200 px-2 py-2">
                      <span className={`inline-flex rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${qcStatusClass(status)}`}>{formatQcStatus(status)}</span>
                    </td>
                    <td className="border border-gray-200 px-2 py-2">{roll.qcCheckedBy || '—'}</td>
                    <td className="border border-gray-200 px-2 py-2 whitespace-nowrap">{formatCheckedAt(roll.qcCheckedAt)}</td>
                    <td className="border border-gray-200 px-2 py-2">
                      <div className="flex gap-2">
                        <button
                          type="button"
                          className="rounded bg-green-600 px-2 py-1 text-[10px] font-bold text-white disabled:opacity-50"
                          disabled={busyBarcode === roll.barcode || status === 'passed' || status === 'rejected'}
                          aria-label={`Pass roll ${roll.rollCode || roll.barcode}`}
                          onClick={() => onPass(roll)}
                        >
                          Pass roll
                        </button>
                        <button
                          type="button"
                          className="rounded bg-red-600 px-2 py-1 text-[10px] font-bold text-white disabled:opacity-50"
                          disabled={busyBarcode === roll.barcode || status === 'rejected'}
                          aria-label={`Reject roll ${roll.rollCode || roll.barcode}`}
                          onClick={() => onReject(roll)}
                        >
                          Reject roll
                        </button>
                        {status === 'pending' ? (
                          <button
                            type="button"
                            className="rounded border border-gray-300 px-2 py-1 text-[10px] font-bold text-gray-600"
                            aria-label={`Remove ${roll.rollCode || roll.barcode} from the scan list`}
                            onClick={() => onRemove(roll)}
                          >
                            Remove
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
