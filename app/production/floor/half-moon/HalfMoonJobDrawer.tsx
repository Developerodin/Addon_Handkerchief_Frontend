'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { FactoryDrawer, DrawerSection } from '@/shared/components/factory/FactoryDrawer';
import { factoryRequest } from '@/shared/services/factoryApi';
import { listProductionRacks, Machine, ProductionRack } from '@/shared/services/phase3CatalogService';
import { floorEquipmentFilter } from '@/shared/constants/productionFloors';
import { loadFloorMachines } from '../shared/floorCatalogCache';
import { FloorActionModal, FloorDialog } from '../shared/FloorActionModal';
import { floorActionClass, NextFloor, PickOrScan, rackDisplay, racksOnFloor } from '../shared/floorStepUi';
import { HalfMoonPiece } from './types';

/**
 * Starts half moon on racked selvage pieces and puts the same barcodes back on a rack.
 */
export function HalfMoonJobDrawer({
  piece,
  onClose,
  onChanged,
}: {
  piece: HalfMoonPiece | null;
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
  const [dialog, setDialog] = useState<FloorDialog | null>(null);

  const jobKey = piece?.barcode || '';

  useEffect(() => {
    if (!jobKey || !piece) return;
    setPieces([piece]);
    setStep(piece.status === 'in-work' ? 'away' : 'start');
    setRackCode(piece.rackCode || '');
    setMachineBarcode(piece.status === 'in-work' ? piece.machineBarcode || '' : '');
    setDestination('');
    setError('');
    setDialog(null);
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
  const barcode = piece.barcode;

  /**
   * Closes the prompt first. The job drawer closes only when that prompt is shut.
   */
  const requestClose = () => {
    if (loading) return;
    if (dialog) {
      setDialog(null);
      return;
    }
    onClose();
  };

  /**
   * Asks before this one piece leaves its rack.
   */
  const askStart = () => {
    if (!rackCode.trim()) {
      setDialog({ kind: 'error', message: 'This piece is not on a rack. Finish selvage and put it away first.' });
      return;
    }
    if (!machineBarcode.trim()) {
      setDialog({ kind: 'error', message: 'Pick or scan a table first.' });
      return;
    }
    setDialog({
      kind: 'confirm',
      action: 'start',
      title: 'Start this piece?',
      message: `${barcode} will leave rack ${rackCode.trim()} and start half moon on ${machineBarcode.trim()}. Other pieces stay on the rack until you open them.`,
      confirm: 'Start piece',
    });
  };

  /**
   * Takes this piece off the rack onto the table.
   */
  const confirmStart = async () => {
    setLoading(true);
    setError('');
    try {
      await factoryRequest('/production/half-moon/start', {
        method: 'POST',
        body: JSON.stringify({
          pieceBarcodes: [barcode],
          rackCode: rackCode.trim(),
          machineBarcode: machineBarcode.trim(),
        }),
      });
      setStep('away');
      setDestination('');
      setDialog({
        kind: 'success',
        title: 'Piece is on the table',
        message: `${barcode} left the rack. Finish the half moon cut, then put this piece on a vertical hemming rack.`,
      });
      await onChanged();
    } catch (err) {
      setDialog({ kind: 'error', message: err instanceof Error ? err.message : 'Could not start half moon' });
    } finally {
      setLoading(false);
    }
  };

  /**
   * Asks before this piece goes onto the next rack.
   */
  const askPlace = () => {
    if (!destination.trim()) {
      setDialog({ kind: 'error', message: 'Pick or scan a vertical hemming rack first.' });
      return;
    }
    setDialog({
      kind: 'confirm',
      action: 'place',
      title: 'Place this piece?',
      message: `${barcode} will go on vertical hemming rack ${rackDisplay(nextRacks, destination)}.`,
      confirm: 'Place piece',
    });
  };

  /**
   * Records the half moon cut and the rack this piece goes back to.
   */
  const confirmPlace = async () => {
    setLoading(true);
    setError('');
    try {
      await factoryRequest('/production/half-moon/place', {
        method: 'POST',
        body: JSON.stringify({
          pieceBarcodes: [barcode],
          rackCode: destination.trim(),
        }),
      });
      setStep('done');
      setDialog({
        kind: 'success',
        title: 'Piece placed',
        message: `${barcode} is on ${rackDisplay(nextRacks, destination)}.`,
      });
      await onChanged();
    } catch (err) {
      setDialog({ kind: 'error', message: err instanceof Error ? err.message : 'Could not put this piece on the rack' });
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
    <FactoryDrawer open title="Half moon cutting" subtitle={piece.orderNumber || piece.orderId.slice(-6)} onClose={requestClose}>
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
      <p className="px-3 text-[12px] text-gray-600">This floor works one piece at a time. Open the next barcode when this one is back on a rack.</p>
      {step === 'start' ? (
        <DrawerSection title="Start">
          <form
            className="grid gap-3 p-3"
            onSubmit={(event) => {
              event.preventDefault();
              askStart();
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
              title={machineBarcode.trim() ? 'Confirm starting this piece' : 'Pick or scan a table first'}
            >
              Start this piece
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
              askPlace();
            }}
          >
            <p className="text-[12px] text-gray-600">The half moon cut is done. Put this piece on a vertical hemming rack. Confirm before it moves.</p>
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
              title={destination.trim() ? 'Confirm placing this piece' : 'Pick or scan a vertical hemming rack first'}
            >
              Place this piece
            </button>
          </form>
        </DrawerSection>
      ) : null}
      {step === 'done' ? (
        <DrawerSection title="Done">
          <div className="grid gap-3 p-3">
            <p className="text-[12px] text-gray-800">This piece is on the vertical hemming rack.</p>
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
    <FloorActionModal
      dialog={dialog}
      busy={loading}
      onConfirm={() => {
        if (dialog?.kind !== 'confirm') return;
        const run = dialog.action === 'start' ? confirmStart : confirmPlace;
        run().catch(() => undefined);
      }}
      onClose={() => {
        if (!loading) setDialog(null);
      }}
    />
    </>
  );
}
