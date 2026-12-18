'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { FactoryDrawer, DrawerSection } from '@/shared/components/factory/FactoryDrawer';
import {
  DrawerJobItem,
  DrawerNote,
  DrawerPickField,
  DrawerPrimaryButton,
  DrawerReadField,
  DrawerSecondaryButton,
  DrawerTextField,
} from '@/shared/components/factory/DrawerFields';
import { factoryRequest } from '@/shared/services/factoryApi';
import { Container, Machine, ProductionRack } from '@/shared/services/phase3CatalogService';
import {
  floorEquipmentFilter,
  POST_FINAL_QC_STAGES,
  REMAINING_AFTER_FINAL_QC_FLOORS,
  THROUGH_FINAL_QC_FLOORS,
} from '@/shared/constants/productionFloors';
import { loadFloorBundleContainers, loadFloorMachines, loadFloorStorageRacks } from './floorCatalogCache';
import { BundleLabel, triggerBundleLabelPrint } from '@/shared/components/factory/BundleLabel';
import type { FloorBundle } from './StationPage';

const PIECE_FLOORS = new Set(['vertical-cut', 'selvage', 'half-moon', 'vertical-hem', 'single-piece-cutting']);

/**
 * Put-away racks for this station. After Final QC, only remaining-process floors.
 */
function placeRacksForStage(rows: ProductionRack[], stock: 'bundles' | 'packing', floorStage: string): ProductionRack[] {
  const matching = rows.filter((rack) => rack.stockType === stock);
  if (POST_FINAL_QC_STAGES.has(floorStage)) {
    return matching.filter((rack) => {
      const floor = rack.floor || '';
      if (THROUGH_FINAL_QC_FLOORS.has(floor) || PIECE_FLOORS.has(floor)) return false;
      return !floor || REMAINING_AFTER_FINAL_QC_FLOORS.has(floor);
    });
  }
  return matching.filter((rack) => !PIECE_FLOORS.has(rack.floor || ''));
}

type StartMode = 'machine' | 'rack-machine' | 'none';
type PlaceMode = 'bundles' | 'container' | 'count' | 'packing';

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
          if (!cancelled) setRacks(placeRacksForStage(rows, stock, floorStage));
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
      setDestination('');
      await onChanged();
      // Put away only from Received (already on station), not right after start.
      onClose();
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
        <ul className="grid gap-3">
          {bundles.map((row) => (
            <li key={row.barcode} className="grid gap-2">
              <DrawerJobItem code={row.barcode} meta={[`${row.finalGood || row.qty} pcs`, row.orderNumber || bundle.orderNumber]} />
              {row.barcode ? (
                <DrawerSecondaryButton
                  onClick={() => {
                    setPrintBarcode(row.barcode);
                    window.setTimeout(() => triggerBundleLabelPrint(), 0);
                  }}
                >
                  Print label
                </DrawerSecondaryButton>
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
          <form className="grid gap-4" onSubmit={(event) => { event.preventDefault(); begin().catch(() => undefined); }}>
            {start === 'rack-machine' ? <DrawerReadField id="stRack" label="Current rack" value={rackCode} /> : null}
            <DrawerPickField
              id="stStation"
              label={stationLabel}
              hint={`Pick the ${stationLabel.toLowerCase()}. A machine from another floor is not filled in.`}
              value={station}
              onChange={setStation}
              searchPlaceholder={`Search ${stationLabel.toLowerCase()}`}
              pickPlaceholder={`Pick a ${stationLabel.toLowerCase()}`}
              options={machines
                .filter((machine) => machine.barcode)
                .map((machine) => ({
                  id: machine.id,
                  value: machine.barcode || '',
                  label: `${machine.name} · ${machine.barcode}`,
                }))}
            />
            <DrawerPrimaryButton
              disabled={loading || !station.trim()}
              title={station.trim() ? 'Start this bundle' : 'Scan or select the machine first'}
            >
              {loading ? 'Starting…' : 'Start'}
            </DrawerPrimaryButton>
          </form>
        </DrawerSection>
      ) : (
        <DrawerSection title={place === 'count' ? 'Count' : 'Put away'}>
          <form className="grid gap-4" onSubmit={(event) => { event.preventDefault(); finish().catch(() => undefined); }}>
            {place === 'count' ? (
              <DrawerTextField id="stCount" label="Piece count" inputMode="numeric" value={count} onChange={setCount} required />
            ) : null}
            {place === 'container' ? (
              <DrawerPickField
                id="stContainer"
                label="Container"
                value={destination}
                onChange={setDestination}
                searchPlaceholder="Search container"
                pickPlaceholder="Pick a container"
                options={containers.map((row) => ({ id: row.id, value: row.code, label: `${row.name} · ${row.code}` }))}
                empty={
                  <p className="text-sm text-[#6e6e73]">
                    No bundle containers are in the catalog.{' '}
                    <Link className="font-semibold text-[rgb(var(--primary))]" href="/catalog/containers">
                      Containers
                    </Link>
                  </p>
                }
              />
            ) : null}
            {place === 'bundles' || place === 'packing' ? (
              <>
                {thread ? (
                  <>
                    {threadHint.lines.length ? (
                      <ul className="grid gap-1 text-sm text-[#3a3a3c]">
                        {threadHint.lines.map((line) => (
                          <li key={`${line.name}-${line.perPiece}`}>
                            {line.name} · {line.perPiece} per piece
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <DrawerNote>No embroidery thread is pinned on this order.</DrawerNote>
                    )}
                    <DrawerReadField id="stThread" label="Embroidery thread" value={String(threadExpected)} icon="ri-scissors-cut-line" />
                    <p className="text-xs text-[#8e8e93]">
                      {pieces} piece{pieces === 1 ? '' : 's'} × {threadHint.perPiece} per piece
                    </p>
                  </>
                ) : null}
                <DrawerPickField
                  id="stDest"
                  label={place === 'packing' ? 'Packing rack' : 'Bundles rack'}
                  value={destination}
                  onChange={setDestination}
                  searchPlaceholder="Search rack"
                  pickPlaceholder="Pick a rack"
                  options={racks.map((rack) => ({ id: rack.id, value: rack.code, label: `${rack.name} · ${rack.code}` }))}
                  empty={
                    <p className="text-sm text-[#6e6e73]">
                      <Link className="font-semibold text-[rgb(var(--primary))]" href="/catalog/production-racks">
                        Production racks
                      </Link>
                    </p>
                  }
                />
              </>
            ) : null}
            <DrawerPrimaryButton
              icon={place === 'count' ? 'ri-scissors-cut-line' : 'ri-inbox-archive-line'}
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
              {loading ? 'Saving…' : place === 'count' ? 'Break bundle' : 'Put away'}
            </DrawerPrimaryButton>
          </form>
        </DrawerSection>
      )}
      {error ? <p className="text-sm text-red-600" role="alert">{error}</p> : null}
    </FactoryDrawer>
  );
}
