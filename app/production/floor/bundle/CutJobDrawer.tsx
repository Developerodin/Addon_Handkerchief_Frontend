'use client';

import React, { useEffect, useMemo, useState } from 'react';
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
import { racksForFloor } from '../shared/floorStepUi';
import { BundleLabel } from './BundleLabel';
import { BundlePreview } from './BundlePreview';
import { SINGLE_PIECE_BUNDLE_SIZE } from './bundleProjection';
import { CutStartSection } from './CutStartSection';
import { BundleRow, CutPieceRow, CutResult } from './types';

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
        setRacks(racksForFloor(rackPage.results || [], 'floor-check'));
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

  /** Bundles leave SPC onto floor-check racks (next stage inbound). */
  const bundleRacks = racks;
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
            className="grid gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              cut().catch(() => undefined);
            }}
          >
            {openStart > 0 ? (
              <DrawerNote>
                Open bundle #{openBundle?.number || '—'} already has <strong>{openStart}</strong> good pcs (counted toward the next full 60).
              </DrawerNote>
            ) : null}
            <DrawerNote>Each piece is one panel. Good is usually 1. M4 is a short piece. Leave M4 blank when there is none. The preview below is the total, not one bundle per piece.</DrawerNote>
            {pieces.map((row) => {
              const qty = qtyByPiece[row.barcode] || emptyQty();
              return (
                <div key={row.barcode} className="grid gap-3 rounded-xl border border-[#e5e5ea] p-3">
                  <DrawerJobItem
                    icon="ri-shirt-line"
                    code={row.barcode}
                    meta={row.rollBarcode ? [`roll ${row.rollBarcode}`] : []}
                  />
                  <DrawerTextField
                    id={`good-${row.barcode}`}
                    label="Good handkerchiefs"
                    inputMode="numeric"
                    value={qty.good}
                    onChange={(value) => setPieceQty(row.barcode, 'good', value)}
                    placeholder="1"
                  />
                  <DrawerTextField
                    id={`m4-${row.barcode}`}
                    label="M4 qty"
                    inputMode="numeric"
                    value={qty.m4}
                    onChange={(value) => setPieceQty(row.barcode, 'm4', value)}
                    placeholder="0"
                  />
                </div>
              );
            })}
            <BundlePreview openStart={openStart} openBundleNumber={nextBundleNumber} goodAdd={totalGood} />
            <DrawerPrimaryButton icon="ri-save-line" disabled={loading}>
              Save cut
            </DrawerPrimaryButton>
          </form>
        </DrawerSection>
      ) : null}
      {phase === 'done' ? (
        <DrawerSection title="Bundles">
          <div className="grid gap-4">
            {printableBundles.length ? (
              <div className="grid gap-3">
                {printableBundles.map((bundle) => (
                  <div key={bundle.id} className="grid gap-3 rounded-xl border border-[#e5e5ea] p-3">
                    <DrawerJobItem
                      code={bundle.barcode}
                      meta={[
                        bundle.qty === SINGLE_PIECE_BUNDLE_SIZE ? '60 pcs' : `${bundle.qty} pcs`,
                        ...((bundle.m4Qty || 0) > 0 ? [`M4 ${bundle.m4Qty}`] : []),
                      ]}
                    />
                    <BundleLabel bundle={bundle} printing={printId === bundle.id} />
                    <DrawerSecondaryButton onClick={() => printLabel(bundle.id)}>Print label</DrawerSecondaryButton>
                  </div>
                ))}
              </div>
            ) : (
              <DrawerNote>No closed bundles yet. Save a cut with enough good qty to close a bundle of 60.</DrawerNote>
            )}
            <form
              className="grid gap-4 border-t border-[#f2f2f7] pt-4"
              onSubmit={(event) => {
                event.preventDefault();
                place().catch(() => undefined);
              }}
            >
              <DrawerNote>Next floor is Floor checks. Use a floor-checks rack.</DrawerNote>
              <DrawerPickField
                id="spDest"
                label="Floor checks rack"
                value={destRack}
                onChange={setDestRack}
                searchPlaceholder="Search rack"
                pickPlaceholder="Pick a rack"
                options={bundleRacks.map((rack) => ({
                  id: rack.id,
                  value: rack.code,
                  label: `${rack.name} · ${rack.code}`,
                }))}
              />
              <DrawerPrimaryButton
                icon="ri-inbox-archive-line"
                disabled={loading || !printableBundles.length || !destRack.trim()}
                title={destRack.trim() ? 'Put the bundle on this rack' : 'Pick or scan a floor checks rack first'}
              >
                Put on rack
              </DrawerPrimaryButton>
            </form>
          </div>
        </DrawerSection>
      ) : null}
      {error ? (
        <p className="text-sm text-red-600" role="alert">
          {error}
        </p>
      ) : null}
    </FactoryDrawer>
  );
}