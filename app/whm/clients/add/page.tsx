'use client';

import React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import Seo from '@/shared/layout-components/seo/seo';
import WhmClientForm from '../components/WhmClientForm';

/** Create a new WHM warehouse client. */
export default function WhmClientsAddPage() {
  const router = useRouter();
  return (
    <div className="main-content !p-[10px]">
      <Seo title="Add warehouse client" />
      <div className="bg-white shadow-sm border border-gray-100 overflow-hidden">
        <div className="p-[10px] border-b border-gray-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <div className="w-[3px] h-5 bg-purple-600 rounded-full" />
            <h1 className="text-sm font-bold text-gray-800">Add warehouse client</h1>
          </div>
          <Link href="/whm/clients/" className="px-3 py-1.5 text-[11px] font-bold border border-gray-200 rounded">
            Back to list
          </Link>
        </div>
        <div className="p-[10px] sm:p-4">
          <WhmClientForm onSaved={() => router.push('/whm/clients/')} onCancel={() => router.push('/whm/clients/')} />
        </div>
      </div>
    </div>
  );
}