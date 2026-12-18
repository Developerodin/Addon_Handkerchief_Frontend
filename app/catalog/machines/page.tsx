"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { toast, Toaster } from 'react-hot-toast';
import * as XLSX from 'xlsx';
import { useCatalogCrud } from '@/shared/hooks/useCatalogCrud';
import { useCatalogListState } from '@/shared/hooks/useCatalogListState';
import CatalogListShell from '@/shared/components/catalog/CatalogListShell';
import { buildCatalogTableColumns, catalogHelpBlock } from '@/shared/components/catalog/catalogListHelpers';
import { UiTableColumn } from '@/shared/components/ui';
import {
  PRODUCTION_FLOOR_OPTIONS,
  productionFloorLabel,
} from '@/shared/constants/productionFloors';
import { userService, type User } from '@/shared/services/userService';
import {
  Machine,
  createMachine,
  deleteMachine,
  getUserDisplay,
  listMachines,
  updateMachine,
} from '@/shared/services/phase3CatalogService';
import { MachinePrintItem } from '@/shared/utils/qzMachinePrint';
import { MachinePrintSettingsModal } from './MachinePrintSettingsModal';

type EquipmentTab = 'machine' | 'table';

/**
 * Builds a print row from catalog equipment (code is the label).
 */
function machinePrintItem(machine: Machine): MachinePrintItem {
  const barcode = (machine.barcode || machine.id || '').trim();
  return {
    name: machine.code,
    barcode,
    floorLabel: productionFloorLabel(machine.floor) || machine.floor || '—',
  };
}

interface ExcelRow {
  'ID'?: string;
  'Code'?: string;
  'Make/Model'?: string;
  'Floor'?: string;
  'Capacity Per Shift'?: string | number;
  'Maintenance Interval Months'?: string | number;
  'Last Maintenance Date'?: string;
  'Next Maintenance Date'?: string;
  'Maintenance Notes'?: string;
  'Supervisor Email'?: string;
  'Status'?: string;
}

const machineExcelColWidths = [
  { wch: 24 }, { wch: 14 }, { wch: 18 }, { wch: 18 }, { wch: 16 },
  { wch: 22 }, { wch: 18 }, { wch: 18 }, { wch: 28 }, { wch: 24 }, { wch: 10 },
];

const tableExcelColWidths = [
  { wch: 24 }, { wch: 14 }, { wch: 18 }, { wch: 16 }, { wch: 24 }, { wch: 10 },
];

/**
 * Resolves supervisor email for Excel export.
 */
const getSupervisorEmail = (machine: Machine, userEmailById: Map<string, string>): string => {
  const ref = machine.assignedSupervisor;
  if (!ref) return '';
  if (typeof ref === 'object' && ref.email) return ref.email;
  if (typeof ref === 'string') return userEmailById.get(ref) || '';
  return '';
};

/**
 * Formats an ISO date as YYYY-MM-DD for Excel.
 */
const formatDate = (value?: string | null): string => {
  if (!value) return '';
  return value.split('T')[0];
};

/**
 * Maps equipment to an export row for the active tab.
 */
const toExportRow = (
  machine: Machine,
  userEmailById: Map<string, string>,
  tab: EquipmentTab,
) => {
  const base = {
    'ID': machine.id,
    'Code': machine.code || '',
    'Floor': machine.floor || '',
    'Capacity Per Shift': machine.capacityPerShift ?? '',
    'Supervisor Email': getSupervisorEmail(machine, userEmailById),
    'Status': machine.status || 'active',
  };
  if (tab === 'table') return base;
  return {
    ...base,
    'Make/Model': machine.makeModel || '',
    'Maintenance Interval Months': machine.maintenanceIntervalMonths ?? '',
    'Last Maintenance Date': formatDate(machine.lastMaintenanceDate),
    'Next Maintenance Date': formatDate(machine.nextMaintenanceDate),
    'Maintenance Notes': machine.maintenanceNotes || '',
  };
};

