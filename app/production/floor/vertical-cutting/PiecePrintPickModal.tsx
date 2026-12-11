'use client';

import React, { useEffect, useRef, useState } from 'react';
import { RackPrintItem } from '@/shared/utils/qzRackPrint';

/**
 * Chooses which piece stickers to send to QZ Tray. One piece or the whole cut.
 */
export function PiecePrintPickModal({
  pieces,
  onClose,
  onConfirm,
}: {
  pieces: RackPrintItem[];
  onClose: () => void;
  onConfirm: (chosen: RackPrintItem[]) => void;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState<Set<number>>(() => new Set(pieces.map((_, index) => index)));

  useEffect(() => {
    dialogRef.current?.focus();
  }, []);

  const chosen = pieces.filter((_, index) => selected.has(index));

  /**
   * Toggles one piece sticker.
   */
  const toggle = (index: number) => {
    const next = new Set(selected);
    if (next.has(index)) next.delete(index);
    else next.add(index);
    setSelected(next);
  };

  return (
    <div
      className="fixed inset-0 z-[140] flex items-center justify-center bg-black/50 p-4"
      role="presentation"
      onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="piece-pick-title"
        tabIndex={-1}
        className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-lg bg-white shadow-xl outline-none"
        onKeyDown={(event) => { if (event.key === 'Escape') onClose(); }}
      >
        <header className="border-b border-gray-200 px-6 py-4">
          <h3 id="piece-pick-title" className="text-lg font-semibold text-gray-900">Print piece barcode</h3>
          <p className="mt-1 text-xs text-gray-500">Each sticker is one piece, 50 mm × 25 mm, same size as a rack barcode. The bars are the piece barcode.</p>
        </header>
        <div className="flex-1 overflow-y-auto px-6 py-4">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-sm font-medium text-gray-700">Pieces</span>
            <div className="flex gap-2 text-xs">
              <button type="button" className="text-primary hover:underline" onClick={() => setSelected(new Set(pieces.map((_, index) => index)))}>Select all</button>
              <span className="text-gray-300">|</span>
              <button type="button" className="text-primary hover:underline" onClick={() => setSelected(new Set())}>Clear all</button>
            </div>
          </div>
          <ul className="max-h-[360px] space-y-2 overflow-y-auto rounded-lg border border-gray-200 bg-gray-50 p-3">
            {pieces.map((piece, index) => (
              <li key={`${piece.barcode}-${index}`}>
                <label className="flex cursor-pointer items-center rounded p-2 hover:bg-white">
                  <input
                    type="checkbox"
                    className="h-4 w-4 rounded border-gray-300 text-primary focus:ring-primary"
                    checked={selected.has(index)}
                    aria-label={`Include ${piece.barcode}`}
                    onChange={() => toggle(index)}
                  />
                  <span className="ml-3 text-sm text-gray-700">
                    <span className="font-mono font-medium">{piece.barcode}</span>
                    {piece.details ? <span className="ml-2 text-gray-500">{piece.details}</span> : null}
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-sm text-gray-600">Selected: {chosen.length} of {pieces.length}</p>
        </div>
        <footer className="flex justify-end gap-2 border-t border-gray-200 px-6 py-4">
          <button type="button" className="rounded border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="rounded bg-primary px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
            disabled={!chosen.length}
            onClick={() => onConfirm(chosen)}
          >
            Continue
          </button>
        </footer>
      </div>
    </div>
  );
}
