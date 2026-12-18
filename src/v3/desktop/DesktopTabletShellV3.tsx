import React, { useMemo, useRef, useState } from 'react';
import type { NavSection, ResolvedTheme, TorrentInfo } from '../../types/qbt';
import { useQbtStore } from '../../stores/useQbtStore';
import { formatBytes, formatClockTime } from '../../utils/format';
import { DesktopHeader } from './DesktopHeader';
import { TransferOverview } from './TransferOverview';
import { TransferNav } from './TransferNav';
import { EditorialTorrentList } from './EditorialTorrentList';
import { CompactTorrentTable } from './CompactTorrentTable';
import { DesktopDetailDrawer } from './DesktopDetailDrawer';
import { FilterDrawer } from '../components/FilterDrawer';
import { AddTorrentModalV3, DeleteModalV3 } from '../shared/ModalsV3';
import { SettingsViewV3 } from '../shared/SettingsViewV3';
import { LogsViewV3, RssViewV3, SearchViewV3 } from '../shared/SubViewsV3';
import { IconClose, IconRefresh, IconWarningTriangle } from '../../components/ui/Icons';

interface DesktopTabletShellV3Props {
  mode: 'desktop' | 'tablet';
  activeSection: NavSection;
  onSelectSection: (s: NavSection) => void;
  filteredTorrents: TorrentInfo[];
  resolvedTheme: ResolvedTheme;
  onToggleTheme: () => void;
  onLogout: () => void;
  showAddModal: boolean;
  onOpenAddModal: () => void;
  onCloseAddModal: () => void;
}

type InlineEditDialog =
  | { kind: 'rename'; torrent: TorrentInfo; value: string }
  | { kind: 'move'; torrent: TorrentInfo; value: string }
  | { kind: 'category'; torrent: TorrentInfo; category: string; tags: string }
  | null;

