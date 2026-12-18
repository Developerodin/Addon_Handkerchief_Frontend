'use client';

import React from 'react';

interface EquipmentCodeFieldProps {
  prefix: string;
  suffix: string;
  onSuffixChange: (suffix: string) => void;
  entityLabel: string;
  required?: boolean;
}

/**
 * Code input with a locked floor/role prefix; user only types the trailing segment.
 */
export function EquipmentCodeField({
  prefix,
  suffix,
  onSuffixChange,
  entityLabel,
  required = true,
}: EquipmentCodeFieldProps) {
  return (
    <div className="form-group">
      <label htmlFor="code" className="form-label required">Code</label>
      <div className="flex overflow-hidden rounded-md border border-gray-200 focus-within:border-primary focus-within:ring-1 focus-within:ring-primary">
        {prefix ? (
          <span
            className="inline-flex shrink-0 items-center bg-gray-50 px-2.5 text-[12px] font-bold tracking-wide text-gray-600"
            aria-hidden
          >
            {prefix}
          </span>
        ) : null}
        <input
          type="text"
          id="code"
          name="code"
          className="form-control !rounded-none !border-0 !shadow-none focus:!ring-0"
          placeholder={prefix ? '01' : `${entityLabel} code`}
          value={suffix}
          onChange={(e) => onSuffixChange(e.target.value.toUpperCase())}
          required={required}
          aria-required={required}
          aria-label={prefix ? `Code suffix after ${prefix}` : `${entityLabel} code`}
        />
      </div>
      {prefix ? (
        <p className="mt-1 text-[11px] text-gray-500">
          Full code: <span className="font-semibold text-gray-700">{prefix}{suffix.trim() || '…'}</span>
        </p>
      ) : (
        <p className="mt-1 text-[11px] text-gray-500">Select a production floor to lock the code prefix.</p>
      )}
    </div>
  );
}
