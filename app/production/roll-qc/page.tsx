'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import Seo from '@/shared/layout-components/seo/seo';
import RequireCrudPermission from '@/shared/components/auth/RequireCrudPermission';
import { factoryRequest } from '@/shared/services/factoryApi';
import { listProductionRacks, ProductionRack } from '@/shared/services/phase3CatalogService';
import { CompletedQueueTable, CompletedRow } from '@/app/production/floor/shared/CompletedQueueTable';
import { EmptyQueue, QueueTab, QueueTabs } from '@/app/production/floor/shared/QueueTabs';
import { ScanToOpen } from '@/app/production/floor/shared/ScanToOpen';
import { FloorActionModal, FloorDialog } from '@/app/production/floor/shared/FloorActionModal';
import { floorActionClass, PickOrScan, rackDisplay } from '@/app/production/floor/shared/floorStepUi';

interface RollQcRow {
  rollBarcode: string;
  rollCode: string;
  orderId: string;
  orderNumber: string;
  lineId?: string;
  factoryCode?: string;
  articleName?: string;
  fabricName: string;
  qtyMeters: number;
  issuedAt: string;
  floorQcStatus: 'pending' | 'passed' | 'rejected';
  floorQcBy: string;
  floorQcRemarks: string;
  productionRackCode: string;
}

interface RollQcBoard {
  results: RollQcRow[];
  issued: RollQcRow[];
  rejected: RollQcRow[];
  completed?: CompletedRow[];
  counts: {
    waiting: number;
    issued: number;
    rejected: number;
    passedToday: number;
    rejectedToday: number;
    completed?: number;
  };
}

const ISSUED_TILES = [
  ['issued', 'Issued rolls', 'border-sky-100 bg-sky-50 text-sky-700'],
] as const;

const QC_TILES = [
  ['waiting', 'On a rack', 'border-amber-200 bg-amber-50 text-amber-700'],
  ['passedToday', 'Valid today', 'border-emerald-100 bg-emerald-50 text-emerald-700'],
  ['rejected', 'Not valid', 'border-red-100 bg-red-50 text-red-700'],
] as const;

const pageTabOn = 'rounded bg-purple-600 px-3 py-1.5 text-[11px] font-bold text-white';
const pageTabOff = 'rounded border border-gray-200 bg-white px-3 py-1.5 text-[11px] font-bold text-[#495057] hover:bg-gray-50';

const EMPTY_COUNTS = { waiting: 0, issued: 0, rejected: 0, passedToday: 0, rejectedToday: 0, completed: 0 };
const headClass = 'border border-gray-200 px-1.5 py-3 text-left text-[11px] font-bold uppercase tracking-wider text-[#495057]';
const cellClass = 'border border-gray-200 px-1.5 py-2.5 text-[12px] text-gray-900';

/**
 * Factory code and article name from the issue.
 */
function articleOf(roll: RollQcRow): string {
  const parts = [roll.factoryCode, roll.articleName].map((part) => (part || '').trim()).filter(Boolean);
  return parts.join(' ') || '—';
}

/**
 * Formats an issue timestamp for the waiting table.
 */
const issuedLabel = (value: string) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString();
};

/**
 * Two screens. Issued rolls places fabric on a rack. Rolls QC marks valid (asks for roll-validity rack) or not valid.
 */
