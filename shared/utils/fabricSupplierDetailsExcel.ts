import { FabricCatalog } from '@/shared/services/fabricCatalogService';
import { FabricSupplierFabricDetail } from '@/shared/services/fabricSupplierService';

/**
 * Trims Excel header keys.
 * @param rows - Raw sheet_to_json rows
 */
function normalizeExcelRows<T extends Record<string, unknown>>(rows: T[]): T[] {
  return rows.map((row) => {
    const normalized: Record<string, unknown> = {};
    Object.keys(row).forEach((key) => {
      const trimmed = typeof key === 'string' ? key.trim() : key;
      if (trimmed) normalized[trimmed] = row[key as keyof T];
    });
    return normalized as T;
  });
}

/**
 * Reads a cell by preferred keys (exact then case-insensitive).
 */
function getExcelCell(row: Record<string, unknown>, ...keys: string[]): unknown {
  for (const key of keys) {
    const direct = row[key];
    if (direct !== undefined && direct !== null && String(direct).trim() !== '') return direct;
  }
  const entries = Object.entries(row);
  for (const key of keys) {
    const keyLower = key.toLowerCase();
    const found = entries.find(([k]) => k.trim().toLowerCase() === keyLower);
    if (found && found[1] !== undefined && found[1] !== null && String(found[1]).trim() !== '') {
      return found[1];
    }
  }
  return undefined;
}

/**
 * String cell helper.
 */
function excelStr(row: Record<string, unknown>, ...keys: string[]): string {
  const val = getExcelCell(row, ...keys);
  return val == null ? '' : String(val).trim();
}

/** Columns for Fabric Details bulk Template / Import on the supplier form. */
export const FABRIC_DETAIL_COLUMNS = [
  'Fabric Catalog ID',
  'Fabric Sort No.',
  'Fabric Name',
  'Mill Old',
  'Mill New',
] as const;

/**
 * Sample rows for the Fabric Details import template.
 */
export function buildFabricDetailsTemplateRows(): Record<string, string>[] {
  return [
    {
      'Fabric Catalog ID': '',
      'Fabric Sort No.': 'FC-VOILE-01',
      'Fabric Name': '',
      'Mill Old': 'ALOK-OLD-01',
      'Mill New': 'ALOK-NEW-01',
    },
    {
      'Fabric Catalog ID': '',
      'Fabric Sort No.': 'FC-CAMBRIC-02',
      'Fabric Name': '',
      'Mill Old': '',
      'Mill New': 'ALOK-NEW-02',
    },
  ];
}

/**
 * Instruction rows for Fabric Details template.
 */
export function buildFabricDetailsInstructions(): Array<Record<string, string>> {
  return [
    { Instructions: 'How to bulk-import Fabric Details for a supplier:' },
    { Instructions: '1. Each row links one fabric from Fabric master and optional Mill Old / Mill New codes.' },
    { Instructions: '2. Identify the fabric with Fabric Catalog ID, or Fabric Sort No., or Fabric Name (first match wins: ID → Sort No. → Name).' },
    { Instructions: '3. Mill Old and Mill New are supplier-specific mill sort numbers (optional).' },
    { Instructions: '4. Import merges into the form: existing fabric rows update mill fields; new fabrics are appended. Duplicates in the sheet are skipped.' },
    { Instructions: '5. Fabrics must already exist in Fabric master (active). This sheet does not create catalog fabrics.' },
    { Instructions: '6. Download this template, fill rows, then use Import on the Fabric Details section of Add/Edit Supplier.' },
  ];
}

/**
 * Builds export rows from current form fabric details (for round-trip edit).
 */
export function toFabricDetailsExportRows(
  details: FabricSupplierFabricDetail[]
): Record<string, string>[] {
  return details.map((detail) => ({
    'Fabric Catalog ID': detail.fabricCatalogId || '',
    'Fabric Sort No.': detail.fabricSortNo || '',
    'Fabric Name': detail.fabricName || '',
    'Mill Old': detail.millOldFabricSortNo || '',
    'Mill New': detail.millNewFabricSortNo || '',
  }));
}

