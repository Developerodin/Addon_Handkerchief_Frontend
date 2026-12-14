'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { listProducts, ProductListItem } from '@/shared/services/productService';

interface ItemSearchDrawerProps {
  open: boolean;
  onClose: () => void;
  onSelect: (item: ProductListItem) => void;
}

const PAGE_SIZE = 40;
/** Lean projection for the picker — avoids shipping BOM/processes at 10k+ scale */
const PICKER_SELECT = 'name factoryCode materialCode vendorCode knittingCode status';

/**
 * Server-paginated article picker. Search hits factory/material/name/codes;
 * load-more keeps response size bounded for large catalogs.
 */
export function ItemSearchDrawer({ open, onClose, onSelect }: ItemSearchDrawerProps) {
  const [search, setSearch] = useState('');
  const [rows, setRows] = useState<ProductListItem[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [totalResults, setTotalResults] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const requestIdRef = useRef(0);

  /**
   * Fetches one page of products for the current search term.
   * @param nextPage - Page number to load
   * @param append - When true, appends to existing rows (load more)
   */
  const fetchPage = useCallback(async (nextPage: number, append: boolean, term: string) => {
    const requestId = ++requestIdRef.current;
    if (append) setLoadingMore(true);
    else setLoading(true);

    try {
      const data = await listProducts({
        page: nextPage,
        limit: PAGE_SIZE,
        search: term,
        status: 'active',
        sortBy: 'factoryCode:asc',
        populate: 'none',
        select: PICKER_SELECT,
      });
      if (requestId !== requestIdRef.current) return;

      const nextRows = data.results || [];
      setRows((prev) => (append ? [...prev, ...nextRows] : nextRows));
      setPage(data.page || nextPage);
      setTotalPages(data.totalPages || 0);
      setTotalResults(data.totalResults || 0);
      setError('');
      setLoaded(true);
    } catch (err: unknown) {
      if (requestId !== requestIdRef.current) return;
      setError(err instanceof Error ? err.message : 'Could not load articles');
      if (!append) {
        setRows([]);
        setTotalPages(0);
        setTotalResults(0);
      }
      setLoaded(true);
    } finally {
      if (requestId === requestIdRef.current) {
        setLoading(false);
        setLoadingMore(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!open) {
      setLoaded(false);
      setRows([]);
      setPage(1);
      setTotalPages(0);
      setTotalResults(0);
      setError('');
      setSearch('');
      return undefined;
    }

    const term = search.trim();
    const handle = window.setTimeout(
      () => {
        void fetchPage(1, false, term);
      },
      term ? 300 : 0
    );

    return () => {
      window.clearTimeout(handle);
      requestIdRef.current += 1;
    };
  }, [open, search, fetchPage]);

  /**
   * Loads the next page when the user scrolls near the bottom or taps Load more.
   */
  const handleLoadMore = () => {
    if (loading || loadingMore || page >= totalPages) return;
    void fetchPage(page + 1, true, search.trim());
  };

  /**
   * Infinite-scroll trigger while the result list is scrolled.
   */
  const handleListScroll = (event: React.UIEvent<HTMLUListElement>) => {
    const el = event.currentTarget;
    const nearBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 80;
    if (nearBottom) handleLoadMore();
  };

  if (!open) return null;

  const hasMore = page < totalPages;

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
            Factory code, material code, article, or name
          </label>
          <input
            id="item-search"
            aria-label="Search items by factory code, material code, or name"
            className="form-control"
            value={search}
            autoFocus
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Factory / material code or name"
          />
          {loaded && !loading ? (
            <p className="mt-1 text-[11px] text-gray-500" aria-live="polite">
              {totalResults.toLocaleString()} match{totalResults === 1 ? '' : 'es'}
              {rows.length < totalResults ? ` · showing ${rows.length}` : ''}
            </p>
          ) : null}
        </div>
        {error ? (
          <p className="px-3 py-2 text-sm text-red-600" role="alert">
            {error}
          </p>
        ) : null}
        <ul className="flex-1 overflow-auto" aria-label="Items" onScroll={handleListScroll}>
          {loading || !loaded ? <li className="px-3 py-2 text-sm text-gray-500">Loading articles…</li> : null}
          {loaded && !loading && !rows.length ? (
            <li className="px-3 py-2 text-sm text-gray-500">
              No articles match. Try a factory code, material code, or the article name.
            </li>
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
                <span className="block text-sm font-semibold text-gray-800">
                  {item.factoryCode || item.name}
                </span>
                <span className="block text-xs text-gray-500">{item.name}</span>
                <span className="mt-0.5 block text-[11px] text-gray-600">
                  Material code:{' '}
                  <span className={item.materialCode?.trim() ? 'font-medium text-gray-800' : 'text-gray-400'}>
                    {item.materialCode?.trim() || '—'}
                  </span>
                </span>
              </button>
            </li>
          ))}
          {hasMore ? (
            <li className="border-t border-gray-100 px-3 py-3">
              <button
                type="button"
                className="ti-btn ti-btn-outline-primary w-full"
                onClick={handleLoadMore}
                disabled={loadingMore}
                aria-label="Load more articles"
              >
                {loadingMore ? 'Loading…' : 'Load more'}
              </button>
            </li>
          ) : null}
        </ul>
      </aside>
    </div>
  );
}
