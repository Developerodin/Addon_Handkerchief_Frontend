import { API_BASE_URL } from '@/shared/data/utilities/api';
import { setupCatalogAuth } from '@/shared/utils/setupAxiosAuth';

export interface PageResult<T> {
  results: T[];
  page: number;
  limit: number;
  totalPages: number;
  totalResults: number;
  counts?: { pending: number; inProgress: number; completed: number; onHold: number };
}

export interface PurchaseOrderLine {
  lineId: string;
  fabricId?: string;
  fabricName?: string;
  fabricTypeName?: string;
  colourName?: string;
  fabricSortNo?: string;
  millOldFabricSortNo?: string;
  millNewFabricSortNo?: string;
  countName?: string;
  quantity: number;
  unitId?: string;
  unitName?: string;
  rate?: number;
  gstPercent?: number;
  estimatedDelivery?: string;
}

export interface ReceivedLotLine {
  lineId: string;
  receivedQuantity: number;
  /** Rolls received for this PO item. Missing on lots saved before per-item rolls. */
  rolls?: number;
}

export interface ReceivedLot {
  lotNumber: string;
  rolls: number;
  grossWeight: number;
  netWeight: number;
  lines: ReceivedLotLine[];
  qcStatus?: 'pending' | 'passed' | 'held' | 'rejected';
  qcBy?: string;
  qcAt?: string | null;
  qcRemarks?: string;
}

export interface StatusHistoryRow {
  status: string;
  userName?: string;
  at?: string;
  remarks?: string;
}

export interface RequisitionSupplierOption {
  id: string;
  name: string;
}

export type RequisitionWorkflow = 'in_requisition' | 'sent_to_draft' | 'order_placed' | 'dismissed';

export interface FabricRequisitionRow {
  id: string;
  fabricCatalogId: string;
  fabricName: string;
  fabricSortNo?: string;
  colourName?: string;
  minQty: number;
  onHandMeters: number;
  preferredSupplierId?: string;
  preferredSupplierName?: string;
  suppliers: RequisitionSupplierOption[];
  workflowStage: RequisitionWorkflow;
  attachedDraftPoId?: string;
  draftPoNumber?: string;
  linkedPurchaseOrderId?: string;
}

export interface DraftPoFromRequisition {
  purchaseOrder: PurchaseOrderRow;
  merged: boolean;
  alreadyStaged: boolean;
}

export interface PurchaseOrderRow {
  id: string;
  number: string;
  supplierName: string;
  /** Kilograms from the fabric supplier catalog. Null when that supplier has no tear weight. */
  supplierTearWeight?: number | null;
  supplierAddress?: string;
  supplierTerms?: string;
  status: string;
  purchaseDate?: string;
  creditDays?: number;
  estimatedDelivery?: string;
  notes?: string;
  lines: PurchaseOrderLine[];
  receivedLots?: ReceivedLot[];
  statusHistory?: StatusHistoryRow[];
  receivedQuantity?: number;
  goodsReceivedQuantity?: number;
}

export interface LotCutoff {
  fabricId: string;
  approved: boolean;
}

export interface LotRow {
  id: string;
  poId: string;
  status: string;
  qcStatus: string;
  cutoffs: LotCutoff[];
}

export interface ReceiptRow {
  id: string;
  number: string;
  lotId: string;
  poId: string;
  supplierName?: string;
  netWeight?: number;
  grossWeight?: number;
  rollCount?: number;
  receiver?: string;
  receivedDate?: string;
  condition?: string;
  notes?: string;
  supplierAddress?: string;
}

export interface RollRow {
  id: string;
  barcode: string;
  lotId: string;
  status: string;
  scaleWeight: number;
  poId?: string;
  grnId?: string;
  lineId?: string;
  fabricName?: string;
  colourName?: string;
  /** Catalog sort number stamped from the PO line. */
  fabricSortNo?: string;
  millOldFabricSortNo?: string;
  millNewFabricSortNo?: string;
  receivedLotNumber?: string;
  rollCode?: string;
  grossWeight?: number;
  netWeight?: number;
  qtyMeters?: number;
  currentGrossWeight?: number | null;
  currentNetWeight?: number | null;
  currentQtyMeters?: number | null;
  receivedLocked?: boolean;
  receivedDate?: string | null;
  qcStatus?: 'pending' | 'passed' | 'rejected' | 'held';
  /** True when someone passed or rejected this roll from the scan box, not from Pass lot. */
  manualQc?: boolean;
  qcCheckedBy?: string;
  qcCheckedAt?: string | null;
  poNumber?: string;
  rackCode?: string;
  lastUser?: string;
  lastAt?: string;
}

