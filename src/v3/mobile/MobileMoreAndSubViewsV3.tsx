import React, { useEffect, useRef, useState } from 'react';
import type { ServerState, ThemePreference, TorrentInfo } from '../../types/qbt';
import { qbtApi, type QbtLogEntry, type RssFeedNode, type SearchResultItem } from '../../api/qbtClient';
import { useQbtStore } from '../../stores/useQbtStore';
import { formatBytes, formatSpeedZero } from '../../utils/format';
import { parseTorrentName } from '../../utils/parseTorrentName';
import { IconBack, IconChevronRight, IconSearch } from '../../components/ui/Icons';

function sleepAbortable(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = window.setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      window.clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

export const MobileRssV3: React.FC = () => {
  const dataMode = useQbtStore((s) => s.dataMode);
  const addTorrent = useQbtStore((s) => s.addTorrent);
  const prefs = useQbtStore((s) => s.prefs);
  const [feeds, setFeeds] = useState<RssFeedNode[]>([]);
  const [loading, setLoading] = useState(dataMode === 'live');
  const [msg, setMsg] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);

  const load = async (signal?: AbortSignal) => {
    if (import.meta.env.DEV && dataMode === 'mock') {
      setFeeds([
        {
          name: 'Debian CD',
          path: 'Debian CD',
          url: '',
          articles: [
            { id: '1', title: 'debian-13.2.0-amd64-BD-1.iso', date: '今日 09:12', torrentURL: '' },
            { id: '2', title: 'debian-13.2.0-arm64-netinst.iso', date: '今日 08:40', torrentURL: '' },
          ],
        },
      ]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const list = await qbtApi.getRssFeeds(signal);
      if (!signal?.aborted) setFeeds(list);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setIsError(true);
      setMsg(`加载 RSS 失败：${err instanceof Error ? err.message : '请求异常'}`);
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [dataMode]);

  const allArticles = feeds.flatMap((f) => f.articles.map((a) => ({ ...a, feed: f.name })));

  return (
    <div className="flex-1 overflow-y-auto px-4 py-5">
      <div className="pb-3.5 border-b-2 border-[var(--color-border-strong)] flex items-end justify-between">
        <h1 className="font-display font-extrabold text-[30px] leading-none tracking-[-0.04em]">RSS</h1>
        <button
          type="button"
          onClick={async () => {
            if (dataMode !== 'live') return;
            setMsg(null);
            setIsError(false);
            try {
              const settled = await Promise.allSettled(
                feeds.map((f) => qbtApi.refreshRssItem(f.path)),
              );
              const failed = settled.filter((r) => r.status === 'rejected').length;
              await load();
              if (failed > 0) {
                setIsError(true);
                setMsg(`已刷新，${failed} 个订阅源失败`);
              } else {
                setMsg('已刷新全部订阅');
              }
            } catch (err) {
              setIsError(true);
              setMsg(`刷新失败：${err instanceof Error ? err.message : '请求异常'}`);
            }
          }}
          className="h-9 px-3.5 bg-[var(--color-cta-bg)] text-[var(--color-cta-text)] text-[13px] font-semibold cursor-pointer"
        >
          刷新订阅
        </button>
      </div>
      {msg && (
        <div
          role={isError ? 'alert' : 'status'}
          className={`pt-2.5 text-[12.5px] ${
            isError ? 'text-[var(--color-accent-text)] font-semibold' : 'text-[var(--color-text-secondary)]'
          }`}
        >
          {msg}
        </div>
      )}
      {loading ? (
        <div className="py-12 text-center text-[14px] text-[var(--color-text-secondary)]">正在加载…</div>
      ) : allArticles.length === 0 ? (
        <div className="py-12 text-center text-[14px] text-[var(--color-text-secondary)]">暂无 RSS 订阅条目</div>
      ) : (
        <div className="divide-y divide-[var(--color-border-subtle)]">
          {allArticles.slice(0, 60).map((a) => (
            <div key={`${a.feed}-${a.id}`} className="py-4 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[12px] text-[var(--color-text-tertiary)]">
                  {a.feed} · {a.date}
                </div>
                <div className="text-[15.5px] font-semibold mt-0.5 break-all">{a.title}</div>
              </div>
              <button
                type="button"
                disabled={!a.torrentURL}
                onClick={async () => {
                  setMsg(null);
                  setIsError(false);
                  try {
                    await addTorrent({
                      urls: a.torrentURL,
                      files: [],
                      savePath: prefs?.save_path ?? '',
                      category: '',
                      tags: '',
                      contentLayout: prefs?.torrent_content_layout ?? 'Original',
                      dlLimit: 0,
                      upLimit: 0,
                      stopCondition: 'None',
                      autoTmm: prefs?.auto_tmm_enabled ?? false,
                      startImmediately: !(prefs?.start_paused_enabled ?? false),
                      skipChecking: false,
                      sequentialDownload: false,
                      firstLastPiecePrio: false,
                    });
                    setMsg(`已添加：${a.title}`);
                  } catch (err) {
                    setIsError(true);
                    setMsg(`添加失败：${err instanceof Error ? err.message : '请求异常'}`);
                  }
                }}
                className="h-10 px-4 border border-[var(--color-border-strong)] disabled:opacity-40 text-[13px] font-semibold shrink-0 cursor-pointer"
              >
                下载
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const MobileSearchV3: React.FC<{
  torrents: TorrentInfo[];
  smartNameParsing: boolean;
  query: string;
  onQueryChange: (q: string) => void;
  onOpenDetail: (hash: string) => void;
}> = ({ torrents, smartNameParsing, query, onQueryChange, onOpenDetail }) => {
  const dataMode = useQbtStore((s) => s.dataMode);
  const addTorrent = useQbtStore((s) => s.addTorrent);
  const prefs = useQbtStore((s) => s.prefs);

  const [scope, setScope] = useState<'local' | 'plugin'>('local');
  const [pluginResults, setPluginResults] = useState<SearchResultItem[]>([]);
  const [searching, setSearching] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);

  const searchAbortRef = useRef<AbortController | null>(null);
  const activeSearchIdRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      searchAbortRef.current?.abort();
      if (activeSearchIdRef.current !== null) {
        const id = activeSearchIdRef.current;
        activeSearchIdRef.current = null;
        void qbtApi.stopAndDeleteSearch(id);
      }
    };
  }, []);

  const localMatches = torrents
    .filter((t) => !query.trim() || t.name.toLowerCase().includes(query.trim().toLowerCase()))
    .slice(0, 40);

  const runPluginSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (scope !== 'plugin' || !query.trim() || dataMode !== 'live') return;
    searchAbortRef.current?.abort();
    const controller = new AbortController();
    searchAbortRef.current = controller;

    setSearching(true);
    setStatusMsg(null);
    setIsError(false);

    let searchId: number | null = null;
    try {
      searchId = await qbtApi.startSearch(query.trim(), 'enabled', 'all', controller.signal);
      activeSearchIdRef.current = searchId;
      for (let i = 0; i < 12; i++) {
        await sleepAbortable(700, controller.signal);
        const res = await qbtApi.getSearchResults(searchId, controller.signal);
        if (controller.signal.aborted) break;
        setPluginResults(res.results || []);
        if (res.status === 'Stopped') break;
      }
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) {
        setIsError(true);
        setStatusMsg(
          err instanceof Error
            ? err.message
            : '搜索失败（请确认服务端已启用搜索插件）',
        );
      }
    } finally {
      if (searchId !== null) {
        if (activeSearchIdRef.current === searchId) activeSearchIdRef.current = null;
        await qbtApi.stopAndDeleteSearch(searchId);
      }
      if (!controller.signal.aborted) {
        setSearching(false);
      }
    }
  };

  return (
    <div className="flex-1 overflow-y-auto px-4 py-5">
      <div className="pb-3.5 border-b-2 border-[var(--color-border-strong)]">
        <h1 className="font-display font-extrabold text-[30px] leading-none tracking-[-0.04em]">搜索</h1>
      </div>

      <form onSubmit={runPluginSearch} className="py-4 space-y-3 border-b border-[var(--color-border)]">
        <div className="relative">
          <IconSearch size={18} className="absolute left-3.5 top-3.5 text-[var(--color-text-tertiary)]" />
          <input
            type="search"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder={scope === 'local' ? '搜索本地传输任务…' : '输入关键词回车执行插件搜索…'}
            className="w-full h-12 pl-11 pr-4 bg-[var(--color-surface)] border border-[var(--color-border-strong)] outline-none"
          />
        </div>
        <div className="grid grid-cols-2 border border-[var(--color-border-strong)]">
          <button
            type="button"
            onClick={() => setScope('local')}
            className={`h-10 text-[14px] font-semibold cursor-pointer ${
              scope === 'local'
                ? 'bg-[var(--color-cta-bg)] text-[var(--color-cta-text)]'
                : 'text-[var(--color-text-primary)]'
            }`}
          >
            本地任务 ({localMatches.length})
          </button>
          <button
            type="button"
            onClick={() => setScope('plugin')}
            className={`h-10 text-[14px] font-semibold border-l border-[var(--color-border-strong)] cursor-pointer ${
              scope === 'plugin'
                ? 'bg-[var(--color-cta-bg)] text-[var(--color-cta-text)]'
                : 'text-[var(--color-text-primary)]'
            }`}
          >
            搜索插件
          </button>
        </div>
      </form>

      {statusMsg && (
        <div
          role={isError ? 'alert' : 'status'}
          className={`pt-3 text-[12.5px] ${
            isError ? 'text-[var(--color-accent-text)] font-semibold' : 'text-[var(--color-text-secondary)]'
          }`}
        >
          {statusMsg}
        </div>
      )}

      {scope === 'local' ? (
        <div className="divide-y divide-[var(--color-border-subtle)]">
          {localMatches.map((t) => {
            const p = parseTorrentName(t.name, smartNameParsing);
            return (
              <button
                key={t.hash}
                type="button"
                onClick={() => onOpenDetail(t.hash)}
                className="w-full py-3.5 text-left active:bg-[var(--color-surface-hover)] cursor-pointer"
              >
                <div className="font-editorial-title font-bold text-[17px] truncate">{p.title}</div>
                <div className="text-[13px] text-[var(--color-text-secondary)] truncate mt-0.5">
                  {t.name}
                </div>
              </button>
            );
          })}
        </div>
      ) : searching ? (
        <div className="py-10 text-center text-[14px] text-[var(--color-text-secondary)]">正在搜索插件…</div>
      ) : pluginResults.length === 0 ? (
        <div className="py-10 text-center text-[14px] text-[var(--color-text-secondary)]">
          输入关键词并提交以调用服务端搜索插件
        </div>
      ) : (
        <div className="divide-y divide-[var(--color-border-subtle)]">
          {pluginResults.map((r, i) => (
            <div key={`${r.fileName}-${i}`} className="py-3.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[15px] font-semibold break-words">{r.fileName}</div>
                <div className="text-[12.5px] text-[var(--color-text-secondary)] mt-0.5 type-numeric">
                  {formatBytes(r.fileSize)} · 做种 {r.nbSeeders}
                </div>
              </div>
              <button
                type="button"
                disabled={!r.fileUrl}
                onClick={async () => {
                  setStatusMsg(null);
                  setIsError(false);
                  try {
                    await addTorrent({
                      urls: r.fileUrl,
                      files: [],
                      savePath: prefs?.save_path ?? '',
                      category: '',
                      tags: '',
                      contentLayout: prefs?.torrent_content_layout ?? 'Original',
                      dlLimit: 0,
                      upLimit: 0,
                      stopCondition: 'None',
                      autoTmm: prefs?.auto_tmm_enabled ?? false,
                      startImmediately: !(prefs?.start_paused_enabled ?? false),
                      skipChecking: false,
                      sequentialDownload: false,
                      firstLastPiecePrio: false,
                    });
                    setStatusMsg(`已提交下载：${r.fileName}`);
                  } catch (err) {
                    setIsError(true);
                    setStatusMsg(`下载失败：${err instanceof Error ? err.message : '请求异常'}`);
                  }
                }}
                className="h-9 px-3.5 border border-[var(--color-border-strong)] disabled:opacity-40 text-[13px] font-semibold shrink-0 cursor-pointer"
              >
                下载
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const MobileMoreV3: React.FC<{
  serverState: ServerState;
  themePref: ThemePreference;
  onChangeTheme: (t: ThemePreference) => void;
  onToggleAltSpeed: () => Promise<void> | void;
  onOpenSettings: () => void;
  onOpenLogs: () => void;
  onLogout: () => void;
}> = ({
  serverState,
  themePref,
  onChangeTheme,
  onToggleAltSpeed,
  onOpenSettings,
  onOpenLogs,
  onLogout,
}) => (
  <div className="flex-1 overflow-y-auto px-4 py-5 space-y-6">
    <div className="pb-3.5 border-b-2 border-[var(--color-border-strong)]">
      <h1 className="font-display font-extrabold text-[30px] leading-none tracking-[-0.04em]">更多</h1>
      <div className="text-[13px] text-[var(--color-text-secondary)] mt-2 type-numeric">
        {serverState.connection_status === 'connected' ? '在线' : serverState.connection_status === 'firewalled' ? '防火墙受限' : '离线'} · DHT {serverState.dht_nodes} · 可用空间 {formatBytes(serverState.free_space_on_disk)}
      </div>
    </div>

    <section className="space-y-2">
      <div className="text-[12px] font-bold text-[var(--color-text-secondary)]">外观主题</div>
      <div className="grid grid-cols-3 border border-[var(--color-border-strong)]">
        {(
          [
            { id: 'light', label: '浅色' },
            { id: 'dark', label: '深色' },
            { id: 'system', label: '跟随系统' },
          ] as { id: ThemePreference; label: string }[]
        ).map((item, idx) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onChangeTheme(item.id)}
            className={`h-11 text-[14px] cursor-pointer ${
              idx > 0 ? 'border-l border-[var(--color-border-strong)]' : ''
            } ${
              themePref === item.id
                ? 'bg-[var(--color-cta-bg)] text-[var(--color-cta-text)] font-bold'
                : ''
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>
    </section>

    <section className="divide-y divide-[var(--color-border-subtle)] border-t border-b border-[var(--color-border)]">
      <button
        type="button"
        onClick={onOpenSettings}
        className="w-full min-h-[56px] flex items-center justify-between text-left cursor-pointer"
      >
        <div>
          <div className="text-[16px] font-semibold">偏好设置</div>
          <div className="text-[12.5px] text-[var(--color-text-secondary)]">外观、下载、连接、速度、WebUI</div>
        </div>
        <IconChevronRight size={16} className="text-[var(--color-text-tertiary)]" />
      </button>

      <button
        type="button"
        onClick={onOpenLogs}
        className="w-full min-h-[56px] flex items-center justify-between text-left cursor-pointer"
      >
        <div>
          <div className="text-[16px] font-semibold">执行日志</div>
          <div className="text-[12.5px] text-[var(--color-text-secondary)]">查看守护进程与网络事件</div>
        </div>
        <IconChevronRight size={16} className="text-[var(--color-text-tertiary)]" />
      </button>

      <button
        type="button"
        onClick={() => {
          void onToggleAltSpeed();
        }}
        className="w-full min-h-[56px] flex items-center justify-between text-left cursor-pointer"
      >
        <div>
          <div className="text-[16px] font-semibold">备用限速模式</div>
          <div className="text-[12.5px] text-[var(--color-text-secondary)] type-numeric">
            当前下载 {formatSpeedZero(serverState.dl_info_speed)} · 上传 {formatSpeedZero(serverState.up_info_speed)}
          </div>
        </div>
        <span
          className={`text-[13px] font-bold ${
            serverState.use_alt_speed_limits
              ? 'text-[var(--color-accent-text)]'
              : 'text-[var(--color-text-tertiary)]'
          }`}
        >
          {serverState.use_alt_speed_limits ? '已开启' : '关闭'}
        </span>
      </button>
    </section>

    <button
      type="button"
      onClick={onLogout}
      className="w-full h-12 border border-[var(--color-accent)] text-[var(--color-accent-text)] text-[15px] font-semibold cursor-pointer"
    >
      退出登录
    </button>
  </div>
);

export const MobileLogsV3: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const dataMode = useQbtStore((s) => s.dataMode);
  const [logs, setLogs] = useState<{ id: number; time: string; type: string; message: string }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    setError(null);

    if (import.meta.env.DEV && dataMode === 'mock') {
      void import('../../data/mockData').then((m) => {
        if (!cancelled) setLogs(m.MOCK_LOGS);
      });
      return () => {
        cancelled = true;
      };
    }

    qbtApi
      .getLogs(-1, controller.signal)
      .then((raw: QbtLogEntry[]) => {
        if (cancelled) return;
        setLogs(
          [...raw]
            .reverse()
            .slice(0, 200)
            .map((e) => {
              const ms = e.timestamp > 1e12 ? e.timestamp : e.timestamp * 1000;
              const d = new Date(ms);
              const p = (n: number) => String(n).padStart(2, '0');
              return {
                id: e.id,
                time: `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`,
                type: e.type === 8 ? 'CRITICAL' : e.type === 4 ? 'WARNING' : e.type === 2 ? 'INFO' : 'NORMAL',
                message: e.message,
              };
            }),
        );
      })
      .catch((err) => {
        if (cancelled || (err instanceof DOMException && err.name === 'AbortError')) return;
        setError(err instanceof Error ? err.message : '加载日志失败');
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [dataMode, reloadNonce]);

  return (
    <div className="h-dvh-app w-full flex flex-col bg-[var(--color-background)] text-[var(--color-text-primary)] overflow-hidden">
      <header className="safe-top shrink-0 border-b-2 border-[var(--color-border-strong)]">
        <div className="h-14 px-2 flex items-center justify-between">
          <button
            type="button"
            onClick={onBack}
            className="min-w-[68px] h-11 px-2 inline-flex items-center gap-1 text-[15px] font-medium cursor-pointer"
          >
            <IconBack size={18} />
            <span>返回</span>
          </button>
          <h1 className="font-display font-extrabold text-[18px]">执行日志</h1>
          <span className="w-[68px]" />
        </div>
      </header>
      {error && (
        <div role="alert" className="px-4 py-3 border-b border-[var(--color-accent)] flex items-center justify-between gap-2">
          <span className="text-[13px] font-semibold text-[var(--color-accent-text)]">
            加载失败：{error}
          </span>
          <button
            type="button"
            onClick={() => setReloadNonce((n) => n + 1)}
            className="h-8 px-3 border border-[var(--color-border-strong)] text-[12.5px] font-semibold cursor-pointer"
          >
            重试
          </button>
        </div>
      )}
      <div className="flex-1 overflow-y-auto px-4 divide-y divide-[var(--color-border-subtle)] safe-bottom">
        {logs.length === 0 && !error ? (
          <div className="py-12 text-center text-[14px] text-[var(--color-text-secondary)]">暂无日志记录</div>
        ) : (
          logs.map((l) => (
            <div key={l.id} className="py-3.5 space-y-1">
              <div className="flex items-center justify-between text-[12px] font-mono-tech">
                <span className="text-[var(--color-text-tertiary)]">{l.time}</span>
                <span
                  className={
                    l.type === 'WARNING' || l.type === 'CRITICAL'
                      ? 'text-[var(--color-accent-text)] font-bold'
                      : 'text-[var(--color-text-secondary)]'
                  }
                >
                  {l.type}
                </span>
              </div>
              <div className="font-mono-tech text-[13px] break-words">{l.message}</div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
