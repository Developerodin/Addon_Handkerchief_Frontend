import axios from 'axios';
import { API_BASE_URL } from '@/shared/data/utilities/api';
import fabricCatalogService from '@/shared/services/fabricCatalogService';
import { rawMaterialService } from '@/shared/services/rawMaterialService';
import { styleCodeService } from '@/shared/services/styleCodeService';
import { uniqueValues, type ExcelDropdown } from './itemExcelDropdowns';

export const PRODUCTION_TYPE_OPTIONS = ['normal', 'embroidery', 'sticker'];
export const PIECES_PER_CUT_OPTIONS = ['3', '4'];
export const SIZE_OPTIONS = ['47*47', '45*45', '40*40', '32*32'];
export const UOM_OPTIONS = ['CM', 'MM', 'INCH'];
export const PACKAGING_ROLE_OPTIONS = ['sewing-thread', 'embroidery-thread', 'packing'];
export const GST_OPTIONS = ['0', '5', '12', '18', '28'];

export interface ExcelMasterOption {
  id: string;
  name: string;
  sortNo?: number | null;
}

export interface ExcelAttributeOption {
  name: string;
  values: string[];
}

export interface ItemExcelMasters {
  categories: ExcelMasterOption[];
  fabrics: ExcelMasterOption[];
  styles: ExcelMasterOption[];
  processes: ExcelMasterOption[];
  rawMaterials: ExcelMasterOption[];
  attributes: ExcelAttributeOption[];
  materialCodes: string[];
}

/**
 * Reads an id from a master document.
 * @param doc - API document
 */
const docId = (doc: any): string => String(doc?.id || doc?._id || '').trim();

/**
 * Loads every page of a list endpoint.
 * @param load - Page loader
 */
const loadAll = async (load: (page: number) => Promise<{ results?: any[]; totalPages?: number }>): Promise<any[]> => {
  const all: any[] = [];
  let page = 1;
  let totalPages = 1;
  do {
    const data = await load(page);
    all.push(...(data.results || []));
    totalPages = data.totalPages || 1;
    page += 1;
  } while (page <= totalPages);
  return all;
};

/**
 * Loads the masters used by item Excel dropdowns.
 * @param includeMaterialCodes - When true, also load existing material codes
 */
export const loadItemExcelMasters = async (includeMaterialCodes = true): Promise<ItemExcelMasters> => {
  const [categories, fabrics, styles, processes, rawMaterials, attributes, products] = await Promise.all([
    loadAll(async (page) => (await axios.get(`${API_BASE_URL}/categories?page=${page}&limit=1000`)).data),
    loadAll(async (page) => fabricCatalogService.getFabricCatalogs({ page, limit: 1000 })),
    loadAll(async (page) => styleCodeService.list({ page, limit: 1000, sortBy: 'sortNo:asc,styleCode:asc' }) as Promise<any>),
    loadAll(async (page) => (await axios.get(`${API_BASE_URL}/processes?page=${page}&limit=1000`)).data),
    loadAll(async (page) => rawMaterialService.listPaginated({ page, limit: 1000 })),
    loadAll(async (page) => (await axios.get(`${API_BASE_URL}/product-attributes?page=${page}&limit=1000`)).data),
    includeMaterialCodes
      ? loadAll(async (page) => (await axios.get(`${API_BASE_URL}/products?page=${page}&limit=1000`)).data)
      : Promise.resolve([]),
  ]);

  return {
    categories: categories
      .map((c) => ({ id: docId(c), name: String(c.name || '').trim() }))
      .filter((c) => c.id && c.name),
    fabrics: fabrics
      .map((f) => ({ id: docId(f), name: String(f.fabricSortNo || '').trim() }))
      .filter((f) => f.id && f.name)
      .sort((a, b) => a.name.localeCompare(b.name)),
    styles: styles
      .map((s) => ({ id: docId(s), name: String(s.styleCode || '').trim(), sortNo: s.sortNo ?? 1 }))
      .filter((s) => s.id && s.name),
    processes: processes
      .map((p) => ({ id: docId(p), name: String(p.name || '').trim() }))
      .filter((p) => p.id && p.name),
    rawMaterials: rawMaterials
      .map((m) => ({ id: docId(m), name: String(m.name || '').trim() }))
      .filter((m) => m.id && m.name),
    attributes: attributes
      .filter((a) => {
        const name = String(a.name || '').trim().toLowerCase();
        return name && !['brand', 'pack', 'material code'].includes(name);
      })
      .map((a) => ({
        name: String(a.name).trim(),
        values: uniqueValues((a.optionValues || []).map((o: any) => o.name ?? o.value)),
      })),
    materialCodes: uniqueValues(products.map((p) => p.materialCode)),
  };
};