export interface OrderLogRow {
  id: string;
  action: string;
  userId: string;
  userName: string;
  entityType: string;
  entityCode: string;
  quantity: number;
  fromLocation: string;
  toLocation: string;
  remarks: string;
  at: string;
  orderId?: string;
}

export interface PackingBundleSummaryRow {
  id: string;
  barcode: string;
  qty: number;
  pieceBundleBarcode?: string;
  boxBarcode?: string;
  onPackingRack?: boolean;
  scaleWeight?: number;
  updatedAt?: string;
}

export interface DispatchBoxSummaryRow {
  id: string;
  barcode: string;
  status: string;
  pieceQty?: number;
  bundleCount?: number;
  scaleWeight?: number;
  rackCode?: string;
  vehicleNumber?: string;
  updatedAt?: string;
}

export interface OrderDispatchPackDetail {
  order: {
    id: string;
    orderNumber: string;
    buyer?: string;
    targetQty: number;
    dispatchedQty: number;
    dispatchStatus: string;
  } | null;
  onRack: DispatchBoxSummaryRow[];
  pipeline: DispatchBoxSummaryRow[];
  dispatched: DispatchBoxSummaryRow[];
}

export interface OrderFloorProgressRow {
  floor: string;
  name: string;
  workedQty: number;
  receivedQty: number;
  completedQty: number;
  transferredQty: number;
}

export interface OrderDetail {
  order: ProductionOrderRow;
  finalCheckingGood?: number;
  packingShortfall?: number;
  floorProgress?: OrderFloorProgressRow[];
  completions: { id: string; stage: string; qty: number; operatorId?: string; machineBarcode?: string }[];
  bundles: BundleRow[];
  packingBundles?: PackingBundleSummaryRow[];
  dispatch?: OrderDispatchPackDetail;
}

export interface VendorReturnRow {
  id: string;
  poId: string;
  grnId: string;
  reason: string;
  rollBarcodes: string[];
  lotNumbers?: string[];
  quantity?: number;
  weight?: number;
  challanNumber?: string;
  poNumber?: string;
  supplierName?: string;
  remarks?: string;
  issuedAt?: string;
}

/** Basement rolls sitting on one rack for a fabric line. */
export interface FabricRackStock {
  rackCode: string;
  rolls: number;
  metres: number;
}

export interface FabricNeed {
  bomLineId?: string;
  fabricCatalogId?: string;
  fabricName: string;
  fabricSortNo?: string;
  metresPerPiece: number;
  onHandRolls?: number;
  onHandMetres?: number;
  inBasement?: boolean;
  requiredMetres?: number;
  shortageMetres?: number;
  rackStock?: FabricRackStock[];
}

export interface OrderLineRow {
  id: string;
  itemId?: string;
  articleName?: string;
  factoryCode?: string;
  productionType: string;
  piecesPerCut?: number;
  quantity: number;
  priority?: string;
  remarks?: string;
  revisionId?: string;
  pinId?: string | null;
  snapshot?: {
    fabricBom?: FabricNeed[];
    threadLines?: { lineId: string; materialRole: string; quantity: number }[];
    packingLines?: { lineId: string; materialRole: string; quantity: number }[];
    piecesPerCut?: number;
    route?: string;
    currency?: string;
    calculationPolicy?: string;
  } | null;
  fabricIssueStatus?: 'open' | 'completed';
  floors?: FloorStep[];
  segments?: { revisionId: string; qty: number; completedQty: number }[];
}

export interface FloorStep {
  processId?: string;
  name: string;
  floor: string;
  sortOrder: number;
  receivedQty?: number;
  completedQty: number;
  transferredQty?: number;
}

export interface FabricIssueSummary {
  status: 'not-issued' | 'in-progress' | 'all-issued';
  rolls: number;
  weightKg: number;
  requiredMetres: number;
  /** Metres on the issued rolls. Absent until those rolls are loaded. */
  issuedMetres?: number;
}

export interface ProductionOrderRow {
  id: string;
  orderNumber?: string;
  orderDate?: string;
  buyer?: string;
  requiredBy?: string | null;
  itemId?: string;
  productionType: string;
  revisionId: string;
  targetQty: number;
  dispatchedQty?: number;
  dispatchStatus?: 'none' | 'partial' | 'complete';
  status: string;
  priority?: string;
  orderNote?: string;
  currentFloor?: string;
  articleCount?: number;
  totalQty?: number;
  floors?: FloorStep[];
  segments: { revisionId: string; qty: number; completedQty: number }[];
  lines?: OrderLineRow[];
  fabricIssue?: FabricIssueSummary;
}

