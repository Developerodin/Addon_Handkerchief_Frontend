"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { toast, Toaster } from 'react-hot-toast';
import { useCatalogCrud } from '@/shared/hooks/useCatalogCrud';
import { useCatalogListState } from '@/shared/hooks/useCatalogListState';
import CatalogListShell from '@/shared/components/catalog/CatalogListShell';
import { buildCatalogTableColumns, catalogHelpBlock } from '@/shared/components/catalog/catalogListHelpers';
import { UiTableColumn } from '@/shared/components/ui';
import {
  CONTAINER_TYPE_OPTIONS,
  CONTAINER_TYPE_TEAR_WEIGHT_DEFAULTS,
} from '@/shared/constants/handkerchiefCatalog';
import {
  Container,
  createContainer,
  deleteContainer,
  getContainer,
  listContainers,
  updateContainer,
} from '@/shared/services/phase3CatalogService';
import * as XLSX from 'xlsx';
import { MachinePrintItem } from '@/shared/utils/qzMachinePrint';
import { MachinePrintSettingsModal } from '@/app/catalog/machines/MachinePrintSettingsModal';
import ContainerFormDrawer, { ContainerFormValues } from './ContainerFormDrawer';

type ContainerTab = 'container' | 'trolley';

interface ExcelRow {
  ID?: string;
  Name?: string;
  Type?: string;
  'Tear Weight'?: string | number;
  Status?: string;
}

const excelColWidths = [
  { wch: 24 }, { wch: 22 }, { wch: 12 }, { wch: 14 }, { wch: 10 },
];

/**
 * Resolves type label for the table.
 */
const getTypeLabel = (type?: string) =>
  CONTAINER_TYPE_OPTIONS.find((opt) => opt.value === type)?.label || type || '—';

/**
 * Builds a 4×4 QR print row: centered name + barcode id.
 * @param container catalog row
 */
function containerPrintItem(container: Container): MachinePrintItem {
  const barcode = (container.barcode || container.id || '').trim();
  return {
    name: container.name || container.code || 'Container',
    barcode,
    details: getTypeLabel(container.type),
  };
}

/**
 * Maps a container row for Excel export.
 */
const toExportRow = (container: Container) => ({
  ID: container.id,
  Name: container.name,
  Type: container.type || '',
  'Tear Weight': container.tearWeight ?? '',
  Barcode: container.barcode || container.id || '',
  Status: container.status,
});

/**
 * Reads `?tab=` from the URL; defaults to container.
 */
function tabFromSearch(raw: string | null): ContainerTab {
  return raw === 'trolley' ? 'trolley' : 'container';
}

/**
 * Normalizes imported type to container|trolley (legacy aliases remapped).
 */
function normalizeImportType(raw: string, activeTab: ContainerTab): Container['type'] {
  if (activeTab === 'trolley') return 'trolley';
  const t = raw.toLowerCase();
  if (t === 'trolley') return 'container';
  if (t === 'bag' || t === 'pieces') return 'container';
  if (t === 'bundle' || t === 'carton' || t === 'crate' || t === 'container') return 'container';
  return 'container';
}

const dataColumns: UiTableColumn<Container>[] = [
  { key: 'barcode', label: 'Barcode', render: (row) => (
    <span className="font-mono text-[12px]">{row.barcode || row.id || '—'}</span>
  ) },
  { key: 'name', label: 'Name', render: (row) => <span className="font-bold text-gray-900">{row.name}</span> },
  { key: 'type', label: 'Type', render: (row) => getTypeLabel(row.type) },
  {
    key: 'tearWeight',
    label: 'Tear Weight',
    render: (row) => (row.tearWeight != null ? row.tearWeight : '—'),
  },
];

