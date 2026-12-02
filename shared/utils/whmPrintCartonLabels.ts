import { escapeHtml, printHtmlDocument } from '@/shared/utils/printHtmlDocument';
import type { WhmCartonLabel } from '@/shared/services/whmService';

const cartonStyles = `
<style>
  .grid{display:grid;grid-template-columns:repeat(2,1fr);gap:12px}
  .carton{border:2px solid #111;padding:16px;font-size:13px;page-break-inside:avoid;min-height:140px}
  .carton h2{margin:0 0 8px;font-size:16px}
  .carton .row{margin:4px 0}
  .carton .muted{color:#555;font-size:12px}
  @media print{.grid{grid-template-columns:repeat(2,1fr)}}
</style>`;

/**
 * Print large shipping carton labels (one card per box).
 */
export function printWhmCartonLabels(labels: WhmCartonLabel[], title = 'Carton labels') {
  if (!labels.length) throw new Error('No carton labels — set dispatch box count first');
  const cards = labels
    .map((label) => {
      const weight =
        label.grossWeightKg || label.netWeightKg
          ? `<div class="row">Gross ${label.grossWeightKg ?? 0} kg · Net ${label.netWeightKg ?? 0} kg</div>`
          : '';
      return `<div class="carton" role="group" aria-label="Box ${label.boxNumber} of ${label.boxCount}">
  <h2>Box ${label.boxNumber} of ${label.boxCount}</h2>
  <div class="row"><strong>${escapeHtml(label.orderNumber)}</strong></div>
  <div class="row">${escapeHtml(label.clientName)}</div>
  <div class="row muted">Courier: ${escapeHtml(label.courierName || '—')}</div>
  <div class="row muted">Tracking: ${escapeHtml(label.trackingNumber || '—')}</div>
  ${weight}
</div>`;
    })
    .join('');
  printHtmlDocument(title, `${cartonStyles}<h1>${escapeHtml(title)}</h1><div class="grid">${cards}</div>`);
}