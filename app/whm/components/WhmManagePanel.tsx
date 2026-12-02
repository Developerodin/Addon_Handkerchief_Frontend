'use client';

import React, { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { printWhmCartonLabels } from '@/shared/utils/whmPrintCartonLabels';
import { printWhmStickers } from '@/shared/utils/whmPrintStickers';
import { printWhmSheet } from '@/shared/utils/whmPrint';
import {
  whmGet,
  whmPatch,
  whmPost,
  type WhmBatch,
  type WhmCartonLabel,
  type WhmInvoice,
  type WhmOrder,
  type WhmPickRow,
  type WhmScanSession,
  type WhmStickerLabel,
} from '@/shared/services/whmService';
import WhmManageDispatchSection, { type WhmDispatchForm } from './WhmManageDispatchSection';
import WhmManageInvoiceSection from './WhmManageInvoiceSection';
import WhmManagePickSection from './WhmManagePickSection';
import WhmManageScanSection from './WhmManageScanSection';

type Props = {
  orderId: string | null;
  onClose: () => void;
  onChanged: () => void;
};

const dispatchFromOrder = (order: WhmOrder): WhmDispatchForm => ({
  courierName: order.dispatch?.courierName || '',
  trackingNumber: order.dispatch?.trackingNumber || '',
  vehicleDetails: order.dispatch?.vehicleDetails || '',
  shippingRemarks: order.dispatch?.shippingRemarks || '',
  boxCount: order.dispatch?.boxCount || 1,
  grossWeightKg: order.dispatch?.grossWeightKg ?? 0,
  netWeightKg: order.dispatch?.netWeightKg ?? 0,
});

/**
 * Full WHM fulfillment cockpit for one order: pick → scan → invoice → dispatch.
 */
export default function WhmManagePanel({ orderId, onClose, onChanged }: Props) {
  const [order, setOrder] = useState<WhmOrder | null>(null);
  const [batch, setBatch] = useState<WhmBatch | null>(null);
  const [picks, setPicks] = useState<Record<string, number>>({});
  const [barcode, setBarcode] = useState('');
  const [sessionId, setSessionId] = useState('');
  const [scanSession, setScanSession] = useState<WhmScanSession | null>(null);
  const [dispatchForm, setDispatchForm] = useState<WhmDispatchForm>({
    courierName: '',
    trackingNumber: '',
    vehicleDetails: '',
    shippingRemarks: '',
    boxCount: 1,
    grossWeightKg: 0,
    netWeightKg: 0,
  });
  const [error, setError] = useState('');

  const load = async (id: string) => {
    const next = await whmGet<WhmOrder>(`/warehouse-orders/${id}`);
    setOrder(next);
    setDispatchForm(dispatchFromOrder(next));
    if (next.activeBatchId) {
      try {
        const rows = await whmGet<WhmBatch>(`/pick-list-batches/${next.activeBatchId}`);
        setBatch(rows);
        const qty: Record<string, number> = {};
        rows.items.forEach((item) => {
          qty[item.itemKey] = item.pickedQty;
        });
        setPicks(qty);
      } catch (err) {
        setBatch(null);
        setError(err instanceof Error ? err.message : 'Could not load the pick batch');
      }
    } else {
      setBatch(null);
    }
  };

  useEffect(() => {
    if (!orderId) return;
    setSessionId('');
    setScanSession(null);
    setBarcode('');
    load(orderId).catch((err: Error) => setError(err.message));
  }, [orderId]);

  if (!orderId || !order) return null;

  const run = async (work: () => Promise<void>) => {
    setError('');
    try {
      await work();
      await load(order.id);
      onChanged();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Request failed';
      setError(message);
      toast.error(message);
    }
  };

  const runPrint = async (work: () => Promise<void>) => {
    setError('');
    try {
      await work();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Print failed';
      setError(message);
      toast.error(message);
    }
  };

  const printPickList = () =>
    runPrint(async () => {
      const rows = await whmGet<WhmPickRow[]>(`/pick-list/order/${order.id}`);
      printWhmSheet(`Pick list ${order.orderNumber}`, [order.clientName], {
        headers: ['Style', 'EAN', 'Brand', 'Pack', 'Order qty', 'Pick qty'],
        rows: rows.map((row) => [
          row.styleCode,
          row.eanCode,
          row.brand,
          row.pack,
          String(row.quantity),
          String(row.pickupQuantity),
        ]),
      });
    });

  const printStickers = () =>
    runPrint(async () => {
      if (!order.activeBatchId) throw new Error('No active pick batch');
      const payload = await whmGet<{ labels: WhmStickerLabel[] }>(`/pick-list-batches/${order.activeBatchId}/barcodes`);
      printWhmStickers(payload.labels, `Stickers ${order.orderNumber}`);
    });

  const refreshSession = async (id: string) => {
    const session = await whmGet<WhmScanSession>(`/scanning/sessions/${id}`);
    setScanSession(session);
  };

  const handleScan = () =>
    run(async () => {
      const code = barcode.trim();
      if (!code) throw new Error('Enter a barcode to scan');
      let id = sessionId;
      if (!id) {
        const created = await whmPost<WhmScanSession>('/scanning/sessions', { orderId: order.id });
        id = created.id;
        setSessionId(id);
        setScanSession(created);
      }
      await whmPost<WhmScanSession>(`/scanning/sessions/${id}/scan`, { barcode: code, qty: 1 });
      setBarcode('');
      await refreshSession(id);
    });

  const handleCompleteScan = () =>
    run(async () => {
      if (!sessionId) throw new Error('Start scanning before completing');
      await whmPost(`/scanning/sessions/${sessionId}/complete`);
      await refreshSession(sessionId);
    });

  const printInvoice = () =>
    runPrint(async () => {
      if (!order.invoiceId) throw new Error('Create an invoice first');
      const invoice = await whmGet<WhmInvoice>(`/invoices/${order.invoiceId}`);
      printWhmSheet(`Invoice ${invoice.invoiceNumber}`, [invoice.orderNumber, invoice.clientName], {
        headers: ['Style', 'EAN', 'Brand', 'Pack', 'Qty', 'Rate', 'Amount'],
        rows: invoice.items.map((item) => [
          item.styleCode,
          item.eanCode,
          item.brand,
          item.pack,
          String(item.quantity),
          String(item.rate),
          String(item.amount),
        ]),
      });
    });

  const printPacking = () =>
    runPrint(async () => {
      const payload = await whmGet<{
        orderNumber: string;
        clientName: string;
        invoiceNumber: string;
        items: { styleCode: string; eanCode: string; brand: string; pack: string; quantity: number }[];
      }>(`/warehouse-orders/${order.id}/packing-list`);
      printWhmSheet(`Packing list ${payload.orderNumber}`, [payload.clientName, payload.invoiceNumber].filter(Boolean), {
        headers: ['Style', 'EAN', 'Brand', 'Pack', 'Qty'],
        rows: payload.items.map((item) => [item.styleCode, item.eanCode, item.brand, item.pack, String(item.quantity)]),
      });
    });

  const printCartonLabels = () =>
    runPrint(async () => {
      const payload = await whmGet<{ labels: WhmCartonLabel[] }>(`/warehouse-orders/${order.id}/shipping-label`);
      printWhmCartonLabels(payload.labels, `Carton labels ${order.orderNumber}`);
    });

  const saveDispatchDetails = () =>
    run(() =>
      whmPatch(`/warehouse-orders/${order.id}/dispatch-details`, {
        courierName: dispatchForm.courierName,
        trackingNumber: dispatchForm.trackingNumber,
        vehicleDetails: dispatchForm.vehicleDetails,
        shippingRemarks: dispatchForm.shippingRemarks,
        boxCount: dispatchForm.boxCount,
        grossWeightKg: dispatchForm.grossWeightKg,
        netWeightKg: dispatchForm.netWeightKg,
      }).then(() => undefined)
    );

  return (
    <div className="fixed inset-0 z-[180] flex justify-end" role="presentation">
      <button type="button" className="absolute inset-0 bg-black/30" aria-label="Close order panel" onClick={onClose} />
      <aside
        className="relative z-10 h-full w-full max-w-md bg-white shadow-xl border-l border-gray-200 p-4 overflow-auto"
        role="dialog"
        aria-modal="true"
        aria-labelledby="whm-manage-title"
      >
        <div className="flex items-start justify-between gap-2 mb-2">
          <div>
            <h2 id="whm-manage-title" className="text-sm font-bold text-gray-900">
              {order.orderNumber}
            </h2>
            <p className="text-[11px] text-gray-500">
              {order.clientName} · {order.flowStatus}
            </p>
          </div>
          <button type="button" className="text-[11px] text-gray-500 underline" aria-label="Close" onClick={onClose}>
            Close
          </button>
        </div>
        {error ? (
          <p className="text-[11px] text-red-700 mb-2" role="alert">
            {error}
          </p>
        ) : null}
        <ul className="mb-3 text-[12px] space-y-1" aria-label="Order lines">
          {order.lines.map((line) => (
            <li key={line.styleCode} className="flex justify-between border-b border-gray-100 py-1">
              <span>
                {line.styleCode} · {line.brand}
              </span>
              <span className="font-semibold">{line.quantity}</span>
            </li>
          ))}
        </ul>
        <WhmManagePickSection
          order={order}
          batch={batch}
          picks={picks}
          setPicks={setPicks}
          onPrintPickList={printPickList}
          onPrintStickers={printStickers}
          onSavePick={() =>
            run(async () => {
              if (!batch) throw new Error('No active pick batch');
              await whmPatch(`/pick-list-batches/${batch.id}/picks`, {
                picks: batch.items.map((item) => ({ itemKey: item.itemKey, pickedQty: picks[item.itemKey] ?? 0 })),
              });
            })
          }
          onSendToScanning={() => run(() => whmPost(`/pick-list-batches/${batch!.id}/send-to-scanning`).then(() => undefined))}
        />
        <WhmManageScanSection
          barcode={barcode}
          setBarcode={setBarcode}
          session={scanSession}
          onScan={handleScan}
          onComplete={handleCompleteScan}
        />
        <WhmManageInvoiceSection
          order={order}
          onCreateInvoice={() => run(() => whmPost(`/invoices/from-order/${order.id}`, {}).then(() => undefined))}
          onPrintInvoice={printInvoice}
        />
        <WhmManageDispatchSection
          form={dispatchForm}
          setForm={setDispatchForm}
          onSaveDetails={saveDispatchDetails}
          onDispatch={() => run(() => whmPost(`/warehouse-orders/${order.id}/dispatch`, { mode: 'dispatched' }).then(() => undefined))}
          onPrintPacking={printPacking}
          onPrintCartonLabels={printCartonLabels}
        />
      </aside>
    </div>
  );
}