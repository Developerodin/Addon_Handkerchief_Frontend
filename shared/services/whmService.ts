import { factoryRequest, type PageResult } from '@/shared/services/factoryApi';

const root = '/whm';

/** Paginated WHM list. */
export interface WhmPage<T> {
  results: T[];
  page: number;
  limit: number;
  totalPages: number;
  totalResults: number;
}

export interface WhmAddress {
  line1?: string;
  line2?: string;
  city?: string;
  state?: string;
  pincode?: string;
}

export interface WhmClient {
  id: string;
  code: string;
  name: string;
  type: 'buyer' | 'holding' | 'internal';
  phone?: string;
  gstin?: string;
  billingAddress?: WhmAddress;
  shippingAddress?: WhmAddress;
  status?: 'active' | 'inactive';
  createdAt?: string;
  updatedAt?: string;
}

export interface WhmOrderLine {
  styleCodeId: string;
  styleCode: string;
  eanCode: string;
  brand: string;
  pack: string;
  mrp: number;
  quantity: number;
}

export interface WhmOrder {
  id: string;
  orderNumber: string;
  clientId: string | { id: string; name?: string };
  clientName: string;
  clientType: string;
  lines: WhmOrderLine[];
  status: string;
  flowStatus: string;
  createdAt: string;
  activeBatchId?: string;
  invoiceId?: string;
  dispatch?: {
    courierName?: string;
    trackingNumber?: string;
    vehicleDetails?: string;
    dispatchDate?: string;
    boxCount?: number;
    shippingRemarks?: string;
    grossWeightKg?: number;
    netWeightKg?: number;
    dispatchType?: string;
  };
}

/** Open carton scan session for one order. */
export interface WhmScanSession {
  id: string;
  orderId: string;
  status: 'open' | 'completed' | 'cancelled';
  items: {
    styleCode: string;
    eanCode: string;
    brand?: string;
    pack?: string;
    expectedQty: number;
    scannedQty: number;
  }[];
}

export interface WhmPickRow {
  id: string;
  styleCode: string;
  eanCode: string;
  brand: string;
  pack: string;
  quantity: number;
  pickupQuantity: number;
}

export interface WhmStickerLabel {
  styleCode: string;
  eanCode: string;
  brand: string;
  pack: string;
  copy: number;
  copies: number;
}

export interface WhmCartonLabel {
  boxNumber: number;
  boxCount: number;
  orderNumber: string;
  clientName: string;
  courierName?: string;
  trackingNumber?: string;
  grossWeightKg?: number;
  netWeightKg?: number;
}

export interface WhmStock {
  id: string;
  styleCode: string;
  eanCode: string;
  brand: string;
  pack: string;
  mrp: number;
  totalQuantity: number;
  blockedQuantity: number;
  availableQuantity: number;
  damagedQuantity: number;
  updatedAt?: string;
}

export interface WhmInward {
  id: string;
  inwardNumber: string;
  styleCode: string;
  eanCode: string;
  brand: string;
  pack: string;
  receivedQty: number;
  source: 'production' | 'transfer';
  productionOrderNumber?: string;
  status: 'pending' | 'accepted' | 'rejected' | 'onhold';
  createdAt: string;
}

export interface WhmBatch {
  id: string;
  batchNumber: string;
  orderIds: string[];
  orderNumbers: string[];
  clientNames: string[];
  status: 'active' | 'sent-to-scanning';
  createdAt: string;
  items: { itemKey: string; styleCode: string; eanCode: string; brand: string; pack: string; requiredQty: number; pickedQty: number }[];
}

export interface WhmInvoice {
  id: string;
  invoiceNumber: string;
  orderId: string;
  orderNumber: string;
  clientName: string;
  items: { styleCode: string; eanCode: string; brand: string; pack: string; quantity: number; rate: number; amount: number }[];
}

export interface WhmReturn {
  id: string;
  returnNumber: string;
  status: 'open' | 'verified';
  items: { styleCode: string; quantity: number; disposition: string }[];
}

export interface WhmRequisition {
  id: string;
  rawMaterialId: string;
  materialName: string;
  qty: number;
  liveInventory: number;
  draftPoQuantity: number | null;
  priority: 'urgent' | 'medium' | 'low';
  workflowStage: 'in_requisition' | 'sent_to_draft' | 'order_created' | 'dismissed';
  requisitionNumber: string;
  lastUpdated: string;
}

export interface WhmStyleOption {
  id: string;
  styleCode: string;
  eanCode: string;
  brand: string;
  pack: string;
  mrp: number;
}

const qs = (params: Record<string, string | number | undefined>) => {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== '') search.set(key, String(value));
  });
  const text = search.toString();
  return text ? `?${text}` : '';
};

/**
 * GET a WHM resource.
 */
export function whmGet<T>(path: string) {
  return factoryRequest<T>(`${root}${path}`);
}

/**
 * POST a WHM resource.
 */
export function whmPost<T>(path: string, body?: unknown) {
  return factoryRequest<T>(`${root}${path}`, { method: 'POST', body: JSON.stringify(body ?? {}) });
}

/**
 * PATCH a WHM resource.
 */
export function whmPatch<T>(path: string, body: unknown) {
  return factoryRequest<T>(`${root}${path}`, { method: 'PATCH', body: JSON.stringify(body) });
}

/**
 * DELETE a WHM resource.
 */
export function whmDelete(path: string) {
  return factoryRequest<unknown>(`${root}${path}`, { method: 'DELETE' });
}

/** Orders with the header total. */
export function listWhmOrders(params: Record<string, string | number | undefined>) {
  return whmGet<WhmPage<WhmOrder>>(`/warehouse-orders${qs({ sortBy: 'createdAt:desc', ...params })}`);
}

/** Status card counts. */
export function whmOrderCounts() {
  return whmGet<Record<string, number>>('/warehouse-orders/counts');
}

/** Style master lookup for order lines. */
export function searchWhmStyles(search: string) {
  return factoryRequest<PageResult<WhmStyleOption>>(`/style-codes${qs({ search, limit: 20, status: 'active' })}`);
}

/** Paginated warehouse clients list. */
export function listWhmClients(params: Record<string, string | number | undefined> = {}) {
  return whmGet<WhmPage<WhmClient>>(`/warehouse-clients${qs({ sortBy: 'name:asc', limit: 50, ...params })}`);
}

/** Single warehouse client by id. */
export function getWhmClient(clientId: string) {
  return whmGet<WhmClient>(`/warehouse-clients/${clientId}`);
}
