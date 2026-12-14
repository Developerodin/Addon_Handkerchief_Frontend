import { FabricCatalog, getLookupName } from '@/shared/services/fabricCatalogService';
import { FabricMasterExcelRow } from './importFabricMaster';

/** Canonical Excel headers for fabric master Template / Import / Export (matches the form). */
export const FABRIC_MASTER_COLUMNS = [
  'ID',
  'Fabric Sort No.',
  'Fabric Type',
  'Color',
  'Quality',
  'Yarn',
  'Count',
  'Construction',
  'Weave',
  'Design',
  'Wash',
  'Finish',
  'Stitch Type',
  'GSM',
  'GSM Measurement',
  'Finished Width',
  'Finished Width Measurement',
  'Rate',
  'GST',
  'HSN Code',
  'Min Quantity in Meter',
  'Status',
  'Remarks',
] as const;

/**
 * Builds one export/template row from a fabric catalog document.
 * Mill Old / Mill New live on fabric suppliers — never on this sheet.
 */
export function toFabricMasterExportRow(fabric: FabricCatalog): Record<string, string | number> {
  const values: Record<(typeof FABRIC_MASTER_COLUMNS)[number], string | number> = {
    ID: fabric.id,
    'Fabric Sort No.': fabric.fabricSortNo || '',
    'Fabric Type': fabric.fabricTypeName || getLookupName(fabric.fabricType),
    Color: fabric.colourName || getLookupName(fabric.color),
    Quality: fabric.qualityName || getLookupName(fabric.quality),
    Yarn: fabric.yarnName || getLookupName(fabric.yarn),
    Count: fabric.countName || getLookupName(fabric.count),
    Construction: fabric.construction || '',
    Weave: fabric.weave || '',
    Design: fabric.design || '',
    Wash: fabric.wash || '',
    Finish: fabric.finish || '',
    'Stitch Type': fabric.stitchType || '',
    GSM: fabric.gsm ?? '',
    'GSM Measurement': fabric.gsmMeasurementName || getLookupName(fabric.gsmMeasurement),
    'Finished Width': fabric.finishedWidth ?? '',
    'Finished Width Measurement':
      fabric.finishedWidthMeasurementName || getLookupName(fabric.finishedWidthMeasurement),
    Rate: fabric.rate ?? '',
    GST: fabric.gst || '',
    'HSN Code': fabric.hsnCode || '',
    'Min Quantity in Meter': fabric.minQuantity ?? '',
    Status: fabric.status || 'active',
    Remarks: fabric.remark || '',
  };
  const ordered: Record<string, string | number> = {};
  FABRIC_MASTER_COLUMNS.forEach((col) => {
    ordered[col] = values[col];
  });
  return ordered;
}

/**
 * Sample rows for the downloadable import template.
 */
export function buildFabricMasterTemplateRows(): Record<string, string | number>[] {
  return [
    {
      ID: '',
      'Fabric Sort No.': 'FC-VOILE-01',
      'Fabric Type': 'Voile',
      Color: 'White',
      Quality: 'Premium',
      Yarn: "60's",
      Count: '60COMPX60COMP',
      Construction: '92x80',
      Weave: 'Plain',
      Design: 'Plain',
      Wash: 'Yes',
      Finish: 'NA',
      'Stitch Type': 'Hem 1',
      GSM: 60,
      'GSM Measurement': 'GSM',
      'Finished Width': 44,
      'Finished Width Measurement': 'Inch',
      Rate: 85,
      GST: '5',
      'HSN Code': '52082100',
      'Min Quantity in Meter': 50,
      Status: 'active',
      Remarks: 'Handkerchief base fabric',
    },
  ];
}

/**
 * Instruction rows for the Template workbook.
 */
export function buildFabricMasterInstructions(): Array<Record<string, string>> {
  return [
    { Instructions: 'How to use this fabric master template:' },
    { Instructions: '1. Do not put Name on the sheet — the server builds it from Fabric Type, Color, Quality, Yarn, and Count.' },
    { Instructions: '2. Required: at least one of Fabric Type, Color, Quality, Yarn, or Count (so a name can be generated).' },
    { Instructions: '3. Optional: Fabric Sort No., Construction, Weave, Design, Wash, Finish, Stitch Type, GSM fields, Finished Width fields, Rate, GST, HSN Code, Min Quantity in Meter, Status, Remarks.' },
    { Instructions: '4. ID: leave empty to create; include ID (from Export) to update. Sort No. also matches existing rows when ID is blank.' },
    { Instructions: '5. Design: Plain | Print (or blank). Wash: Yes | No (or blank). Finish: NA | N9 | Silverdor | Anti Micobacterial (or blank).' },
    { Instructions: '6. Stitch Type: must match an option from the Attributes master named "Stitch type" (or leave blank).' },
    { Instructions: '7. GSM Measurement must be a weight unit from Fabric Measurement; Finished Width Measurement must be a length unit.' },
    { Instructions: '8. Min Quantity is in meters (legacy "Min Quantity in Kg" column is still accepted and mapped to meters).' },
    { Instructions: '9. Mill Old / Mill New are NOT fabric master fields — set them on Fabric Suppliers fabric details.' },
    { Instructions: '10. Lookup names (Type, Color, Quality, Yarn, Count) are created automatically if missing.' },
  ];
}

/**
 * Trims Excel header keys so " Color " / "Remarks " still match.
 * @param rows - Raw sheet_to_json rows
 */
export function normalizeFabricMasterRows(rows: Record<string, unknown>[]): FabricMasterExcelRow[] {
  return rows.map((row) => {
    const normalized: Record<string, unknown> = {};
    Object.keys(row).forEach((key) => {
      const trimmed = typeof key === 'string' ? key.trim() : key;
      if (trimmed) normalized[trimmed] = row[key];
    });
    return normalized as FabricMasterExcelRow;
  });
}
