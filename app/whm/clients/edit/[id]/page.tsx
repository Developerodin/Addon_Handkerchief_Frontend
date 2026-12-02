'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import Seo from '@/shared/layout-components/seo/seo';
import WhmClientForm from '../../components/WhmClientForm';
import { getWhmClient, type WhmClient } from '@/shared/services/whmService';

/** Edit an existing WHM warehouse client. */
export default function WhmClientsEditPage() {
  const params = useParams();
  const router = useRouter();
  const clientId = String(params.id || '');
  const [client, setClient] = useState<WhmClient | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!clientId) return;
    setLoading(true);
    getWhmClient(clientId)
      .then(setClient)
      .catch((err: Error) => setError(err.message))
      .finally(() => setLoading(false));
  }, [clientId]);

  return (
    <div className="main-content !p-[10px]">
      <Seo title="Edit warehouse client" />
      <div className="bg-white shadow-sm border border-gray-100 overflow-hidden">
        <div className="p-[10px] border-b border-gray-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <div className="w-[3px] h-5 bg-purple-600 rounded-full" />
            <h1 className="text-sm font-bold text-gray-800">Edit warehouse client</h1>
          </div>
          <Link href="/whm/clients/" className="px-3 py-1.5 text-[11px] font-bold border border-gray-200 rounded">
            Back to list
          </Link>
        </div>
        <div className="p-[10px] sm:p-4">
          {loading ? <p className="text-[11px] text-gray-500">Loading…</p> : null}
          {error ? (
            <p className="text-[11px] text-red-700" role="alert">
              {error}
            </p>
          ) : null}
          {!loading && client ? (
            <WhmClientForm
              initial={client}
              clientId={clientId}
              onSaved={() => router.push('/whm/clients/')}
              onCancel={() => router.push('/whm/clients/')}
            />
          ) : null}
        </div>
      </div>
    </div>
  );
}