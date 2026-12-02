'use client';

import React from 'react';
import type { WhmInward } from '@/shared/services/whmService';

const th = 'px-2 py-1.5 text-left font-semibold text-gray-700 border-r border-gray-300 whitespace-nowrap';

type Props = {
  rows: WhmInward[];
  onAccept: (row: WhmInward) => void;
  onReject?: (row: WhmInward) => void;
  onHold?: (row: WhmInward) => void;
  onNote: (row: WhmInward) => void;
};

/** Inward lines. Accept posts the style into stock once. */
export default function WhmInwardReceivedTable({ rows, onAccept, onReject, onHold, onNote }: Props) {
  if (rows.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 min-h-[280px] text-center px-4">
        <i className="ri-inbox-line text-4xl text-gray-300 mb-4" aria-hidden />
        <h3 className="text-sm font-bold text-gray-400 mb-1">No inward lines</h3>
        <p className="text-xs text-gray-400">Receive a style code to start a line.</p>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="min-w-full text-xs border-collapse">
        <thead className="bg-gray-100 border-b border-gray-300">
          <tr>
            <th className={th}>Inward</th>
            <th className={th}>Source</th>
            <th className={th}>Style code</th>
            <th className={th}>EAN</th>
            <th className={th}>Brand</th>
            <th className={th}>Pack</th>
            <th className={`${th} text-right`}>Received</th>
            <th className={th}>Status</th>
            <th className="px-2 py-1.5 text-center font-semibold text-gray-700">Actions</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className="hover:bg-gray-50">
              <td className="px-2 py-1.5 border-r border-gray-300 font-semibold">{row.inwardNumber}</td>
              <td className="px-2 py-1.5 border-r border-gray-300 uppercase text-[10px]">{row.source}</td>
              <td className="px-2 py-1.5 border-r border-gray-300">{row.styleCode}</td>
              <td className="px-2 py-1.5 border-r border-gray-300 font-mono text-[10px]">{row.eanCode || '—'}</td>
              <td className="px-2 py-1.5 border-r border-gray-300">{row.brand || '—'}</td>
              <td className="px-2 py-1.5 border-r border-gray-300">{row.pack || '—'}</td>
              <td className="px-2 py-1.5 border-r border-gray-300 text-right font-semibold">{row.receivedQty}</td>
              <td className="px-2 py-1.5 border-r border-gray-300 uppercase text-[10px] font-bold">{row.status}</td>
              <td className="px-2 py-1.5 text-center whitespace-nowrap">
                {row.status === 'accepted' ? (
                  <button type="button" className="px-2 py-1 text-[10px] font-bold rounded border border-gray-200" onClick={() => onNote(row)} aria-label={`Print note ${row.inwardNumber}`}>Note</button>
                ) : (
                  <div className="inline-flex flex-wrap gap-1 justify-center">
                    <button type="button" className="px-2 py-1 text-[10px] font-bold rounded bg-emerald-600 text-white" onClick={() => onAccept(row)} aria-label={`Accept ${row.inwardNumber}`}>Accept</button>
                    {onHold ? (
                      <button type="button" className="px-2 py-1 text-[10px] font-bold rounded border border-amber-300 text-amber-800 bg-amber-50" onClick={() => onHold(row)} aria-label={`Hold ${row.inwardNumber}`}>Hold</button>
                    ) : null}
                    {onReject ? (
                      <button type="button" className="px-2 py-1 text-[10px] font-bold rounded border border-red-200 text-red-700 bg-red-50" onClick={() => onReject(row)} aria-label={`Reject ${row.inwardNumber}`}>Reject</button>
                    ) : null}
                  </div>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
