'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { FactoryDrawer, DrawerSection } from '@/shared/components/factory/FactoryDrawer';
import {
  DrawerJobItem,
  DrawerNote,
  DrawerPickField,
  DrawerPrimaryButton,
  DrawerSecondaryButton,
  DrawerTextField,
} from '@/shared/components/factory/DrawerFields';
import { factoryRequest } from '@/shared/services/factoryApi';
import { listProductionRacks, Machine, ProductionRack } from '@/shared/services/phase3CatalogService';
import { floorEquipmentFilter } from '@/shared/constants/productionFloors';
import { loadFloorMachines } from '../shared/floorCatalogCache';
import { RackPrintItem } from '@/shared/utils/qzRackPrint';
import { RackPrintSettingsModal } from '@/app/store/racks/RackPrintSettingsModal';
import { NextFloor, racksForFloor } from '../shared/floorStepUi';
import { piecePrintItem, PieceLabel } from './PieceLabel';
import { PiecePrintPickModal } from './PiecePrintPickModal';
import { PlaceNotice, PlaceRackModal } from './PlaceRackModal';
import { ActiveCut, CutPieceRow, UpcomingRoll } from './types';

type Job = UpcomingRoll | ActiveCut;

/**
 * True when this job already has piece barcodes.
 */
const isActive = (job: Job): job is ActiveCut => 'pieces' in job;

/**
 * Rack name plus code when the catalog has a name.
 */
const rackDisplay = (racks: ProductionRack[], code: string) => {
  const match = racks.find((rack) => rack.code === code || rack.barcode === code);
  if (!match) return code;
  if (match.name && match.name !== match.code) return `${match.name} (${match.code})`;
  return match.code;
};

/**
 * Machine, confirm cut, piece labels, and rack put-away for one roll.
 */
