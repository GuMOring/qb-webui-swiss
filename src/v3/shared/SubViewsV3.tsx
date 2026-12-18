import React, { useEffect, useRef, useState } from 'react';
import {
  qbtApi,
  type QbtLogEntry,
  type RssFeedNode,
  type SearchPluginInfo,
  type SearchResultItem,
} from '../../api/qbtClient';
import { useQbtStore } from '../../stores/useQbtStore';
import { formatBytes } from '../../utils/format';
import { IconSearch } from '../../components/ui/Icons';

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

export const RssViewV3: React.FC = () => {
  const dataMode = useQbtStore((s) => s.dataMode);
  const addTorrent = useQbtStore((s) => s.addTorrent);
  const prefs = useQbtStore((s) => s.prefs);

  const [feeds, setFeeds] = useState<RssFeedNode[]>([]);
  const [activeFeedPath, setActiveFeedPath] = useState<string>('');
  const [loading, setLoading] = useState(dataMode === 'live');
  const [addingUrl, setAddingUrl] = useState(false);
  const [submittingFeed, setSubmittingFeed] = useState(false);
  const [feedUrl, setFeedUrl] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);

  const loadFeeds = async (signal?: AbortSignal) => {
    if (import.meta.env.DEV && dataMode === 'mock') {
      const mockFeeds: RssFeedNode[] = [
        {
          name: 'Debian CD Releases',
          path: 'Debian CD Releases',
          url: 'https://cdimage.debian.org/rss',
          articles: [
            { id: '1', title: 'debian-13.2.0-amd64-BD-1.iso', date: '2026-12-18 09:12', torrentURL: '' },
            { id: '2', title: 'debian-13.2.0-arm64-netinst.iso', date: '2026-12-18 08:40', torrentURL: '' },
          ],
        },
        {
          name: 'Arch Linux ISO Feed',
          path: 'Arch Linux ISO Feed',
          url: 'https://archlinux.org/feeds/releases/',
          articles: [
            { id: '3', title: 'archlinux-2026.01.01-x86_64.iso', date: '2026-12-17 22:15', torrentURL: '' },
          ],
        },
      ];
      setFeeds(mockFeeds);
      setActiveFeedPath((p) => p || mockFeeds[0]?.path || '');
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const list = await qbtApi.getRssFeeds(signal);
      if (signal?.aborted) return;
      setFeeds(list);
      setActiveFeedPath((p) => (p && list.some((f) => f.path === p) ? p : list[0]?.path || ''));
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return;
      setIsError(true);
      setStatusMsg(e instanceof Error ? e.message : '加载 RSS 失败');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    void loadFeeds(controller.signal);
    return () => controller.abort();
  }, [dataMode]);

  const activeFeed = feeds.find((f) => f.path === activeFeedPath) ?? feeds[0] ?? null;

  const handleAddFeed = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!feedUrl.trim() || submittingFeed) return;
    setSubmittingFeed(true);
    setStatusMsg(null);
    setIsError(false);
    try {
      if (dataMode === 'live') {
        await qbtApi.addRssFeed(feedUrl.trim());
        await loadFeeds();
      }
      setFeedUrl('');
      setAddingUrl(false);
      setStatusMsg('已添加订阅源');
    } catch (err) {
      setIsError(true);
      setStatusMsg(`添加订阅失败：${err instanceof Error ? err.message : '请求异常'}`);
    } finally {
      setSubmittingFeed(false);
    }
  };

  const handleRefreshAll = async () => {
    if (dataMode !== 'live') return;
    setStatusMsg(null);
    setIsError(false);
    try {
      const settled = await Promise.allSettled(
        feeds.map((f) => qbtApi.refreshRssItem(f.path)),
      );
      const failedCount = settled.filter((r) => r.status === 'rejected').length;
      await loadFeeds();
      if (failedCount > 0) {
        setIsError(true);
        setStatusMsg(`已触发刷新，其中 ${failedCount} 个订阅源刷新失败`);
      } else {
        setStatusMsg('已触发全部订阅刷新');
      }
    } catch (err) {
      setIsError(true);
      setStatusMsg(`刷新失败：${err instanceof Error ? err.message : '请求异常'}`);
    }
  };

  const handleDownloadArticle = async (url: string, title: string) => {
    if (!url) return;
    setStatusMsg(null);
    setIsError(false);
    try {
      await addTorrent({
        urls: url,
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
      setStatusMsg(`已提交下载：${title}`);
    } catch (err) {
      setIsError(true);
      setStatusMsg(`下载提交失败：${err instanceof Error ? err.message : '请求异常'}`);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto bg-[var(--color-background)]">
      <div className="page-shell py-8">
        <div className="pb-4 border-b-2 border-[var(--color-border-strong)] flex items-end justify-between gap-4">
          <div>
            <h1 className="type-section-title-desktop">RSS</h1>
            {statusMsg && (
              <div
                role={isError ? 'alert' : 'status'}
                className={`text-[13px] mt-1.5 ${
                  isError
                    ? 'text-[var(--color-accent-text)] font-semibold'
                    : 'text-[var(--color-text-secondary)]'
                }`}
              >
                {statusMsg}
              </div>
            )}
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                void handleRefreshAll();
              }}
              className="h-10 px-4 border border-[var(--color-border)] hover:border-[var(--color-border-strong)] text-[14px] font-medium cursor-pointer"
            >
              刷新全部
            </button>
            <button
              type="button"
              onClick={() => setAddingUrl((v) => !v)}
              className="h-10 px-5 bg-[var(--color-cta-bg)] text-[var(--color-cta-text)] text-[14px] font-semibold cursor-pointer"
            >
              ＋ 添加订阅
            </button>
          </div>
        </div>

        {addingUrl && (
          <form onSubmit={handleAddFeed} className="py-4 border-b border-[var(--color-border)] flex gap-3">
            <input
              type="url"
              value={feedUrl}
              onChange={(e) => setFeedUrl(e.target.value)}
              placeholder="输入 RSS 订阅 URL (https://...)"
              className="flex-1 h-11 px-3.5 border border-[var(--color-border-strong)] bg-[var(--color-surface)] font-mono-tech text-[13px] outline-none"
            />
            <button
              type="submit"
              disabled={submittingFeed}
              className="h-11 px-5 bg-[var(--color-cta-bg)] text-[var(--color-cta-text)] disabled:opacity-45 text-[14px] font-semibold cursor-pointer"
            >
              {submittingFeed ? '提交中…' : '确认添加'}
            </button>
          </form>
        )}

        {loading ? (
          <div className="py-16 text-center text-[14px] text-[var(--color-text-secondary)]">正在加载 RSS 订阅…</div>
        ) : feeds.length === 0 ? (
          <div className="py-16 text-center text-[15px] text-[var(--color-text-secondary)]">
            当前尚未配置 RSS 订阅源。点击右上角「＋ 添加订阅」开始。
          </div>
        ) : (
          <div className="grid grid-cols-12 gap-8 pt-6">
            <aside className="col-span-3 border-r border-[var(--color-border-subtle)] pr-4 space-y-1">
              {feeds.map((f) => {
                const active = activeFeed?.path === f.path;
                return (
                  <button
                    key={f.path}
                    type="button"
                    onClick={() => setActiveFeedPath(f.path)}
                    className={`w-full h-11 px-4 flex items-center justify-between text-[14px] relative cursor-pointer ${
                      active ? 'bg-[var(--color-surface-selected)] font-bold' : 'hover:bg-[var(--color-surface-hover)]'
                    }`}
                  >
                    {active && <span className="absolute left-0 top-0 bottom-0 w-[3px] bg-[var(--color-accent)]" />}
                    <span className="truncate">{f.name}</span>
                    <span className="text-[var(--color-text-tertiary)] type-numeric">{f.articles.length}</span>
                  </button>
                );
              })}
            </aside>

            <div className="col-span-9 divide-y divide-[var(--color-border-subtle)]">
              {(activeFeed?.articles ?? []).length === 0 ? (
                <div className="py-12 text-center text-[14px] text-[var(--color-text-secondary)]">
                  该订阅源暂无条目
                </div>
              ) : (
                (activeFeed?.articles ?? []).map((a) => (
                  <div key={a.id} className="py-4 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="text-[16px] font-semibold break-words">{a.title}</div>
                      <div className="text-[13px] text-[var(--color-text-secondary)] mt-0.5 type-numeric">
                        {a.date}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={!a.torrentURL}
                      onClick={() => {
                        void handleDownloadArticle(a.torrentURL, a.title);
                      }}
                      className="h-9 px-4 border border-[var(--color-border-strong)] hover:bg-[var(--color-cta-bg)] hover:text-[var(--color-cta-text)] disabled:opacity-40 text-[13px] font-semibold cursor-pointer transition-colors shrink-0"
                    >
                      下载
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export const SearchViewV3: React.FC = () => {
  const dataMode = useQbtStore((s) => s.dataMode);
  const addTorrent = useQbtStore((s) => s.addTorrent);
  const prefs = useQbtStore((s) => s.prefs);

  const [q, setQ] = useState(dataMode === 'live' || !import.meta.env.DEV ? '' : 'Debian 13 amd64');
  const [plugins, setPlugins] = useState<SearchPluginInfo[]>([]);
  const [results, setResults] = useState<SearchResultItem[]>([]);
  const [searching, setSearching] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);

  const searchAbortRef = useRef<AbortController | null>(null);
  const activeSearchIdRef = useRef<number | null>(null);

  useEffect(() => {
    if (dataMode === 'live') {
      const controller = new AbortController();
      qbtApi
        .getSearchPlugins(controller.signal)
        .then(setPlugins)
        .catch((err) => {
          if (err instanceof DOMException && err.name === 'AbortError') return;
          setIsError(true);
          setStatusMsg(`获取搜索插件失败：${err instanceof Error ? err.message : '请求异常'}`);
        });
      return () => controller.abort();
    } else if (import.meta.env.DEV) {
      setResults([
        { fileName: 'debian-13.2.0-amd64-BD-1.iso', fileUrl: '', fileSize: 24.62 * 1024 ** 3, nbSeeders: 146, nbLeechers: 12, siteUrl: 'linuxtracker', descrLink: '' },
        { fileName: 'debian-13.2.0-amd64-DVD-1.iso', fileUrl: '', fileSize: 3.94 * 1024 ** 3, nbSeeders: 318, nbLeechers: 18, siteUrl: 'linuxtracker', descrLink: '' },
      ]);
    }
  }, [dataMode]);

  // Cancel in-flight search & clean up server search job on unmount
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

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!q.trim() || dataMode !== 'live') return;
    searchAbortRef.current?.abort();
    const controller = new AbortController();
    searchAbortRef.current = controller;

    setSearching(true);
    setStatusMsg(null);
    setIsError(false);
    setResults([]);

    let searchId: number | null = null;
    try {
      searchId = await qbtApi.startSearch(q.trim(), 'enabled', 'all', controller.signal);
      activeSearchIdRef.current = searchId;
      for (let i = 0; i < 15; i++) {
        await sleepAbortable(700, controller.signal);
        const res = await qbtApi.getSearchResults(searchId, controller.signal);
        if (controller.signal.aborted) break;
        setResults(res.results || []);
        if (res.status === 'Stopped') break;
      }
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) {
        setIsError(true);
        setStatusMsg(
          err instanceof Error
            ? err.message
            : '搜索失败（请确认服务端已启用 Python 搜索插件）',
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

  const handleDownload = async (item: SearchResultItem) => {
    if (!item.fileUrl) return;
    setStatusMsg(null);
    setIsError(false);
    try {
      await addTorrent({
        urls: item.fileUrl,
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
      setStatusMsg(`已提交下载：${item.fileName}`);
    } catch (err) {
      setIsError(true);
      setStatusMsg(`下载提交失败：${err instanceof Error ? err.message : '请求异常'}`);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto bg-[var(--color-background)]">
      <div className="page-shell py-8">
        <div className="pb-4 border-b-2 border-[var(--color-border-strong)] flex items-end justify-between gap-4">
          <h1 className="type-section-title-desktop">搜索</h1>
          <span className="text-[13px] text-[var(--color-text-tertiary)] type-numeric">
            {dataMode === 'live'
              ? `已启用插件 ${plugins.filter((p) => p.enabled).length} / ${plugins.length}`
              : '演示模式'}
          </span>
        </div>

        <form onSubmit={handleSearch} className="py-6 flex items-center gap-3 border-b border-[var(--color-border)]">
          <div className="relative flex-1 max-w-xl">
            <IconSearch size={18} className="absolute left-3.5 top-3 text-[var(--color-text-tertiary)]" />
            <input
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="输入关键词通过 qBittorrent 搜索插件查找…"
              className="w-full h-11 pl-11 pr-4 bg-[var(--color-surface)] border border-[var(--color-border-strong)] text-[15px] outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={searching}
            className="h-11 px-6 bg-[var(--color-cta-bg)] text-[var(--color-cta-text)] hover:bg-[var(--color-accent)] hover:text-white disabled:opacity-50 text-[14px] font-semibold cursor-pointer transition-colors"
          >
            {searching ? '搜索中…' : '执行搜索'}
          </button>
        </form>

        {statusMsg && (
          <div
            role={isError ? 'alert' : 'status'}
            className={`py-3 text-[13px] font-medium ${
              isError ? 'text-[var(--color-accent-text)]' : 'text-[var(--color-text-secondary)]'
            }`}
          >
            {statusMsg}
          </div>
        )}

        <div className="divide-y divide-[var(--color-border-subtle)]">
          {results.length === 0 && !searching ? (
            <div className="py-14 text-center text-[14px] text-[var(--color-text-secondary)]">
              {dataMode === 'live' && plugins.length === 0
                ? '服务端暂未安装搜索插件，可直接在头部搜索框过滤本地任务。'
                : '输入关键词开始搜索'}
            </div>
          ) : (
            results.map((r, idx) => (
              <div key={`${r.fileName}-${idx}`} className="py-4 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="text-[16px] font-semibold break-words">{r.fileName}</div>
                  <div className="text-[13px] text-[var(--color-text-secondary)] mt-0.5 type-numeric">
                    {formatBytes(r.fileSize)} · 做种 {r.nbSeeders} · {r.siteUrl}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={!r.fileUrl}
                  onClick={() => {
                    void handleDownload(r);
                  }}
                  className="h-9 px-4 border border-[var(--color-border-strong)] hover:bg-[var(--color-cta-bg)] hover:text-[var(--color-cta-text)] disabled:opacity-40 text-[13px] font-semibold cursor-pointer transition-colors shrink-0"
                >
                  下载
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

function logTypeToLabel(type: number): 'NORMAL' | 'INFO' | 'WARNING' | 'CRITICAL' {
  if (type === 8) return 'CRITICAL';
  if (type === 4) return 'WARNING';
  if (type === 2) return 'INFO';
  return 'NORMAL';
}

function formatLogTs(ts: number): string {
  const ms = ts > 1e12 ? ts : ts * 1000;
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

export const LogsViewV3: React.FC = () => {
  const dataMode = useQbtStore((s) => s.dataMode);
  const [level, setLevel] = useState<'ALL' | 'NORMAL' | 'INFO' | 'WARNING' | 'CRITICAL'>('ALL');
  const [entries, setEntries] = useState<
    { id: number; time: string; type: 'NORMAL' | 'INFO' | 'WARNING' | 'CRITICAL'; message: string }[]
  >([]);
  const [error, setError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    setError(null);

    if (import.meta.env.DEV && dataMode === 'mock') {
      void import('../../data/mockData').then((m) => {
        if (!cancelled) setEntries(m.MOCK_LOGS as typeof entries);
      });
      return () => {
        cancelled = true;
      };
    }

    qbtApi
      .getLogs(-1, controller.signal)
      .then((raw: QbtLogEntry[]) => {
        if (cancelled) return;
        setEntries(
          [...raw]
            .reverse()
            .slice(0, 300)
            .map((e) => ({
              id: e.id,
              time: formatLogTs(e.timestamp),
              type: logTypeToLabel(e.type),
              message: e.message,
            })),
        );
      })
      .catch((err) => {
        if (cancelled || (err instanceof DOMException && err.name === 'AbortError')) return;
        setError(err instanceof Error ? err.message : '加载执行日志失败');
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [dataMode, reloadNonce]);

  const rows = entries.filter((l) => level === 'ALL' || l.type === level);

  return (
    <div className="flex-1 overflow-y-auto bg-[var(--color-background)]">
      <div className="page-shell py-8">
        <div className="pb-4 border-b-2 border-[var(--color-border-strong)] flex items-end justify-between gap-4">
          <h1 className="type-section-title-desktop">执行日志</h1>
          <div className="flex items-center gap-2">
            {(['ALL', 'NORMAL', 'INFO', 'WARNING', 'CRITICAL'] as const).map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => setLevel(lvl)}
                className={`h-9 px-3.5 text-[13px] font-semibold border cursor-pointer ${
                  level === lvl
                    ? 'bg-[var(--color-cta-bg)] text-[var(--color-cta-text)] border-[var(--color-cta-bg)]'
                    : 'border-[var(--color-border)] text-[var(--color-text-secondary)]'
                }`}
              >
                {lvl}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <div role="alert" className="py-4 flex items-center justify-between gap-4 border-b border-[var(--color-accent)]">
            <span className="text-[13px] font-semibold text-[var(--color-accent-text)]">
              加载日志失败：{error}
            </span>
            <button
              type="button"
              onClick={() => setReloadNonce((n) => n + 1)}
              className="h-8 px-3 border border-[var(--color-border-strong)] text-[13px] font-semibold cursor-pointer"
            >
              重试
            </button>
          </div>
        )}

        <div className="divide-y divide-[var(--color-border-subtle)] pt-2">
          {rows.length === 0 ? (
            <div className="py-14 text-center text-[14px] text-[var(--color-text-secondary)]">暂无日志记录</div>
          ) : (
            rows.map((r) => (
              <div key={r.id} className="py-3.5 grid grid-cols-12 gap-4 text-[13px]">
                <span className="col-span-2 font-mono-tech text-[var(--color-text-tertiary)]">{r.time}</span>
                <span
                  className={`col-span-2 lg:col-span-1 font-mono-tech font-bold ${
                    r.type === 'WARNING' || r.type === 'CRITICAL'
                      ? 'text-[var(--color-accent-text)]'
                      : 'text-[var(--color-text-secondary)]'
                  }`}
                >
                  {r.type}
                </span>
                <span className="col-span-8 lg:col-span-9 font-mono-tech break-words">{r.message}</span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
