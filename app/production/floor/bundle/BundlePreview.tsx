'use client';

import React from 'react';
import { projectPourGoodSteps, SINGLE_PIECE_BUNDLE_SIZE } from './bundleProjection';

/**
 * Human-readable breakdown of how a pour fills a preview row.
 * @param {{ fromOpen: number; fromCut: number; partial: boolean }} step
 */
function stepDetail(step: { fromOpen: number; fromCut: number; partial: boolean }): string {
  if (step.fromOpen > 0 && step.fromCut > 0) {
    return `${step.fromOpen} already in bundle + ${step.fromCut} from this cut`;
  }
  if (step.fromCut > 0) {
    return `${step.fromCut} from this cut`;
  }
  if (step.fromOpen > 0) {
    return `${step.fromOpen} already in bundle`;
  }
  return step.partial ? 'partial, sealed after save' : '';
}

/**
 * Shows full bundles of 60 and partial sealed bundles; uses real bundle numbers and how much of this cut each row uses.
 */
export function BundlePreview({
  openStart,
  openBundleNumber,
  goodAdd,
}: {
  openStart: number;
  openBundleNumber: number;
  goodAdd: number;
}) {
  if (goodAdd <= 0) return null;
  const steps = projectPourGoodSteps(openStart, openBundleNumber, goodAdd);
  if (!steps.length) return null;
  const fromCutTotal = steps.reduce((sum, row) => sum + row.fromCut, 0);
  return (
    <div className="grid gap-2 rounded border border-gray-200 bg-gray-50/80 p-3" aria-live="polite">
      <p className="text-[11px] font-bold uppercase tracking-wide text-gray-600">Preview</p>
      {openStart > 0 ? (
        <p className="text-[10px] text-gray-600">
          Bundle #{openBundleNumber} already has {openStart} pcs — the next{' '}
          {Math.min(SINGLE_PIECE_BUNDLE_SIZE - openStart, goodAdd)} of your good qty finish that bundle first.
        </p>
      ) : null}
      {steps.map((step) => (
        <div
          key={`${step.bundleNumber}-${step.partial ? 'p' : 'f'}`}
          className="flex flex-col gap-0.5 rounded border border-purple-100 bg-white px-3 py-2 text-[11px]"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-gray-900">
              Bundle #{step.bundleNumber}
              {step.partial ? ' (partial)' : ''}
            </span>
            <span className="font-medium text-purple-800">{step.qty} pcs</span>
          </div>
          {stepDetail(step) ? <span className="text-[10px] text-gray-600">{stepDetail(step)}</span> : null}
        </div>
      ))}
      <p className="text-[10px] font-medium text-gray-700">
        This cut: <strong>{goodAdd}</strong> good pcs → {fromCutTotal} pcs into bundles
        {openStart > 0 ? ` (incl. ${Math.min(SINGLE_PIECE_BUNDLE_SIZE - openStart, goodAdd)} to finish bundle #${openBundleNumber})` : ''}.
      </p>
    </div>
  );
}
