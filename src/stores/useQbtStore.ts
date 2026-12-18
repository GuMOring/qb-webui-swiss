import { create } from 'zustand';
import type {
  AddTorrentPayload,
  AppearanceSettings,
  AppPreferences,
  CategoryInfo,
  DensityMode,
  InspectorTab,
  ServerState,
  StatusFilter,
  ThemePreference,
  TorrentInfo,
  ViewMode,
  WaveSource,
} from '../types/qbt';
import {
  MAX_QBT_SPEED_LIMIT_BYTES,
  mapCategoriesMap,
  mapRawServerState,
  mapRawTorrent,
  qbtApi,
  QbtUnauthorizedError,
} from '../api/qbtClient';
import { clearTorrentNameCache } from '../utils/parseTorrentName';

export type SortKey =
  | 'order'
  | 'name'
  | 'size'
  | 'progress'
  | 'state'
  | 'dlspeed'
  | 'upspeed'
  | 'ratio'
  | 'eta'
  | 'added_on';

export type DataMode = 'live' | 'mock';

const APPEARANCE_STORAGE_KEY = 'qb-v3-appearance';
const APPEARANCE_SCHEMA_VERSION = 2;

function loadAppearance(): AppearanceSettings {
  const defaults: AppearanceSettings = {
    appearanceVersion: APPEARANCE_SCHEMA_VERSION,
    themePref: 'light',
    defaultView: 'editorial',
    showWaveform: true,
    smartNameParsing: true,
    showRawFilename: true,
    defaultDensity: 'standard',
    defaultWaveSource: 'both',
  };
  try {
    const raw = localStorage.getItem(APPEARANCE_STORAGE_KEY);
    if (!raw) return defaults;
    const parsedRaw: unknown = JSON.parse(raw);
    if (!parsedRaw || typeof parsedRaw !== 'object' || Array.isArray(parsedRaw)) {
      return defaults;
    }
    const parsed = parsedRaw as Partial<AppearanceSettings>;
    const merged: AppearanceSettings = { ...defaults, ...parsed };
    // Upgrade legacy v1 preferences (which persisted 'dl' before mirrored dual waveform existed)
    if (
      (parsed.appearanceVersion ?? 1) < APPEARANCE_SCHEMA_VERSION &&
      parsed.defaultWaveSource === 'dl'
    ) {
      merged.defaultWaveSource = 'both';
    }
    if (
      merged.defaultWaveSource !== 'both' &&
      merged.defaultWaveSource !== 'dl' &&
      merged.defaultWaveSource !== 'up'
    ) {
      merged.defaultWaveSource = 'both';
    }
    merged.appearanceVersion = APPEARANCE_SCHEMA_VERSION;
    return merged;
  } catch {
    return defaults;
  }
}

function saveAppearance(next: AppearanceSettings) {
  try {
    localStorage.setItem(
      APPEARANCE_STORAGE_KEY,
      JSON.stringify({ ...next, appearanceVersion: APPEARANCE_SCHEMA_VERSION }),
    );
  } catch {
    // ignore storage quota errors
  }
}

const initialAppearance = loadAppearance();

/**
 * Isolated Waveform Store — ring-buffer updates ONLY re-render the waveform,
 * NEVER re-rendering the torrent list.
 * In Live mode, starts completely flat (honest zero baseline) and fills from real server_state speeds.
 */
interface WaveformStore {
  dlHistory: number[];
  upHistory: number[];
  source: WaveSource;
  idleMode: boolean;
  setSource: (s: WaveSource) => void;
  setIdleMode: (idle: boolean) => void;
  resetLive: () => void;
  loadReferenceWave: () => Promise<void>;
  pushSample: (dlMiB: number, upMiB: number, allowWhenZero?: boolean) => void;
}

