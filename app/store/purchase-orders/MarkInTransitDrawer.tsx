'use client';

import React, { useEffect, useState } from 'react';
import { toast } from 'react-hot-toast';
import { factoryRequest, LotRow, PageResult, PurchaseOrderRow } from '@/shared/services/factoryApi';
import { approvedCutoffKeys, cutoffKey } from './cutoffApproval';
import { FileUploadService, UploadedFile } from '@/shared/services/fileUploadService';
import { formatInr } from './add/purchaseOrderFormModel';
import {
  cartonPayload,
  cartonQuantity,
  enrichCartons,
  FabricMasterHit,
  millOldSortKey,
  ParsedPackingList,
  totalsFromCartons,
} from './packingListPdf';
import { readPackingListPdf } from './packingListPdfRead';
import { PackingListPdfPreview } from './PackingListPdfPreview';
import {
  emptyTransitEntry,
  entryFromPackingList,
  lineQuantitiesFromCartons,
  orderAmount,
  PackingCarton,
  PackingListRow,
  transitEntryError,
  TransitPackEntry,
} from './markInTransitModel';
import { PacklistEntry } from './PacklistEntry';

const cell = 'border border-gray-300 px-2 py-1.5 text-left text-[10px] font-bold uppercase tracking-wider text-gray-700';

interface MarkInTransitDrawerProps {
  order: PurchaseOrderRow | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}

/**
 * Right drawer that records a packlist and marks the purchase order in transit.
 */