export default function RollQcPage() {
  const [board, setBoard] = useState<RollQcBoard>({ results: [], issued: [], rejected: [], counts: EMPTY_COUNTS });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [scan, setScan] = useState('');
  const [screen, setScreen] = useState<'issued' | 'qc'>('issued');
  const [qcTab, setQcTab] = useState<QueueTab>('upcoming');
  const [job, setJob] = useState<RollQcRow | null>(null);
  const [mode, setMode] = useState<'place' | 'decide'>('place');
  const [destination, setDestination] = useState('');
  const [racks, setRacks] = useState<ProductionRack[]>([]);
  const [remarks, setRemarks] = useState('');
  const [saving, setSaving] = useState('');
  const [dialog, setDialog] = useState<FloorDialog | null>(null);
  const [pendingDecision, setPendingDecision] = useState<'pass' | 'reject'>('pass');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await factoryRequest<RollQcBoard>('/production/roll-qc/upcoming');
      setBoard({
        results: data.results || [],
        issued: data.issued || [],
        rejected: data.rejected || [],
        completed: data.completed || [],
        counts: {
          ...EMPTY_COUNTS,
          ...(data.counts || {}),
          issued: data.counts?.issued ?? (data.issued?.length || 0),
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
    listProductionRacks({ page: 1, limit: 200, status: 'active', floor: 'roll-validity' })
      .then((page) =>
        setRacks(
          (page.results || []).filter(
            (row) => row.floor === 'roll-validity' && row.stockType === 'floor-roll',
          ),
        ),
      )
      .catch(() => setRacks([]));
  }, [load]);

  /**
   * Opens place-on-rack or the pass or reject panel for one row.
   */
  const openRoll = (row: RollQcRow, next: 'place' | 'decide', nextTab?: QueueTab) => {
    setJob(row);
    setMode(next);
    if (next === 'place') setScreen('issued');
    else {
      setScreen('qc');
      if (nextTab) setQcTab(nextTab);
    }
    setDestination(next === 'decide' ? row.productionRackCode || '' : '');
    setRemarks(row.floorQcRemarks || '');
    setDialog(null);
    setError(next === 'decide' && row.floorQcStatus === 'rejected' ? 'That roll is already marked not valid.' : '');
  };

  /**
   * Opens the job for a scanned roll barcode or roll code.
   */
  const openScanned = (code: string) => {
    const needle = code.trim().toLowerCase();
    const matches = (row: RollQcRow) => row.rollBarcode.toLowerCase() === needle || row.rollCode.toLowerCase() === needle;
    const unracked = board.issued.find(matches);
    if (unracked) {
      openRoll(unracked, 'place');
      return;
    }
    const waiting = board.results.find(matches);
    if (waiting) {
      openRoll(waiting, 'decide');
      return;
    }
    const rejected = board.rejected.find(matches);
    if (rejected) {
      openRoll(rejected, 'decide', 'received');
      return;
    }
    setError('That roll is not waiting here. Issue it to an open order on Fabric issue, then refresh.');
  };

  /**
   * Asks before this roll goes onto a production rack.
   */
  const askPlace = () => {
    if (!job) return;
    if (!destination.trim()) {
      setDialog({ kind: 'error', message: 'Pick or scan a production rack first.' });
      return;
    }
    const label = job.rollCode || job.rollBarcode;
    setDialog({
      kind: 'confirm',
      action: 'place',
      title: 'Place this roll?',
      message: `${label} will go on production rack ${rackDisplay(racks, destination)}. It stays there until QC picks it onto the floor.`,
      confirm: 'Place roll',
    });
  };

  /**
   * Stores the issued roll on the scanned production rack.
   */
  const confirmPlace = async () => {
    if (!job) return;
    setSaving('place');
    setError('');
    const label = job.rollCode || job.rollBarcode;
    try {
      const saved = await factoryRequest<{ alreadyThere?: boolean; productionRackCode?: string }>('/production/roll-qc/place', {
        method: 'POST',
        body: JSON.stringify({ orderId: job.orderId, rollBarcode: job.rollBarcode, rackCode: destination.trim() }),
      });
      const where = rackDisplay(racks, saved.productionRackCode || destination);
      setJob(null);
      setDestination('');
      setDialog({
        kind: 'success',
        title: saved.alreadyThere ? 'Already on this rack' : 'Roll is on the rack',
        message: saved.alreadyThere ? `${label} is already on ${where}.` : `${label} is on ${where}. QC picks it off that rack for the floor.`,
      });
      await load();
    } catch (err) {
      setDialog({ kind: 'error', message: err instanceof Error ? err.message : 'Could not put this roll on the rack' });
    } finally {
      setSaving('');
    }
  };

  /**
   * Asks before QC decision. Valid requires a roll-validity rack to place on.
   */
  const askDecide = (action: 'pass' | 'reject') => {
    if (!job) return;
    if (action === 'pass' && !destination.trim()) {
      setDialog({ kind: 'error', message: 'Pick or scan the rack you are placing this roll on.' });
      return;
    }
    const label = job.rollCode || job.rollBarcode;
    const rackLabel = rackDisplay(racks, destination || job.productionRackCode);
    setDialog({
      kind: 'confirm',
      action: 'start',
      title: action === 'pass' ? 'Mark this roll valid?' : 'Mark this roll not valid?',
      message: action === 'pass'
        ? `${label} will be marked valid and placed on ${rackLabel}.`
        : `${label} will be marked not valid. It will not go into production.`,
      confirm: action === 'pass' ? 'Valid' : 'Not valid',
    });
    setPendingDecision(action);
  };

  /**
   * Saves a pass (with rack) or reject and refreshes the queue.
   */
  const decide = async (action: 'pass' | 'reject') => {
    if (!job) return;
    setSaving(action);
    setError('');
    const label = job.rollCode || job.rollBarcode;
    const rackLabel = rackDisplay(racks, destination);
    try {
      await factoryRequest(`/production/roll-qc/${action}`, {
        method: 'POST',
        body: JSON.stringify({
          orderId: job.orderId,
          rollBarcode: job.rollBarcode,
          remarks: remarks.trim(),
          ...(action === 'pass' ? { rackCode: destination.trim() } : {}),
        }),
      });
      setJob(null);
      setRemarks('');
      setDestination('');
      setScan('');
      setDialog({
        kind: 'success',
        title: action === 'pass' ? 'Roll is valid' : 'Roll is not valid',
        message: action === 'pass'
          ? `${label} is on ${rackLabel}. It can go to vertical cutting.`
          : `${label} is marked not valid.`,
      });
      await load();
    } catch (err) {
      setDialog({ kind: 'error', message: err instanceof Error ? err.message : `Could not ${action} this roll` });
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
                <span className="rounded bg-gray-100 px-1.5 py-0.5 text-[10px] font-bold text-gray-500">
                  {screen === 'issued' ? board.counts.issued : board.counts.waiting}
                </span>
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
            <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label="Roll validity">
              <button
                type="button"
                role="tab"
                aria-selected={screen === 'issued'}
                className={screen === 'issued' ? pageTabOn : pageTabOff}
                onClick={() => {
                  setScreen('issued');
                  if (mode === 'decide') setJob(null);
                }}
              >
                Issued rolls
                <span className={`ml-1.5 rounded px-1.5 py-0.5 text-[10px] ${screen === 'issued' ? 'bg-white/20' : 'bg-gray-100 text-gray-500'}`}>
                  {board.counts.issued}
                </span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={screen === 'qc'}
                className={screen === 'qc' ? pageTabOn : pageTabOff}
                onClick={() => {
                  setScreen('qc');
                  if (mode === 'place') setJob(null);
                }}
              >
                Rolls QC
                <span className={`ml-1.5 rounded px-1.5 py-0.5 text-[10px] ${screen === 'qc' ? 'bg-white/20' : 'bg-gray-100 text-gray-500'}`}>
                  {board.counts.waiting}
                </span>
              </button>
            </div>
            <div className="mb-4 grid grid-cols-2 gap-2 md:grid-cols-3" aria-label="Roll validity counts">
              {(screen === 'issued' ? ISSUED_TILES : QC_TILES).map(([key, label, tone]) => (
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
              hint={
                screen === 'issued'
                  ? 'These rolls are already issued to an order and article. Scan one, then a production rack, to put it away.'
                  : 'Scan a roll on a production rack. Mark Valid and pick the roll-validity rack you are placing it on.'
              }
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
            {screen === 'issued' && job && mode === 'place' ? (
              <section className="mb-4 rounded border border-gray-200 bg-gray-50 p-3" aria-label="Place roll">
                <RollFacts roll={job} />
                <form
                  className="grid gap-3"
                  onSubmit={(event) => {
                    event.preventDefault();
                    askPlace();
                  }}
                >
                  <PickOrScan
                    id="rollRack"
                    label="Production rack"
                    hint="Roll validity racks only (RQV). Scan the rack barcode or pick it."
                    value={destination}
                    onChange={setDestination}
                    options={racks.map((rack) => ({ id: rack.id, value: rack.code, label: rack.code }))}
                    empty={
                      <p className="text-[12px] text-gray-600">
                        No roll-validity racks yet.{' '}
                        <Link className="font-bold text-purple-600" href="/catalog/production-racks">
                          Add a rack
                        </Link>{' '}
                        for floor Roll validity (RQV).
                      </p>
                    }
                  />
                  <div className="flex flex-wrap gap-2">
                    <button type="submit" className={floorActionClass} disabled={Boolean(saving) || !destination.trim()}>
                      {saving === 'place' ? 'Saving…' : 'Place this roll'}
                    </button>
                    <button
                      type="button"
                      className="rounded border border-gray-200 bg-white px-3 py-1.5 text-[11px] font-bold text-[#495057]"
                      onClick={() => setJob(null)}
                    >
                      Close
                    </button>
                  </div>
                </form>
              </section>
            ) : null}
            {screen === 'qc' && job && mode === 'decide' ? (
              <section className="mb-4 rounded border border-gray-200 bg-gray-50 p-3" aria-label="Roll decision">
                <RollFacts roll={job} rack={job.productionRackCode ? rackDisplay(racks, job.productionRackCode) : ''} />
                <div className="mb-3">
                  <PickOrScan
                    id="rollQcRack"
                    label="Place on rack"
                    hint="Roll validity floor racks. Required when marking Valid."
                    value={destination}
                    onChange={setDestination}
                    options={racks.map((rack) => ({ id: rack.id, value: rack.code, label: rack.code }))}
                    empty={
                      <p className="text-[12px] text-gray-600">
                        No roll-validity racks yet.{' '}
                        <Link className="font-bold text-purple-600" href="/catalog/production-racks">
                          Add a rack
                        </Link>{' '}
                        for floor Roll validity (RQV).
                      </p>
                    }
                  />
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
                    disabled={Boolean(saving) || job.floorQcStatus === 'rejected' || !destination.trim()}
                    title={destination.trim() ? 'Mark valid and place on this rack' : 'Pick a rack first'}
                    onClick={() => askDecide('pass')}
                  >
                    {saving === 'pass' ? 'Saving…' : 'Valid'}
                  </button>
                  <button
                    type="button"
                    className="rounded border border-red-200 bg-white px-3 py-1.5 text-[11px] font-bold text-red-700 disabled:opacity-60"
                    disabled={Boolean(saving) || job.floorQcStatus === 'rejected'}
                    title="Mark this roll not valid"
                    onClick={() => askDecide('reject')}
                  >
                    {saving === 'reject' ? 'Saving…' : 'Not valid'}
                  </button>
                  <button
                    type="button"
                    className="rounded border border-gray-200 bg-white px-3 py-1.5 text-[11px] font-bold text-[#495057]"
                    onClick={() => {
                      setJob(null);
                      setRemarks('');
                      setDestination('');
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
            {loading && !board.results.length && !board.issued.length && !board.rejected.length ? (
              <div className="flex flex-col items-center py-20">
                <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-purple-600 opacity-50" />
                <p className="mt-3 text-[10px] font-bold uppercase tracking-[0.2em] text-gray-400">Loading Data</p>
              </div>
            ) : (
              screen === 'issued' ? (
                <RollTable
                  rolls={board.issued}
                  empty="No roll is issued to an open order. Issue fabric against an order and article first."
                  onOpen={(row) => openRoll(row, 'place')}
                />
              ) : (
              <QueueTabs
                activeTab={qcTab}
                onTabChange={setQcTab}
                upcomingCount={board.results.length}
                receivedCount={board.rejected.length}
                completedCount={board.counts.completed || 0}
                upcomingLabel="On a rack"
                receivedLabel="Not valid"
                completedLabel="Decided"
                upcoming={(
                  <RollTable
                    rolls={board.results}
                    empty="No roll is on a production rack. Place one from Issued rolls first."
                    showRack
                    onOpen={(row) => openRoll(row, 'decide')}
                  />
                )}
                received={<RollTable rolls={board.rejected} empty="No roll is marked not valid." onOpen={(row) => openRoll(row, 'decide', 'received')} />}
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
              )
            )}
          </div>
        </div>
      </div>
      <FloorActionModal
        dialog={dialog}
        busy={Boolean(saving)}
        onConfirm={() => {
          if (dialog?.kind !== 'confirm') return;
          const run = dialog.action === 'place' ? confirmPlace : () => decide(pendingDecision);
          run().catch(() => undefined);
        }}
        onClose={() => {
          if (!saving) setDialog(null);
        }}
      />
    </RequireCrudPermission>
  );
}

/**
 * Roll, order, fabric, and metres for the open panel.
 */
function RollFacts({ roll, rack }: { roll: RollQcRow; rack?: string }) {
  return (
    <div className="mb-3 grid grid-cols-2 gap-3 md:grid-cols-4">
      <div>
        <p className="text-[10px] font-bold uppercase tracking-wider text-gray-500">Roll</p>
        <p className="text-[12px] font-medium text-gray-900">{roll.rollCode || roll.rollBarcode}</p>
      </div>
      <div>
        <p className="text-[10px] font-bold uppercase tracking-wider text-gray-500">Order</p>
        <p className="text-[12px] text-gray-900">{roll.orderNumber || roll.orderId.slice(-6)}</p>
      </div>
      <div>
        <p className="text-[10px] font-bold uppercase tracking-wider text-gray-500">Article</p>
        <p className="text-[12px] text-gray-900">{articleOf(roll)}</p>
      </div>
      <div>
        <p className="text-[10px] font-bold uppercase tracking-wider text-gray-500">Fabric</p>
        <p className="text-[12px] text-gray-900">{roll.fabricName || '—'}</p>
      </div>
      <div>
        <p className="text-[10px] font-bold uppercase tracking-wider text-gray-500">Metres</p>
        <p className="text-[12px] text-gray-900">{roll.qtyMeters || '—'}</p>
      </div>
      {rack ? (
        <div>
          <p className="text-[10px] font-bold uppercase tracking-wider text-gray-500">Rack</p>
          <p className="text-[12px] text-gray-900">{rack}</p>
        </div>
      ) : null}
    </div>
  );
}

/**
 * One queue of rolls. A row opens place or the pass or reject panel.
 */
function RollTable({
  rolls,
  empty,
  showRack = false,
  onOpen,
}: {
  rolls: RollQcRow[];
  empty: string;
  showRack?: boolean;
  onOpen: (roll: RollQcRow) => void;
}) {
  if (!rolls.length) return <EmptyQueue text={empty} />;
  const headers = showRack
    ? ['Roll', 'Order', 'Article', 'Fabric', 'Metres', 'Rack', 'Issued']
    : ['Roll', 'Order', 'Article', 'Fabric', 'Metres', 'Issued'];
  return (
    <div className="min-h-[300px] overflow-x-auto">
      <table className="w-full border-collapse border border-gray-200">
        <thead>
          <tr className="bg-gray-50/30">
            {headers.map((label, index) => (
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
              <td className={cellClass}>{articleOf(roll)}</td>
              <td className={`${cellClass} text-gray-600`}>{roll.fabricName || '—'}</td>
              <td className={cellClass}>{roll.qtyMeters || '—'}</td>
              {showRack ? <td className={cellClass}>{roll.productionRackCode || '—'}</td> : null}
              <td className={`${cellClass} pr-[10px] text-gray-600`}>{issuedLabel(roll.issuedAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
