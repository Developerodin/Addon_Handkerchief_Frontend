export interface AttributeOptionValue {
  _id?: string;
  id?: string;
  name?: string;
}

/** Map attribute option id or name to the display name used in selects. */
export function resolveAttributeOptionName(
  raw: string | undefined | null,
  optionValues: AttributeOptionValue[]
): string {
  const value = String(raw ?? '').trim();
  if (!value) return '';

  const byId = optionValues.find(
    (opt) => String(opt._id ?? opt.id ?? '') === value
  );
  if (byId?.name) return byId.name;

  const byName = optionValues.find(
    (opt) => opt.name?.toLowerCase() === value.toLowerCase()
  );
  if (byName?.name) return byName.name;

  return value;
}

export interface StyleCodeDetailFields {
  styleCodeId?: string;
  styleCode?: string;
  sortNo?: number | null | '';
  eanCode?: string;
  mrp?: number;
  brand?: string;
  pack?: string;
}

/** Apply style-code master values onto a row, resolving brand/pack labels. */
export function mapStyleCodeToItemRow(
  sc: {
    id?: string;
    styleCodeId?: string;
    styleCode?: string;
    sortNo?: number | null | '';
    eanCode?: string;
    mrp?: number;
    brand?: string;
    pack?: string;
  },
  brandOptions: AttributeOptionValue[] = [],
  packOptions: AttributeOptionValue[] = []
): StyleCodeDetailFields {
  return {
    styleCodeId: sc.styleCodeId ?? sc.id ?? '',
    styleCode: sc.styleCode ?? '',
    sortNo: sc.sortNo ?? null,
    eanCode: sc.eanCode ?? '',
    mrp: sc.mrp ?? 0,
    brand: resolveAttributeOptionName(sc.brand, brandOptions),
    pack: resolveAttributeOptionName(sc.pack, packOptions),
  };
}

/**
 * Order item style-code rows by this item's sort number.
 * Lower sort numbers are newer. Empty rows stay at the bottom.
 * @param rows - Item style-code rows
 */
export function sortItemStyleCodeRows<T extends { styleCode?: string; styleCodeId?: string; sortNo?: number | null | '' }>(
  rows: T[]
): T[] {
  const filled: T[] = [];
  const empty: T[] = [];
  for (const row of rows) {
    if (row.styleCodeId || String(row.styleCode || '').trim()) filled.push(row);
    else empty.push(row);
  }
  filled.sort((left, right) => {
    const leftSort = Number(left.sortNo);
    const rightSort = Number(right.sortNo);
    const a = Number.isFinite(leftSort) && leftSort > 0 ? leftSort : Number.MAX_SAFE_INTEGER;
    const b = Number.isFinite(rightSort) && rightSort > 0 ? rightSort : Number.MAX_SAFE_INTEGER;
    if (a !== b) return a - b;
    return String(left.styleCode || '').localeCompare(String(right.styleCode || ''));
  });
  return [...filled, ...empty];
}

/**
 * Read a stored per-item style sort.
 * @param sorts - Product.styleCodeSorts
 * @param styleCodeId - Linked style-code id
 */
export function itemStyleSortNo(
  sorts: Array<{ styleCode?: unknown; styleCodeId?: unknown; sortNo?: number | null }> | undefined,
  styleCodeId: string
): number | null {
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
}

/**
 * Build the per-item style sort payload from item form rows.
 * @param rows - Item style-code rows
 */
export function toItemStyleCodeSorts(
  rows: Array<{ styleCodeId?: string; sortNo?: number | null | '' }>
): Array<{ styleCode: string; sortNo: number }> {
  return rows
    .filter((row) => row.styleCodeId && String(row.styleCodeId).trim())
    .map((row, index) => {
      const sortNo = Number(row.sortNo);
      return {
        styleCode: String(row.styleCodeId),
        sortNo: Number.isInteger(sortNo) && sortNo > 0 ? sortNo : index + 1,
      };
    });
}

/**
 * Place a newly chosen style at Sort No 1 for this item and push the others down.
 * @param rows - Item style-code rows after the selection
 * @param selectedIndex - Row that received the new style
 */
export function assignNewestItemStyleSort<T extends { styleCode?: string; styleCodeId?: string; sortNo?: number | null | '' }>(
  rows: T[],
  selectedIndex: number
): T[] {
  const selected = rows[selectedIndex];
  if (!selected?.styleCodeId) return rows;
  const next = rows.map((row, index) => {
    if (index === selectedIndex) return { ...row, sortNo: 1 };
    if (!row.styleCodeId) return row;
    const current = Number(row.sortNo);
    return { ...row, sortNo: Number.isInteger(current) && current > 0 ? current + 1 : index + 2 };
  });
  return sortItemStyleCodeRows(next);
}