export const useWaveformStore = create<WaveformStore>((set) => ({
  dlHistory: new Array(60).fill(0),
  upHistory: new Array(60).fill(0),
  source: initialAppearance.defaultWaveSource,
  idleMode: true,
  setSource: (source) => set({ source }),
  setIdleMode: (idleMode) => {
    if (idleMode) {
      set({
        idleMode: true,
        dlHistory: new Array(60).fill(0),
        upHistory: new Array(60).fill(0),
      });
      return;
    }
    if (import.meta.env.DEV) {
      void import('../data/mockData').then((m) => {
        const ref = m.createReferenceWaveform(120);
        set({ idleMode: false, dlHistory: ref.dl, upHistory: ref.up });
      });
    } else {
      set({ idleMode: false });
    }
  },
  resetLive: () =>
    set({
      idleMode: true,
      dlHistory: new Array(60).fill(0),
      upHistory: new Array(60).fill(0),
    }),
  loadReferenceWave: async () => {
    if (!import.meta.env.DEV) return;
    const m = await import('../data/mockData');
    const ref = m.createReferenceWaveform(120);
    set({ idleMode: false, dlHistory: ref.dl, upHistory: ref.up });
  },
  pushSample: (dlMiB, upMiB, allowWhenZero = false) =>
    set((state) => {
      if (!allowWhenZero && state.idleMode) return state;
      const safeDl = Number.isFinite(dlMiB) && dlMiB > 0 ? dlMiB : 0;
      const safeUp = Number.isFinite(upMiB) && upMiB > 0 ? upMiB : 0;
      const nextDl = [...state.dlHistory.slice(1), safeDl];
      const nextUp = [...state.upHistory.slice(1), safeUp];
      const hasAnyTraffic = nextDl.some((v) => v > 0) || nextUp.some((v) => v > 0);
      return {
        dlHistory: nextDl,
        upHistory: nextUp,
        idleMode: !hasAnyTraffic,
      };
    }),
}));

const EMPTY_SERVER_STATE: ServerState = {
  dl_info_speed: 0,
  up_info_speed: 0,
  dl_info_data: 0,
  up_info_data: 0,
  alltime_dl: 0,
  alltime_ul: 0,
  free_space_on_disk: 0,
  dht_nodes: 0,
  connection_status: 'disconnected',
  use_alt_speed_limits: false,
  dl_rate_limit: 0,
  up_rate_limit: 0,
  global_ratio: '0.00',
};

function sanitizeHashes(hashes: string[]): string[] {
  return hashes
    .map((h) => (typeof h === 'string' ? h.trim() : ''))
    .filter((h) => h.length > 0 && h.toLowerCase() !== 'all' && !h.includes('|'));
}

interface QbtStore {
  // Runtime mode & server identity
  dataMode: DataMode;
  appVersion: string;
  apiVersion: string;
  rid: number;
  syncError: string | null;
  consecutiveSyncErrors: number;
  lastSyncedAt: number;

  // Core domain state (shared across Desktop, Tablet, Mobile)
  torrents: TorrentInfo[];
  categories: CategoryInfo[];
  tags: string[];
  serverState: ServerState;
  prefs: AppPreferences | null;
  prefsLoading: boolean;
  prefsError: string | null;
  appearance: AppearanceSettings;

  // View & Filter state
  viewMode: ViewMode;
  waveformCollapsed: boolean;
  statusFilter: StatusFilter;
  categoryFilter: string | null;
  tagFilter: string | null;
  trackerFilter: string | null;
  activityFilter: 'all' | 'active' | 'inactive';
  savePathFilter: string;
  searchQuery: string;
  sortKey: SortKey;
  sortDir: 'asc' | 'desc';

  // Selection & Detail
  selectedHashes: Set<string>;
  batchMode: boolean;
  detailHash: string | null;
  detailTab: InspectorTab;
  detailExpandedFull: boolean;
  filterDrawerOpen: boolean;

  // Live API Lifecycle
  initLiveMode: (appVersion: string, apiVersion: string) => void;
  resetLiveSession: () => void;
  syncLive: (queueIfBusy?: boolean) => Promise<void>;
  fetchLivePreferences: () => Promise<void>;

  // Dev-only Mock / Preview helpers
  loadDataset: (mode: 'reference' | 'pt' | 'idle' | number) => Promise<void>;
  setOverrideSpeeds: (dlBytesPerSec: number, upBytesPerSec: number) => void;

  // Appearance & UI setters
  setAppearance: (patch: Partial<AppearanceSettings>) => void;
  setThemePref: (t: ThemePreference) => void;
  setViewMode: (m: ViewMode) => void;
  setWaveformCollapsed: (c: boolean) => void;
  setStatusFilter: (s: StatusFilter) => void;
  setCategoryFilter: (c: string | null) => void;
  setTagFilter: (t: string | null) => void;
  setTrackerFilter: (h: string | null) => void;
  setActivityFilter: (a: 'all' | 'active' | 'inactive') => void;
  setSavePathFilter: (p: string) => void;
  setSearchQuery: (q: string) => void;
  clearFilters: () => void;
  setSort: (key: SortKey) => void;

