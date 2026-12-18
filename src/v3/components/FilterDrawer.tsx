import React, { useMemo, useState } from 'react';
import type { CategoryInfo, StatusFilter, TorrentInfo, ViewMode } from '../../types/qbt';
import type { SortKey } from '../../stores/useQbtStore';
import { extractHost, matchesStatusFilter } from '../../utils/format';
import { IconClose, IconSearch } from '../../components/ui/Icons';

interface FilterDrawerProps {
  torrents: TorrentInfo[];
  matchedCount: number;
  categories: CategoryInfo[];
  tags: string[];
  statusFilter: StatusFilter;
  categoryFilter: string | null;
  tagFilter: string | null;
  trackerFilter: string | null;
  activityFilter: 'all' | 'active' | 'inactive';
  savePathFilter: string;
  sortKey: SortKey;
  viewMode: ViewMode;
  onSelectStatus: (s: StatusFilter) => void;
  onSelectCategory: (c: string | null) => void;
  onSelectTag: (t: string | null) => void;
  onSelectTracker: (h: string | null) => void;
  onSelectActivity: (a: 'all' | 'active' | 'inactive') => void;
  onChangeSavePath: (p: string) => void;
  onChangeSort: (k: SortKey) => void;
  onChangeViewMode: (m: ViewMode) => void;
  onClearAll: () => void;
  onClose: () => void;
  mobile?: boolean;
}

const ALL_STATUSES: { id: StatusFilter; label: string }[] = [
  { id: 'all', label: '全部任务' },
  { id: 'downloading', label: '下载中' },
  { id: 'seeding', label: '做种中' },
  { id: 'completed', label: '已完成' },
  { id: 'stopped', label: '已停止' },
  { id: 'checking', label: '校验中' },
  { id: 'errored', label: '异常' },
];

const SORT_OPTIONS: { key: SortKey; label: string }[] = [
  { key: 'order', label: '默认顺序' },
  { key: 'dlspeed', label: '下载速度' },
  { key: 'upspeed', label: '上传速度' },
  { key: 'size', label: '文件大小' },
  { key: 'progress', label: '完成进度' },
  { key: 'ratio', label: '分享率' },
  { key: 'added_on', label: '添加时间' },
  { key: 'name', label: '名称 A–Z' },
];

