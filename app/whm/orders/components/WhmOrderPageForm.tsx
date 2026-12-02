'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { StyleCodeSelectModal } from '@/app/catalog/style-codes/components/StyleCodeSelectModal';
import type { StyleCode } from '@/shared/services/styleCodeService';
import { factoryRequest, type PageResult } from '@/shared/services/factoryApi';
import {
  listWhmClients,
  whmPost,
  type WhmAddress,
  type WhmClient,
} from '@/shared/services/whmService';

const inputClass =
  'w-full bg-white border border-gray-200 rounded px-3 py-1.5 text-[11px] font-medium text-gray-800 focus:ring-0 focus:border-purple-300 placeholder:text-gray-400';
const labelClass = 'block text-[11px] font-bold text-[#495057] mb-1';

type Line = {
  styleCodeId: string;
  styleCode: string;
  eanCode: string;
  brand: string;
  pack: string;
  mrp: number;
  quantity: number;
};

type Combo = { id: string; comboCode: string; eanCode: string; brand?: string; pack?: string; mrp?: number };

const emptyAddress = (): WhmAddress => ({ line1: '', line2: '', city: '', state: '', pincode: '' });

const blankLine = (): Line => ({
  styleCodeId: '',
  styleCode: '',
  eanCode: '',
  brand: '',
  pack: '',
  mrp: 0,
  quantity: 1,
});

const today = () => new Date().toISOString().slice(0, 10);

/**
 * Format a stored address as one line for the selected-client summary.
 */
function formatAddress(address?: WhmAddress) {
  if (!address) return '—';
  const text = [address.line1, address.line2, address.city, address.state, address.pincode].filter(Boolean).join(', ');
  return text || '—';
}

type Props = {
  onCreated: () => void;
  onCancel: () => void;
};

/**
 * Full-page warehouse order. Same shape as the reference WHMS form:
 * client, date, reference, then catalog lines. Socks colour/pattern/pair fields are not here.
 */