export function CutJobDrawer({
  job,
  onClose,
  onChanged,
}: {
  job: Job | null;
  onClose: () => void;
  onChanged: () => Promise<void>;
}) {
  const [machineBarcode, setMachineBarcode] = useState('');
  const [machines, setMachines] = useState<Machine[]>([]);
  const [racks, setRacks] = useState<ProductionRack[]>([]);
  const [pieces, setPieces] = useState<CutPieceRow[]>([]);
  const [rackCode, setRackCode] = useState('');
  const [pieceScan, setPieceScan] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [pendingBarcodes, setPendingBarcodes] = useState<string[] | null>(null);
  const [notice, setNotice] = useState<PlaceNotice | null>(null);
  const [printPick, setPrintPick] = useState(false);
  const [printItems, setPrintItems] = useState<RackPrintItem[] | null>(null);

  useEffect(() => {
    if (!job) return;
    setError('');
    setPieceScan('');
    setDone(false);
    setPendingBarcodes(null);
    setNotice(null);
    setPrintPick(false);
    setPrintItems(null);
    setPieces(isActive(job) ? job.pieces : []);
    setMachineBarcode(isActive(job) ? job.machineBarcode : '');
    Promise.all([
      loadFloorMachines(floorEquipmentFilter('vertical-cut')),
      listProductionRacks({ page: 1, limit: 200, status: 'active' }),
    ])
      .then(([machineRows, rackPage]) => {
        setMachines(machineRows.filter((row) => row.barcode));
        setRacks(racksForFloor(rackPage.results || [], 'vertical-cut'));
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Could not load machines'));
  }, [job]);

  if (!job) return null;
  const waiting = pieces.filter((piece) => piece.status === 'cut');
  const mastersMissing = pieces.length > 0 && racks.length === 0;
  const labelItems = pieces.map((piece) => piecePrintItem(piece, job.orderNumber, job.rollBarcode));
  const trimmedRack = rackCode.trim();
  const rackLabel = rackDisplay(racks, trimmedRack);

  /**
   * Closes the place dialog first. The job drawer closes only when that dialog is shut.
   */
  const requestClose = () => {
    if (loading) return;
    if (printItems) {
      setPrintItems(null);
      return;
    }
    if (printPick) {
      setPrintPick(false);
      return;
    }
    if (pendingBarcodes?.length || notice) {
      setPendingBarcodes(null);
      setNotice(null);
      return;
    }
    onClose();
  };

  /**
   * Opens the confirm dialog, or an error dialog when the rack or the piece cannot be placed.
   */
  const askPlace = (barcodes: string[]) => {
    setError('');
    if (!trimmedRack) {
      setPendingBarcodes(null);
      setNotice({ kind: 'error', message: 'Select or scan a vertical cutting rack first.' });
      return;
    }
    if (!barcodes.length) {
      setPendingBarcodes(null);
      setNotice({ kind: 'error', message: 'Every piece from this cut is already on a rack.' });
      return;
    }
    setNotice(null);
    setPendingBarcodes(barcodes);
  };

  /**
   * Cuts the roll into the planned piece count.
   */
  const confirmCut = async () => {
    setLoading(true);
    setError('');
    try {
      const created = await factoryRequest<CutPieceRow[]>('/production/cuts', {
        method: 'POST',
        body: JSON.stringify({
          orderId: job.orderId,
          rollBarcode: job.rollBarcode,
          machineBarcode: machineBarcode.trim(),
        }),
      });
      setPieces(created.map((piece) => ({ barcode: piece.barcode, status: 'cut' })));
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cut failed');
    } finally {
      setLoading(false);
    }
  };

  /**
   * Puts the confirmed piece barcodes onto the scanned rack, then reports the result.
   */
  const confirmPlace = async () => {
    const barcodes = pendingBarcodes || [];
    if (!trimmedRack || !barcodes.length) return;
    setLoading(true);
    setError('');
    try {
      const placed = await factoryRequest<Array<CutPieceRow & { rackCode?: string }>>('/production/cuts/place', {
        method: 'POST',
        body: JSON.stringify({
          pieceBarcodes: barcodes,
          rackCode: trimmedRack,
        }),
      });
      const placedCodes = new Set(placed.map((piece) => piece.barcode));
      if (!placedCodes.size) {
        setPendingBarcodes(null);
        setNotice({ kind: 'error', message: 'These pieces are still waiting. Check the rack and try again.' });
        return;
      }
      const next = pieces.map((piece) => (placedCodes.has(piece.barcode) ? { ...piece, status: 'on-rack' as const } : piece));
      const remaining = next.filter((piece) => piece.status === 'cut').length;
      const landedRack = placed.find((piece) => piece.rackCode)?.rackCode || rackLabel;
      setPieces(next);
      setPieceScan('');
      setPendingBarcodes(null);
      setNotice({
        kind: 'success',
        barcodes: placed.map((piece) => piece.barcode),
        rackLabel: landedRack,
        remaining,
      });
      await onChanged();
      if (remaining === 0) setDone(true);
    } catch (err) {
      setPendingBarcodes(null);
      setNotice({ kind: 'error', message: err instanceof Error ? err.message : 'Could not place these pieces. Try again.' });
    } finally {
      setLoading(false);
    }
  };

  /**
   * Checks the scanned piece, then asks before placing it.
   */
  const placeScanned = () => {
    const code = pieceScan.trim();
    const match = pieces.find((piece) => piece.barcode === code);
    if (!match) {
      setNotice({ kind: 'error', message: 'Scan a piece label from this cut.' });
      setPendingBarcodes(null);
      return;
    }
    if (match.status === 'on-rack') {
      setNotice({ kind: 'error', message: `${code} is already on a rack.` });
      setPendingBarcodes(null);
      return;
    }
    askPlace([code]);
  };

  /**
   * Clears the confirm or result dialog without closing the job.
   */
  const dismissPlace = () => {
    if (loading) return;
    setPendingBarcodes(null);
    setNotice(null);
  };

  return (
    <>
    <FactoryDrawer
      open
      title="Vertical cutting"
      subtitle={`${job.orderNumber || job.orderId.slice(-6)} · ${job.rollBarcode}`}
      onClose={requestClose}
    >
      <DrawerSection title="Roll">
        <div className="grid gap-3">
          <DrawerJobItem
            icon="ri-scissors-cut-line"
            code={job.rollBarcode}
            meta={[`${job.qtyMeters || '—'} m`, job.orderNumber || job.orderId.slice(-6)]}
          />
          <DrawerNote>
            {job.fabricName || 'Fabric not named'} · {job.piecesPerCut} piece{job.piecesPerCut === 1 ? '' : 's'} per cut
          </DrawerNote>
        </div>
      </DrawerSection>
      {!pieces.length ? (
        <DrawerSection title="Start">
          <form
            className="grid gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              confirmCut().catch(() => undefined);
            }}
          >
            <DrawerNote>Pick the cutting machine, then confirm. Piece labels print after the cut. Put them on a rack in the next step.</DrawerNote>
            <DrawerPickField
              id="machineBarcode"
              label="Machine"
              hint="This floor only. A machine from another floor is not filled in."
              value={machineBarcode}
              onChange={setMachineBarcode}
              searchPlaceholder="Search machine"
              pickPlaceholder="Pick a machine"
              options={machines.map((machine) => ({
                id: machine.id,
                value: machine.barcode || '',
                label: `${machine.code} · ${machine.barcode}`,
              }))}
            />
            <DrawerPrimaryButton
              disabled={loading || !machineBarcode.trim()}
              title={machineBarcode.trim() ? 'Confirm this cut' : 'Scan or select a machine first'}
            >
              {loading ? 'Cutting…' : 'Confirm cut'}
            </DrawerPrimaryButton>
          </form>
        </DrawerSection>
      ) : (
        <>
          <DrawerSection title="Piece labels">
            <div className="grid gap-2">
              <DrawerNote>Compact preview — print uses 50 × 25 mm stickers via QZ Tray.</DrawerNote>
              <PieceLabel
                pieces={pieces}
                orderNumber={job.orderNumber}
                rollBarcode={job.rollBarcode}
                onPrint={(piece) => setPrintItems([piecePrintItem(piece, job.orderNumber, job.rollBarcode)])}
              />
              <DrawerSecondaryButton onClick={() => setPrintPick(true)} title="Print piece barcodes">
                Print selected…
              </DrawerSecondaryButton>
            </div>
          </DrawerSection>
          {waiting.length ? (
            <DrawerSection title="Put away">
              <form
                className="grid gap-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  placeScanned();
                }}
              >
                {mastersMissing ? (
                  <DrawerNote>
                    No pieces racks are in the catalog.{' '}
                    <Link className="font-semibold text-[rgb(var(--primary))]" href="/catalog/production-racks">
                      Add a rack
                    </Link>
                    . A code that already exists can still be scanned.
                  </DrawerNote>
                ) : null}
                <DrawerNote>Place one piece, or every waiting piece, on a vertical cutting rack. Confirm before they move.</DrawerNote>
                <ul className="grid gap-2" aria-label="Pieces from this cut">
                  {pieces.map((piece) => (
                    <li key={piece.barcode} className="flex items-center justify-between gap-2 rounded-xl border border-[#e5e5ea] bg-white px-3 py-2">
                      <div className="min-w-0">
                        <p className="truncate font-mono text-sm font-bold text-[#1d1d1f]">{piece.barcode}</p>
                        <p className={`text-xs font-semibold uppercase ${piece.status === 'on-rack' ? 'text-emerald-700' : 'text-amber-700'}`}>
                          {piece.status === 'on-rack' ? 'On rack' : 'Waiting'}
                        </p>
                      </div>
                      {piece.status === 'cut' ? (
                        <button
                          type="button"
                          className="shrink-0 rounded-lg border border-[#e5e5ea] bg-white px-3 py-1.5 text-xs font-semibold text-[#1d1d1f] hover:bg-[#f5f5f7] disabled:cursor-not-allowed disabled:text-[#8e8e93]"
                          disabled={loading}
                          onClick={() => askPlace([piece.barcode])}
                        >
                          Place
                        </button>
                      ) : (
                        <span className="shrink-0 text-xs font-semibold uppercase text-emerald-700">Placed</span>
                      )}
                    </li>
                  ))}
                </ul>
                <DrawerPickField
                  id="rackCode"
                  label="Vertical cutting rack"
                  hint="This floor only (VTC). Racks from other floors are hidden."
                  value={rackCode}
                  onChange={setRackCode}
                  searchPlaceholder="Search rack"
                  pickPlaceholder="Pick a rack"
                  options={racks.map((rack) => ({
                    id: rack.id,
                    value: rack.code,
                    label: `${rack.name} · ${rack.code}`,
                  }))}
                />
                <DrawerTextField
                  id="pieceScan"
                  label="Piece barcode"
                  value={pieceScan}
                  onChange={setPieceScan}
                  placeholder="Scan one piece"
                  icon="ri-barcode-line"
                />
                <div className="grid gap-2">
                  <DrawerSecondaryButton
                    type="submit"
                    disabled={loading || !pieceScan.trim()}
                    title={pieceScan.trim() ? 'Confirm placing this piece' : 'Scan one piece first'}
                  >
                    Place this piece
                  </DrawerSecondaryButton>
                  <DrawerPrimaryButton
                    type="button"
                    icon="ri-inbox-archive-line"
                    disabled={loading || !waiting.length}
                    title={waiting.length ? 'Confirm placing every waiting piece on this rack' : 'Every piece is already on a rack'}
                    onClick={() => askPlace(waiting.map((piece) => piece.barcode))}
                  >
                    Place all on this rack
                  </DrawerPrimaryButton>
                </div>
              </form>
            </DrawerSection>
          ) : null}
        </>
      )}
      {done ? (
        <DrawerSection title="Done">
          <div className="grid gap-4">
            <DrawerNote>Pieces are on the vertical cutting rack. Move them to selvage when ready.</DrawerNote>
            <NextFloor href="/production/floor/selvage-cutting" label="Selvage cutting" />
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
    <PlaceRackModal
      barcodes={pendingBarcodes}
      rackLabel={rackLabel}
      notice={notice}
      busy={loading}
      onConfirm={() => {
        confirmPlace().catch(() => undefined);
      }}
      onClose={dismissPlace}
    />
    {printPick ? (
      <PiecePrintPickModal
        pieces={labelItems}
        onClose={() => setPrintPick(false)}
        onConfirm={(chosen) => {
          setPrintPick(false);
          setPrintItems(chosen);
        }}
      />
    ) : null}
    {printItems ? (
      <RackPrintSettingsModal
        racks={printItems}
        title="Print Settings - Piece Barcodes"
        noun="piece"
        action="Print piece barcodes"
        onClose={() => setPrintItems(null)}
      />
    ) : null}
    </>
  );
}
