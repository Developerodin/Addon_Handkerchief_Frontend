import { PurchaseOrderLine } from '@/shared/services/factoryApi';
import { PackingListRow } from '../purchase-orders/markInTransitModel';
import { GoodsReceivedLineDraft, GoodsReceivedLotDraft } from './goodsReceivedModel';

type Carton = NonNullable<PackingListRow['cartons']>[number];

/**
 * Three-decimal quantity for a lot field.
 * @param value - Raw sum
 */
function measure(value: number): string {
  if (!(value > 0)) return '';
  return String(Math.round(value * 1000) / 1000);
}

/**
 * Integer roll shares. Earlier lines take the remainder.
 * @param total - Rolls on the packlist
 * @param parts - PO lines in the lot
 */
function splitCount(total: number, parts: number): number[] {
  if (parts <= 0) return [];
  const base = Math.floor(total / parts);
  let extra = total % parts;
  return Array.from({ length: parts }, () => {
    const share = base + (extra > 0 ? 1 : 0);
    if (extra > 0) extra -= 1;
    return share;
  });
}

/**
 * Rolls on one carton. A blank count is still one physical roll.
 * @param count - Carton count from the packlist
 */
function rollsOnCarton(count: number | string | undefined): number {
  return Number(count) > 0 ? Number(count) : 1;
}

/**
 * Metres for one packed line.
 * A single line uses the pack quantity. Several lines keep the order, scaled when the pack is short.
 * @param line - Purchase order line
 * @param selected - Lines on this packlist
 * @param packQty - Quantity typed on the packlist, or 0
 */
function metresFor(line: PurchaseOrderLine, selected: PurchaseOrderLine[], packQty: number): number {
  const ordered = Number(line.quantity) || 0;
  if (selected.length === 1) {
    const qty = packQty > 0 ? packQty : ordered;
    return Math.min(qty, ordered || qty);
  }
  const orderedSum = selected.reduce((sum, row) => sum + (Number(row.quantity) || 0), 0);
  if (!(packQty > 0) || !orderedSum || Math.abs(packQty - orderedSum) < 0.001) return ordered;
  return Math.min(Math.round(((ordered / orderedSum) * packQty) * 1000) / 1000, ordered || packQty);
}

/**
 * PO line for a carton: stored line, sort number, mill sort, or the only packed line.
 * @param carton - One packlist carton
 * @param lines - Purchase order lines
 * @param packedIds - Lines selected on the packlist
 */
function cartonLineId(carton: Carton, lines: PurchaseOrderLine[], packedIds: string[]): string {
  if (carton.lineId && lines.some((line) => line.lineId === carton.lineId)) return carton.lineId;
  const sort = lines.find((line) => carton.fabricSortNo && line.fabricSortNo === carton.fabricSortNo);
  if (sort) return sort.lineId;
  const mill = lines.find((line) => carton.millOldFabricSortNo && line.millOldFabricSortNo === carton.millOldFabricSortNo);
  if (mill) return mill.lineId;
  if (packedIds.length === 1) return packedIds[0];
  const named = lines.filter((line) => carton.fabricName && line.fabricName === carton.fabricName);
  return named.length === 1 ? named[0].lineId : '';
}

/**
 * Unsaved lot row. Net falls back to gross when the packlist has one weight.
 * @param lotNumber - Lot number from the carton or the packing number
 * @param gross - Gross kilograms
 * @param net - Net kilograms
 * @param lineDrafts - PO items inside the lot
 */
function draftLot(lotNumber: string, gross: number, net: number, lineDrafts: GoodsReceivedLineDraft[]): GoodsReceivedLotDraft {
  return {
    key: `pack-${lotNumber}-${Math.random().toString(36).slice(2, 6)}`,
    lotNumber,
    rolls: '',
    grossWeight: measure(gross),
    netWeight: measure(net > 0 ? net : gross),
    lines: lineDrafts,
    saved: false,
    editing: true,
  };
}

/**
 * One lot from a packlist that has no carton rows.
 * @param pack - Saved packlist
 * @param lines - Purchase order lines
 * @param packedIds - Lines selected on the packlist
 */
