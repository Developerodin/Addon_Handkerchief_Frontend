import {
  FabricSupplier,
  parseTearWeightKg,
} from '@/shared/services/fabricSupplierService';

/** Canonical Excel headers for supplier Template / Import / Export. */
export const FABRIC_SUPPLIER_COLUMNS = [
  'ID',
  'Name',
  'Contact Person',
  'Contact Number',
  'Email',
  'Address',
  'City',
  'State',
  'Pincode',
  'Country',
  'GSTIN',
  'Payment Terms',
  'Fabric Mill',
  'Tear Weight (kg)',
  'Bank Name',
  'Account Holder',
  'Account Number',
  'IFSC',
  'Status',
] as const;

/**
 * Builds one export row from a fabric supplier.
 */
export function toFabricSupplierExportRow(supplier: FabricSupplier): Record<string, string | number> {
  const values: Record<(typeof FABRIC_SUPPLIER_COLUMNS)[number], string | number> = {
    ID: supplier.id,
    Name: supplier.name,
    'Contact Person': supplier.contactPerson,
    'Contact Number': supplier.contactNumber || '',
    Email: supplier.email || '',
    Address: supplier.address,
    City: supplier.city || '',
    State: supplier.state || '',
    Pincode: supplier.pincode || '',
    Country: supplier.country || 'India',
    GSTIN: supplier.gstin || '',
    'Payment Terms': supplier.paymentTerms || '',
    'Fabric Mill': supplier.fabricMill || '',
    'Tear Weight (kg)': supplier.tearWeight == null ? '' : supplier.tearWeight,
    'Bank Name': supplier.bankDetails?.bankName || '',
    'Account Holder': supplier.bankDetails?.accountHolder || '',
    'Account Number': supplier.bankDetails?.accountNumber || '',
    IFSC: supplier.bankDetails?.ifsc || '',
    Status: supplier.status || 'active',
  };
  const ordered: Record<string, string | number> = {};
  FABRIC_SUPPLIER_COLUMNS.forEach((col) => {
    ordered[col] = values[col];
  });
  return ordered;
}

/**
 * Sample supplier rows for the downloadable template.
 */
export function buildFabricSupplierTemplateRows(): Record<string, string | number>[] {
  return [
    {
      ID: '',
      Name: 'Surat Weave Mills',
      'Contact Person': 'Ravi Patel',
      'Contact Number': '9876543210',
      Email: 'ravi@suratweave.com',
      Address: '12 Textile Market, Ring Road',
      City: 'Surat',
      State: 'Gujarat',
      Pincode: '395002',
      Country: 'India',
      GSTIN: '24AABCU9603R1ZM',
      'Payment Terms': 'Net 30',
      'Fabric Mill': 'Surat Weave Mills',
      'Tear Weight (kg)': 0.5,
      'Bank Name': 'HDFC Bank',
      'Account Holder': 'Surat Weave Mills',
      'Account Number': '50100123456789',
      IFSC: 'HDFC0001234',
      Status: 'active',
    },
  ];
}

/**
 * Instruction rows for the supplier template workbook.
 */
export function buildFabricSupplierInstructions(): Array<Record<string, string>> {
  return [
    { Instructions: 'How to use this fabric supplier template:' },
    { Instructions: '1. Required: Name, Contact Person, Address.' },
    { Instructions: '2. Optional: Contact Number, Email, City, State, Pincode, Country, GSTIN, Payment Terms, Fabric Mill, Tear Weight (kg), bank fields, Status.' },
    { Instructions: '3. ID: leave empty to create; include ID (from Export) or match by Name to update.' },
    { Instructions: '4. Tear Weight is kilograms (e.g. 0.5 or 1). Leave blank if unknown.' },
    { Instructions: '5. Status: active | inactive (blank defaults to active).' },
    { Instructions: '6. Fabric Details (linked fabrics + Mill Old/New) are imported on the supplier Add/Edit form — use Fabric Details Template there, not this sheet.' },
  ];
}

/**
 * Trims Excel header keys.
 * @param rows - Raw sheet_to_json rows
 */
export function normalizeExcelRows<T extends Record<string, unknown>>(rows: T[]): T[] {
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
export function getExcelCell(row: Record<string, unknown>, ...keys: string[]): unknown {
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
export function excelStr(row: Record<string, unknown>, ...keys: string[]): string {
  const val = getExcelCell(row, ...keys);
  return val == null ? '' : String(val).trim();
}

/**
 * Parses tear weight from an Excel cell. Blank → null. Invalid → throws.
 */
export function parseImportedTearWeight(value: unknown): number | null {
  if (value == null || value === '') return null;
  const cleaned = String(value).replace(/kg/gi, '').trim();
  const weight = parseTearWeightKg(cleaned);
  if (weight === false) throw new Error('Invalid tear weight');
  return weight;
}
