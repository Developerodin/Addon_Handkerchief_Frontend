'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Seo from '@/shared/layout-components/seo/seo';
import RequireCrudPermission from '@/shared/components/auth/RequireCrudPermission';
import { factoryRequest } from '@/shared/services/factoryApi';
import { CompletedQueueTable, CompletedRow } from '@/app/production/floor/shared/CompletedQueueTable';
import { EmptyQueue, QueueTabs } from '@/app/production/floor/shared/QueueTabs';
import { ScanToOpen } from '@/app/production/floor/shared/ScanToOpen';

interface RollQcRow {
  rollBarcode: string;
  rollCode: string;
  orderId: string;
  orderNumber: string;
  fabricName: string;
  qtyMeters: number;
  issuedAt: string;
  floorQcStatus: 'pending' | 'passed' | 'rejected';
  floorQcBy: string;
  floorQcRemarks: string;
}

interface RollQcBoard {
  results: RollQcRow[];
  rejected: RollQcRow[];
  completed?: CompletedRow[];
  counts: {
    waiting: number;
    rejected: number;
    passedToday: number;
    rejectedToday: number;
    completed?: number;
  };
}

const TILES = [
  ['waiting', 'Rolls waiting', 'border-amber-200 bg-amber-50 text-amber-700'],
  ['passedToday', 'Valid today', 'border-emerald-100 bg-emerald-50 text-emerald-700'],
  ['rejected', 'Not valid', 'border-red-100 bg-red-50 text-red-700'],
  ['rejectedToday', 'Not valid today', 'border-rose-100 bg-rose-50 text-rose-700'],
] as const;

const EMPTY_COUNTS = { waiting: 0, rejected: 0, passedToday: 0, rejectedToday: 0, completed: 0 };
const headClass = 'border border-gray-200 px-1.5 py-3 text-left text-[11px] font-bold uppercase tracking-wider text-[#495057]';
const cellClass = 'border border-gray-200 px-1.5 py-2.5 text-[12px] text-gray-900';

/**
 * Formats an issue timestamp for the waiting table.
 */
const issuedLabel = (value: string) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString();
};

/**
 * Issued rolls that still need a pass or a reject before vertical cutting.
 */