function headerLot(pack: PackingListRow, lines: PurchaseOrderLine[], packedIds: string[]): GoodsReceivedLotDraft | null {
  const selected = lines.filter((line) => packedIds.includes(line.lineId));
  if (!selected.length) return null;
  const shares = splitCount(Number(pack.rolls) || 0, selected.length);
  const packQty = Number(pack.quantity) || 0;
  const weight = Number(pack.weight) || 0;
  const lineDrafts = selected.map((line, index) => ({
    lineId: line.lineId,
    receivedQuantity: measure(metresFor(line, selected, packQty)),
    rolls: shares[index] > 0 ? String(shares[index]) : '',
  }));
  return draftLot(pack.packingListCode || '', weight, weight, lineDrafts);
}

/**
 * Cartons grouped by mill lot number. A blank lot number uses the packing number.
 * @param pack - Saved packlist
 */
function bucketsFor(pack: PackingListRow): Array<{ lotNumber: string; cartons: Carton[] }> {
  const groups = new Map<string, Carton[]>();
  (pack.cartons || []).forEach((carton) => {
    const name = (carton.lotNumber || '').trim() || (pack.packingListCode || '').trim();
    const rows = groups.get(name) || [];
    rows.push(carton);
    groups.set(name, rows);
  });
  return Array.from(groups.entries()).map(([lotNumber, cartons]) => ({ lotNumber, cartons }));
}

/**
 * One received lot from the cartons that share a lot number.
 * @param bucket - Cartons for one lot
 * @param lines - Purchase order lines
 * @param packedIds - Lines selected on the packlist
 */
function lotFromCartons(bucket: { lotNumber: string; cartons: Carton[] }, lines: PurchaseOrderLine[], packedIds: string[]): GoodsReceivedLotDraft {
  const byLine = new Map<string, { qty: number; rolls: number }>();
  bucket.cartons.forEach((carton) => {
    const lineId = cartonLineId(carton, lines, packedIds);
    if (!lineId) return;
    const current = byLine.get(lineId) || { qty: 0, rolls: 0 };
    current.qty += Number(carton.totalQty) || 0;
    current.rolls += rollsOnCarton(carton.count);
    byLine.set(lineId, current);
  });
  const gross = bucket.cartons.reduce((sum, carton) => sum + (Number(carton.grossWeight) || 0), 0);
  const net = bucket.cartons.reduce((sum, carton) => sum + (Number(carton.netWeight) || 0), 0);
  const lineDrafts = Array.from(byLine.entries()).map(([lineId, row]) => ({
    lineId,
    receivedQuantity: measure(row.qty),
    rolls: row.rolls > 0 ? String(row.rolls) : '',
  }));
  return draftLot(bucket.lotNumber, gross, net, lineDrafts);
}

/**
 * Gives a repeated packing number a suffix so each received lot stays unique.
 * @param lots - Drafts from every packlist
 */
function withUniqueNumbers(lots: GoodsReceivedLotDraft[]): GoodsReceivedLotDraft[] {
  const seen = new Map<string, number>();
  return lots.map((lot) => {
    const base = lot.lotNumber.trim() || 'LOT';
    const key = base.toLowerCase();
    const count = (seen.get(key) || 0) + 1;
    seen.set(key, count);
    return count === 1 ? { ...lot, lotNumber: base } : { ...lot, lotNumber: `${base}-${count}` };
  });
}

/**
 * Received lots for a purchase order that has a packlist and no saved lots yet.
 * Carton rows become one lot per mill lot number. A packlist with no cartons becomes one lot.
 * @param packs - Packlists saved when the order was marked in transit
 * @param lines - Purchase order lines
 */
export function lotsFromPacklists(packs: PackingListRow[], lines: PurchaseOrderLine[] = []): GoodsReceivedLotDraft[] {
  const drafts = packs.flatMap((pack) => {
    const packedIds = (pack.lineIds || []).filter((id) => lines.some((line) => line.lineId === id));
    const buckets = bucketsFor(pack);
    const fromCartons = buckets.map((bucket) => lotFromCartons(bucket, lines, packedIds)).filter((lot) => lot.lines.length);
    if (fromCartons.length) return fromCartons;
    const header = headerLot(pack, lines, packedIds);
    return header ? [header] : [];
  });
  return withUniqueNumbers(drafts);
}