/**
 * Resolves a fabric catalog row from Excel identity columns.
 */
function resolveFabric(
  catalogs: FabricCatalog[],
  catalogId: string,
  sortNo: string,
  name: string
): FabricCatalog | null {
  if (catalogId) {
    const byId = catalogs.find((f) => f.id === catalogId);
    if (byId) return byId;
  }
  if (sortNo) {
    const bySort = catalogs.find(
      (f) => (f.fabricSortNo || '').trim().toLowerCase() === sortNo.toLowerCase()
    );
    if (bySort) return bySort;
  }
  if (name) {
    const byName = catalogs.find((f) => f.name.trim().toLowerCase() === name.toLowerCase());
    if (byName) return byName;
  }
  return null;
}

export interface FabricDetailsImportResult {
  details: FabricSupplierFabricDetail[];
  added: number;
  updated: number;
  skipped: number;
  errors: string[];
}

/**
 * Parses an Excel sheet into fabric detail rows and merges with existing form state.
 * @param rawRows - sheet_to_json rows
 * @param catalogs - Active fabric catalog list
 * @param existing - Current form fabric details
 */
export function parseFabricDetailsImport(
  rawRows: Record<string, unknown>[],
  catalogs: FabricCatalog[],
  existing: FabricSupplierFabricDetail[]
): FabricDetailsImportResult {
  const rows = normalizeExcelRows(rawRows);
  const next = existing.map((detail) => ({ ...detail }));
  const seenInSheet = new Set<string>();
  let added = 0;
  let updated = 0;
  let skipped = 0;
  const errors: string[] = [];

  rows.forEach((row, index) => {
    const rowLabel = `Row ${index + 1}`;
    const catalogId = excelStr(row, 'Fabric Catalog ID', 'Fabric ID', 'ID');
    const sortNo = excelStr(row, 'Fabric Sort No.', 'Fabric Sort No', 'Sort No');
    const name = excelStr(row, 'Fabric Name', 'Name');
    const millOld = excelStr(row, 'Mill Old', 'Mill Old Fabric Sort No.');
    const millNew = excelStr(row, 'Mill New', 'Mill New Fabric Sort No.');

    if (!catalogId && !sortNo && !name) {
      // Skip fully blank rows (common trailing empties)
      const hasAny = Object.values(row).some((v) => v != null && String(v).trim() !== '');
      if (!hasAny) return;
      skipped += 1;
      errors.push(`${rowLabel}: set Fabric Catalog ID, Fabric Sort No., or Fabric Name`);
      return;
    }

    const fabric = resolveFabric(catalogs, catalogId, sortNo, name);
    if (!fabric) {
      skipped += 1;
      errors.push(
        `${rowLabel}: fabric not found (${[catalogId, sortNo, name].filter(Boolean).join(' / ')})`
      );
      return;
    }

    if (seenInSheet.has(fabric.id)) {
      skipped += 1;
      errors.push(`${rowLabel}: duplicate fabric in sheet (${fabric.name})`);
      return;
    }
    seenInSheet.add(fabric.id);

    const detail: FabricSupplierFabricDetail = {
      fabricCatalogId: fabric.id,
      fabricName: fabric.name || '',
      fabricSortNo: fabric.fabricSortNo || '',
      millOldFabricSortNo: millOld,
      millNewFabricSortNo: millNew,
      fabricTypeName: fabric.fabricTypeName || '',
      colourName: fabric.colourName || '',
    };

    const existingIndex = next.findIndex((d) => d.fabricCatalogId === fabric.id);
    if (existingIndex >= 0) {
      next[existingIndex] = detail;
      updated += 1;
    } else {
      next.push(detail);
      added += 1;
    }
  });

  return { details: next, added, updated, skipped, errors };
}