/**
 * Dropdown columns for the Products sheet.
 * @param masters - Loaded masters
 */
export const productSheetDropdowns = (masters: ItemExcelMasters): ExcelDropdown[] => [
  { header: 'Category', values: masters.categories.map((c) => c.name) },
  { header: 'Production Type', values: PRODUCTION_TYPE_OPTIONS },
  { header: 'Pieces per Cut', values: PIECES_PER_CUT_OPTIONS },
  { header: 'GST', values: GST_OPTIONS, allowOther: true },
  { header: 'Fabric Sort No', values: masters.fabrics.map((f) => f.name) },
  { header: 'Size', values: SIZE_OPTIONS, allowOther: true },
  { header: 'UOM', values: UOM_OPTIONS, allowOther: true },
  ...masters.attributes.map((a) => ({ header: a.name, values: a.values })),
  ...Array.from({ length: 30 }, (_, i) => ({
    header: `Style Code ${i + 1}`,
    values: masters.styles.map((s) => s.name),
  })),
];

/**
 * Dropdown columns for the BOM sheet.
 * @param masters - Loaded masters
 */
export const bomSheetDropdowns = (masters: ItemExcelMasters): ExcelDropdown[] => [
  { header: 'Material Code', values: masters.materialCodes },
  { header: 'Sort No', values: masters.fabrics.map((f) => f.name) },
  { header: 'Size', values: SIZE_OPTIONS, allowOther: true },
  { header: 'UOM', values: UOM_OPTIONS, allowOther: true },
];

/**
 * Dropdown columns for the Packaging sheet.
 * @param masters - Loaded masters
 */
export const packagingSheetDropdowns = (masters: ItemExcelMasters): ExcelDropdown[] => [
  { header: 'Material Code', values: masters.materialCodes },
  { header: 'Packaging Material', values: masters.rawMaterials.map((m) => m.name) },
  { header: 'Role', values: PACKAGING_ROLE_OPTIONS },
];

/**
 * Dropdown columns for the Processes sheet.
 * @param masters - Loaded masters
 */
export const processSheetDropdowns = (masters: ItemExcelMasters): ExcelDropdown[] => [
  { header: 'Material Code', values: masters.materialCodes },
  { header: 'Process Name', values: masters.processes.map((p) => p.name) },
];

/**
 * Dropdown columns for the Attributes sheet.
 * @param masters - Loaded masters
 */
export const attributeSheetDropdowns = (masters: ItemExcelMasters): ExcelDropdown[] => [
  { header: 'Material Code', values: masters.materialCodes },
  { header: 'Attribute Name', values: masters.attributes.map((a) => a.name) },
  { header: 'Attribute Value', values: masters.attributes.flatMap((a) => a.values) },
];

/**
 * Dropdown columns for the Style Codes sheet.
 * @param masters - Loaded masters
 */
export const styleSheetDropdowns = (masters: ItemExcelMasters): ExcelDropdown[] => [
  { header: 'Material Code', values: masters.materialCodes },
  { header: 'Style Code', values: masters.styles.map((s) => s.name) },
];

/**
 * Builds a case-insensitive lookup from name to id.
 * @param options - Master options
 */
export const nameToId = (options: ExcelMasterOption[]): Record<string, string> => {
  const map: Record<string, string> = {};
  options.forEach((option) => {
    map[option.name.toLowerCase()] = option.id;
    map[option.id.toLowerCase()] = option.id;
  });
  return map;
};
