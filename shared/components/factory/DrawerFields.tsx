'use client';

import React, { useMemo, useState } from 'react';

export type DrawerPickOption = {
  id: string;
  value: string;
  label: string;
};

const controlClass =
  'h-11 w-full rounded-xl border border-[#e5e5ea] bg-white text-sm font-medium text-[#1d1d1f] placeholder:text-[#8e8e93] focus:border-[rgb(var(--primary)/0.55)] focus:outline-none focus:ring-2 focus:ring-[rgb(var(--primary)/0.12)]';

/**
 * One job item row: icon tile plus barcode, quantity, and order.
 */
export function DrawerJobItem({
  icon = 'ri-stack-line',
  code,
  meta,
}: {
  icon?: string;
  code: string;
  meta: string[];
}) {
  return (
    <div className="flex items-center gap-3">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[rgb(var(--primary)/0.1)] text-[rgb(var(--primary))]">
        <i className={`${icon} text-xl leading-none`} aria-hidden />
      </span>
      <p className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <span className="font-mono font-bold tracking-tight text-[#1d1d1f]">{code}</span>
        {meta.filter(Boolean).map((item) => (
          <span key={item} className="max-w-[11rem] truncate border-l border-[#e5e5ea] pl-3 font-medium text-[#6e6e73]" title={item}>
            {item}
          </span>
        ))}
      </p>
    </div>
  );
}

/**
 * Read-only drawer field with a leading icon, used for the current rack.
 */
export function DrawerReadField({
  id,
  label,
  value,
  icon = 'ri-inbox-archive-line',
}: {
  id: string;
  label: string;
  value: string;
  icon?: string;
}) {
  return (
    <div className="grid gap-1.5">
      <label className="text-sm font-semibold text-[#1d1d1f]" htmlFor={id}>
        {label}
      </label>
      <div className="relative">
        <i className={`${icon} pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-base text-[#8e8e93]`} aria-hidden />
        <input
          id={id}
          aria-label={label}
          className={`${controlClass} cursor-not-allowed bg-[#f5f5f7] pl-10 pr-3`}
          value={value}
          autoComplete="off"
          readOnly
          disabled
        />
      </div>
    </div>
  );
}

/**
 * Search box that filters a pick list and still accepts a scanned code.
 */
export function DrawerSearchField({
  id,
  label,
  value,
  placeholder,
  onChange,
  onEnter,
}: {
  id: string;
  label: string;
  value: string;
  placeholder: string;
  onChange: (value: string) => void;
  onEnter?: () => void;
}) {
  return (
    <div className="relative">
      <i className="ri-search-line pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-base text-[#8e8e93]" aria-hidden />
      <input
        id={id}
        aria-label={label}
        className={`${controlClass} pl-10 pr-3`}
        value={value}
        autoComplete="off"
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Enter') return;
          event.preventDefault();
          onEnter?.();
        }}
      />
    </div>
  );
}

/**
 * Native select styled with a leading list icon and trailing chevron.
 */
