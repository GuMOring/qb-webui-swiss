import { useEffect, useRef, useState } from 'react';
import type {
  InspectorTab,
  PeerInfo,
  TorrentFile,
  TorrentInfo,
  TorrentProperties,
  TrackerInfo,
} from '../types/qbt';
import { mapRawPeer, qbtApi } from '../api/qbtClient';
import { useQbtStore } from '../stores/useQbtStore';

export interface SpeedSample {
  time: string;
  dl: number;
  up: number;
}

const EMPTY_PROPERTIES: TorrentProperties = {
  save_path: '',
  creation_date: 0,
  piece_size: 0,
  pieces_num: 0,
  pieces_have: 0,
  comment: '',
  created_by: '—',
  total_wasted: 0,
  total_uploaded: 0,
  total_downloaded: 0,
  dl_speed_avg: 0,
  up_speed_avg: 0,
  dl_limit: 0,
  up_limit: 0,
  time_elapsed: 0,
  seeding_time: 0,
  nb_connections: 0,
  nb_connections_limit: 0,
  share_ratio: 0,
  piece_states: [],
};

function createInitialSpeedHistory(dlBytes: number, upBytes: number): SpeedSample[] {
  const dl = Number((dlBytes / (1024 * 1024)).toFixed(2));
  const up = Number((upBytes / (1024 * 1024)).toFixed(2));
  return Array.from({ length: 16 }, (_, i) => ({
    time: i === 15 ? '现在' : `-${(15 - i) * 2}s`,
    dl: i === 15 ? dl : 0,
    up: i === 15 ? up : 0,
  }));
}

