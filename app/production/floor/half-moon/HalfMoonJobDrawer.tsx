'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { FactoryDrawer, DrawerSection } from '@/shared/components/factory/FactoryDrawer';
import { factoryRequest } from '@/shared/services/factoryApi';
import { listProductionRacks, Machine, ProductionRack } from '@/shared/services/phase3CatalogService';
import { floorEquipmentFilter } from '@/shared/constants/productionFloors';
import { loadFloorMachines } from '../shared/floorCatalogCache';
import { floorActionClass, groupSameJob, NextFloor, PickOrScan, racksOnFloor } from '../shared/floorStepUi';
import { HalfMoonPiece } from './types';

/**
 * Starts half moon on racked selvage pieces and puts the same barcodes back on a rack.
 */
export function HalfMoonJobDrawer({
  piece,
  queue = [],
  onClose,
  onChanged,
}: {
  piece: HalfMoonPiece | null;
  queue?: HalfMoonPiece[];
  onClose: () => void;
  onChanged: () => Promise<void>;
}) {
  const [pieces, setPieces] = useState<HalfMoonPiece[]>([]);
  const [step, setStep] = useState<'start' | 'away' | 'done'>('start');
  const [rackCode, setRackCode] = useState('');
  const [machineBarcode, setMachineBarcode] = useState('');
  const [destination, setDestination] = useState('');
  const [machines, setMachines] = useState<Machine[]>([]);
  const [racks, setRacks] = useState<ProductionRack[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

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
      loadFloorMachines(floorEquipmentFilter('half-moon')),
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
  const nextRacks = racksOnFloor(racks, 'vertical-hem', 'pieces');

  /**
   * Moves the selected pieces from the rack onto the table.
   */
  const start = async () => {
    setLoading(true);
    setError('');
    try {
      await factoryRequest('/production/half-moon/start', {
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
      setError(err instanceof Error ? err.message : 'Could not start half moon');
    } finally {
      setLoading(false);
    }
  };

  /**
   * Records the half moon cut and the rack the pieces go back to.
   */
  const place = async () => {
    if (!destination.trim()) {
      setError('Rack is required');
      return;
    }
    setLoading(true);
    setError('');
    try {
      await factoryRequest('/production/half-moon/place', {
        method: 'POST',
        body: JSON.stringify({
          pieceBarcodes: pieces.map((row) => row.barcode),
          rackCode: destination.trim(),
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
    <FactoryDrawer open title="Half moon cutting" subtitle={piece.orderNumber || piece.orderId.slice(-6)} onClose={onClose}>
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
            <label className="text-[11px] font-bold text-[#495057]" htmlFor="halfMoonRack">
              Current rack
            </label>
            <input
              id="halfMoonRack"
              aria-label="Current rack"
              className="w-full cursor-not-allowed rounded border border-gray-200 bg-gray-50 px-3 py-1.5 text-[11px] font-medium text-[#495057]"
              value={rackCode}
              autoComplete="off"
              readOnly
              disabled
            />
            <PickOrScan
              id="halfMoonMachine"
              label="Table or machine"
              hint="This floor only. A machine from the previous floor is not filled in."
              value={machineBarcode}
              onChange={setMachineBarcode}
              options={machines.map((machine) => ({ id: machine.id, value: machine.barcode || '', label: `${machine.name} · ${machine.barcode}` }))}
            />
            <button
              type="submit"
              className={floorActionClass}
              disabled={loading || !machineBarcode.trim()}
              title={machineBarcode.trim() ? 'Start half moon' : 'Pick or scan a table first'}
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
            <p className="text-[12px] text-gray-600">The half moon cut is done. Put these pieces on a vertical hemming rack.</p>
            <PickOrScan
              id="halfMoonDestination"
              label="Vertical hemming rack"
              value={destination}
              onChange={setDestination}
              options={nextRacks.map((rack) => ({ id: rack.id, value: rack.code, label: rack.name }))}
              empty={
                <p className="text-[12px] text-gray-600">
                  No vertical hemming racks yet.{' '}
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
              title={destination.trim() ? 'Put the pieces on this rack' : 'Pick or scan a vertical hemming rack first'}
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
            <NextFloor href="/production/floor/vertical-hem" label="Vertical hemming" />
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