export function DrawerSelectField({
  id,
  label,
  value,
  placeholder,
  options,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  placeholder: string;
  options: DrawerPickOption[];
  onChange: (value: string) => void;
}) {
  return (
    <div className="relative">
      <i className="ri-list-check pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-base text-[#8e8e93]" aria-hidden />
      <select
        id={id}
        aria-label={label}
        className={`${controlClass} cursor-pointer appearance-none pl-10 pr-10`}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">{placeholder}</option>
        {value && !options.some((option) => option.value === value) ? <option value={value}>{value}</option> : null}
        {options.map((option) => (
          <option key={option.id} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <i className="ri-arrow-down-s-line pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-lg text-[#8e8e93]" aria-hidden />
    </div>
  );
}

/**
 * Search plus pick. Typing filters the list; an exact barcode or a scan still selects it.
 */
export function DrawerPickField({
  id,
  label,
  hint,
  value,
  onChange,
  options,
  searchPlaceholder,
  pickPlaceholder,
  empty,
}: {
  id: string;
  label: string;
  hint?: string;
  value: string;
  onChange: (value: string) => void;
  options: DrawerPickOption[];
  searchPlaceholder: string;
  pickPlaceholder: string;
  empty?: React.ReactNode;
}) {
  const [query, setQuery] = useState('');
  const needle = query.trim().toLowerCase();
  const visible = useMemo(() => {
    const filtered = needle
      ? options.filter((option) => `${option.label} ${option.value}`.toLowerCase().includes(needle))
      : options;
    const selected = options.find((option) => option.value === value);
    if (selected && !filtered.some((option) => option.value === selected.value)) return [selected, ...filtered];
    return filtered;
  }, [needle, options, value]);

  /**
   * Filters the list and selects a barcode as soon as a scan matches one.
   * @param {string} next
   */
  const onSearch = (next: string) => {
    setQuery(next);
    const scanned = next.trim();
    const exact = options.find((option) => option.value.toLowerCase() === scanned.toLowerCase());
    if (exact) onChange(exact.value);
    else if (!options.length && scanned) onChange(scanned);
  };

  /**
   * Accepts a scanned or typed code when Enter closes the search.
   */
  const acceptScan = () => {
    const scanned = query.trim();
    if (!scanned) return;
    const exact = options.find((option) => option.value.toLowerCase() === scanned.toLowerCase());
    if (exact) onChange(exact.value);
    else if (visible.length === 1) onChange(visible[0].value);
    else onChange(scanned);
  };

  return (
    <div className="grid gap-2">
      <div className="grid gap-1">
        <label className="text-sm font-semibold text-[#1d1d1f]" htmlFor={`${id}Search`}>
          {label}
        </label>
        {hint ? <p className="text-sm leading-5 text-[#6e6e73]">{hint}</p> : null}
      </div>
      <DrawerSearchField
        id={`${id}Search`}
        label={`Search ${label}`}
        value={query}
        placeholder={searchPlaceholder}
        onChange={onSearch}
        onEnter={acceptScan}
      />
      <DrawerSelectField
        id={`${id}Pick`}
        label={label}
        value={value}
        placeholder={pickPlaceholder}
        options={visible}
        onChange={(next) => {
          onChange(next);
          setQuery('');
        }}
      />
      {!options.length && empty ? empty : null}
    </div>
  );
}

/**
 * Editable drawer field for counts and scans that are not a pick list.
 */
export function DrawerTextField({
  id,
  label,
  value,
  onChange,
  placeholder,
  inputMode,
  type = 'text',
  required,
  icon,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  inputMode?: React.HTMLAttributes<HTMLInputElement>['inputMode'];
  type?: string;
  required?: boolean;
  icon?: string;
}) {
  return (
    <div className="grid gap-1.5">
      <label className="text-sm font-semibold text-[#1d1d1f]" htmlFor={id}>
        {label}
      </label>
      <div className="relative">
        {icon ? (
          <i className={`${icon} pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-base text-[#8e8e93]`} aria-hidden />
        ) : null}
        <input
          id={id}
          aria-label={label}
          className={`${controlClass} ${icon ? 'pl-10 pr-3' : 'px-3'}`}
          type={type}
          inputMode={inputMode}
          value={value}
          autoComplete="off"
          placeholder={placeholder}
          required={required}
          onChange={(event) => onChange(event.target.value)}
        />
      </div>
    </div>
  );
}

/**
 * Short helper copy inside a drawer section.
 */
export function DrawerNote({ children }: { children: React.ReactNode }) {
  return <p className="text-sm leading-5 text-[#6e6e73]">{children}</p>;
}

/**
 * Full-width primary action used at the bottom of a drawer form.
 */
export function DrawerPrimaryButton({
  children,
  disabled,
  title,
  icon = 'ri-play-line',
  type = 'submit',
  onClick,
}: {
  children: React.ReactNode;
  disabled?: boolean;
  title?: string;
  icon?: string;
  type?: 'submit' | 'button';
  onClick?: () => void;
}) {
  return (
    <button
      type={type}
      className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[rgb(var(--primary))] text-sm font-semibold text-white shadow-sm transition hover:bg-[rgb(var(--primary)/0.92)] disabled:cursor-not-allowed disabled:bg-[#d1d1d6] disabled:text-white"
      disabled={disabled}
      title={title}
      onClick={onClick}
    >
      <i className={`${icon} text-lg leading-none`} aria-hidden />
      {children}
    </button>
  );
}

/**
 * Secondary drawer action, used for cancel or a one-piece place.
 */
export function DrawerSecondaryButton({
  children,
  disabled,
  title,
  type = 'button',
  onClick,
}: {
  children: React.ReactNode;
  disabled?: boolean;
  title?: string;
  type?: 'submit' | 'button';
  onClick?: () => void;
}) {
  return (
    <button
      type={type}
      className="flex h-11 w-full items-center justify-center rounded-xl border border-[#e5e5ea] bg-white text-sm font-semibold text-[#1d1d1f] transition hover:bg-[#f5f5f7] disabled:cursor-not-allowed disabled:text-[#8e8e93]"
      disabled={disabled}
      title={title}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
