export type ItemStyleSort = {
  styleCode?: string;
  styleCodeId?: string;
  sortNo?: number | null;
};

/**
 * Highest Style Code N index present in an Excel row.
 * @param row - Spreadsheet row
 */
export const highestStyleCodeIndex = (row: Record<string, unknown>): number =>
  Object.keys(row || {}).reduce((max, key) => {
    const match = key.trim().match(/^Style Code(?: ID)? (\d+)$/i);
    return match ? Math.max(max, Number(match[1])) : max;
  }, 0);

/**
 * Parse an optional Sort No cell.
 * @param value - Raw cell
 * @returns Sort number, or null when the cell is blank
 */
export const parseSortNo = (value: unknown): number | null => {
  if (value === undefined || value === null || String(value).trim() === '') return null;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new Error(`Sort No "${String(value)}" must be a whole number of 1 or more`);
  }
  return parsed;
};

/**
 * Sort item style-code entries by this item's sort number.
 * @param rows - Style-code entries
 */
export const sortByStyleSortNo = <T extends { sortNo?: number | null; styleCode?: string }>(rows: T[]): T[] =>
  [...rows].sort((left, right) => {
    const leftSort = Number(left.sortNo);
    const rightSort = Number(right.sortNo);
    const a = Number.isFinite(leftSort) && leftSort > 0 ? leftSort : Number.MAX_SAFE_INTEGER;
    const b = Number.isFinite(rightSort) && rightSort > 0 ? rightSort : Number.MAX_SAFE_INTEGER;
    if (a !== b) return a - b;
    return String(left.styleCode || '').localeCompare(String(right.styleCode || ''));
  });

/**
 * Read the stored per-item sort number for one linked style code.
 * @param sorts - Product.styleCodeSorts
 * @param styleCodeId - Linked style-code id
 */
export const storedItemStyleSort = (sorts: ItemStyleSort[] | undefined, styleCodeId: string): number | null => {
  const match = (sorts || []).find((entry) => {
    const linked = entry.styleCodeId ?? entry.styleCode;
    const id =
      linked && typeof linked === 'object'
        ? String((linked as { id?: string; _id?: string }).id || (linked as { _id?: string })._id || '')
        : String(linked || '');
    return id === String(styleCodeId);
  });
  const sortNo = Number(match?.sortNo);
  return Number.isInteger(sortNo) && sortNo > 0 ? sortNo : null;
};
