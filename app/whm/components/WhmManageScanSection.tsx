'use client';

import React from 'react';
import type { WhmScanSession } from '@/shared/services/whmService';

type Props = {
  barcode: string;
  setBarcode: (value: string) => void;
  session: WhmScanSession | null;
  onScan: () => Promise<void>;
  onComplete: () => Promise<void>;
};

const heading = 'text-[11px] font-bold uppercase tracking-wide text-gray-500 mb-2';
const btn = 'px-3 py-1.5 text-[11px] font-bold rounded';
const btnViolet = `${btn} bg-violet-600 text-white`;
const btnOutline = `${btn} border border-gray-200 text-gray-800`;

/**
 * Barcode scanning with expected vs scanned progress.
 */
export default function WhmManageScanSection({ barcode, setBarcode, session, onScan, onComplete }: Props) {
  return (
    <section className="mb-4 border-b border-gray-100 pb-4" aria-labelledby="whm-section-scan">
      <h3 id="whm-section-scan" className={heading}>
        Scan boxes
      </h3>
      <div className="flex gap-2 mb-2">
        <input
          className="flex-1 border border-gray-200 rounded px-2 py-1.5 text-[12px]"
          placeholder="Scan EAN or style"
          value={barcode}
          onChange={(e) => setBarcode(e.target.value)}
          aria-label="Scan barcode"
          onKeyDown={(e) => {
            if (e.key === 'Enter' && barcode.trim()) onScan().catch(() => undefined);
          }}
        />
        <button type="button" className={btnViolet} aria-label="Record scan" onClick={() => onScan()}>
          Scan
        </button>
      </div>
      {session ? (
        <table className="w-full text-[11px] border-collapse mb-2" aria-label="Scan progress">
          <thead>
            <tr className="bg-gray-50 text-left">
              <th className="p-1 border border-gray-200">Style</th>
              <th className="p-1 border border-gray-200">Expected</th>
              <th className="p-1 border border-gray-200">Scanned</th>
            </tr>
          </thead>
          <tbody>
            {session.items.map((item) => {
              const done = item.scannedQty >= item.expectedQty;
              return (
                <tr key={item.styleCode} className={done ? 'bg-emerald-50' : undefined}>
                  <td className="p-1 border border-gray-200">{item.styleCode}</td>
                  <td className="p-1 border border-gray-200">{item.expectedQty}</td>
                  <td className="p-1 border border-gray-200 font-semibold">{item.scannedQty}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        <p className="text-[11px] text-gray-500 mb-2">Scan starts a session automatically on first barcode.</p>
      )}
      <button type="button" className={btnOutline} aria-label="Complete scanning session" disabled={!session} onClick={() => onComplete()}>
        Complete scan
      </button>
    </section>
  );
}