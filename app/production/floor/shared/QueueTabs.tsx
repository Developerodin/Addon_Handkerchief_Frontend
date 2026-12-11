'use client';

import React, { useState } from 'react';

const onClass = 'rounded bg-purple-600 px-3 py-1.5 text-[11px] font-bold text-white';
const offClass = 'rounded border border-gray-200 bg-white px-3 py-1.5 text-[11px] font-bold text-[#495057] hover:bg-gray-50';

export type QueueTab = 'issued' | 'upcoming' | 'received' | 'process' | 'completed';

/**
 * Switches a floor between waiting, on-station, and completed/transferred work.
 */
export function QueueTabs({
  upcomingCount,
  receivedCount,
  completedCount = 0,
  processCount,
  issuedCount = 0,
  upcomingLabel = 'Upcoming',
  receivedLabel = 'Received',
  processLabel = 'Process bundles',
  completedLabel = 'Completed',
  issuedLabel = 'Issued',
  upcoming,
  received,
  process,
  completed,
  issued,
  activeTab,
  onTabChange,
}: {
  upcomingCount: number;
  receivedCount: number;
  completedCount?: number;
  processCount?: number;
  issuedCount?: number;
  upcomingLabel?: string;
  receivedLabel?: string;
  processLabel?: string;
  completedLabel?: string;
  issuedLabel?: string;
  upcoming: React.ReactNode;
  received: React.ReactNode;
  process?: React.ReactNode;
  completed?: React.ReactNode;
  issued?: React.ReactNode;
  activeTab?: QueueTab;
  onTabChange?: (tab: QueueTab) => void;
}) {
  const [internalTab, setInternalTab] = useState<QueueTab>('upcoming');
  const tab = activeTab ?? internalTab;
  const selectTab = (key: QueueTab) => {
    if (activeTab === undefined) setInternalTab(key);
    onTabChange?.(key);
  };

  const showProcess = process !== undefined;
  const showIssued = issued !== undefined;
  const panels: Record<QueueTab, { id: string; label: string; count: number; body: React.ReactNode }> = {
    issued: { id: 'issued', label: issuedLabel, count: issuedCount, body: issued ?? <EmptyQueue text="No issued roll is waiting for a rack." /> },
    upcoming: { id: 'upcoming', label: upcomingLabel, count: upcomingCount, body: upcoming },
    received: { id: 'received', label: receivedLabel, count: receivedCount, body: received },
    process: {
      id: 'process',
      label: processLabel,
      count: processCount ?? 0,
      body: process ?? <EmptyQueue text="Nothing to process yet." />,
    },
    completed: {
      id: 'completed',
      label: completedLabel,
      count: completedCount,
      body: completed ?? <EmptyQueue text="Nothing completed on this floor yet." />,
    },
  };

  const tabOrder: QueueTab[] = [
    ...(showIssued ? (['issued'] as const) : []),
    'upcoming',
    'received',
    ...(showProcess ? (['process'] as const) : []),
    'completed',
  ];

  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-2" role="tablist" aria-label="Floor queue">
        {tabOrder.map((key) => {
          const panel = panels[key];
          const selected = tab === key;
          return (
            <button
              key={key}
              type="button"
              role="tab"
              id={`floor-tab-${panel.id}`}
              aria-selected={selected}
              aria-controls={`floor-panel-${panel.id}`}
              className={selected ? onClass : offClass}
              onClick={() => selectTab(key)}
            >
              {panel.label}
              <span className={`ml-1.5 rounded px-1.5 py-0.5 text-[10px] ${selected ? 'bg-white/20' : 'bg-gray-100 text-gray-500'}`}>
                {panel.count}
              </span>
            </button>
          );
        })}
      </div>
      <div role="tabpanel" id={`floor-panel-${panels[tab].id}`} aria-labelledby={`floor-tab-${panels[tab].id}`}>
        {panels[tab].body}
      </div>
    </div>
  );
}

/**
 * Empty state for a floor queue tab.
 */
export function EmptyQueue({ text }: { text: string }) {
  return <p className="border border-gray-200 py-16 text-center text-[11px] text-gray-400">{text}</p>;
}