export function MarkInTransitDrawer({ order, onClose, onSaved }: MarkInTransitDrawerProps) {
  const [entries, setEntries] = useState<TransitPackEntry[]>([emptyTransitEntry(order)]);
  const [approvedKeys, setApprovedKeys] = useState<Set<string>>(new Set());
  const [lotId, setLotId] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(false);
  const [readingPdf, setReadingPdf] = useState(false);
  const [pendingPdf, setPendingPdf] = useState<{ entryKey: string; file: File } | null>(null);
  const [millDraft, setMillDraft] = useState('');
  const [preview, setPreview] = useState<{ entryKey: string; parsed: ParsedPackingList; cartons: PackingCarton[]; file: File } | null>(null);

  useEffect(() => {
    if (!order) return undefined;
    let cancelled = false;
    setEntries([emptyTransitEntry(order)]);
    setApprovedKeys(new Set());
    setLotId('');
    setError('');
    setLoading(true);
    Promise.all([
      factoryRequest<PageResult<PackingListRow>>(`/store/packing-lists?poId=${order.id}&limit=50`),
      factoryRequest<PageResult<LotRow>>(`/store/lots?poId=${order.id}&limit=20`),
    ])
      .then(([data, lots]) => {
        if (cancelled) return;
        const lot = lots.results?.[0];
        const keys = approvedCutoffKeys(lot?.cutoffs);
        setApprovedKeys(keys);
        setLotId(lot?.id || '');
        const saved = (data.results || []).map(entryFromPackingList).map((entry) => ({
          ...entry,
          lineIds: entry.lineIds.filter((id) => {
            const line = (order.lines || []).find((row) => row.lineId === id);
            return Boolean(line && keys.has(cutoffKey(line)));
          }),
        }));
        setEntries(saved.length ? saved : [emptyTransitEntry(order)]);
        setPendingPdf(null);
      })
      .catch((err) => {
        if (cancelled) return;
        const message = err instanceof Error ? err.message : 'Could not load the packlist';
        setError(message);
        toast.error(message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [order]);

  useEffect(() => {
    if (!order) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !saving) onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [order, saving, onClose]);

  if (!order) return null;

  const patch = (key: string, next: Partial<TransitPackEntry>) => {
    setEntries((rows) => rows.map((row) => (row.key === key ? { ...row, ...next } : row)));
  };

  const openPdf = async (entryKey: string, file: File, millName: string) => {
    if (!order) return;
    setReadingPdf(true);
    setError('');
    try {
      const parsed = await readPackingListPdf(file, millName);
      const keys = Array.from(new Set(parsed.cartons.map((row) => millOldSortKey(`${row.millSortKey}\n${row.materialCode}`) || row.millSortKey).filter(Boolean)));
      const catalogs: FabricMasterHit[] = [];
      for (const key of keys) {
        try {
          const page = await factoryRequest<PageResult<FabricMasterHit>>(`/fabric-catalogs?search=${encodeURIComponent(key)}&limit=20`);
          catalogs.push(...(page.results || []));
        } catch {
          // The purchase-order lines already carry Mill Old and Mill New.
        }
      }
      const cartons = enrichCartons(parsed.cartons, catalogs, order.lines || [], approvedKeys);
      setPreview({ entryKey, parsed, cartons, file });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not read the packing list';
      setError(message);
      toast.error(message);
    } finally {
      setReadingPdf(false);
    }
  };

  const requestPdf = (entryKey: string, file: File) => {
    setMillDraft(order.supplierName || '');
    setPendingPdf({ entryKey, file });
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!lotId) {
      const message = 'Approve a cutoff before marking this order in transit';
      setError(message);
      toast.error(message);
      return;
    }
    const anyApproved = (order.lines || []).some((line) => approvedKeys.has(cutoffKey(line)));
    if (!anyApproved) {
      const message = 'Cutoff is not approved';
      setError(message);
      toast.error(message);
      return;
    }
    const issue = entries
      .map((entry, index) => transitEntryError(entry, index, order.lines || [], approvedKeys))
      .find(Boolean);
    if (issue) {
      setError(issue);
      toast.error(issue);
      return;
    }
    setSaving(true);
    setError('');
    try {
      const savedLotId = lotId;
      for (const entry of entries) {
        const selected = (order.lines || []).filter((line) => entry.lineIds.includes(line.lineId));
        const uploaded = await uploadEntryFiles(entry.files);
        const cartonNames = Array.from(new Set(entry.cartons.map((row) => row.fabricName).filter(Boolean)));
        const body = {
          lotId: savedLotId,
          packingListCode: entry.packingNumber.trim(),
          shipmentDate: entry.dispatchDate,
          expectedDelivery: entry.estimatedDelivery,
          fabricName: cartonNames.length ? cartonNames.join(', ') : selected.map((line) => line.fabricName).filter(Boolean).join(', '),
          rolls: Number(entry.rolls),
          boxes: Number(entry.rolls),
          quantity: Number(entry.quantity) || 0,
          weight: Number(entry.weight),
          courierName: entry.courierName.trim(),
          courierNumber: entry.courierNumber.trim(),
          vehicleNumber: entry.vehicleNumber.trim(),
          challanNumber: entry.challanNumber.trim(),
          notes: entry.notes.trim(),
          millName: entry.millName.trim(),
          consigneeName: entry.consigneeName.trim(),
          customerCity: entry.customerCity.trim(),
          invoiceNumber: entry.invoiceNumber.trim(),
          invoiceDate: entry.invoiceDate || null,
          division: entry.division.trim(),
          lrNo: entry.lrNo.trim(),
          lrDate: entry.lrDate || null,
          lineIds: entry.lineIds,
          cartons: entry.cartons.map(cartonPayload),
          files: [...entry.savedFiles, ...uploaded],
        };
        if (entry.id) {
          await factoryRequest(`/store/packing-lists/${entry.id}`, { method: 'PATCH', body: JSON.stringify(body) });
        } else {
          await factoryRequest('/store/packing-lists', { method: 'POST', body: JSON.stringify(body) });
        }
      }
      toast.success(`${order.number} marked in transit`);
      await onSaved();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not mark the order in transit';
      setError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  const anyApproved = (order.lines || []).some((line) => approvedKeys.has(cutoffKey(line)));
  const packingBlocked = !loading && !anyApproved;

  return (
    <div className="fixed inset-0 z-[80] flex justify-end bg-gray-900/40" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) onClose(); }}>
      <aside role="dialog" aria-modal="true" aria-labelledby="transit-title" className="flex h-full w-full max-w-[1100px] flex-col bg-white shadow-2xl">
        <header className="flex items-start justify-between bg-primary px-4 py-3 text-white">
          <div>
            <h2 id="transit-title" className="text-sm font-bold">Mark Order as In Transit</h2>
            <p className="text-xs text-white/80">{order.number}</p>
          </div>
          <button type="button" aria-label="Close" className="rounded p-1 text-white hover:bg-white/10" disabled={saving} onClick={onClose}>
            <i className="ri-close-line text-lg" aria-hidden />
          </button>
        </header>
        <form className="flex min-h-0 flex-1 flex-col" onSubmit={submit}>
          <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
            <section>
              <h3 className="mb-2 text-sm font-semibold text-gray-800">Order Details</h3>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                <Detail label="PO Number" value={order.number} />
                <Detail label="Supplier" value={order.supplierName} />
                <Detail label="Order Date" value={order.purchaseDate ? new Date(order.purchaseDate).toLocaleDateString('en-GB') : '—'} />
                <Detail label="Total Amount" value={formatInr(orderAmount(order.lines))} />
              </div>
            </section>
            <section>
              <h3 className="mb-2 text-sm font-semibold text-gray-800">Order Items</h3>
              <div className="overflow-x-auto">
                <table className="min-w-full border border-gray-300 text-xs">
                  <thead className="bg-gray-50">
                    <tr>
                      <th className={cell}>Fabric name</th>
                      <th className={cell}>Type</th>
                      <th className={cell}>Color</th>
                      <th className={cell}>Qty</th>
                      <th className={cell}>Unit</th>
                      <th className={cell}>Rate (₹)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(order.lines || []).map((line) => (
                      <tr key={line.lineId}>
                        <td className="border border-gray-300 px-2 py-1.5">{line.fabricName || '—'}</td>
                        <td className="border border-gray-300 px-2 py-1.5">{line.fabricTypeName || '—'}</td>
                        <td className="border border-gray-300 px-2 py-1.5">{line.colourName || '—'}</td>
                        <td className="border border-gray-300 px-2 py-1.5 text-right">{Number(line.quantity || 0).toLocaleString('en-IN')}</td>
                        <td className="border border-gray-300 px-2 py-1.5">{line.unitName || '—'}</td>
                        <td className="border border-gray-300 px-2 py-1.5 text-right">{formatInr(line.rate || 0)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
            <p className="text-xs text-gray-500">
              {loading
                ? 'Loading the saved packlist…'
                : packingBlocked
                  ? 'Approve cutoff before adding a packing entry.'
                  : 'Each packlist entry is one row. Select the fabric lines, enter shipment qty per line, then fill packing, courier, dates, rolls, weight, and notes. Total qty is auto-calculated.'}
            </p>
            {loading ? null : packingBlocked ? (
              <p className="rounded border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                Approve cutoff before adding a packing entry. Receiving and later steps stay blocked until cutoff is approved.
              </p>
            ) : (
              entries.map((entry, index) => (
                <PacklistEntry
                  key={entry.key}
                  index={index}
                  entry={entry}
                  lines={order.lines || []}
                  approvedKeys={approvedKeys}
                  canRemove={entries.length > 1}
                  onChange={(next) => patch(entry.key, next)}
                  onRemove={() => setEntries((rows) => rows.filter((row) => row.key !== entry.key))}
                  onPdf={(file) => requestPdf(entry.key, file)}
                  readingPdf={readingPdf}
                  onCartons={(cartons) => {
                    const totals = totalsFromCartons(cartons);
                    const packed = cartonQuantity(cartons);
                    const lineIds = totals.lineIds.length ? totals.lineIds : entry.lineIds;
                    const lineQuantities = lineQuantitiesFromCartons(cartons);
                    patch(entry.key, {
                      cartons,
                      rolls: totals.rolls,
                      weight: totals.weight,
                      quantity: packed > 0 ? String(packed) : '',
                      lineIds,
                      lineQuantities,
                    });
                  }}
                />
              ))
            )}
            {error ? <p className="rounded border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800" role="alert">{error}</p> : null}
            <div className="flex justify-center">
              <button
                type="button"
                className="text-xs font-semibold text-primary hover:underline disabled:cursor-not-allowed disabled:text-gray-400 disabled:no-underline"
                disabled={loading || packingBlocked}
                onClick={() => setEntries((rows) => [...rows, emptyTransitEntry(order)])}
              >
                + Add Another Entry
              </button>
            </div>
          </div>
          <footer className="flex justify-end gap-2 border-t border-gray-200 bg-white px-4 py-3">
            <button type="button" className="rounded border border-gray-300 bg-white px-4 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50" disabled={saving} onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="inline-flex items-center gap-1.5 rounded bg-primary px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-60" disabled={saving || loading || packingBlocked}>
              {saving ? <i className="ri-loader-4-line animate-spin" aria-hidden /> : <i className="ri-check-line" aria-hidden />}
              Update to In Transit
            </button>
          </footer>
        </form>
        {preview && order ? (
          <PackingListPdfPreview
            parsed={preview.parsed}
            order={order}
            entry={entries.find((row) => row.key === preview.entryKey) || entries[0]}
            cartons={preview.cartons}
            onCartons={(cartons) => setPreview((current) => (current ? { ...current, cartons } : current))}
            onClose={() => setPreview(null)}
            onApply={(next) => {
              const file = preview.file;
              setEntries((rows) => rows.map((row) => {
                if (row.key !== preview.entryKey) return row;
                const files = row.files.includes(file) ? row.files : [...row.files, file];
                return { ...row, ...next, files };
              }));
              setPreview(null);
            }}
          />
        ) : null}
        {pendingPdf ? (
          <div className="fixed inset-0 z-[80] flex items-center justify-center bg-gray-900/50 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setPendingPdf(null); }}>
            <form
              role="dialog"
              aria-modal="true"
              aria-labelledby="mill-confirm-title"
              className="w-full max-w-md rounded bg-white p-4 shadow-2xl"
              onSubmit={(event) => {
                event.preventDefault();
                event.stopPropagation();
                const next = pendingPdf;
                const millName = millDraft.trim();
                if (!next || !millName) return;
                setPendingPdf(null);
                void openPdf(next.entryKey, next.file, millName);
              }}
            >
              <h2 id="mill-confirm-title" className="text-sm font-bold text-gray-900">Confirm mill name</h2>
              <p className="mt-1 text-xs text-gray-500">This name is saved on the packing list. The purchase order supplier is not changed.</p>
              <label className="mt-3 block text-[10px] font-bold uppercase text-gray-600" htmlFor="confirmed-mill-name">Mill name</label>
              <input
                id="confirmed-mill-name"
                className="mt-1 w-full rounded border border-gray-300 px-2 py-1.5 text-sm text-gray-900"
                value={millDraft}
                onChange={(event) => setMillDraft(event.target.value)}
                autoFocus
              />
              <div className="mt-4 flex justify-end gap-2">
                <button type="button" className="rounded border border-gray-300 bg-white px-4 py-2 text-xs font-semibold text-gray-700" onClick={() => setPendingPdf(null)}>Cancel</button>
                <button type="submit" className="rounded bg-primary px-4 py-2 text-xs font-semibold text-white disabled:opacity-60" disabled={!millDraft.trim() || readingPdf}>Use this mill name</button>
              </div>
            </form>
          </div>
        ) : null}
      </aside>
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-[10px] font-medium uppercase tracking-wide text-gray-500">{label}</p>
      <p className="text-sm font-semibold text-gray-900">{value}</p>
    </div>
  );
}

/**
 * Uploads packlist attachments. An empty list skips the request.
 */
async function uploadEntryFiles(files: File[]): Promise<UploadedFile[]> {
  const uploaded: UploadedFile[] = [];
  for (const file of files) {
    uploaded.push(await FileUploadService.uploadFile(file));
  }
  return uploaded;
}
