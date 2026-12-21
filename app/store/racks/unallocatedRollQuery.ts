import { PurchaseOrderLine, RollRow } from '@/shared/services/factoryApi';
import { rollSortNo } from '@/app/store/po-received/goodsReceivedModel';

export interface UnallocatedRollFilter {
  query: string;
  lot: string;
  sortNo: string;
  fabric: string;
}

export const EMPTY_UNALLOCATED_FILTER: UnallocatedRollFilter = {
  query: '',
  lot: '',
  sortNo: '',
  fabric: '',
};

/**
 * Copies catalog and mill sort numbers from the PO line onto each roll.
 */
export function stampRollSorts(rolls: RollRow[], lines: PurchaseOrderLine[] = []): RollRow[] {
  const byLine = new Map(lines.map((line) => [line.lineId, line]));
  return rolls.map((roll) => {
    const line = roll.lineId ? byLine.get(roll.lineId) : undefined;
    return {
      ...roll,
      fabricSortNo: rollSortNo(roll.lineId, lines),
      millOldFabricSortNo: line?.millOldFabricSortNo || '',
      millNewFabricSortNo: line?.millNewFabricSortNo || '',
    };
  });
}

/**
 * Unique non-empty values, sorted for a filter dropdown.
 */
export function uniqueRollValues(rolls: RollRow[], pick: (roll: RollRow) => string | undefined): string[] {
  return [...new Set(rolls.map((roll) => (pick(roll) || '').trim()).filter(Boolean))].sort((left, right) =>
    left.localeCompare(right, undefined, { numeric: true }),
  );
}

/**
 * Keeps rolls that match search, lot, sort number, and fabric.
 * Allocated lists also match the rack code.
 */
export function filterUnallocatedRolls(rolls: RollRow[], filter: UnallocatedRollFilter): RollRow[] {
  const query = filter.query.trim().toLowerCase();
  return rolls.filter((roll) => {
    if (filter.lot && roll.receivedLotNumber !== filter.lot) return false;
    if (filter.sortNo && roll.fabricSortNo !== filter.sortNo) return false;
    if (filter.fabric && roll.fabricName !== filter.fabric) return false;
    if (!query) return true;
    const haystack = [
      roll.rollCode,
      roll.barcode,
      roll.fabricName,
      roll.colourName,
      roll.receivedLotNumber,
      roll.fabricSortNo,
      roll.millOldFabricSortNo,
      roll.millNewFabricSortNo,
      roll.rackCode,
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(query);
  });
}

/**
 * True when any unallocated-roll filter is set.
 */
export function unallocatedFilterActive(filter: UnallocatedRollFilter): boolean {
  return Boolean(filter.query.trim() || filter.lot || filter.sortNo || filter.fabric);
}
