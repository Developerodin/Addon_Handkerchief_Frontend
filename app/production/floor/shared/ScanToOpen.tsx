'use client';

import React from 'react';

/**
 * Scan box plus Open. Open stays grey until a code is typed, so an empty scan is not a click.
 */
export function ScanToOpen({
  id,
  label,
  placeholder,
  hint,
  value,
  onChange,
  onSubmit,
}: {
  id: string;
  label: string;
  placeholder: string;
  hint: string;
  value: string;
  onChange: (value: string) => void;
  onSubmit: (code: string) => void;
}) {
  const ready = value.trim().length > 0;

  return (
    <form
      className="mb-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!ready) return;
        onSubmit(value.trim());
      }}
    >
      <p className="mb-2 text-[11px] font-medium leading-5 text-gray-600">{hint}</p>
      <div className="flex flex-wrap items-center gap-2">
        <label className="text-[11px] font-bold text-[#495057]" htmlFor={id}>
          {label}
        </label>
        <input
          id={id}
          aria-label={label}
          className="w-48 min-w-[120px] rounded border border-gray-200 px-3 py-1.5 text-[11px] font-medium text-[#495057] placeholder:text-gray-400 focus:border-purple-300 focus:ring-0"
          value={value}
          autoComplete="off"
          placeholder={placeholder}
          onChange={(event) => onChange(event.target.value)}
        />
        <button
          type="submit"
          disabled={!ready}
          title={ready ? `Open this ${label.toLowerCase()}` : 'Scan or type a code first'}
          className="rounded bg-purple-600 px-3 py-1.5 text-[11px] font-bold text-white shadow-sm hover:bg-purple-700 disabled:cursor-not-allowed disabled:bg-gray-300 disabled:text-gray-600"
        >
          Open
        </button>
      </div>
    </form>
  );
}
