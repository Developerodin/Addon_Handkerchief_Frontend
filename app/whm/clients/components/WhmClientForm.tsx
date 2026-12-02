'use client';

import React, { useEffect, useState } from 'react';
import { type WhmAddress, type WhmClient, whmPatch, whmPost } from '@/shared/services/whmService';

const inputClass =
  'w-full bg-white border border-gray-200 px-3 py-1.5 text-[11px] rounded focus:outline-none focus:ring-1 focus:ring-purple-500';

const emptyAddress = (): WhmAddress => ({
  line1: '',
  line2: '',
  city: '',
  state: '',
  pincode: '',
});

export interface WhmClientFormProps {
  initial?: WhmClient | null;
  clientId?: string;
  onSaved: () => void;
  onCancel: () => void;
}

/**
 * Shared create/edit form for WHM warehouse clients.
 */
export default function WhmClientForm({ initial, clientId, onSaved, onCancel }: WhmClientFormProps) {
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [type, setType] = useState<WhmClient['type']>('buyer');
  const [phone, setPhone] = useState('');
  const [gstin, setGstin] = useState('');
  const [status, setStatus] = useState<'active' | 'inactive'>('active');
  const [billing, setBilling] = useState<WhmAddress>(emptyAddress);
  const [shipping, setShipping] = useState<WhmAddress>(emptyAddress);
  const [copyBilling, setCopyBilling] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!initial) return;
    setCode(initial.code || '');
    setName(initial.name || '');
    setType(initial.type || 'buyer');
    setPhone(initial.phone || '');
    setGstin(initial.gstin || '');
    setStatus(initial.status === 'inactive' ? 'inactive' : 'active');
    setBilling({ ...emptyAddress(), ...initial.billingAddress });
    setShipping({ ...emptyAddress(), ...initial.shippingAddress });
  }, [initial]);

  useEffect(() => {
    if (copyBilling) setShipping({ ...billing });
  }, [copyBilling, billing]);

  /**
   * Persist client via POST or PATCH.
   */
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    const body = {
      code: code.trim(),
      name: name.trim(),
      type,
      phone: phone.trim(),
      gstin: gstin.trim(),
      status,
      billingAddress: billing,
      shippingAddress: copyBilling ? billing : shipping,
    };
    try {
      if (clientId) await whmPatch<WhmClient>(`/warehouse-clients/${clientId}`, body);
      else await whmPost<WhmClient>('/warehouse-clients', body);
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save client');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4" aria-label={clientId ? 'Edit warehouse client' : 'Add warehouse client'}>
      {error ? (
        <p className="text-[11px] text-red-700" role="alert">
          {error}
        </p>
      ) : null}
      <fieldset className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 border-0 p-0">
        <legend className="sr-only">Client details</legend>
        <Field label="Code" required>
          <input className={inputClass} value={code} onChange={(e) => setCode(e.target.value)} required aria-label="Client code" />
        </Field>
        <Field label="Name" required>
          <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} required aria-label="Client name" />
        </Field>
        <Field label="Type" required>
          <select className={inputClass} value={type} onChange={(e) => setType(e.target.value as WhmClient['type'])} aria-label="Client type">
            <option value="buyer">Buyer</option>
            <option value="holding">Holding</option>
            <option value="internal">Internal</option>
          </select>
        </Field>
        <Field label="Phone">
          <input className={inputClass} value={phone} onChange={(e) => setPhone(e.target.value)} aria-label="Phone" />
        </Field>
        <Field label="GSTIN">
          <input className={inputClass} value={gstin} onChange={(e) => setGstin(e.target.value)} aria-label="GSTIN" />
        </Field>
        <Field label="Status">
          <select className={inputClass} value={status} onChange={(e) => setStatus(e.target.value as 'active' | 'inactive')} aria-label="Status">
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </Field>
      </fieldset>

      <AddressBlock title="Billing address" value={billing} onChange={setBilling} disabled={false} />
      <div className="flex items-center gap-2">
        <input
          type="checkbox"
          id="copy-billing"
          checked={copyBilling}
          onChange={(e) => setCopyBilling(e.target.checked)}
          aria-label="Copy billing address to shipping"
        />
        <label htmlFor="copy-billing" className="text-[11px] text-gray-700">
          Shipping same as billing
        </label>
      </div>
      {!copyBilling ? <AddressBlock title="Shipping address" value={shipping} onChange={setShipping} disabled={false} /> : null}

      <div className="flex flex-wrap gap-2 pt-2">
        <button
          type="submit"
          disabled={saving}
          className="px-4 py-1.5 bg-purple-600 text-white text-[11px] font-bold rounded disabled:opacity-50"
        >
          {saving ? 'Saving…' : clientId ? 'Update client' : 'Create client'}
        </button>
        <button type="button" onClick={onCancel} className="px-4 py-1.5 border border-gray-200 text-[11px] font-bold rounded">
          Cancel
        </button>
      </div>
    </form>
  );
}

function Field({ label, required, children }: { label: string; required?: boolean; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="text-[10px] font-bold text-gray-600 uppercase block mb-1">
        {label}
        {required ? ' *' : ''}
      </span>
      {children}
    </label>
  );
}

interface AddressBlockProps {
  title: string;
  value: WhmAddress;
  onChange: (next: WhmAddress) => void;
  disabled: boolean;
}

/**
 * Address line fields grouped under a heading.
 */
function AddressBlock({ title, value, onChange, disabled }: AddressBlockProps) {
  const set = (key: keyof WhmAddress, v: string) => onChange({ ...value, [key]: v });
  return (
    <fieldset className="border border-gray-100 rounded p-3" disabled={disabled}>
      <legend className="text-[11px] font-bold text-gray-800 px-1">{title}</legend>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 mt-2">
        <Field label="Line 1">
          <input className={inputClass} value={value.line1 || ''} onChange={(e) => set('line1', e.target.value)} aria-label={`${title} line 1`} />
        </Field>
        <Field label="Line 2">
          <input className={inputClass} value={value.line2 || ''} onChange={(e) => set('line2', e.target.value)} aria-label={`${title} line 2`} />
        </Field>
        <Field label="City">
          <input className={inputClass} value={value.city || ''} onChange={(e) => set('city', e.target.value)} aria-label={`${title} city`} />
        </Field>
        <Field label="State">
          <input className={inputClass} value={value.state || ''} onChange={(e) => set('state', e.target.value)} aria-label={`${title} state`} />
        </Field>
        <Field label="Pincode">
          <input className={inputClass} value={value.pincode || ''} onChange={(e) => set('pincode', e.target.value)} aria-label={`${title} pincode`} />
        </Field>
      </div>
    </fieldset>
  );
}