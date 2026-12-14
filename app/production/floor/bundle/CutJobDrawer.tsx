'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { FactoryDrawer, DrawerSection } from '@/shared/components/factory/FactoryDrawer';
import { factoryRequest } from '@/shared/services/factoryApi';
import { listProductionRacks, Machine, ProductionRack } from '@/shared/services/phase3CatalogService';
import { floorEquipmentFilter } from '@/shared/constants/productionFloors';
import { loadFloorMachines } from '../shared/floorCatalogCache';
import { floorActionClass, racksOnFloor } from '../shared/floorStepUi';
import { BundleLabel } from './BundleLabel';
import { BundlePreview } from './BundlePreview';
import { SINGLE_PIECE_BUNDLE_SIZE } from './bundleProjection';
import { CutStartSection } from './CutStartSection';
import { BundleRow, CutPieceRow, CutResult } from './types';

const fieldClass =
  'w-full rounded border border-gray-200 px-3 py-1.5 text-[11px] font-medium text-[#495057] focus:border-purple-300 focus:ring-0';

type PieceQty = { good: string; m4: string };

const emptyQty = (): PieceQty => ({ good: '', m4: '' });

/**
 * Parses a non-negative whole count; blank → 0, invalid → NaN.
 * @param {string} value
 */
const parseWhole = (value: string): number => {
  const trimmed = value.trim();
  if (trimmed === '') return 0;
  const n = Number(trimmed);
  return Number.isInteger(n) && n >= 0 ? n : NaN;
};

/**
 * Starts hemmed pieces, records good and M4 counts, closes the hand bundle, and puts the label on a bundles rack.
 */
