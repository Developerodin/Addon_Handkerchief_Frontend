'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { FactoryDrawer, DrawerSection } from '@/shared/components/factory/FactoryDrawer';
import { factoryRequest } from '@/shared/services/factoryApi';
import { listProductionRacks, Machine, ProductionRack } from '@/shared/services/phase3CatalogService';
import { floorEquipmentFilter } from '@/shared/constants/productionFloors';
import { loadFloorMachines } from '../shared/floorCatalogCache';
import { RackPrintItem } from '@/shared/utils/qzRackPrint';
import { RackPrintSettingsModal } from '@/app/store/racks/RackPrintSettingsModal';
import { floorActionClass, NextFloor, racksOnFloor } from '../shared/floorStepUi';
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
        setRacks(racksOnFloor(rackPage.results || [], 'selvage', 'pieces'));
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
      setNotice({ kind: 'error', message: 'Select or scan a selvage rack first.' });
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
        <dl className="grid grid-cols-2 gap-2 p-3 text-[12px]">
          {[
            ['Fabric', job.fabricName || '—'],
            ['Metres', job.qtyMeters || '—'],
            ['Pieces per cut', job.piecesPerCut],
            ['Order', job.orderNumber || job.orderId.slice(-6)],
          ].map(([label, value]) => (
            <div key={String(label)}>
              <dt className="text-[10px] font-bold uppercase text-gray-500">{label}</dt>
              <dd className="font-medium text-gray-900">{value}</dd>
            </div>
          ))}
        </dl>
      </DrawerSection>
      {!pieces.length ? (
        <DrawerSection title="Start">
          <form
            className="grid gap-3 p-3"
            onSubmit={(event) => {
              event.preventDefault();
              confirmCut().catch(() => undefined);
            }}
          >
            <p className="text-[12px] text-gray-600">Pick the cutting machine, then confirm. Piece labels print after the cut. Put them on a rack in the next step.</p>
            <label className="text-[11px] font-bold text-[#495057]" htmlFor="machineBarcode">
              Machine barcode
            </label>
            <input
              id="machineBarcode"
              aria-label="Machine barcode"
              className="w-full rounded border border-gray-200 px-3 py-1.5 text-[11px] font-medium text-[#495057] placeholder:text-gray-400 focus:border-purple-300 focus:ring-0"
              value={machineBarcode}
              autoComplete="off"
              placeholder="Scan machine"
              onChange={(event) => setMachineBarcode(event.target.value)}
              required
            />
            <label className="text-[11px] font-bold text-[#495057]" htmlFor="machineSelect">
              Machine
            </label>
            <select
              id="machineSelect"
              aria-label="Machine"
              className="w-full cursor-pointer appearance-none rounded border border-gray-200 px-3 py-1.5 text-[11px] font-medium text-[#495057] focus:border-gray-300 focus:ring-0"
              value={machineBarcode}
              onChange={(event) => setMachineBarcode(event.target.value)}
            >
              <option value="">Select machine</option>
              {machines.map((machine) => (
                <option key={machine.id} value={machine.barcode}>
                  {machine.name} · {machine.barcode}
                </option>
              ))}
            </select>
            <button
              type="submit"
              className="flex items-center justify-center gap-1.5 rounded bg-purple-600 px-3 py-1.5 text-[11px] font-bold text-white shadow-sm hover:bg-purple-700 disabled:cursor-not-allowed disabled:bg-gray-300 disabled:text-gray-600"
              disabled={loading || !machineBarcode.trim()}
              title={machineBarcode.trim() ? 'Confirm this cut' : 'Scan or select a machine first'}
            >
              Confirm cut
            </button>
          </form>
        </DrawerSection>
      ) : (
        <>
          <DrawerSection title="Piece labels">
            <div className="grid gap-3 p-3">
              <p className="text-[12px] text-gray-600">The bars are the piece barcode. Print one sticker, or choose several. QZ Tray uses the same 50 mm × 25 mm size as a rack barcode.</p>
              <PieceLabel
                pieces={pieces}
                orderNumber={job.orderNumber}
                rollBarcode={job.rollBarcode}
                onPrint={(piece) => setPrintItems([piecePrintItem(piece, job.orderNumber, job.rollBarcode)])}
              />
              <button
                type="button"
                className="inline-flex w-fit items-center gap-1 rounded-md bg-primary px-2.5 py-1.5 text-[11px] font-bold text-white"
                aria-label="Print piece barcodes"
                onClick={() => setPrintPick(true)}
              >
                <i className="ri-barcode-line" aria-hidden /> Print barcode
              </button>
            </div>
          </DrawerSection>
          {waiting.length ? (
            <DrawerSection title="Put away">
              <form
                className="grid gap-3 p-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  placeScanned();
                }}
              >
                {mastersMissing ? (
                  <p className="text-[12px] text-gray-600">
                    No pieces racks are in the catalog.{' '}
                    <Link className="text-purple-600 hover:text-purple-700" href="/catalog/production-racks">
                      Add a rack
                    </Link>
                    . A code that already exists can still be scanned.
                  </p>
                ) : null}
                <p className="text-[12px] text-gray-600">
                  Place one piece, or every waiting piece, on a selvage rack. Confirm before they move.
                </p>
                <ul className="grid gap-1.5" aria-label="Pieces from this cut">
                  {pieces.map((piece) => (
                    <li key={piece.barcode} className="flex items-center justify-between gap-2 rounded border border-gray-200 bg-white px-2 py-1.5">
                      <div className="min-w-0">
                        <p className="truncate font-mono text-[12px] font-bold text-gray-900">{piece.barcode}</p>
                        <p className={`text-[10px] font-bold uppercase ${piece.status === 'on-rack' ? 'text-emerald-700' : 'text-amber-700'}`}>
                          {piece.status === 'on-rack' ? 'On rack' : 'Waiting'}
                        </p>
                      </div>
                      {piece.status === 'cut' ? (
                        <button
                          type="button"
                          className="shrink-0 rounded border border-gray-200 bg-white px-2.5 py-1 text-[11px] font-bold text-[#495057] hover:bg-gray-50 disabled:cursor-not-allowed disabled:bg-gray-100 disabled:text-gray-400"
                          disabled={loading}
                          onClick={() => askPlace([piece.barcode])}
                        >
                          Place
                        </button>
                      ) : (
                        <span className="shrink-0 text-[10px] font-bold uppercase text-emerald-700">Placed</span>
                      )}
                    </li>
                  ))}
                </ul>
                <label className="text-[11px] font-bold text-[#495057]" htmlFor="rackCode">
                  Selvage rack
                </label>
                <input
                  id="rackCode"
                  aria-label="Rack barcode"
                  className="w-full rounded border border-gray-200 px-3 py-1.5 text-[11px] font-medium text-[#495057] focus:border-purple-300 focus:ring-0"
                  value={rackCode}
                  autoComplete="off"
                  onChange={(event) => setRackCode(event.target.value)}
                  required
                />
                <select
                  aria-label="Pieces rack"
                  className="w-full rounded border border-gray-200 px-3 py-1.5 text-[11px] font-medium text-[#495057]"
                  value={rackCode}
                  onChange={(event) => setRackCode(event.target.value)}
                >
                  <option value="">Select rack</option>
                  {racks.map((rack) => (
                    <option key={rack.id} value={rack.code}>
                      {rack.name} · {rack.code}
                    </option>
                  ))}
                </select>
                <label className="text-[11px] font-bold text-[#495057]" htmlFor="pieceScan">
                  Piece barcode
                </label>
                <input
                  id="pieceScan"
                  aria-label="Piece barcode"
                  className="w-full rounded border border-gray-200 px-3 py-1.5 text-[11px] font-medium text-[#495057] focus:border-purple-300 focus:ring-0"
                  value={pieceScan}
                  autoComplete="off"
                  placeholder="Scan one piece"
                  onChange={(event) => setPieceScan(event.target.value)}
                />
                <div className="flex flex-wrap gap-2">
                  <button
                    type="submit"
                    className="rounded border border-gray-200 bg-white px-3 py-1.5 text-[11px] font-bold text-[#495057] hover:bg-gray-50 disabled:cursor-not-allowed disabled:bg-gray-100 disabled:text-gray-400"
                    disabled={loading || !pieceScan.trim()}
                    title={pieceScan.trim() ? 'Confirm placing this piece' : 'Scan one piece first'}
                  >
                    Place this piece
                  </button>
                  <button
                    type="button"
                    className="rounded bg-purple-600 px-3 py-1.5 text-[11px] font-bold text-white shadow-sm hover:bg-purple-700 disabled:cursor-not-allowed disabled:bg-gray-300 disabled:text-gray-600"
                    disabled={loading || !waiting.length}
                    title={waiting.length ? 'Confirm placing every waiting piece on this rack' : 'Every piece is already on a rack'}
                    onClick={() => askPlace(waiting.map((piece) => piece.barcode))}
                  >
                    Place all on this rack
                  </button>
                </div>
              </form>
            </DrawerSection>
          ) : null}
        </>
      )}
      {done ? (
        <DrawerSection title="Done">
          <div className="grid gap-3 p-3">
            <p className="text-[12px] text-gray-800">Pieces are on the selvage rack.</p>
            <NextFloor href="/production/floor/selvage-cutting" label="Selvage cutting" />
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