export default function RollQcPage() {
  const [board, setBoard] = useState<RollQcBoard>({ results: [], rejected: [], counts: EMPTY_COUNTS });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [scan, setScan] = useState('');
  const [job, setJob] = useState<RollQcRow | null>(null);
  const [remarks, setRemarks] = useState('');
  const [saving, setSaving] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await factoryRequest<RollQcBoard>('/production/roll-qc/upcoming');
      setBoard({
        results: data.results || [],
        rejected: data.rejected || [],
        completed: data.completed || [],
        counts: {
          ...EMPTY_COUNTS,
          ...(data.counts || {}),
          completed: data.counts?.completed ?? (data.completed?.length || 0),
        },
      });
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load rolls');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load().catch(() => undefined);
  }, [load]);

  /**
   * Opens the pass or reject panel for one row.
   */
  const openRoll = (row: RollQcRow) => {
    setJob(row);
    setRemarks(row.floorQcRemarks || '');
    setError(row.floorQcStatus === 'rejected' ? 'That roll is already marked not valid.' : '');
  };

  /**
   * Opens the job for a scanned roll barcode or roll code.
   */
  const openScanned = (code: string) => {
    const needle = code.trim().toLowerCase();
    const waiting = board.results.find(
      (row) => row.rollBarcode.toLowerCase() === needle || row.rollCode.toLowerCase() === needle
    );
    if (waiting) {
      openRoll(waiting);
      return;
    }
    const rejected = board.rejected.find(
      (row) => row.rollBarcode.toLowerCase() === needle || row.rollCode.toLowerCase() === needle
    );
    if (rejected) {
      openRoll(rejected);
      return;
    }
    setError('That roll is not waiting here. Issue it to an open order on Fabric issue, then refresh.');
  };

  /**
   * Saves a pass or a reject and refreshes the queue.
   */
  const decide = async (action: 'pass' | 'reject') => {
    if (!job) return;
    setSaving(action);
    setError('');
    try {
      await factoryRequest(`/production/roll-qc/${action}`, {
        method: 'POST',
        body: JSON.stringify({
          orderId: job.orderId,
          rollBarcode: job.rollBarcode,
          remarks: remarks.trim(),
        }),
      });
      setJob(null);
      setRemarks('');
      setScan('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : `Could not ${action} this roll`);
    } finally {
      setSaving('');
    }
  };

  return (
    <RequireCrudPermission path="Production / Roll validity" action="read">
      <div className="main-content !p-[10px]">
        <Seo title="Roll validity" />
        <div className="relative border border-gray-100 bg-white shadow-sm">
          <div className="p-[10px]">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <div className="h-5 w-[3px] rounded-full bg-purple-600" />
                <h1 className="text-sm font-bold text-gray-800">Roll validity</h1>
                <span className="rounded bg-gray-100 px-1.5 py-0.5 text-[10px] font-bold text-gray-500">{board.counts.waiting}</span>
              </div>
              <button
                type="button"
                className="flex items-center gap-1.5 rounded border border-gray-200 bg-white px-3 py-1.5 text-[11px] font-bold text-[#495057] shadow-sm hover:bg-gray-50 disabled:opacity-60"
                onClick={() => load().catch(() => undefined)}
                disabled={loading}
              >
                <i className={`ri-refresh-line text-xs ${loading ? 'animate-spin' : ''}`} aria-hidden /> Refresh
              </button>
            </div>
            <div className="mb-4 grid grid-cols-2 gap-2 md:grid-cols-4" aria-label="Roll validity counts">
              {TILES.map(([key, label, tone]) => (
                <div key={key} className={`rounded border px-3 py-2 ${tone}`}>
                  <p className="text-[10px] font-bold uppercase tracking-wider">{label}</p>
                  <p className="text-sm font-bold text-gray-900">{board.counts[key]}</p>
                </div>
              ))}
            </div>
            <ScanToOpen
              id="rollQcScan"
              label="Roll barcode"
              placeholder="Scan roll"
              hint="Before this roll goes into production, mark it valid or not valid. Scan an issued roll, or click a row."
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
            {job ? (
              <section className="mb-4 rounded border border-gray-200 bg-gray-50 p-3" aria-label="Roll decision">
                <div className="mb-3 grid grid-cols-2 gap-3 md:grid-cols-4">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-gray-500">Roll</p>
                    <p className="text-[12px] font-medium text-gray-900">{job.rollCode || job.rollBarcode}</p>
                  </div>
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-gray-500">Order</p>
                    <p className="text-[12px] text-gray-900">{job.orderNumber || job.orderId.slice(-6)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-gray-500">Fabric</p>
                    <p className="text-[12px] text-gray-900">{job.fabricName || '—'}</p>
                  </div>
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-gray-500">Metres</p>
                    <p className="text-[12px] text-gray-900">{job.qtyMeters || '—'}</p>
                  </div>
                </div>
                <label className="mb-1 block text-[11px] font-bold text-[#495057]" htmlFor="rollQcRemarks">
                  Remarks
                </label>
                <textarea
                  id="rollQcRemarks"
                  className="mb-3 w-full rounded border border-gray-200 px-2 py-1.5 text-[12px] text-gray-900"
                  rows={2}
                  value={remarks}
                  onChange={(event) => setRemarks(event.target.value)}
                  placeholder="Optional note for this check"
                />
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="rounded bg-purple-600 px-3 py-1.5 text-[11px] font-bold text-white disabled:opacity-60"
                    disabled={Boolean(saving) || job.floorQcStatus === 'rejected'}
                    onClick={() => decide('pass').catch(() => undefined)}
                  >
                    {saving === 'pass' ? 'Saving…' : 'Valid'}
                  </button>
                  <button
                    type="button"
                    className="rounded border border-red-200 bg-white px-3 py-1.5 text-[11px] font-bold text-red-700 disabled:opacity-60"
                    disabled={Boolean(saving) || job.floorQcStatus === 'rejected'}
                    onClick={() => decide('reject').catch(() => undefined)}
                  >
                    {saving === 'reject' ? 'Saving…' : 'Not valid'}
                  </button>
                  <button
                    type="button"
                    className="rounded border border-gray-200 bg-white px-3 py-1.5 text-[11px] font-bold text-[#495057]"
                    onClick={() => {
                      setJob(null);
                      setRemarks('');
                    }}
                  >
                    Close
                  </button>
                </div>
              </section>
            ) : null}
            {error ? (
              <p className="mb-3 text-[12px] text-red-600" role="alert">
                {error}
              </p>
            ) : null}
            {loading && !board.results.length && !board.rejected.length ? (
              <div className="flex flex-col items-center py-20">
                <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-purple-600 opacity-50" />
                <p className="mt-3 text-[10px] font-bold uppercase tracking-[0.2em] text-gray-400">Loading Data</p>
              </div>
            ) : (
              <QueueTabs
                upcomingCount={board.results.length}
                receivedCount={board.rejected.length}
                completedCount={board.counts.completed || 0}
                receivedLabel="Not valid"
                completedLabel="Decided"
                upcoming={<RollTable rolls={board.results} empty="No issued roll is waiting to be marked valid for production." onOpen={openRoll} />}
                received={<RollTable rolls={board.rejected} empty="No roll is marked not valid." onOpen={openRoll} />}
                completed={(
                  <CompletedQueueTable
                    rows={board.completed || []}
                    codeLabel="Roll"
                    getCode={(row) => row.rollBarcode || '—'}
                    emptyText="No roll has been marked valid or not valid in the last two weeks."
                    showQty={false}
                  />
                )}
              />
            )}
          </div>
        </div>
      </div>
    </RequireCrudPermission>
  );
}

/**
 * One queue of rolls. A row opens the pass or reject panel.
 */
function RollTable({
  rolls,
  empty,
  onOpen,
}: {
  rolls: RollQcRow[];
  empty: string;
  onOpen: (roll: RollQcRow) => void;
}) {
  if (!rolls.length) return <EmptyQueue text={empty} />;
  return (
    <div className="min-h-[300px] overflow-x-auto">
      <table className="w-full border-collapse border border-gray-200">
        <thead>
          <tr className="bg-gray-50/30">
            {['Roll', 'Order', 'Fabric', 'Metres', 'Issued'].map((label, index) => (
              <th key={label} className={`${headClass} ${index === 0 ? 'pl-[10px]' : ''}`}>
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rolls.map((roll) => (
            <tr key={roll.rollBarcode} className="transition-colors hover:bg-gray-50/50">
              <td className={`${cellClass} pl-[10px]`}>
                <button
                  type="button"
                  className="font-medium text-purple-600 hover:text-purple-700"
                  onClick={() => onOpen(roll)}
                >
                  {roll.rollCode || roll.rollBarcode}
                </button>
              </td>
              <td className={cellClass}>{roll.orderNumber || roll.orderId.slice(-6)}</td>
              <td className={`${cellClass} text-gray-600`}>{roll.fabricName || '—'}</td>
              <td className={cellClass}>{roll.qtyMeters || '—'}</td>
              <td className={`${cellClass} pr-[10px] text-gray-600`}>{issuedLabel(roll.issuedAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
