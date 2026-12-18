'use client';

import React, { useEffect, useRef } from 'react';

export type FloorDialog =
  | { kind: 'confirm'; action: 'start' | 'place'; title: string; message: string; confirm: string }
  | { kind: 'success'; title: string; message: string; closeJob?: boolean }
  | { kind: 'error'; message: string };

/**
 * Confirms a floor action, then tells the operator whether it landed or failed.
 */
export function FloorActionModal({
  dialog,
  busy,
  onConfirm,
  onClose,
}: {
  dialog: FloorDialog | null;
  busy: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (dialog) dialogRef.current?.focus();
  }, [dialog]);

  if (!dialog) return null;

  const title = dialog.kind === 'error' ? 'Could not continue' : dialog.title;
  const confirming = dialog.kind === 'confirm';

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-gray-900/50 p-4"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="floor-action-title"
        aria-describedby="floor-action-message"
        tabIndex={-1}
        className="w-full max-w-md rounded-xl border border-gray-100 bg-white p-5 shadow-xl outline-none"
        onKeyDown={(event) => {
          if (event.key === 'Escape' && !busy) onClose();
          if (event.key === 'Enter' && !busy) {
            event.preventDefault();
            if (confirming) onConfirm();
            else onClose();
          }
        }}
      >
        <div className="flex items-start gap-3">
          {dialog.kind === 'success' ? <i className="ri-checkbox-circle-fill mt-0.5 text-xl text-emerald-600" aria-hidden /> : null}
          {dialog.kind === 'error' ? <i className="ri-error-warning-fill mt-0.5 text-xl text-red-600" aria-hidden /> : null}
          <div className="min-w-0 flex-1">
            <h2 id="floor-action-title" className="text-base font-bold text-gray-900">{title}</h2>
            <p id="floor-action-message" className={`mt-2 text-sm ${dialog.kind === 'error' ? 'text-red-700' : 'text-gray-600'}`} role={dialog.kind === 'error' ? 'alert' : 'status'}>
              {dialog.message}
            </p>
          </div>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          {confirming ? (
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-60"
            >
              Cancel
            </button>
          ) : null}
          <button
            type="button"
            disabled={busy}
            onClick={confirming ? onConfirm : onClose}
            className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:opacity-60 ${
              dialog.kind === 'error' ? 'bg-red-600 hover:bg-red-700' : 'bg-purple-600 hover:bg-purple-700'
            }`}
          >
            {busy ? <i className="ri-loader-4-line animate-spin text-sm" aria-hidden /> : null}
            {confirming ? dialog.confirm : 'OK'}
          </button>
        </div>
      </div>
    </div>
  );
}
