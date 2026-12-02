import { escapeHtml, printHtmlDocument } from '@/shared/utils/printHtmlDocument';
import type { WhmStickerLabel } from '@/shared/services/whmService';

const stickerStyles = `
<style>
  .grid{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
  .sticker{border:1px dashed #444;padding:8px;font-size:11px;page-break-inside:avoid;text-align:center;min-height:72px}
  .sticker .style{font-weight:700;font-size:13px}
  .sticker .ean{font-family:monospace;margin:4px 0}
  .sticker .meta{color:#444;font-size:10px}
  .sticker .copy{margin-top:4px;font-size:10px;color:#666}
  @media print{.grid{grid-template-columns:repeat(3,1fr)}}
</style>`;

/**
 * Print a sheet of small pick stickers (one card per piece).
 */
export function printWhmStickers(labels: WhmStickerLabel[], title = 'Pick stickers') {
  if (!labels.length) {
    throw new Error('No stickers to print — save picks first');
  }
  const cards = labels
    .map(
      (label) => `<div class="sticker" role="group" aria-label="Sticker ${escapeHtml(label.styleCode)}">
  <div class="style">${escapeHtml(label.styleCode)}</div>
  <div class="ean">${escapeHtml(label.eanCode)}</div>
  <div class="meta">${escapeHtml(label.brand)} · ${escapeHtml(label.pack)}</div>
  <div class="copy">${label.copy} / ${label.copies}</div>
</div>`
    )
    .join('');
  printHtmlDocument(title, `${stickerStyles}<h1>${escapeHtml(title)}</h1><div class="grid">${cards}</div>`);
}