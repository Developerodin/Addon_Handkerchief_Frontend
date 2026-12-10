'use client';

import React, { useState } from 'react';
import { RollRow } from '@/shared/services/factoryApi';
import { formatQcStatus, pendingQcRolls, qcStatusClass } from '../../fabricQcLots';

const head = 'px-3 py-2 text-left text-[10px] font-bold uppercase tracking-wider text-gray-500';

/**
 * Rolls a lot pass leaves pending because they have no net weight.
 */
export function PendingQcRollsAccordion({ lotNumber, rolls }: { lotNumber: string; rolls: RollRow[] }) {
  const pending = pendingQcRolls(rolls);
  const [open, setOpen] = useState(true);
  if (!pending.length) return null;

  return (
    <section className="mt-2 overflow-hidden rounded border border-amber-200 bg-white" aria-label={`Pending QC rolls for lot ${lotNumber}`}>
      <button
        type="button"
        className="flex w-full items-center justify-between px-4 py-3 text-left text-xs font-semibold text-gray-800"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <span>Pending QC rolls ({pending.length})</span>
        <i className={open ? 'ri-arrow-up-s-line text-base text-gray-500' : 'ri-arrow-down-s-line text-base text-gray-500'} aria-hidden />
      </button>
      {open ? (
        <div className="border-t border-amber-200">
          <p className="px-4 py-2 text-[11px] text-gray-500">These rolls have no net weight. Pass lot and Reject lot leave them pending.</p>
          <div className="overflow-x-auto">
            <table className="min-w-full text-xs">
              <thead>
                <tr className="bg-gray-50">
                  {['Roll', 'Barcode', 'Net weight', 'QC'].map((label) => (
                    <th key={label} className={head}>{label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {pending.map((roll) => {
                  const status = roll.qcStatus || 'pending';
                  return (
                    <tr key={roll.id} className="border-t border-gray-100">
                      <td className="px-3 py-2 font-semibold">{roll.rollCode || '—'}</td>
                      <td className="px-3 py-2 font-mono">{roll.barcode}</td>
                      <td className="px-3 py-2">{Number(roll.netWeight) || 0} kg</td>
                      <td className="px-3 py-2">
                        <span className={`inline-flex rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${qcStatusClass(status)}`}>{formatQcStatus(status)}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </section>
  );
}
