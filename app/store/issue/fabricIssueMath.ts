import {
  FabricEstimateRow,
  FabricIssueRow,
  FabricIssueSummary,
  FabricNeed,
  FabricRackStock,
  OrderLineRow,
  ProductionOrderRow,
} from '@/shared/services/factoryApi';

export type IssueStatus = 'Not issued' | 'In progress' | 'Complete';

export interface FabricLineView {
  key: string;
  lineId: string;
  bomLineId: string;
  articleName: string;
  factoryCode: string;
  quantity: number;
  fabricName: string;
  fabricCatalogId: string;
  fabricSortNo: string;
  requiredMetres: number;
  onHandRolls: number;
  onHandMetres: number;
  rackStock: FabricRackStock[];
  fabricIssueStatus: 'open' | 'completed';
}

/**
 * Metres the article needs for one fabric. Display only. It does not set the status.
 */
export function requiredMetres(metresPerPiece: number, quantity: number): number {
  return Math.round((Number(metresPerPiece) || 0) * (Number(quantity) || 0) * 1000) / 1000;
}

/**
 * Factory code and article name, in the order the store reads them.
 */
export function articleLabel(factoryCode?: string, articleName?: string): string {
  const parts = [factoryCode, articleName].map((part) => (part || '').trim()).filter(Boolean);
  return parts.join(' ') || 'Article';
}

/**
 * @param value metres
 */
export function formatMetres(value: number): string {
  return `${value.toLocaleString('en-IN', { maximumFractionDigits: 3 })} m`;
}

/**
 * @param value kilograms
 */
export function formatKg(value: number): string {
  return `${value.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kg`;
}

/**
 * @param value ISO date from an order
 */
export function formatOrderDate(value?: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-GB');
}

/**
 * @param value ISO date from an issue row
 */
export function formatIssueTime(value?: string): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Catalog id wins when both sides have one. Otherwise the fabric name must match.
 */
export function fabricsMatch(
  line: { fabricCatalogId: string; fabricName: string },
  roll: { fabricId?: string; fabricName?: string }
): boolean {
  if (line.fabricCatalogId && roll.fabricId) return line.fabricCatalogId === roll.fabricId;
  const wanted = line.fabricName.trim().toLowerCase();
  const got = (roll.fabricName || '').trim().toLowerCase();
  return Boolean(wanted) && wanted === got;
}

/**
 * Roll count decides the badge. Metres never do.
 */
export function lineStatus(rollCount: number, fabricIssueStatus?: string): IssueStatus {
  if (fabricIssueStatus === 'completed') return 'Complete';
  if (rollCount > 0) return 'In progress';
  return 'Not issued';
}

/**
 * Card badge for one order: complete only when every article is marked complete.
 */
export function orderIssueStatus(order: ProductionOrderRow, issues: FabricIssueRow[]): IssueStatus {
  const lines = order.lines || [];
  const mine = issues.filter((row) => row.orderId === order.id);
  if (lines.length > 0 && lines.every((line) => line.fabricIssueStatus === 'completed')) return 'Complete';
  if (mine.length > 0 || lines.some((line) => line.fabricIssueStatus === 'completed')) return 'In progress';
  return 'Not issued';
}

const EMPTY_ISSUE: FabricIssueSummary = { status: 'not-issued', rolls: 0, weightKg: 0, requiredMetres: 0 };

/**
 * Badge tone plus the word shown on an order. Complete reads as all issued.
 */
export function issueBadge(summary: FabricIssueSummary): { status: IssueStatus; label: string } {
  if (summary.status === 'all-issued') return { status: 'Complete', label: 'All issued' };
  if (summary.status === 'in-progress') return { status: 'In progress', label: 'In progress' };
  return { status: 'Not issued', label: 'Not issued' };
}

/**
 * Live totals from the rolls already loaded. Falls back to the order payload before that load finishes.
 */
export function liveIssueSummary(order: ProductionOrderRow, issues: FabricIssueRow[], ready: boolean): FabricIssueSummary {
  if (!ready) return order.fabricIssue || EMPTY_ISSUE;
  const mine = issues.filter((row) => row.orderId === order.id);
  const posted = issuedMetres(mine);
  const fromLines = Math.round(buildFabricLines(order, []).reduce((sum, line) => sum + line.requiredMetres, 0) * 1000) / 1000;
  const status = orderIssueStatus(order, issues);
  return {
    status: status === 'Complete' ? 'all-issued' : status === 'In progress' ? 'in-progress' : 'not-issued',
    rolls: mine.length,
    weightKg: Math.round(issuedWeight(mine) * 100) / 100,
    requiredMetres: fromLines || order.fabricIssue?.requiredMetres || 0,
    issuedMetres: posted.missing > 0 ? undefined : posted.metres,
  };
}

