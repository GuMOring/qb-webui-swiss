import React from 'react';
import type { StatusFilter, TorrentInfo } from '../../types/qbt';
import { matchesStatusFilter } from '../../utils/format';
import { IconPlay, IconSlidersHorizontal, IconStop, IconTrash } from '../../components/ui/Icons';

interface TransferNavProps {
  allTorrents: TorrentInfo[];
  statusFilter: StatusFilter;
  activeExtraFilterCount: number;
  searchQuery: string;
  onSelectStatus: (s: StatusFilter) => void;
  onOpenFilterDrawer: () => void;
  onClearAllFilters: () => void;
  selectedCount: number;
  batchMode: boolean;
  onBatchAction: (action: 'start' | 'stop' | 'delete') => void;
  onSelectAll: () => void;
  onExitBatch: () => void;
  tablet?: boolean;
}

const STATUS_TABS: { id: StatusFilter; label: string; hideCount?: boolean }[] = [
  { id: 'all', label: '全部', hideCount: true },
  { id: 'downloading', label: '下载中' },
  { id: 'seeding', label: '做种中' },
  { id: 'stopped', label: '已停止' },
  { id: 'errored', label: '异常' },
];

export const TransferNav: React.FC<TransferNavProps> = ({
  allTorrents,
  statusFilter,
  activeExtraFilterCount,
  searchQuery,
  onSelectStatus,
  onOpenFilterDrawer,
  onClearAllFilters,
  selectedCount,
  batchMode,
  onBatchAction,
  onSelectAll,
  onExitBatch,
  tablet = false,
}) => {
  const counts = React.useMemo(() => {
    const map: Record<string, number> = { all: allTorrents.length };
    for (const tab of STATUS_TABS) {
      if (tab.id !== 'all') {
        map[tab.id] = allTorrents.filter((t) => matchesStatusFilter(t, tab.id)).length;
      }
    }
    return map;
  }, [allTorrents]);

  return (
    <div className="sticky top-0 z-20 w-full bg-[var(--color-background)] select-none">
      <div className="page-shell">
        <div
          className={`${
            tablet ? 'pt-3 pb-3' : 'pt-3 pb-3.5'
          } border-b-2 border-[var(--color-border-strong)] flex items-end justify-between gap-4`}
        >
          {batchMode ? (
            /* Contextual Batch Selection Bar — only appears during multi-select */
            <div className="w-full flex items-center justify-between gap-4 py-1">
              <div className="flex items-center gap-4">
                <span className="font-display font-extrabold text-[22px] tracking-[-0.02em]">
                  已选{' '}
                  <span className="text-[var(--color-accent)] tabular-nums-strict">
                    {selectedCount}
                  </span>{' '}
                  项任务
                </span>
                <button
                  type="button"
                  onClick={onSelectAll}
                  className="text-[14px] font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] underline underline-offset-4 cursor-pointer"
                >
                  全选当前列表
                </button>
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  disabled={selectedCount === 0}
                  onClick={() => onBatchAction('start')}
                  className="h-10 px-4 border border-[var(--color-border-strong)] text-[14px] font-semibold inline-flex items-center gap-1.5 hover:bg-[var(--color-cta-bg)] hover:text-[var(--color-cta-text)] disabled:opacity-35 cursor-pointer transition-colors"
                >
                  <IconPlay size={12} />
                  <span>启动</span>
                </button>
                <button
                  type="button"
                  disabled={selectedCount === 0}
                  onClick={() => onBatchAction('stop')}
                  className="h-10 px-4 border border-[var(--color-border-strong)] text-[14px] font-semibold inline-flex items-center gap-1.5 hover:bg-[var(--color-cta-bg)] hover:text-[var(--color-cta-text)] disabled:opacity-35 cursor-pointer transition-colors"
                >
                  <IconStop size={12} />
                  <span>停止</span>
                </button>
                <button
                  type="button"
                  disabled={selectedCount === 0}
                  onClick={() => onBatchAction('delete')}
                  className="h-10 px-4 bg-[var(--color-accent)] text-white text-[14px] font-semibold inline-flex items-center gap-1.5 hover:bg-[var(--color-accent-hover)] disabled:opacity-35 cursor-pointer transition-colors"
                >
                  <IconTrash size={14} />
                  <span>删除</span>
                </button>
                <button
                  type="button"
                  onClick={onExitBatch}
                  className="h-10 px-3 text-[14px] font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] cursor-pointer"
                >
                  完成
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Left: Monumental "传输" Title with Superscript Count + Horizontal Status Tabs */}
              <div className="flex items-end gap-8 xl:gap-10 min-w-0">
                <div className="flex items-start shrink-0">
                  <h1
                    data-role="section-title"
                    className={`text-[var(--color-text-primary)] ${
                      tablet ? 'type-section-title-tablet' : 'type-section-title-desktop'
                    }`}
                  >
                    传输
                  </h1>
                  <sup
                    className={`type-numeric font-medium text-[var(--color-text-tertiary)] ml-1.5 ${
                      tablet ? 'text-[15px] mt-1' : 'text-[17px] mt-1.5'
                    }`}
                  >
                    {counts.all}
                  </sup>
                </div>

                <div
                  className={`flex items-center overflow-x-auto no-scrollbar ${
                    tablet ? 'gap-4' : 'gap-6 xl:gap-7'
                  }`}
                  role="tablist"
                  aria-label="任务状态筛选"
                >
                  {STATUS_TABS.map((tab) => {
                    const isActive = statusFilter === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        onClick={() => onSelectStatus(tab.id)}
                        className={`relative pb-1.5 whitespace-nowrap cursor-pointer transition-colors duration-100 ${
                          tablet ? 'text-[15px]' : 'text-[17px] xl:text-[18px]'
                        } ${
                          isActive
                            ? 'font-bold text-[var(--color-text-primary)]'
                            : 'font-medium text-[var(--color-text-primary)]/85 hover:text-[var(--color-text-primary)]'
                        }`}
                      >
                        <span>{tab.label}</span>
                        {!tab.hideCount && (
                          <span className="ml-1.5 text-[var(--color-text-tertiary)] font-medium tabular-nums-strict">
                            {counts[tab.id] ?? 0}
                          </span>
                        )}
                        {isActive && (
                          <span
                            className="absolute bottom-0 left-0 right-0 h-[3px] bg-[var(--color-accent)]"
                            aria-hidden="true"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Right: Active Filter Hint + SlidersHorizontal Filter Button */}
              <div className="flex items-center gap-4 pb-1 shrink-0">
                {(activeExtraFilterCount > 0 || searchQuery.trim()) && (
                  <button
                    type="button"
                    onClick={onClearAllFilters}
                    className="text-[13px] font-medium text-[var(--color-accent-text)] hover:underline cursor-pointer whitespace-nowrap"
                  >
                    清除筛选
                    {activeExtraFilterCount > 0 ? ` (${activeExtraFilterCount})` : ''}
                  </button>
                )}

                <button
                  type="button"
                  onClick={onOpenFilterDrawer}
                  className="inline-flex items-center gap-2 h-9 px-1 text-[16px] xl:text-[17px] font-medium text-[var(--color-text-primary)] hover:text-[var(--color-accent)] cursor-pointer transition-colors duration-100"
                >
                  <IconSlidersHorizontal size={20} />
                  <span>筛选</span>
                  {activeExtraFilterCount > 0 && (
                    <span className="w-5 h-5 bg-[var(--color-accent)] text-white text-[11px] font-bold tabular-nums-strict inline-flex items-center justify-center">
                      {activeExtraFilterCount}
                    </span>
                  )}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
