'use client';

import React from 'react';
import type { WhmStock } from '@/shared/services/whmService';

const th = 'px-2 py-1.5 text-left font-semibold text-gray-700 border-r border-gray-300 whitespace-nowrap';

type Props = { rows: WhmStock[]; onView: (row: WhmStock) => void };

/** Finished-goods stock by style code. */
export default function WhmWarehouseInventoryTable({ rows, onView }: Props) {
  if (rows.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 min-h-[280px] text-center px-4">
        <i className="ri-stack-line text-4xl text-gray-300 mb-4" aria-hidden />
        <h3 className="text-sm font-bold text-gray-400 mb-1">No inventory rows</h3>
        <p className="text-xs text-gray-400">Accept an inward to post style-code stock.</p>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="min-w-full text-xs border-collapse">
        <thead className="bg-gray-100 border-b border-gray-300">
          <tr>
            <th className={th}>Style code</th>
            <th className={th}>EAN</th>
            <th className={th}>Brand</th>
            <th className={th}>Pack</th>
            <th className={th}>MRP</th>
            <th className={`${th} text-right`}>Total</th>
            <th className={`${th} text-right`}>Blocked</th>
            <th className={`${th} text-right`}>Available</th>
            <th className={`${th} text-right`}>Damaged</th>
            <th className="px-2 py-1.5 text-center font-semibold text-gray-700 whitespace-nowrap">Actions</th>
          </tr>
        </thead>
        <tbody className="bg-white divide-y divide-gray-200">
          {rows.map((row) => (
            <tr key={row.id} className="hover:bg-gray-50">
              <td className="px-2 py-1.5 border-r border-gray-300 font-semibold text-gray-900">{row.styleCode}</td>
              <td className="px-2 py-1.5 border-r border-gray-300 font-mono text-[10px]">{row.eanCode || '—'}</td>
              <td className="px-2 py-1.5 border-r border-gray-300">{row.brand || '—'}</td>
              <td className="px-2 py-1.5 border-r border-gray-300">{row.pack || '—'}</td>
              <td className="px-2 py-1.5 border-r border-gray-300 tabular-nums">{row.mrp}</td>
              <td className="px-2 py-1.5 border-r border-gray-300 text-right tabular-nums">{row.totalQuantity}</td>
              <td className="px-2 py-1.5 border-r border-gray-300 text-right tabular-nums text-orange-700">{row.blockedQuantity}</td>
              <td className="px-2 py-1.5 border-r border-gray-300 text-right tabular-nums font-bold text-teal-800">{row.availableQuantity}</td>
              <td className="px-2 py-1.5 border-r border-gray-300 text-right tabular-nums">{row.damagedQuantity}</td>
              <td className="px-2 py-1.5 text-center">
                <button type="button" className="inline-flex items-center justify-center rounded bg-gray-100 text-gray-600 hover:bg-gray-200 border border-gray-200 w-7 h-7" title="View log" aria-label={`View log for ${row.styleCode}`} onClick={() => onView(row)}>
                  <i className="ri-eye-line text-sm" />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
