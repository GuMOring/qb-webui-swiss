import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  InspectorTab,
  MobileTab,
  NavSection,
  ThemePreference,
  ViewMode,
} from './types/qbt';
import { qbtApi, setMockNetworkBlocked, setUnauthorizedHandler } from './api/qbtClient';
import { useQbtStore, useWaveformStore } from './stores/useQbtStore';
import { extractHost, matchesStatusFilter } from './utils/format';
import { parseTorrentName } from './utils/parseTorrentName';
import {
  useResolvedTheme,
  useViewportMode,
  useVisibilityPolling,
} from './hooks/useEnvironment';
import { DesktopTabletShellV3 } from './v3/desktop/DesktopTabletShellV3';
import { MobileShellV3, type MobileOverlayV3 } from './v3/mobile/MobileShellV3';
import { LoginViewV3 } from './v3/shared/LoginViewV3';
import { BrandLogo, IconRefresh, IconWarningTriangle } from './components/ui/Icons';

interface ParsedV3Route {
  isMock: boolean;
  isLoginPath: boolean;
  section: NavSection;
  mobileTab: MobileTab;
  theme?: ThemePreference;
  dlBytes?: number;
  upBytes?: number;
  dataset?: 'reference' | 'pt' | 'idle' | number;
  view?: ViewMode;
  waveCollapsed?: boolean;
  detailOpen?: boolean;
  detailHash?: string;
  detailTab?: InspectorTab;
  filterOpen?: boolean;
  modalAdd?: boolean;
  batch?: boolean;
  sheet?: boolean;
  scrollTop?: number;
  freeze?: boolean;
}

