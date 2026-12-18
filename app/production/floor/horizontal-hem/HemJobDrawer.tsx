'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { FactoryDrawer, DrawerSection } from '@/shared/components/factory/FactoryDrawer';
import {
  DrawerJobItem,
  DrawerPickField,
  DrawerPrimaryButton,
  DrawerReadField,
} from '@/shared/components/factory/DrawerFields';
import { factoryRequest } from '@/shared/services/factoryApi';
import { Machine, ProductionRack } from '@/shared/services/phase3CatalogService';
import { floorEquipmentFilter } from '@/shared/constants/productionFloors';
import { loadFloorMachines, loadFloorStorageRacks } from '../shared/floorCatalogCache';
import { racksForFloor } from '../shared/floorStepUi';
import { HemBundle } from './types';

/**
 * Starts checked bundles on a machine, records sewing thread, and puts them on a bundles rack.
 */
export function HemJobDrawer({
  bundle,
  onClose,
  onChanged,
}: {
  bundle: HemBundle | null;
  onClose: () => void;
  onChanged: () => Promise<void>;
}) {
  const [bundles, setBundles] = useState<HemBundle[]>([]);
  const [onMachine, setOnMachine] = useState(false);
  const [rackCode, setRackCode] = useState('');
  const [machineBarcode, setMachineBarcode] = useState('');
  const [destination, setDestination] = useState('');
  const [machines, setMachines] = useState<Machine[]>([]);
  const [racks, setRacks] = useState<ProductionRack[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const jobKey = bundle?.id || '';

  useEffect(() => {
    if (!jobKey || !bundle) return;
    setBundles([bundle]);
    const already = !bundle.rackCode && Boolean(bundle.machineBarcode);
    setOnMachine(already);
    setRackCode(bundle.rackCode || '');
    setMachineBarcode(already ? bundle.machineBarcode || '' : '');
    setDestination('');
    setError('');
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset only when a different bundle is opened
  }, [jobKey]);

  useEffect(() => {
    if (!bundle) return;
    let cancelled = false;
    Promise.all([
      loadFloorMachines(floorEquipmentFilter('horizontal-hem')),
      loadFloorStorageRacks(),
    ])
      .then(([machineRows, rackRows]) => {
        if (cancelled) return;
        setMachines(machineRows);
        setRacks(racksForFloor(rackRows, 'horizontal-hem'));
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load machines');
      });
    return () => {
      cancelled = true;
    };
  }, [bundle]);

  if (!bundle) return null;

  const thread = bundles[0]?.sewingThread || { lines: [], perPiece: 0 };
  const handkerchiefs = bundles.reduce((sum, row) => sum + (row.qty || 0), 0);
  const expected = thread.perPiece * handkerchiefs;

  /**
   * Puts the selected bundles on the machine.
   */
  const start = async () => {
    setLoading(true);
    setError('');
    try {
      await factoryRequest('/production/horizontal-hem/start', {
        method: 'POST',
        body: JSON.stringify({
          bundleBarcodes: bundles.map((row) => row.barcode),
          rackCode,
          machineBarcode,
        }),
      });
      setDestination('');
      await onChanged();
      // Put away only from Received (already on machine), not right after start.
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start');
    } finally {
      setLoading(false);
    }
  };

  /**
   * Records the hem, the thread used, and the bundles rack.
   */
  const place = async () => {
    setLoading(true);
    setError('');
    try {
      await factoryRequest('/production/horizontal-hem/place', {
        method: 'POST',
        body: JSON.stringify({
          bundleBarcodes: bundles.map((row) => row.barcode),
          rackCode: destination,
          threadQuantity: expected,
        }),
      });
      await onChanged();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not put bundles on the rack');
    } finally {
      setLoading(false);
    }
  };

  return (
    <FactoryDrawer open title="Horizontal hemming" subtitle={bundle.orderNumber || bundle.orderId.slice(-6)} onClose={onClose}>
      <DrawerSection title="Bundles">
        <ul className="grid gap-3">
          {bundles.map((row) => (
            <li key={row.barcode}>
              <DrawerJobItem
                code={row.barcode}
                meta={[`${row.qty} pcs`, row.orderNumber || row.orderId.slice(-6)]}
              />
            </li>
          ))}
        </ul>
      </DrawerSection>
      {!onMachine ? (
        <DrawerSection title="Start">
          <form
            className="grid gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              start().catch(() => undefined);
            }}
          >
            <DrawerReadField id="hhRack" label="Current rack" value={rackCode} />
            <DrawerPickField
              id="hhMachine"
              label="Table"
              hint="Pick the hemming table. A machine from another floor is not filled in."
              value={machineBarcode}
              onChange={setMachineBarcode}
              searchPlaceholder="Search table"
              pickPlaceholder="Pick a table"
              options={machines
                .filter((machine) => machine.barcode)
                .map((machine) => ({
                  id: machine.id,
                  value: machine.barcode || '',
                  label: `${machine.code} · ${machine.barcode}`,
                }))}
            />
            <DrawerPrimaryButton disabled={loading || !machineBarcode.trim()} title={machineBarcode.trim() ? 'Start hemming' : 'Pick or scan a table first'}>
              {loading ? 'Starting…' : 'Start'}
            </DrawerPrimaryButton>
          </form>
        </DrawerSection>
      ) : (
        <DrawerSection title="Put away">
          <form
            className="grid gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              place().catch(() => undefined);
            }}
          >
            <p className="text-sm leading-5 text-[#6e6e73]">The hem is done. Put the bundle on a horizontal hemming rack (this floor only). Inline checking can log this hem before that.</p>
            {thread.lines.length ? (
              <ul className="grid gap-1 text-sm text-[#3a3a3c]">
                {thread.lines.map((line) => (
                  <li key={`${line.name}-${line.perPiece}`}>
                    {line.name} · {line.perPiece} per piece
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-[#6e6e73]">No sewing thread is pinned on this order.</p>
            )}
            <DrawerReadField id="hhThread" label="Thread used" value={String(expected)} icon="ri-scissors-cut-line" />
            <p className="text-xs text-[#8e8e93]">
              {handkerchiefs} handkerchief{handkerchiefs === 1 ? '' : 's'} × {thread.perPiece} per piece
            </p>
            <DrawerPickField
              id="hhDestination"
              label="Horizontal hemming rack"
              hint="This floor only (HH). Racks from other floors are hidden."
              value={destination}
              onChange={setDestination}
              searchPlaceholder="Search rack"
              pickPlaceholder="Pick a rack"
              options={racks.map((rack) => ({
                id: rack.id,
                value: rack.code,
                label: `${rack.name} · ${rack.code}`,
              }))}
              empty={
                <p className="text-sm text-[#6e6e73]">
                  No horizontal hemming racks yet.{' '}
                  <Link className="font-semibold text-[rgb(var(--primary))] hover:opacity-80" href="/catalog/production-racks">
                    Production racks
                  </Link>
                </p>
              }
            />
            <DrawerPrimaryButton
              icon="ri-inbox-archive-line"
              disabled={loading || !destination.trim()}
              title={destination.trim() ? 'Put the bundle on this rack' : 'Pick or scan a horizontal hemming rack first'}
            >
              {loading ? 'Saving…' : 'Put on rack'}
            </DrawerPrimaryButton>
          </form>
        </DrawerSection>
      )}
      {error ? (
        <p className="px-1 pb-3 text-sm text-red-600" role="alert">
          {error}
        </p>
      ) : null}
    </FactoryDrawer>
  );
}