/**
 * Fabric rows for an order. A missing snapshot falls back to the estimation payload.
 */
export function buildFabricLines(order: ProductionOrderRow, estimates: FabricEstimateRow[]): FabricLineView[] {
  return (order.lines || []).flatMap((line) => fabricRowsForArticle(line, estimates));
}

/**
 * Lookup key for matching snapshot fabric to live stock from estimation.
 * @param fabric bom or estimate row
 */
function fabricStockKey(fabric: { bomLineId?: string; fabricCatalogId?: string; fabricName?: string }): string {
  const bom = String(fabric.bomLineId || '').trim();
  if (bom) return `bom:${bom}`;
  const id = String(fabric.fabricCatalogId || '').trim();
  if (id) return `id:${id}`;
  return `name:${String(fabric.fabricName || '').trim().toLowerCase()}`;
}

/**
 * Sort number and per-rack stock from estimation, when the pinned snapshot omitted them.
 * @param fabric snapshot or estimate fabric row
 * @param stockByKey estimation fabrics keyed for merge
 */
function stockFields(fabric: FabricNeed, stockByKey: Map<string, FabricNeed>) {
  const stock = stockByKey.get(fabricStockKey(fabric));
  return {
    fabricSortNo: String(stock?.fabricSortNo || fabric.fabricSortNo || '').trim(),
    onHandRolls: Number(stock?.onHandRolls ?? fabric.onHandRolls) || 0,
    onHandMetres: Number(stock?.onHandMetres ?? fabric.onHandMetres) || 0,
    rackStock: stock?.rackStock?.length ? stock.rackStock : fabric.rackStock || [],
  };
}

/**
 * @param line article on the order
 * @param estimates live bill of material when the line was not pinned
 */
function fabricRowsForArticle(line: OrderLineRow, estimates: FabricEstimateRow[]): FabricLineView[] {
  const fromSnapshot = line.snapshot?.fabricBom;
  const fromEstimate = estimates.find((row) => row.lineId === line.id)?.fabrics;
  const source = fromSnapshot?.length ? fromSnapshot : fromEstimate || [];
  const stockByKey = new Map((fromEstimate || []).map((fabric) => [fabricStockKey(fabric), fabric]));
  const bom = source.filter((fabric) => (fabric.fabricCatalogId || '').trim() || (fabric.fabricName || '').trim());
  return bom.map((fabric) => {
    const bomLineId = fabric.bomLineId || fabric.fabricName;
    const stock = stockFields(fabric, stockByKey);
    return {
      key: `${line.id}:${bomLineId}`,
      lineId: line.id,
      bomLineId,
      articleName: line.articleName || '',
      factoryCode: line.factoryCode || '',
      quantity: line.quantity,
      fabricName: fabric.fabricName || 'Fabric',
      fabricCatalogId: fabric.fabricCatalogId || '',
      fabricSortNo: stock.fabricSortNo,
      requiredMetres: fabric.requiredMetres ?? requiredMetres(fabric.metresPerPiece, line.quantity),
      onHandRolls: stock.onHandRolls,
      onHandMetres: stock.onHandMetres,
      rackStock: stock.rackStock,
      fabricIssueStatus: line.fabricIssueStatus === 'completed' ? 'completed' : 'open',
    };
  });
}

/**
 * Issues already posted against one fabric line.
 */
export function issuesForLine(issues: FabricIssueRow[], lineId: string, bomLineId: string): FabricIssueRow[] {
  return issues.filter((row) => row.lineId === lineId && row.bomLineId === bomLineId);
}

/**
 * @param rows issue rows for one fabric line
 */
export function issuedWeight(rows: FabricIssueRow[]): number {
  return rows.reduce((sum, row) => sum + (Number(row.netWeight) || 0), 0);
}

/**
 * Metres recorded on the issued rolls. A roll with no metre reading is counted separately.
 */
export function issuedMetres(rows: FabricIssueRow[]): { metres: number; missing: number } {
  let metres = 0;
  let missing = 0;
  rows.forEach((row) => {
    if (row.qtyMeters == null) missing += 1;
    else metres += Number(row.qtyMeters) || 0;
  });
  return { metres: Math.round(metres * 1000) / 1000, missing };
}

/**
 * Metres of the bill still to issue. Negative means the rolls already passed the bill.
 */
export function metresLeft(required: number, issued: number): number {
  return Math.round(((Number(required) || 0) - (Number(issued) || 0)) * 1000) / 1000;
}