export function CutJobDrawer({
  piece,
  placeBundle,
  waiting = [],
  openBundles,
  onClose,
  onChanged,
}: {
  piece: CutPieceRow | null;
  placeBundle: BundleRow | null;
  /** @deprecated Kept for callers; jobs no longer auto-batch by machine. */
  active?: CutPieceRow[];
  waiting?: CutPieceRow[];
  openBundles: BundleRow[];
  onClose: () => void;
  onChanged: () => Promise<void>;
}) {
  const [pieces, setPieces] = useState<CutPieceRow[]>([]);
  const [phase, setPhase] = useState<'start' | 'count' | 'done'>('start');
  const [rackCode, setRackCode] = useState('');
  const [tableBarcode, setTableBarcode] = useState('');
  const [qtyByPiece, setQtyByPiece] = useState<Record<string, PieceQty>>({});
  const [labels, setLabels] = useState<BundleRow[]>([]);
  const [openBundle, setOpenBundle] = useState<BundleRow | null>(null);
  const [destRack, setDestRack] = useState('');
  const [printId, setPrintId] = useState('');
  const [machines, setMachines] = useState<Machine[]>([]);
  const [racks, setRacks] = useState<ProductionRack[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const jobKey = placeBundle?.id || piece?.barcode || '';

  useEffect(() => {
    if (!jobKey) return;
    if (piece) {
      // One piece → one table by default. Do not auto-pull every piece on the same rack/machine.
      const next = [piece];
      setPieces(next);
      setQtyByPiece({ [piece.barcode]: { good: '1', m4: '' } });
    } else {
      setPieces([]);
      setQtyByPiece({});
    }
    setPhase(placeBundle ? 'done' : piece?.status === 'in-work' ? 'count' : 'start');
    setLabels(placeBundle ? [placeBundle] : []);
    setOpenBundle(openBundles.find((row) => row.orderId === (piece?.orderId || placeBundle?.orderId)) || null);
    setError('');
    setRackCode(piece?.rackCode || '');
    setTableBarcode(piece?.status === 'in-work' ? piece.machineBarcode : '');
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset only when the opened piece or bundle changes
  }, [jobKey]);

  /** Waiting siblings on the same order + rack that are not already in this job. */
  const rackSiblings = useMemo(() => {
    if (!piece || piece.status === 'in-work') return [];
    const selected = new Set(pieces.map((row) => row.barcode));
    return waiting.filter(
      (row) =>
        row.orderId === piece.orderId &&
        row.rackCode === piece.rackCode &&
        row.status !== 'in-work' &&
        !selected.has(row.barcode)
    );
  }, [piece, pieces, waiting]);

  /**
   * Adds one more waiting piece from the same rack into this start job.
   * @param {CutPieceRow} row
   */
  const addPiece = (row: CutPieceRow) => {
    setPieces((current) => {
      if (current.some((item) => item.barcode === row.barcode)) return current;
      return [...current, row];
    });
    setQtyByPiece((current) => ({
      ...current,
      [row.barcode]: current[row.barcode] || { good: '1', m4: '' },
    }));
    setError('');
  };

  /**
   * Drops a piece from the start job (keeps at least the opened piece).
   * @param {string} barcode
   */
  const removePiece = (barcode: string) => {
    if (pieces.length <= 1) return;
    if (piece && barcode === piece.barcode) {
      setError('Scan or open a different piece if you want to drop this one.');
      return;
    }
    setPieces((current) => current.filter((row) => row.barcode !== barcode));
    setQtyByPiece((current) => {
      const next = { ...current };
      delete next[barcode];
      return next;
    });
    setError('');
  };

  const orderId = piece?.orderId || placeBundle?.orderId || '';

  useEffect(() => {
    if (!orderId || phase === 'start') return;
    const latest = openBundles.find((row) => row.orderId === orderId) || null;
    setOpenBundle(latest);
  }, [openBundles, orderId, phase]);

  useEffect(() => {
    if (!jobKey) return;
    Promise.all([
      loadFloorMachines(floorEquipmentFilter('single-piece-cutting')),
      listProductionRacks({ page: 1, limit: 200, status: 'active' }),
    ])
      .then(([machineRows, rackPage]) => {
        setMachines(machineRows);
        setRacks(rackPage.results || []);
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not load tables'));
  }, [jobKey]);

  const printableBundles = useMemo(
    () => labels.filter((row) => row.closed && row.barcode),
    [labels]
  );

  const openStart = openBundle?.closed ? 0 : openBundle?.qty || 0;
  const nextBundleNumber = openBundle?.number || 1;

  if (!piece && !placeBundle) return null;

  const bundleRacks = racksOnFloor(racks, 'floor-check', 'bundles');
  const totalGood = pieces.reduce((sum, row) => {
    const n = parseWhole((qtyByPiece[row.barcode] || emptyQty()).good);
    return sum + (Number.isNaN(n) ? 0 : n);
  }, 0);

  const setPieceQty = (barcode: string, field: keyof PieceQty, value: string) => {
    setError('');
    setQtyByPiece((current) => ({
      ...current,
      [barcode]: { ...(current[barcode] || emptyQty()), [field]: value },
    }));
  };

  /**
   * Puts the selected pieces on the table.
   */
  const start = async () => {
    setLoading(true);
    setError('');
    try {
      await factoryRequest('/production/single-piece/start', {
        method: 'POST',
        body: JSON.stringify({
          pieceBarcodes: pieces.map((row) => row.barcode),
          rackCode,
          machineBarcode: tableBarcode,
        }),
      });
      setPhase('count');
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start');
    } finally {
      setLoading(false);
    }
  };

  /**
   * Records good and M4 counts; the server fills bundles of 60.
   */
  const cut = async () => {
    const rows = pieces.map((row) => {
      const q = qtyByPiece[row.barcode] || emptyQty();
      return {
        barcode: row.barcode,
        goodQty: parseWhole(q.good),
        m4Qty: parseWhole(q.m4),
      };
    });
    if (rows.some((row) => Number.isNaN(row.goodQty) || Number.isNaN(row.m4Qty) || row.goodQty < 0 || row.m4Qty < 0)) {
      setError('Good and M4 must be whole numbers');
      return;
    }
    if (rows.some((row) => row.goodQty === 0 && row.m4Qty === 0)) {
      setError('Enter good qty or M4 qty');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const result = await factoryRequest<CutResult>('/production/single-piece/cut', {
        method: 'POST',
        body: JSON.stringify({ pieces: rows }),
      });
      const closed = result.closed || [];
      setLabels((existing) => {
        const byId = new Map(existing.map((row) => [row.id, row]));
        for (const row of closed) byId.set(row.id, row);
        return [...byId.values()].sort((a, b) => (a.number || 0) - (b.number || 0));
      });
      setOpenBundle(null);
      setPhase('done');
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not cut');
    } finally {
      setLoading(false);
    }
  };

  /**
   * Puts the printed bundles on a bundles rack.
   */
  const place = async () => {
    const codes = printableBundles.map((row) => row.barcode);
    if (!codes.length) {
      setError('Save a cut that produces at least one bundle before putting on a rack');
      return;
    }
    setLoading(true);
    setError('');
    try {
      await factoryRequest('/production/single-piece/place', {
        method: 'POST',
        body: JSON.stringify({ bundleBarcodes: codes, rackCode: destRack }),
      });
      await onChanged();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not put the bundle on the rack');
    } finally {
      setLoading(false);
    }
  };

  const printLabel = (id: string) => {
    setPrintId(id);
    window.setTimeout(() => window.print(), 0);
  };

  return (
    <FactoryDrawer open title="Single piece cutting" subtitle={piece?.orderNumber || placeBundle?.orderNumber || orderId.slice(-6)} onClose={onClose}>
      {phase === 'start' ? (
        <CutStartSection
          pieces={pieces}
          openedBarcode={piece?.barcode}
          rackSiblings={rackSiblings}
          rackCode={rackCode}
          tableBarcode={tableBarcode}
          machines={machines}
          loading={loading}
          onTableChange={setTableBarcode}
          onAddPiece={addPiece}
          onRemovePiece={removePiece}
          onStart={() => {
            start().catch(() => undefined);
          }}
        />
      ) : null}
      {phase === 'count' ? (
        <DrawerSection title="Count">
          <form
            className="grid gap-3 p-3"
            onSubmit={(event) => {
              event.preventDefault();
              cut().catch(() => undefined);
            }}
          >
            {openStart > 0 ? (
              <p className="text-[11px] text-gray-600">
                Open bundle #{openBundle?.number || '—'} already has <strong>{openStart}</strong> good pcs (counted toward the next full 60).
              </p>
            ) : null}
            <p className="text-[12px] text-gray-600">Each piece is one panel. Good is usually 1. M4 is a short piece. Leave M4 blank when there is none. The preview below is the total, not one bundle per piece.</p>
            {pieces.map((row) => {
              const qty = qtyByPiece[row.barcode] || emptyQty();
              return (
                <div key={row.barcode} className="grid gap-2 rounded border border-gray-100 p-2">
                  <p className="font-mono text-[12px] font-bold text-gray-900">
                    {row.barcode}
                    {row.rollBarcode ? <span className="ml-2 font-sans font-medium text-gray-500">roll {row.rollBarcode}</span> : null}
                  </p>
                  <label className="text-[11px] font-bold text-[#495057]" htmlFor={`good-${row.barcode}`}>
                    Good handkerchiefs
                  </label>
                  <input
                    id={`good-${row.barcode}`}
                    aria-label={`Good handkerchiefs ${row.barcode}`}
                    className={fieldClass}
                    inputMode="numeric"
                    value={qty.good}
                    onChange={(event) => setPieceQty(row.barcode, 'good', event.target.value)}
                    placeholder="1"
                  />
                  <label className="text-[11px] font-bold text-[#495057]" htmlFor={`m4-${row.barcode}`}>
                    M4 qty
                  </label>
                  <input
                    id={`m4-${row.barcode}`}
                    aria-label={`M4 qty ${row.barcode}`}
                    className={fieldClass}
                    inputMode="numeric"
                    value={qty.m4}
                    onChange={(event) => setPieceQty(row.barcode, 'm4', event.target.value)}
                    placeholder="0"
                  />
                </div>
              );
            })}
            <BundlePreview openStart={openStart} openBundleNumber={nextBundleNumber} goodAdd={totalGood} />
            <button type="submit" className="rounded bg-purple-600 px-3 py-1.5 text-[11px] font-bold text-white shadow-sm hover:bg-purple-700 disabled:opacity-60" disabled={loading}>
              Save cut
            </button>
          </form>
        </DrawerSection>
      ) : null}
      {phase === 'done' ? (
        <DrawerSection title="Bundles">
          <div className="grid gap-3 p-3">
            {printableBundles.length ? (
              <div className="grid gap-3">
                {printableBundles.map((bundle) => (
                  <div key={bundle.id} className="grid gap-2 rounded border border-gray-200 p-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-[12px] font-bold text-purple-700">{bundle.barcode}</span>
                      <span className="text-[11px] text-gray-700">
                        {bundle.qty === SINGLE_PIECE_BUNDLE_SIZE ? '60 pcs' : `${bundle.qty} pcs`}
                        {(bundle.m4Qty || 0) > 0 ? ` · M4 ${bundle.m4Qty}` : ''}
                      </span>
                    </div>
                    <BundleLabel bundle={bundle} printing={printId === bundle.id} />
                    <button
                      type="button"
                      className="rounded border border-gray-200 bg-white px-3 py-1.5 text-[11px] font-bold text-[#495057] hover:bg-gray-50"
                      onClick={() => printLabel(bundle.id)}
                    >
                      Print label
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-[11px] text-gray-500">No closed bundles yet. Save a cut with enough good qty to close a bundle of 60.</p>
            )}
            <form
              className="grid gap-2 border-t border-gray-100 pt-3"
              onSubmit={(event) => {
                event.preventDefault();
                place().catch(() => undefined);
              }}
            >
              <p className="text-[12px] text-gray-600">Next floor is Floor checks. Use a floor-checks rack.</p>
              <label className="text-[11px] font-bold text-[#495057]" htmlFor="spDest">
                Floor checks rack
              </label>
              <input
                id="spDest"
                aria-label="Bundles rack"
                className={fieldClass}
                value={destRack}
                autoComplete="off"
                onChange={(event) => setDestRack(event.target.value)}
                required
              />
              <select aria-label="Bundles rack list" className={fieldClass} value={destRack} onChange={(event) => setDestRack(event.target.value)}>
                <option value="">Select rack</option>
                {bundleRacks.map((rack) => (
                  <option key={rack.id} value={rack.code}>
                    {rack.name} · {rack.code}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className={floorActionClass}
                disabled={loading || !printableBundles.length || !destRack.trim()}
                title={destRack.trim() ? 'Put the bundle on this rack' : 'Pick or scan a floor checks rack first'}
              >
                Put on rack
              </button>
            </form>
          </div>
        </DrawerSection>
      ) : null}
      {error ? (
        <p className="px-3 pb-3 text-[12px] text-red-600" role="alert">
          {error}
        </p>
      ) : null}
    </FactoryDrawer>
  );
}