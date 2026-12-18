import * as XLSX from 'xlsx';
import { PRODUCTION_STOCK_TYPE_OPTIONS, STOCK_TYPE_OPTIONS } from '@/shared/constants/handkerchiefCatalog';
import {
  ProductionRack,
  createProductionRack,
  listProductionRacks,
  updateProductionRack,
} from '@/shared/services/phase3CatalogService';

export interface ProductionRackExcelRow {
  ID?: string;
  Code?: string;
  Name?: string;
  Floor?: string;
  Zone?: string;
  'Stock Type'?: string;
  Barcode?: string;
  Status?: string;
}

const excelColWidths = [
  { wch: 24 },
  { wch: 14 },
  { wch: 22 },
  { wch: 10 },
  { wch: 16 },
  { wch: 16 },
  { wch: 10 },
];

/**
 * Human label for a stock type value.
 */
export function stockTypeLabel(value?: string): string {
  return (
    PRODUCTION_STOCK_TYPE_OPTIONS.find((o) => o.value === value)?.label ||
    STOCK_TYPE_OPTIONS.find((o) => o.value === value)?.label ||
    value ||
    '—'
  );
}

/**
 * Parses Excel stock type cell to API value.
 */
export function parseStockType(raw: string): ProductionRack['stockType'] | undefined {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed || trimmed === 'fabric') return undefined;
  const byValue = PRODUCTION_STOCK_TYPE_OPTIONS.find((o) => o.value.toLowerCase() === trimmed);
  if (byValue) return byValue.value as ProductionRack['stockType'];
  const byLabel = PRODUCTION_STOCK_TYPE_OPTIONS.find((o) => o.label.toLowerCase() === trimmed);
  if (byLabel) return byLabel.value as ProductionRack['stockType'];
  return undefined;
}

/**
 * Maps a rack row for Excel export.
 */
export function toExportRow(rack: ProductionRack) {
  return {
    ID: rack.id,
    Code: rack.code || '',
    Floor: rack.floor || '',
    Zone: rack.zone || '',
    'Stock Type': stockTypeLabel(rack.stockType),
    Barcode: rack.barcode || '',
    Status: rack.status,
  };
}

/**
 * Downloads the production-rack import template.
 */
export function downloadProductionRackTemplate(): void {
  const sampleData = [
    {
      Code: 'ST-VTC-01-001',
      Floor: 'vertical-cut',
      Zone: '01',
      'Stock Type': 'Pieces',
      Barcode: 'ST-VTC-01-001',
      Status: 'active',
    },
    {
      Code: 'ST-SEL-01-001',
      Floor: 'selvage',
      Zone: '01',
      'Stock Type': 'Pieces',
      Barcode: 'ST-SEL-01-001',
      Status: 'active',
    },
  ];
  const ws = XLSX.utils.json_to_sheet(sampleData);
  ws['!cols'] = excelColWidths;
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Storage Rack Template');
  XLSX.writeFile(wb, 'storage_rack_import_template.xlsx');
}

/**
 * Exports all production racks to Excel.
 */
export async function exportProductionRacks(): Promise<void> {
  const data = await listProductionRacks({ page: 1, limit: 100000 });
  const exportData = data.results.map(toExportRow);
  const ws = XLSX.utils.json_to_sheet(exportData);
  ws['!cols'] = excelColWidths;
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Storage Racks');
  XLSX.writeFile(wb, `storage_racks_${new Date().toISOString().split('T')[0]}.xlsx`);
}

type ImportProgress = {
  setProgress: (pct: number | null) => void;
  onDone: () => void;
};

/**
 * Imports/upserts production racks from an Excel ArrayBuffer.
 */
export async function importProductionRacksFromBuffer(
  buffer: ArrayBuffer,
  { setProgress, onDone }: ImportProgress,
): Promise<{ successCount: number; errorCount: number }> {
  const workbook = XLSX.read(buffer, { type: 'array' });
  const worksheet = workbook.Sheets[workbook.SheetNames[0]];
  const jsonData = XLSX.utils.sheet_to_json(worksheet) as ProductionRackExcelRow[];
  let successCount = 0;
  let errorCount = 0;

  const allData = await listProductionRacks({ page: 1, limit: 100000 });
  const allRacks = allData.results;

  for (let i = 0; i < jsonData.length; i++) {
    const row = jsonData[i];
    try {
      const code = (row.Code || '').toString().trim();
      if (!code) throw new Error('Missing required fields');
      const name = (row.Name || '').toString().trim() || code;

      const payload = {
        code,
        name,
        floor: (row.Floor || '').toString().trim(),
        zone: (row.Zone || '').toString().trim(),
        stockType: parseStockType((row['Stock Type'] || '').toString()),
        barcode: (row.Barcode || '').toString().trim(),
        status: (row.Status?.toString()?.toLowerCase() === 'active' ? 'active' : 'inactive') as
          | 'active'
          | 'inactive',
      };

      let rackId = row.ID?.toString().trim();
      if (!rackId) {
        const found = allRacks.find((r) => r.code.trim().toLowerCase() === code.toLowerCase());
        if (found) rackId = found.id;
      }

      if (rackId) await updateProductionRack(rackId, payload);
      else await createProductionRack(payload);
      successCount++;
    } catch {
      errorCount++;
    }
    setProgress(Math.round(((i + 1) / jsonData.length) * 100));
  }

  setProgress(null);
  onDone();
  return { successCount, errorCount };
}
