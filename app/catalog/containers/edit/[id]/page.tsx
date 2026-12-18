"use client";

import React, { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import RequireCrudPermission from '@/shared/components/auth/RequireCrudPermission';

/**
 * Deep-link fallback: edit now lives in the list drawer.
 */
function EditContainerRedirect({ id }: { id: string }) {
  const router = useRouter();

  useEffect(() => {
    router.replace(`/catalog/containers?drawer=edit&id=${encodeURIComponent(id)}`);
  }, [router, id]);

  return (
    <div className="main-content flex min-h-[40vh] items-center justify-center">
      <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-primary" aria-label="Loading" />
    </div>
  );
}

export default function EditContainerPageWrapper({ params }: { params: { id: string } }) {
  return (
    <RequireCrudPermission path="Catalog.Containers Master" action="update">
      <EditContainerRedirect id={params.id} />
    </RequireCrudPermission>
  );
}