export const DesktopTabletShellV3: React.FC<DesktopTabletShellV3Props> = ({
  mode,
  activeSection,
  onSelectSection,
  filteredTorrents,
  resolvedTheme,
  onToggleTheme,
  onLogout,
  showAddModal,
  onOpenAddModal,
  onCloseAddModal,
}) => {
  const tablet = mode === 'tablet';
  const mainScrollRef = useRef<HTMLDivElement | null>(null);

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

  const viewMode = useQbtStore((s) => s.viewMode);
  const waveformCollapsed = useQbtStore((s) => s.waveformCollapsed);
  const statusFilter = useQbtStore((s) => s.statusFilter);
  const categoryFilter = useQbtStore((s) => s.categoryFilter);
  const tagFilter = useQbtStore((s) => s.tagFilter);
  const trackerFilter = useQbtStore((s) => s.trackerFilter);
  const activityFilter = useQbtStore((s) => s.activityFilter);
  const savePathFilter = useQbtStore((s) => s.savePathFilter);
  const searchQuery = useQbtStore((s) => s.searchQuery);
  const sortKey = useQbtStore((s) => s.sortKey);
  const sortDir = useQbtStore((s) => s.sortDir);

  const selectedHashes = useQbtStore((s) => s.selectedHashes);
  const batchMode = useQbtStore((s) => s.batchMode);
  const detailHash = useQbtStore((s) => s.detailHash);
  const detailTab = useQbtStore((s) => s.detailTab);
  const detailExpandedFull = useQbtStore((s) => s.detailExpandedFull);
  const filterDrawerOpen = useQbtStore((s) => s.filterDrawerOpen);

  const setAppearance = useQbtStore((s) => s.setAppearance);
  const setViewMode = useQbtStore((s) => s.setViewMode);
  const setWaveformCollapsed = useQbtStore((s) => s.setWaveformCollapsed);
  const setStatusFilter = useQbtStore((s) => s.setStatusFilter);
  const setCategoryFilter = useQbtStore((s) => s.setCategoryFilter);
  const setTagFilter = useQbtStore((s) => s.setTagFilter);
  const setTrackerFilter = useQbtStore((s) => s.setTrackerFilter);
  const setActivityFilter = useQbtStore((s) => s.setActivityFilter);
  const setSavePathFilter = useQbtStore((s) => s.setSavePathFilter);
  const setSearchQuery = useQbtStore((s) => s.setSearchQuery);
  const clearFilters = useQbtStore((s) => s.clearFilters);
  const setSort = useQbtStore((s) => s.setSort);

  const toggleSelect = useQbtStore((s) => s.toggleSelect);
  const selectAll = useQbtStore((s) => s.selectAll);
  const clearSelection = useQbtStore((s) => s.clearSelection);
  const exitBatchMode = useQbtStore((s) => s.exitBatchMode);

  const openDetail = useQbtStore((s) => s.openDetail);
  const closeDetail = useQbtStore((s) => s.closeDetail);
  const setDetailTab = useQbtStore((s) => s.setDetailTab);
  const setDetailExpandedFull = useQbtStore((s) => s.setDetailExpandedFull);
  const setFilterDrawerOpen = useQbtStore((s) => s.setFilterDrawerOpen);

  const syncLive = useQbtStore((s) => s.syncLive);
  const fetchLivePreferences = useQbtStore((s) => s.fetchLivePreferences);
  const runTorrentAction = useQbtStore((s) => s.runTorrentAction);
  const updateCategory = useQbtStore((s) => s.updateCategory);
  const updateTags = useQbtStore((s) => s.updateTags);
  const renameTorrent = useQbtStore((s) => s.renameTorrent);
  const moveLocation = useQbtStore((s) => s.moveLocation);
  const updateSpeedLimits = useQbtStore((s) => s.updateSpeedLimits);
  const addTorrent = useQbtStore((s) => s.addTorrent);
  const savePrefs = useQbtStore((s) => s.savePrefs);

  const [searchOpen, setSearchOpen] = useState(false);
  const [deleteTargetHashes, setDeleteTargetHashes] = useState<string[] | null>(null);
  const [editDialog, setEditDialog] = useState<InlineEditDialog>(null);
  const [editSubmitting, setEditSubmitting] = useState(false);
  const editSubmittingRef = useRef(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 2600);
  };

  // Defense-in-depth: batch actions ONLY operate on currently visible filtered torrents
  const visibleHashSet = useMemo(
    () => new Set(filteredTorrents.map((t) => t.hash)),
    [filteredTorrents],
  );
  const visibleSelectedHashes = useMemo(
    () => Array.from(selectedHashes).filter((h) => visibleHashSet.has(h)),
    [selectedHashes, visibleHashSet],
  );

  const activeExtraFilterCount = useMemo(() => {
    let n = 0;
    if (categoryFilter) n++;
    if (tagFilter) n++;
    if (trackerFilter) n++;
    if (activityFilter !== 'all') n++;
    if (savePathFilter.trim()) n++;
    return n;
  }, [categoryFilter, tagFilter, trackerFilter, activityFilter, savePathFilter]);

  const detailTorrent = useMemo(
    () => (detailHash ? torrents.find((t) => t.hash === detailHash) ?? null : null),
    [detailHash, torrents],
  );

  const deleteTargets = useMemo(
    () =>
      deleteTargetHashes
        ? torrents.filter((t) => deleteTargetHashes.includes(t.hash))
        : null,
    [deleteTargetHashes, torrents],
  );

  const handleAction = async (
    action: 'start' | 'stop' | 'force' | 'recheck' | 'reannounce' | 'delete',
    hashes: string[],
  ) => {
    if (hashes.length === 0) return;
    if (action === 'delete') {
      setDeleteTargetHashes(hashes);
      return;
    }
    try {
      await runTorrentAction(action, hashes);
      const labelMap: Record<string, string> = {
        start: '已启动任务',
        stop: '已停止任务',
        force: '已强制继续',
        recheck: '已开始重新校验',
        reannounce: '已向 Tracker 重新汇报',
      };
      showToast(`${labelMap[action]}（${hashes.length} 项）`);
    } catch (e) {
      showToast(`操作失败：${e instanceof Error ? e.message : '请求异常'}`);
    }
  };

  const handleCopyText = (text: string, label: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    showToast(label);
  };

  const connLabel =
    dataMode === 'live' && syncError
      ? '连接异常'
      : serverState.connection_status === 'connected'
        ? '在线'
        : serverState.connection_status === 'firewalled'
          ? '防火墙受限'
          : '已断开';

  return (
    <div className="h-dvh-app w-full flex flex-col bg-[var(--color-background)] text-[var(--color-text-primary)] overflow-hidden">
      {/* 1. Reference-A Global Editorial Header */}
      <DesktopHeader
        activeSection={activeSection}
        onSelectSection={onSelectSection}
        searchOpen={searchOpen}
        searchQuery={searchQuery}
        onToggleSearch={() => setSearchOpen((v) => !v)}
        onSearchChange={setSearchQuery}
        onOpenAdd={onOpenAddModal}
        tablet={tablet}
      />

      {/* Live Sync Outage Banner (shown only on real connection errors) */}
      {dataMode === 'live' && syncError && (
        <div
          role="alert"
          className="w-full bg-[var(--color-surface-secondary)] border-b border-[var(--color-accent)] shrink-0"
        >
          <div className="page-shell py-2 flex items-center justify-between gap-4 text-[13px]">
            <div className="flex items-center gap-2 min-w-0 text-[var(--color-accent-text)] font-semibold">
              <IconWarningTriangle size={14} className="text-[var(--color-accent)] shrink-0" />
              <span className="truncate">连接异常：{syncError}</span>
              {lastSyncedAt > 0 && (
                <span className="text-[var(--color-text-tertiary)] font-normal tabular-nums-strict shrink-0">
                  · 上次同步 {formatClockTime(lastSyncedAt)}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                void syncLive(false);
              }}
              className="h-7 px-3 border border-[var(--color-border-strong)] bg-[var(--color-surface)] text-[var(--color-text-primary)] hover:bg-[var(--color-cta-bg)] hover:text-[var(--color-cta-text)] text-[12px] font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
            >
              <IconRefresh size={12} />
              <span>立即重试</span>
            </button>
          </div>
        </div>
      )}

      {/* 2–4. Main Workspace */}
      {activeSection === 'torrents' ? (
        viewMode === 'editorial' ? (
          /* Unified Scroll Container: TransferOverview scrolls naturally out of view while TransferNav stays sticky */
          <main ref={mainScrollRef} className="flex-1 overflow-y-auto min-h-0">
            <TransferOverview
              serverState={serverState}
              collapsed={waveformCollapsed}
              onToggleCollapse={() => setWaveformCollapsed(!waveformCollapsed)}
              variant={tablet ? 'tablet' : 'desktop'}
            />

            <TransferNav
              allTorrents={torrents}
              statusFilter={statusFilter}
              activeExtraFilterCount={activeExtraFilterCount}
              searchQuery={searchQuery}
              onSelectStatus={setStatusFilter}
              onOpenFilterDrawer={() => setFilterDrawerOpen(true)}
              onClearAllFilters={clearFilters}
              selectedCount={visibleSelectedHashes.length}
              batchMode={batchMode && visibleSelectedHashes.length > 0}
              onBatchAction={(act) => {
                void handleAction(act, visibleSelectedHashes);
              }}
              onSelectAll={() => selectAll(filteredTorrents.map((t) => t.hash))}
              onExitBatch={exitBatchMode}
              tablet={tablet}
            />

            <EditorialTorrentList
              torrents={filteredTorrents}
              selectedHashes={selectedHashes}
              batchMode={batchMode}
              smartNameParsing={appearance.smartNameParsing}
              showRawFilename={appearance.showRawFilename}
              sortKey={sortKey}
              sortDir={sortDir}
              onSort={setSort}
              onToggleSelect={toggleSelect}
              onOpenDetail={(h) => openDetail(h)}
              onAction={(act, hashes) => {
                void handleAction(act, hashes);
              }}
              onCopyText={handleCopyText}
              onOpenRename={(t) => setEditDialog({ kind: 'rename', torrent: t, value: t.name })}
              onOpenMove={(t) => setEditDialog({ kind: 'move', torrent: t, value: t.save_path })}
              onOpenCategoryEdit={(t) =>
                setEditDialog({
                  kind: 'category',
                  torrent: t,
                  category: t.category,
                  tags: t.tags.join(', '),
                })
              }
              scrollParentRef={mainScrollRef}
              tablet={tablet}
            />
          </main>
        ) : (
          /* Compact Pro Management View: Waveform auto-collapsed, full-height virtual table */
          <main className="flex-1 flex flex-col min-h-0 overflow-hidden">
            <TransferOverview
              serverState={serverState}
              collapsed={waveformCollapsed}
              onToggleCollapse={() => setWaveformCollapsed(!waveformCollapsed)}
              variant={tablet ? 'tablet' : 'desktop'}
            />
            <TransferNav
              allTorrents={torrents}
              statusFilter={statusFilter}
              activeExtraFilterCount={activeExtraFilterCount}
              searchQuery={searchQuery}
              onSelectStatus={setStatusFilter}
              onOpenFilterDrawer={() => setFilterDrawerOpen(true)}
              onClearAllFilters={clearFilters}
              selectedCount={visibleSelectedHashes.length}
              batchMode={batchMode && visibleSelectedHashes.length > 0}
              onBatchAction={(act) => {
                void handleAction(act, visibleSelectedHashes);
              }}
              onSelectAll={() => selectAll(filteredTorrents.map((t) => t.hash))}
              onExitBatch={exitBatchMode}
              tablet={tablet}
            />
            <CompactTorrentTable
              torrents={filteredTorrents}
              density={appearance.defaultDensity}
              selectedHashes={selectedHashes}
              sortKey={sortKey}
              sortDir={sortDir}
              onSort={setSort}
              onToggleSelect={toggleSelect}
              onSelectAll={selectAll}
              onClearSelection={clearSelection}
              onOpenDetail={(h) => openDetail(h)}
              onSwitchToEditorial={() => setViewMode('editorial')}
            />
          </main>
        )
      ) : activeSection === 'settings' ? (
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
          onOpenLogs={() => onSelectSection('logs')}
          onLogout={onLogout}
        />
      ) : activeSection === 'rss' ? (
        <RssViewV3 />
      ) : activeSection === 'search' ? (
        <SearchViewV3 />
      ) : (
        <LogsViewV3 />
      )}

      {/* 5. Reference-A Minimal Status Footer */}
      <footer className="w-full bg-[var(--color-background)] shrink-0 select-none">
        <div className="page-shell">
          <div className="h-11 border-t-2 border-[var(--color-border-strong)] flex items-center justify-between gap-4 text-[14px]">
            <div className="flex items-center gap-3 text-[var(--color-text-primary)] tabular-nums-strict min-w-0">
              <span
                className={`font-medium ${
                  dataMode === 'live' && syncError ? 'text-[var(--color-accent-text)] font-semibold' : ''
                }`}
              >
                {connLabel}
              </span>
              <span className="text-[var(--color-border)]">|</span>
              <span>可用空间 {formatBytes(serverState.free_space_on_disk)}</span>
              {dataMode === 'live' && lastSyncedAt > 0 && !tablet && (
                <>
                  <span className="text-[var(--color-border)]">|</span>
                  <span className="text-[12.5px] text-[var(--color-text-tertiary)]">
                    上次同步 {formatClockTime(lastSyncedAt)}
                  </span>
                </>
              )}
            </div>

            <div className="flex items-center gap-4 text-[13px] text-[var(--color-text-secondary)] shrink-0">
              {activeSection === 'torrents' && (
                <>
                  <button
                    type="button"
                    onClick={() => setWaveformCollapsed(!waveformCollapsed)}
                    className="hover:text-[var(--color-text-primary)] cursor-pointer transition-colors"
                  >
                    {waveformCollapsed ? '展开波形' : '收起波形'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode(viewMode === 'editorial' ? 'compact' : 'editorial')}
                    className="hover:text-[var(--color-text-primary)] cursor-pointer transition-colors"
                  >
                    {viewMode === 'editorial' ? '专业视图' : '设计视图'}
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={onToggleTheme}
                className="hover:text-[var(--color-text-primary)] cursor-pointer transition-colors"
              >
                {resolvedTheme === 'light' ? '深色模式' : '浅色模式'}
              </button>
              <button
                type="button"
                onClick={() => onSelectSection('logs')}
                className="hover:text-[var(--color-text-primary)] cursor-pointer transition-colors"
              >
                日志
              </button>
              <button
                type="button"
                onClick={onLogout}
                className="hover:text-[var(--color-accent-text)] cursor-pointer transition-colors"
              >
                退出
              </button>
            </div>
          </div>
        </div>
      </footer>

      {/* Filter Drawer */}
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
        />
      )}

      {/* Slide-Over Detail Panel */}
      {detailTorrent && (
        <DesktopDetailDrawer
          torrent={detailTorrent}
          smartNameParsing={appearance.smartNameParsing}
          activeTab={detailTab}
          expandedFull={detailExpandedFull}
          onChangeTab={setDetailTab}
          onToggleExpandFull={() => setDetailExpandedFull(!detailExpandedFull)}
          onClose={closeDetail}
          onAction={(act, hashes) => {
            void handleAction(act, hashes);
          }}
          onUpdateSpeedLimits={updateSpeedLimits}
          onNotify={showToast}
        />
      )}

      {/* Add Torrent Modal */}
      {showAddModal && (
        <AddTorrentModalV3
          categories={categories}
          defaultSavePath={prefs?.save_path ?? ''}
          isLiveMode={dataMode === 'live'}
          onClose={onCloseAddModal}
          onSubmit={async (payload) => {
            try {
              await addTorrent(payload);
              onCloseAddModal();
              showToast('已提交添加种子任务');
            } catch (e) {
              showToast(`添加失败：${e instanceof Error ? e.message : '请求异常'}`);
              throw e;
            }
          }}
        />
      )}

      {/* Delete Confirmation Modal */}
      {deleteTargets && deleteTargets.length > 0 && (
        <DeleteModalV3
          torrents={deleteTargets}
          onClose={() => setDeleteTargetHashes(null)}
          onConfirm={async (deleteFiles) => {
            try {
              await runTorrentAction('delete', deleteTargets.map((t) => t.hash), deleteFiles);
              setDeleteTargetHashes(null);
              showToast(deleteFiles ? '已删除任务及磁盘文件' : '已从列表移除任务');
            } catch (e) {
              showToast(`删除失败：${e instanceof Error ? e.message : '请求异常'}`);
              throw e;
            }
          }}
        />
      )}

      {/* Rename / Move / Category Inline Dialog */}
      {editDialog && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-6"
          role="dialog"
          aria-modal="true"
          onClick={() => {
            if (!editSubmitting) setEditDialog(null);
          }}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={async (e) => {
              e.preventDefault();
              if (editSubmittingRef.current || editSubmitting) return;
              editSubmittingRef.current = true;
              setEditSubmitting(true);
              try {
                if (editDialog.kind === 'rename' && editDialog.value.trim()) {
                  await renameTorrent(editDialog.torrent.hash, editDialog.value.trim());
                  showToast('已重命名任务');
                } else if (editDialog.kind === 'move' && editDialog.value.trim()) {
                  await moveLocation([editDialog.torrent.hash], editDialog.value.trim());
                  showToast('已更新保存路径');
                } else if (editDialog.kind === 'category') {
                  if (editDialog.category !== editDialog.torrent.category) {
                    await updateCategory([editDialog.torrent.hash], editDialog.category);
                  }
                  await updateTags(
                    [editDialog.torrent.hash],
                    editDialog.tags
                      .split(',')
                      .map((s) => s.trim())
                      .filter(Boolean),
                  );
                  showToast('已更新分类与标签');
                }
                setEditDialog(null);
              } catch (err) {
                showToast(`保存失败：${err instanceof Error ? err.message : '请求异常'}`);
              } finally {
                editSubmittingRef.current = false;
                setEditSubmitting(false);
              }
            }}
            className="w-full max-w-[480px] bg-[var(--color-surface)] border border-[var(--color-border-strong)]"
          >
            <div className="px-6 h-14 border-b-2 border-[var(--color-border-strong)] flex items-center justify-between">
              <h3 className="font-display font-extrabold text-[18px]">
                {editDialog.kind === 'rename'
                  ? '重命名种子'
                  : editDialog.kind === 'move'
                    ? '移动保存路径'
                    : '修改分类与标签'}
              </h3>
              <button
                type="button"
                disabled={editSubmitting}
                onClick={() => setEditDialog(null)}
                className="w-9 h-9 flex items-center justify-center disabled:opacity-40 cursor-pointer"
              >
                <IconClose size={16} />
              </button>
            </div>
            <div className="p-6 space-y-4">
              {editDialog.kind === 'category' ? (
                <>
                  <div>
                    <label className="block text-[13px] font-semibold text-[var(--color-text-secondary)] mb-1.5">
                      分类
                    </label>
                    <select
                      value={editDialog.category}
                      onChange={(e) =>
                        setEditDialog({ ...editDialog, category: e.target.value })
                      }
                      className="w-full h-11 px-3 bg-[var(--color-surface)] border border-[var(--color-border-strong)] text-[14px] outline-none"
                    >
                      <option value="">（无分类）</option>
                      {categories.map((c) => (
                        <option key={c.name} value={c.name}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[13px] font-semibold text-[var(--color-text-secondary)] mb-1.5">
                      标签（逗号分隔）
                    </label>
                    <input
                      type="text"
                      value={editDialog.tags}
                      onChange={(e) => setEditDialog({ ...editDialog, tags: e.target.value })}
                      className="w-full h-11 px-3 bg-[var(--color-surface)] border border-[var(--color-border-strong)] text-[14px] outline-none"
                    />
                  </div>
                </>
              ) : (
                <div>
                  <label className="block text-[13px] font-semibold text-[var(--color-text-secondary)] mb-1.5">
                    {editDialog.kind === 'rename' ? '新名称' : '目标路径'}
                  </label>
                  <input
                    type="text"
                    value={editDialog.value}
                    onChange={(e) => setEditDialog({ ...editDialog, value: e.target.value })}
                    className="w-full h-11 px-3 bg-[var(--color-surface)] border border-[var(--color-border-strong)] font-mono-tech text-[13px] outline-none"
                  />
                </div>
              )}
            </div>
            <div className="px-6 h-14 border-t border-[var(--color-border)] flex items-center justify-end gap-3">
              <button
                type="button"
                disabled={editSubmitting}
                onClick={() => setEditDialog(null)}
                className="h-10 px-4 border border-[var(--color-border)] disabled:opacity-45 text-[14px] cursor-pointer"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={editSubmitting}
                className="h-10 px-5 bg-[var(--color-cta-bg)] text-[var(--color-cta-text)] disabled:opacity-45 text-[14px] font-semibold cursor-pointer"
              >
                {editSubmitting ? '保存中…' : '确认'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Minimal Toast Notification */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-16 right-8 z-50 px-5 h-11 bg-[var(--color-cta-bg)] text-[var(--color-cta-text)] flex items-center text-[13px] font-semibold border border-[var(--color-border-strong)]"
        >
          {toast}
        </div>
      )}
    </div>
  );
};