export const FilterDrawer: React.FC<FilterDrawerProps> = ({
  torrents,
  matchedCount,
  categories,
  tags,
  statusFilter,
  categoryFilter,
  tagFilter,
  trackerFilter,
  activityFilter,
  savePathFilter,
  sortKey,
  viewMode,
  onSelectStatus,
  onSelectCategory,
  onSelectTag,
  onSelectTracker,
  onSelectActivity,
  onChangeSavePath,
  onChangeSort,
  onChangeViewMode,
  onClearAll,
  onClose,
  mobile = false,
}) => {
  const [catQuery, setCatQuery] = useState('');
  const [trackerQuery, setTrackerQuery] = useState('');

  const trackerCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of torrents) {
      const host = extractHost(t.tracker);
      map.set(host, (map.get(host) ?? 0) + 1);
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [torrents]);

  const filteredCats = useMemo(() => {
    const q = catQuery.trim().toLowerCase();
    return q ? categories.filter((c) => c.name.toLowerCase().includes(q)) : categories;
  }, [categories, catQuery]);

  const filteredTrackers = useMemo(() => {
    const q = trackerQuery.trim().toLowerCase();
    return q ? trackerCounts.filter(([h]) => h.toLowerCase().includes(q)) : trackerCounts;
  }, [trackerCounts, trackerQuery]);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="筛选条件"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`${
          mobile ? 'w-[88vw] max-w-[380px] safe-top safe-bottom' : 'w-[392px]'
        } h-full bg-[var(--color-surface)] border-l border-[var(--color-border-strong)] flex flex-col`}
      >
        {/* Header */}
        <div className="h-16 px-6 border-b-2 border-[var(--color-border-strong)] flex items-center justify-between shrink-0">
          <div className="flex items-baseline gap-2.5">
            <h2 className="font-display font-extrabold text-[22px] tracking-[-0.03em]">筛选</h2>
            <span className="text-[13px] text-[var(--color-text-tertiary)] tabular-nums-strict">
              匹配 {matchedCount} / {torrents.length}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭筛选"
            className="w-11 h-11 -mr-2 flex items-center justify-center text-[var(--color-text-primary)] hover:text-[var(--color-accent)] cursor-pointer"
          >
            <IconClose size={18} />
          </button>
        </div>

        {/* Scrollable Filter Sections */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {/* View Mode Switch (Desktop/Tablet) */}
          {!mobile && (
            <section className="space-y-2.5 pb-5 border-b border-[var(--color-border-subtle)]">
              <div className="text-[12px] font-bold text-[var(--color-text-secondary)]">列表视图</div>
              <div className="grid grid-cols-2 border border-[var(--color-border-strong)]">
                <button
                  type="button"
                  onClick={() => onChangeViewMode('editorial')}
                  className={`h-10 text-[13px] font-semibold cursor-pointer transition-colors ${
                    viewMode === 'editorial'
                      ? 'bg-[var(--color-cta-bg)] text-[var(--color-cta-text)]'
                      : 'bg-[var(--color-surface)] text-[var(--color-text-primary)] hover:bg-[var(--color-surface-hover)]'
                  }`}
                >
                  Editorial 设计视图
                </button>
                <button
                  type="button"
                  onClick={() => onChangeViewMode('compact')}
                  className={`h-10 text-[13px] font-semibold border-l border-[var(--color-border-strong)] cursor-pointer transition-colors ${
                    viewMode === 'compact'
                      ? 'bg-[var(--color-cta-bg)] text-[var(--color-cta-text)]'
                      : 'bg-[var(--color-surface)] text-[var(--color-text-primary)] hover:bg-[var(--color-surface-hover)]'
                  }`}
                >
                  Compact 专业视图
                </button>
              </div>
            </section>
          )}

          {/* Status */}
          <section className="space-y-2 pb-5 border-b border-[var(--color-border-subtle)]">
            <div className="text-[12px] font-bold text-[var(--color-text-secondary)]">任务状态</div>
            <div className="grid grid-cols-2 gap-1.5">
              {ALL_STATUSES.map((st) => {
                const cnt = torrents.filter((t) => matchesStatusFilter(t, st.id)).length;
                const active = statusFilter === st.id;
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => onSelectStatus(st.id)}
                    className={`min-h-[40px] px-3 border flex items-center justify-between text-[13px] cursor-pointer transition-colors ${
                      active
                        ? 'border-[var(--color-border-strong)] bg-[var(--color-surface-selected)] font-bold'
                        : 'border-[var(--color-border-subtle)] hover:border-[var(--color-border)] text-[var(--color-text-primary)]'
                    }`}
                  >
                    <span className="flex items-center gap-1.5">
                      {active && <span className="w-1.5 h-3.5 bg-[var(--color-accent)]" />}
                      <span>{st.label}</span>
                    </span>
                    <span className="text-[var(--color-text-tertiary)] tabular-nums-strict">{cnt}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Activity & Sort */}
          <section className="grid grid-cols-2 gap-3 pb-5 border-b border-[var(--color-border-subtle)]">
            <div>
              <label className="block text-[12px] font-bold text-[var(--color-text-secondary)] mb-1.5">
                活跃度
              </label>
              <select
                value={activityFilter}
                onChange={(e) => onSelectActivity(e.target.value as 'all' | 'active' | 'inactive')}
                className="w-full h-10 px-3 bg-[var(--color-surface)] border border-[var(--color-border)] focus:border-[var(--color-border-strong)] text-[14px] outline-none"
              >
                <option value="all">全部</option>
                <option value="active">仅活跃传输</option>
                <option value="inactive">仅空闲 / 停止</option>
              </select>
            </div>
            <div>
              <label className="block text-[12px] font-bold text-[var(--color-text-secondary)] mb-1.5">
                排序方式
              </label>
              <select
                value={sortKey}
                onChange={(e) => onChangeSort(e.target.value as SortKey)}
                className="w-full h-10 px-3 bg-[var(--color-surface)] border border-[var(--color-border)] focus:border-[var(--color-border-strong)] text-[14px] outline-none"
              >
                {SORT_OPTIONS.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </section>

          {/* Categories with Search */}
          <section className="space-y-2.5 pb-5 border-b border-[var(--color-border-subtle)]">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-bold text-[var(--color-text-secondary)]">
                分类 Categories ({categories.length})
              </span>
              {categoryFilter && (
                <button
                  type="button"
                  onClick={() => onSelectCategory(null)}
                  className="text-[12px] font-semibold text-[var(--color-accent-text)] cursor-pointer"
                >
                  清除
                </button>
              )}
            </div>
            <div className="relative flex items-center">
              <IconSearch size={14} className="absolute left-3 text-[var(--color-text-tertiary)]" />
              <input
                type="text"
                value={catQuery}
                onChange={(e) => setCatQuery(e.target.value)}
                placeholder="搜索分类…"
                className="w-full h-9 pl-8 pr-3 bg-[var(--color-surface-secondary)] border border-[var(--color-border-subtle)] focus:border-[var(--color-border-strong)] text-[13px] outline-none"
              />
            </div>
            <div className="divide-y divide-[var(--color-border-subtle)]">
              {filteredCats.map((cat) => {
                const count = torrents.filter((t) => t.category === cat.name).length;
                const active = categoryFilter === cat.name;
                return (
                  <button
                    key={cat.name}
                    type="button"
                    onClick={() => onSelectCategory(active ? null : cat.name)}
                    className={`w-full min-h-[42px] px-2 flex items-center justify-between text-[14px] relative cursor-pointer ${
                      active
                        ? 'bg-[var(--color-surface-selected)] font-bold pl-3.5'
                        : 'hover:bg-[var(--color-surface-hover)]'
                    }`}
                  >
                    {active && (
                      <span className="absolute left-0 top-0 bottom-0 w-[3px] bg-[var(--color-accent)]" />
                    )}
                    <span className="truncate pr-2">{cat.name}</span>
                    <span className="text-[13px] text-[var(--color-text-tertiary)] tabular-nums-strict">
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Tags */}
          <section className="space-y-2.5 pb-5 border-b border-[var(--color-border-subtle)]">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-bold text-[var(--color-text-secondary)]">
                标签 Tags ({tags.length})
              </span>
              {tagFilter && (
                <button
                  type="button"
                  onClick={() => onSelectTag(null)}
                  className="text-[12px] font-semibold text-[var(--color-accent-text)] cursor-pointer"
                >
                  清除
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {tags.map((tag) => {
                const count = torrents.filter((t) => t.tags.includes(tag)).length;
                const active = tagFilter === tag;
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => onSelectTag(active ? null : tag)}
                    className={`min-h-[36px] px-3 border text-[13px] inline-flex items-center gap-1.5 cursor-pointer ${
                      active
                        ? 'bg-[var(--color-cta-bg)] text-[var(--color-cta-text)] border-[var(--color-cta-bg)] font-semibold'
                        : 'border-[var(--color-border)] text-[var(--color-text-primary)] hover:border-[var(--color-border-strong)]'
                    }`}
                  >
                    <span>{tag}</span>
                    <span className="text-[12px] opacity-65 tabular-nums-strict">{count}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Trackers with Search */}
          <section className="space-y-2.5 pb-5 border-b border-[var(--color-border-subtle)]">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-bold text-[var(--color-text-secondary)]">
                Tracker ({trackerCounts.length})
              </span>
              {trackerFilter && (
                <button
                  type="button"
                  onClick={() => onSelectTracker(null)}
                  className="text-[12px] font-semibold text-[var(--color-accent-text)] cursor-pointer"
                >
                  清除
                </button>
              )}
            </div>
            <div className="relative flex items-center">
              <IconSearch size={14} className="absolute left-3 text-[var(--color-text-tertiary)]" />
              <input
                type="text"
                value={trackerQuery}
                onChange={(e) => setTrackerQuery(e.target.value)}
                placeholder="搜索 Tracker 域名…"
                className="w-full h-9 pl-8 pr-3 bg-[var(--color-surface-secondary)] border border-[var(--color-border-subtle)] focus:border-[var(--color-border-strong)] text-[13px] outline-none"
              />
            </div>
            <div className="divide-y divide-[var(--color-border-subtle)]">
              {filteredTrackers.map(([host, count]) => {
                const active = trackerFilter === host;
                return (
                  <button
                    key={host}
                    type="button"
                    onClick={() => onSelectTracker(active ? null : host)}
                    className={`w-full min-h-[42px] px-2 flex items-center justify-between text-[13px] relative cursor-pointer ${
                      active
                        ? 'bg-[var(--color-surface-selected)] font-bold pl-3.5'
                        : 'hover:bg-[var(--color-surface-hover)] text-[var(--color-text-secondary)]'
                    }`}
                  >
                    {active && (
                      <span className="absolute left-0 top-0 bottom-0 w-[3px] bg-[var(--color-accent)]" />
                    )}
                    <span className="font-mono-tech truncate pr-2">{host}</span>
                    <span className="tabular-nums-strict shrink-0">{count}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Save Path Filter */}
          <section className="space-y-1.5">
            <label className="block text-[12px] font-bold text-[var(--color-text-secondary)]">
              保存路径包含
            </label>
            <input
              type="text"
              value={savePathFilter}
              onChange={(e) => onChangeSavePath(e.target.value)}
              placeholder="/data/downloads/..."
              className="w-full h-10 px-3 bg-[var(--color-surface)] border border-[var(--color-border)] focus:border-[var(--color-border-strong)] font-mono-tech text-[13px] outline-none"
            />
          </section>
        </div>

        {/* Footer Actions */}
        <div className="p-4 border-t border-[var(--color-border-strong)] grid grid-cols-12 gap-3 shrink-0 bg-[var(--color-surface)]">
          <button
            type="button"
            onClick={onClearAll}
            className="col-span-4 h-11 border border-[var(--color-border-strong)] text-[14px] font-semibold hover:bg-[var(--color-surface-hover)] cursor-pointer"
          >
            清除
          </button>
          <button
            type="button"
            onClick={onClose}
            className="col-span-8 h-11 bg-[var(--color-cta-bg)] text-[var(--color-cta-text)] hover:bg-[var(--color-accent)] hover:text-white text-[14px] font-semibold cursor-pointer transition-colors"
          >
            应用筛选 ({matchedCount})
          </button>
        </div>
      </div>
    </div>
  );
};
