'use client';

import React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import Seo from '@/shared/layout-components/seo/seo';
import WhmOrderPageForm from '../components/WhmOrderPageForm';

/** New finished-goods order. Same page pattern as reference WHMS, handkerchief fields only. */
export default function WhmOrdersAddPage() {
  const router = useRouter();
  return (
    <div className="main-content !p-[10px]">
      <Seo title="Add warehouse order" />
      <div className="bg-white shadow-sm border border-gray-100 overflow-hidden">
        <div className="p-[10px] border-b border-gray-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <div className="w-[3px] h-5 bg-purple-600 rounded-full" />
            <h1 className="text-sm font-bold text-gray-800">Add warehouse order</h1>
          </div>
          <Link href="/whm/orders/" className="px-3 py-1.5 text-[11px] font-bold border border-gray-200 rounded">Back to list</Link>
        </div>
        <div className="p-[10px] sm:p-4">
          <WhmOrderPageForm onCreated={() => router.push('/whm/orders/')} onCancel={() => router.push('/whm/orders/')} />
        </div>
      </div>
    </div>
  );
}
