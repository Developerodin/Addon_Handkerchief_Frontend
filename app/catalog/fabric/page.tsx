"use client"
import React, { useRef } from 'react';
import { toast, Toaster } from 'react-hot-toast';
import * as XLSX from 'xlsx';
import { useCatalogCrud } from '@/shared/hooks/useCatalogCrud';
import { useCatalogListState } from '@/shared/hooks/useCatalogListState';
import CatalogListShell from '@/shared/components/catalog/CatalogListShell';
import { buildCatalogTableColumns, catalogHelpBlock } from '@/shared/components/catalog/catalogListHelpers';
import { UiTableColumn } from '@/shared/components/ui';
import {
  FabricCatalog,
  deleteFabricCatalog,
  getLookupName,
  listFabricCatalogs,
} from '@/shared/services/fabricCatalogService';
import { importFabricMasterRows } from './importFabricMaster';
import {
  buildFabricMasterInstructions,
  buildFabricMasterTemplateRows,
  normalizeFabricMasterRows,
  toFabricMasterExportRow,
} from './fabricMasterExcel';

const excelColWidths = Array.from({ length: 26 }, () => ({ wch: 16 }));

const fabricDataColumns: UiTableColumn<FabricCatalog>[] = [
  { key: 'name', label: 'Name', render: (row) => <span className="font-bold text-gray-900">{row.name}</span> },
  { key: 'fabricSortNo', label: 'Sort No', render: (row) => row.fabricSortNo || '—' },
  { key: 'type', label: 'Type', render: (row) => row.fabricTypeName || getLookupName(row.fabricType) || '—' },
  { key: 'color', label: 'Color', render: (row) => row.colourName || getLookupName(row.color) || '—' },
  { key: 'quality', label: 'Quality', render: (row) => row.qualityName || getLookupName(row.quality) || '—' },
  { key: 'yarn', label: 'Yarn', render: (row) => row.yarnName || getLookupName(row.yarn) || '—' },
  { key: 'count', label: 'Count', render: (row) => row.countName || getLookupName(row.count) || '—' },
  { key: 'design', label: 'Design', render: (row) => row.design || '—' },
  { key: 'wash', label: 'Wash', render: (row) => row.wash || '—' },
  { key: 'finish', label: 'Finish', render: (row) => row.finish || '—' },
  { key: 'stitchType', label: 'Stitch Type', render: (row) => row.stitchType || '—' },
  { key: 'gsm', label: 'GSM', render: (row) => (row.gsm ?? '—') },
  { key: 'rate', label: 'Rate', render: (row) => (row.rate ?? '—') },
];

