import * as XLSX from 'xlsx';
import type { ExcelDropdown } from './itemExcelDropdowns';
import {
  bomSheetDropdowns,
  packagingSheetDropdowns,
  processSheetDropdowns,
  productSheetDropdowns,
  type ItemExcelMasters,
} from './itemExcelMasters';

type ProductLike = {
  id: string;
  materialCode?: string;
  bom?: Array<{
    fabricCatalogId?: string | { id?: string; _id?: string; fabricSortNo?: string };
    yarnCatalogId?: string;
    quantity?: number;
    piecesPerMeter?: number;
    sizeLabel?: string;
    uom?: string;
    unitCost?: number;
  }>;
  rawMaterials?: Array<{ rawMaterialId?: unknown; quantity?: number; unitCost?: number; materialRole?: string }>;
  processes?: Array<{ processId?: string; process?: string }>;
};

/**
 * Resolves a referenced document id.
 * @param value - Id string or populated document
 */
const refId = (value: unknown): string => {
  if (value == null || value === '') return '';
  if (typeof value === 'object') {
    const doc = value as { id?: string; _id?: string };
    return String(doc.id || doc._id || '');
  }
  return String(value);
};

/**
 * Appends BOM, Packaging, and Processes sheets for exported items.
 * @param workbook - Workbook
 * @param products - Items being exported
 * @param masters - Loaded masters
 * @param includeBom - Whether this role manages fabric, packaging, and processes
 */
export const appendItemDetailSheets = (
  workbook: XLSX.WorkBook,
  products: ProductLike[],
  masters: ItemExcelMasters,
  includeBom: boolean,
) => {
  if (!includeBom) return;
  const fabricSort = (product: ProductLike, line: NonNullable<ProductLike['bom']>[number]) => {
    const ref = line.fabricCatalogId;
    if (ref && typeof ref === 'object' && ref.fabricSortNo) return ref.fabricSortNo;
    const id = refId(ref) || String(line.yarnCatalogId || '');
    return masters.fabrics.find((f) => f.id === id)?.name || '';
  };

  const bomRows = products.flatMap((product) => {
    const lines = product.bom || [];
    if (!lines.length) {
      return [{ 'Material Code': product.materialCode || '', 'Sort No': '', Size: '', UOM: '', 'Pcs per meter': '', 'Unit Cost': '' }];
    }
    return lines.map((line) => {
      const pcs = line.piecesPerMeter && line.piecesPerMeter > 0
        ? line.piecesPerMeter
        : line.quantity && line.quantity > 0
          ? Number((1 / line.quantity).toFixed(6))
          : '';
      return {
        'Material Code': product.materialCode || '',
        'Sort No': fabricSort(product, line),
        Size: line.sizeLabel || '',
        UOM: line.uom || 'CM',
        'Pcs per meter': pcs,
        'Unit Cost': line.unitCost ?? '',
      };
    });
  });

  const packagingRows = products.flatMap((product) =>
    (product.rawMaterials || []).map((line) => {
      const id = refId(line.rawMaterialId);
      return {
        'Material Code': product.materialCode || '',
        'Packaging Material': masters.rawMaterials.find((m) => m.id === id)?.name || '',
        Role: line.materialRole || 'packing',
        Quantity: line.quantity ?? '',
        'Unit Cost': line.unitCost ?? '',
      };
    }),
  );

  const processRows = products.flatMap((product) =>
    (product.processes || []).map((line) => {
      const id = refId(line.processId || line.process);
      return {
        'Material Code': product.materialCode || '',
        'Process Name': masters.processes.find((p) => p.id === id)?.name || '',
      };
    }),
  );

  const bomSheet = XLSX.utils.json_to_sheet(bomRows.length ? bomRows : [{
    'Material Code': '',
    'Sort No': '',
    Size: '',
    UOM: '',
    'Pcs per meter': '',
    'Unit Cost': '',
  }]);
  const packagingSheet = XLSX.utils.json_to_sheet(packagingRows.length ? packagingRows : [{
    'Material Code': '',
    'Packaging Material': '',
    Role: '',
    Quantity: '',
    'Unit Cost': '',
  }]);
  const processSheet = XLSX.utils.json_to_sheet(processRows.length ? processRows : [{
    'Material Code': '',
    'Process Name': '',
  }]);

  XLSX.utils.book_append_sheet(workbook, bomSheet, 'BOM');
  XLSX.utils.book_append_sheet(workbook, packagingSheet, 'Packaging');
  XLSX.utils.book_append_sheet(workbook, processSheet, 'Processes');
};

/**
 * Dropdowns for the main item workbook.
 * @param masters - Loaded masters
 * @param includeBom - Whether BOM sheets are present
 */
export const itemWorkbookDropdowns = (
  masters: ItemExcelMasters,
  includeBom: boolean,
): Record<string, ExcelDropdown[]> => {
  const dropdowns: Record<string, ExcelDropdown[]> = {
    Products: productSheetDropdowns(masters),
  };
  if (includeBom) {
    // New items are created on this workbook, so Material Code stays free text here.
    const withoutMaterialCode = (rules: ExcelDropdown[]) => rules.filter((rule) => rule.header !== 'Material Code');
    dropdowns.BOM = withoutMaterialCode(bomSheetDropdowns(masters));
    dropdowns.Packaging = withoutMaterialCode(packagingSheetDropdowns(masters));
    dropdowns.Processes = withoutMaterialCode(processSheetDropdowns(masters));
  }
  return dropdowns;
};
