import * as XLSX from 'xlsx';
import axios from 'axios';
import { API_BASE_URL } from '@/shared/data/utilities/api';
import {
  PIECES_PER_CUT_OPTIONS,
  PRODUCTION_TYPE_OPTIONS,
  nameToId,
  type ItemExcelMasters,
} from './itemExcelMasters';

/** Trimmed text from an Excel cell. */
export const cellText = (value: unknown): string => (value == null ? '' : String(value).trim());

/**
 * Reads a cell by header, ignoring header case and surrounding spaces.
 * @param row - Excel row
 * @param key - Expected header
 */
export const excelCell = (row: Record<string, unknown>, key: string): unknown => {
  if (row[key] !== undefined && row[key] !== null) return row[key];
  const wanted = key.toLowerCase();
  const found = Object.keys(row).find((k) => k.trim().toLowerCase() === wanted);
  return found != null ? row[found] : undefined;
};

/**
 * Reads a worksheet as normalized rows.
 * @param workbook - Workbook
 * @param sheetName - Sheet name
 */
export const readExcelSheet = (workbook: XLSX.WorkBook, sheetName: string): Record<string, unknown>[] => {
  const sheet = workbook.Sheets[sheetName];
  if (!sheet) return [];
  return XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' }).map((row) => {
    const normalized: Record<string, unknown> = {};
    Object.keys(row).forEach((key) => {
      const trimmed = key.trim();
      if (trimmed) normalized[trimmed] = row[key];
    });
    return normalized;
  });
};

/**
 * Fills blank Product ID cells from the Material Code column.
 * @param rows - Secondary Excel rows
 */
export const attachProductIdsByMaterialCode = async (rows: Array<Record<string, any>>) => {
  const needsLookup = rows.some((row) => !cellText(row['Product ID']) && cellText(excelCell(row, 'Material Code')));
  if (!needsLookup) return;
  const response = await axios.get(`${API_BASE_URL}/products?limit=100000`);
  const byCode = new Map<string, string>();
  (response.data?.results || []).forEach((product: any) => {
    const code = cellText(product.materialCode).toLowerCase();
    const id = cellText(product.id || product._id);
    if (code && id) byCode.set(code, id);
  });
  rows.forEach((row) => {
    if (cellText(row['Product ID'])) return;
    const code = cellText(excelCell(row, 'Material Code')).toLowerCase();
    const id = code ? byCode.get(code) : '';
    if (id) row['Product ID'] = id;
  });
};

/**
 * Finds duplicate material codes inside one import file.
 * @param codes - Material codes in file order
 * @returns Error messages
 */
export const duplicateMaterialCodeErrors = (codes: string[]): string[] => {
  const seen = new Map<string, number>();
  const errors: string[] = [];
  codes.forEach((code, index) => {
    const key = code.trim().toLowerCase();
    if (!key) return;
    if (seen.has(key)) {
      errors.push(`Row ${index + 2}: Material Code "${code}" is repeated (also on row ${seen.get(key)})`);
    } else {
      seen.set(key, index + 2);
    }
  });
  return errors;
};

/**
 * Validates select-style item fields against master lists.
 * @param row - Excel row
 * @param masters - Loaded masters
 * @param rowLabel - Row label for errors
 */
export const validateItemSelects = (
  row: Record<string, unknown>,
  masters: ItemExcelMasters,
  rowLabel: string,
): string[] => {
  const errors: string[] = [];
  const category = cellText(excelCell(row, 'Category'));
  if (category && !nameToId(masters.categories)[category.toLowerCase()]) {
    errors.push(`${rowLabel}: Category "${category}" is not in the category master`);
  }
  const productionType = cellText(excelCell(row, 'Production Type')).toLowerCase();
  if (productionType && !PRODUCTION_TYPE_OPTIONS.includes(productionType) && !['internal', 'outsourced'].includes(productionType)) {
    errors.push(`${rowLabel}: Production Type "${productionType}" must be one of ${PRODUCTION_TYPE_OPTIONS.join(', ')}`);
  }
  const pieces = cellText(excelCell(row, 'Pieces per Cut'));
  if (pieces && !PIECES_PER_CUT_OPTIONS.includes(pieces)) {
    errors.push(`${rowLabel}: Pieces per Cut must be 3 or 4`);
  }
  masters.attributes.forEach((attr) => {
    const value = cellText(excelCell(row, attr.name));
    if (!value) return;
    const allowed = attr.values.some((option) => option.toLowerCase() === value.toLowerCase());
    if (!allowed) errors.push(`${rowLabel}: ${attr.name} "${value}" is not a valid option`);
  });
  return errors;
};

/**
 * Builds attribute values from attribute columns on a Products row.
 * @param row - Excel row
 * @param masters - Loaded masters
 */
export const readItemAttributes = (row: Record<string, unknown>, masters: ItemExcelMasters): Record<string, string> => {
  const attributes: Record<string, string> = {};
  masters.attributes.forEach((attr) => {
    const value = cellText(excelCell(row, attr.name));
    if (!value) return;
    const match = attr.values.find((option) => option.toLowerCase() === value.toLowerCase());
    attributes[attr.name] = match || value;
  });
  return attributes;
};

/**
 * Reads fabric BOM lines for one material code from the Products row or the BOM sheet.
 * @param materialCode - Item material code
 * @param productRow - Products sheet row
 * @param bomRows - BOM sheet rows
 * @param masters - Loaded masters
 * @param errors - Collected errors
 */