const FabricMasterPage = () => {
  const { canCreate, canUpdate, canDelete, canImport, guardDelete } = useCatalogCrud('fabric');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const list = useCatalogListState<FabricCatalog>({
    fetchFn: listFabricCatalogs,
    errorMessage: 'Failed to fetch fabric catalogs',
  });
  const handleDelete = async (id: string) => {
    if (!guardDelete()) return;
    if (!window.confirm('Are you sure you want to delete this fabric?')) return;
    try {
      await deleteFabricCatalog(id);
      list.setRows((prev) => prev.filter((f) => f.id !== id));
      list.setSelectedIds((prev) => prev.filter((x) => x !== id));
      toast.success('Fabric deleted successfully');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete fabric');
    }
  };

  const handleDeleteSelected = async () => {
    if (!guardDelete() || list.selectedIds.length === 0) return;
    if (!window.confirm(`Are you sure you want to delete ${list.selectedIds.length} selected fabric(s)?`)) return;
    try {
      let hasError = false;
      const results = await Promise.all(
        list.selectedIds.map(async (id) => {
          try {
            await deleteFabricCatalog(id);
            return id;
          } catch {
            hasError = true;
            return null;
          }
        })
      );
      const successful = results.filter((id): id is string => id !== null);
      list.setRows((prev) => prev.filter((f) => !successful.includes(f.id)));
      list.clearSelection();
      if (hasError) toast.error('Some fabrics could not be deleted');
      else toast.success('Selected fabrics deleted successfully');
    } catch {
      toast.error('Failed to delete some fabrics');
    }
  };

  const handleExportTemplate = () => {
    try {
      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.json_to_sheet(buildFabricMasterTemplateRows());
      ws['!cols'] = excelColWidths;
      XLSX.utils.book_append_sheet(wb, ws, 'Fabric Master');
      const wsInstructions = XLSX.utils.json_to_sheet(buildFabricMasterInstructions());
      XLSX.utils.book_append_sheet(wb, wsInstructions, 'Instructions');
      XLSX.writeFile(wb, 'fabric_master_import_template.xlsx');
      toast.success('Template downloaded successfully');
    } catch (err) {
      console.error('Error creating template:', err);
      toast.error('Failed to download template');
    }
  };

  const handleExport = async () => {
    try {
      const data = await listFabricCatalogs({ page: 1, limit: 100000 });
      const exportData = data.results.map(toFabricMasterExportRow);
      const ws = XLSX.utils.json_to_sheet(exportData);
      ws['!cols'] = excelColWidths;
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Fabric Master');
      XLSX.writeFile(wb, `fabric_master_${new Date().toISOString().split('T')[0]}.xlsx`);
      toast.success('Fabric master exported successfully');
    } catch (err) {
      console.error('Error exporting fabric master:', err);
      toast.error('Failed to export fabric master');
    }
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    list.setImportProgress(0);
    const loadingToast = toast.loading('Importing fabric master...');
    try {
      const reader = new FileReader();
      reader.onload = async (ev) => {
        try {
          const workbook = XLSX.read(ev.target?.result, { type: 'array' });
          // Prefer the Fabric Master sheet; skip Instructions if present
          const sheetName =
            workbook.SheetNames.find((name) => name.toLowerCase().includes('fabric')) ||
            workbook.SheetNames[0];
          const worksheet = workbook.Sheets[sheetName];
          const rawRows = XLSX.utils.sheet_to_json(worksheet) as Record<string, unknown>[];
          const jsonData = normalizeFabricMasterRows(rawRows);
          if (jsonData.length === 0) {
            list.setImportProgress(null);
            toast.error('No rows found in the Excel file', { id: loadingToast });
            return;
          }
          const { successCount, errorCount, firstError } = await importFabricMasterRows(jsonData, (percent) => {
            list.setImportProgress(percent);
          });

          if (fileInputRef.current) fileInputRef.current.value = '';
          list.setImportProgress(null);
          toast.dismiss(loadingToast);
          if (successCount > 0) toast.success(`Successfully imported/updated ${successCount} fabrics`);
          if (errorCount > 0) {
            toast.error(
              firstError
                ? `Failed to import/update ${errorCount} fabrics. ${firstError}`
                : `Failed to import/update ${errorCount} fabrics`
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
      toast.error('Failed to import fabric master', { id: loadingToast });
    }
  };

  const columns = buildCatalogTableColumns<FabricCatalog>({
    dataColumns: fabricDataColumns,
    segment: 'fabric',
    basePath: '/catalog/fabric',
    canUpdate,
    canDelete,
    onDelete: handleDelete,
  });

  return (
    <>
      <Toaster position="top-right" />
      <CatalogListShell
        seoTitle="Fabric master"
        title="Fabric master"
        count={list.totalResults}
        searchQuery={list.searchQuery}
        onSearchChange={list.setSearchQuery}
        itemsPerPage={list.itemsPerPage}
        onItemsPerPageChange={(value) => {
          list.setItemsPerPage(value);
          list.setCurrentPage(1);
        }}
        helpContent={catalogHelpBlock(
          'Fabric Master Management',
          'Manage handkerchief fabric catalog — sort number, type, color, quality, yarn, count, design, wash, finish, stitch type, GSM, finished width, rate, HSN/GST, and remarks. Mill Old/New belong on Fabric Suppliers.',
          [
            'Search, paginate, and export fabrics',
            'Import via Excel. Leave Name off the sheet — the server builds it from type, color, quality, yarn, and count',
            'Add, edit, or delete fabric records',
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
        addHref="/catalog/fabric/add"
        addLabel="Add Fabric"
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
        emptyIcon="ri-shirt-line"
        emptyAddLabel="Add First Fabric"
      />
    </>
  );
};

export default FabricMasterPage;
