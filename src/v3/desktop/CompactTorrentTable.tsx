import React, { useMemo, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import type { DensityMode, TorrentInfo } from '../../types/qbt';
import { DENSITY_ROW_HEIGHT, type SortKey } from '../../stores/useQbtStore';
import {
  extractHost,
  formatDate,
  formatEta,
  formatPercent,
  formatRatio,
  getStateMeta,
} from '../../utils/format';
import { ByteValue, SpeedValue } from '../components/NumericValue';
import {
  IconArrowDown,
  IconArrowUp,
  IconCheck,
  IconWarningTriangle,
} from '../../components/ui/Icons';

export type CompactColKey =
  | 'category'
  | 'tags'
  | 'size'
  | 'progress'
  | 'state'
  | 'dlspeed'
  | 'upspeed'
  | 'ratio'
  | 'eta'
  | 'peers'
  | 'tracker'
  | 'added_on'
  | 'save_path';

const ALL_COMPACT_COLS: { key: CompactColKey; label: string; defaultOn: boolean; width: number; align?: 'right' }[] = [
  { key: 'category', label: '分类', defaultOn: true, width: 108 },
  { key: 'tags', label: '标签', defaultOn: false, width: 120 },
  { key: 'size', label: '大小', defaultOn: true, width: 104, align: 'right' },
  { key: 'progress', label: '进度', defaultOn: true, width: 132 },
  { key: 'state', label: '状态', defaultOn: true, width: 92 },
  { key: 'dlspeed', label: '下载速度', defaultOn: true, width: 118, align: 'right' },
  { key: 'upspeed', label: '上传速度', defaultOn: true, width: 118, align: 'right' },
  { key: 'ratio', label: '分享率', defaultOn: true, width: 76, align: 'right' },
  { key: 'eta', label: 'ETA', defaultOn: true, width: 88, align: 'right' },
  { key: 'peers', label: '做种/用户', defaultOn: true, width: 96, align: 'right' },
  { key: 'tracker', label: 'Tracker', defaultOn: false, width: 180 },
  { key: 'added_on', label: '添加时间', defaultOn: false, width: 146, align: 'right' },
  { key: 'save_path', label: '保存路径', defaultOn: false, width: 200 },
];

interface CompactTorrentTableProps {
  torrents: TorrentInfo[];
  density: DensityMode;
  selectedHashes: Set<string>;
  sortKey: SortKey;
  sortDir: 'asc' | 'desc';
  onSort: (k: SortKey) => void;
  onToggleSelect: (hash: string, pool: string[], shiftKey: boolean) => void;
  onSelectAll: (hashes: string[]) => void;
  onClearSelection: () => void;
  onOpenDetail: (hash: string) => void;
  onSwitchToEditorial: () => void;
}

export const CompactTorrentTable: React.FC<CompactTorrentTableProps> = ({
  torrents,
  density,
  selectedHashes,
  sortKey,
  sortDir,
  onSort,
  onToggleSelect,
  onSelectAll,
  onClearSelection,
  onOpenDetail,
  onSwitchToEditorial,
}) => {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [colsOpen, setColsOpen] = useState(false);
  const [enabledCols, setEnabledCols] = useState<Set<CompactColKey>>(
    () => new Set(ALL_COMPACT_COLS.filter((c) => c.defaultOn).map((c) => c.key)),
  );
  const [colWidths, setColWidths] = useState<Record<string, number>>(() =>
    Object.fromEntries(ALL_COMPACT_COLS.map((c) => [c.key, c.width])),
  );

  const rowHeight = DENSITY_ROW_HEIGHT[density];
  const hashPool = useMemo(() => torrents.map((t) => t.hash), [torrents]);
  const activeCols = ALL_COMPACT_COLS.filter((c) => enabledCols.has(c.key));
  const allSelected = torrents.length > 0 && torrents.every((t) => selectedHashes.has(t.hash));

  const virtualizer = useVirtualizer({
    count: torrents.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => rowHeight,
    overscan: 12,
  });

  const startResize = (key: string, e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    const startX = e.clientX;
    const startW = colWidths[key] ?? 100;
    const onMove = (ev: MouseEvent) => {
      setColWidths((prev) => ({
        ...prev,
        [key]: Math.max(64, startW + (ev.clientX - startX)),
      }));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  return (
    <div className="flex-1 flex flex-col min-h-0" onClick={() => colsOpen && setColsOpen(false)}>
      {/* Compact Pro Toolbar Strip */}
      <div className="page-shell shrink-0">
        <div className="h-11 border-b border-[var(--color-border)] flex items-center justify-between text-[13px] select-none">
          <div className="flex items-center gap-4 text-[var(--color-text-secondary)]">
            <span className="font-bold text-[var(--color-text-primary)]">专业管理视图</span>
            <span className="tabular-nums-strict">显示 {torrents.length} 项原始种子</span>
          </div>

          <div className="flex items-center gap-3">
            <div className="relative" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                onClick={() => setColsOpen((v) => !v)}
                className="h-8 px-3 border border-[var(--color-border)] hover:border-[var(--color-border-strong)] text-[13px] font-medium cursor-pointer"
              >
                配置列 ({activeCols.length})
              </button>
              {colsOpen && (
                <div className="absolute right-0 top-9 z-40 w-48 bg-[var(--color-surface)] border border-[var(--color-border-strong)] p-2 space-y-1">
                  {ALL_COMPACT_COLS.map((c) => {
                    const on = enabledCols.has(c.key);
                    return (
                      <button
                        key={c.key}
                        type="button"
                        onClick={() =>
                          setEnabledCols((prev) => {
                            const next = new Set(prev);
                            if (next.has(c.key)) next.delete(c.key);
                            else next.add(c.key);
                            return next;
                          })
                        }
                        className="w-full h-8 px-2 flex items-center justify-between text-[13px] hover:bg-[var(--color-surface-hover)] cursor-pointer"
                      >
                        <span>{c.label}</span>
                        <span
                          className={`w-4 h-4 border flex items-center justify-center ${
                            on
                              ? 'bg-[var(--color-cta-bg)] border-[var(--color-cta-bg)] text-[var(--color-cta-text)]'
                              : 'border-[var(--color-border)]'
                          }`}
                        >
                          {on && <IconCheck size={10} />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={onSwitchToEditorial}
              className="h-8 px-3 border border-[var(--color-border-strong)] text-[13px] font-semibold hover:bg-[var(--color-cta-bg)] hover:text-[var(--color-cta-text)] cursor-pointer transition-colors"
            >
              返回设计视图
            </button>
          </div>
        </div>
      </div>

      {/* Scrollable High-Density Virtual Table */}
      <div ref={scrollRef} className="flex-1 overflow-auto min-h-[280px]">
        <div className="page-shell">
          <div className="min-w-max w-full">
            {/* Header */}
            <div className="sticky top-0 z-10 h-9 border-b border-[var(--color-border-strong)] bg-[var(--color-surface-secondary)] flex items-center text-[12px] font-semibold text-[var(--color-text-secondary)] select-none">
              <div className="w-10 px-2 flex justify-center shrink-0">
                <button
                  type="button"
                  onClick={() => (allSelected ? onClearSelection() : onSelectAll(hashPool))}
                  aria-label="全选"
                  className={`w-4 h-4 border flex items-center justify-center cursor-pointer ${
                    allSelected
                      ? 'bg-[var(--color-cta-bg)] border-[var(--color-cta-bg)] text-[var(--color-cta-text)]'
                      : 'border-[var(--color-border-strong)] bg-[var(--color-background)]'
                  }`}
                >
                  {allSelected && <IconCheck size={10} />}
                </button>
              </div>
              <button
                type="button"
                onClick={() => onSort('name')}
                className="flex-1 min-w-[300px] px-3 text-left cursor-pointer hover:text-[var(--color-text-primary)]"
              >
                原始名称 {sortKey === 'name' ? (sortDir === 'asc' ? '↑' : '↓') : ''}
              </button>
              {activeCols.map((col) => {
                const sortable: Partial<Record<CompactColKey, SortKey>> = {
                  size: 'size',
                  progress: 'progress',
                  state: 'state',
                  dlspeed: 'dlspeed',
                  upspeed: 'upspeed',
                  ratio: 'ratio',
                  eta: 'eta',
                  added_on: 'added_on',
                };
                const sk = sortable[col.key];
                return (
                  <div
                    key={col.key}
                    style={{ width: colWidths[col.key] }}
                    className={`relative h-full px-3 flex items-center shrink-0 ${
                      col.align === 'right' ? 'justify-end' : 'justify-start'
                    }`}
                  >
                    {sk ? (
                      <button
                        type="button"
                        onClick={() => onSort(sk)}
                        className="cursor-pointer hover:text-[var(--color-text-primary)] whitespace-nowrap"
                      >
                        {col.label}
                        {sortKey === sk ? (
                          <span className="ml-1 text-[var(--color-accent)]">
                            {sortDir === 'asc' ? '↑' : '↓'}
                          </span>
                        ) : null}
                      </button>
                    ) : (
                      <span>{col.label}</span>
                    )}
                    <span
                      onMouseDown={(e) => startResize(col.key, e)}
                      className="absolute right-0 top-1.5 bottom-1.5 w-1.5 cursor-col-resize hover:bg-[var(--color-accent)]"
                    />
                  </div>
                );
              })}
            </div>

            {/* Virtualized Rows */}
            <div className="relative" style={{ height: `${virtualizer.getTotalSize()}px` }}>
              {virtualizer.getVirtualItems().map((vRow) => {
                const t = torrents[vRow.index];
                const meta = getStateMeta(t.state);
                const selected = selectedHashes.has(t.hash);
                return (
                  <div
                    key={t.hash}
                    style={{
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      width: '100%',
                      height: `${vRow.size}px`,
                      transform: `translateY(${vRow.start}px)`,
                    }}
                    onDoubleClick={() => onOpenDetail(t.hash)}
                    className={`relative flex items-center border-b border-[var(--color-border-subtle)] text-[13px] ${
                      selected
                        ? 'bg-[var(--color-surface-selected)]'
                        : 'hover:bg-[var(--color-surface-hover)]'
                    }`}
                  >
                    {selected && (
                      <span className="absolute left-0 top-0 bottom-0 w-[3px] bg-[var(--color-accent)]" />
                    )}
                    <div className="w-10 px-2 flex justify-center shrink-0">
                      <button
                        type="button"
                        onClick={(e) => onToggleSelect(t.hash, hashPool, e.shiftKey)}
                        aria-label={`选择 ${t.name}`}
                        className={`w-4 h-4 border flex items-center justify-center cursor-pointer ${
                          selected
                            ? 'bg-[var(--color-cta-bg)] border-[var(--color-cta-bg)] text-[var(--color-cta-text)]'
                            : 'border-[var(--color-border)] bg-[var(--color-background)]'
                        }`}
                      >
                        {selected && <IconCheck size={10} />}
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenDetail(t.hash)}
                      className="flex-1 min-w-[300px] px-3 text-left font-medium text-[var(--color-text-primary)] truncate cursor-pointer"
                      title={t.name}
                    >
                      {t.name}
                    </button>

                    {activeCols.map((col) => (
                      <div
                        key={col.key}
                        style={{ width: colWidths[col.key] }}
                        className={`px-3 shrink-0 truncate tabular-nums-strict ${
                          col.align === 'right' ? 'text-right' : 'text-left'
                        }`}
                      >
                        {col.key === 'category' && (
                          <span className="text-[var(--color-text-secondary)]">{t.category || '—'}</span>
                        )}
                        {col.key === 'tags' && (
                          <span className="text-[var(--color-text-secondary)]">{t.tags.join(', ') || '—'}</span>
                        )}
                        {col.key === 'size' && <ByteValue bytes={t.size} className="font-mono-tech" />}
                        {col.key === 'progress' &&
                          (t.progress >= 1 ? (
                            <span className="font-mono-tech text-[var(--color-text-secondary)]">100%</span>
                          ) : (
                            <div className="flex items-center gap-2">
                              <div className="flex-1 h-[3px] bg-[var(--color-progress-track)]">
                                <div
                                  className="h-full bg-[var(--color-accent)]"
                                  style={{ width: `${t.progress * 100}%` }}
                                />
                              </div>
                              <span className="font-mono-tech w-11 text-right">{formatPercent(t.progress)}</span>
                            </div>
                          ))}
                        {col.key === 'state' && (
                          <span
                            className={`inline-flex items-center gap-1 ${
                              meta.kind === 'error'
                                ? 'text-[var(--color-accent-text)] font-semibold'
                                : meta.kind === 'stopped'
                                  ? 'text-[var(--color-text-tertiary)]'
                                  : ''
                            }`}
                          >
                            {meta.kind === 'error' && (
                              <IconWarningTriangle size={12} className="text-[var(--color-accent)]" />
                            )}
                            {meta.label}
                          </span>
                        )}
                        {col.key === 'dlspeed' &&
                          (t.dlspeed > 0 ? (
                            <span className="inline-flex items-center gap-1 font-mono-tech">
                              <IconArrowDown size={12} className="text-[var(--color-accent)]" />
                              <SpeedValue bytesPerSec={t.dlspeed} />
                            </span>
                          ) : (
                            <span className="text-[var(--color-text-tertiary)]">—</span>
                          ))}
                        {col.key === 'upspeed' &&
                          (t.upspeed > 0 ? (
                            <span className="inline-flex items-center gap-1 font-mono-tech">
                              <IconArrowUp size={12} />
                              <SpeedValue bytesPerSec={t.upspeed} />
                            </span>
                          ) : (
                            <span className="text-[var(--color-text-tertiary)]">—</span>
                          ))}
                        {col.key === 'ratio' && <span className="font-mono-tech">{formatRatio(t.ratio)}</span>}
                        {col.key === 'eta' && (
                          <span className="font-mono-tech text-[var(--color-text-secondary)]">{formatEta(t.eta)}</span>
                        )}
                        {col.key === 'peers' && (
                          <span className="font-mono-tech">
                            {t.num_seeds} <span className="text-[var(--color-text-tertiary)]">({t.num_complete})</span>
                          </span>
                        )}
                        {col.key === 'tracker' && (
                          <span className="font-mono-tech text-[12px] text-[var(--color-text-secondary)]">
                            {extractHost(t.tracker)}
                          </span>
                        )}
                        {col.key === 'added_on' && (
                          <span className="text-[12px] text-[var(--color-text-secondary)]">
                            {formatDate(t.added_on)}
                          </span>
                        )}
                        {col.key === 'save_path' && (
                          <span className="font-mono-tech text-[12px] text-[var(--color-text-secondary)]">
                            {t.save_path}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
