'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { FactoryDrawer, DrawerSection } from '@/shared/components/factory/FactoryDrawer';
import { factoryRequest } from '@/shared/services/factoryApi';
import { listProductionRacks, Machine, ProductionRack } from '@/shared/services/phase3CatalogService';
import { floorEquipmentFilter } from '@/shared/constants/productionFloors';
import { loadFloorMachines } from '../shared/floorCatalogCache';
import { floorActionClass, groupSameJob, NextFloor, PickOrScan, racksOnFloor } from '../shared/floorStepUi';
import { HemPiece } from './types';

const EMPTY_THREAD = { lines: [], perPiece: 0 };

/**
 * Starts vertical hemming on racked half-moon pieces and records the sewing thread used.
 */
export function HemJobDrawer({
  piece,
  queue = [],
  onClose,
  onChanged,
}: {
  piece: HemPiece | null;
  queue?: HemPiece[];
  onClose: () => void;
  onChanged: () => Promise<void>;
}) {
  const [pieces, setPieces] = useState<HemPiece[]>([]);
  const [step, setStep] = useState<'start' | 'away' | 'done'>('start');
  const [rackCode, setRackCode] = useState('');
  const [machineBarcode, setMachineBarcode] = useState('');
  const [destination, setDestination] = useState('');
  const [machines, setMachines] = useState<Machine[]>([]);
  const [racks, setRacks] = useState<ProductionRack[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const thread = pieces[0]?.sewingThread || EMPTY_THREAD;
  const expected = thread.perPiece * pieces.length;

  const jobKey = piece?.barcode || '';

  useEffect(() => {
    if (!jobKey || !piece) return;
    const pool = queue.length ? queue : [piece];
    setPieces(groupSameJob(piece, pool));
    setStep(piece.status === 'in-work' ? 'away' : 'start');
    setRackCode(piece.rackCode || '');
    setMachineBarcode(piece.status === 'in-work' ? piece.machineBarcode || '' : '');
    setDestination('');
    setError('');
    Promise.all([
      loadFloorMachines(floorEquipmentFilter('vertical-hem')),
      listProductionRacks({ page: 1, limit: 200, status: 'active' }),
    ])
      .then(([machineRows, rackPage]) => {
        setMachines(machineRows.filter((row) => row.barcode));
        setRacks((rackPage.results || []).filter((row) => row.stockType === 'pieces'));
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Could not load machines'));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset only when a different piece is opened
  }, [jobKey]);

  if (!piece) return null;
  const nextRacks = racksOnFloor(racks, 'single-piece-cutting', 'pieces');

  /**
   * Moves the selected pieces from the rack onto the machine.
   */
  const start = async () => {
    setLoading(true);
    setError('');
    try {
      await factoryRequest('/production/vertical-hem/start', {
        method: 'POST',
        body: JSON.stringify({
          pieceBarcodes: pieces.map((row) => row.barcode),
          rackCode: rackCode.trim(),
          machineBarcode: machineBarcode.trim(),
        }),
      });
      setStep('away');
      setDestination('');
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start vertical hemming');
    } finally {
      setLoading(false);
    }
  };

  /**
   * Records the hem, the thread used, and the rack the pieces go back to.
   */
  const place = async () => {
    if (!destination.trim()) {
      setError('Rack is required');
      return;
    }
    setLoading(true);
    setError('');
    try {
      await factoryRequest('/production/vertical-hem/place', {
        method: 'POST',
        body: JSON.stringify({
          pieceBarcodes: pieces.map((row) => row.barcode),
          rackCode: destination.trim(),
          threadQuantity: expected,
        }),
      });
      setStep('done');
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not put pieces on the rack');
    } finally {
      setLoading(false);
    }
  };

  return (
    <FactoryDrawer open title="Vertical hemming" subtitle={piece.orderNumber || piece.orderId.slice(-6)} onClose={onClose}>
      <DrawerSection title="Pieces">
        <ul className="grid gap-2 p-3">
          {pieces.map((row) => (
            <li key={row.barcode} className="text-[12px] text-gray-900">
              <span className="font-mono font-bold">{row.barcode}</span>
              <span className="text-gray-600"> · roll {row.rollBarcode || '—'} · {row.orderNumber || row.orderId.slice(-6)}</span>
            </li>
          ))}
        </ul>
      </DrawerSection>
      {pieces.length > 1 ? (
        <p className="px-3 text-[12px] text-gray-600">These {pieces.length} pieces move together. One start, one rack.</p>
      ) : null}
      {step === 'start' ? (
        <DrawerSection title="Start">
          <form
            className="grid gap-3 p-3"
            onSubmit={(event) => {
              event.preventDefault();
              start().catch(() => undefined);
            }}
          >
            <label className="text-[11px] font-bold text-[#495057]" htmlFor="hemRack">
              Current rack
            </label>
            <input
              id="hemRack"
              aria-label="Current rack"
              className="w-full cursor-not-allowed rounded border border-gray-200 bg-gray-50 px-3 py-1.5 text-[11px] font-medium text-[#495057]"
              value={rackCode}
              autoComplete="off"
              readOnly
              disabled
            />
            <PickOrScan
              id="hemMachine"
              label="Machine"
              hint="This floor only. A machine from the previous floor is not filled in."
              value={machineBarcode}
              onChange={setMachineBarcode}
              options={machines.map((machine) => ({ id: machine.id, value: machine.barcode || '', label: `${machine.name} · ${machine.barcode}` }))}
            />
            <button
              type="submit"
              className={floorActionClass}
              disabled={loading || !machineBarcode.trim()}
              title={machineBarcode.trim() ? 'Start vertical hemming' : 'Pick or scan a machine first'}
            >
              Start {pieces.length > 1 ? `${pieces.length} pieces` : ''}
            </button>
          </form>
        </DrawerSection>
      ) : null}
      {step === 'away' ? (
        <DrawerSection title="Put away">
          <form
            className="grid gap-3 p-3"
            onSubmit={(event) => {
              event.preventDefault();
              place().catch(() => undefined);
            }}
          >
            <p className="text-[12px] text-gray-600">The hem is done. Thread comes from the order. Put the pieces on a single-piece rack.</p>
            {thread.lines.length ? (
              <ul className="grid gap-1 text-[12px] text-gray-700">
                {thread.lines.map((line) => (
                  <li key={`${line.name}-${line.perPiece}`}>
                    {line.name} · {line.perPiece} per piece
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[12px] text-gray-600">No sewing thread is pinned on this order.</p>
            )}
            <label className="text-[11px] font-bold text-[#495057]" htmlFor="hemThread">
              Thread used
            </label>
            <input
              id="hemThread"
              aria-label="Thread used"
              type="number"
              className="w-full cursor-not-allowed rounded border border-gray-200 bg-gray-50 px-3 py-1.5 text-[11px] font-medium text-[#495057]"
              value={expected}
              readOnly
              disabled
            />
            <p className="text-[10px] text-gray-500">
              {pieces.length} piece{pieces.length === 1 ? '' : 's'} × {thread.perPiece} per piece
            </p>
            <PickOrScan
              id="hemDestination"
              label="Single piece rack"
              value={destination}
              onChange={setDestination}
              options={nextRacks.map((rack) => ({ id: rack.id, value: rack.code, label: rack.name }))}
              empty={
                <p className="text-[12px] text-gray-600">
                  No single piece racks yet.{' '}
                  <Link className="font-bold text-purple-600" href="/catalog/production-racks">
                    Add a rack
                  </Link>
                </p>
              }
            />
            <button
              type="submit"
              className={floorActionClass}
              disabled={loading || !destination.trim()}
              title={destination.trim() ? 'Put the pieces on this rack' : 'Pick or scan a single piece rack first'}
            >
              Put away
            </button>
          </form>
        </DrawerSection>
      ) : null}
      {step === 'done' ? (
        <DrawerSection title="Done">
          <div className="grid gap-3 p-3">
            <p className="text-[12px] text-gray-800">Pieces are on the rack.</p>
            <NextFloor href="/production/floor/bundle" label="Single piece cutting" />
            <button type="button" className={floorActionClass} onClick={onClose}>
              Close
            </button>
          </div>
        </DrawerSection>
      ) : null}
      {error ? (
        <p className="text-[12px] text-red-600" role="alert">
          {error}
        </p>
      ) : null}
    </FactoryDrawer>
  );
}
