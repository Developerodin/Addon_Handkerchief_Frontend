'use client';

import React, { useEffect, useState } from 'react';
import { FactoryDrawer, DrawerSection } from '@/shared/components/factory/FactoryDrawer';
import {
  DrawerJobItem,
  DrawerPickField,
  DrawerPrimaryButton,
  DrawerReadField,
  DrawerSecondaryButton,
} from '@/shared/components/factory/DrawerFields';
import { factoryRequest } from '@/shared/services/factoryApi';
import { listProductionRacks, ProductionRack } from '@/shared/services/phase3CatalogService';
import { InlineCheckBundle, InlineCheckMachine } from './types';

/**
 * One-step inline check: confirm against a horizontal-hemming machine and place on a bundles rack.
 */
export function InlineCheckJobDrawer({
  bundle,
  hemMachine,
  onClose,
  onChanged,
}: {
  bundle: InlineCheckBundle | null;
  hemMachine: InlineCheckMachine | null;
  onClose: () => void;
  onChanged: () => Promise<void>;
}) {
  const [rackCode, setRackCode] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [racks, setRacks] = useState<ProductionRack[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const jobKey = bundle?.id || '';

  useEffect(() => {
    if (!jobKey || !bundle) return;
    setRackCode(bundle.rackCode || '');
    setConfirmed(false);
    setError('');
  }, [jobKey, bundle]);

  useEffect(() => {
    if (!jobKey) return;
    listProductionRacks({ page: 1, limit: 200, status: 'active', floor: 'inline-check' })
      .then((page) => setRacks((page.results || []).filter((rack) => rack.floor === 'inline-check')))
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not load racks'));
  }, [jobKey]);

  if (!bundle || !hemMachine) return null;

  const machineLabel = hemMachine.name || hemMachine.code || hemMachine.barcode;

  const save = async () => {
    if (!confirmed) {
      setError('Confirm inline checking is done for this bundle');
      return;
    }
    setLoading(true);
    setError('');
    try {
      await factoryRequest('/production/inline-check/record', {
        method: 'POST',
        body: JSON.stringify({
          bundleBarcode: bundle.barcode,
          hemMachineBarcode: hemMachine.barcode,
          rackCode,
          confirmed: true,
        }),
      });
      await onChanged();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save inline checking');
    } finally {
      setLoading(false);
    }
  };

  return (
    <FactoryDrawer
      open
      title="Inline checking"
      subtitle={bundle.orderNumber || bundle.orderId.slice(-6)}
      onClose={onClose}
    >
      <DrawerSection title="Bundle">
        <DrawerJobItem code={bundle.barcode} meta={[`${bundle.qty} pcs`, bundle.orderNumber || bundle.orderId.slice(-6)]} />
      </DrawerSection>
      <DrawerSection title="Horizontal hemming machine">
        <DrawerReadField id="ilcMachine" label="Machine" value={`${machineLabel} · ${hemMachine.barcode}`} icon="ri-scissors-cut-line" />
      </DrawerSection>
      <DrawerSection title="Confirm">
        <label className="flex cursor-pointer items-start gap-3 text-sm text-[#1d1d1f]">
          <input
            type="checkbox"
            className="mt-1 h-4 w-4 rounded border-[#d2d2d7] text-[rgb(var(--primary))]"
            checked={confirmed}
            onChange={(event) => setConfirmed(event.target.checked)}
          />
          <span>
            Inline checking done for this bundle from <strong>{machineLabel}</strong>
          </span>
        </label>
      </DrawerSection>
      <DrawerSection title="Bundles rack">
        <DrawerPickField
          id="ilcRack"
          label="Put bundle on rack"
          hint="Inline-check floor racks only. Racks from other floors are hidden."
          value={rackCode}
          onChange={setRackCode}
          searchPlaceholder="Search rack"
          pickPlaceholder="Pick a rack"
          options={racks.map((rack) => ({
            id: rack.id,
            value: rack.code || rack.barcode || '',
            label: `${rack.name || rack.code} · ${rack.code}`,
          }))}
        />
      </DrawerSection>
      {error ? (
        <p className="mb-3 text-sm text-red-600" role="alert">
          {error}
        </p>
      ) : null}
      <div className="grid gap-2">
        <DrawerPrimaryButton
          type="button"
          icon="ri-inbox-archive-line"
          disabled={loading || !rackCode}
          title={rackCode ? 'Save and place this bundle' : 'Pick a rack first'}
          onClick={() => save().catch(() => undefined)}
        >
          {loading ? 'Saving…' : 'Save & place on rack'}
        </DrawerPrimaryButton>
        <DrawerSecondaryButton disabled={loading} onClick={onClose}>
          Cancel
        </DrawerSecondaryButton>
      </div>
    </FactoryDrawer>
  );
}