'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import Seo from '@/shared/layout-components/seo/seo';
import { listWhmClients, type WhmClient } from '@/shared/services/whmService';

const TYPE_LABEL: Record<WhmClient['type'], string> = {
  buyer: 'Buyer',
  holding: 'Holding',
  internal: 'Internal',
};

/**
 * WHM warehouse clients master list.
 */
export default function WhmClientsPage() {
  const [q, setQ] = useState('');
  const [type, setType] = useState<'' | WhmClient['type']>('');
  const [status, setStatus] = useState<'' | 'active' | 'inactive'>('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [rows, setRows] = useState<WhmClient[]>([]);
  const [totalResults, setTotalResults] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    const list = await listWhmClients({
      page,
      limit,
      q: q || undefined,
      type: type || undefined,
      status: status || undefined,
    });
    setRows(list.results || []);
    setTotalResults(list.totalResults || 0);
    setTotalPages(list.totalPages || 1);
  }, [page, limit, q, type, status]);

  useEffect(() => {
    load().catch((err: Error) => setError(err.message));
  }, [load]);

  return (
    <div className="main-content !p-[10px]">
      <Seo title="Warehouse clients" />
      <div className="bg-white shadow-sm border border-gray-100 overflow-hidden mx-0">
        <div className="p-[10px]">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <div className="w-[3px] h-5 bg-purple-600 rounded-full" />
              <h1 className="text-sm font-bold text-gray-800">Warehouse clients</h1>
              <span className="bg-gray-100 text-gray-500 text-[10px] font-bold px-1.5 py-0.5 rounded shadow-sm">{totalResults}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="search"
                className="bg-white border border-gray-200 px-3 py-1.5 text-[11px] rounded w-44"
                placeholder="Search code or name"
                value={q}
                aria-label="Search clients"
                onChange={(e) => {
                  setQ(e.target.value);
                  setPage(1);
                }}
              />
              <select
                value={type}
                onChange={(e) => {
                  setType(e.target.value as '' | WhmClient['type']);
                  setPage(1);
                }}
                aria-label="Filter by type"
                className="bg-white border border-gray-200 text-[11px] rounded px-2 py-1.5"
              >
                <option value="">All types</option>
                <option value="buyer">Buyer</option>
                <option value="holding">Holding</option>
                <option value="internal">Internal</option>
              </select>
              <select
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value as '' | 'active' | 'inactive');
                  setPage(1);
                }}
                aria-label="Filter by status"
                className="bg-white border border-gray-200 text-[11px] rounded px-2 py-1.5"
              >
                <option value="">All statuses</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
              <select
                value={limit}
                onChange={(e) => {
                  setLimit(Number(e.target.value));
                  setPage(1);
                }}
                aria-label="Page size"
                className="border border-gray-200 rounded px-2 py-1.5 text-[11px]"
              >
                <option value={20}>Show 20</option>
                <option value={50}>Show 50</option>
              </select>
              <Link href="/whm/clients/add/" className="px-3 py-1.5 bg-purple-600 text-white text-[11px] font-bold rounded">
                Add client
              </Link>
            </div>
          </div>
          {error ? (
            <p className="mt-2 text-[11px] text-red-700" role="alert">
              {error}
            </p>
          ) : null}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[11px]" aria-label="Warehouse clients">
            <thead className="bg-gray-50 border-y border-gray-100 text-[10px] font-bold text-gray-600 uppercase">
              <tr>
                <th scope="col" className="px-3 py-2">
                  Code
                </th>
                <th scope="col" className="px-3 py-2">
                  Name
                </th>
                <th scope="col" className="px-3 py-2">
                  Type
                </th>
                <th scope="col" className="px-3 py-2">
                  Phone
                </th>
                <th scope="col" className="px-3 py-2">
                  GSTIN
                </th>
                <th scope="col" className="px-3 py-2">
                  Status
                </th>
                <th scope="col" className="px-3 py-2 text-right">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-3 py-6 text-center text-gray-500">
                    No clients found
                  </td>
                </tr>
              ) : (
                rows.map((row) => (
                  <tr key={row.id} className="border-b border-gray-50 hover:bg-gray-50/50">
                    <td className="px-3 py-2 font-mono text-gray-800">{row.code}</td>
                    <td className="px-3 py-2 text-gray-900">{row.name}</td>
                    <td className="px-3 py-2">{TYPE_LABEL[row.type] || row.type}</td>
                    <td className="px-3 py-2 text-gray-600">{row.phone || '—'}</td>
                    <td className="px-3 py-2 text-gray-600">{row.gstin || '—'}</td>
                    <td className="px-3 py-2">
                      <span
                        className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-bold ${
                          row.status === 'inactive' ? 'bg-gray-100 text-gray-600' : 'bg-green-50 text-green-800'
                        }`}
                      >
                        {row.status === 'inactive' ? 'Inactive' : 'Active'}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right">
                      <Link
                        href={`/whm/clients/edit/${row.id}/`}
                        className="text-purple-700 font-bold hover:underline"
                        aria-label={`Edit ${row.name}`}
                      >
                        Edit
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <div className="p-[10px] flex justify-between text-[11px] border-t border-gray-100">
          <span>
            Page {page} of {totalPages}
          </span>
          <div className="flex gap-2">
            <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} aria-label="Previous page">
              Prev
            </button>
            <button type="button" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} aria-label="Next page">
              Next
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}