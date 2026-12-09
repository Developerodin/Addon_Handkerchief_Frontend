'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { FactoryDrawer, DrawerSection } from '@/shared/components/factory/FactoryDrawer';
import { factoryRequest } from '@/shared/services/factoryApi';
import { Container, Machine, ProductionRack } from '@/shared/services/phase3CatalogService';
import { floorEquipmentFilter } from '@/shared/constants/productionFloors';
import { loadFloorBundleContainers, loadFloorMachines, loadFloorStorageRacks } from './floorCatalogCache';
import { BundleLabel, triggerBundleLabelPrint } from '@/shared/components/factory/BundleLabel';
import type { FloorBundle } from './StationPage';

const PIECE_FLOORS = new Set(['vertical-cut', 'selvage', 'half-moon', 'vertical-hem', 'single-piece-cutting']);

type StartMode = 'machine' | 'rack-machine' | 'none';
type PlaceMode = 'bundles' | 'container' | 'count' | 'packing';

const fieldClass = 'w-full rounded border border-gray-200 px-3 py-1.5 text-[11px] font-medium text-[#495057] focus:border-purple-300 focus:ring-0';

/**
 * Start and put-away for one bundle.
 */
export function StationJobDrawer({
  bundle, base, title, start, place, stationLabel, floorStage, thread, miss, onClose, onChanged,
}: {
  bundle: FloorBundle | null;
  base: string;
  title: string;
  start: StartMode;
  place: PlaceMode;
  stationLabel: string;
  floorStage: string;
  thread?: boolean;
  miss: string;
  onClose: () => void;
  onChanged: () => Promise<void>;
}) {
  const [bundles, setBundles] = useState<FloorBundle[]>([]);
  const [onStation, setOnStation] = useState(false);
  const [rackCode, setRackCode] = useState('');
  const [station, setStation] = useState('');
  const [destination, setDestination] = useState('');
  const [count, setCount] = useState('');
  const [printBarcode, setPrintBarcode] = useState('');
  const [machines, setMachines] = useState<Machine[]>([]);
  const [racks, setRacks] = useState<ProductionRack[]>([]);
  const [containers, setContainers] = useState<Container[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const jobKey = bundle?.id || '';

  useEffect(() => {
    if (!jobKey || !bundle) return;
    const alreadyHere = start !== 'none' && !bundle.rackCode && !bundle.containerBarcode && Boolean(bundle.machineBarcode);
    setBundles([bundle]);
    setOnStation(alreadyHere);
    setRackCode(bundle.rackCode || '');
    setStation(alreadyHere ? bundle.machineBarcode || '' : '');
    setDestination('');
    setCount(String(bundle.finalGood || ''));
    setError('');
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset only when a different bundle is opened
  }, [jobKey, start]);

  const needsMachines = start !== 'none';
  const needsRacks = place === 'bundles' || place === 'packing' || start === 'rack-machine';
  const needsContainers = place === 'container';

  useEffect(() => {
    if (!bundle) return;
    let cancelled = false;
    const tasks: Promise<void>[] = [];
    if (needsMachines) {
      tasks.push(
        loadFloorMachines(floorEquipmentFilter(floorStage, stationLabel)).then((rows) => {
          if (!cancelled) setMachines(rows);
        })
      );
    }
    if (needsRacks) {
      const stock = place === 'packing' ? 'packing' : 'bundles';
      tasks.push(
        loadFloorStorageRacks().then((rows) => {
          if (!cancelled) {
            setRacks(rows.filter((rack) => rack.stockType === stock && !PIECE_FLOORS.has(rack.floor || '')));
          }
        })
      );
    }
    if (needsContainers) {
      tasks.push(loadFloorBundleContainers().then((rows) => { if (!cancelled) setContainers(rows); }));
    }
    if (!tasks.length) return;
    Promise.all(tasks).catch((err: unknown) => {
      if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load the catalog');
    });
    return () => {
      cancelled = true;
    };
  }, [bundle, floorStage, needsContainers, needsMachines, needsRacks, place, stationLabel]);

  if (!bundle) return null;

  const codes = () => bundles.map((row) => row.barcode);
  const threadHint = bundles[0]?.threadHint || { lines: [], perPiece: 0 };
  const pieces = bundles.reduce((sum, row) => sum + (row.finalGood || row.qty || 0), 0);
  const threadExpected = threadHint.perPiece * pieces;

  /**
   * Starts the bundles on the station.
   */
  const begin = async () => {
    setLoading(true);
    setError('');
    try {
      await factoryRequest(`${base}/start`, {
        method: 'POST',
        body: JSON.stringify({ bundleBarcodes: codes(), rackCode, machineBarcode: station }),
      });
      setOnStation(true);
      setDestination('');
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start');
    } finally {
      setLoading(false);
    }
  };

  /**
   * Puts the bundles away, or records the piece count.
   */
  const finish = async () => {
    setLoading(true);
    setError('');
    try {
      const body: Record<string, unknown> = { bundleBarcodes: codes() };
      if (place === 'container') body.containerBarcode = destination;
      else if (place === 'count') body.pieceCount = Number(count);
      else body.rackCode = destination;
      if (thread) body.threadQuantity = threadExpected;
      await factoryRequest(place === 'count' ? `${base}/break` : `${base}/place`, { method: 'POST', body: JSON.stringify(body) });
      await onChanged();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not finish');
    } finally {
      setLoading(false);
    }
  };

  const showStart = start !== 'none' && !onStation;
  return (
    <FactoryDrawer open title={title} subtitle={bundle.orderNumber || bundle.orderId.slice(-6)} onClose={onClose}>
      <DrawerSection title="Bundles">
        <ul className="grid gap-2 p-3">
          {bundles.map((row) => (
            <li key={row.barcode} className="flex flex-wrap items-center gap-2 text-[12px] text-gray-900">
              <span className="font-mono font-bold">{row.barcode}</span>
              <span className="text-gray-600"> · {row.finalGood || row.qty} pcs</span>
              {row.barcode ? (
                <button
                  type="button"
                  className="rounded border border-gray-200 px-2 py-0.5 text-[10px] font-bold text-[#495057] hover:bg-gray-50"
                  onClick={() => {
                    setPrintBarcode(row.barcode);
                    window.setTimeout(() => triggerBundleLabelPrint(), 0);
                  }}
                >
                  Print label
                </button>
              ) : null}
            </li>
          ))}
        </ul>
        {printBarcode ? (
          <BundleLabel
            printing
            bundle={{
              barcode: printBarcode,
              orderId: bundle.orderId,
              orderNumber: bundle.orderNumber,
              qty: bundles.find((row) => row.barcode === printBarcode)?.qty || bundle.qty,
            }}
          />
        ) : null}
      </DrawerSection>
      {showStart ? (
        <DrawerSection title="Start">
          <form className="grid gap-3 p-3" onSubmit={(event) => { event.preventDefault(); begin().catch(() => undefined); }}>
            {start === 'rack-machine' ? (
              <>
                <label className="text-[11px] font-bold text-[#495057]" htmlFor="stRack">Current rack</label>
                <input
                  id="stRack"
                  aria-label="Current rack"
                  className={`${fieldClass} cursor-not-allowed bg-gray-50`}
                  value={rackCode}
                  readOnly
                  disabled
                />
              </>
            ) : null}
            <label className="text-[11px] font-bold text-[#495057]" htmlFor="stStation">{stationLabel}</label>
            <input id="stStation" aria-label={`${stationLabel} barcode`} className={fieldClass} value={station} onChange={(event) => setStation(event.target.value)} required />
            <select aria-label={stationLabel} className={fieldClass} value={station} onChange={(event) => setStation(event.target.value)}>
              <option value="">Select</option>
              {machines.map((machine) => <option key={machine.id} value={machine.barcode || ''}>{machine.name} · {machine.barcode}</option>)}
            </select>
            <button
              type="submit"
              className="rounded bg-purple-600 px-3 py-1.5 text-[11px] font-bold text-white disabled:cursor-not-allowed disabled:bg-gray-300 disabled:text-gray-600"
              disabled={loading || !station.trim()}
              title={station.trim() ? 'Start this bundle' : 'Scan or select the machine first'}
            >
              Start
            </button>
          </form>
        </DrawerSection>
      ) : (
        <DrawerSection title={place === 'count' ? 'Count' : 'Put away'}>
          <form className="grid gap-3 p-3" onSubmit={(event) => { event.preventDefault(); finish().catch(() => undefined); }}>
            {place === 'count' ? (
              <>
                <label className="text-[11px] font-bold text-[#495057]" htmlFor="stCount">Piece count</label>
                <input id="stCount" aria-label="Piece count" className={fieldClass} inputMode="numeric" value={count} onChange={(event) => setCount(event.target.value)} required />
              </>
            ) : null}
            {place === 'container' ? (
              <>
                <label className="text-[11px] font-bold text-[#495057]" htmlFor="stContainer">Container</label>
                <input id="stContainer" aria-label="Container barcode" className={fieldClass} value={destination} onChange={(event) => setDestination(event.target.value)} required />
                <select aria-label="Container list" className={fieldClass} value={destination} onChange={(event) => setDestination(event.target.value)}>
                  <option value="">Select container</option>
                  {containers.map((row) => <option key={row.id} value={row.code}>{row.name} · {row.code}</option>)}
                </select>
                {!containers.length ? <p className="text-[12px] text-gray-600">No bundle containers are in the catalog. <Link className="font-bold text-purple-600" href="/catalog/containers">Containers</Link></p> : null}
              </>
            ) : null}
            {place === 'bundles' || place === 'packing' ? (
              <>
                {thread ? (
                  <>
                    {threadHint.lines.length ? (
                      <ul className="grid gap-1 text-[12px] text-gray-700">
                        {threadHint.lines.map((line) => (
                          <li key={`${line.name}-${line.perPiece}`}>
                            {line.name} · {line.perPiece} per piece
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-[12px] text-gray-600">No embroidery thread is pinned on this order.</p>
                    )}
                    <label className="text-[11px] font-bold text-[#495057]" htmlFor="stThread">
                      Embroidery thread
                    </label>
                    <input
                      id="stThread"
                      aria-label="Embroidery thread"
                      type="number"
                      className={`${fieldClass} cursor-not-allowed bg-gray-50`}
                      value={threadExpected}
                      readOnly
                      disabled
                    />
                    <p className="text-[10px] text-gray-500">
                      {pieces} piece{pieces === 1 ? '' : 's'} × {threadHint.perPiece} per piece
                    </p>
                  </>
                ) : null}
                <label className="text-[11px] font-bold text-[#495057]" htmlFor="stDest">{place === 'packing' ? 'Packing rack' : 'Bundles rack'}</label>
                <input id="stDest" aria-label={place === 'packing' ? 'Packing rack' : 'Bundles rack'} className={fieldClass} value={destination} onChange={(event) => setDestination(event.target.value)} required />
                <select aria-label="Rack list" className={fieldClass} value={destination} onChange={(event) => setDestination(event.target.value)}>
                  <option value="">Select rack</option>
                  {racks.map((rack) => <option key={rack.id} value={rack.code}>{rack.name} · {rack.code}</option>)}
                </select>
                {!racks.length ? <p className="text-[12px] text-gray-600"><Link className="font-bold text-purple-600" href="/catalog/production-racks">Production racks</Link></p> : null}
              </>
            ) : null}
            <button
              type="submit"
              className="rounded bg-purple-600 px-3 py-1.5 text-[11px] font-bold text-white disabled:cursor-not-allowed disabled:bg-gray-300 disabled:text-gray-600"
              disabled={loading || (place === 'count' ? !(Number(count) > 0 && Number.isInteger(Number(count))) : !destination.trim())}
              title={
                place === 'count'
                  ? Number(count) > 0 && Number.isInteger(Number(count))
                    ? 'Break this bundle'
                    : 'Enter a whole piece count first'
                  : destination.trim()
                    ? 'Put this away'
                    : 'Scan or select where this goes first'
              }
            >
              {place === 'count' ? 'Break bundle' : 'Put away'}
            </button>
          </form>
        </DrawerSection>
      )}
      {error ? <p className="px-3 pb-3 text-[12px] text-red-600" role="alert">{error}</p> : null}
    </FactoryDrawer>
  );
}
