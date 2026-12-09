'use client';

import React, { memo, useCallback, useEffect, useMemo, useState } from 'react';
import Seo from '@/shared/layout-components/seo/seo';
import RequireCrudPermission from '@/shared/components/auth/RequireCrudPermission';
import { factoryRequest } from '@/shared/services/factoryApi';
import { CompletedQueueTable, CompletedRow } from './CompletedQueueTable';
import { ScanToOpen } from './ScanToOpen';
import { StationJobDrawer } from './StationJobDrawer';
import { EmptyQueue, QueueTabs } from './QueueTabs';

export interface ThreadHint {
  lines: { name: string; perPiece: number }[];
  perPiece: number;
}

export interface FloorBundle {
  id: string;
  barcode: string;
  orderId: string;
  lineId?: string;
  orderNumber: string;
  qty: number;
  finalGood: number;
  threadHint?: ThreadHint;
  packedQty?: number;
  packingSize?: number;
  rackCode: string;
  machineBarcode: string;
  containerBarcode: string;
  process: string;
  route: string;
}

interface FloorBoard {
  results: FloorBundle[];
  active: FloorBundle[];
  completed?: CompletedRow[];
  counts: { waiting: number; onStation: number; doneToday: number; onRack: number; completed?: number };
}

const EMPTY = { waiting: 0, onStation: 0, doneToday: 0, onRack: 0, completed: 0 };
const headClass = 'border border-gray-200 px-1.5 py-3 text-left text-[11px] font-bold uppercase tracking-wider text-[#495057]';
const cellClass = 'border border-gray-200 px-1.5 py-2.5 text-[12px] text-gray-900';

type StartMode = 'machine' | 'rack-machine' | 'none';
type PlaceMode = 'bundles' | 'container' | 'count' | 'packing';

/**
 * Catalog console for a bundle station: scan onto a machine, then put the bundle away.
 */
export function StationPage({
  title,
  permission,
  base,
  empty,
  miss,
  start,
  place,
  stationLabel,
  floorStage,
  thread,
}: {
  title: string;
  permission: string;
  base: string;
  empty: string;
  miss: string;
  start: StartMode;
  place: PlaceMode;
  stationLabel: string;
  /** Process.floor code for catalog machine filtering */
  floorStage: string;
  thread?: boolean;
}) {
  const [board, setBoard] = useState<FloorBoard>({ results: [], active: [], counts: EMPTY });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [scan, setScan] = useState('');
  const [job, setJob] = useState<FloorBundle | null>(null);

  const load = useCallback(async (opts?: { silent?: boolean }) => {
    if (!opts?.silent) setLoading(true);
    try {
      const data = await factoryRequest<FloorBoard>(`${base}/upcoming`);
      setBoard({
        results: data.results || [],
        active: data.active || [],
        completed: data.completed || [],
        counts: {
          ...EMPTY,
          ...(data.counts || {}),
          completed: data.counts?.completed ?? (data.completed?.length || 0),
        },
      });
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load bundles');
    } finally {
      if (!opts?.silent) setLoading(false);
    }
  }, [base]);

  useEffect(() => {
    load().catch(() => undefined);
  }, [load]);

  /**
   * Opens a bundle that is on this screen.
   * @param {string} code
   */
  const openScanned = (code: string) => {
    const needle = code.trim().toLowerCase();
    const match = [...board.results, ...board.active].find((row) => row.barcode.toLowerCase() === needle);
    if (!match) {
      setError(miss);
      return;
    }
    setJob(match);
    setError('');
  };

  const tiles = useMemo(
    () =>
      [
        ['waiting', 'Bundles waiting'],
        ['onStation', start === 'none' ? 'In progress' : `On the ${stationLabel.toLowerCase()}`],
        ['doneToday', 'Done today'],
        ['onRack', 'On a rack now'],
      ] as const,
    [start, stationLabel]
  );

  const openJob = useCallback((row: FloorBundle) => setJob(row), []);
  const refreshBoard = useCallback(() => load({ silent: true }), [load]);

  return (
    <RequireCrudPermission path={permission} action="read">
      <style>{'@media print { body * { visibility: hidden; } #bundle-label, #bundle-label * { visibility: visible; } #bundle-label { position: absolute; left: 0; top: 0; } }'}</style>
      <div className="main-content !p-[10px]">
        <Seo title={title} />
        <div className="relative border border-gray-100 bg-white shadow-sm">
          <div className="p-[10px]">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <div className="h-5 w-[3px] rounded-full bg-purple-600" />
                <h1 className="text-sm font-bold text-gray-800">{title}</h1>
                <span className="rounded bg-gray-100 px-1.5 py-0.5 text-[10px] font-bold text-gray-500">{board.counts.waiting}</span>
              </div>
              <button type="button" className="rounded border border-gray-200 bg-white px-3 py-1.5 text-[11px] font-bold text-[#495057] shadow-sm hover:bg-gray-50" onClick={() => load().catch(() => undefined)} disabled={loading}>
                Refresh
              </button>
            </div>
            <div className="mb-4 grid grid-cols-2 gap-2 md:grid-cols-4" aria-label={`${title} counts`}>
              {tiles.map(([key, label]) => (
                <div key={key} className="rounded border border-purple-100 bg-purple-50 px-3 py-2 text-purple-700">
                  <p className="text-[10px] font-bold uppercase tracking-wider">{label}</p>
                  <p className="text-sm font-bold text-gray-900">{board.counts[key]}</p>
                </div>
              ))}
            </div>
            <ScanToOpen
              id={`${base}-scan`}
              label="Bundle barcode"
              placeholder="Scan bundle"
              hint="Scan a bundle already on this floor, or click a row. Open stays off until there is a code."
              value={scan}
              onChange={(value) => {
                setScan(value);
                setError('');
              }}
              onSubmit={(code) => {
                openScanned(code);
                setScan('');
              }}
            />
            {error ? <p className="mb-3 text-[12px] text-red-600" role="alert">{error}</p> : null}
            {loading && !board.results.length && !board.active.length ? (
              <p className="py-16 text-center text-[11px] font-bold uppercase tracking-[0.2em] text-gray-400">Loading Data</p>
            ) : (
              <BundleTable rows={board.results} active={board.active} completed={board.completed || []} empty={empty} onOpen={openJob} />
            )}
          </div>
        </div>
        {job ? (
          <StationJobDrawer
            bundle={job}
            base={base}
            title={title}
            start={start}
            place={place}
            stationLabel={stationLabel}
            floorStage={floorStage}
            thread={thread}
            miss={miss}
            onClose={() => setJob(null)}
            onChanged={refreshBoard}
          />
        ) : null}
      </div>
    </RequireCrudPermission>
  );
}

