'use client';

import React, { useEffect, useState } from 'react';
import { listProducts, ProductListItem } from '@/shared/services/productService';

interface ItemSearchDrawerProps {
  open: boolean;
  onClose: () => void;
  onSelect: (item: ProductListItem) => void;
}

/**
 * Search catalog items by factory code, article, or name.
 */
export function ItemSearchDrawer({ open, onClose, onSelect }: ItemSearchDrawerProps) {
  const [search, setSearch] = useState('');
  const [rows, setRows] = useState<ProductListItem[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!open) {
      setLoaded(false);
      return undefined;
    }
    let cancelled = false;
    setLoading(true);
    const handle = window.setTimeout(() => {
      listProducts({ page: 1, limit: 25, search })
        .then((data) => {
          if (!cancelled) {
            setRows(data.results || []);
            setError('');
          }
        })
        .catch((err: unknown) => {
          if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load articles');
        })
        .finally(() => {
          if (!cancelled) {
            setLoading(false);
            setLoaded(true);
          }
        });
    }, search.trim() ? 250 : 0);
    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
  }, [open, search]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/50" role="presentation" onClick={onClose}>
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Select article"
        className="flex h-full w-full max-w-md flex-col border-l-2 border-gray-300 bg-white"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="flex items-center justify-between border-b-2 border-gray-300 bg-gray-50 px-3 py-2">
          <div>
            <h2 className="text-sm font-bold text-gray-800">Select article</h2>
            <p className="text-[11px] text-gray-500">Click a row. The order form does not take a typed code.</p>
          </div>
          <button type="button" className="text-sm text-gray-600" onClick={onClose} aria-label="Close item search">
            Close
          </button>
        </header>
        <div className="border-b border-gray-200 p-3">
          <label className="form-label" htmlFor="item-search">
            Factory code, article, or name
          </label>
          <input
            id="item-search"
            aria-label="Search items"
            className="form-control"
            value={search}
            autoFocus
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Factory code or name"
          />
        </div>
        {error ? (
          <p className="px-3 py-2 text-sm text-red-600" role="alert">
            {error}
          </p>
        ) : null}
        <ul className="flex-1 overflow-auto" aria-label="Items">
          {loading || !loaded ? <li className="px-3 py-2 text-sm text-gray-500">Loading articles…</li> : null}
          {loaded && !loading && !rows.length ? (
            <li className="px-3 py-2 text-sm text-gray-500">No articles match. Try a factory code or the article name.</li>
          ) : null}
          {rows.map((item) => (
            <li key={item.id} className="border-b border-gray-100">
              <button
                type="button"
                className="w-full px-3 py-2 text-left hover:bg-gray-50"
                onClick={() => {
                  onSelect(item);
                  onClose();
                }}
              >
                <span className="block text-sm font-semibold text-gray-800">{item.factoryCode || item.name}</span>
                <span className="block text-xs text-gray-500">{item.name}</span>
              </button>
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
}
