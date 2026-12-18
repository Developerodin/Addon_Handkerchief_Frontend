"use client";

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { toast, Toaster } from 'react-hot-toast';
import { useCatalogCrud } from '@/shared/hooks/useCatalogCrud';
import { useCatalogListState } from '@/shared/hooks/useCatalogListState';
import CatalogListShell from '@/shared/components/catalog/CatalogListShell';
import { buildCatalogTableColumns, catalogHelpBlock } from '@/shared/components/catalog/catalogListHelpers';
import { UiTableColumn } from '@/shared/components/ui';
import {
  PRODUCTION_FLOOR_OPTIONS,
  formatProductionRackCode,
  nextProductionRackStart,
  productionFloorLabel,
} from '@/shared/constants/productionFloors';
import {
  ProductionRack,
  createProductionRack,
  deleteProductionRack,
  getProductionRack,
  listProductionRacks,
  updateProductionRack,
} from '@/shared/services/phase3CatalogService';
import { RackPrintItem } from '@/shared/utils/qzRackPrint';
import { RackPrintSettingsModal } from '@/app/store/racks/RackPrintSettingsModal';
import ProductionRackFormDrawer, {
  ProductionRackCreateValues,
  ProductionRackEditValues,
  ProductionRackFormValues,
} from './ProductionRackFormDrawer';
import {
  downloadProductionRackTemplate,
  exportProductionRacks,
  importProductionRacksFromBuffer,
  stockTypeLabel,
} from './productionRackExcel';
import { productionRackPrintItem } from './productionRackPrint';

/**
 * Type guard for bulk-create drawer payload.
 */
function isCreateValues(values: ProductionRackFormValues): values is ProductionRackCreateValues {
  return 'count' in values;
}

const dataColumns: UiTableColumn<ProductionRack>[] = [
  { key: 'code', label: 'Code', render: (row) => <span className="font-bold text-gray-900">{row.code}</span> },
  { key: 'floor', label: 'Floor', render: (row) => productionFloorLabel(row.floor) || row.floor || '—' },
  { key: 'zone', label: 'Zone', render: (row) => row.zone || '—' },
  { key: 'stockType', label: 'Stock Type', render: (row) => stockTypeLabel(row.stockType) },
];

