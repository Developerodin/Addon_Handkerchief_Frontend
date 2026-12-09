'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { FactoryDrawer, DrawerSection } from '@/shared/components/factory/FactoryDrawer';
import { factoryRequest } from '@/shared/services/factoryApi';
import { listProductionRacks, Machine, ProductionRack } from '@/shared/services/phase3CatalogService';
import { floorEquipmentFilter } from '@/shared/constants/productionFloors';
import { loadFloorMachines } from '../shared/floorCatalogCache';
import { floorActionClass, racksOnFloor } from '../shared/floorStepUi';
import { CutBundle } from './types';

const fieldClass =
  'w-full rounded border border-gray-200 px-3 py-1.5 text-[11px] font-medium text-[#495057] focus:border-purple-300 focus:ring-0';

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
        setRacks(racksOnFloor(rackPage.results || [], 'final-qc', 'bundles'));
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
      setOnTable(true);
      setDestination('');
      await onChanged();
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
        <ul className="grid gap-2 p-3">
          {bundles.map((row) => (
            <li key={row.barcode} className="text-[12px] text-gray-900">
              <span className="font-mono font-bold">{row.barcode}</span>
              <span className="text-gray-600"> · {row.qty} pcs · {row.orderNumber || row.orderId.slice(-6)}</span>
            </li>
          ))}
        </ul>
      </DrawerSection>
      {!onTable ? (
        <DrawerSection title="Start">
          <form
            className="grid gap-3 p-3"
            onSubmit={(event) => {
              event.preventDefault();
              start().catch(() => undefined);
            }}
          >
            <label className="text-[11px] font-bold text-[#495057]" htmlFor="tcRack">
              Current rack
            </label>
            <input
              id="tcRack"
              aria-label="Current rack"
              className={`${fieldClass} cursor-not-allowed bg-gray-50`}
              value={rackCode}
              autoComplete="off"
              readOnly
              disabled
            />
            <label className="text-[11px] font-bold text-[#495057]" htmlFor="tcTable">
              Table
            </label>
            <input id="tcTable" aria-label="Table barcode" className={fieldClass} value={tableBarcode} autoComplete="off" placeholder="Scan table" onChange={(event) => setTableBarcode(event.target.value)} required />
            <select aria-label="Table" className={fieldClass} value={tableBarcode} onChange={(event) => setTableBarcode(event.target.value)}>
              <option value="">Select table</option>
              {machines.map((machine) => (
                <option key={machine.id} value={machine.barcode || ''}>
                  {machine.name} · {machine.barcode}
                </option>
              ))}
            </select>
            <button type="submit" className={floorActionClass} disabled={loading || !tableBarcode.trim()} title={tableBarcode.trim() ? 'Start thread cutting' : 'Pick or scan a table first'}>
              Start
            </button>
          </form>
        </DrawerSection>
      ) : (
        <DrawerSection title="Put away">
          <form
            className="grid gap-3 p-3"
            onSubmit={(event) => {
              event.preventDefault();
              place().catch(() => undefined);
            }}
          >
            <p className="text-[12px] text-gray-600">The threads are cut. Scan the bundles rack.</p>
            {!racks.length ? (
              <p className="text-[12px] text-gray-600">
                No bundles racks are in the catalog.{' '}
                <Link className="font-bold text-purple-600 hover:text-purple-700" href="/catalog/production-racks">
                  Bundle racks
                </Link>
              </p>
            ) : null}
            <p className="text-[12px] text-gray-600">Next floor is Final QC. Use a final QC rack.</p>
            <label className="text-[11px] font-bold text-[#495057]" htmlFor="tcDestination">
              Final QC rack
            </label>
            <input id="tcDestination" aria-label="Bundles rack" className={fieldClass} value={destination} autoComplete="off" onChange={(event) => setDestination(event.target.value)} required />
            <select aria-label="Bundles rack list" className={fieldClass} value={destination} onChange={(event) => setDestination(event.target.value)}>
              <option value="">Select rack</option>
              {racks.map((rack) => (
                <option key={rack.id} value={rack.code}>
                  {rack.name} · {rack.code}
                </option>
              ))}
            </select>
            <button type="submit" className={floorActionClass} disabled={loading || !destination.trim()} title={destination.trim() ? 'Put the bundle on this rack' : 'Pick or scan a final QC rack first'}>
              Put on rack
            </button>
          </form>
        </DrawerSection>
      )}
      {error ? (
        <p className="px-3 pb-3 text-[12px] text-red-600" role="alert">
          {error}
        </p>
      ) : null}
    </FactoryDrawer>
  );
}