export default function ContainersPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const activeTab = tabFromSearch(searchParams.get('tab'));
  const { canCreate, canUpdate, canDelete, canImport, guardDelete } = useCatalogCrud('containers');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerMode, setDrawerMode] = useState<'create' | 'edit'>('create');
  const [editing, setEditing] = useState<Container | null>(null);
  const [saving, setSaving] = useState(false);
  const [printQueue, setPrintQueue] = useState<MachinePrintItem[] | null>(null);

  const entityLabel = activeTab === 'trolley' ? 'Trolley' : 'Container';
  const entityPlural = activeTab === 'trolley' ? 'Trolleys' : 'Containers';

  const fetchContainers = useCallback(
    async (params: { page: number; limit: number; search: string }) => {
      const data = await listContainers({
        page: params.page,
        limit: params.limit,
        search: params.search,
        kind: activeTab,
      });
      return {
        results: data.results,
        totalPages: data.totalPages,
        totalResults: data.totalResults,
      };
    },
    [activeTab],
  );

  const list = useCatalogListState<Container>({
    fetchFn: fetchContainers,
    errorMessage: `Failed to fetch ${entityPlural.toLowerCase()}`,
  });

  useEffect(() => {
    list.setCurrentPage(1);
    list.clearSelection();
  }, [activeTab]);

  /** Opens drawer from `?drawer=add|edit&id=` deep links (add/edit route redirects). */
  useEffect(() => {
    const drawer = searchParams.get('drawer');
    if (!drawer) return;

    const clearDrawerParams = () => {
      const next = new URLSearchParams(searchParams.toString());
      next.delete('drawer');
      next.delete('id');
      const qs = next.toString();
      router.replace(qs ? `/catalog/containers?${qs}` : '/catalog/containers');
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
          const data = await getContainer(id);
          setEditing(data);
          setDrawerMode('edit');
          setDrawerOpen(true);
        } catch {
          toast.error('Failed to load container');
        } finally {
          clearDrawerParams();
        }
      })();
    }
  }, [searchParams, canCreate, canUpdate, list.rows, router]);

  /**
   * Switches Container / Trolley tab and syncs the URL.
   */
  const setActiveTab = (tab: ContainerTab) => {
    const next = new URLSearchParams(searchParams.toString());
    next.set('tab', tab);
    router.replace(`/catalog/containers?${next.toString()}`);
  };

  /**
   * Opens the create drawer with tab-appropriate defaults.
   */
  const openAdd = () => {
    setEditing(null);
    setDrawerMode('create');
    setDrawerOpen(true);
  };

  /**
   * Opens the edit drawer for a row.
   */
  const openEdit = (row: Container) => {
    setEditing(row);
    setDrawerMode('edit');
    setDrawerOpen(true);
  };

  /**
   * Saves edit, or bulk-creates N containers/trolleys from the drawer count.
   */
  const handleDrawerSubmit = async (values: ContainerFormValues) => {
    const tear =
      values.tearWeight === ''
        ? CONTAINER_TYPE_TEAR_WEIGHT_DEFAULTS[values.type]
        : parseFloat(values.tearWeight);
    if (tear != null && (Number.isNaN(tear) || tear < 0)) {
      toast.error('Tear weight must be a valid number (0 or greater)');
      return;
    }
    if (drawerMode !== 'edit') {
      const qty = values.count ?? 1;
      if (!Number.isInteger(qty) || qty < 1 || qty > 500) {
        toast.error('Enter a count between 1 and 500');
        return;
      }
    }

    setSaving(true);
    try {
      if (drawerMode === 'edit' && editing) {
        await updateContainer(editing.id, {
          type: values.type,
          tearWeight: tear,
          status: values.status,
        });
        toast.success(`${entityLabel} updated`);
      } else {
        const qty = values.count ?? 1;
        const type = activeTab === 'trolley' ? 'trolley' : 'container';
        let created = 0;
        let failed = 0;
        for (let i = 0; i < qty; i++) {
          try {
            await createContainer({ type, tearWeight: tear, status: 'active' });
            created++;
          } catch {
            failed++;
          }
        }
        if (created > 0) {
          toast.success(`Created ${created} ${created === 1 ? entityLabel.toLowerCase() : entityPlural.toLowerCase()}`);
        }
        if (failed > 0) toast.error(`Failed to create ${failed}`);
      }
      setDrawerOpen(false);
      setEditing(null);
      list.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!guardDelete()) return;
    if (!window.confirm(`Are you sure you want to delete this ${entityLabel.toLowerCase()}?`)) return;
    try {
      await deleteContainer(id);
      list.setRows((prev) => prev.filter((c) => c.id !== id));
      list.setSelectedIds((prev) => prev.filter((x) => x !== id));
      toast.success(`${entityLabel} deleted successfully`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : `Failed to delete ${entityLabel.toLowerCase()}`);
    }
  };

  const handleDeleteSelected = async () => {
    if (!guardDelete() || list.selectedIds.length === 0) return;
    if (!window.confirm(`Are you sure you want to delete ${list.selectedIds.length} selected ${entityLabel.toLowerCase()}(s)?`)) return;
    try {
      let hasError = false;
      const results = await Promise.all(
        list.selectedIds.map(async (id) => {
          try {
            await deleteContainer(id);
            return id;
          } catch {
            hasError = true;
            return null;
          }
        })
      );
      const successful = results.filter((id): id is string => id !== null);
      list.setRows((prev) => prev.filter((c) => !successful.includes(c.id)));
      list.clearSelection();
      if (hasError) toast.error(`Some ${entityPlural.toLowerCase()} could not be deleted`);
      else toast.success(`Selected ${entityPlural.toLowerCase()} deleted successfully`);
    } catch {
      toast.error(`Failed to delete some ${entityPlural.toLowerCase()}`);
    }
  };

  const handleExportTemplate = () => {
    try {
      const sampleData =
        activeTab === 'trolley'
          ? [
              { Type: 'trolley', 'Tear Weight': 4.12, Status: 'active' },
              { Type: 'trolley', 'Tear Weight': 4.12, Status: 'active' },
            ]
          : [
              { Type: 'container', 'Tear Weight': 1.98, Status: 'active' },
              { Type: 'container', 'Tear Weight': 1.98, Status: 'active' },
            ];
      const ws = XLSX.utils.json_to_sheet(sampleData);
      ws['!cols'] = excelColWidths;
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, `${entityLabel} Template`);
      XLSX.writeFile(wb, `${activeTab}_import_template.xlsx`);
      toast.success('Template downloaded successfully');
    } catch (err) {
      console.error('Error creating template:', err);
      toast.error('Failed to download template');
    }
  };

  const handleExport = async () => {
    try {
      const data = await listContainers({ page: 1, limit: 100000, kind: activeTab });
      const exportData = data.results.map(toExportRow);
      const ws = XLSX.utils.json_to_sheet(exportData);
      ws['!cols'] = excelColWidths;
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, entityPlural);
      XLSX.writeFile(wb, `${activeTab}s_${new Date().toISOString().split('T')[0]}.xlsx`);
      toast.success(`${entityPlural} exported successfully`);
    } catch (err) {
      console.error('Error exporting containers:', err);
      toast.error(`Failed to export ${entityPlural.toLowerCase()}`);
    }
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    list.setImportProgress(0);
    const loadingToast = toast.loading(`Importing ${entityPlural.toLowerCase()}...`);
    try {
      const reader = new FileReader();
      reader.onload = async (ev) => {
        try {
          const workbook = XLSX.read(ev.target?.result, { type: 'array' });
          const worksheet = workbook.Sheets[workbook.SheetNames[0]];
          const jsonData = XLSX.utils.sheet_to_json(worksheet) as ExcelRow[];
          let successCount = 0;
          let errorCount = 0;
          const allData = await listContainers({ page: 1, limit: 100000 });
          const allContainers = allData.results;

          for (let i = 0; i < jsonData.length; i++) {
            const row = jsonData[i];
            try {
              const type = normalizeImportType((row.Type || '').toString().trim(), activeTab);
              const tearRaw = row['Tear Weight'];
              const tearWeight =
                tearRaw === '' || tearRaw == null
                  ? CONTAINER_TYPE_TEAR_WEIGHT_DEFAULTS[type!]
                  : parseFloat(tearRaw.toString());
              if (tearWeight != null && (Number.isNaN(tearWeight) || tearWeight < 0)) {
                throw new Error('Invalid tear weight');
              }
              const payload = {
                type,
                tearWeight,
                status: (row.Status?.toString()?.toLowerCase() === 'inactive' ? 'inactive' : 'active') as
                  | 'active'
                  | 'inactive',
              };
              const containerId = row.ID?.toString().trim();
              if (containerId) {
                const found = allContainers.find((c) => c.id === containerId);
                if (found) await updateContainer(containerId, payload);
                else await createContainer(payload);
              } else {
                await createContainer(payload);
              }
              successCount++;
            } catch {
              errorCount++;
            }
            list.setImportProgress(Math.round(((i + 1) / jsonData.length) * 100));
          }
          if (fileInputRef.current) fileInputRef.current.value = '';
          list.setImportProgress(null);
          toast.dismiss(loadingToast);
          if (successCount > 0) toast.success(`Successfully imported/updated ${successCount} ${entityPlural.toLowerCase()}`);
          if (errorCount > 0) toast.error(`Failed to import/update ${errorCount} ${entityPlural.toLowerCase()}`);
          list.refresh();
        } catch {
          list.setImportProgress(null);
          toast.error('Failed to process import file', { id: loadingToast });
        }
      };
      reader.readAsArrayBuffer(file);
    } catch {
      list.setImportProgress(null);
      toast.error(`Failed to import ${entityPlural.toLowerCase()}`, { id: loadingToast });
    }
  };

  /**
   * Opens the print modal for one or more containers.
   * @param containers rows to print
   */
  const openPrint = (containers: Container[]) => {
    const rows = containers.map(containerPrintItem).filter((row) => row.barcode);
    if (!rows.length) {
      toast.error('No barcode to print. Save the container so it gets a scan id.');
      return;
    }
    setPrintQueue(rows);
  };

  /**
   * Prints selected rows, or the whole page when nothing is selected.
   */
  const openBulkPrint = () => {
    const selected = list.selectedIds.length
      ? list.rows.filter((row) => list.selectedIds.includes(row.id))
      : list.rows;
    if (!selected.length) {
      toast.error(`No ${entityPlural.toLowerCase()} on this page to print`);
      return;
    }
    openPrint(selected);
  };

  const columns = buildCatalogTableColumns<Container>({
    dataColumns,
    segment: 'containers',
    basePath: '/catalog/containers',
    canUpdate,
    canDelete,
    onEdit: openEdit,
    onDelete: handleDelete,
    onPrint: (row) => openPrint([row]),
  });

  const tabBar = useMemo(
    () => (
      <div
        className="flex w-full flex-wrap items-center gap-1 border-b border-gray-100 pb-3"
        role="tablist"
        aria-label="Container type"
      >
        {([
          { id: 'container' as const, label: 'Container' },
          { id: 'trolley' as const, label: 'Trolley' },
        ]).map((tab) => {
          const selected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={selected}
              className={`rounded-md px-3.5 py-1.5 text-[12px] font-bold transition-colors ${
                selected
                  ? 'bg-primary text-white'
                  : 'border border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
              }`}
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.label}
            </button>
          );
        })}
      </div>
    ),
    [activeTab, searchParams],
  );

  const lockedType = activeTab === 'trolley' || editing?.type === 'trolley' ? 'trolley' : 'container';

  const drawerInitial = editing
    ? {
        type: (editing.type === 'trolley' ? 'trolley' : 'container') as Container['type'],
        tearWeight: editing.tearWeight != null ? String(editing.tearWeight) : '',
        status: (editing.status || 'active') as 'active' | 'inactive',
      }
    : {
        type: lockedType as Container['type'],
        tearWeight: String(CONTAINER_TYPE_TEAR_WEIGHT_DEFAULTS[lockedType] ?? ''),
        status: 'active' as const,
      };

  return (
    <>
      <Toaster position="top-right" />
      <CatalogListShell
        seoTitle="Containers"
        title="Containers"
        count={list.totalResults}
        searchQuery={list.searchQuery}
        onSearchChange={list.setSearchQuery}
        itemsPerPage={list.itemsPerPage}
        onItemsPerPageChange={(value) => {
          list.setItemsPerPage(value);
          list.setCurrentPage(1);
        }}
        helpContent={catalogHelpBlock(
          'Containers Management',
          'Manage containers and trolleys (name, tear weight, status). Type is set by the active tab.',
          [
            'Switch Container / Trolley tabs — type is locked to that tab',
            'Create/edit in the side drawer — name auto-generates; barcode = MongoDB id',
            'Default tear weights: container 1.98 kg, trolley 4.12 kg',
            'Import via Excel (upsert by ID) — template matches the active tab',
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
        addLabel={activeTab === 'trolley' ? 'Add Trolley' : 'Add Container'}
        toolbarHeader={tabBar}
        extraToolbarActions={(
          <button
            type="button"
            className="inline-flex items-center gap-1 rounded-md bg-primary px-2.5 py-1.5 text-[11px] font-bold text-white"
            aria-label={`Print ${entityLabel.toLowerCase()} barcodes`}
            onClick={openBulkPrint}
          >
            <i className="ri-qr-code-line" aria-hidden />
            Print barcode
          </button>
        )}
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
        emptyIcon="ri-inbox-line"
        emptyAddLabel={activeTab === 'trolley' ? 'Add First Trolley' : 'Add First Container'}
      />
      <ContainerFormDrawer
        open={drawerOpen}
        mode={drawerMode}
        lockedType={lockedType}
        initial={drawerInitial}
        saving={saving}
        onClose={() => {
          setDrawerOpen(false);
          setEditing(null);
        }}
        onSubmit={handleDrawerSubmit}
      />
      {printQueue ? (
        <MachinePrintSettingsModal
          machines={printQueue}
          onClose={() => setPrintQueue(null)}
          title={`Print ${entityLabel.toLowerCase()} QR labels`}
          entityLabel={entityLabel.toLowerCase()}
        />
      ) : null}
    </>
  );
}