  toggleSelect: (hash: string, rangePool?: string[], shiftKey?: boolean) => void;
  selectAll: (hashes: string[]) => void;
  clearSelection: () => void;
  enterBatchMode: (initialHashes?: string[]) => void;
  exitBatchMode: () => void;

  openDetail: (hash: string, tab?: InspectorTab) => void;
  closeDetail: () => void;
  setDetailTab: (tab: InspectorTab) => void;
  setDetailExpandedFull: (full: boolean) => void;
  setFilterDrawerOpen: (open: boolean) => void;

  // Domain mutations (real API in 'live' mode, local simulation in dev 'mock' mode)
  runTorrentAction: (
    action: 'start' | 'stop' | 'force' | 'recheck' | 'reannounce' | 'delete',
    hashes: string[],
    deleteFiles?: boolean,
  ) => Promise<void>;
  updateCategory: (hashes: string[], category: string) => Promise<void>;
  updateTags: (hashes: string[], tags: string[]) => Promise<void>;
  renameTorrent: (hash: string, nextName: string) => Promise<void>;
  moveLocation: (hashes: string[], nextPath: string) => Promise<void>;
  updateSpeedLimits: (
    hashes: string[],
    limits: { dlLimit?: number; upLimit?: number },
  ) => Promise<void>;
  addTorrent: (payload: AddTorrentPayload) => Promise<void>;
  savePrefs: (next: AppPreferences) => Promise<void>;
  toggleAltSpeed: () => Promise<void>;
}

let sessionEpoch = 0;
let syncInFlight = false;
let syncAbortController: AbortController | null = null;
let prefsAbortController: AbortController | null = null;
let resyncQueued = false;

