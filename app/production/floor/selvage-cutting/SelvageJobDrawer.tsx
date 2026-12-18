'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { FactoryDrawer, DrawerSection } from '@/shared/components/factory/FactoryDrawer';
import { DrawerJobItem, DrawerNote, DrawerPrimaryButton, DrawerReadField } from '@/shared/components/factory/DrawerFields';
import { factoryRequest } from '@/shared/services/factoryApi';
import { listProductionRacks, Machine, ProductionRack } from '@/shared/services/phase3CatalogService';
import { floorEquipmentFilter } from '@/shared/constants/productionFloors';
import { loadFloorMachines } from '../shared/floorCatalogCache';
import { FloorActionModal, FloorDialog } from '../shared/FloorActionModal';
import { NextFloor, PickOrScan, rackDisplay, racksForFloor } from '../shared/floorStepUi';
import { SelvagePiece } from './types';

/**
 * Starts selvage on racked pieces and puts the same barcodes back on a rack.
 */
export function SelvageJobDrawer({
  piece,
  onClose,
  onChanged,
}: {
  piece: SelvagePiece | null;
  onClose: () => void;
  onChanged: () => Promise<void>;
}) {
  const [pieces, setPieces] = useState<SelvagePiece[]>([]);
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
      loadFloorMachines(floorEquipmentFilter('selvage')),
      listProductionRacks({ page: 1, limit: 200, status: 'active' }),
    ])
      .then(([machineRows, rackPage]) => {
        setMachines(machineRows.filter((row) => row.barcode));
        setRacks(racksForFloor(rackPage.results || [], 'selvage'));
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Could not load machines'));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset only when a different piece is opened
  }, [jobKey]);

  if (!piece) return null;
  const nextRacks = racks;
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
      setDialog({ kind: 'error', message: 'This piece is not on a rack. Put it away from vertical cutting first.' });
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
      message: `${barcode} will leave rack ${rackCode.trim()} and start selvage on ${machineBarcode.trim()}. Other pieces stay on the rack until you open them.`,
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
      await factoryRequest('/production/selvage/start', {
        method: 'POST',
        body: JSON.stringify({
          pieceBarcodes: [barcode],
          rackCode: rackCode.trim(),
          machineBarcode: machineBarcode.trim(),
        }),
      });
      setDestination('');
      setDialog({
        kind: 'success',
        title: 'Piece is on the table',
        message: `${barcode} left the rack. Finish the cut, then open it from Received to put away on a selvage rack.`,
        closeJob: true,
      });
      await onChanged();
    } catch (err) {
      setDialog({ kind: 'error', message: err instanceof Error ? err.message : 'Could not start selvage' });
    } finally {
      setLoading(false);
    }
  };

  /**
   * Asks before this piece goes onto the next rack.
   */
  const askPlace = () => {
    if (!destination.trim()) {
      setDialog({ kind: 'error', message: 'Pick or scan a selvage rack first.' });
      return;
    }
    setDialog({
      kind: 'confirm',
      action: 'place',
      title: 'Place this piece?',
      message: `${barcode} will go on selvage rack ${rackDisplay(nextRacks, destination)}.`,
      confirm: 'Place piece',
    });
  };

  /**
   * Records the edge cut and the rack this piece goes back to.
   */
  const confirmPlace = async () => {
    setLoading(true);
    setError('');
    try {
      await factoryRequest('/production/selvage/place', {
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
    <FactoryDrawer open title="Selvage cutting" subtitle={piece.orderNumber || piece.orderId.slice(-6)} onClose={requestClose}>
      <DrawerSection title="Pieces">
        <ul className="grid gap-3">
          {pieces.map((row) => (
            <li key={row.barcode}>
              <DrawerJobItem
                icon="ri-shirt-line"
                code={row.barcode}
                meta={[`roll ${row.rollBarcode || '—'}`, row.orderNumber || row.orderId.slice(-6)]}
              />
            </li>
          ))}
        </ul>
      </DrawerSection>
      <div className="mb-4">
        <DrawerNote>This floor works one piece at a time. Open the next barcode when this one is back on a rack.</DrawerNote>
      </div>
      {step === 'start' ? (
        <DrawerSection title="Start">
          <form
            className="grid gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              askStart();
            }}
          >
            <DrawerReadField id="currentRack" label="Current rack" value={rackCode} />
            <PickOrScan
              id="machineBarcode"
              label="Table or machine"
              hint="This floor only. A machine from the previous floor is not filled in."
              value={machineBarcode}
              onChange={setMachineBarcode}
              options={machines.map((machine) => ({ id: machine.id, value: machine.barcode || '', label: `${machine.code} · ${machine.barcode}` }))}
            />
            <DrawerPrimaryButton
              disabled={loading || !machineBarcode.trim()}
              title={machineBarcode.trim() ? 'Confirm starting this piece' : 'Pick or scan a table first'}
            >
              Start this piece
            </DrawerPrimaryButton>
          </form>
        </DrawerSection>
      ) : null}
      {step === 'away' ? (
        <DrawerSection title="Put away">
          <form
            className="grid gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              askPlace();
            }}
          >
            <DrawerNote>The edge is cut. Put this piece on a selvage rack (this floor only). Confirm before it moves.</DrawerNote>
            <PickOrScan
              id="destinationRack"
              label="Selvage rack"
              hint="This floor only (SEL). Racks from other floors are hidden."
              value={destination}
              onChange={setDestination}
              options={nextRacks.map((rack) => ({ id: rack.id, value: rack.code, label: rack.code }))}
              empty={
                <p className="text-sm text-[#6e6e73]">
                  No selvage racks yet.{' '}
                  <Link className="font-semibold text-[rgb(var(--primary))]" href="/catalog/production-racks">
                    Add a rack
                  </Link>
                  . A code that already exists can still be scanned.
                </p>
              }
            />
            <DrawerPrimaryButton
              icon="ri-inbox-archive-line"
              disabled={loading || !destination.trim()}
              title={destination.trim() ? 'Confirm placing this piece' : 'Pick or scan a selvage rack first'}
            >
              Place this piece
            </DrawerPrimaryButton>
          </form>
        </DrawerSection>
      ) : null}
      {step === 'done' ? (
        <DrawerSection title="Done">
          <div className="grid gap-4">
            <DrawerNote>This piece is on the selvage rack. Move it to half moon when ready.</DrawerNote>
            <NextFloor href="/production/floor/half-moon" label="Half moon cutting" />
            <DrawerPrimaryButton type="button" icon="ri-check-line" onClick={onClose}>
              Close
            </DrawerPrimaryButton>
          </div>
        </DrawerSection>
      ) : null}
      {error ? (
        <p className="text-sm text-red-600" role="alert">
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
        if (loading) return;
        const closeJob = dialog?.kind === 'success' && dialog.closeJob;
        setDialog(null);
        if (closeJob) onClose();
      }}
    />
    </>
  );
}