export default function WhmOrderPageForm({ onCreated, onCancel }: Props) {
  const [clients, setClients] = useState<WhmClient[]>([]);
  const [clientType, setClientType] = useState<'' | WhmClient['type']>('');
  const [clientSearch, setClientSearch] = useState('');
  const [clientId, setClientId] = useState('');
  const [newClient, setNewClient] = useState(false);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [gstin, setGstin] = useState('');
  const [billing, setBilling] = useState<WhmAddress>(emptyAddress());
  const [shipping, setShipping] = useState<WhmAddress>(emptyAddress());
  const [orderDate, setOrderDate] = useState(today());
  const [customerRef, setCustomerRef] = useState('');
  const [lines, setLines] = useState<Line[]>([blankLine()]);
  const [pickIndex, setPickIndex] = useState<number | null>(null);
  const [comboQuery, setComboQuery] = useState('');
  const [combos, setCombos] = useState<Combo[]>([]);
  const [comboCode, setComboCode] = useState('');
  const [comboQuantity, setComboQuantity] = useState(1);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    listWhmClients({ q: clientSearch })
      .then((page) => setClients(page.results || []))
      .catch((err: Error) => setError(err.message));
  }, [clientSearch]);

  useEffect(() => {
    if (comboQuery.trim().length < 1) {
      setCombos([]);
      return;
    }
    const handle = window.setTimeout(() => {
      factoryRequest<PageResult<Combo>>(`/style-code-combos?search=${encodeURIComponent(comboQuery.trim())}&limit=20`)
        .then((page) => setCombos(page.results || []))
        .catch((err: Error) => setError(err.message));
    }, 250);
    return () => window.clearTimeout(handle);
  }, [comboQuery]);

  const visibleClients = clients.filter((client) => !clientType || client.type === clientType);
  const selected = clients.find((client) => client.id === clientId);

  const applyStyle = (style: StyleCode) => {
    if (pickIndex == null) return;
    setLines((current) =>
      current.map((line, index) =>
        index === pickIndex
          ? {
              styleCodeId: style.id,
              styleCode: style.styleCode,
              eanCode: style.eanCode || '',
              brand: style.brand || '',
              pack: style.pack || '',
              mrp: Number(style.mrp || 0),
              quantity: line.quantity || 1,
            }
          : line
      )
    );
    setPickIndex(null);
  };

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      let id = clientId;
      if (newClient) {
        const created = await whmPost<WhmClient>('/warehouse-clients', {
          code,
          name,
          type: clientType || 'buyer',
          phone,
          gstin,
          billingAddress: billing,
          shippingAddress: shipping,
        });
        id = created.id;
      }
      if (!id) throw new Error('Pick a client');
      const ready = lines.filter((line) => line.styleCodeId && line.quantity > 0);
      if (!ready.length && !comboCode) throw new Error('Add a style code or a combo');
      await whmPost('/warehouse-orders', {
        clientId: id,
        orderDate,
        customerRef,
        lines: ready.map((line) => ({ styleCodeId: line.styleCodeId, quantity: line.quantity })),
        ...(comboCode ? { comboCode, comboQuantity } : {}),
      });
      onCreated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the order');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      className="space-y-6"
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <div className="w-[3px] h-4 bg-purple-600 rounded-full" />
          <h2 className="text-[11px] font-bold text-gray-800 uppercase tracking-wide">Client</h2>
        </div>
        <label className="flex items-center gap-2 text-[11px] font-semibold text-gray-700">
          <input type="checkbox" checked={newClient} onChange={(e) => setNewClient(e.target.checked)} />
          New client
        </label>
        {newClient ? (
          <div className="grid grid-cols-12 gap-3">
            <Field label="Code" className="col-span-12 sm:col-span-4">
              <input className={inputClass} value={code} onChange={(e) => setCode(e.target.value)} required aria-label="Client code" />
            </Field>
            <Field label="Name" className="col-span-12 sm:col-span-4">
              <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} required aria-label="Client name" />
            </Field>
            <Field label="Type" className="col-span-12 sm:col-span-4">
              <TypeSelect value={clientType || 'buyer'} onChange={(value) => setClientType(value)} />
            </Field>
            <Field label="Phone" className="col-span-12 sm:col-span-6">
              <input className={inputClass} value={phone} onChange={(e) => setPhone(e.target.value)} aria-label="Phone" />
            </Field>
            <Field label="GSTIN" className="col-span-12 sm:col-span-6">
              <input className={inputClass} value={gstin} onChange={(e) => setGstin(e.target.value)} aria-label="GSTIN" />
            </Field>
            <AddressFields title="Billing address" value={billing} onChange={setBilling} />
            <AddressFields title="Shipping address" value={shipping} onChange={setShipping} />
          </div>
        ) : (
          <div className="grid grid-cols-12 gap-3">
            <Field label="Type" className="col-span-12 sm:col-span-3">
              <TypeSelect value={clientType} onChange={setClientType} allowAll />
            </Field>
            <Field label="Search" className="col-span-12 sm:col-span-4">
              <input className={inputClass} value={clientSearch} onChange={(e) => setClientSearch(e.target.value)} placeholder="Code or name" aria-label="Search client" />
            </Field>
            <Field label="Client" className="col-span-12 sm:col-span-5">
              <select className={inputClass} value={clientId} onChange={(e) => setClientId(e.target.value)} required aria-label="Client">
                <option value="">Select client</option>
                {visibleClients.map((client) => (
                  <option key={client.id} value={client.id}>{client.code} — {client.name}</option>
                ))}
              </select>
            </Field>
            {selected ? (
              <div className="col-span-12 grid grid-cols-2 gap-2 text-[11px] text-gray-700 bg-gray-50 border border-gray-100 rounded p-3">
                <p><span className="font-bold">Phone</span> {selected.phone || '—'}</p>
                <p><span className="font-bold">GSTIN</span> {selected.gstin || '—'}</p>
                <p className="col-span-2"><span className="font-bold">Billing</span> {formatAddress(selected.billingAddress)}</p>
                <p className="col-span-2"><span className="font-bold">Shipping</span> {formatAddress(selected.shippingAddress)}</p>
              </div>
            ) : null}
          </div>
        )}
      </section>

      <div className="grid grid-cols-12 gap-3">
        <Field label="Date" className="col-span-12 sm:col-span-4">
          <input type="date" className={inputClass} value={orderDate} onChange={(e) => setOrderDate(e.target.value)} aria-label="Order date" />
        </Field>
        <Field label="Customer reference" className="col-span-12 sm:col-span-8">
          <input className={inputClass} value={customerRef} onChange={(e) => setCustomerRef(e.target.value)} placeholder="Buyer PO or external number" aria-label="Customer reference" />
        </Field>
      </div>

      <section className="border-t border-gray-100 pt-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-[3px] h-4 bg-purple-600 rounded-full" />
            <h2 className="text-[11px] font-bold text-gray-800 uppercase tracking-wide">Style codes</h2>
            <span className="text-[10px] font-bold text-gray-500">{lines.length}</span>
          </div>
          <div className="flex items-center gap-2">
            <Link href="/catalog/style-codes" target="_blank" className="text-[10px] font-bold text-purple-600">Catalog</Link>
            <button type="button" className="px-3 py-1.5 text-[11px] font-bold border border-gray-200 rounded" onClick={() => setLines((current) => [...current, blankLine()])}>Add row</button>
          </div>
        </div>
        {lines.map((line, index) => (
          <div key={`${line.styleCodeId}-${index}`} className="border border-gray-200 rounded p-3">
            <div className="flex justify-between mb-2">
              <span className="text-[11px] font-bold text-gray-700">Row {index + 1}</span>
              <div className="flex gap-2">
                <button type="button" className="text-[10px] font-bold text-purple-700 bg-purple-50 border border-purple-100 rounded px-2 py-1" onClick={() => setPickIndex(index)}>Pick style code</button>
                <button type="button" className="text-[11px] font-bold text-red-600" onClick={() => setLines((current) => current.filter((_, i) => i !== index))}>Remove</button>
              </div>
            </div>
            {!line.styleCodeId ? <p className="text-[10px] text-amber-700 mb-2">Pick a style code. EAN, brand, pack and MRP come from the master.</p> : null}
            <div className="grid grid-cols-12 gap-2">
              <Readonly label="Style code" value={line.styleCode} />
              <Readonly label="EAN" value={line.eanCode} />
              <Readonly label="Brand" value={line.brand} />
              <Readonly label="Pack" value={line.pack} />
              <Readonly label="MRP" value={line.styleCodeId ? String(line.mrp) : ''} />
              <Field label="Quantity" className="col-span-12 sm:col-span-4">
                <input type="number" min={1} className={inputClass} value={line.quantity} aria-label={`Quantity row ${index + 1}`} onChange={(e) => setLines((current) => current.map((row, i) => i === index ? { ...row, quantity: Number(e.target.value) } : row))} />
              </Field>
            </div>
          </div>
        ))}
      </section>

      <section className="border-t border-gray-100 pt-4 space-y-3">
        <div className="flex items-center gap-2">
          <div className="w-[3px] h-4 bg-purple-600 rounded-full" />
          <h2 className="text-[11px] font-bold text-gray-800 uppercase tracking-wide">Style code combo</h2>
        </div>
        <p className="text-[10px] text-gray-500">A combo expands into its component style codes on save. The order does not keep a combo line.</p>
        <div className="grid grid-cols-12 gap-3">
          <Field label="Search combo" className="col-span-12 sm:col-span-4">
            <input className={inputClass} value={comboQuery} onChange={(e) => setComboQuery(e.target.value)} aria-label="Search combo" />
          </Field>
          <Field label="Combo" className="col-span-12 sm:col-span-5">
            <select className={inputClass} value={comboCode} onChange={(e) => setComboCode(e.target.value)} aria-label="Combo">
              <option value="">None</option>
              {combos.map((combo) => (
                <option key={combo.id} value={combo.comboCode}>{combo.comboCode} · {combo.brand || '—'} · {combo.eanCode}</option>
              ))}
            </select>
          </Field>
          <Field label="Combo quantity" className="col-span-12 sm:col-span-3">
            <input type="number" min={1} className={inputClass} value={comboQuantity} onChange={(e) => setComboQuantity(Number(e.target.value))} aria-label="Combo quantity" />
          </Field>
        </div>
      </section>

      {error ? <p className="text-[11px] text-red-700" role="alert">{error}</p> : null}
      <div className="flex justify-end gap-2 border-t border-gray-100 pt-4">
        <button type="button" className="px-3 py-1.5 text-[11px] font-bold border border-gray-200 rounded" onClick={onCancel}>Cancel</button>
        <button type="submit" disabled={saving} className="px-3 py-1.5 text-[11px] font-bold rounded bg-purple-600 text-white disabled:opacity-50">{saving ? 'Saving' : 'Save order'}</button>
      </div>

      <StyleCodeSelectModal open={pickIndex != null} onClose={() => setPickIndex(null)} onSelect={applyStyle} />
    </form>
  );
}