export function useTorrentDetail(
  torrent: TorrentInfo,
  activeTab: InspectorTab,
  onError?: (msg: string) => void,
) {
  const dataMode = useQbtStore((s) => s.dataMode);
  const [loading, setLoading] = useState(dataMode === 'live');
  const [properties, setProperties] = useState<TorrentProperties>(EMPTY_PROPERTIES);
  const [trackers, setTrackers] = useState<TrackerInfo[]>([]);
  const [peers, setPeers] = useState<PeerInfo[]>([]);
  const [files, setFiles] = useState<TorrentFile[]>([]);
  const [webSeeds, setWebSeeds] = useState<string[]>([]);
  const [speedHistory, setSpeedHistory] = useState<SpeedSample[]>(() =>
    createInitialSpeedHistory(torrent.dlspeed, torrent.upspeed),
  );

  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  const latestSpeedRef = useRef({ dl: torrent.dlspeed, up: torrent.upspeed });
  latestSpeedRef.current = { dl: torrent.dlspeed, up: torrent.upspeed };

  const peerRidRef = useRef(0);
  const peerMapRef = useRef<Map<string, PeerInfo>>(new Map());
  const loadedTabsRef = useRef<Set<InspectorTab>>(new Set());

  // Immediately clear all stale detail state & speed history when switching torrent hash
  useEffect(() => {
    peerRidRef.current = 0;
    peerMapRef.current.clear();
    loadedTabsRef.current.clear();

    if (import.meta.env.DEV && dataMode === 'mock') {
      let cancelled = false;
      void import('../data/mockData').then((m) => {
        if (cancelled) return;
        setProperties(m.getMockProperties(torrent));
        setTrackers(m.getMockTrackers(torrent));
        setPeers(m.MOCK_PEERS);
        setFiles(m.MOCK_FILES);
        setWebSeeds(m.MOCK_HTTP_SOURCES);
        setSpeedHistory(m.MOCK_SPEED_HISTORY);
        setLoading(false);
      });
      return () => {
        cancelled = true;
      };
    }

    setProperties(EMPTY_PROPERTIES);
    setTrackers([]);
    setPeers([]);
    setFiles([]);
    setWebSeeds([]);
    setSpeedHistory(createInitialSpeedHistory(latestSpeedRef.current.dl, latestSpeedRef.current.up));
    setLoading(true);
  }, [dataMode, torrent.hash]);

  // Steady 2s speed sampling in Live mode so speed chart continues ticking even at constant speed
  useEffect(() => {
    if (dataMode !== 'live') return;
    const timer = window.setInterval(() => {
      const dl = Number((latestSpeedRef.current.dl / (1024 * 1024)).toFixed(2));
      const up = Number((latestSpeedRef.current.up / (1024 * 1024)).toFixed(2));
      const now = new Date();
      const label = `${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
      setSpeedHistory((prev) => [...prev.slice(1), { time: label, dl, up }]);
    }, 2000);
    return () => window.clearInterval(timer);
  }, [dataMode, torrent.hash]);

  // Per-tab on-demand polling with AbortController, visibility throttling, and incremental torrentPeers rid
  useEffect(() => {
    if (dataMode !== 'live') return;

    // 'speed' tab relies solely on torrent.dlspeed / torrent.upspeed from maindata sync
    if (activeTab === 'speed') {
      setLoading(false);
      return;
    }

    let disposed = false;
    let timer: number | undefined;
    let activeController: AbortController | null = null;
    const hash = torrent.hash;

    if (!loadedTabsRef.current.has(activeTab)) {
      setLoading(true);
    }

    const pollOnce = async () => {
      if (disposed) return;
      activeController?.abort();
      const controller = new AbortController();
      activeController = controller;

      try {
        if (activeTab === 'general') {
          const props = await qbtApi.getTorrentGeneral(hash, controller.signal);
          if (disposed || controller.signal.aborted) return;
          setProperties(props);
        } else if (activeTab === 'trackers') {
          const list = await qbtApi.getTorrentTrackers(hash, controller.signal);
          if (disposed || controller.signal.aborted) return;
          setTrackers(list);
        } else if (activeTab === 'files') {
          const list = await qbtApi.getTorrentFiles(hash, controller.signal);
          if (disposed || controller.signal.aborted) return;
          setFiles(list);
        } else if (activeTab === 'peers') {
          const data = await qbtApi.getTorrentPeers(hash, peerRidRef.current, controller.signal);
          if (disposed || controller.signal.aborted) return;
          if (data.full_update) {
            peerMapRef.current.clear();
          }
          if (Array.isArray(data.peers_removed)) {
            for (const key of data.peers_removed) peerMapRef.current.delete(key);
          }
          if (data.peers && typeof data.peers === 'object') {
            for (const [key, rawPeer] of Object.entries(data.peers)) {
              const prev = peerMapRef.current.get(key);
              peerMapRef.current.set(key, mapRawPeer(rawPeer, prev));
            }
          }
          if (typeof data.rid === 'number' && Number.isFinite(data.rid)) {
            peerRidRef.current = data.rid;
          }
          setPeers(Array.from(peerMapRef.current.values()));
        } else if (activeTab === 'http') {
          const list = await qbtApi.getTorrentWebSeeds(hash, controller.signal);
          if (disposed || controller.signal.aborted) return;
          setWebSeeds(list);
        }

        loadedTabsRef.current.add(activeTab);
        setLoading(false);
      } catch (err) {
        if (disposed || (err instanceof DOMException && err.name === 'AbortError')) return;
        setLoading(false);
      }
    };

    const scheduleNext = () => {
      if (disposed) return;
      window.clearTimeout(timer);
      const delay = document.visibilityState === 'hidden' ? 15000 : 2500;
      timer = window.setTimeout(async () => {
        await pollOnce();
        scheduleNext();
      }, delay);
    };

    const onVisibility = () => {
      if (disposed) return;
      if (document.visibilityState !== 'hidden') {
        window.clearTimeout(timer);
        void pollOnce().finally(scheduleNext);
      } else {
        scheduleNext();
      }
    };

    void pollOnce().finally(scheduleNext);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      disposed = true;
      window.clearTimeout(timer);
      activeController?.abort();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [dataMode, torrent.hash, activeTab]);

  const changeFilesPriority = async (indices: number[], priority: 0 | 1 | 6 | 7) => {
    if (indices.length === 0) return;
    const idSet = new Set(indices);
    const snapshot = new Map<number, 0 | 1 | 6 | 7>();

    setFiles((prev) =>
      prev.map((f) => {
        if (!idSet.has(f.index)) return f;
        snapshot.set(f.index, f.priority);
        return { ...f, priority };
      }),
    );

    if (dataMode === 'live') {
      try {
        await qbtApi.setFilePriority(torrent.hash, indices, priority);
      } catch (err) {
        // Rollback optimistic update on failure
        setFiles((prev) =>
          prev.map((f) => {
            const oldPrio = snapshot.get(f.index);
            return oldPrio !== undefined ? { ...f, priority: oldPrio } : f;
          }),
        );
        const msg = `修改文件优先级失败：${err instanceof Error ? err.message : '请求异常'}`;
        onErrorRef.current?.(msg);
      }
    }
  };

  const changeFilePriority = async (index: number, priority: 0 | 1 | 6 | 7) => {
    await changeFilesPriority([index], priority);
  };

  const renameTorrentFile = async (index: number, oldPath: string, newPath: string) => {
    const trimmed = newPath.trim();
    if (!trimmed || trimmed === oldPath) return;

    setFiles((prev) => prev.map((f) => (f.index === index ? { ...f, name: trimmed } : f)));

    if (dataMode === 'live') {
      try {
        await qbtApi.renameFile(torrent.hash, oldPath, trimmed);
      } catch (err) {
        // Rollback optimistic rename on failure
        setFiles((prev) => prev.map((f) => (f.index === index ? { ...f, name: oldPath } : f)));
        const msg = `重命名文件失败：${err instanceof Error ? err.message : '请求异常'}`;
        onErrorRef.current?.(msg);
      }
    }
  };

  return {
    loading,
    properties,
    trackers,
    peers,
    files,
    webSeeds,
    speedHistory,
    changeFilePriority,
    changeFilesPriority,
    renameTorrentFile,
  };
}
