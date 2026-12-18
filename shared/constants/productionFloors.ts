import { FLOOR_STAGES } from './factoryStages';

export type EquipmentRole = 'machine' | 'table';

export interface ProductionFloorOption {
  value: string;
  label: string;
}

const QC_FLOORS: ProductionFloorOption[] = [
  { value: 'floor-check', label: 'Floor checks' },
  { value: 'final-qc', label: 'Final QC' },
  { value: 'final-checking', label: 'Final checking' },
];

/** Production stage codes for machine.floor (matches Process.floor in seed). */
export const PRODUCTION_FLOOR_OPTIONS: ProductionFloorOption[] = [
  { value: 'roll-validity', label: 'Roll validity' },
  ...FLOOR_STAGES.map((row) => ({ value: row.stage, label: row.label })),
  ...QC_FLOORS,
];

export const EQUIPMENT_ROLE_OPTIONS: { value: EquipmentRole; label: string }[] = [
  { value: 'machine', label: 'Machine' },
  { value: 'table', label: 'Table' },
];

export function productionFloorLabel(code?: string): string {
  if (!code) return '';
  return PRODUCTION_FLOOR_OPTIONS.find((row) => row.value === code)?.label || code;
}

/** Short codes for equipment identity — matches seedFloorEquipment / process masters. */
export const FLOOR_CODE_BY_STAGE: Record<string, string> = {
  'vertical-cut': 'VTC',
  selvage: 'SEL',
  'half-moon': 'HM',
  'vertical-hem': 'VH',
  'single-piece-cutting': 'SPC',
  'horizontal-hem': 'HH',
  'inline-check': 'ILC',
  'thread-cutting': 'THC',
  iron: 'IRN',
  embroidery: 'EMB',
  'embroidery-thread-cut': 'EMT',
  sticker: 'STK',
  'roll-validity': 'RQV',
  'floor-check': 'FLC',
  'final-qc': 'FQC',
  'final-checking': 'FCH',
};

/** Default stock type when bulk-creating racks for a floor (matches seedFloorRacks). */
export const FLOOR_DEFAULT_STOCK_TYPE: Record<string, string> = {
  'roll-validity': 'floor-roll',
  'vertical-cut': 'pieces',
  selvage: 'pieces',
  'half-moon': 'pieces',
  'vertical-hem': 'pieces',
  'single-piece-cutting': 'pieces',
  'floor-check': 'bundles',
  'horizontal-hem': 'bundles',
  'thread-cutting': 'bundles',
  'final-qc': 'bundles',
  iron: 'bundles',
  embroidery: 'bundles',
  'embroidery-thread-cut': 'bundles',
  sticker: 'bundles',
  'final-checking': 'packing',
  'inline-check': 'bundles',
};

/**
 * Normalizes block to 2 digits (`1` → `01`).
 */
export function normalizeRackBlock(block?: string): string {
  const digits = String(block ?? '01').replace(/\D/g, '');
  const n = parseInt(digits || '1', 10);
  if (!Number.isFinite(n) || n < 1) return '01';
  return String(Math.min(n, 99)).padStart(2, '0');
}

/**
 * Code prefix for a floor + block, e.g. `ST-VTC-01-`.
 */
export function productionRackCodePrefix(floor?: string, block = '01'): string {
  if (!floor) return '';
  const floorCode = FLOOR_CODE_BY_STAGE[floor];
  if (!floorCode) return '';
  return `ST-${floorCode}-${normalizeRackBlock(block)}-`;
}

/**
 * Full rack code: `ST-VTC-01-001`.
 */
export function formatProductionRackCode(floor: string, block: string, rackNum: number): string {
  const prefix = productionRackCodePrefix(floor, block);
  if (!prefix) return '';
  return `${prefix}${String(Math.max(1, rackNum)).padStart(3, '0')}`;
}

/**
 * Next rack sequence for `ST-{floorCode}-{block}-` given existing codes.
 */