export default function ProductionRacksPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { canCreate, canUpdate, canDelete, canImport, guardDelete } = useCatalogCrud('production-racks');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [filterFloor, setFilterFloor] = useState('');
  const [printQueue, setPrintQueue] = useState<RackPrintItem[] | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerMode, setDrawerMode] = useState<'create' | 'edit'>('create');
  const [editing, setEditing] = useState<ProductionRack | null>(null);
  const [saving, setSaving] = useState(false);

  const fetchRacks = useCallback(
    async (params: { page: number; limit: number; search: string }) => {
      const data = await listProductionRacks({
        page: params.page,
        limit: params.limit,
        search: params.search,
        ...(filterFloor ? { floor: filterFloor } : {}),
      });
      return {
        results: data.results,
        totalPages: data.totalPages,
        totalResults: data.totalResults,
      };
    },
    [filterFloor],
  );

  const list = useCatalogListState<ProductionRack>({
    fetchFn: fetchRacks,
    errorMessage: 'Failed to fetch production racks',
  });

  useEffect(() => {
    list.setCurrentPage(1);
    list.clearSelection();
  }, [filterFloor]);

  /** Opens drawer from `?drawer=add|edit&id=` deep links. */
  useEffect(() => {
    const drawer = searchParams.get('drawer');
    if (!drawer) return;

    const clearDrawerParams = () => {
      const next = new URLSearchParams(searchParams.toString());
      next.delete('drawer');
      next.delete('id');
      const qs = next.toString();
      router.replace(qs ? `/catalog/production-racks?${qs}` : '/catalog/production-racks');
    };

    if (drawer === 'add' && canCreate) {
      setEditing(null);
      setDrawerMode('create');
      setDrawerOpen(true);
      clearDrawerParams();
      return;
    }

    if (drawer === 'edit' && canUpdate) {
      const id = searchParams.get('id');
      if (!id) {
        clearDrawerParams();
        return;
      }
      const row = list.rows.find((r) => r.id === id);
      if (row) {
        setEditing(row);
        setDrawerMode('edit');
        setDrawerOpen(true);
        clearDrawerParams();
        return;
      }
      void (async () => {
        try {
          const data = await getProductionRack(id);
          setEditing(data);
          setDrawerMode('edit');
          setDrawerOpen(true);
        } catch {
          toast.error('Failed to load production rack');
        } finally {
          clearDrawerParams();
        }
      })();
    }
  }, [searchParams, canCreate, canUpdate, list.rows, router]);

  /**
   * Opens the bulk-create drawer.
   */
  const openAdd = () => {
    setEditing(null);
    setDrawerMode('create');
    setDrawerOpen(true);
  };

  /**
   * Opens the edit drawer for a row.
   */
  const openEdit = (row: ProductionRack) => {
    setEditing(row);
    setDrawerMode('edit');
    setDrawerOpen(true);
  };

  /**
   * Saves edit, or bulk-creates ST-{floorCode}-{block}-{nnn} racks.
   */
  const handleDrawerSubmit = async (values: ProductionRackFormValues) => {
    setSaving(true);
    try {
      if (drawerMode === 'edit' && editing && !isCreateValues(values)) {
        const edit = values as ProductionRackEditValues;
        await updateProductionRack(editing.id, {
          code: edit.code,
          name: edit.code,
          floor: edit.floor,
          zone: edit.zone,
          stockType: edit.stockType || undefined,
          status: edit.status,
        });
        toast.success('Production rack updated');
      } else if (isCreateValues(values)) {
        const existing = await listProductionRacks({ page: 1, limit: 100000, floor: values.floor });
        const start = nextProductionRackStart(
          existing.results.map((r) => r.code || ''),
          values.floor,
          values.block,
        );
        let created = 0;
        let failed = 0;
        for (let i = 0; i < values.count; i++) {
          const code = formatProductionRackCode(values.floor, values.block, start + i);
          if (!code) {
            failed++;
            continue;
          }
          try {
            await createProductionRack({
              code,
              name: code,
              floor: values.floor,
              zone: `${values.block}`,
              stockType: values.stockType,
              status: 'active',
            });
            created++;
          } catch {
            failed++;
          }
        }
        if (created > 0) {
          toast.success(`Created ${created} rack${created === 1 ? '' : 's'}`);
        }
        if (failed > 0) toast.error(`Failed to create ${failed}`);
      }
      setDrawerOpen(false);
      setEditing(null);
      list.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save rack');
    } finally {
      setSaving(false);
    }
  };

  const hasActiveFilters = Boolean(filterFloor);
  const filterFieldClass =
    'rounded-md border border-gray-200 bg-white px-2 py-1.5 text-[11px] font-medium text-gray-800 focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary';

  const handleDelete = async (id: string) => {
    if (!guardDelete()) return;
    if (!window.confirm('Are you sure you want to delete this production rack?')) return;
    try {
      await deleteProductionRack(id);
      list.setRows((prev) => prev.filter((r) => r.id !== id));
      list.setSelectedIds((prev) => prev.filter((x) => x !== id));
      toast.success('Production rack deleted successfully');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete storage rack');
    }
  };

  const handleDeleteSelected = async () => {
    if (!guardDelete() || list.selectedIds.length === 0) return;
    if (!window.confirm(`Are you sure you want to delete ${list.selectedIds.length} selected rack(s)?`)) return;
    try {
      let hasError = false;
      const results = await Promise.all(
        list.selectedIds.map(async (id) => {
          try {
            await deleteProductionRack(id);
            return id;
          } catch {
            hasError = true;
            return null;
          }
        })
      );
      const successful = results.filter((id): id is string => id !== null);
      list.setRows((prev) => prev.filter((r) => !successful.includes(r.id)));
      list.clearSelection();
      if (hasError) toast.error('Some storage racks could not be deleted');
      else toast.success('Selected storage racks deleted successfully');
    } catch {
      toast.error('Failed to delete some storage racks');
    }
  };

  const handleExportTemplate = () => {
    try {
      downloadProductionRackTemplate();
      toast.success('Template downloaded successfully');
    } catch (err) {
      console.error('Error creating template:', err);
      toast.error('Failed to download template');
    }
  };

  const handleExport = async () => {
    try {
      await exportProductionRacks();
      toast.success('Storage racks exported successfully');
    } catch (err) {
      console.error('Error exporting storage racks:', err);
      toast.error('Failed to export storage racks');
    }
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    list.setImportProgress(0);
    const loadingToast = toast.loading('Importing storage racks...');
    try {
      const buffer = await file.arrayBuffer();
      const { successCount, errorCount } = await importProductionRacksFromBuffer(buffer, {
        setProgress: list.setImportProgress,
        onDone: () => {
          if (fileInputRef.current) fileInputRef.current.value = '';
          list.refresh();
        },
      });
      toast.dismiss(loadingToast);
      if (successCount > 0) toast.success(`Successfully imported/updated ${successCount} storage racks`);
      if (errorCount > 0) toast.error(`Failed to import/update ${errorCount} storage racks`);
    } catch {
      list.setImportProgress(null);
      toast.error('Failed to import storage racks', { id: loadingToast });
    }
  };

  const openPrint = (racks: ProductionRack[]) => {
    const rows = racks.map(productionRackPrintItem).filter((row) => row.barcode);
    if (!rows.length) {
      toast.error('No barcode to print. Rack needs a code.');
      return;
    }
    setPrintQueue(rows);
  };

  const openBulkPrint = () => {
    const selected = list.selectedIds.length
      ? list.rows.filter((row) => list.selectedIds.includes(row.id))
      : list.rows;
    if (!selected.length) {
      toast.error('No racks on this page to print');
      return;
    }
    openPrint(selected);
  };

  const columns = buildCatalogTableColumns<ProductionRack>({
    dataColumns,
    segment: 'production-racks',
    basePath: '/catalog/production-racks',
    canUpdate,
    canDelete,
    onEdit: openEdit,
    onDelete: handleDelete,
    onPrint: (row) => openPrint([row]),
  });

  const drawerInitial = editing
    ? {
        code: editing.code || '',
        floor: editing.floor || '',
        zone: editing.zone || '',
        stockType: (editing.stockType || '') as ProductionRackEditValues['stockType'],
        status: (editing.status || 'active') as 'active' | 'inactive',
      }
    : undefined;

  return (
    <>
      <Toaster position="top-right" />
      <CatalogListShell
        seoTitle="Production Racks"
        title="Production Racks"
        count={list.totalResults}
        searchQuery={list.searchQuery}
        onSearchChange={list.setSearchQuery}
        itemsPerPage={list.itemsPerPage}
        onItemsPerPageChange={(value) => {
          list.setItemsPerPage(value);
          list.setCurrentPage(1);
        }}
        helpContent={catalogHelpBlock(
          'Production Racks',
          'Racks used on the production floor for bundles, pieces, QC, alteration, and packing. Fabric roll racks live under Store → Fabric storage.',
          [
            'Add/edit open in a side drawer',
            'Codes auto as ST-{floorCode}-{block}-{nnn} e.g. ST-VTC-01-001',
            'Search, paginate, export, and import via Excel',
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
        onAddClick={openAdd}
        addLabel="Add Rack"
        extraToolbarActions={(
          <>
            <button
              type="button"
              className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-[11px] font-bold ${
                hasActiveFilters || filtersOpen
                  ? 'border-primary bg-primary/10 text-primary'
                  : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
              }`}
              aria-expanded={filtersOpen}
              aria-label="Filter production racks"
              onClick={() => setFiltersOpen((open) => !open)}
            >
              <i className="ri-filter-3-line" aria-hidden />
              Filters
              {hasActiveFilters ? <span className="rounded-full bg-primary px-1.5 text-[9px] text-white">On</span> : null}
            </button>
            <button
              type="button"
              className="inline-flex items-center gap-1 rounded-md bg-primary px-2.5 py-1.5 text-[11px] font-bold text-white"
              aria-label="Print rack barcodes"
              onClick={openBulkPrint}
            >
              <i className="ri-barcode-line" aria-hidden />
              Print barcode
            </button>
          </>
        )}
        toolbarFooter={
          filtersOpen ? (
            <div className="flex flex-wrap items-end gap-3 border-t border-gray-100 pt-3">
              <label className="flex min-w-[160px] flex-col gap-1 text-[10px] font-bold uppercase tracking-wide text-gray-500">
                Production floor
                <select
                  className={filterFieldClass}
                  aria-label="Filter by production floor"
                  value={filterFloor}
                  onChange={(event) => setFilterFloor(event.target.value)}
                >
                  <option value="">All floors</option>
                  {PRODUCTION_FLOOR_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>
              {hasActiveFilters ? (
                <button
                  type="button"
                  className="rounded-md border border-gray-200 px-2.5 py-1.5 text-[11px] font-medium text-gray-600 hover:bg-gray-50"
                  onClick={() => setFilterFloor('')}
                >
                  Clear filters
                </button>
              ) : null}
            </div>
          ) : null
        }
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
        emptyIcon="ri-archive-line"
        emptyAddLabel="Add First Rack"
      />
      <ProductionRackFormDrawer
        open={drawerOpen}
        mode={drawerMode}
        initial={drawerInitial}
        saving={saving}
        onClose={() => {
          setDrawerOpen(false);
          setEditing(null);
        }}
        onSubmit={handleDrawerSubmit}
      />
      {printQueue ? (
        <RackPrintSettingsModal racks={printQueue} onClose={() => setPrintQueue(null)} />
      ) : null}
    </>
  );
}
