import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import type { TorrentInfo } from '../../types/qbt';
import type { SortKey } from '../../stores/useQbtStore';
import { parseTorrentName } from '../../utils/parseTorrentName';
import {
  extractHost,
  formatBytes,
  formatPercent,
  getStateMeta,
} from '../../utils/format';
import { TorrentTitleV3 } from '../components/TorrentTitleV3';
import { ByteValue, SpeedValue } from '../components/NumericValue';
import {
  IconArrowDown,
  IconArrowUp,
  IconCheck,
  IconMore,
  IconWarningTriangle,
} from '../../components/ui/Icons';

interface EditorialTorrentListProps {
  torrents: TorrentInfo[];
  selectedHashes: Set<string>;
  batchMode: boolean;
  smartNameParsing: boolean;
  showRawFilename: boolean;
  sortKey: SortKey;
  sortDir: 'asc' | 'desc';
  onSort: (k: SortKey) => void;
  onToggleSelect: (hash: string, rangePool: string[], shiftKey: boolean) => void;
  onOpenDetail: (hash: string) => void;
  onAction: (
    action: 'start' | 'stop' | 'force' | 'recheck' | 'reannounce' | 'delete',
    hashes: string[],
  ) => void;
  onCopyText: (text: string, label: string) => void;
  onOpenRename: (t: TorrentInfo) => void;
  onOpenMove: (t: TorrentInfo) => void;
  onOpenCategoryEdit: (t: TorrentInfo) => void;
  scrollParentRef?: React.RefObject<HTMLDivElement | null>;
  tablet?: boolean;
}

interface MenuState {
  rawX: number;
  rawY: number;
  x: number;
  y: number;
  torrent: TorrentInfo;
}