export function nextProductionRackStart(existingCodes: string[], floor: string, block: string): number {
  const prefix = productionRackCodePrefix(floor, block).toUpperCase();
  if (!prefix) return 1;
  let max = 0;
  for (const code of existingCodes) {
    const upper = String(code || '').toUpperCase();
    if (!upper.startsWith(prefix)) continue;
    const n = parseInt(upper.slice(prefix.length), 10);
    if (Number.isFinite(n) && n > max) max = n;
  }
  return max + 1;
}

/**
 * Locked equipment code prefix for a floor + role, e.g. `VTC-MCH-` / `VTC-TBL-`.
 */
export function equipmentCodePrefix(floor?: string, role: EquipmentRole = 'machine'): string {
  if (!floor) return '';
  const floorCode = FLOOR_CODE_BY_STAGE[floor];
  if (!floorCode) return '';
  const roleCode = role === 'table' ? 'TBL' : 'MCH';
  return `${floorCode}-${roleCode}-`;
}

/**
 * Splits a stored code into locked prefix + user-editable suffix.
 */
export function splitEquipmentCode(
  fullCode: string,
  floor?: string,
  role: EquipmentRole = 'machine',
): { prefix: string; suffix: string } {
  const prefix = equipmentCodePrefix(floor, role);
  const raw = (fullCode || '').trim();
  if (!prefix) return { prefix: '', suffix: raw };
  if (raw.toUpperCase().startsWith(prefix.toUpperCase())) {
    return { prefix, suffix: raw.slice(prefix.length) };
  }
  return { prefix, suffix: raw };
}

/**
 * Builds the full catalog code from prefix + user suffix.
 */
export function joinEquipmentCode(prefix: string, suffix: string): string {
  const tail = suffix.trim().replace(/^-+/, '');
  if (!prefix) return tail.toUpperCase();
  return `${prefix}${tail}`.toUpperCase();
}

/**
 * Floors from vertical cutting through Final QC.
 * Post-FQC put-away must not offer these racks/tables.
 */
export const THROUGH_FINAL_QC_FLOORS = new Set([
  'vertical-cut',
  'selvage',
  'half-moon',
  'vertical-hem',
  'single-piece-cutting',
  'floor-check',
  'horizontal-hem',
  'inline-check',
  'thread-cutting',
  'final-qc',
  'roll-validity',
]);

/**
 * Station stages after Final QC (ironing → final checking / packing).
 */
export const POST_FINAL_QC_STAGES = new Set([
  'iron',
  'embroidery',
  'embroidery-thread-cut',
  'sticker',
  'iron-after',
  'final-checking',
]);

/** Floors allowed as put-away destinations after Final QC. */
export const REMAINING_AFTER_FINAL_QC_FLOORS = new Set([
  'iron',
  'embroidery',
  'embroidery-thread-cut',
  'sticker',
  'iron-after',
  'final-checking',
  'packing',
]);

/** Floors where either machine or table may be used (no equipmentRole API filter). */
const FLOOR_ALLOWS_BOTH = new Set(['selvage', 'half-moon']);

const STAGE_DEFAULT_ROLE: Partial<Record<string, EquipmentRole>> = {
  'vertical-cut': 'machine',
  'single-piece-cutting': 'table',
  'thread-cutting': 'table',
  'horizontal-hem': 'table',
  'vertical-hem': 'machine',
  iron: 'machine',
  'iron-after': 'machine',
  embroidery: 'machine',
  'embroidery-thread-cut': 'table',
  sticker: 'table',
};

/**
 * Query filters for listing catalog equipment on a production console.
 */
export function floorEquipmentFilter(
  floorStage: string,
  stationLabel?: string
): { floor: string; equipmentRole?: EquipmentRole } {
  if (FLOOR_ALLOWS_BOTH.has(floorStage)) {
    return { floor: floorStage };
  }

  const label = (stationLabel || '').toLowerCase();
  if (label === 'table') {
    return { floor: floorStage, equipmentRole: 'table' };
  }
  if (label === 'machine' || label === 'iron') {
    return { floor: floorStage, equipmentRole: 'machine' };
  }

  const role = STAGE_DEFAULT_ROLE[floorStage];
  if (role) {
    return { floor: floorStage, equipmentRole: role };
  }

  return { floor: floorStage, equipmentRole: 'machine' };
}