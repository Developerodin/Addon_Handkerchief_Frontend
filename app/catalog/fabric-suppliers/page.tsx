"use client";

import React, { useRef } from 'react';
import { toast, Toaster } from 'react-hot-toast';
import * as XLSX from 'xlsx';
import { useCatalogCrud } from '@/shared/hooks/useCatalogCrud';
import { useCatalogListState } from '@/shared/hooks/useCatalogListState';
import CatalogListShell from '@/shared/components/catalog/CatalogListShell';
import { buildCatalogTableColumns, catalogHelpBlock } from '@/shared/components/catalog/catalogListHelpers';
import { UiTableColumn } from '@/shared/components/ui';
import {
  FabricSupplier,
  createFabricSupplier,
  deleteFabricSupplier,
  listFabricSuppliers,
  updateFabricSupplier,
} from '@/shared/services/fabricSupplierService';
import {
  buildFabricSupplierInstructions,
  buildFabricSupplierTemplateRows,
  excelStr,
  normalizeExcelRows,
  parseImportedTearWeight,
  toFabricSupplierExportRow,
} from './fabricSupplierExcel';

const excelColWidths = [
  { wch: 24 }, { wch: 22 }, { wch: 18 }, { wch: 14 },
  { wch: 22 }, { wch: 28 }, { wch: 14 }, { wch: 14 }, { wch: 10 },
  { wch: 12 }, { wch: 16 }, { wch: 16 }, { wch: 16 }, { wch: 14 },
  { wch: 18 }, { wch: 18 }, { wch: 16 }, { wch: 12 }, { wch: 10 },
];

const dataColumns: UiTableColumn<FabricSupplier>[] = [
  { key: 'name', label: 'Name', render: (row) => <span className="font-bold text-gray-900">{row.name}</span> },
  { key: 'contactPerson', label: 'Contact Person', render: (row) => row.contactPerson },
  { key: 'city', label: 'City', render: (row) => row.city || '—' },
  { key: 'gstin', label: 'GSTIN', render: (row) => row.gstin || '—' },
  {
    key: 'tearWeight',
    label: 'Tear Weight',
    render: (row) => (row.tearWeight == null ? '—' : `${row.tearWeight} kg`),
  },
];

/**
 * Flattens supplier fabric-detail rows for the Export workbook's second sheet.
 */
function toFabricDetailsExportSheet(suppliers: FabricSupplier[]): Record<string, string>[] {
  const rows: Record<string, string>[] = [];
  suppliers.forEach((supplier) => {
    (supplier.fabricDetails || []).forEach((detail) => {
      rows.push({
        'Supplier ID': supplier.id,
        'Supplier Name': supplier.name,
        'Fabric Catalog ID': detail.fabricCatalogId || '',
        'Fabric Sort No.': detail.fabricSortNo || '',
        'Fabric Name': detail.fabricName || '',
        'Mill Old': detail.millOldFabricSortNo || '',
        'Mill New': detail.millNewFabricSortNo || '',
        Type: detail.fabricTypeName || '',
        Color: detail.colourName || '',
      });
    });
  });
  return rows;
}

