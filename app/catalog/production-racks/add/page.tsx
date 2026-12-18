'use client';

import React, { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import RequireCrudPermission from '@/shared/components/auth/RequireCrudPermission';

/**
 * Deep-link fallback: create now lives in the list drawer.
 */
function AddProductionRackRedirect() {
  const router = useRouter();

  useEffect(() => {
    router.replace('/catalog/production-racks?drawer=add');
  }, [router]);

  return (
    <div className="main-content flex min-h-[40vh] items-center justify-center">
      <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-primary" aria-label="Loading" />
    </div>
  );
}

export default function AddProductionRackPageWrapper() {
  return (
    <RequireCrudPermission path="Catalog.Storage Racks" action="create">
      <AddProductionRackRedirect />
    </RequireCrudPermission>
  );
}
