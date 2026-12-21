'use client';

import React, { useEffect, useState } from 'react';
import { factoryRequest, RollRow } from '@/shared/services/factoryApi';
import { AllocateRackPicker } from './AllocateRackPicker';
import { StorageRackCard } from './RackDetailsDrawer';

export interface AllocateRollDrawerProps {
  roll: RollRow;
  onClose: () => void;
  onSaved: () => void;
}

/**
 * Puts one weighed roll onto an existing storage rack.
 */
export function AllocateRollDrawer({ roll, onClose, onSaved }: AllocateRollDrawerProps) {
  const [racks, setRacks] = useState<StorageRackCard[]>([]);
  const [rackCode, setRackCode] = useState('');
  const [loadingRacks, setLoadingRacks] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setLoadingRacks(true);
    factoryRequest<{ results: StorageRackCard[] }>('/store/rack-board')
      .then((data) => setRacks(data.results || []))
      .catch((err) => setError(err instanceof Error ? err.message : 'Could not load racks'))
      .finally(() => setLoadingRacks(false));
  }, []);

  /**
   * Stores the roll and closes the drawer.
   */
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!rackCode) {
      setError('Select a rack');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await factoryRequest('/store/racks', {
        method: 'POST',
        body: JSON.stringify({ rollBarcode: roll.barcode, rackCode }),
      });
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not allocate this roll');
      setSaving(false);
    }
  };

  return (
    <>
      <div className="fixed inset-0 z-40 bg-black/50" onClick={onClose} aria-hidden />
      <aside className="fixed right-0 top-0 z-50 flex h-full w-full max-w-md flex-col bg-white shadow-2xl" aria-label="Allocate roll">
        <header className="flex items-center justify-between border-b border-gray-200 p-4">
          <h2 className="text-sm font-bold text-gray-800">Allocate {roll.rollCode || roll.barcode}</h2>
          <button type="button" className="rounded p-2 text-gray-500 hover:bg-gray-100" aria-label="Close allocate drawer" onClick={onClose}>
            <i className="ri-close-line text-xl" aria-hidden />
          </button>
        </header>
        <form className="flex min-h-0 flex-1 flex-col" onSubmit={save}>
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
            <p className="text-xs text-gray-600">{roll.fabricName || 'Fabric'} · lot {roll.receivedLotNumber || '—'}</p>
            <p className="text-[10px] font-bold uppercase text-gray-500">Rack</p>
            <AllocateRackPicker
              racks={racks}
              selectedCode={rackCode}
              loading={loadingRacks}
              onSelect={setRackCode}
            />
            {error ? <p className="text-sm text-red-600" role="alert">{error}</p> : null}
          </div>
          <footer className="border-t border-gray-100 p-4">
            <button type="submit" className="w-full rounded bg-primary px-3 py-2 text-xs font-bold text-white disabled:opacity-50" disabled={saving || !rackCode}>
              {saving ? 'Allocating…' : 'Allocate'}
            </button>
          </footer>
        </form>
      </aside>
    </>
  );
}
