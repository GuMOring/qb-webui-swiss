import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import type { InspectorTab, MobileTab, TorrentInfo } from '../../types/qbt';
import { useQbtStore, useWaveformStore } from '../../stores/useQbtStore';
import { parseTorrentName } from '../../utils/parseTorrentName';
import {
  extractHost,
  formatClockTime,
  formatPercent,
  getStateMeta,
  splitSpeed,
} from '../../utils/format';
import { TransferWaveform } from '../../components/waveform/TransferWaveform';
import { FilterDrawer } from '../components/FilterDrawer';
import { TorrentTitleV3 } from '../components/TorrentTitleV3';
import { ByteValue, SpeedValue } from '../components/NumericValue';
import { SettingsViewV3 } from '../shared/SettingsViewV3';
import { DeleteModalV3 } from '../shared/ModalsV3';
import { MobileDetailV3 } from './MobileDetailV3';
import { MobileAddV3 } from './MobileAddV3';
import { MobileBottomSheetV3 } from './MobileBottomSheetV3';
import {
  MobileLogsV3,
  MobileMoreV3,
  MobileRssV3,
  MobileSearchV3,
} from './MobileMoreAndSubViewsV3';
import {
  BrandLogo,
  IconArrowDown,
  IconArrowUp,
  IconCheck,
  IconClose,
  IconDiagonalDownRight,
  IconDiagonalUpRight,
  IconMore,
  IconPlus,
  IconRefresh,
  IconRss,
  IconSearch,
  IconSlidersHorizontal,
  IconTransferArrows,
  IconWarningTriangle,
} from '../../components/ui/Icons';

export type MobileOverlayV3 =
  | { kind: 'none' }
  | { kind: 'detail'; hash: string; tab?: InspectorTab }
  | { kind: 'add' }
  | { kind: 'settings' }
  | { kind: 'logs' };

interface MobileShellV3Props {
  activeTab: MobileTab;
  onChangeTab: (tab: MobileTab) => void;
  overlay: MobileOverlayV3;
  onChangeOverlay: (next: MobileOverlayV3) => void;
  filteredTorrents: TorrentInfo[];
  onLogout: () => void;
  sheetHash: string | null;
  onChangeSheetHash: (hash: string | null) => void;
  initialScrollTop?: number;
}