export interface ArticleLineRow {
  id: string;
  lineId: string;
  orderId: string;
  orderNumber: string;
  orderNote?: string;
  articleName?: string;
  factoryCode?: string;
  quantity: number;
  status: string;
  priority?: string;
  progress: number;
  revisionId?: string;
}

export interface FabricIssueRow {
  id: string;
  orderId: string;
  orderNumber?: string;
  lineId: string;
  bomLineId: string;
  fabricCatalogId?: string;
  fabricName: string;
  barcode: string;
  netWeight: number;
  grossWeight?: number | null;
  qtyMeters?: number | null;
  scaleWeight: number;
  fromLocation: string;
  articleName?: string;
  factoryCode?: string;
  userName?: string;
  createdAt?: string;
}

export interface FabricReturnRow extends Omit<FabricIssueRow, 'scaleWeight'> {
  rackCode: string;
  scaleWeight?: number;
}

export interface FabricEstimateRow {
  orderId: string;
  orderNumber: string;
  lineId: string;
  factoryCode?: string;
  articleName?: string;
  quantity: number;
  pinned: boolean;
  fabrics: FabricNeed[];
}

export interface UpcomingFloorRow {
  floor: string;
  name: string;
  quantity: number;
  orders: number;
}

export interface BundleRow {
  id: string;
  number: number;
  qty: number;
  closed: boolean;
  barcode?: string;
  rackCode?: string;
  fromFloor?: string;
  toFloor?: string;
  status?: string;
}

export interface ClientRow {
  id: string;
  name: string;
  address: string;
}

export interface ClientOrderRow {
  id: string;
  clientName: string;
  clientAddress: string;
  status: string;
  targetBoxes: number;
}

export interface PackingBundleRow {
  id: string;
  barcode: string;
  orderId?: string;
  qty: number;
  onPackingRack: boolean;
}

export interface BoxRow {
  id: string;
  barcode: string;
  status: string;
  scaleWeight: number;
  rackCode?: string;
  clientAddress?: string;
  productionOrderId?: string;
}

export interface InvoiceRow {
  id: string;
  number: string;
  boxId: string;
  clientAddress?: string;
  lines: { pieceCount: number; hsn?: string; gst?: string }[];
}

export interface GradeRow {
  code: string;
  name: string;
}

/**
 * Authenticated JSON call. Throws with the API message when the status is not ok.
 */
export async function factoryRequest<T>(path: string, init?: RequestInit): Promise<T> {
  setupCatalogAuth();
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      Accept: 'application/json',
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init?.headers || {}),
    },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error((payload as { message?: string }).message || `Request failed (${response.status})`);
  }
  return payload as T;
}

/**
 * @param path API path beginning with /
 */
export function factoryPage<T>(path: string, page: number, limit: number, search: string, extra?: Record<string, string>) {
  const params = new URLSearchParams({ page: String(page), limit: String(limit) });
  if (search.trim()) params.set('search', search.trim());
  Object.entries(extra || {}).forEach(([key, value]) => {
    if (value) params.set(key, value);
  });
  return factoryRequest<PageResult<T>>(`${path}?${params.toString()}`);
}

export interface ScopeRevision {
  id: string;
  sequence: number;
  reason?: string;
}

/**
 * Floor route stored on an item. internal and outsourced are not floor routes.
 */
export function routeFromItem(productionType?: string): 'normal' | 'embroidery' | 'sticker' {
  if (productionType === 'embroidery' || productionType === 'sticker') return productionType;
  return 'normal';
}

/**
 * Scope id item save already publishes: style plus route.
 */
export function itemScopeId(product: {
  id?: string;
  _id?: string;
  productionType?: string;
  styleCodes?: unknown;
}): string {
  const productId = product.id || product._id || '';
  let styleId = productId;
  if (Array.isArray(product.styleCodes) && product.styleCodes.length) {
    const first = product.styleCodes[0] as string | { id?: string; _id?: string };
    if (typeof first === 'string') styleId = first;
    else styleId = first?.id || first?._id || productId;
  }
  return `style:${styleId}:route:${routeFromItem(product.productionType)}`;
}

/**
 * Published revisions for a style and route.
 */
export function listScopeRevisions(scopeId: string) {
  return factoryRequest<{ results: ScopeRevision[] }>(`/versioning/scopes/${encodeURIComponent(scopeId)}/revisions`);
}

/** Stable id for a PO line so commercials can target it after save. */
export function newLineId(): string {
  return `ln-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}
