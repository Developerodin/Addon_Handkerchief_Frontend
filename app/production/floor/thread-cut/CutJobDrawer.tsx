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
} from '@/shared/components/factory/DrawerFields';
import { factoryRequest } from '@/shared/services/factoryApi';
import { listProductionRacks, Machine, ProductionRack } from '@/shared/services/phase3CatalogService';
import { floorEquipmentFilter } from '@/shared/constants/productionFloors';
import { loadFloorMachines } from '../shared/floorCatalogCache';
import { racksForFloor } from '../shared/floorStepUi';
import { CutBundle } from './types';

/**
 * Starts hemmed bundles on a table and puts them back on a bundles rack. No thread is recorded.
 */
export function CutJobDrawer({
  bundle,
  onClose,
  onChanged,
}: {
  bundle: CutBundle | null;
  onClose: () => void;
  onChanged: () => Promise<void>;
}) {
  const [bundles, setBundles] = useState<CutBundle[]>([]);
  const [onTable, setOnTable] = useState(false);
  const [rackCode, setRackCode] = useState('');
  const [tableBarcode, setTableBarcode] = useState('');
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
    setOnTable(already);
    setRackCode(bundle.rackCode || '');
    setTableBarcode(already ? bundle.machineBarcode || '' : '');
    setDestination('');
    setError('');
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset only when a different bundle is opened
  }, [jobKey]);

  useEffect(() => {
    if (!jobKey) return;
    Promise.all([
      loadFloorMachines(floorEquipmentFilter('thread-cutting')),
      listProductionRacks({ page: 1, limit: 200, status: 'active' }),
    ])
      .then(([machineRows, rackPage]) => {
        setMachines(machineRows);
        setRacks(racksForFloor(rackPage.results || [], 'thread-cutting'));
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not load tables'));
  }, [jobKey]);

  if (!bundle) return null;

  /**
   * Puts the selected bundles on the table.
   */
  const start = async () => {
    setLoading(true);
    setError('');
    try {
      await factoryRequest('/production/thread-cut/start', {
        method: 'POST',
        body: JSON.stringify({
          bundleBarcodes: bundles.map((row) => row.barcode),
          rackCode,
          machineBarcode: tableBarcode,
        }),
      });
      setDestination('');
      await onChanged();
      // Put away only from Received (already on table), not right after start.
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start');
    } finally {
      setLoading(false);
    }
  };

  /**
   * Puts the cut bundles on a bundles rack.
   */
  const place = async () => {
    setLoading(true);
    setError('');
    try {
      await factoryRequest('/production/thread-cut/place', {
        method: 'POST',
        body: JSON.stringify({
          bundleBarcodes: bundles.map((row) => row.barcode),
          rackCode: destination,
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
    <FactoryDrawer open title="Thread cutting" subtitle={bundle.orderNumber || bundle.orderId.slice(-6)} onClose={onClose}>
      <DrawerSection title="Bundles">
        <ul className="grid gap-3">
          {bundles.map((row) => (
            <li key={row.barcode}>
              <DrawerJobItem code={row.barcode} meta={[`${row.qty} pcs`, row.orderNumber || row.orderId.slice(-6)]} />
            </li>
          ))}
        </ul>
      </DrawerSection>
      {!onTable ? (
        <DrawerSection title="Start">
          <form
            className="grid gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              start().catch(() => undefined);
            }}
          >
            <DrawerReadField id="tcRack" label="Current rack" value={rackCode} />
            <DrawerPickField
              id="tcTable"
              label="Table"
              hint="Pick the thread-cutting table. A machine from another floor is not filled in."
              value={tableBarcode}
              onChange={setTableBarcode}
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
            <DrawerPrimaryButton disabled={loading || !tableBarcode.trim()} title={tableBarcode.trim() ? 'Start thread cutting' : 'Pick or scan a table first'}>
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
            <DrawerNote>The threads are cut. Put the bundle on a thread-cutting rack (this floor only). Next floor is Final QC.</DrawerNote>
            <DrawerPickField
              id="tcDestination"
              label="Thread cutting rack"
              hint="This floor only (THC). Racks from other floors are hidden."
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
                  No thread-cutting racks yet.{' '}
                  <Link className="font-semibold text-[rgb(var(--primary))] hover:opacity-80" href="/catalog/production-racks">
                    Production racks
                  </Link>
                </p>
              }
            />
            <DrawerPrimaryButton
              icon="ri-inbox-archive-line"
              disabled={loading || !destination.trim()}
              title={destination.trim() ? 'Put the bundle on this rack' : 'Pick or scan a thread cutting rack first'}
            >
              {loading ? 'Saving…' : 'Put on rack'}
            </DrawerPrimaryButton>
          </form>
        </DrawerSection>
      )}
      {error ? (
        <p className="text-sm text-red-600" role="alert">
          {error}
        </p>
      ) : null}
    </FactoryDrawer>
  );
}
