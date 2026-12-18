"use client";

import React, { useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import RequireCrudPermission from '@/shared/components/auth/RequireCrudPermission';

/**
 * Deep-link fallback: create now lives in the list drawer.
 */
function AddContainerRedirect() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const tab = searchParams.get('tab') === 'trolley' ? 'trolley' : 'container';

  useEffect(() => {
    router.replace(`/catalog/containers?tab=${tab}&drawer=add`);
  }, [router, tab]);

  return (
    <div className="main-content flex min-h-[40vh] items-center justify-center">
      <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-primary" aria-label="Loading" />
    </div>
  );
}

export default function AddContainerPageWrapper() {
  return (
    <RequireCrudPermission path="Catalog.Containers Master" action="create">
      <AddContainerRedirect />
    </RequireCrudPermission>
  );
}
