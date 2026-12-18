'use client';

import React, { useEffect, useRef, useState } from 'react';
import { toast } from 'react-hot-toast';
import {
  DEFAULT_MACHINE_PRINT_SETTINGS,
  MachinePrintItem,
  RackPaperSize,
  RackPrintSettings,
  listQzPrinters,
  printMachines,
  settingsForPaperSize,
  stickersFor50x25,
} from '@/shared/utils/qzMachinePrint';

const PAPER_SIZES: RackPaperSize[] = ['4x4', '4x6', '6x4', '1.96x2.75', '50mm * 70mm', '50mm * 25mm'];
const field = 'w-full rounded border border-gray-300 bg-white px-2 py-1 text-xs outline-none focus:ring-1 focus:ring-primary';

/**
 * Print settings for machine / container stickers. 4×4 defaults to a centered QR.
 */
export function MachinePrintSettingsModal({
  machines,
  onClose,
  title = 'Print barcodes',
  entityLabel = 'label',
}: {
  machines: MachinePrintItem[];
  onClose: () => void;
  title?: string;
  entityLabel?: string;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const [settings, setSettings] = useState<RackPrintSettings>(DEFAULT_MACHINE_PRINT_SETTINGS);
  const [printing, setPrinting] = useState(false);
  const [printers, setPrinters] = useState<string[]>([]);
  const [printer, setPrinter] = useState('');
  const [printerError, setPrinterError] = useState('');

  useEffect(() => {
    dialogRef.current?.focus();
    let cancelled = false;
    listQzPrinters()
      .then((found) => {
        if (cancelled) return;
        setPrinters(found.printers);
        setPrinter(found.defaultPrinter);
      })
      .catch((error) => {
        if (!cancelled) setPrinterError(error instanceof Error ? error.message : 'Could not reach QZ Tray');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const rowsPerPage = Math.ceil(settings.labelsPerPage / settings.columnsPerRow);
  const labelsPerSheet = rowsPerPage * settings.columnsPerRow;
  const pageCount = Math.ceil(machines.length / labelsPerSheet);
  const isQr = settings.paperSize === '4x4';

  /**
   * Browser print preview with QR (4×4) or Code128 (other sizes).
   */
  const testPrint = () => {
    if (!machines.length) {
      toast.error(`No ${entityLabel}s to print`);
      return;
    }
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      toast.error('Popup blocked! Please allow popups for this site.');
      return;
    }

    const isSmall = settings.paperSize === '50mm * 25mm';
    const isVertical = settings.orientation === 'vertical';
    let paperW = 101.6;
    let paperH = 101.6;
    if (settings.paperSize === '4x4') {
      paperW = 101.6;
      paperH = 101.6;
    } else if (isSmall) {
      const columns = settings.columnsPerRow || 1;
      const rows = Math.ceil(settings.labelsPerPage / columns);
      paperW = 50 * columns;
      paperH = 25 * rows;
    } else if (settings.paperSize === '6x4') {
      paperW = 152.4;
      paperH = 101.6;
    } else if (settings.paperSize === '4x6') {
      paperW = 101.6;
      paperH = 152.4;
    } else if (settings.paperSize === '1.96x2.75' || settings.paperSize === '50mm * 70mm') {
      paperW = 50;
      paperH = 70;
    }

    const labelW = paperW / settings.columnsPerRow;
    const labelH = paperH / (settings.labelsPerPage / settings.columnsPerRow);
    const rows = machines.map((row) => ({
      name: row.name,
      barcode: row.barcode,
      details: row.details || (row.floorLabel ? `Floor: ${row.floorLabel}` : ''),
    }));

    let html = `
      <!DOCTYPE html>
      <html>
        <head>
          <title>${title} preview</title>
          <style>
            @page { size: ${paperW}mm ${paperH}mm; margin: 0; }
            body { margin: 0; padding: 0; font-family: sans-serif; -webkit-print-color-adjust: exact; }
            .page { width: ${paperW}mm; height: ${paperH}mm; position: relative; page-break-after: always; overflow: hidden; }
            .label {
              width: ${labelW}mm; height: ${labelH}mm; float: left; box-sizing: border-box;
              padding: 3mm; display: flex; justify-content: center; align-items: center; overflow: hidden;
            }
            .content {
              display: flex; flex-direction: column; justify-content: center; align-items: center;
              text-align: center; width: 100%; height: 100%; gap: 2mm;
              ${isVertical ? `transform: rotate(-90deg); width: ${labelH}mm; height: ${labelW}mm;` : ''}
            }
            .name { font-weight: bold; font-size: ${isQr ? '16pt' : isSmall ? '11pt' : '20pt'}; line-height: 1.15; }
            .details { font-size: ${isQr ? '10pt' : isSmall ? '9pt' : '14pt'}; font-weight: 500; }
            .barcode-id { font-size: ${isQr ? '9pt' : '10pt'}; font-family: ui-monospace, monospace; word-break: break-all; }
            .mark { width: 100%; display: flex; justify-content: center; align-items: center; }
            .mark canvas, .mark svg { max-width: 90%; max-height: ${isQr ? '55mm' : '45%'}; height: auto; }
          </style>
        </head>
        <body>
    `;

    for (let i = 0; i < rows.length; i += settings.labelsPerPage) {
      html += '<div class="page">';
      for (let j = 0; j < settings.labelsPerPage && i + j < rows.length; j += 1) {
        const row = rows[i + j];
        html += `
          <div class="label">
            <div class="content">
              <div class="name">${escapeHtml(row.name)}</div>
              ${row.details ? `<div class="details">${escapeHtml(row.details)}</div>` : ''}
              <div class="mark" id="mark-${i + j}"></div>
              <div class="barcode-id">${escapeHtml(row.barcode)}</div>
            </div>
          </div>
        `;
      }
      html += '</div>';
    }

    if (isQr) {
      html += `
        <script src="https://cdn.jsdelivr.net/npm/qrcode@1.5.4/build/qrcode.min.js"><\/script>
        <script>
          window.onload = function() {
            const rows = ${JSON.stringify(rows)};
            const jobs = rows.map((row, idx) => {
              const el = document.getElementById('mark-' + idx);
              if (!el) return Promise.resolve();
              return QRCode.toCanvas(row.barcode, { width: 220, margin: 1, errorCorrectionLevel: 'M' }).then((canvas) => {
                el.appendChild(canvas);
              });
            });
            Promise.all(jobs).then(() => setTimeout(() => { window.print(); window.close(); }, 400));
          };
        <\/script>
      </body></html>`;
    } else {
      html += `
        <script src="https://cdn.jsdelivr.net/npm/jsbarcode@3.11.5/dist/JsBarcode.all.min.js"><\/script>
        <script>
          window.onload = function() {
            const rows = ${JSON.stringify(rows)};
            rows.forEach((row, idx) => {
              const wrap = document.getElementById('mark-' + idx);
              if (!wrap) return;
              const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
              svg.id = 'bc-' + idx;
              wrap.appendChild(svg);
              JsBarcode(svg, row.barcode, {
                format: "CODE128",
                width: 2,
                height: ${isSmall ? 36 : 56},
                displayValue: false,
                margin: 0
              });
            });
            setTimeout(() => { window.print(); window.close(); }, 500);
          };
        <\/script>
      </body></html>`;
    }

    printWindow.document.write(html);
    printWindow.document.close();
  };

  /**
   * Sends labels through QZ Tray.
   */
  const print = async () => {
    if (!machines.length) {
      toast.error(`No ${entityLabel}s selected to print`);
      return;
    }
    setPrinting(true);
    const layoutInfo = `${rowsPerPage} rows × ${settings.columnsPerRow} column(s)`;
    const toastId = toast.loading(`Printing ${machines.length} ${entityLabel}(s) on ${pageCount} page(s) (${layoutInfo})...`);
    try {
      const result = await printMachines(machines, { customSettings: settings, printerName: printer || undefined });
      if (result.success) {
        toast.success(`Sent ${result.printed} label(s) to ${result.printer || 'QZ Tray'}`, { id: toastId });
        onClose();
        return;
      }
      toast.error(result.error || 'Failed to print', { id: toastId });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Printing error', { id: toastId });
    } finally {
      setPrinting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[150] flex items-center justify-center bg-black/50 p-4"
      role="presentation"
      onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="machine-print-title"
        tabIndex={-1}
        className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-lg bg-white shadow-2xl outline-none"
        onKeyDown={(event) => { if (event.key === 'Escape') onClose(); }}
      >
        <header className="flex items-center justify-between border-b border-gray-200 px-4 py-2.5">
          <h3 id="machine-print-title" className="text-sm font-bold text-gray-900">{title}</h3>
          <button type="button" className="rounded p-1 text-gray-400 hover:text-gray-600" aria-label="Close" onClick={onClose}>
            <i className="ri-close-line text-xl" aria-hidden />
          </button>
        </header>

        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          <p className="text-[11px] text-gray-500" aria-live="polite">
            {machines.length} {entityLabel}{machines.length === 1 ? '' : 's'} · {pageCount} page{pageCount === 1 ? '' : 's'}
            {isQr ? ' · 4×4 QR (name + barcode id centered)' : ''}
          </p>
          <label className="block text-[11px] font-semibold text-gray-700">
            QZ Tray printer
            <select
              value={printer}
              className={`${field} mt-1`}
              aria-label="QZ Tray printer"
              disabled={!printers.length}
              onChange={(event) => setPrinter(event.target.value)}
            >
              {printers.length ? printers.map((name) => <option key={name} value={name}>{name}</option>) : <option value="">Connecting…</option>}
            </select>
          </label>
          {printerError ? <p className="text-[11px] text-red-600" role="alert">{printerError}</p> : null}

          <section className="space-y-3">
            <h4 className="text-[10px] font-bold uppercase tracking-wider text-gray-500">Paper & orientation</h4>
            <div className="flex flex-wrap gap-2.5">
              {PAPER_SIZES.map((size) => (
                <label key={size} className="flex cursor-pointer items-center rounded border border-gray-200 bg-gray-50 px-2 py-1 hover:border-primary">
                  <input
                    type="radio"
                    name="paperSize"
                    checked={settings.paperSize === size}
                    className="h-3.5 w-3.5 text-primary focus:ring-primary"
                    onChange={() => setSettings(settingsForPaperSize(size, settings))}
                  />
                  <span className="ml-1.5 text-xs text-gray-700">{paperSizeLabel(size)}</span>
                </label>
              ))}
            </div>
            {!isQr ? (
              <div className="flex gap-2.5">
                {(['horizontal', 'vertical'] as const).map((orient) => (
                  <label key={orient} className="flex cursor-pointer items-center rounded border border-gray-200 bg-gray-50 px-3 py-1.5 capitalize hover:border-primary">
                    <input
                      type="radio"
                      name="orientation"
                      checked={settings.orientation === orient}
                      className="h-3.5 w-3.5 text-primary focus:ring-primary"
                      onChange={() => setSettings({ ...settings, orientation: orient })}
                    />
                    <span className="ml-2 text-xs font-medium text-gray-700">{orient}</span>
                  </label>
                ))}
              </div>
            ) : null}
          </section>

          {!isQr ? (
            <section className="space-y-3 border-t border-gray-100 pt-3">
              <h4 className="text-[10px] font-bold uppercase tracking-wider text-gray-500">Layout</h4>
              <div className="grid grid-cols-2 gap-3">
                <label className="block text-[11px] font-semibold text-gray-700">
                  Columns
                  <select
                    value={settings.columnsPerRow}
                    className={`${field} mt-1`}
                    onChange={(event) => setSettings(stickersFor50x25({ ...settings, columnsPerRow: parseInt(event.target.value, 10) }))}
                  >
                    {[1, 2, 3, 4].map((count) => <option key={count} value={count}>{count}</option>)}
                  </select>
                </label>
                <label className="block text-[11px] font-semibold text-gray-700">
                  Labels per page
                  <select
                    value={settings.labelsPerPage}
                    className={`${field} mt-1`}
                    onChange={(event) => setSettings(stickersFor50x25({ ...settings, labelsPerPage: parseInt(event.target.value, 10) }))}
                  >
                    {[1, 2, 4, 6, 8].map((count) => <option key={count} value={count}>{count}</option>)}
                  </select>
                </label>
              </div>
            </section>
          ) : null}
        </div>

        <footer className="flex items-center justify-end gap-3 border-t border-gray-200 bg-gray-50 px-4 py-3">
          <button type="button" className="mr-auto rounded border border-purple-200 bg-purple-50 px-3 py-1.5 text-xs font-medium text-purple-700 hover:bg-purple-100" onClick={testPrint}>
            <i className="ri-window-line mr-1.5" aria-hidden />
            Browser preview
          </button>
          <button type="button" className="rounded border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="rounded bg-primary px-3 py-1.5 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50" disabled={printing || !machines.length} onClick={print}>
            <i className={printing ? 'ri-loader-4-line mr-1.5 animate-spin' : 'ri-printer-line mr-1.5'} aria-hidden />
            Print with QZ Tray
          </button>
        </footer>
      </div>
    </div>
  );
}

/**
 * Human label for a paper-size preset.
 * @param size paper size key
 */
function paperSizeLabel(size: RackPaperSize): string {
  if (size === '4x4') return '4" × 4" QR';
  if (size === '4x6') return '4" × 6"';
  if (size === '6x4') return '6" × 4"';
  return size;
}

/**
 * Escapes text for the browser print HTML shell.
 * @param value raw string
 */
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