/**
 * Waiting bundles and bundles already on the station.
 */
const BundleTable = memo(function BundleTable({
  rows,
  active,
  completed,
  empty,
  onOpen,
}: {
  rows: FloorBundle[];
  active: FloorBundle[];
  completed: CompletedRow[];
  empty: string;
  onOpen: (row: FloorBundle) => void;
}) {
  return (
    <QueueTabs
      upcomingCount={rows.length}
      receivedCount={active.length}
      completedCount={completed.length}
      upcoming={(
      <div className="min-h-[240px] overflow-x-auto">
        <table className="w-full border-collapse border border-gray-200">
          <thead>
            <tr className="bg-gray-50/30">
              {['Bundle', 'Order', 'Qty', 'Rack'].map((label) => (
                <th key={label} className={headClass}>{label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length ? rows.map((row) => (
              <tr key={row.id}>
                <td className={cellClass}><button type="button" className="font-mono font-medium text-purple-600 hover:text-purple-700" onClick={() => onOpen(row)}>{row.barcode}</button></td>
                <td className={cellClass}>{row.orderNumber || row.orderId.slice(-6)}</td>
                <td className={cellClass}>{row.finalGood || row.qty}</td>
                <td className={cellClass}>{row.rackCode || row.containerBarcode || '—'}</td>
              </tr>
            )) : (
              <tr><td colSpan={4} className="border border-gray-200 py-16 text-center text-[11px] text-gray-400">{empty}</td></tr>
            )}
          </tbody>
        </table>
      </div>
      )}
      received={active.length ? (
        <div>
          <table className="w-full border-collapse border border-gray-200">
            <tbody>
              {active.map((row) => (
                <tr key={row.id}>
                  <td className={cellClass}><button type="button" className="font-mono font-medium text-purple-600" onClick={() => onOpen(row)}>{row.barcode}</button></td>
                  <td className={cellClass}>{row.orderNumber}</td>
                  <td className={cellClass}>{row.finalGood || row.qty}</td>
                  <td className={cellClass}>{row.machineBarcode || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyQueue text="Nothing is on the table. Finished work is under Completed." />
      )}
      completed={<CompletedQueueTable rows={completed} codeLabel="Bundle" qtyIsTransferable />}
    />
  );
});