export const readFabricBom = (
  materialCode: string,
  productRow: Record<string, unknown>,
  bomRows: Record<string, unknown>[],
  masters: ItemExcelMasters,
  errors: string[],
) => {
  const fabrics = nameToId(masters.fabrics);
  const code = materialCode.toLowerCase();
  const sheetLines = bomRows.filter(
    (line) => cellText(excelCell(line, 'Material Code')).toLowerCase() === code && cellText(excelCell(line, 'Sort No') ?? excelCell(line, 'Fabric Sort No')),
  );
  const productFabric = cellText(excelCell(productRow, 'Fabric Sort No'));
  const productLine = {
    'Sort No': excelCell(productRow, 'Fabric Sort No'),
    Size: excelCell(productRow, 'Size'),
    UOM: excelCell(productRow, 'UOM'),
    'Pcs per meter': excelCell(productRow, 'Pcs per meter'),
  };
  const sheetSort = sheetLines.length === 1
    ? cellText(excelCell(sheetLines[0], 'Sort No') ?? excelCell(sheetLines[0], 'Fabric Sort No'))
    : '';
  // A single BOM line follows the Products sheet when that fabric was changed there.
  const source = sheetLines.length > 1
    ? sheetLines
    : productFabric && sheetLines.length === 1 && productFabric.toLowerCase() !== sheetSort.toLowerCase()
      ? [productLine]
      : sheetLines.length
        ? sheetLines
        : productFabric
          ? [productLine]
          : [];

  return source.flatMap((line) => {
    const sort = cellText(excelCell(line, 'Sort No') ?? excelCell(line, 'Fabric Sort No'));
    if (!sort) return [];
    const fabricCatalogId = fabrics[sort.toLowerCase()];
    if (!sort) return [];
    if (!fabricCatalogId) {
      errors.push(`${materialCode}: Fabric Sort No "${sort}" is not in the fabric master`);
      return [];
    }
    const piecesPerMeter = Number(cellText(excelCell(line, 'Pcs per meter')));
    if (!Number.isFinite(piecesPerMeter) || piecesPerMeter <= 0) {
      errors.push(`${materialCode}: Pcs per meter is required for fabric ${sort}`);
      return [];
    }
    const fabric = masters.fabrics.find((f) => f.id === fabricCatalogId);
    const unitCostRaw = cellText(excelCell(line, 'Unit Cost'));
    return [{
      fabricCatalogId,
      fabricName: fabric?.name || sort,
      piecesPerMeter,
      quantity: Number((1 / piecesPerMeter).toFixed(6)),
      sizeLabel: cellText(excelCell(line, 'Size')),
      uom: cellText(excelCell(line, 'UOM')) || 'CM',
      ...(unitCostRaw ? { unitCost: Number(unitCostRaw) || 0 } : {}),
    }];
  });
};

/**
 * Reads packaging lines for one material code from the Packaging sheet.
 * @param materialCode - Item material code
 * @param packagingRows - Packaging sheet rows
 * @param masters - Loaded masters
 * @param errors - Collected errors
 */
export const readPackagingBom = (
  materialCode: string,
  packagingRows: Record<string, unknown>[],
  masters: ItemExcelMasters,
  errors: string[],
) => {
  const materials = nameToId(masters.rawMaterials);
  const code = materialCode.toLowerCase();
  return packagingRows
    .filter((line) => cellText(excelCell(line, 'Material Code')).toLowerCase() === code)
    .flatMap((line) => {
      const material = cellText(excelCell(line, 'Packaging Material'));
      if (!material) return [];
      const rawMaterialId = materials[material.toLowerCase()];
      if (!rawMaterialId) {
        errors.push(`${materialCode}: Packaging Material "${material}" is not in the packaging master`);
        return [];
      }
      const role = cellText(excelCell(line, 'Role')) || 'packing';
      if (!['sewing-thread', 'embroidery-thread', 'packing'].includes(role)) {
        errors.push(`${materialCode}: Role "${role}" must be sewing-thread, embroidery-thread, or packing`);
        return [];
      }
      const quantity = Number(cellText(excelCell(line, 'Quantity')));
      if (!Number.isFinite(quantity) || quantity < 0) {
        errors.push(`${materialCode}: Packaging quantity for "${material}" is invalid`);
        return [];
      }
      return [{
        rawMaterialId,
        materialRole: role,
        quantity,
        unitCost: Number(cellText(excelCell(line, 'Unit Cost'))) || 0,
      }];
    });
};

/**
 * Reads process names for one material code from the Processes sheet.
 * @param materialCode - Item material code
 * @param processRows - Processes sheet rows
 * @param masters - Loaded masters
 * @param errors - Collected errors
 */
export const readProcesses = (
  materialCode: string,
  processRows: Record<string, unknown>[],
  masters: ItemExcelMasters,
  errors: string[],
) => {
  const processes = nameToId(masters.processes);
  const code = materialCode.toLowerCase();
  return processRows
    .filter((line) => cellText(excelCell(line, 'Material Code')).toLowerCase() === code)
    .flatMap((line) => {
      const name = cellText(excelCell(line, 'Process Name'));
      if (!name) return [];
      const processId = processes[name.toLowerCase()];
      if (!processId) {
        errors.push(`${materialCode}: Process "${name}" is not in the process master`);
        return [];
      }
      return [{ processId }];
    });
};
