'use client';

import React, { useEffect, useState } from 'react';
import { FactoryDrawer, DrawerSection } from '@/shared/components/factory/FactoryDrawer';
import {
  DrawerJobItem,
  DrawerNote,
  DrawerPickField,
  DrawerPrimaryButton,
  DrawerReadField,
  DrawerSecondaryButton,
} from '@/shared/components/factory/DrawerFields';
import { factoryRequest } from '@/shared/services/factoryApi';
import { listProductionRacks, ProductionRack } from '@/shared/services/phase3CatalogService';
import { InlineCheckBundle, InlineCheckMachine, InlineCheckPhase } from './types';

/**
 * Inline check: during hemming (on machine) logs only; after hemming places onto a bundles rack.
 */
export function InlineCheckJobDrawer({
  bundle,
  hemMachine,
  phase,
  onClose,
  onChanged,
}: {
  bundle: InlineCheckBundle | null;
  hemMachine: InlineCheckMachine | null;
  phase: InlineCheckPhase;
  onClose: () => void;
  onChanged: () => Promise<void>;
}) {
  const [rackCode, setRackCode] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [racks, setRacks] = useState<ProductionRack[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const jobKey = bundle?.id || '';
  const duringHem = phase === 'during-hem';

  useEffect(() => {
    if (!jobKey || !bundle) return;
    setRackCode(bundle.rackCode || '');
    setConfirmed(false);
    setError('');
  }, [jobKey, bundle]);

  useEffect(() => {
    if (!jobKey || duringHem) return;
    listProductionRacks({ page: 1, limit: 200, status: 'active', floor: 'inline-check' })
      .then((page) => setRacks((page.results || []).filter((rack) => rack.floor === 'inline-check')))
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not load racks'));
  }, [jobKey, duringHem]);

  if (!bundle || !hemMachine) return null;

  const machineLabel = hemMachine.name || hemMachine.code || hemMachine.barcode;

  const save = async () => {
    if (!confirmed) {
      setError('Confirm inline checking is done for this bundle');
      return;
    }
    if (!duringHem && !rackCode.trim()) {
      setError('Pick a bundles rack first');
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
          ...(duringHem ? {} : { rackCode }),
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
      <div className="mb-4">
        {duringHem ? (
          <DrawerNote>
            Bundle is on the machine (received for hemming). This only logs the check — hemming stay open until you
            finish put-away on Horizontal hemming.
          </DrawerNote>
        ) : (
          <DrawerNote>Hemming is finished. Confirm the check and put the bundle on a rack for thread cutting.</DrawerNote>
        )}
      </div>
      <DrawerSection title="Confirm">
        <label className="flex cursor-pointer items-start gap-3 text-sm text-[#1d1d1f]">
          <input
            type="checkbox"
            className="mt-1 h-4 w-4 rounded border-[#d2d2d7] text-[rgb(var(--primary))]"
            checked={confirmed}
            onChange={(event) => setConfirmed(event.target.checked)}
          />
          <span>
            Inline checking done for this bundle{' '}
            {duringHem ? (
              <>
                while on <strong>{machineLabel}</strong>
              </>
            ) : (
              <>
                from <strong>{machineLabel}</strong> after hemming
              </>
            )}
          </span>
        </label>
      </DrawerSection>
      {!duringHem ? (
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
      ) : null}
      {error ? (
        <p className="mb-3 text-sm text-red-600" role="alert">
          {error}
        </p>
      ) : null}
      <div className="grid gap-2">
        <DrawerPrimaryButton
          type="button"
          icon={duringHem ? 'ri-checkbox-circle-line' : 'ri-inbox-archive-line'}
          disabled={loading || (!duringHem && !rackCode)}
          title={
            duringHem
              ? 'Save inline check log (bundle stays on machine)'
              : rackCode
                ? 'Save and place this bundle'
                : 'Pick a rack first'
          }
          onClick={() => save().catch(() => undefined)}
        >
          {loading ? 'Saving…' : duringHem ? 'Save check log' : 'Save & place on rack'}
        </DrawerPrimaryButton>
        <DrawerSecondaryButton disabled={loading} onClick={onClose}>
          Cancel
        </DrawerSecondaryButton>
      </div>
    </FactoryDrawer>
  );
}