function parseV3Hash(): ParsedV3Route {
  const raw = window.location.hash.replace(/^#/, '') || '/torrents';
  const [pathPart, queryPart] = raw.split('?');
  const params = new URLSearchParams(queryPart || '');
  const searchParams = new URLSearchParams(window.location.search || '');
  const path = pathPart.replace(/^\/+/, '');

  const getParam = (k: string) => params.get(k) ?? searchParams.get(k);

  const themeParam = getParam('theme');
  const theme: ThemePreference | undefined =
    themeParam === 'dark' || themeParam === 'light' || themeParam === 'system'
      ? themeParam
      : undefined;

  const dlParam = getParam('dl');
  const upParam = getParam('up');
  const dlBytes =
    import.meta.env.DEV && dlParam !== null && !Number.isNaN(Number(dlParam))
      ? Number(dlParam)
      : undefined;
  const upBytes =
    import.meta.env.DEV && upParam !== null && !Number.isNaN(Number(upParam))
      ? Number(upParam)
      : undefined;

  const stressParam = getParam('stress');
  const datasetParam = getParam('dataset');
  let dataset: ParsedV3Route['dataset'];
  if (import.meta.env.DEV) {
    if (stressParam && Number(stressParam) > 0) {
      dataset = Number(stressParam);
    } else if (datasetParam === 'pt' || datasetParam === 'idle' || datasetParam === 'reference') {
      dataset = datasetParam;
    }
  }

  // Strictly gate mock mode to development builds so production bundles contain zero mock bypasses.
  // `pnpm dev:mock` sets VITE_DEFAULT_MOCK=1 in dev mode; explicit `?mock=0` can opt back to live in dev.
  const defaultDevMock = import.meta.env.DEV && import.meta.env.VITE_DEFAULT_MOCK === '1';
  const explicitMockOff = import.meta.env.DEV && getParam('mock') === '0';
  const isMock = import.meta.env.DEV
    ? !explicitMockOff &&
      (defaultDevMock ||
        getParam('mock') === '1' ||
        dataset !== undefined ||
        dlBytes !== undefined ||
        upBytes !== undefined)
    : false;

  const viewParam = getParam('view');
  const view: ViewMode | undefined =
    viewParam === 'compact' || viewParam === 'editorial' ? viewParam : undefined;

  const waveParam = getParam('wave');
  const waveCollapsed =
    waveParam === 'collapsed' ? true : waveParam === 'expanded' ? false : undefined;

  const detailParam = getParam('detail')?.trim() || '';
  const detailOpen = detailParam.length > 0;
  const detailHash = detailParam && detailParam !== 'open' ? detailParam : undefined;

  const tabParam = getParam('tab') as InspectorTab | null;
  const validTabs: InspectorTab[] = ['general', 'trackers', 'peers', 'files', 'http', 'speed'];
  const detailTab = tabParam && validTabs.includes(tabParam) ? tabParam : undefined;

  const filterOpen = getParam('filter') === 'open';
  const modalAdd = getParam('modal') === 'add';
  const batch = import.meta.env.DEV ? getParam('batch') === '1' : false;
  const sheet = import.meta.env.DEV ? getParam('sheet') === '1' : false;
  const scrollParam = getParam('scroll');
  const scrollTop = scrollParam ? Number(scrollParam) : undefined;
  const freeze = import.meta.env.DEV ? getParam('freeze') === '1' : false;

  const isLoginPath = path === 'login';
  const validSections: NavSection[] = ['torrents', 'rss', 'search', 'logs', 'settings'];
  const section: NavSection = validSections.includes(path as NavSection)
    ? (path as NavSection)
    : 'torrents';

  const mobileTab: MobileTab =
    path === 'rss'
      ? 'rss'
      : path === 'search'
        ? 'search'
        : path === 'more' || path === 'settings' || path === 'logs'
          ? 'more'
          : 'torrents';

  return {
    isMock,
    isLoginPath,
    section,
    mobileTab,
    theme,
    dlBytes,
    upBytes,
    dataset,
    view,
    waveCollapsed,
    detailOpen,
    detailHash,
    detailTab,
    filterOpen,
    modalAdd,
    batch,
    sheet,
    scrollTop,
    freeze,
  };
}

type AuthState = 'checking' | 'unauthenticated' | 'authenticated' | 'network_error';

const LIVE_SYNC_BACKOFF_MS = [1500, 3000, 6000, 15000, 30000];

const VALID_SECTIONS: NavSection[] = ['torrents', 'rss', 'search', 'logs', 'settings'];
const VALID_MOBILE_TABS: MobileTab[] = ['torrents', 'rss', 'search', 'more'];
const VALID_INSPECTOR_TABS: InspectorTab[] = [
  'general',
  'trackers',
  'peers',
  'files',
  'http',
  'speed',
];

const ROUTE_QUERY_KEYS = [
  'detail',
  'tab',
  'modal',
  'filter',
  'scroll',
  'view',
  'wave',
  'mock',
  'dataset',
  'stress',
  'dl',
  'up',
  'batch',
  'sheet',
  'freeze',
] as const;

interface QbHistoryState {
  qbNav: true;
  entryId: number;
  section: NavSection;
  mobileTab: MobileTab;
  overlay: MobileOverlayV3;
  prevOverlay: MobileOverlayV3;
  pushedOverlay: boolean;
}

let historyEntrySeq = Date.now() * 1000;
function nextHistoryEntryId(): number {
  historyEntrySeq += 1;
  return historyEntrySeq;
}

function sectionToMobileTab(section: NavSection): MobileTab {
  if (section === 'rss') return 'rss';
  if (section === 'search') return 'search';
  if (section === 'settings' || section === 'logs') return 'more';
  return 'torrents';
}

function parseOverlayState(raw: unknown): MobileOverlayV3 {
  if (!raw || typeof raw !== 'object') return { kind: 'none' };
  const o = raw as Record<string, unknown>;
  if (o.kind === 'detail' && typeof o.hash === 'string' && o.hash.trim()) {
    const tab =
      typeof o.tab === 'string' && VALID_INSPECTOR_TABS.includes(o.tab as InspectorTab)
        ? (o.tab as InspectorTab)
        : undefined;
    return { kind: 'detail', hash: o.hash.trim(), tab };
  }
  if (o.kind === 'add') return { kind: 'add' };
  if (o.kind === 'settings') return { kind: 'settings' };
  if (o.kind === 'logs') return { kind: 'logs' };
  return { kind: 'none' };
}

function readQbHistoryState(raw: unknown): QbHistoryState | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as Record<string, unknown>;
  if (s.qbNav !== true) return null;
  const section: NavSection =
    typeof s.section === 'string' && VALID_SECTIONS.includes(s.section as NavSection)
      ? (s.section as NavSection)
      : 'torrents';
  const mobileTab: MobileTab =
    typeof s.mobileTab === 'string' && VALID_MOBILE_TABS.includes(s.mobileTab as MobileTab)
      ? (s.mobileTab as MobileTab)
      : sectionToMobileTab(section);
  const entryId = typeof s.entryId === 'number' && Number.isFinite(s.entryId) ? s.entryId : 0;
  return {
    qbNav: true,
    entryId,
    section,
    mobileTab,
    overlay: parseOverlayState(s.overlay),
    prevOverlay: parseOverlayState(s.prevOverlay),
    pushedOverlay: Boolean(s.pushedOverlay),
  };
}

function getCleanLiveUrl(): string {
  const pathname = window.location.pathname || '/';
  const params = new URLSearchParams(window.location.search || '');
  for (const key of ROUTE_QUERY_KEYS) {
    params.delete(key);
  }
  const qs = params.toString();
  return qs ? `${pathname}?${qs}` : pathname;
}