export const MobileShellV3: React.FC<MobileShellV3Props> = ({
  activeTab,
  onChangeTab,
  overlay,
  onChangeOverlay,
  filteredTorrents,
  onLogout,
  sheetHash,
  onChangeSheetHash,
  initialScrollTop,
}) => {
  const mainScrollRef = useRef<HTMLDivElement | null>(null);
  const listWrapRef = useRef<HTMLDivElement | null>(null);
  const savedScrollTopRef = useRef<number>(0);
  const longPressTimerRef = useRef<number | null>(null);
  const pressOriginRef = useRef<{ x: number; y: number } | null>(null);
  const longPressTriggeredRef = useRef(false);

  const [viewportW, setViewportW] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 390,
  );
  const [scrollMargin, setScrollMargin] = useState(0);
  const [batchCategoryOpen, setBatchCategoryOpen] = useState(false);
  const [batchDeleteConfirm, setBatchDeleteConfirm] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const dataMode = useQbtStore((s) => s.dataMode);
  const torrents = useQbtStore((s) => s.torrents);
  const categories = useQbtStore((s) => s.categories);
  const tags = useQbtStore((s) => s.tags);
  const serverState = useQbtStore((s) => s.serverState);
  const prefs = useQbtStore((s) => s.prefs);
  const prefsLoading = useQbtStore((s) => s.prefsLoading);
  const prefsError = useQbtStore((s) => s.prefsError);
  const appearance = useQbtStore((s) => s.appearance);
  const syncError = useQbtStore((s) => s.syncError);
  const lastSyncedAt = useQbtStore((s) => s.lastSyncedAt);
  const statusFilter = useQbtStore((s) => s.statusFilter);
  const categoryFilter = useQbtStore((s) => s.categoryFilter);
  const tagFilter = useQbtStore((s) => s.tagFilter);
  const trackerFilter = useQbtStore((s) => s.trackerFilter);
  const activityFilter = useQbtStore((s) => s.activityFilter);
  const savePathFilter = useQbtStore((s) => s.savePathFilter);
  const searchQuery = useQbtStore((s) => s.searchQuery);
  const sortKey = useQbtStore((s) => s.sortKey);
  const viewMode = useQbtStore((s) => s.viewMode);
  const selectedHashes = useQbtStore((s) => s.selectedHashes);
  const batchMode = useQbtStore((s) => s.batchMode);
  const filterDrawerOpen = useQbtStore((s) => s.filterDrawerOpen);

  const setAppearance = useQbtStore((s) => s.setAppearance);
  const setThemePref = useQbtStore((s) => s.setThemePref);
  const setStatusFilter = useQbtStore((s) => s.setStatusFilter);
  const setCategoryFilter = useQbtStore((s) => s.setCategoryFilter);
  const setTagFilter = useQbtStore((s) => s.setTagFilter);
  const setTrackerFilter = useQbtStore((s) => s.setTrackerFilter);
  const setActivityFilter = useQbtStore((s) => s.setActivityFilter);
  const setSavePathFilter = useQbtStore((s) => s.setSavePathFilter);
  const setSearchQuery = useQbtStore((s) => s.setSearchQuery);
  const clearFilters = useQbtStore((s) => s.clearFilters);
  const setSort = useQbtStore((s) => s.setSort);
  const setViewMode = useQbtStore((s) => s.setViewMode);
  const toggleSelect = useQbtStore((s) => s.toggleSelect);
  const selectAll = useQbtStore((s) => s.selectAll);
  const enterBatchMode = useQbtStore((s) => s.enterBatchMode);
  const exitBatchMode = useQbtStore((s) => s.exitBatchMode);
  const setFilterDrawerOpen = useQbtStore((s) => s.setFilterDrawerOpen);
  const syncLive = useQbtStore((s) => s.syncLive);
  const fetchLivePreferences = useQbtStore((s) => s.fetchLivePreferences);
  const runTorrentAction = useQbtStore((s) => s.runTorrentAction);
  const updateCategory = useQbtStore((s) => s.updateCategory);
  const updateSpeedLimits = useQbtStore((s) => s.updateSpeedLimits);
  const addTorrent = useQbtStore((s) => s.addTorrent);
  const savePrefs = useQbtStore((s) => s.savePrefs);
  const toggleAltSpeed = useQbtStore((s) => s.toggleAltSpeed);

  const waveSource = useWaveformStore((s) => s.source);
  const setWaveSource = useWaveformStore((s) => s.setSource);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((curr) => (curr === msg ? null : curr)), 2600);
  };

  useEffect(() => {
    const onResize = () => setViewportW(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Measure list offset inside unified scroll container for TanStack Virtual
  useEffect(() => {
    if (activeTab !== 'torrents' || overlay.kind !== 'none') return;
    const measureOffset = () => {
      const parent = mainScrollRef.current;
      const list = listWrapRef.current;
      if (!parent || !list) return;
      const pRect = parent.getBoundingClientRect();
      const lRect = list.getBoundingClientRect();
      setScrollMargin(Math.max(0, Math.round(lRect.top - pRect.top + parent.scrollTop)));
    };
    measureOffset();
    const ro = new ResizeObserver(measureOffset);
    if (mainScrollRef.current) ro.observe(mainScrollRef.current);
    return () => ro.disconnect();
  }, [activeTab, overlay.kind, viewportW, appearance.showWaveform, batchMode, syncError]);

  // Restore saved scroll position when returning from full-screen Detail / Add / Settings
  useEffect(() => {
    if (overlay.kind === 'none' && activeTab === 'torrents' && mainScrollRef.current) {
      const target =
        initialScrollTop !== undefined && initialScrollTop > 0 && savedScrollTopRef.current === 0
          ? initialScrollTop
          : savedScrollTopRef.current;
      if (target > 0) {
        requestAnimationFrame(() => {
          if (mainScrollRef.current) mainScrollRef.current.scrollTop = target;
        });
      }
    }
  }, [overlay.kind, activeTab, initialScrollTop]);

  // BUG-P0-05: Never fall back to torrents[0]! Auto-close detail overlay if target torrent was removed.
  const detailTarget =
    overlay.kind === 'detail'
      ? torrents.find((t) => t.hash === overlay.hash) ?? null
      : null;

  useEffect(() => {
    if (overlay.kind === 'detail' && !detailTarget && (dataMode === 'mock' || lastSyncedAt > 0)) {
      onChangeSheetHash(null);
      onChangeOverlay({ kind: 'none' });
      showToast('该任务已不存在或已被移除');
    }
  }, [overlay.kind, detailTarget, dataMode, lastSyncedAt, onChangeOverlay, onChangeSheetHash]);

  // Defense-in-depth: batch actions ONLY operate on currently visible filtered torrents
  const visibleHashSet = useMemo(
    () => new Set(filteredTorrents.map((t) => t.hash)),
    [filteredTorrents],
  );
  const visibleSelectedHashes = useMemo(
    () => Array.from(selectedHashes).filter((h) => visibleHashSet.has(h)),
    [selectedHashes, visibleHashSet],
  );
  const visibleSelectedTorrents = useMemo(
    () => filteredTorrents.filter((t) => selectedHashes.has(t.hash)),
    [filteredTorrents, selectedHashes],
  );

  const isSmall = viewportW <= 345;
  const waveHeight = viewportW <= 345 ? 54 : viewportW <= 395 ? 66 : 74;
  const padX = isSmall ? 'px-3' : 'px-4';

  const activeExtraFilterCount = useMemo(() => {
    let n = 0;
    if (categoryFilter) n++;
    if (tagFilter) n++;
    if (trackerFilter) n++;
    if (activityFilter !== 'all') n++;
    if (savePathFilter.trim()) n++;
    return n;
  }, [categoryFilter, tagFilter, trackerFilter, activityFilter, savePathFilter]);

  const virtualizer = useVirtualizer({
    count: filteredTorrents.length,
    getScrollElement: () => mainScrollRef.current,
    scrollMargin,
    estimateSize: (index) => {
      const item = filteredTorrents[index];
      if (!item) return 100;
      const k = getStateMeta(item.state).kind;
      return k === 'downloading' || k === 'checking' ? 110 : 96;
    },
    overscan: 6,
  });

  const dl = splitSpeed(serverState.dl_info_speed);
  const up = splitSpeed(serverState.up_info_speed);

  const openDetailPreservingScroll = (hash: string, tab?: InspectorTab) => {
    if (mainScrollRef.current) {
      savedScrollTopRef.current = mainScrollRef.current.scrollTop;
    }
    onChangeOverlay({ kind: 'detail', hash, tab });
  };

  const sheetTorrent = sheetHash ? torrents.find((t) => t.hash === sheetHash) ?? null : null;

  const cancelLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    pressOriginRef.current = null;
  };

  // Top-level Toast rendered above EVERY screen & overlay (fixes BUG-P0-13 swallowed toasts)
  const toastNode = toast ? (
    <div
      role="status"
      className="fixed bottom-20 left-4 right-4 z-[60] min-h-[44px] px-4 py-2 bg-[var(--color-cta-bg)] text-[var(--color-cta-text)] border border-[var(--color-border-strong)] flex items-center justify-center text-[13.5px] font-semibold"
    >
      {toast}
    </div>
  ) : null;

  // Full-screen independent overlays (Detail, Add, Settings, Logs)
  let screenContent: React.ReactNode;

  if (overlay.kind === 'detail') {
    if (!detailTarget) {
      screenContent = (
        <div className="h-dvh-app w-full flex items-center justify-center bg-[var(--color-background)] text-[var(--color-text-secondary)] text-[14px]">
          正在加载任务详情…
        </div>
      );
    } else {
      const detailSheetTorrent = sheetHash
        ? torrents.find((t) => t.hash === sheetHash) ?? null
        : null;
      screenContent = (
        <>
          <MobileDetailV3
            torrent={detailTarget}
            smartNameParsing={appearance.smartNameParsing}
            initialTab={overlay.tab}
            onBack={() => onChangeOverlay({ kind: 'none' })}
            onOpenSheet={() => onChangeSheetHash(detailTarget.hash)}
            onAction={async (act, hashes) => {
              try {
                await runTorrentAction(act, hashes);
                if (act === 'delete') onChangeOverlay({ kind: 'none' });
                showToast(act === 'delete' ? '已移除任务' : '已执行操作');
              } catch (e) {
                showToast(`操作失败：${e instanceof Error ? e.message : '请求异常'}`);
              }
            }}
            onUpdateSpeedLimits={updateSpeedLimits}
            onNotify={showToast}
          />
          {detailSheetTorrent && (
            <MobileBottomSheetV3
              torrent={detailSheetTorrent}
              categories={categories}
              smartNameParsing={appearance.smartNameParsing}
              onClose={() => onChangeSheetHash(null)}
              onOpenDetail={() => {}}
              onAction={async (act, hashes, deleteFiles) => {
                try {
                  await runTorrentAction(act, hashes, deleteFiles);
                  if (act === 'delete') onChangeOverlay({ kind: 'none' });
                  showToast(
                    act === 'delete'
                      ? deleteFiles
                        ? '已删除任务及磁盘文件'
                        : '已移除任务'
                      : '已执行操作',
                  );
                } catch (e) {
                  showToast(`操作失败：${e instanceof Error ? e.message : '请求异常'}`);
                }
              }}
              onSetCategory={async (cat) => {
                try {
                  await updateCategory([detailSheetTorrent.hash], cat);
                  showToast(`已设置分类：${cat || '无'}`);
                } catch (e) {
                  showToast(`修改分类失败：${e instanceof Error ? e.message : '请求异常'}`);
                }
              }}
              onCopy={(text, label) => {
                navigator.clipboard?.writeText(text).catch(() => {});
                showToast(label);
              }}
            />
          )}
        </>
      );
    }
  } else if (overlay.kind === 'add') {
    screenContent = (
      <MobileAddV3
        categories={categories}
        defaultSavePath={prefs?.save_path ?? ''}
        isLiveMode={dataMode === 'live'}
        onBack={() => onChangeOverlay({ kind: 'none' })}
        onSubmit={async (payload) => {
          try {
            await addTorrent(payload);
            onChangeOverlay({ kind: 'none' });
            showToast('已添加种子任务');
          } catch (e) {
            showToast(`添加失败：${e instanceof Error ? e.message : '请求异常'}`);
            throw e;
          }
        }}
      />
    );
  } else if (overlay.kind === 'settings') {
    screenContent = (
      <SettingsViewV3
        prefs={prefs}
        prefsLoading={prefsLoading}
        prefsError={prefsError}
        onRetryLoadPrefs={() => {
          void fetchLivePreferences();
        }}
        appearance={appearance}
        onSavePrefs={async (next) => {
          try {
            await savePrefs(next);
            showToast('偏好设置已保存');
          } catch (e) {
            showToast(`保存失败：${e instanceof Error ? e.message : '请求异常'}`);
            throw e;
          }
        }}
        onUpdateAppearance={setAppearance}
        onOpenLogs={() => onChangeOverlay({ kind: 'logs' })}
        onLogout={onLogout}
        mobile
        onMobileBack={() => onChangeOverlay({ kind: 'none' })}
      />
    );
  } else if (overlay.kind === 'logs') {
    screenContent = <MobileLogsV3 onBack={() => onChangeOverlay({ kind: 'none' })} />;
  } else {
    screenContent = (
      <div className="h-dvh-app w-full flex flex-col bg-[var(--color-background)] text-[var(--color-text-primary)] overflow-hidden">
        {/* 1. Reference-B Mobile Header */}
        <header className="safe-top shrink-0 bg-[var(--color-background)] select-none">
          <div className={padX}>
            {batchMode ? (
              <div className="h-14 border-b-2 border-[var(--color-border-strong)] flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={exitBatchMode}
                    aria-label="退出批量选择"
                    className="w-11 h-11 -ml-2 flex items-center justify-center cursor-pointer"
                  >
                    <IconClose size={20} />
                  </button>
                  <span className="font-display font-extrabold text-[19px] tabular-nums-strict">
                    已选 <span className="text-[var(--color-accent)]">{visibleSelectedHashes.length}</span> 项
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => selectAll(filteredTorrents.map((t) => t.hash))}
                  className="min-h-[44px] px-2 text-[14px] font-semibold text-[var(--color-text-primary)] cursor-pointer"
                >
                  全选
                </button>
              </div>
            ) : (
              <div className="h-[52px] border-b-2 border-[var(--color-border-strong)] flex items-center justify-between gap-2">
                {/* Brand */}
                <button
                  type="button"
                  onClick={() => onChangeTab('torrents')}
                  className="flex items-center gap-2.5 cursor-pointer min-w-0"
                >
                  <BrandLogo size={isSmall ? 27 : 31} />
                  <span
                    data-role="brand"
                    className={`truncate ${
                      isSmall ? 'type-brand-mobile-sm' : 'type-brand-mobile'
                    }`}
                  >
                    qBittorrent
                  </span>
                </button>

                {/* Right Search Icon + Solid Black Square '+' Button */}
                <div className="flex items-center gap-1 shrink-0 -mr-1">
                  <button
                    type="button"
                    onClick={() => onChangeTab('search')}
                    aria-label="搜索任务"
                    className="w-11 h-11 flex items-center justify-center text-[var(--color-text-primary)] cursor-pointer"
                  >
                    <IconSearch size={isSmall ? 21 : 23} />
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeOverlay({ kind: 'add' })}
                    aria-label="添加种子"
                    className="w-11 h-11 flex items-center justify-center cursor-pointer"
                  >
                    <span
                      className={`${
                        isSmall ? 'w-8 h-8' : 'w-9 h-9'
                      } bg-[var(--color-cta-bg)] text-[var(--color-cta-text)] flex items-center justify-center`}
                    >
                      <IconPlus size={isSmall ? 18 : 20} strokeWidth={2.5} />
                    </span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </header>

        {/* Live Sync Outage Banner */}
        {dataMode === 'live' && syncError && (
          <div
            role="alert"
            className={`${padX} py-2 bg-[var(--color-surface-secondary)] border-b border-[var(--color-accent)] flex items-center justify-between gap-2 text-[12.5px] shrink-0`}
          >
            <div className="min-w-0 flex items-center gap-1.5 text-[var(--color-accent-text)] font-semibold">
              <IconWarningTriangle size={13} className="text-[var(--color-accent)] shrink-0" />
              <span className="truncate">
                连接异常{lastSyncedAt > 0 ? ` · 上次同步 ${formatClockTime(lastSyncedAt)}` : ''}
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                void syncLive(false);
              }}
              className="h-7 px-2.5 border border-[var(--color-border-strong)] bg-[var(--color-surface)] text-[var(--color-text-primary)] text-[12px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
            >
              <IconRefresh size={11} />
              <span>重试</span>
            </button>
          </div>
        )}

        {/* Main Content Area */}
        {activeTab === 'torrents' ? (
          <main ref={mainScrollRef} className="flex-1 overflow-y-auto min-h-0">
            {/* 2. Reference-B Mobile Dual Transfer Metrics */}
            {!batchMode && (
              <section className={padX} aria-label="实时上传下载速度">
                <div className="grid grid-cols-2 border-b border-[var(--color-border-subtle)] py-2.5 tabular-nums-strict">
                  {/* Download Metric */}
                  <button
                    type="button"
                    onClick={() => setWaveSource(waveSource === 'dl' ? 'both' : 'dl')}
                    aria-pressed={waveSource === 'dl'}
                    className={`pr-2 border-r border-[var(--color-border)] flex items-baseline justify-center gap-1.5 cursor-pointer whitespace-nowrap transition-opacity ${
                      waveSource === 'up' ? 'opacity-45' : ''
                    }`}
                  >
                    <IconDiagonalDownRight
                      size={isSmall ? 16 : 21}
                      className="text-[var(--color-accent)] self-center shrink-0"
                    />
                    <span className="inline-flex items-baseline whitespace-nowrap">
                      <span
                        data-role="speed-hero-dl"
                        className={isSmall ? 'type-speed-hero-mobile-sm' : 'type-speed-hero-mobile'}
                      >
                        {dl.value}
                      </span>
                      <span
                        data-role="speed-unit-dl"
                        className={`ml-[0.25em] whitespace-nowrap ${
                          isSmall ? 'type-speed-unit-mobile-sm' : 'type-speed-unit-mobile'
                        }`}
                      >
                        {dl.unit}
                      </span>
                    </span>
                  </button>

                  {/* Upload Metric */}
                  <button
                    type="button"
                    onClick={() => setWaveSource(waveSource === 'up' ? 'both' : 'up')}
                    aria-pressed={waveSource === 'up'}
                    className={`pl-2 flex items-baseline justify-center gap-1.5 cursor-pointer whitespace-nowrap transition-opacity ${
                      waveSource === 'dl' ? 'opacity-45' : ''
                    }`}
                  >
                    <IconDiagonalUpRight
                      size={isSmall ? 16 : 21}
                      className="self-center shrink-0 text-[var(--color-text-primary)]"
                    />
                    <span className="inline-flex items-baseline whitespace-nowrap">
                      <span
                        data-role="speed-hero-up"
                        className={isSmall ? 'type-speed-hero-mobile-sm' : 'type-speed-hero-mobile'}
                      >
                        {up.value}
                      </span>
                      <span
                        data-role="speed-unit-up"
                        className={`ml-[0.25em] whitespace-nowrap ${
                          isSmall ? 'type-speed-unit-mobile-sm' : 'type-speed-unit-mobile'
                        }`}
                      >
                        {up.unit}
                      </span>
                    </span>
                  </button>
                </div>
              </section>
            )}

            {/* 3. Reference-B Full-Width Mobile Waveform (scrolls naturally out of viewport) */}
            {!batchMode && appearance.showWaveform && (
              <section className={`${padX} pt-2 pb-0.5`} aria-label="实时传输波形">
                <TransferWaveform height={waveHeight} variant="mobile" showTimeLabels={false} />
              </section>
            )}

            {/* 4. Reference-B Sticky Mobile Filter Navigation */}
            <div className="sticky top-0 z-20 bg-[var(--color-background)] select-none">
              <div className={padX}>
                <div className="h-[46px] border-b-2 border-[var(--color-border-strong)] flex items-end justify-between gap-2 pb-1.5">
                  <div
                    className={`flex items-end min-w-0 ${isSmall ? 'gap-3' : 'gap-5'}`}
                    role="tablist"
                  >
                    {(
                      [
                        { id: 'all', label: '全部', showCount: !isSmall },
                        { id: 'downloading', label: '下载中', showCount: false },
                        { id: 'seeding', label: '做种中', showCount: false },
                      ] as const
                    ).map((tab) => {
                      const active = statusFilter === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setStatusFilter(tab.id)}
                          className={`relative pb-1.5 whitespace-nowrap cursor-pointer ${
                            isSmall ? 'text-[14.5px]' : 'text-[17px]'
                          } ${
                            active
                              ? 'font-bold text-[var(--color-text-primary)]'
                              : 'font-medium text-[var(--color-text-primary)]/85'
                          }`}
                        >
                          <span>{tab.label}</span>
                          {tab.showCount && (
                            <span className="ml-1.5 text-[14px] font-semibold text-[var(--color-text-tertiary)] tabular-nums-strict">
                              {torrents.length}
                            </span>
                          )}
                          {active && (
                            <span
                              className="absolute bottom-0 left-0 right-0 h-[3px] bg-[var(--color-accent)]"
                              aria-hidden="true"
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    onClick={() => setFilterDrawerOpen(true)}
                    className={`min-h-[40px] inline-flex items-center gap-1.5 pb-0.5 shrink-0 cursor-pointer ${
                      isSmall ? 'text-[14.5px]' : 'text-[16.5px]'
                    } font-medium`}
                  >
                    <IconSlidersHorizontal size={isSmall ? 18 : 20} />
                    <span>筛选</span>
                    {activeExtraFilterCount > 0 && (
                      <span className="w-4 h-4 bg-[var(--color-accent)] text-white text-[10px] font-bold inline-flex items-center justify-center tabular-nums-strict">
                        {activeExtraFilterCount}
                      </span>
                    )}
                  </button>
                </div>
              </div>
            </div>

            {/* 5. Reference-B Virtualized Mobile Editorial Torrent List */}
            <div ref={listWrapRef} className="w-full">
              {filteredTorrents.length === 0 ? (
                <div className={`${padX} py-16 text-center text-[15px] text-[var(--color-text-secondary)]`}>
                  没有匹配的任务
                  {(activeExtraFilterCount > 0 || statusFilter !== 'all' || searchQuery.trim()) && (
                    <div className="mt-3">
                      <button
                        type="button"
                        onClick={clearFilters}
                        className="h-10 px-4 border border-[var(--color-border-strong)] text-[14px] font-semibold cursor-pointer"
                      >
                        重置筛选
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div
                  className="relative w-full"
                  style={{ height: `${virtualizer.getTotalSize()}px` }}
                >
                  {virtualizer.getVirtualItems().map((vRow) => {
                    const t = filteredTorrents[vRow.index];
                    const parsed = parseTorrentName(t.name, appearance.smartNameParsing);
                    const meta = getStateMeta(t.state);
                    const isDownloading = meta.kind === 'downloading';
                    const isChecking = meta.kind === 'checking';
                    const isError = meta.kind === 'error';
                    const isStopped = meta.kind === 'stopped';
                    const selected = selectedHashes.has(t.hash);
                    const subtitle =
                      parsed.title === t.name
                        ? `${t.category || '未分类'} · ${extractHost(t.tracker)}`
                        : t.name;

                    return (
                      <div
                        key={t.hash}
                        data-index={vRow.index}
                        ref={virtualizer.measureElement}
                        style={{
                          position: 'absolute',
                          top: 0,
                          left: 0,
                          width: '100%',
                          transform: `translateY(${vRow.start - virtualizer.options.scrollMargin}px)`,
                        }}
                        onPointerDown={(e) => {
                          if ((e.target as HTMLElement).closest('button')) return;
                          longPressTriggeredRef.current = false;
                          pressOriginRef.current = { x: e.clientX, y: e.clientY };
                          longPressTimerRef.current = window.setTimeout(() => {
                            longPressTriggeredRef.current = true;
                            if (batchMode) {
                              toggleSelect(t.hash);
                            } else {
                              enterBatchMode([t.hash]);
                            }
                          }, 450);
                        }}
                        onPointerMove={(e) => {
                          if (!pressOriginRef.current) return;
                          const dx = Math.abs(e.clientX - pressOriginRef.current.x);
                          const dy = Math.abs(e.clientY - pressOriginRef.current.y);
                          if (dx > 8 || dy > 8) cancelLongPress();
                        }}
                        onPointerUp={cancelLongPress}
                        onPointerCancel={cancelLongPress}
                        onClick={() => {
                          if (longPressTriggeredRef.current) {
                            longPressTriggeredRef.current = false;
                            return;
                          }
                          if (batchMode) {
                            toggleSelect(t.hash);
                          } else {
                            openDetailPreservingScroll(t.hash);
                          }
                        }}
                        className={`relative ${padX} select-none cursor-pointer transition-colors ${
                          selected
                            ? 'bg-[var(--color-surface-selected)]'
                            : 'active:bg-[var(--color-surface-hover)]'
                        }`}
                      >
                        {selected && (
                          <span
                            className="absolute left-0 top-0 bottom-0 w-[3px] bg-[var(--color-accent)]"
                            aria-hidden="true"
                          />
                        )}
                        <div className="py-2.5 border-b border-[var(--color-border-subtle)] flex items-start gap-2.5">
                          {/* Batch Mode Checkbox */}
                          {batchMode && (
                            <div className="pt-1 shrink-0">
                              <span
                                className={`w-5 h-5 border flex items-center justify-center ${
                                  selected
                                    ? 'bg-[var(--color-cta-bg)] border-[var(--color-cta-bg)] text-[var(--color-cta-text)]'
                                    : 'border-[var(--color-border-strong)] bg-[var(--color-background)]'
                                }`}
                              >
                                {selected && <IconCheck size={12} />}
                              </span>
                            </div>
                          )}

                          <div className="flex-1 min-w-0">
                            {/* Line 1: Bold Short Title + More Button */}
                            <div className="flex items-start justify-between gap-2">
                              <TorrentTitleV3
                                parsed={parsed}
                                size={isSmall ? 'mobile-sm' : 'mobile'}
                                className="line-clamp-2"
                              />
                              {!batchMode && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onChangeSheetHash(t.hash);
                                  }}
                                  aria-label={`更多操作 ${parsed.title}`}
                                  className="w-11 h-11 -mr-2.5 -mt-2 flex items-center justify-center text-[var(--color-text-primary)] shrink-0 cursor-pointer"
                                >
                                  <IconMore size={21} />
                                </button>
                              )}
                            </div>

                            {/* Line 2: Original Raw Filename */}
                            {appearance.showRawFilename && (
                              <div
                                data-role="raw-filename"
                                className="type-raw-mobile truncate"
                              >
                                {subtitle}
                              </div>
                            )}

                            {/* Line 3: Size | Progress or Status | Primary Transfer Speed */}
                            <div className="mt-1.5 flex items-center justify-between gap-2">
                              <span className="text-[var(--color-text-primary)] whitespace-nowrap">
                                <ByteValue
                                  bytes={t.size}
                                  className={isSmall ? 'type-data-mobile-sm' : 'type-data-mobile'}
                                />
                              </span>

                              <span className="whitespace-nowrap">
                                {isDownloading || isChecking ? (
                                  <span
                                    data-role="percent"
                                    className={`${
                                      isSmall ? 'type-data-mobile-sm' : 'type-data-mobile'
                                    } text-[var(--color-text-primary)]`}
                                  >
                                    {formatPercent(t.progress)}
                                  </span>
                                ) : isError ? (
                                  <span className="inline-flex items-center gap-1 type-status-mobile text-[var(--color-accent-text)] font-semibold">
                                    <IconWarningTriangle size={13} className="text-[var(--color-accent)]" />
                                    <span>{meta.label}</span>
                                  </span>
                                ) : (
                                  <span
                                    data-role="status"
                                    className={`type-status-mobile ${
                                      isStopped
                                        ? 'text-[var(--color-text-tertiary)]'
                                        : 'text-[var(--color-text-primary)]'
                                    }`}
                                  >
                                    {meta.label}
                                  </span>
                                )}
                              </span>

                              <span className="whitespace-nowrap text-right min-w-[84px]">
                                {t.dlspeed > 0 ? (
                                  <span className="inline-flex items-center justify-end gap-1 text-[var(--color-text-primary)]">
                                    <IconArrowDown size={13} className="text-[var(--color-accent)]" />
                                    <SpeedValue
                                      bytesPerSec={t.dlspeed}
                                      className={isSmall ? 'type-data-mobile-sm' : 'type-data-mobile'}
                                    />
                                  </span>
                                ) : t.upspeed > 0 ? (
                                  <span className="inline-flex items-center justify-end gap-1 text-[var(--color-text-primary)]">
                                    <IconArrowUp size={13} />
                                    <SpeedValue
                                      bytesPerSec={t.upspeed}
                                      className={isSmall ? 'type-data-mobile-sm' : 'type-data-mobile'}
                                    />
                                  </span>
                                ) : t.state === 'stoppedUP' ? (
                                  <span className="type-status-mobile type-numeric text-[var(--color-text-tertiary)] text-[13px]">
                                    100%
                                  </span>
                                ) : t.state === 'stoppedDL' ? (
                                  <span className="type-status-mobile type-numeric text-[var(--color-text-tertiary)] text-[13px]">
                                    {formatPercent(t.progress)}
                                  </span>
                                ) : (
                                  <span className="type-status-mobile text-[var(--color-text-tertiary)] text-[13px]">
                                    {meta.idleSpeedText}
                                  </span>
                                )}
                              </span>
                            </div>

                            {/* Line 4: Crisp Vermilion Progress Bar (Downloading / Checking ONLY) */}
                            {(isDownloading || isChecking) && (
                              <div className="mt-2 h-[4px] w-full bg-[var(--color-progress-track)] overflow-hidden">
                                <div
                                  className={`h-full ${
                                    isChecking
                                      ? 'bg-[var(--color-text-primary)]'
                                      : 'bg-[var(--color-accent)]'
                                  }`}
                                  style={{ width: `${Math.min(100, t.progress * 100)}%` }}
                                />
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
              {/* Extra scroll breathing room so last task never collides with bottom nav */}
              <div className="h-4" aria-hidden="true" />
            </div>
          </main>
        ) : activeTab === 'rss' ? (
          <MobileRssV3 />
        ) : activeTab === 'search' ? (
          <MobileSearchV3
            torrents={torrents}
            smartNameParsing={appearance.smartNameParsing}
            query={searchQuery}
            onQueryChange={setSearchQuery}
            onOpenDetail={(h) => openDetailPreservingScroll(h)}
          />
        ) : (
          <MobileMoreV3
            serverState={serverState}
            themePref={appearance.themePref}
            onChangeTheme={setThemePref}
            onToggleAltSpeed={async () => {
              try {
                await toggleAltSpeed();
              } catch (e) {
                showToast(`切换限速失败：${e instanceof Error ? e.message : '请求异常'}`);
              }
            }}
            onOpenSettings={() => onChangeOverlay({ kind: 'settings' })}
            onOpenLogs={() => onChangeOverlay({ kind: 'logs' })}
            onLogout={onLogout}
          />
        )}

        {/* 6. Batch Action Bar OR Reference-B Fixed Bottom Navigation */}
        {batchMode ? (
          <div className="shrink-0 border-t-2 border-[var(--color-border-strong)] bg-[var(--color-background)] safe-bottom">
            <div className="h-[60px] grid grid-cols-4 divide-x divide-[var(--color-border-subtle)] text-[14px] font-semibold">
              <button
                type="button"
                disabled={visibleSelectedHashes.length === 0}
                onClick={async () => {
                  if (visibleSelectedHashes.length === 0) return;
                  try {
                    const count = visibleSelectedHashes.length;
                    await runTorrentAction('start', visibleSelectedHashes);
                    showToast(`已启动 ${count} 项任务`);
                    exitBatchMode();
                  } catch (e) {
                    showToast(`启动失败：${e instanceof Error ? e.message : '请求异常'}`);
                  }
                }}
                className="disabled:opacity-35 active:bg-[var(--color-surface-hover)] cursor-pointer"
              >
                启动
              </button>
              <button
                type="button"
                disabled={visibleSelectedHashes.length === 0}
                onClick={async () => {
                  if (visibleSelectedHashes.length === 0) return;
                  try {
                    const count = visibleSelectedHashes.length;
                    await runTorrentAction('stop', visibleSelectedHashes);
                    showToast(`已停止 ${count} 项任务`);
                    exitBatchMode();
                  } catch (e) {
                    showToast(`停止失败：${e instanceof Error ? e.message : '请求异常'}`);
                  }
                }}
                className="disabled:opacity-35 active:bg-[var(--color-surface-hover)] cursor-pointer"
              >
                停止
              </button>
              <button
                type="button"
                disabled={visibleSelectedHashes.length === 0}
                onClick={() => setBatchCategoryOpen(true)}
                className="disabled:opacity-35 active:bg-[var(--color-surface-hover)] cursor-pointer"
              >
                分类
              </button>
              <button
                type="button"
                disabled={visibleSelectedHashes.length === 0}
                onClick={() => setBatchDeleteConfirm(true)}
                className="text-[var(--color-accent-text)] font-bold disabled:opacity-35 active:bg-[var(--color-surface-hover)] cursor-pointer"
              >
                删除
              </button>
            </div>
          </div>
        ) : (
          <nav
            aria-label="底部导航"
            className="shrink-0 border-t-[1.5px] border-[var(--color-border-strong)] bg-[var(--color-background)] safe-bottom select-none"
          >
            <div className="h-[62px] grid grid-cols-4">
              {(
                [
                  { id: 'torrents', label: '传输', Icon: IconTransferArrows },
                  { id: 'rss', label: 'RSS', Icon: IconRss },
                  { id: 'search', label: '搜索', Icon: IconSearch },
                  { id: 'more', label: '更多', Icon: IconMore },
                ] as const
              ).map(({ id, label, Icon }) => {
                const active = activeTab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onChangeTab(id)}
                    aria-current={active ? 'page' : undefined}
                    className={`relative flex flex-col items-center justify-center gap-1 cursor-pointer ${
                      active
                        ? 'text-[var(--color-accent)] font-bold'
                        : 'text-[var(--color-text-primary)] font-medium'
                    }`}
                  >
                    <Icon size={23} strokeWidth={active ? 2.1 : 1.75} />
                    <span
                      data-role="bottom-nav"
                      className={active ? 'type-bottom-nav-active' : 'type-bottom-nav'}
                    >
                      {label}
                    </span>
                    {active && (
                      <span
                        className="absolute bottom-1 w-10 h-[3px] bg-[var(--color-accent)]"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </nav>
        )}

        {/* Mobile Filter Drawer */}
        {filterDrawerOpen && (
          <FilterDrawer
            torrents={torrents}
            matchedCount={filteredTorrents.length}
            categories={categories}
            tags={tags}
            statusFilter={statusFilter}
            categoryFilter={categoryFilter}
            tagFilter={tagFilter}
            trackerFilter={trackerFilter}
            activityFilter={activityFilter}
            savePathFilter={savePathFilter}
            sortKey={sortKey}
            viewMode={viewMode}
            onSelectStatus={setStatusFilter}
            onSelectCategory={setCategoryFilter}
            onSelectTag={setTagFilter}
            onSelectTracker={setTrackerFilter}
            onSelectActivity={setActivityFilter}
            onChangeSavePath={setSavePathFilter}
            onChangeSort={setSort}
            onChangeViewMode={setViewMode}
            onClearAll={clearFilters}
            onClose={() => setFilterDrawerOpen(false)}
            mobile
          />
        )}

        {/* Mobile Task Bottom Sheet */}
        {sheetTorrent && (
          <MobileBottomSheetV3
            torrent={sheetTorrent}
            categories={categories}
            smartNameParsing={appearance.smartNameParsing}
            onClose={() => onChangeSheetHash(null)}
            onOpenDetail={() => openDetailPreservingScroll(sheetTorrent.hash)}
            onAction={async (act, hashes, deleteFiles) => {
              try {
                await runTorrentAction(act, hashes, deleteFiles);
                showToast(
                  act === 'delete'
                    ? deleteFiles
                      ? '已删除任务及磁盘文件'
                      : '已移除任务'
                    : '已执行操作',
                );
              } catch (e) {
                showToast(`操作失败：${e instanceof Error ? e.message : '请求异常'}`);
              }
            }}
            onSetCategory={async (cat) => {
              try {
                await updateCategory([sheetTorrent.hash], cat);
                showToast(`已设置分类：${cat || '无'}`);
              } catch (e) {
                showToast(`修改分类失败：${e instanceof Error ? e.message : '请求异常'}`);
              }
            }}
            onCopy={(text, label) => {
              navigator.clipboard?.writeText(text).catch(() => {});
              showToast(label);
            }}
          />
        )}

        {/* Batch Category Sheet */}
        {batchCategoryOpen && (
          <div
            className="fixed inset-0 z-50 bg-black/50 flex flex-col justify-end"
            onClick={() => setBatchCategoryOpen(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-[var(--color-surface)] border-t-2 border-[var(--color-border-strong)] safe-bottom"
            >
              <div className="px-4 h-12 border-b border-[var(--color-border)] flex items-center justify-between">
                <span className="font-bold text-[15px]">
                  批量设置分类（{visibleSelectedHashes.length} 项）
                </span>
                <button
                  type="button"
                  onClick={() => setBatchCategoryOpen(false)}
                  className="w-10 h-10 flex items-center justify-center cursor-pointer"
                >
                  <IconClose size={16} />
                </button>
              </div>
              <div className="divide-y divide-[var(--color-border-subtle)] max-h-64 overflow-y-auto">
                {categories.map((c) => (
                  <button
                    key={c.name}
                    type="button"
                    onClick={async () => {
                      if (visibleSelectedHashes.length === 0) return;
                      try {
                        await updateCategory(visibleSelectedHashes, c.name);
                        setBatchCategoryOpen(false);
                        exitBatchMode();
                        showToast(`已将所选任务归入 ${c.name}`);
                      } catch (e) {
                        showToast(`批量改分类失败：${e instanceof Error ? e.message : '请求异常'}`);
                      }
                    }}
                    className="w-full h-12 px-4 text-left text-[15px] cursor-pointer"
                  >
                    {c.name}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Batch Delete Confirmation */}
        {batchDeleteConfirm && visibleSelectedTorrents.length > 0 && (
          <DeleteModalV3
            torrents={visibleSelectedTorrents}
            onClose={() => setBatchDeleteConfirm(false)}
            onConfirm={async (deleteFiles) => {
              try {
                await runTorrentAction(
                  'delete',
                  visibleSelectedTorrents.map((t) => t.hash),
                  deleteFiles,
                );
                setBatchDeleteConfirm(false);
                exitBatchMode();
                showToast(deleteFiles ? '已批量删除任务及磁盘文件' : '已批量移除任务');
              } catch (e) {
                showToast(`删除失败：${e instanceof Error ? e.message : '请求异常'}`);
                throw e;
              }
            }}
          />
        )}
      </div>
    );
  }

  return (
    <>
      {screenContent}
      {toastNode}
    </>
  );
};