export const useQbtStore = create<QbtStore>((set, get) => ({
  dataMode: 'live',
  appVersion: '',
  apiVersion: '',
  rid: 0,
  syncError: null,
  consecutiveSyncErrors: 0,
  lastSyncedAt: 0,

  torrents: [],
  categories: [],
  tags: [],
  serverState: EMPTY_SERVER_STATE,
  prefs: null,
  prefsLoading: false,
  prefsError: null,
  appearance: initialAppearance,

  viewMode: initialAppearance.defaultView,
  waveformCollapsed: !initialAppearance.showWaveform,
  statusFilter: 'all',
  categoryFilter: null,
  tagFilter: null,
  trackerFilter: null,
  activityFilter: 'all',
  savePathFilter: '',
  searchQuery: '',
  sortKey: 'order',
  sortDir: 'asc',

  selectedHashes: new Set(),
  batchMode: false,
  detailHash: null,
  detailTab: 'general',
  detailExpandedFull: false,
  filterDrawerOpen: false,

  initLiveMode: (appVersion, apiVersion) => {
    sessionEpoch += 1;
    syncAbortController?.abort();
    syncAbortController = null;
    prefsAbortController?.abort();
    prefsAbortController = null;
    syncInFlight = false;
    resyncQueued = false;
    useWaveformStore.getState().resetLive();
    set({
      dataMode: 'live',
      appVersion,
      apiVersion,
      rid: 0,
      syncError: null,
      consecutiveSyncErrors: 0,
      lastSyncedAt: 0,
      torrents: [],
      categories: [],
      tags: [],
      serverState: EMPTY_SERVER_STATE,
      prefs: null,
      prefsLoading: false,
      prefsError: null,
      selectedHashes: new Set(),
      batchMode: false,
      detailHash: null,
    });
  },

  resetLiveSession: () => {
    sessionEpoch += 1;
    syncAbortController?.abort();
    syncAbortController = null;
    prefsAbortController?.abort();
    prefsAbortController = null;
    syncInFlight = false;
    resyncQueued = false;
    clearTorrentNameCache();
    useWaveformStore.getState().resetLive();
    set({
      appVersion: '',
      apiVersion: '',
      rid: 0,
      torrents: [],
      categories: [],
      tags: [],
      serverState: EMPTY_SERVER_STATE,
      prefs: null,
      prefsLoading: false,
      prefsError: null,
      statusFilter: 'all',
      categoryFilter: null,
      tagFilter: null,
      trackerFilter: null,
      activityFilter: 'all',
      savePathFilter: '',
      searchQuery: '',
      selectedHashes: new Set(),
      batchMode: false,
      detailHash: null,
      detailExpandedFull: false,
      filterDrawerOpen: false,
      syncError: null,
      consecutiveSyncErrors: 0,
      lastSyncedAt: 0,
    });
  },

  syncLive: async (queueIfBusy = false) => {
    const state = get();
    if (state.dataMode !== 'live') return;
    if (syncInFlight) {
      if (queueIfBusy) resyncQueued = true;
      return;
    }

    const myEpoch = sessionEpoch;
    const controller = new AbortController();
    syncAbortController = controller;
    syncInFlight = true;

    try {
      const data = await qbtApi.syncMainData(state.rid, controller.signal);
      if (myEpoch !== sessionEpoch || get().dataMode !== 'live') return;
      if (!data || typeof data !== 'object') {
        throw new Error('同步响应格式异常');
      }

      set((curr) => {
        if (myEpoch !== sessionEpoch || curr.dataMode !== 'live') return curr;

        // Merge torrents incrementally by hash
        const torrentMap = new Map<string, TorrentInfo>();
        if (!data.full_update) {
          for (const t of curr.torrents) torrentMap.set(t.hash, t);
        }
        if (data.torrents_removed) {
          for (const h of data.torrents_removed) torrentMap.delete(h);
        }
        if (data.torrents) {
          for (const [hash, patch] of Object.entries(data.torrents)) {
            const prev = torrentMap.get(hash);
            torrentMap.set(hash, mapRawTorrent(hash, patch, prev));
          }
        }

        // Preserve default sort order (active downloading first, then added_on desc) on full update
        const nextTorrents = Array.from(torrentMap.values());
        if (data.full_update) {
          nextTorrents.sort((a, b) => {
            const aActive = a.dlspeed > 0 ? 2 : a.upspeed > 0 ? 1 : 0;
            const bActive = b.dlspeed > 0 ? 2 : b.upspeed > 0 ? 1 : 0;
            if (aActive !== bActive) return bActive - aActive;
            return b.added_on - a.added_on;
          });
        }

        // Merge categories preserving existing savePath on incremental updates
        const catMap = new Map<string, CategoryInfo>();
        if (!data.full_update) {
          for (const c of curr.categories) catMap.set(c.name, c);
        }
        if (data.categories_removed) {
          for (const c of data.categories_removed) catMap.delete(c);
        }
        if (data.categories) {
          for (const item of mapCategoriesMap(data.categories, catMap)) {
            catMap.set(item.name, item);
          }
        }
        const nextCategories = Array.from(catMap.values()).sort((a, b) =>
          a.name.localeCompare(b.name),
        );

        // Merge tags
        const tagSet = new Set<string>(data.full_update ? [] : curr.tags);
        if (data.tags_removed) {
          for (const tg of data.tags_removed) tagSet.delete(tg);
        }
        if (data.tags) {
          for (const tg of data.tags) tagSet.add(tg);
        }

        const nextServer = mapRawServerState(
          data.server_state,
          data.full_update ? EMPTY_SERVER_STATE : curr.serverState,
        );

        // Push real live speed into isolated waveform store
        useWaveformStore
          .getState()
          .pushSample(
            nextServer.dl_info_speed / (1024 * 1024),
            nextServer.up_info_speed / (1024 * 1024),
            true,
          );

        // Prune stale selections on BOTH full_update AND torrents_removed
        const shouldPruneSelection = Boolean(data.full_update || data.torrents_removed?.length);
        const nextSel = shouldPruneSelection
          ? new Set(Array.from(curr.selectedHashes).filter((h) => torrentMap.has(h)))
          : curr.selectedHashes;

        const nextRid =
          typeof data.rid === 'number' && Number.isFinite(data.rid) ? data.rid : curr.rid;

        return {
          rid: nextRid,
          torrents: nextTorrents,
          categories: nextCategories,
          tags: Array.from(tagSet).sort(),
          serverState: nextServer,
          selectedHashes: nextSel,
          batchMode: curr.batchMode && nextSel.size > 0,
          detailHash: curr.detailHash && torrentMap.has(curr.detailHash) ? curr.detailHash : null,
          syncError: null,
          consecutiveSyncErrors: 0,
          lastSyncedAt: Date.now(),
        };
      });
    } catch (err) {
      if (myEpoch !== sessionEpoch || get().dataMode !== 'live') return;
      if (err instanceof DOMException && err.name === 'AbortError') return;
      if (err instanceof QbtUnauthorizedError) return;
      set((curr) => {
        if (myEpoch !== sessionEpoch || curr.dataMode !== 'live') return curr;
        return {
          syncError: err instanceof Error ? err.message : '同步失败',
          consecutiveSyncErrors: curr.consecutiveSyncErrors + 1,
        };
      });
    } finally {
      if (syncAbortController === controller) {
        syncAbortController = null;
      }
      syncInFlight = false;
      if (resyncQueued && myEpoch === sessionEpoch && get().dataMode === 'live') {
        resyncQueued = false;
        void get().syncLive(false);
      }
    }
  },

  fetchLivePreferences: async () => {
    if (get().dataMode !== 'live') return;
    const myEpoch = sessionEpoch;
    prefsAbortController?.abort();
    const controller = new AbortController();
    prefsAbortController = controller;
    set({ prefsLoading: true, prefsError: null });
    try {
      const prefs = await qbtApi.getPreferences(controller.signal);
      if (myEpoch !== sessionEpoch || get().dataMode !== 'live') return;
      set({ prefs, prefsLoading: false, prefsError: null });
    } catch (err) {
      if (myEpoch !== sessionEpoch || get().dataMode !== 'live') return;
      if (err instanceof DOMException && err.name === 'AbortError') return;
      if (err instanceof QbtUnauthorizedError) return;
      set({
        prefsLoading: false,
        prefsError: err instanceof Error ? err.message : '加载服务端配置失败',
      });
    } finally {
      if (prefsAbortController === controller) {
        prefsAbortController = null;
      }
    }
  },

  loadDataset: async (mode) => {
    if (!import.meta.env.DEV) return;
    sessionEpoch += 1;
    syncAbortController?.abort();
    syncAbortController = null;
    prefsAbortController?.abort();
    prefsAbortController = null;
    syncInFlight = false;
    resyncQueued = false;
    // Switch dataMode synchronously before dynamic import so mounted subviews never fire live API calls
    set({
      dataMode: 'mock',
      syncError: null,
      consecutiveSyncErrors: 0,
    });
    const m = await import('../data/mockData');

    if (typeof mode === 'number') {
      await useWaveformStore.getState().loadReferenceWave();
      set({
        dataMode: 'mock',
        torrents: m.generateStressTorrents(mode),
        categories: m.MOCK_CATEGORIES,
        tags: m.MOCK_TAGS,
        serverState: m.MOCK_SERVER_STATE,
        prefs: m.MOCK_PREFERENCES,
        prefsLoading: false,
        prefsError: null,
      });
      return;
    }
    if (mode === 'pt') {
      await useWaveformStore.getState().loadReferenceWave();
      set({
        dataMode: 'mock',
        torrents: m.MOCK_TORRENTS_PT_FIRST,
        categories: m.MOCK_CATEGORIES,
        tags: m.MOCK_TAGS,
        serverState: m.MOCK_SERVER_STATE,
        prefs: m.MOCK_PREFERENCES,
        prefsLoading: false,
        prefsError: null,
      });
      return;
    }
    if (mode === 'idle') {
      useWaveformStore.getState().setIdleMode(true);
      set({
        dataMode: 'mock',
        torrents: m.MOCK_TORRENTS.map((t) => ({
          ...t,
          dlspeed: 0,
          upspeed: 0,
          eta: 8640000,
          state:
            t.progress >= 1
              ? 'stalledUP'
              : t.state === 'missingFiles' || t.state === 'error'
                ? t.state
                : 'stoppedDL',
        })),
        categories: m.MOCK_CATEGORIES,
        tags: m.MOCK_TAGS,
        serverState: {
          ...m.MOCK_SERVER_STATE,
          dl_info_speed: 0,
          up_info_speed: 0,
        },
        prefs: m.MOCK_PREFERENCES,
        prefsLoading: false,
        prefsError: null,
      });
      return;
    }
    await useWaveformStore.getState().loadReferenceWave();
    set({
      dataMode: 'mock',
      torrents: m.MOCK_TORRENTS,
      categories: m.MOCK_CATEGORIES,
      tags: m.MOCK_TAGS,
      serverState: m.MOCK_SERVER_STATE,
      prefs: m.MOCK_PREFERENCES,
      prefsLoading: false,
      prefsError: null,
    });
  },

  setAppearance: (patch) =>
    set((state) => {
      const next = { ...state.appearance, ...patch };
      saveAppearance(next);
      const updates: Partial<QbtStore> = { appearance: next };
      if (patch.showWaveform !== undefined) {
        updates.waveformCollapsed = !patch.showWaveform;
      }
      if (patch.defaultView !== undefined) {
        updates.viewMode = patch.defaultView;
      }
      if (patch.defaultWaveSource !== undefined) {
        useWaveformStore.getState().setSource(patch.defaultWaveSource);
      }
      return updates;
    }),

  setThemePref: (themePref) => get().setAppearance({ themePref }),

  setOverrideSpeeds: (dlBytesPerSec, upBytesPerSec) =>
    set((state) => ({
      serverState: {
        ...state.serverState,
        dl_info_speed: dlBytesPerSec,
        up_info_speed: upBytesPerSec,
      },
    })),

  setViewMode: (viewMode) =>
    set((state) => ({
      viewMode,
      waveformCollapsed: viewMode === 'compact' ? true : !state.appearance.showWaveform,
    })),

  setWaveformCollapsed: (waveformCollapsed) => set({ waveformCollapsed }),

  // Clear selection whenever filters or search change to prevent silently operating on hidden torrents
  setStatusFilter: (statusFilter) =>
    set({ statusFilter, selectedHashes: new Set(), batchMode: false }),
  setCategoryFilter: (categoryFilter) =>
    set({ categoryFilter, selectedHashes: new Set(), batchMode: false }),
  setTagFilter: (tagFilter) =>
    set({ tagFilter, selectedHashes: new Set(), batchMode: false }),
  setTrackerFilter: (trackerFilter) =>
    set({ trackerFilter, selectedHashes: new Set(), batchMode: false }),
  setActivityFilter: (activityFilter) =>
    set({ activityFilter, selectedHashes: new Set(), batchMode: false }),
  setSavePathFilter: (savePathFilter) =>
    set({ savePathFilter, selectedHashes: new Set(), batchMode: false }),
  setSearchQuery: (searchQuery) =>
    set({ searchQuery, selectedHashes: new Set(), batchMode: false }),

  clearFilters: () =>
    set({
      statusFilter: 'all',
      categoryFilter: null,
      tagFilter: null,
      trackerFilter: null,
      activityFilter: 'all',
      savePathFilter: '',
      searchQuery: '',
      selectedHashes: new Set(),
      batchMode: false,
    }),

  setSort: (key) =>
    set((state) => {
      if (state.sortKey === key) {
        return { sortDir: state.sortDir === 'asc' ? 'desc' : 'asc' };
      }
      return {
        sortKey: key,
        sortDir: key === 'name' || key === 'order' ? 'asc' : 'desc',
      };
    }),

  toggleSelect: (hash, rangePool, shiftKey) =>
    set((state) => {
      const next = new Set(state.selectedHashes);
      if (shiftKey && rangePool && next.size > 0) {
        const last = Array.from(next)[next.size - 1];
        const a = rangePool.indexOf(last);
        const b = rangePool.indexOf(hash);
        if (a !== -1 && b !== -1) {
          const [start, end] = a < b ? [a, b] : [b, a];
          for (let i = start; i <= end; i++) next.add(rangePool[i]);
          return { selectedHashes: next, batchMode: next.size > 0 };
        }
      }
      if (next.has(hash)) next.delete(hash);
      else next.add(hash);
      return { selectedHashes: next, batchMode: next.size > 0 };
    }),

  selectAll: (hashes) =>
    set({ selectedHashes: new Set(hashes), batchMode: hashes.length > 0 }),

  clearSelection: () => set({ selectedHashes: new Set(), batchMode: false }),

  enterBatchMode: (initialHashes) =>
    set({
      batchMode: true,
      selectedHashes: new Set(initialHashes ?? []),
    }),

  exitBatchMode: () => set({ batchMode: false, selectedHashes: new Set() }),

  openDetail: (hash, tab) =>
    set((state) => ({
      detailHash: hash,
      detailTab: tab ?? state.detailTab,
    })),

  closeDetail: () => set({ detailHash: null, detailExpandedFull: false }),
  setDetailTab: (detailTab) => set({ detailTab }),
  setDetailExpandedFull: (detailExpandedFull) => set({ detailExpandedFull }),
  setFilterDrawerOpen: (filterDrawerOpen) => set({ filterDrawerOpen }),

  runTorrentAction: async (action, hashes, deleteFiles = false) => {
    const safeHashes = sanitizeHashes(hashes);
    if (safeHashes.length === 0) return;
    if (get().dataMode === 'live') {
      if (action === 'start') await qbtApi.startTorrents(safeHashes);
      else if (action === 'stop') await qbtApi.stopTorrents(safeHashes);
      else if (action === 'force') await qbtApi.forceStartTorrents(safeHashes, true);
      else if (action === 'recheck') await qbtApi.recheckTorrents(safeHashes);
      else if (action === 'reannounce') await qbtApi.reannounceTorrents(safeHashes);
      else if (action === 'delete') await qbtApi.deleteTorrents(safeHashes, deleteFiles);
      await get().syncLive(true);
      return;
    }

    set((state) => {
      const targetSet = new Set(safeHashes);
      if (action === 'delete') {
        const nextTorrents = state.torrents.filter((t) => !targetSet.has(t.hash));
        const nextSel = new Set(
          Array.from(state.selectedHashes).filter((h) => !targetSet.has(h)),
        );
        return {
          torrents: nextTorrents,
          selectedHashes: nextSel,
          batchMode: nextSel.size > 0,
          detailHash: state.detailHash && targetSet.has(state.detailHash) ? null : state.detailHash,
        };
      }
      if (action === 'reannounce') return state;

      return {
        torrents: state.torrents.map((t) => {
          if (!targetSet.has(t.hash)) return t;
          if (action === 'stop') {
            return {
              ...t,
              state: t.progress >= 1 ? 'stoppedUP' : 'stoppedDL',
              dlspeed: 0,
              upspeed: 0,
              eta: 8640000,
            };
          }
          if (action === 'start') {
            return {
              ...t,
              state: t.progress >= 1 ? 'uploading' : 'downloading',
              dlspeed: t.progress >= 1 ? 0 : Math.max(t.dlspeed, 12.4 * 1024 ** 2),
              upspeed: t.progress >= 1 ? Math.max(t.upspeed, 1.8 * 1024 ** 2) : t.upspeed,
            };
          }
          if (action === 'force') {
            return { ...t, state: t.progress >= 1 ? 'forcedUP' : 'forcedDL' };
          }
          if (action === 'recheck') {
            return {
              ...t,
              state: t.progress >= 1 ? 'checkingUP' : 'checkingDL',
              dlspeed: 0,
              upspeed: 0,
            };
          }
          return t;
        }),
      };
    });
  },

  updateCategory: async (hashes, category) => {
    const safeHashes = sanitizeHashes(hashes);
    if (safeHashes.length === 0) return;
    if (get().dataMode === 'live') {
      await qbtApi.setCategory(safeHashes, category);
      await get().syncLive(true);
      return;
    }
    set((state) => {
      const setH = new Set(safeHashes);
      return {
        torrents: state.torrents.map((t) => (setH.has(t.hash) ? { ...t, category } : t)),
      };
    });
  },

  updateTags: async (hashes, nextTags) => {
    const safeHashes = sanitizeHashes(hashes);
    if (safeHashes.length === 0) return;
    const normalizedNext = Array.from(new Set(nextTags.map((t) => t.trim()).filter(Boolean)));
    if (get().dataMode === 'live') {
      const hashSet = new Set(safeHashes);
      const current = get().torrents.filter((t) => hashSet.has(t.hash));
      const unionOld = new Set(current.flatMap((t) => t.tags));
      const newSet = new Set(normalizedNext);
      const toRemove = Array.from(unionOld).filter((t) => !newSet.has(t));
      // Add every desired tag that at least one selected torrent currently lacks
      const toAdd =
        current.length === 0
          ? normalizedNext
          : normalizedNext.filter((tag) => current.some((t) => !t.tags.includes(tag)));
      if (toRemove.length > 0) await qbtApi.removeTags(safeHashes, toRemove);
      if (toAdd.length > 0) await qbtApi.addTags(safeHashes, toAdd);
      await get().syncLive(true);
      return;
    }
    set((state) => {
      const setH = new Set(safeHashes);
      return {
        torrents: state.torrents.map((t) =>
          setH.has(t.hash) ? { ...t, tags: normalizedNext } : t,
        ),
      };
    });
  },

  renameTorrent: async (hash, nextName) => {
    const safeHashes = sanitizeHashes([hash]);
    if (safeHashes.length === 0) return;
    if (get().dataMode === 'live') {
      await qbtApi.renameTorrent(safeHashes[0], nextName);
      await get().syncLive(true);
      return;
    }
    set((state) => ({
      torrents: state.torrents.map((t) => (t.hash === safeHashes[0] ? { ...t, name: nextName } : t)),
    }));
  },

  moveLocation: async (hashes, nextPath) => {
    const safeHashes = sanitizeHashes(hashes);
    if (safeHashes.length === 0) return;
    if (get().dataMode === 'live') {
      await qbtApi.setLocation(safeHashes, nextPath);
      await get().syncLive(true);
      return;
    }
    set((state) => {
      const setH = new Set(safeHashes);
      return {
        torrents: state.torrents.map((t) =>
          setH.has(t.hash) ? { ...t, save_path: nextPath } : t,
        ),
      };
    });
  },

  updateSpeedLimits: async (hashes, limits) => {
    const safeHashes = sanitizeHashes(hashes);
    if (safeHashes.length === 0) return;

    const validateLimit = (val: number | undefined, label: string): number | undefined => {
      if (val === undefined) return undefined;
      if (!Number.isFinite(val) || val < 0) {
        throw new Error(`${label}必须为非负数值`);
      }
      const rounded = Math.round(val);
      if (rounded > MAX_QBT_SPEED_LIMIT_BYTES) {
        throw new Error(`${label}超出 qBittorrent 支持上限（2047 MiB/s）`);
      }
      return rounded;
    };

    const nextDl = validateLimit(limits.dlLimit, '下载限速');
    const nextUp = validateLimit(limits.upLimit, '上传限速');
    if (nextDl === undefined && nextUp === undefined) return;

    if (get().dataMode === 'live') {
      try {
        if (nextDl !== undefined) {
          await qbtApi.setDownloadLimit(safeHashes, nextDl);
        }
        if (nextUp !== undefined) {
          await qbtApi.setUploadLimit(safeHashes, nextUp);
        }
      } finally {
        await get().syncLive(true);
      }
      return;
    }

    set((state) => {
      const setH = new Set(safeHashes);
      return {
        torrents: state.torrents.map((t) =>
          setH.has(t.hash)
            ? {
                ...t,
                dl_limit: nextDl !== undefined ? nextDl : t.dl_limit,
                up_limit: nextUp !== undefined ? nextUp : t.up_limit,
              }
            : t,
        ),
      };
    });
  },

  addTorrent: async (payload) => {
    if (get().dataMode === 'live') {
      await qbtApi.addTorrents(payload);
      await get().syncLive(true);
      return;
    }
    set((state) => {
      const firstUrl = payload.urls
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean)[0];
      const dnMatch = firstUrl?.match(/dn=([^&]+)/);
      const derivedName = dnMatch
        ? decodeURIComponent(dnMatch[1])
        : payload.files[0]?.replace(/\.torrent$/i, '') || 'debian-13.2.0-arm64-netinst.iso';

      const newItem: TorrentInfo = {
        hash: `new-${Date.now().toString(16)}`,
        infohash_v1: '8f9d1a2c3e4b5a6f7d8e9c0a1b2c3d4e5f6a7b8c',
        infohash_v2: '1029384756abcdef0123456789abcdef1029384756abcdef0123456789abcdef',
        name: derivedName,
        size: 4.18 * 1024 ** 3,
        progress: 0.012,
        dlspeed: payload.startImmediately ? 8.6 * 1024 ** 2 : 0,
        upspeed: 0,
        priority: 1,
        num_seeds: payload.startImmediately ? 16 : 0,
        num_complete: 84,
        num_leechs: 3,
        num_incomplete: 12,
        ratio: 0,
        eta: payload.startImmediately ? 488 : 8640000,
        state: payload.startImmediately ? 'downloading' : 'stoppedDL',
        category: payload.category,
        tags: payload.tags
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        save_path: payload.savePath,
        added_on: Math.floor(Date.now() / 1000),
        completion_on: -1,
        downloaded: 52 * 1024 ** 2,
        uploaded: 0,
        dl_limit: payload.dlLimit * 1024,
        up_limit: payload.upLimit * 1024,
        tracker: 'https://bttracker.debian.org:6969/announce',
        availability: 9.4,
        seq_dl: payload.sequentialDownload,
        f_l_piece_prio: payload.firstLastPiecePrio,
        auto_tmm: payload.autoTmm,
      };

      return { torrents: [newItem, ...state.torrents] };
    });
  },

  savePrefs: async (next) => {
    if (get().dataMode === 'live') {
      const currentPrefs = get().prefs;
      if (!currentPrefs) {
        throw new Error('服务端配置尚未加载完成，无法保存');
      }
      await qbtApi.setPreferences(currentPrefs, next);
      await get().fetchLivePreferences();
      return;
    }
    set({ prefs: next });
  },

  toggleAltSpeed: async () => {
    if (get().dataMode === 'live') {
      await qbtApi.toggleAltSpeed();
      await get().syncLive(true);
      return;
    }
    set((state) => ({
      serverState: {
        ...state.serverState,
        use_alt_speed_limits: !state.serverState.use_alt_speed_limits,
      },
    }));
  },
}));

export const DENSITY_ROW_HEIGHT: Record<DensityMode, number> = {
  compact: 36,
  standard: 42,
  comfortable: 50,
};
