'use client';

import React, { useEffect, useRef } from 'react';
import { RackPrintItem } from '@/shared/utils/qzRackPrint';
import { CutPieceRow } from './types';

type JsBarcodeFn = (element: SVGSVGElement, value: string, options: Record<string, unknown>) => void;

/**
 * Loads JsBarcode once. The bars are CODE128 of the piece barcode, which is what the floor scans.
 */
function loadJsBarcode(): Promise<JsBarcodeFn> {
  const host = window as Window & { JsBarcode?: JsBarcodeFn };
  if (host.JsBarcode) return Promise.resolve(host.JsBarcode);
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://cdn.jsdelivr.net/npm/jsbarcode@3.11.5/dist/JsBarcode.all.min.js';
    script.onload = () => {
      if (host.JsBarcode) resolve(host.JsBarcode);
      else reject(new Error('Barcode preview did not load'));
    };
    script.onerror = () => reject(new Error('Barcode preview did not load'));
    document.head.appendChild(script);
  });
}

/**
 * Compact on-screen barcode preview (not the printed sticker size).
 */
function PieceBarcode({ value }: { value: string }) {
  const ref = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const node = ref.current;
    if (!node || !value) return undefined;
    let cancelled = false;
    loadJsBarcode()
      .then((draw) => {
        if (cancelled || !ref.current) return;
        const svg = ref.current;
        draw(svg, value, {
          format: 'CODE128',
          width: 1,
          height: 28,
          displayValue: true,
          fontSize: 9,
          margin: 0,
          text: value,
          textMargin: 1,
        });
        svg.removeAttribute('width');
        svg.removeAttribute('height');
        svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
        svg.style.width = '100%';
        svg.style.maxWidth = '160px';
        svg.style.height = 'auto';
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [value]);

  return (
    <svg
      ref={ref}
      className="mx-auto block h-auto max-h-12 w-full max-w-[160px]"
      role="img"
      aria-label={`Barcode ${value}`}
    />
  );
}

/**
 * Sticker payload. The barcode and the large code are both the piece barcode.
 */
export function piecePrintItem(piece: CutPieceRow, orderNumber: string, rollBarcode: string): RackPrintItem {
  return {
    rackCode: piece.barcode,
    barcode: piece.barcode,
    details: `${orderNumber || 'Order'} · ${rollBarcode}`,
  };
}

/**
 * Compact piece barcode previews for the vertical-cut drawer.
 */
export function PieceLabel({
  pieces,
  orderNumber,
  rollBarcode,
  onPrint,
}: {
  pieces: CutPieceRow[];
  orderNumber: string;
  rollBarcode: string;
  onPrint: (piece: CutPieceRow) => void;
}) {
  if (!pieces.length) return null;
  return (
    <section id="piece-labels" aria-label="Piece labels" className="grid grid-cols-2 gap-2">
      {pieces.map((piece) => (
        <article
          key={piece.barcode}
          className="flex flex-col gap-1 rounded-lg border border-[#e5e5ea] bg-[#fafafa] p-2"
        >
          <div className="flex items-center justify-between gap-1">
            <p className="text-[9px] font-bold uppercase tracking-wider text-[#8e8e93]">Piece</p>
            <span
              className={`text-[9px] font-semibold uppercase ${
                piece.status === 'on-rack' ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              {piece.status === 'on-rack' ? 'On rack' : 'Waiting'}
            </span>
          </div>
          <PieceBarcode value={piece.barcode} />
          <p className="truncate font-mono text-[10px] font-semibold text-[#1d1d1f]" title={piece.barcode}>
            {piece.barcode}
          </p>
          <p className="truncate text-[9px] text-[#6e6e73]" title={`${orderNumber || 'Order'} · ${rollBarcode}`}>
            {orderNumber || 'Order'} · {rollBarcode.slice(0, 8)}
          </p>
          <button
            type="button"
            className="mt-auto inline-flex w-full items-center justify-center gap-1 rounded-md border border-[#e5e5ea] bg-white px-2 py-1 text-[10px] font-semibold text-[#1d1d1f] hover:bg-[#f5f5f7]"
            aria-label={`Print barcode ${piece.barcode}`}
            onClick={() => onPrint(piece)}
          >
            <i className="ri-printer-line text-xs" aria-hidden />
            Print
          </button>
        </article>
      ))}
    </section>
  );
}
