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
 * One scannable piece barcode. The text under the bars is the same value the scanner reads.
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
          width: 1.2,
          height: 36,
          displayValue: true,
          fontSize: 12,
          margin: 0,
          text: value,
          textMargin: 2,
        });
        svg.setAttribute('preserveAspectRatio', 'xMinYMin meet');
        svg.style.width = '100%';
        svg.style.height = 'auto';
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [value]);

  return <svg ref={ref} className="block h-auto w-full" role="img" aria-label={`Barcode ${value}`} />;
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
 * Printable piece barcodes for one vertical cut.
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
    <section id="piece-labels" aria-label="Piece labels" className="grid gap-2">
      {pieces.map((piece) => (
        <article key={piece.barcode} className="rounded border border-gray-200 bg-white p-[10px]">
          <div className="flex items-start justify-between gap-2">
            <p className="text-[10px] font-bold uppercase tracking-wider text-gray-500">Piece</p>
            <button
              type="button"
              className="inline-flex items-center gap-1 rounded-md bg-primary px-2.5 py-1 text-[11px] font-bold text-white"
              aria-label={`Print barcode ${piece.barcode}`}
              onClick={() => onPrint(piece)}
            >
              <i className="ri-barcode-line" aria-hidden /> Print
            </button>
          </div>
          <PieceBarcode value={piece.barcode} />
          <p className="mt-1 text-[12px] text-gray-600">
            {orderNumber || 'Order'} · roll {rollBarcode}
          </p>
          <p className="text-[11px] font-medium text-gray-500">{piece.status === 'on-rack' ? 'On rack' : 'Cut'}</p>
        </article>
      ))}
    </section>
  );
}