function hasExplicitUrlRoute(): boolean {
  if (window.location.hash && window.location.hash !== '#') return true;
  const searchParams = new URLSearchParams(window.location.search || '');
  return (
    searchParams.has('detail') ||
    searchParams.has('modal') ||
    searchParams.has('filter') ||
    searchParams.has('view') ||
    searchParams.has('wave') ||
    searchParams.has('theme') ||
    searchParams.has('scroll')
  );
}

function safeReplaceState(state: unknown, url: string): void {
  try {
    window.history.replaceState(state, '', url);
  } catch {
    // ignore History API restrictions in sandboxed frames
  }
}

function safePushState(state: unknown, url: string): void {
  try {
    window.history.pushState(state, '', url);
  } catch {
    // ignore History API restrictions in sandboxed frames
  }
}

function routeToLiveOverlay(route: ParsedV3Route): MobileOverlayV3 {
  if (route.detailHash) {
    return { kind: 'detail', hash: route.detailHash, tab: route.detailTab };
  }
  if (route.modalAdd) return { kind: 'add' };
  if (route.section === 'settings') return { kind: 'settings' };
  if (route.section === 'logs') return { kind: 'logs' };
  return { kind: 'none' };
}

export const App: React.FC = () => {
  const viewportMode = useViewportMode();
  const initialRoute = useMemo(() => parseV3Hash(), []);
  const initialExplicitUrl = useMemo(() => hasExplicitUrlRoute(), []);
  const initialHistoryState = useMemo(
    () =>
      !(import.meta.env.DEV && initialRoute.isMock) && !initialExplicitUrl
        ? readQbHistoryState(window.history.state)
        : null,
    [initialRoute.isMock, initialExplicitUrl],
  );

  const dataMode = useQbtStore((s) => s.dataMode);
  const torrents = useQbtStore((s) => s.torrents);
  const appearance = useQbtStore((s) => s.appearance);
  const statusFilter = useQbtStore((s) => s.statusFilter);
  const categoryFilter = useQbtStore((s) => s.categoryFilter);
  const tagFilter = useQbtStore((s) => s.tagFilter);
  const trackerFilter = useQbtStore((s) => s.trackerFilter);
  const activityFilter = useQbtStore((s) => s.activityFilter);
  const savePathFilter = useQbtStore((s) => s.savePathFilter);
  const searchQuery = useQbtStore((s) => s.searchQuery);
  const sortKey = useQbtStore((s) => s.sortKey);
  const sortDir = useQbtStore((s) => s.sortDir);
  const setThemePref = useQbtStore((s) => s.setThemePref);

  const resolvedTheme = useResolvedTheme(appearance.themePref);

  const [isMockMode, setIsMockMode] = useState<boolean>(() => {
    const mockOn = import.meta.env.DEV ? initialRoute.isMock : false;
    if (import.meta.env.DEV) setMockNetworkBlocked(mockOn);
    return mockOn;
  });
  const [authState, setAuthState] = useState<AuthState>(
    import.meta.env.DEV && initialRoute.isMock
      ? initialRoute.isLoginPath
        ? 'unauthenticated'
        : 'authenticated'
      : 'checking',
  );
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [probeError, setProbeError] = useState<string | null>(null);
  const [probeRetryNonce, setProbeRetryNonce] = useState(0);

  const [activeSection, setActiveSection] = useState<NavSection>(
    initialHistoryState?.section ?? initialRoute.section,
  );
  const [mobileTab, setMobileTab] = useState<MobileTab>(
    initialHistoryState?.mobileTab ?? initialRoute.mobileTab,
  );
  const [showAddModal, setShowAddModal] = useState<boolean>(
    initialHistoryState ? initialHistoryState.overlay.kind === 'add' : Boolean(initialRoute.modalAdd),
  );
  const [mobileSheetHash, setMobileSheetHash] = useState<string | null>(null);
  const [freezeWave, setFreezeWave] = useState<boolean>(Boolean(initialRoute.freeze));
  const [mobileScrollTop, setMobileScrollTop] = useState<number | undefined>(
    initialRoute.scrollTop,
  );
  const [mobileOverlay, setMobileOverlay] = useState<MobileOverlayV3>(
    initialHistoryState?.overlay ?? { kind: 'none' },
  );

  const isMockModeRef = useRef(isMockMode);
  isMockModeRef.current = isMockMode;
  const activeSectionRef = useRef(activeSection);
  activeSectionRef.current = activeSection;
  const mobileTabRef = useRef(mobileTab);
  mobileTabRef.current = mobileTab;
  const mobileOverlayRef = useRef(mobileOverlay);
  mobileOverlayRef.current = mobileOverlay;
  const lastBackedEntryIdRef = useRef<number | null>(null);

  const buildHash = useCallback(
    (path: string, extra?: string) => {
      const qs = new URLSearchParams();
      if (import.meta.env.DEV && isMockMode) qs.set('mock', '1');
      if (extra) {
        for (const [k, v] of new URLSearchParams(extra).entries()) {
          qs.set(k, v);
        }
      }
      const q = qs.toString();
      return q ? `#/${path}?${q}` : `#/${path}`;
    },
    [isMockMode],
  );

  const applyRouteState = useCallback((route: ParsedV3Route, preserveLiveHistory = false) => {
    const store = useQbtStore.getState();

    const nextMock = import.meta.env.DEV ? route.isMock : false;
    if (import.meta.env.DEV) setMockNetworkBlocked(nextMock);
    setIsMockMode(nextMock);

    if (route.theme) store.setThemePref(route.theme);
    if (route.view) store.setViewMode(route.view);
    if (route.waveCollapsed !== undefined) store.setWaveformCollapsed(route.waveCollapsed);
    store.setFilterDrawerOpen(Boolean(route.filterOpen));

    if (import.meta.env.DEV && route.isMock) {
      setActiveSection(route.section);
      setMobileTab(route.mobileTab);
      setShowAddModal(Boolean(route.modalAdd));
      setFreezeWave(Boolean(route.freeze));
      setMobileScrollTop(route.scrollTop);
      setAuthState(route.isLoginPath ? 'unauthenticated' : 'authenticated');
      void store.loadDataset(route.dataset ?? 'reference').then(() => {
        if (route.dlBytes !== undefined || route.upBytes !== undefined) {
          const curr = useQbtStore.getState().serverState;
          store.setOverrideSpeeds(
            route.dlBytes !== undefined ? route.dlBytes : curr.dl_info_speed,
            route.upBytes !== undefined ? route.upBytes : curr.up_info_speed,
          );
        }

        const currentTorrents = useQbtStore.getState().torrents;
        const targetHash = route.detailHash || currentTorrents[0]?.hash;

        if (route.batch && currentTorrents.length >= 3) {
          store.enterBatchMode([
            currentTorrents[0].hash,
            currentTorrents[1].hash,
            currentTorrents[3]?.hash ?? currentTorrents[2].hash,
          ]);
        } else if (!route.batch) {
          store.exitBatchMode();
        }

        if (route.detailOpen && targetHash) {
          store.openDetail(targetHash, route.detailTab ?? 'general');
          setMobileOverlay({ kind: 'detail', hash: targetHash, tab: route.detailTab ?? 'general' });
        } else if (route.modalAdd) {
          store.closeDetail();
          setMobileOverlay({ kind: 'add' });
        } else if (route.section === 'settings') {
          store.closeDetail();
          setMobileOverlay({ kind: 'settings' });
        } else if (route.section === 'logs') {
          store.closeDetail();
          setMobileOverlay({ kind: 'logs' });
        } else {
          store.closeDetail();
          setMobileOverlay({ kind: 'none' });
        }
        setMobileSheetHash(route.sheet && targetHash ? targetHash : null);
      });
      return;
    }

    // Live mode: keep URL clean (never expose #/torrents?detail=... in address bar so mobile refresh
    // always requests the clean root document instead of paths rejected by qBittorrent's static server).
    setFreezeWave(false);
    setMobileScrollTop(route.scrollTop);

    const existingState = preserveLiveHistory ? readQbHistoryState(window.history.state) : null;
    if (existingState) {
      setActiveSection(existingState.section);
      setMobileTab(existingState.mobileTab);
      setMobileOverlay(existingState.overlay);
      setShowAddModal(existingState.overlay.kind === 'add');
      if (existingState.overlay.kind === 'detail') {
        store.openDetail(existingState.overlay.hash, existingState.overlay.tab);
      } else {
        store.closeDetail();
      }
      const cleanUrl = getCleanLiveUrl();
      if (
        window.location.hash ||
        `${window.location.pathname || '/'}${window.location.search}` !== cleanUrl
      ) {
        safeReplaceState(existingState, cleanUrl);
      }
      return;
    }

    const nextOverlay = routeToLiveOverlay(route);
    setActiveSection(route.section);
    setMobileTab(route.mobileTab);
    setShowAddModal(Boolean(route.modalAdd));
    setMobileOverlay(nextOverlay);
    if (nextOverlay.kind === 'detail') {
      store.openDetail(nextOverlay.hash, nextOverlay.tab);
    } else {
      store.closeDetail();
    }

    const baseState: QbHistoryState = {
      qbNav: true,
      entryId: nextHistoryEntryId(),
      section: route.section,
      mobileTab: route.mobileTab,
      overlay: nextOverlay,
      prevOverlay: { kind: 'none' },
      pushedOverlay: false,
    };
    safeReplaceState(baseState, getCleanLiveUrl());
  }, []);

  // Apply initial route on mount & respond to browser back/forward (popstate + hashchange)
  useEffect(() => {
    applyRouteState(initialRoute, !initialExplicitUrl);
  }, [applyRouteState, initialRoute, initialExplicitUrl]);

  useEffect(() => {
    const onHashChange = () => {
      applyRouteState(parseV3Hash(), false);
    };
    const onPopState = (event: PopStateEvent) => {
      if (!(import.meta.env.DEV && isMockModeRef.current)) {
        lastBackedEntryIdRef.current = null;
        const st = readQbHistoryState(event.state ?? window.history.state);
        if (st) {
          setActiveSection(st.section);
          setMobileTab(st.mobileTab);
          setMobileOverlay(st.overlay);
          setShowAddModal(st.overlay.kind === 'add');
          const store = useQbtStore.getState();
          if (st.overlay.kind === 'detail') {
            store.openDetail(st.overlay.hash, st.overlay.tab);
          } else {
            store.closeDetail();
          }
          const cleanUrl = getCleanLiveUrl();
          if (
            window.location.hash ||
            `${window.location.pathname || '/'}${window.location.search}` !== cleanUrl
          ) {
            safeReplaceState(st, cleanUrl);
          }
          return;
        }
        if (hasExplicitUrlRoute()) {
          applyRouteState(parseV3Hash(), false);
          return;
        }
        setMobileOverlay({ kind: 'none' });
        setShowAddModal(false);
        useQbtStore.getState().closeDetail();
        return;
      }
      applyRouteState(parseV3Hash(), false);
    };
    window.addEventListener('hashchange', onHashChange);
    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('hashchange', onHashChange);
      window.removeEventListener('popstate', onPopState);
    };
  }, [applyRouteState]);

  // Live mode bootstrap: probe HTTP-Only SID session & wire 403 unauthorized handler
  useEffect(() => {
    if (import.meta.env.DEV && isMockMode) {
      setMockNetworkBlocked(true);
      setUnauthorizedHandler(null);
      return;
    }
    if (import.meta.env.DEV) {
      setMockNetworkBlocked(false);
    }

    let cancelled = false;
    const probeController = new AbortController();

    setUnauthorizedHandler(() => {
      useQbtStore.getState().resetLiveSession();
      setMobileOverlay({ kind: 'none' });
      setShowAddModal(false);
      setAuthNotice('会话已失效或已被服务端终止，请重新登录。');
      setAuthState('unauthenticated');
    });

    (async () => {
      setAuthState('checking');
      setProbeError(null);
      const res = await qbtApi.probeSession(probeController.signal);
      if (cancelled) return;
      if (res.status === 'authenticated') {
        const store = useQbtStore.getState();
        store.initLiveMode(res.appVersion, res.apiVersion);
        await store.syncLive(false);
        if (cancelled) return;
        void store.fetchLivePreferences();
        setAuthNotice(null);
        setProbeError(null);
        setAuthState('authenticated');
      } else if (res.status === 'unauthenticated') {
        useQbtStore.getState().resetLiveSession();
        setProbeError(null);
        setAuthState('unauthenticated');
      } else {
        setProbeError(res.error);
        setAuthState('network_error');
      }
    })();

    return () => {
      cancelled = true;
      probeController.abort();
      setUnauthorizedHandler(null);
    };
  }, [isMockMode, probeRetryNonce]);

  // Live API incremental polling with visibility awareness and exponential backoff on failures
  useEffect(() => {
    if ((import.meta.env.DEV && isMockMode) || authState !== 'authenticated') return;
    let stopped = false;
    let timer: number | undefined;

    const getDelayMs = () => {
      const errs = useQbtStore.getState().consecutiveSyncErrors;
      const hidden = document.visibilityState === 'hidden';
      if (errs <= 0) return hidden ? 10000 : 1500;
      const backoff = LIVE_SYNC_BACKOFF_MS[Math.min(errs, LIVE_SYNC_BACKOFF_MS.length - 1)];
      return hidden ? Math.max(backoff, 10000) : backoff;
    };

    const scheduleNext = () => {
      if (stopped) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(async () => {
        if (stopped) return;
        await useQbtStore.getState().syncLive(false);
        scheduleNext();
      }, getDelayMs());
    };

    const onVisibility = () => {
      if (stopped) return;
      if (document.visibilityState !== 'hidden') {
        window.clearTimeout(timer);
        void useQbtStore
          .getState()
          .syncLive(false)
          .finally(() => scheduleNext());
      } else {
        scheduleNext();
      }
    };

    scheduleNext();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [isMockMode, authState]);

  // Dev-only 1-second mock waveform ring-buffer update (completely disabled in live/production)
  const tickPhaseRef = useRef(0);
  const mockWaveformTick = useCallback(() => {
    if (!import.meta.env.DEV || !isMockMode || dataMode !== 'mock' || freezeWave) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const wf = useWaveformStore.getState();
    if (wf.idleMode) return;

    tickPhaseRef.current += 1;
    const t = tickPhaseRef.current;
    const baseDl = 51.0 + Math.sin(t * 0.42) * 8.5 + Math.cos(t * 0.17) * 5.2;
    const baseUp = 16.7 + Math.sin(t * 0.35 + 1.1) * 3.1 + Math.cos(t * 0.21) * 1.8;
    wf.pushSample(Math.max(4, baseDl), Math.max(1.5, baseUp));
  }, [isMockMode, dataMode, freezeWave]);

  useVisibilityPolling(
    mockWaveformTick,
    1000,
    6000,
    Boolean(import.meta.env.DEV && isMockMode && dataMode === 'mock' && !freezeWave),
  );

  // Memoized filter & sort pipeline (supports up to 10,000 torrents smoothly)
  const filteredTorrents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const sp = savePathFilter.trim().toLowerCase();
    const useSmart = appearance.smartNameParsing;

    const list = torrents.filter((t) => {
      if (!matchesStatusFilter(t, statusFilter)) return false;
      if (categoryFilter && t.category !== categoryFilter) return false;
      if (tagFilter && !t.tags.includes(tagFilter)) return false;
      if (trackerFilter && extractHost(t.tracker) !== trackerFilter) return false;
      if (activityFilter === 'active' && t.dlspeed === 0 && t.upspeed === 0) return false;
      if (activityFilter === 'inactive' && (t.dlspeed > 0 || t.upspeed > 0)) return false;
      if (sp && !t.save_path.toLowerCase().includes(sp)) return false;
      if (q) {
        const rawMatch = t.name.toLowerCase().includes(q);
        const catMatch = t.category.toLowerCase().includes(q);
        if (!rawMatch && !catMatch) {
          const parsedTitle = parseTorrentName(t.name, useSmart).title.toLowerCase();
          if (!parsedTitle.includes(q)) return false;
        }
      }
      return true;
    });

    if (sortKey === 'order') {
      return sortDir === 'asc' ? list : [...list].reverse();
    }

    return [...list].sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'name') {
        cmp = a.name.localeCompare(b.name);
      } else if (sortKey === 'state') {
        cmp = a.state.localeCompare(b.state);
      } else {
        cmp = (a[sortKey] as number) - (b[sortKey] as number);
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [
    torrents,
    statusFilter,
    categoryFilter,
    tagFilter,
    trackerFilter,
    activityFilter,
    savePathFilter,
    searchQuery,
    sortKey,
    sortDir,
    appearance.smartNameParsing,
  ]);

  const toggleLightDark = () => {
    setThemePref(resolvedTheme === 'light' ? 'dark' : 'light');
  };

  const handleLogin = useCallback(
    async (username: string, password: string): Promise<{ ok: boolean; error?: string }> => {
      if (import.meta.env.DEV && isMockMode) {
        setAuthNotice(null);
        setAuthState('authenticated');
        setActiveSection('torrents');
        window.location.hash = buildHash('torrents');
        return { ok: true };
      }

      const res = await qbtApi.login(username, password);
      if (!res.ok) return res;

      const probe = await qbtApi.probeSession();
      if (probe.status === 'network_error') {
        return { ok: false, error: probe.error };
      }
      if (probe.status === 'unauthenticated') {
        return { ok: false, error: '登录 Cookie 未生效，请确认浏览器允许同源 Cookie。' };
      }

      const store = useQbtStore.getState();
      store.initLiveMode(probe.appVersion, probe.apiVersion);
      await store.syncLive(false);
      void store.fetchLivePreferences();
      setAuthNotice(null);
      setProbeError(null);
      setAuthState('authenticated');
      setActiveSection('torrents');
      setMobileTab('torrents');
      setMobileOverlay({ kind: 'none' });
      setShowAddModal(false);
      lastBackedEntryIdRef.current = null;
      const baseState: QbHistoryState = {
        qbNav: true,
        entryId: nextHistoryEntryId(),
        section: 'torrents',
        mobileTab: 'torrents',
        overlay: { kind: 'none' },
        prevOverlay: { kind: 'none' },
        pushedOverlay: false,
      };
      safeReplaceState(baseState, getCleanLiveUrl());
      return { ok: true };
    },
    [isMockMode, buildHash],
  );

  const handleLogout = useCallback(async () => {
    if (!isMockMode) {
      useQbtStore.getState().resetLiveSession();
      await qbtApi.logout();
    }
    setAuthNotice(null);
    setAuthState('unauthenticated');
    setActiveSection('torrents');
    setMobileTab('torrents');
    setMobileOverlay({ kind: 'none' });
    setShowAddModal(false);
    lastBackedEntryIdRef.current = null;
    if (import.meta.env.DEV && isMockMode) {
      window.location.hash = buildHash('login');
    } else {
      const baseState: QbHistoryState = {
        qbNav: true,
        entryId: nextHistoryEntryId(),
        section: 'torrents',
        mobileTab: 'torrents',
        overlay: { kind: 'none' },
        prevOverlay: { kind: 'none' },
        pushedOverlay: false,
      };
      safeReplaceState(baseState, getCleanLiveUrl());
    }
  }, [isMockMode, buildHash]);

  const handleMobileTabChange = useCallback(
    (tab: MobileTab) => {
      setMobileTab(tab);
      setMobileOverlay({ kind: 'none' });
      lastBackedEntryIdRef.current = null;
      if (import.meta.env.DEV && isMockModeRef.current) {
        safeReplaceState(null, buildHash(tab));
        return;
      }
      const nextState: QbHistoryState = {
        qbNav: true,
        entryId: nextHistoryEntryId(),
        section: tab === 'more' ? 'torrents' : tab,
        mobileTab: tab,
        overlay: { kind: 'none' },
        prevOverlay: { kind: 'none' },
        pushedOverlay: false,
      };
      safeReplaceState(nextState, getCleanLiveUrl());
    },
    [buildHash],
  );

  const handleMobileOverlayChange = useCallback(
    (next: MobileOverlayV3) => {
      if (import.meta.env.DEV && isMockModeRef.current) {
        setMobileOverlay(next);
        if (next.kind === 'detail') {
          const extra =
            next.tab && next.tab !== 'general'
              ? `detail=${encodeURIComponent(next.hash)}&tab=${next.tab}`
              : `detail=${encodeURIComponent(next.hash)}`;
          safePushState({ qbOverlay: true }, buildHash('torrents', extra));
        } else if (next.kind === 'add') {
          safePushState({ qbOverlay: true }, buildHash('torrents', 'modal=add'));
        } else if (next.kind === 'settings') {
          safePushState({ qbOverlay: true }, buildHash('settings'));
        } else if (next.kind === 'logs') {
          safePushState({ qbOverlay: true }, buildHash('logs'));
        } else {
          const st = window.history.state as { qbOverlay?: boolean } | null;
          if (st?.qbOverlay) {
            window.history.back();
          } else {
            safeReplaceState(null, buildHash(mobileTabRef.current));
          }
        }
        return;
      }

      const cleanUrl = getCleanLiveUrl();
      if (next.kind !== 'none') {
        const prevOverlay = mobileOverlayRef.current;
        const currTab = mobileTabRef.current;
        const nextSection: NavSection =
          next.kind === 'settings'
            ? 'settings'
            : next.kind === 'logs'
              ? 'logs'
              : activeSectionRef.current;
        setMobileOverlay(next);
        lastBackedEntryIdRef.current = null;
        const pushedState: QbHistoryState = {
          qbNav: true,
          entryId: nextHistoryEntryId(),
          section: nextSection,
          mobileTab: currTab,
          overlay: next,
          prevOverlay,
          pushedOverlay: true,
        };
        safePushState(pushedState, cleanUrl);
        return;
      }

      const st = readQbHistoryState(window.history.state);
      if (st?.pushedOverlay) {
        if (lastBackedEntryIdRef.current === st.entryId) return;
        lastBackedEntryIdRef.current = st.entryId;
        setMobileOverlay(st.prevOverlay);
        window.history.back();
      } else {
        setMobileOverlay({ kind: 'none' });
        const baseState: QbHistoryState = {
          qbNav: true,
          entryId: nextHistoryEntryId(),
          section: activeSectionRef.current,
          mobileTab: mobileTabRef.current,
          overlay: { kind: 'none' },
          prevOverlay: { kind: 'none' },
          pushedOverlay: false,
        };
        safeReplaceState(baseState, cleanUrl);
      }
    },
    [buildHash],
  );

  const handleDesktopSectionSelect = useCallback(
    (sec: NavSection) => {
      const prevSection = activeSectionRef.current;
      setActiveSection(sec);
      setMobileTab(sectionToMobileTab(sec));
      if (import.meta.env.DEV && isMockModeRef.current) {
        window.location.hash = buildHash(sec);
        return;
      }
      const nextState: QbHistoryState = {
        qbNav: true,
        entryId: nextHistoryEntryId(),
        section: sec,
        mobileTab: sectionToMobileTab(sec),
        overlay: { kind: 'none' },
        prevOverlay: { kind: 'none' },
        pushedOverlay: false,
      };
      if (sec !== prevSection) {
        safePushState(nextState, getCleanLiveUrl());
      } else {
        safeReplaceState(nextState, getCleanLiveUrl());
      }
    },
    [buildHash],
  );

  // Checking existing session (prevents login flash when SID cookie is valid)
  if (authState === 'checking') {
    return (
      <div className="min-h-dvh-app w-full bg-[var(--color-background)] text-[var(--color-text-primary)] flex flex-col items-center justify-center gap-4">
        <BrandLogo size={40} />
        <div className="text-[14px] font-medium text-[var(--color-text-secondary)]">
          正在连接 qBittorrent…
        </div>
      </div>
    );
  }

  // Network / reverse-proxy outage on startup (do not misclassify 502/503 as wrong credentials)
  if (authState === 'network_error') {
    return (
      <div className="min-h-dvh-app w-full bg-[var(--color-background)] text-[var(--color-text-primary)] flex items-center justify-center p-6">
        <div className="w-full max-w-[440px] border-2 border-[var(--color-border-strong)] bg-[var(--color-surface)] p-7 space-y-5">
          <div className="flex items-center gap-3">
            <BrandLogo size={36} />
            <span className="font-display font-extrabold text-[22px] tracking-[-0.03em]">
              qBittorrent
            </span>
          </div>
          <div className="border-t border-[var(--color-border)] pt-5 space-y-2">
            <div className="inline-flex items-center gap-2 text-[15px] font-bold text-[var(--color-accent-text)]">
              <IconWarningTriangle size={16} className="text-[var(--color-accent)]" />
              <span>连接异常</span>
            </div>
            <p className="text-[14px] text-[var(--color-text-secondary)] leading-relaxed">
              {probeError || '无法连接到 qBittorrent 服务，请确认服务或反向代理运行正常。'}
            </p>
          </div>
          <div className="flex items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => setProbeRetryNonce((n) => n + 1)}
              className="h-10 px-5 bg-[var(--color-cta-bg)] text-[var(--color-cta-text)] hover:bg-[var(--color-accent)] hover:text-white text-[14px] font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors"
            >
              <IconRefresh size={14} />
              <span>重试连接</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthNotice(probeError);
                setAuthState('unauthenticated');
              }}
              className="h-10 px-4 border border-[var(--color-border-strong)] text-[14px] font-medium hover:bg-[var(--color-surface-hover)] cursor-pointer"
            >
              前往登录
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (authState === 'unauthenticated') {
    return (
      <LoginViewV3
        resolvedTheme={resolvedTheme}
        onToggleTheme={toggleLightDark}
        onLogin={handleLogin}
        isLiveMode={!isMockMode}
        notice={authNotice}
      />
    );
  }

  // Dedicated Independent Mobile Architecture (< 768px) — Reference Image B
  if (viewportMode === 'mobile') {
    return (
      <MobileShellV3
        activeTab={mobileTab}
        onChangeTab={handleMobileTabChange}
        overlay={mobileOverlay}
        onChangeOverlay={handleMobileOverlayChange}
        filteredTorrents={filteredTorrents}
        onLogout={() => {
          void handleLogout();
        }}
        sheetHash={mobileSheetHash}
        onChangeSheetHash={setMobileSheetHash}
        initialScrollTop={mobileScrollTop}
      />
    );
  }

  // Dedicated Tablet (768–1023px) & Desktop (>= 1024px) Architecture — Reference Image A
  return (
    <DesktopTabletShellV3
      mode={viewportMode}
      activeSection={activeSection}
      onSelectSection={handleDesktopSectionSelect}
      filteredTorrents={filteredTorrents}
      resolvedTheme={resolvedTheme}
      onToggleTheme={toggleLightDark}
      onLogout={() => {
        void handleLogout();
      }}
      showAddModal={showAddModal}
      onOpenAddModal={() => setShowAddModal(true)}
      onCloseAddModal={() => setShowAddModal(false)}
    />
  );
};
