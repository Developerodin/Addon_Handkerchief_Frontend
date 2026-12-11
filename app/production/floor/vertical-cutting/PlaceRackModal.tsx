'use client';

import React, { useEffect, useRef } from 'react';

export type PlaceNotice =
  | { kind: 'success'; barcodes: string[]; rackLabel: string; remaining: number }
  | { kind: 'error'; message: string };

/**
 * Asks before pieces go on a rack, then reports whether they landed.
 */
export function PlaceRackModal({
  barcodes,
  rackLabel,
  notice,
  busy,
  onConfirm,
  onClose,
}: {
  barcodes: string[] | null;
  rackLabel: string;
  notice: PlaceNotice | null;
  busy: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const open = Boolean(barcodes?.length) || Boolean(notice);

  useEffect(() => {
    if (open) dialogRef.current?.focus();
  }, [open, notice, barcodes]);

  if (!open) return null;

  const confirming = !notice && Boolean(barcodes?.length);
  const listed = notice?.kind === 'success' ? notice.barcodes : barcodes || [];
  const count = listed.length;
  let title = 'Place these pieces on the rack?';
  if (notice?.kind === 'error') title = 'Could not place';
  else if (notice?.kind === 'success') title = count === 1 ? 'Piece placed' : 'Pieces placed';
  else if (count === 1) title = 'Place this piece?';
  const titleId = 'place-rack-title';
  const messageId = 'place-rack-message';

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
        aria-labelledby={titleId}
        aria-describedby={messageId}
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
          {notice?.kind === 'success' ? (
            <i className="ri-checkbox-circle-fill mt-0.5 text-xl text-emerald-600" aria-hidden />
          ) : null}
          {notice?.kind === 'error' ? (
            <i className="ri-error-warning-fill mt-0.5 text-xl text-red-600" aria-hidden />
          ) : null}
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="text-base font-bold text-gray-900">
              {title}
            </h2>
            {confirming && barcodes ? (
              <div id={messageId} className="mt-2 text-sm text-gray-600">
                <p>
                  {barcodes.length === 1 ? 'This piece' : `${barcodes.length} pieces`} will go on selvage rack{' '}
                  <span className="font-semibold text-gray-900">{rackLabel}</span>.
                </p>
                <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto rounded border border-gray-100 bg-gray-50 px-3 py-2 font-mono text-[12px] text-gray-800">
                  {barcodes.map((code) => (
                    <li key={code}>{code}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            {notice?.kind === 'success' ? (
              <div id={messageId} className="mt-2 text-sm text-gray-600" role="status">
                <p>
                  {notice.barcodes.length === 1 ? (
                    <>
                      <span className="font-mono font-semibold text-gray-900">{notice.barcodes[0]}</span> is on{' '}
                    </>
                  ) : (
                    <>
                      <span className="font-semibold text-gray-900">{notice.barcodes.length} pieces</span> are on{' '}
                    </>
                  )}
                  <span className="font-semibold text-gray-900">{notice.rackLabel}</span>.
                </p>
                {notice.barcodes.length > 1 ? (
                  <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto rounded border border-emerald-100 bg-emerald-50 px-3 py-2 font-mono text-[12px] text-gray-800">
                    {notice.barcodes.map((code) => (
                      <li key={code}>{code}</li>
                    ))}
                  </ul>
                ) : null}
                <p className="mt-2">
                  {notice.remaining === 0
                    ? 'Every piece from this cut is on a rack.'
                    : `${notice.remaining} ${notice.remaining === 1 ? 'piece is' : 'pieces are'} still waiting. Place the next one, or place the rest together.`}
                </p>
              </div>
            ) : null}
            {notice?.kind === 'error' ? (
              <p id={messageId} className="mt-2 text-sm text-red-700" role="alert">
                {notice.message}
              </p>
            ) : null}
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
              notice?.kind === 'error' ? 'bg-red-600 hover:bg-red-700' : 'bg-purple-600 hover:bg-purple-700'
            }`}
          >
            {busy ? <i className="ri-loader-4-line animate-spin text-sm" aria-hidden /> : null}
            {confirming ? (count === 1 ? 'Place piece' : `Place ${count} pieces`) : 'OK'}
          </button>
        </div>
      </div>
    </div>
  );
}