const dataColumns: UiTableColumn<Machine>[] = [
  { key: 'code', label: 'Code', render: (row) => <span className="font-bold text-gray-900">{row.code || '—'}</span> },
  { key: 'floor', label: 'Floor', render: (row) => productionFloorLabel(row.floor) || '—' },
  {
    key: 'capacityPerShift',
    label: 'Capacity / shift',
    render: (row) => (row.capacityPerShift != null ? String(row.capacityPerShift) : '—'),
  },
  { key: 'supervisor', label: 'Supervisor', render: (row) => getUserDisplay(row.assignedSupervisor) },
];

/**
 * Reads `?tab=` from the URL; defaults to machine.
 */
function tabFromSearch(raw: string | null): EquipmentTab {
  return raw === 'table' ? 'table' : 'machine';
}

export default function MachinesPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const activeTab = tabFromSearch(searchParams.get('tab'));
  const { canCreate, canUpdate, canDelete, canImport, guardDelete } = useCatalogCrud('machines');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [printQueue, setPrintQueue] = useState<MachinePrintItem[] | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [filterFloor, setFilterFloor] = useState('');

  const entityLabel = activeTab === 'table' ? 'Table' : 'Machine';
  const entityPlural = activeTab === 'table' ? 'Tables' : 'Machines';

  const fetchMachines = useCallback(
    async (params: { page: number; limit: number; search: string }) => {
      const data = await listMachines({
        page: params.page,
        limit: params.limit,
        search: params.search,
        equipmentRole: activeTab,
        ...(filterFloor ? { floor: filterFloor } : {}),
      });
      return {
        results: data.results,
        totalPages: data.totalPages,
        totalResults: data.totalResults,
      };
    },
    [filterFloor, activeTab],
  );

  const list = useCatalogListState<Machine>({
    fetchFn: fetchMachines,
    errorMessage: `Failed to fetch ${entityPlural.toLowerCase()}`,
  });

  useEffect(() => {
    list.setCurrentPage(1);
    list.clearSelection();
  }, [filterFloor, activeTab]);

  const hasActiveFilters = Boolean(filterFloor);

  const clearFilters = () => {
    setFilterFloor('');
    list.setCurrentPage(1);
  };

  /**
   * Switches Machine / Table tab and syncs the URL.
   */
  const setActiveTab = (tab: EquipmentTab) => {
    const next = new URLSearchParams(searchParams.toString());
    next.set('tab', tab);
    router.replace(`/catalog/machines?${next.toString()}`);
  };

  const filterFieldClass =
    'rounded-md border border-gray-200 bg-white px-2 py-1.5 text-[11px] font-medium text-gray-800 focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary';

  const handleDelete = async (id: string) => {
    if (!guardDelete()) return;
    if (!window.confirm(`Are you sure you want to delete this ${entityLabel.toLowerCase()}?`)) return;
    try {
      await deleteMachine(id);
      list.setRows((prev) => prev.filter((m) => m.id !== id));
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
            await deleteMachine(id);
            return id;
          } catch {
            hasError = true;
            return null;
          }
        })
      );
      const successful = results.filter((id): id is string => id !== null);
      list.setRows((prev) => prev.filter((m) => !successful.includes(m.id)));
      list.clearSelection();
      if (hasError) toast.error(`Some ${entityPlural.toLowerCase()} could not be deleted`);
      else toast.success(`Selected ${entityPlural.toLowerCase()} deleted successfully`);
    } catch {
      toast.error(`Failed to delete some ${entityPlural.toLowerCase()}`);
    }
  };

  const handleExportTemplate = () => {
    try {
      if (activeTab === 'table') {
        const sampleData = [
          {
            'Code': 'VTC-TBL-01',
            'Floor': 'vertical-cut',
            'Capacity Per Shift': 3000,
            'Supervisor Email': 'supervisor@example.com',
            'Status': 'active',
          },
          {
            'Code': 'SEL-TBL-01',
            'Floor': 'selvage',
            'Capacity Per Shift': 2500,
            'Supervisor Email': '',
            'Status': 'active',
          },
        ];
        const ws = XLSX.utils.json_to_sheet(sampleData);
        ws['!cols'] = tableExcelColWidths;
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Table Template');
        XLSX.writeFile(wb, 'table_import_template.xlsx');
      } else {
        const sampleData = [
          {
            'Code': 'VTC-MCH-01',
            'Make/Model': 'Eastman Eagle 6350',
            'Floor': 'vertical-cut',
            'Capacity Per Shift': 5000,
            'Maintenance Interval Months': 6,
            'Last Maintenance Date': '2025-01-15',
            'Next Maintenance Date': '2025-07-15',
            'Maintenance Notes': 'Blade replacement due Q3',
            'Supervisor Email': 'supervisor@example.com',
            'Status': 'active',
          },
          {
            'Code': 'VH-MCH-01',
            'Make/Model': 'Juki MO-6816S',
            'Floor': 'vertical-hem',
            'Capacity Per Shift': 8000,
            'Maintenance Interval Months': 3,
            'Last Maintenance Date': '2025-02-01',
            'Next Maintenance Date': '2025-05-01',
            'Maintenance Notes': '',
            'Supervisor Email': '',
            'Status': 'active',
          },
        ];
        const ws = XLSX.utils.json_to_sheet(sampleData);
        ws['!cols'] = machineExcelColWidths;
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Machine Template');
        XLSX.writeFile(wb, 'machine_import_template.xlsx');
      }
      toast.success('Template downloaded successfully');
    } catch (err) {
      console.error('Error creating template:', err);
      toast.error('Failed to download template');
    }
  };

  const buildUserEmailMap = async (): Promise<Map<string, string>> => {
    const map = new Map<string, string>();
    try {
      const res = await userService.getUsers({ limit: 200, sortBy: 'name:asc' });
      const users: User[] = res.results || res.users || [];
      users.forEach((u) => {
        if (u.id && u.email) map.set(u.id, u.email);
      });
    } catch {
      // export still works without email lookup
    }
    return map;
  };

  const handleExport = async () => {
    try {
      const [data, userEmailById] = await Promise.all([
        listMachines({ page: 1, limit: 100000, equipmentRole: activeTab }),
        buildUserEmailMap(),
      ]);
      const exportData = data.results.map((m) => toExportRow(m, userEmailById, activeTab));
      const ws = XLSX.utils.json_to_sheet(exportData);
      ws['!cols'] = activeTab === 'table' ? tableExcelColWidths : machineExcelColWidths;
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, entityPlural);
      XLSX.writeFile(wb, `${activeTab}s_${new Date().toISOString().split('T')[0]}.xlsx`);
      toast.success(`${entityPlural} exported successfully`);
    } catch (err) {
      console.error('Error exporting equipment:', err);
      toast.error(`Failed to export ${entityPlural.toLowerCase()}`);
    }
  };

  /**
   * Finds a user id by email (case-insensitive).
   */
  const resolveSupervisorByEmail = (email: string, users: User[]): string | undefined => {
    const trimmed = email.trim().toLowerCase();
    if (!trimmed) return undefined;
    const found = users.find((u) => u.email?.toLowerCase() === trimmed);
    return found?.id;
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

          const [allData, usersRes] = await Promise.all([
            listMachines({ page: 1, limit: 100000 }),
            userService.getUsers({ limit: 200, sortBy: 'name:asc' }),
          ]);
          const allMachines = allData.results;
          const users: User[] = usersRes.results || usersRes.users || [];

          for (let i = 0; i < jsonData.length; i++) {
            const row = jsonData[i];
            try {
              const code = (row['Code'] || '').toString().trim();
              if (!code) throw new Error('Missing required field: Code');

              const capacityRaw = row['Capacity Per Shift'];
              const capacityPerShift = capacityRaw !== undefined && capacityRaw !== ''
                ? parseInt(String(capacityRaw), 10)
                : undefined;

              if (activeTab === 'table') {
                if (capacityPerShift === undefined || isNaN(capacityPerShift) || capacityPerShift < 0) {
                  throw new Error('Capacity Per Shift is required for tables');
                }
              }

              const supervisorEmail = (row['Supervisor Email'] || '').toString().trim();
              const assignedSupervisor = resolveSupervisorByEmail(supervisorEmail, users);
              const intervalRaw = row['Maintenance Interval Months'];

              const payload: Partial<Machine> = {
                code,
                floor: (row['Floor'] || '').toString().trim(),
                equipmentRole: activeTab,
                capacityPerShift: capacityPerShift !== undefined && !isNaN(capacityPerShift)
                  ? capacityPerShift
                  : undefined,
                assignedSupervisor: assignedSupervisor || null,
                status: (row['Status']?.toString()?.toLowerCase() === 'inactive' ? 'inactive' : 'active') as
                  | 'active'
                  | 'inactive',
              };

              if (activeTab === 'machine') {
                payload.makeModel = (row['Make/Model'] || '').toString().trim();
                payload.maintenanceIntervalMonths = intervalRaw !== undefined && intervalRaw !== ''
                  ? parseInt(String(intervalRaw), 10) || 0
                  : undefined;
                payload.lastMaintenanceDate = (row['Last Maintenance Date'] || '').toString().trim() || null;
                payload.nextMaintenanceDate = (row['Next Maintenance Date'] || '').toString().trim() || null;
                payload.maintenanceNotes = (row['Maintenance Notes'] || '').toString().trim();
              } else {
                payload.makeModel = '';
                payload.maintenanceNotes = '';
                payload.lastMaintenanceDate = null;
                payload.nextMaintenanceDate = null;
              }

              let machineId = row['ID']?.toString().trim();
              if (!machineId) {
                const found = allMachines.find(
                  (m) => m.code.trim().toLowerCase() === code.toLowerCase()
                );
                if (found) machineId = found.id;
              }

              if (machineId) await updateMachine(machineId, payload);
              else await createMachine(payload);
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

  const openPrint = (machines: Machine[]) => {
    const rows = machines
      .map(machinePrintItem)
      .filter((row) => row.barcode);
    if (!rows.length) {
      toast.error('No barcode to print. Save the equipment so it gets a scan id.');
      return;
    }
    setPrintQueue(rows);
  };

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

  const columns = buildCatalogTableColumns<Machine>({
    dataColumns,
    segment: 'machines',
    basePath: '/catalog/machines',
    canUpdate,
    canDelete,
    onDelete: handleDelete,
    onPrint: (row) => openPrint([row]),
  });

  const tabBar = useMemo(
    () => (
      <div
        className="flex w-full flex-wrap items-center gap-1 border-b border-gray-100 pb-3"
        role="tablist"
        aria-label="Equipment type"
      >
        {([
          { id: 'machine' as const, label: 'Machine' },
          { id: 'table' as const, label: 'Table' },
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

  return (
    <>
      <Toaster position="top-right" />
      <CatalogListShell
        seoTitle="Machines & Configuration"
        title="Machines & Configuration"
        count={list.totalResults}
        searchQuery={list.searchQuery}
        onSearchChange={list.setSearchQuery}
        itemsPerPage={list.itemsPerPage}
        onItemsPerPageChange={(value) => {
          list.setItemsPerPage(value);
          list.setCurrentPage(1);
        }}
        helpContent={catalogHelpBlock(
          'Machines & Configuration',
          'Manage production machines and tables — floor, capacity, maintenance (machines), and supervisors.',
          [
            'Switch Machine / Table tabs to filter by equipment type',
            'Import via Excel (upsert by ID or code) — template matches the active tab',
            'Add, edit, or delete equipment',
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
        addHref={`/catalog/machines/add?role=${activeTab}`}
        addLabel="Add Equipment"
        toolbarHeader={tabBar}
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
              aria-label="Filter by floor"
              onClick={() => setFiltersOpen((open) => !open)}
            >
              <i className="ri-filter-3-line" aria-hidden />
              Filters
              {hasActiveFilters ? <span className="rounded-full bg-primary px-1.5 text-[9px] text-white">On</span> : null}
            </button>
            <button
              type="button"
              className="inline-flex items-center gap-1 rounded-md bg-primary px-2.5 py-1.5 text-[11px] font-bold text-white"
              aria-label={`Print ${entityLabel.toLowerCase()} barcodes`}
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
                  onClick={clearFilters}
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
        emptyIcon="ri-settings-3-line"
        emptyAddLabel="Add First Equipment"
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
