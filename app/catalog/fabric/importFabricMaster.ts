import { API_BASE_URL } from '@/shared/data/utilities/api';
import {
  normalizeFabricDesign,
  normalizeFabricFinish,
  normalizeFabricWash,
} from '@/shared/constants/handkerchiefCatalog';
import {
  FabricCatalog,
  createFabricCatalog,
  listFabricCatalogs,
  updateFabricCatalog,
} from '@/shared/services/fabricCatalogService';
import {
  fabricColorApi,
  fabricCountApi,
  fabricMeasurementApi,
  fabricQualityApi,
  fabricTypeApi,
  fabricYarnApi,
} from '@/shared/services/fabricLookupService';
import { buildFabricCatalogName } from '@/shared/utils/fabricCatalogName';
import {
  AttributeOptionValue,
  resolveAttributeOptionName,
} from '@/shared/utils/styleCodeFields';

export interface FabricMasterExcelRow {
  ID?: string;
  'Fabric Sort No.'?: string;
  'Fabric Type'?: string;
  Color?: string;
  Colour?: string;
  Quality?: string;
  Yarn?: string;
  Count?: string;
  Construction?: string;
  Weave?: string;
  Design?: string;
  Wash?: string;
  Finish?: string;
  'Stitch Type'?: string;
  'Stitch type'?: string;
  GSM?: string | number;
  'GSM Measurement'?: string;
  /** Legacy weight header — mapped to GSM */
  GLM?: string | number;
  'GLM Measurement'?: string;
  'Finished Width'?: string | number;
  'Finished Width Measurement'?: string;
  Rate?: string | number;
  GST?: string;
  'HSN Code'?: string;
  'Min Quantity in Meter'?: string | number;
  /** Previous export header. Still accepted so older sheets import. */
  'Min Quantity in Kg'?: string | number;
  Status?: string;
  Remarks?: string;
  Remark?: string;
  /** Removed from fabric master — ignored if present on old sheets */
  'Mill Old Fabric Sort No.'?: string;
  'Mill New Fabric Sort No.'?: string;
  millOldFabricSortNo?: string;
  millNewFabricSortNo?: string;
}

/**
 * Reads a cell by exact key, then case-insensitive trimmed match.
 * @param row - Normalized Excel row
 * @param keys - Preferred header names in order
 */