export const EditorialTorrentList: React.FC<EditorialTorrentListProps> = ({
  torrents,
  selectedHashes,
  batchMode,
  smartNameParsing,
  showRawFilename,
  sortKey,
  sortDir,
  onSort,
  onToggleSelect,
  onOpenDetail,
  onAction,
  onCopyText,
  onOpenRename,
  onOpenMove,
  onOpenCategoryEdit,
  scrollParentRef,
  tablet = false,
}) => {
  const localScrollRef = useRef<HTMLDivElement | null>(null);
  const listWrapRef = useRef<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [scrollMargin, setScrollMargin] = useState(0);
  const [hoveredHash, setHoveredHash] = useState<string | null>(null);
  const [menu, setMenu] = useState<MenuState | null>(null);

  const rowHeight = tablet ? 68 : 70;
  const hashPool = useMemo(() => torrents.map((t) => t.hash), [torrents]);

  useEffect(() => {
    if (!scrollParentRef) {
      setScrollMargin(0);
      return;
    }
    const updateOffset = () => {
      const parent = scrollParentRef.current;
      const list = listWrapRef.current;
      if (!parent || !list) return;
      const pRect = parent.getBoundingClientRect();
      const lRect = list.getBoundingClientRect();
      setScrollMargin(Math.max(0, Math.round(lRect.top - pRect.top + parent.scrollTop)));
    };
    updateOffset();
    const ro = new ResizeObserver(updateOffset);
    if (scrollParentRef.current) ro.observe(scrollParentRef.current);
    window.addEventListener('resize', updateOffset);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', updateOffset);
    };
  }, [scrollParentRef]);

  const virtualizer = useVirtualizer({
    count: torrents.length,
    getScrollElement: () => (scrollParentRef ? scrollParentRef.current : localScrollRef.current),
    scrollMargin,
    estimateSize: () => rowHeight,
    overscan: 8,
  });

  const renderSortLabel = (key: SortKey, label: string) => {
    const active = sortKey === key;
    return (
      <button
        type="button"
        onClick={() => onSort(key)}
        className={`inline-flex items-center gap-1 cursor-pointer transition-colors ${
          active
            ? 'text-[var(--color-text-primary)] font-semibold'
            : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] font-medium'
        }`}
      >
        <span>{label}</span>
        {active && (
          <span className="text-[11px] text-[var(--color-accent)]">
            {sortDir === 'asc' ? '↑' : '↓'}
          </span>
        )}
      </button>
    );
  };

  const openMenuFor = (e: React.MouseEvent, torrent: TorrentInfo) => {
    e.preventDefault();
    e.stopPropagation();
    const margin = 12;
    const estW = 216;
    const estH = 520;
    const x = Math.max(margin, Math.min(e.clientX, window.innerWidth - estW - margin));
    const y = Math.max(margin, Math.min(e.clientY, window.innerHeight - estH - margin));
    setMenu({ rawX: e.clientX, rawY: e.clientY, x, y, torrent });
  };

  // Measure real rendered menu dimensions and clamp/flip inside viewport
  useLayoutEffect(() => {
    if (!menu || !menuRef.current) return;
    const margin = 12;
    const rect = menuRef.current.getBoundingClientRect();
    let nextX = menu.rawX;
    if (nextX + rect.width > window.innerWidth - margin) {
      nextX = Math.max(margin, window.innerWidth - rect.width - margin);
    }
    nextX = Math.max(margin, nextX);

    let nextY = menu.rawY;
    if (nextY + rect.height > window.innerHeight - margin) {
      const flipped = menu.rawY - rect.height;
      nextY =
        flipped >= margin
          ? flipped
          : Math.max(margin, window.innerHeight - rect.height - margin);
    }
    nextY = Math.max(margin, nextY);

    if (Math.abs(nextX - menu.x) > 1 || Math.abs(nextY - menu.y) > 1) {
      setMenu((curr) => (curr ? { ...curr, x: nextX, y: nextY } : null));
    }
  }, [menu?.torrent.hash, menu?.rawX, menu?.rawY]);

  // Global outside pointerdown, scroll, resize, and Escape handlers to close menu reliably
  useEffect(() => {
    if (!menu) return;
    const onPointerDown = (ev: PointerEvent) => {
      if (menuRef.current && menuRef.current.contains(ev.target as Node)) return;
      setMenu(null);
    };
    const onScroll = (ev: Event) => {
      if (menuRef.current && ev.target instanceof Node && menuRef.current.contains(ev.target)) {
        return;
      }
      setMenu(null);
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setMenu(null);
    };
    const onResize = () => setMenu(null);

    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onResize);
    };
  }, [menu !== null]);

  return (
    <div
      className="flex-1 flex flex-col min-h-0"
      onClick={() => menu && setMenu(null)}
    >
      {/* Editorial Header Row — intentionally omits '#' and '名称' header labels matching Reference A */}
      <div className="page-shell shrink-0">
        <div className="h-10 border-b border-[var(--color-border)] flex items-center text-[14px] xl:text-[15px] select-none">
          <div className={tablet ? 'w-11 shrink-0' : 'w-14 shrink-0'} />
          <div className="flex-1 min-w-0 pr-4" />
          {!tablet && (
            <div className="w-[144px] xl:w-[172px] shrink-0">
              {renderSortLabel('size', '大小')}
            </div>
          )}
          <div className={tablet ? 'w-[184px] pr-4 shrink-0' : 'w-[240px] xl:w-[290px] pr-6 shrink-0'}>
            {renderSortLabel('state', '状态')}
          </div>
          <div className={tablet ? 'w-[144px] shrink-0' : 'w-[184px] xl:w-[216px] shrink-0'}>
            {renderSortLabel('dlspeed', '传输速度')}
          </div>
          <div className="w-12 shrink-0" />
        </div>
      </div>

      {/* Virtualized Editorial Rows */}
      <div
        ref={scrollParentRef ? listWrapRef : localScrollRef}
        className={scrollParentRef ? 'w-full' : 'flex-1 overflow-y-auto min-h-[280px]'}
      >
        <div className="page-shell">
          {torrents.length === 0 ? (
            <div className="py-20 text-center text-[15px] text-[var(--color-text-secondary)]">
              当前筛选条件下没有匹配的传输任务
            </div>
          ) : (
            <div
              className="relative w-full"
              style={{ height: `${virtualizer.getTotalSize()}px` }}
            >
              {virtualizer.getVirtualItems().map((vRow) => {
                const t = torrents[vRow.index];
                const parsed = parseTorrentName(t.name, smartNameParsing);
                const meta = getStateMeta(t.state);
                const isSelected = selectedHashes.has(t.hash);
                const isHovered = hoveredHash === t.hash;
                const showCheckbox = batchMode || isHovered || isSelected;
                const isDownloading = meta.kind === 'downloading';
                const isChecking = meta.kind === 'checking';
                const isError = meta.kind === 'error';
                const subtitle =
                  parsed.title === t.name
                    ? `${t.category || '未分类'} · ${extractHost(t.tracker)}`
                    : t.name;

                const indexStr = String(vRow.index + 1).padStart(2, '0');

                return (
                  <div
                    key={t.hash}
                    style={{
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      width: '100%',
                      height: `${vRow.size}px`,
                      transform: `translateY(${vRow.start - virtualizer.options.scrollMargin}px)`,
                    }}
                    onMouseEnter={() => setHoveredHash(t.hash)}
                    onMouseLeave={() => setHoveredHash((h) => (h === t.hash ? null : h))}
                    onDoubleClick={() => onOpenDetail(t.hash)}
                    onContextMenu={(e) => openMenuFor(e, t)}
                    className={`relative flex items-center border-b border-[var(--color-border-subtle)] transition-colors duration-100 ${
                      isSelected
                        ? 'bg-[var(--color-surface-selected)]'
                        : 'hover:bg-[var(--color-surface-hover)]'
                    }`}
                  >
                    {isSelected && (
                      <span
                        className="absolute left-0 top-0 bottom-0 w-[3px] bg-[var(--color-accent)]"
                        aria-hidden="true"
                      />
                    )}

                    {/* Col 1: Editorial Sequence Index (swaps to Checkbox on hover / batch mode) */}
                    <div
                      className={`${
                        tablet ? 'w-11' : 'w-14'
                      } shrink-0 flex items-center justify-start`}
                    >
                      {showCheckbox ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleSelect(t.hash, hashPool, e.shiftKey);
                          }}
                          aria-label={isSelected ? `取消选择 ${parsed.title}` : `选择 ${parsed.title}`}
                          aria-pressed={isSelected}
                          className={`w-5 h-5 border flex items-center justify-center cursor-pointer transition-colors ${
                            isSelected
                              ? 'bg-[var(--color-cta-bg)] border-[var(--color-cta-bg)] text-[var(--color-cta-text)]'
                              : 'border-[var(--color-border-strong)] bg-[var(--color-background)]'
                          }`}
                        >
                          {isSelected && <IconCheck size={12} />}
                        </button>
                      ) : (
                        <span
                          data-role="seq-index"
                          className="type-index-desktop text-[var(--color-text-tertiary)]"
                        >
                          {indexStr}
                        </span>
                      )}
                    </div>

                    {/* Col 2: Double-Deck Editorial Title + Muted Raw Filename */}
                    <div
                      className="flex-1 min-w-0 pr-5 cursor-pointer"
                      onClick={() => onOpenDetail(t.hash)}
                    >
                      <TorrentTitleV3
                        parsed={parsed}
                        size={tablet ? 'tablet' : 'desktop'}
                        className="truncate"
                      />
                      {showRawFilename && (
                        <div
                          data-role="raw-filename"
                          className="type-raw-desktop truncate mt-0.5"
                          title={t.name}
                        >
                          {tablet ? `${formatBytes(t.size)} · ${subtitle}` : subtitle}
                        </div>
                      )}
                    </div>

                    {/* Col 3: Size */}
                    {!tablet && (
                      <div className="w-[144px] xl:w-[172px] shrink-0 text-[var(--color-text-primary)] whitespace-nowrap">
                        <ByteValue bytes={t.size} className="type-data-desktop" />
                      </div>
                    )}

                    {/* Col 4: Status & Minimal Progress Bar (Downloading / Checking ONLY) */}
                    <div
                      className={`${
                        tablet ? 'w-[184px] pr-4' : 'w-[240px] xl:w-[290px] pr-6'
                      } shrink-0`}
                    >
                      {isDownloading ? (
                        <div className="space-y-1.5">
                          <div
                            data-role="status"
                            className="type-status-desktop text-[var(--color-text-primary)] leading-none"
                          >
                            {meta.label}
                          </div>
                          <div className="flex items-center gap-3">
                            <div className="flex-1 h-[4px] bg-[var(--color-progress-track)] overflow-hidden">
                              <div
                                className="h-full bg-[var(--color-accent)] transition-[width] duration-150"
                                style={{ width: `${Math.min(100, t.progress * 100)}%` }}
                              />
                            </div>
                            <span
                              data-role="percent"
                              className="type-percent-desktop text-[var(--color-text-primary)] w-14 text-right shrink-0"
                            >
                              {formatPercent(t.progress)}
                            </span>
                          </div>
                        </div>
                      ) : isChecking ? (
                        <div className="space-y-1.5">
                          <div className="type-status-desktop text-[var(--color-text-secondary)] leading-none">
                            {meta.label}
                          </div>
                          <div className="flex items-center gap-3">
                            <div className="flex-1 h-[4px] bg-[var(--color-progress-track)] overflow-hidden">
                              <div
                                className="h-full bg-[var(--color-text-primary)]"
                                style={{ width: `${Math.min(100, t.progress * 100)}%` }}
                              />
                            </div>
                            <span className="type-percent-desktop text-[var(--color-text-secondary)] w-14 text-right shrink-0">
                              {formatPercent(t.progress)}
                            </span>
                          </div>
                        </div>
                      ) : isError ? (
                        <button
                          type="button"
                          onClick={() => onOpenDetail(t.hash)}
                          className="inline-flex items-center gap-1.5 type-status-desktop text-[var(--color-accent-text)] font-semibold hover:underline cursor-pointer"
                          title={t.error_msg || '点击查看异常详情'}
                        >
                          <IconWarningTriangle size={14} className="text-[var(--color-accent)]" />
                          <span>{meta.label}</span>
                        </button>
                      ) : (
                        <span
                          data-role="status"
                          className={`type-status-desktop ${
                            meta.kind === 'stopped' || meta.kind === 'queued'
                              ? 'text-[var(--color-text-tertiary)]'
                              : 'text-[var(--color-text-primary)]'
                          }`}
                        >
                          {meta.label}
                        </span>
                      )}
                    </div>

                    {/* Col 5: Primary Transfer Speed */}
                    <div
                      className={`${
                        tablet ? 'w-[144px]' : 'w-[184px] xl:w-[216px]'
                      } shrink-0 whitespace-nowrap`}
                    >
                      {t.dlspeed > 0 ? (
                        <span className="inline-flex items-center gap-1.5 text-[var(--color-text-primary)]">
                          <IconArrowDown size={15} className="text-[var(--color-accent)]" />
                          <SpeedValue bytesPerSec={t.dlspeed} className="type-data-desktop" />
                        </span>
                      ) : t.upspeed > 0 ? (
                        <span className="inline-flex items-center gap-1.5 text-[var(--color-text-primary)]">
                          <IconArrowUp size={15} className="text-[var(--color-text-primary)]" />
                          <SpeedValue bytesPerSec={t.upspeed} className="type-data-desktop" />
                        </span>
                      ) : (
                        <span className="type-status-desktop text-[var(--color-text-tertiary)] text-[14px]">
                          {meta.idleSpeedText}
                        </span>
                      )}
                    </div>

                    {/* Col 6: More Actions */}
                    <div className="w-12 shrink-0 flex justify-end">
                      <button
                        type="button"
                        onClick={(e) => openMenuFor(e, t)}
                        aria-label={`更多操作：${parsed.title}`}
                        className="w-10 h-10 flex items-center justify-center text-[var(--color-text-primary)] hover:bg-[var(--color-surface-selected)] cursor-pointer transition-colors"
                      >
                        <IconMore size={20} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Crisp Swiss Context Menu */}
      {menu && (
        <div
          ref={menuRef}
          className="fixed z-50 w-52 max-h-[calc(100dvh-24px)] overflow-y-auto bg-[var(--color-surface)] border border-[var(--color-border-strong)] py-1.5 text-[14px]"
          style={{ left: menu.x, top: menu.y }}
          role="menu"
          onClick={(e) => e.stopPropagation()}
        >
          {[
            { label: '查看详情', run: () => onOpenDetail(menu.torrent.hash) },
            { label: '启动', run: () => onAction('start', [menu.torrent.hash]) },
            { label: '停止', run: () => onAction('stop', [menu.torrent.hash]) },
            { label: '强制继续', run: () => onAction('force', [menu.torrent.hash]) },
            { label: '重新校验', run: () => onAction('recheck', [menu.torrent.hash]) },
            { label: '重新汇报', run: () => onAction('reannounce', [menu.torrent.hash]) },
          ].map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() => {
                item.run();
                setMenu(null);
              }}
              className="w-full h-9 px-4 text-left text-[var(--color-text-primary)] hover:bg-[var(--color-surface-hover)] cursor-pointer"
            >
              {item.label}
            </button>
          ))}
          <div className="my-1 border-t border-[var(--color-border-subtle)]" />
          {[
            { label: '修改分类与标签', run: () => onOpenCategoryEdit(menu.torrent) },
            { label: '移动保存路径', run: () => onOpenMove(menu.torrent) },
            { label: '重命名', run: () => onOpenRename(menu.torrent) },
            { label: '复制原始名称', run: () => onCopyText(menu.torrent.name, '已复制原始名称') },
            { label: '复制 InfoHash', run: () => onCopyText(menu.torrent.infohash_v1, '已复制 InfoHash') },
            {
              label: '复制磁力链接',
              run: () =>
                onCopyText(
                  `magnet:?xt=urn:btih:${menu.torrent.infohash_v1}&dn=${encodeURIComponent(menu.torrent.name)}`,
                  '已复制磁力链接',
                ),
            },
            {
              label: '导出 .torrent',
              run: () => {
                const a = document.createElement('a');
                a.href = `./api/v2/torrents/export?hash=${encodeURIComponent(menu.torrent.hash)}`;
                a.download = `${menu.torrent.name}.torrent`;
                a.click();
              },
            },
          ].map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() => {
                item.run();
                setMenu(null);
              }}
              className="w-full h-9 px-4 text-left text-[var(--color-text-primary)] hover:bg-[var(--color-surface-hover)] cursor-pointer"
            >
              {item.label}
            </button>
          ))}
          <div className="my-1 border-t border-[var(--color-border-subtle)]" />
          <button
            type="button"
            onClick={() => {
              onAction('delete', [menu.torrent.hash]);
              setMenu(null);
            }}
            className="w-full h-9 px-4 text-left text-[var(--color-accent-text)] font-semibold hover:bg-[var(--color-accent)] hover:text-white cursor-pointer"
          >
            删除任务…
          </button>
        </div>
      )}
    </div>
  );
};