function Field({ label, className, children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <label className={className}>
      <span className={labelClass}>{label}</span>
      {children}
    </label>
  );
}

function Readonly({ label, value }: { label: string; value: string }) {
  return (
    <Field label={label} className="col-span-12 sm:col-span-4">
      <input className={`${inputClass} bg-gray-50`} value={value} readOnly aria-label={label} />
    </Field>
  );
}

function TypeSelect({
  value,
  onChange,
  allowAll,
}: {
  value: '' | WhmClient['type'];
  onChange: (value: '' | WhmClient['type']) => void;
  allowAll?: boolean;
}) {
  return (
    <select className={inputClass} value={value} onChange={(e) => onChange(e.target.value as '' | WhmClient['type'])} aria-label="Client type">
      {allowAll ? <option value="">All types</option> : null}
      <option value="buyer">Buyer</option>
      <option value="holding">Holding</option>
      <option value="internal">Internal</option>
    </select>
  );
}

function AddressFields({ title, value, onChange }: { title: string; value: WhmAddress; onChange: (next: WhmAddress) => void }) {
  const set = (key: keyof WhmAddress, text: string) => onChange({ ...value, [key]: text });
  return (
    <div className="col-span-12 sm:col-span-6 border border-gray-100 rounded p-3 space-y-2">
      <p className="text-[11px] font-bold text-gray-700">{title}</p>
      <input className={inputClass} placeholder="Line 1" value={value.line1 || ''} onChange={(e) => set('line1', e.target.value)} aria-label={`${title} line 1`} />
      <input className={inputClass} placeholder="Line 2" value={value.line2 || ''} onChange={(e) => set('line2', e.target.value)} aria-label={`${title} line 2`} />
      <div className="grid grid-cols-3 gap-2">
        <input className={inputClass} placeholder="City" value={value.city || ''} onChange={(e) => set('city', e.target.value)} aria-label={`${title} city`} />
        <input className={inputClass} placeholder="State" value={value.state || ''} onChange={(e) => set('state', e.target.value)} aria-label={`${title} state`} />
        <input className={inputClass} placeholder="Pincode" value={value.pincode || ''} onChange={(e) => set('pincode', e.target.value)} aria-label={`${title} pincode`} />
      </div>
    </div>
  );
}