function getRowVal(row: FabricMasterExcelRow, ...keys: string[]): unknown {
  for (const key of keys) {
    const direct = (row as Record<string, unknown>)[key];
    if (direct !== undefined && direct !== null && String(direct).trim() !== '') return direct;
  }
  const entries = Object.entries(row as Record<string, unknown>);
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
function rowStr(row: FabricMasterExcelRow, ...keys: string[]): string {
  const val = getRowVal(row, ...keys);
  return val == null ? '' : String(val).trim();
}

export interface FabricImportResult {
  successCount: number;
  errorCount: number;
  firstError: string;
}

interface NamedLookup {
  id: string;
  name: string;
}

/**
 * Stable hex color so a newly imported color name has a required color code.
 */
function colorCodeFromName(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return `#${(hash & 0xffffff).toString(16).padStart(6, '0')}`;
}

/**
 * Finds a lookup by name, creating it when the sheet names one that is not in the master yet.
 */
async function ensureLookup(
  items: NamedLookup[],
  label: string,
  create: (name: string) => Promise<NamedLookup>
): Promise<string | null> {
  const trimmed = label.trim();
  if (!trimmed) return null;
  const found = items.find((item) => item.name.trim().toLowerCase() === trimmed.toLowerCase());
  if (found) return found.id;
  const created = await create(trimmed);
  items.push(created);
  return created.id;
}

/**
 * Finds a lookup by name. Does not create one.
 */
function findLookupId(items: NamedLookup[], label: string): string | null {
  const trimmed = label.trim();
  if (!trimmed) return null;
  return items.find((item) => item.name.trim().toLowerCase() === trimmed.toLowerCase())?.id || null;
}

/**
 * Parses a non-negative number from an Excel cell.
 */
function parseNumber(value: string | number | undefined, fallback = 0): number {
  if (value === '' || value == null) return fallback;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

/**
 * Maps a stitch-type cell onto an attributes-master option. Blank stays blank.
 */
function normalizeFabricStitchType(value: string, optionValues: AttributeOptionValue[]): string {
  const raw = value.trim();
  if (!raw) return '';
  const resolved = resolveAttributeOptionName(raw, optionValues);
  const matched = optionValues.find((opt) => (opt.name || '').toLowerCase() === resolved.toLowerCase());
  if (!matched?.name) {
    throw new Error(`Invalid Stitch Type: ${raw}`);
  }
  return matched.name;
}

/**
 * Imports fabric master rows.
 * An ID is used only when that catalog already exists. Otherwise the sort number is the match key.
 * Missing type, color, quality, yarn, and count masters are created so the server can build the name.
 */
export async function importFabricMasterRows(
  rows: FabricMasterExcelRow[],
  onProgress: (percent: number) => void
): Promise<FabricImportResult> {
  const [allData, typesData, colorsData, qualitiesData, yarnsData, countsData, measurementsData, attributesRes] =
    await Promise.all([
      listFabricCatalogs({ page: 1, limit: 100000 }),
      fabricTypeApi.list({ page: 1, limit: 1000, status: 'active' }),
      fabricColorApi.list({ page: 1, limit: 1000, status: 'active' }),
      fabricQualityApi.list({ page: 1, limit: 1000, status: 'active' }),
      fabricYarnApi.list({ page: 1, limit: 1000, status: 'active' }),
      fabricCountApi.list({ page: 1, limit: 1000, status: 'active' }),
      fabricMeasurementApi.list({ page: 1, limit: 1000, status: 'active' }),
      fetch(`${API_BASE_URL}/product-attributes?limit=1000`),
    ]);

  const allFabrics = allData.results;
  const types = typesData.results;
  const colors = colorsData.results;
  const qualities = qualitiesData.results;
  const yarns = yarnsData.results;
  const counts = countsData.results;
  const measurements = measurementsData.results;

  let stitchTypeOptions: AttributeOptionValue[] = [];
  if (attributesRes.ok) {
    const attributesData = await attributesRes.json();
    const attributes = attributesData?.results || [];
    stitchTypeOptions = attributes
      .filter((attr: { name?: string }) => (attr?.name || '').toLowerCase() === 'stitch type')
      .flatMap((attr: { optionValues?: AttributeOptionValue[] }) => attr?.optionValues || []);
  } else {
    throw new Error('Failed to load stitch type options');
  }

  let successCount = 0;
  let errorCount = 0;
  let firstError = '';

  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    try {
      const fabricTypeName = rowStr(row, 'Fabric Type');
      const colourName = rowStr(row, 'Color', 'Colour');
      const qualityName = rowStr(row, 'Quality');
      const yarnName = rowStr(row, 'Yarn');
      const countName = rowStr(row, 'Count');

      const generatedName = buildFabricCatalogName({
        fabricTypeName,
        colourName,
        qualityName,
        yarnName,
        countName,
      });
      if (!generatedName) {
        throw new Error('Set at least one of fabric type, color, quality, yarn, or count');
      }

      const fabricSortNo = rowStr(row, 'Fabric Sort No.', 'Fabric Sort No');
      const payload = {
        fabricSortNo,
        fabricType: await ensureLookup(types, fabricTypeName, (name) =>
          fabricTypeApi.create({ name, status: 'active' })
        ),
        color: await ensureLookup(colors, colourName, (name) =>
          fabricColorApi.create({ name, colorCode: colorCodeFromName(name), status: 'active' })
        ),
        quality: await ensureLookup(qualities, qualityName, (name) =>
          fabricQualityApi.create({ name, composition: name, status: 'active' })
        ),
        yarn: await ensureLookup(yarns, yarnName, (name) =>
          fabricYarnApi.create({ name, status: 'active' })
        ),
        count: await ensureLookup(counts, countName, (name) =>
          fabricCountApi.create({ name, status: 'active' })
        ),
        construction: rowStr(row, 'Construction'),
        weave: rowStr(row, 'Weave'),
        design: normalizeFabricDesign(rowStr(row, 'Design')),
        wash: normalizeFabricWash(rowStr(row, 'Wash')),
        finish: normalizeFabricFinish(rowStr(row, 'Finish')),
        stitchType: normalizeFabricStitchType(
          rowStr(row, 'Stitch Type', 'Stitch type'),
          stitchTypeOptions
        ),
        gsm: parseNumber(
          (getRowVal(row, 'GSM', 'GLM') as string | number | undefined)
        ),
        gsmMeasurement: findLookupId(
          measurements,
          rowStr(row, 'GSM Measurement', 'GLM Measurement')
        ),
        finishedWidth: parseNumber(
          getRowVal(row, 'Finished Width') as string | number | undefined
        ),
        finishedWidthMeasurement: findLookupId(
          measurements,
          rowStr(row, 'Finished Width Measurement')
        ),
        rate: parseNumber(getRowVal(row, 'Rate') as string | number | undefined),
        gst: rowStr(row, 'GST'),
        hsnCode: rowStr(row, 'HSN Code'),
        minQuantity: parseNumber(
          getRowVal(row, 'Min Quantity in Meter', 'Min Quantity in Kg') as string | number | undefined
        ),
        status: (rowStr(row, 'Status').toLowerCase() === 'inactive' ? 'inactive' : 'active') as
          | 'active'
          | 'inactive',
        remark: rowStr(row, 'Remarks', 'Remark'),
      };

      const sheetId = rowStr(row, 'ID');
      const byId = sheetId ? allFabrics.find((fabric) => fabric.id === sheetId) : undefined;
      const bySort = fabricSortNo
        ? allFabrics.find(
            (fabric) => (fabric.fabricSortNo || '').trim().toLowerCase() === fabricSortNo.toLowerCase()
          )
        : undefined;
      const byName =
        !sheetId && !fabricSortNo
          ? allFabrics.find((fabric) => fabric.name.trim().toLowerCase() === generatedName.toLowerCase())
          : undefined;
      const fabricId = byId?.id || bySort?.id || byName?.id || '';

      const saved = fabricId
        ? await updateFabricCatalog(fabricId, payload)
        : await createFabricCatalog(payload);
      rememberFabric(allFabrics, saved);
      successCount += 1;
    } catch (error) {
      errorCount += 1;
      if (!firstError) {
        firstError = error instanceof Error ? error.message : 'Import failed';
      }
    }
    onProgress(rows.length ? Math.round(((i + 1) / rows.length) * 100) : 100);
  }

  return { successCount, errorCount, firstError };
}

/**
 * Keeps the in-memory catalog list in sync so later rows match the row just saved.
 */
function rememberFabric(allFabrics: FabricCatalog[], saved: FabricCatalog): void {
  const index = allFabrics.findIndex((fabric) => fabric.id === saved.id);
  if (index >= 0) {
    allFabrics[index] = saved;
    return;
  }
  allFabrics.push(saved);
}
