/** Production routes that decide an item's default processes. */
export type ItemProcessRoute = 'normal' | 'embroidery' | 'sticker';

type ProcessMaster = {
  id?: string;
  _id?: string;
  name?: string;
  sortOrder?: number;
  status?: string;
};

const PREFIX = [
  'vertical cutting',
  'selvage cutting',
  'half moon cutting',
  'vertical hemming',
  'single piece cutting',
  'floor checks',
  'horizontal hemming',
  'inline checking',
  'thread cutting',
  'final qc',
];

const TAIL: Record<ItemProcessRoute, string[]> = {
  normal: ['ironing', 'final checking'],
  embroidery: ['embroidery', 'thread cutting after embroidery', 'ironing', 'final checking'],
  sticker: ['ironing', 'sticker', 'final checking'],
};

const KNOWN = new Set([
  ...PREFIX,
  'ironing',
  'embroidery',
  'thread cutting after embroidery',
  'sticker',
  'final checking',
]);

/**
 * Normalizes a production type onto a floor route.
 * @param productionType - Item production type
 */
export const itemProcessRoute = (productionType?: string | null): ItemProcessRoute => {
  const value = String(productionType || '').trim().toLowerCase();
  if (value === 'embroidery' || value === 'sticker') return value;
  return 'normal';
};

/**
 * Lower-cased process name.
 * @param process - Process master
 */
const processKey = (process: ProcessMaster) => String(process?.name || '').trim().toLowerCase();

/**
 * Process master id.
 * @param process - Process master
 */
const processIdOf = (process: ProcessMaster) => String(process.id || process._id || '');

/**
 * Builds the default process rows for a production type.
 * Final checking is always last.
 * @param masters - Process master list
 * @param productionType - Item production type
 */
export const defaultProcessesForType = (
  masters: ProcessMaster[],
  productionType?: string | null,
): Array<{ processId: string }> => {
  const route = itemProcessRoute(productionType);
  const active = (masters || [])
    .filter((process) => process && process.status !== 'inactive' && processKey(process) && processIdOf(process))
    .sort((left, right) => (Number(left.sortOrder) || 0) - (Number(right.sortOrder) || 0));
  const byName = new Map<string, ProcessMaster>();
  active.forEach((process) => {
    const key = processKey(process);
    if (!byName.has(key)) byName.set(key, process);
  });
  const prefix = PREFIX.map((name) => byName.get(name)).filter((process): process is ProcessMaster => Boolean(process));
  const extras = active.filter((process) => !KNOWN.has(processKey(process)));
  const tail = TAIL[route].map((name) => byName.get(name)).filter((process): process is ProcessMaster => Boolean(process));
  const finalChecking = tail.filter((process) => processKey(process) === 'final checking');
  const beforeFinal = tail.filter((process) => processKey(process) !== 'final checking');
  const ordered = [...prefix, ...beforeFinal, ...extras, ...finalChecking];
  return ordered.map((process) => ({ processId: processIdOf(process) }));
};

/**
 * True when two process lists contain the same ids in the same order.
 * @param left - Process rows
 * @param right - Process rows
 */
export const sameProcessSequence = (
  left: Array<{ processId?: unknown }>,
  right: Array<{ processId?: unknown }>,
): boolean => {
  /**
   * Reads a process id from a row.
   * @param row - Item process row
   */
  const idOf = (row: { processId?: unknown }) => {
    const value = row?.processId as any;
    if (!value) return '';
    if (typeof value === 'object') return String(value.id || value._id || '');
    return String(value).trim();
  };
  const a = (left || []).map(idOf).filter(Boolean);
  const b = (right || []).map(idOf).filter(Boolean);
  return a.length === b.length && a.every((id, index) => id === b[index]);
};