export default function FabricSuppliersPage() {
  const { canCreate, canUpdate, canDelete, canImport, guardDelete } = useCatalogCrud('fabric-suppliers');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const list = useCatalogListState<FabricSupplier>({
    fetchFn: listFabricSuppliers,
    errorMessage: 'Failed to fetch fabric suppliers',
  });

  const handleDelete = async (id: string) => {
    if (!guardDelete()) return;
    if (!window.confirm('Are you sure you want to delete this fabric supplier?')) return;
    try {
      await deleteFabricSupplier(id);
      list.setRows((prev) => prev.filter((s) => s.id !== id));
      list.setSelectedIds((prev) => prev.filter((x) => x !== id));
      toast.success('Fabric supplier deleted successfully');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete fabric supplier');
    }
  };

  const handleDeleteSelected = async () => {
    if (!guardDelete() || list.selectedIds.length === 0) return;
    if (!window.confirm(`Are you sure you want to delete ${list.selectedIds.length} selected supplier(s)?`)) return;
    try {
      let hasError = false;
      const results = await Promise.all(
        list.selectedIds.map(async (id) => {
          try {
            await deleteFabricSupplier(id);
            return id;
          } catch {
            hasError = true;
            return null;
          }
        })
      );
      const successful = results.filter((id): id is string => id !== null);
      list.setRows((prev) => prev.filter((s) => !successful.includes(s.id)));
      list.clearSelection();
      if (hasError) toast.error('Some fabric suppliers could not be deleted');
      else toast.success('Selected fabric suppliers deleted successfully');
    } catch {
      toast.error('Failed to delete some fabric suppliers');
    }
  };

  const handleExportTemplate = () => {
    try {
      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.json_to_sheet(buildFabricSupplierTemplateRows());
      ws['!cols'] = excelColWidths;
      XLSX.utils.book_append_sheet(wb, ws, 'Fabric Suppliers');
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(buildFabricSupplierInstructions()),
        'Instructions'
      );
      XLSX.writeFile(wb, 'fabric_supplier_import_template.xlsx');
      toast.success('Template downloaded successfully');
    } catch (err) {
      console.error('Error creating template:', err);
      toast.error('Failed to download template');
    }
  };

  const handleExport = async () => {
    try {
      const data = await listFabricSuppliers({ page: 1, limit: 100000 });
      const wb = XLSX.utils.book_new();
      const suppliersWs = XLSX.utils.json_to_sheet(data.results.map(toFabricSupplierExportRow));
      suppliersWs['!cols'] = excelColWidths;
      XLSX.utils.book_append_sheet(wb, suppliersWs, 'Fabric Suppliers');

      const detailsRows = toFabricDetailsExportSheet(data.results);
      if (detailsRows.length > 0) {
        const detailsWs = XLSX.utils.json_to_sheet(detailsRows);
        detailsWs['!cols'] = [
          { wch: 24 }, { wch: 22 }, { wch: 26 }, { wch: 16 }, { wch: 28 },
          { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 14 },
        ];
        XLSX.utils.book_append_sheet(wb, detailsWs, 'Fabric Details');
      }

      XLSX.writeFile(wb, `fabric_suppliers_${new Date().toISOString().split('T')[0]}.xlsx`);
      toast.success('Fabric suppliers exported successfully');
    } catch (err) {
      console.error('Error exporting fabric suppliers:', err);
      toast.error('Failed to export fabric suppliers');
    }
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    list.setImportProgress(0);
    const loadingToast = toast.loading('Importing fabric suppliers...');
    try {
      const reader = new FileReader();
      reader.onload = async (ev) => {
        try {
          const workbook = XLSX.read(ev.target?.result, { type: 'array' });
          const sheetName =
            workbook.SheetNames.find((name) => {
              const lower = name.toLowerCase();
              return lower.includes('supplier') && !lower.includes('detail');
            }) ||
            workbook.SheetNames.find((name) => !name.toLowerCase().includes('instruction')) ||
            workbook.SheetNames[0];
          const worksheet = workbook.Sheets[sheetName];
          const jsonData = normalizeExcelRows(
            XLSX.utils.sheet_to_json(worksheet) as Record<string, unknown>[]
          );
          if (jsonData.length === 0) {
            list.setImportProgress(null);
            toast.error('No rows found in the Excel file', { id: loadingToast });
            return;
          }

          let successCount = 0;
          let errorCount = 0;
          let firstError = '';

          const allData = await listFabricSuppliers({ page: 1, limit: 100000 });
          const allSuppliers = allData.results;

          for (let i = 0; i < jsonData.length; i++) {
            const row = jsonData[i];
            try {
              const name = excelStr(row, 'Name');
              const contactPerson = excelStr(row, 'Contact Person');
              const address = excelStr(row, 'Address');
              if (!name || !contactPerson || !address) {
                throw new Error('Name, Contact Person, and Address are required');
              }

              const statusRaw = excelStr(row, 'Status').toLowerCase();
              const payload = {
                name,
                contactPerson,
                contactNumber: excelStr(row, 'Contact Number'),
                email: excelStr(row, 'Email'),
                address,
                city: excelStr(row, 'City'),
                state: excelStr(row, 'State'),
                pincode: excelStr(row, 'Pincode'),
                country: excelStr(row, 'Country') || 'India',
                gstin: excelStr(row, 'GSTIN'),
                paymentTerms: excelStr(row, 'Payment Terms'),
                fabricMill: excelStr(row, 'Fabric Mill'),
                tearWeight: parseImportedTearWeight(row['Tear Weight (kg)'] ?? row['Tear Weight']),
                bankDetails: {
                  bankName: excelStr(row, 'Bank Name'),
                  accountHolder: excelStr(row, 'Account Holder'),
                  accountNumber: excelStr(row, 'Account Number'),
                  ifsc: excelStr(row, 'IFSC'),
                },
                status: (statusRaw === 'inactive' ? 'inactive' : 'active') as 'active' | 'inactive',
              };

              let supplierId = excelStr(row, 'ID');
              if (!supplierId) {
                const found = allSuppliers.find(
                  (s) => s.name.trim().toLowerCase() === name.toLowerCase()
                );
                if (found) supplierId = found.id;
              }

              if (supplierId) await updateFabricSupplier(supplierId, payload);
              else await createFabricSupplier(payload);
              successCount += 1;
            } catch (err) {
              errorCount += 1;
              if (!firstError) {
                firstError = err instanceof Error ? err.message : 'Import failed';
              }
            }
            list.setImportProgress(Math.round(((i + 1) / jsonData.length) * 100));
          }

          if (fileInputRef.current) fileInputRef.current.value = '';
          list.setImportProgress(null);
          toast.dismiss(loadingToast);
          if (successCount > 0) toast.success(`Successfully imported/updated ${successCount} fabric suppliers`);
          if (errorCount > 0) {
            toast.error(
              firstError
                ? `Failed to import/update ${errorCount} fabric suppliers. ${firstError}`
                : `Failed to import/update ${errorCount} fabric suppliers`
            );
          }
          list.refresh();
        } catch {
          list.setImportProgress(null);
          toast.error('Failed to process import file', { id: loadingToast });
        }
      };
      reader.readAsArrayBuffer(file);
    } catch {
      list.setImportProgress(null);
      toast.error('Failed to import fabric suppliers', { id: loadingToast });
    }
  };

  const columns = buildCatalogTableColumns<FabricSupplier>({
    dataColumns,
    segment: 'fabric-suppliers',
    basePath: '/catalog/fabric-suppliers',
    canUpdate,
    canDelete,
    onDelete: handleDelete,
  });

  return (
    <>
      <Toaster position="top-right" />
      <CatalogListShell
        seoTitle="Fabric Suppliers"
        title="Fabric Suppliers"
        count={list.totalResults}
        searchQuery={list.searchQuery}
        onSearchChange={list.setSearchQuery}
        itemsPerPage={list.itemsPerPage}
        onItemsPerPageChange={(value) => {
          list.setItemsPerPage(value);
          list.setCurrentPage(1);
        }}
        helpContent={catalogHelpBlock(
          'Fabric Suppliers Management',
          'Manage handkerchief fabric suppliers — contact, GST, payment terms, tear weight, bank info. Link fabrics + Mill Old/New on Add/Edit via Fabric Details (bulk Template/Import there).',
          [
            'Search, paginate, and export suppliers (Fabric Details sheet included on Export)',
            'Import supplier header via Excel (upsert by ID or name). Required: Name, Contact Person, Address',
            'On Add/Edit: use Fabric Details Template/Import to bulk-link fabrics and mill codes',
          ]
        )}
        canImport={canImport}
        fileInputRef={fileInputRef}
        onImportClick={() => fileInputRef.current?.click()}
        onImportChange={handleImport}
        importProgress={list.importProgress}
        onExportTemplate={handleExportTemplate}
        onExport={handleExport}
        canCreate={canCreate}
        addHref="/catalog/fabric-suppliers/add"
        addLabel="Add Supplier"
        canDelete={canDelete}
        selectedCount={list.selectedIds.length}
        onBulkDelete={handleDeleteSelected}
        isLoading={list.isLoading}
        error={list.error}
        rows={list.rows}
        columns={columns}
        rowKey={(row) => row.id}
        selectable={
          canDelete
            ? {
                selectedIds: list.selectedIds,
                selectAll: list.selectAll,
                onSelectAll: list.handleSelectAll,
                onSelect: list.handleSelect,
                getRowId: (row) => row.id,
              }
            : undefined
        }
        currentPage={list.currentPage}
        totalPages={list.totalPages}
        totalResults={list.totalResults}
        onPageChange={list.setCurrentPage}
        emptyIcon="ri-truck-line"
        emptyAddLabel="Add First Supplier"
      />
    </>
  );
}
