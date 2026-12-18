import React, { useEffect, useMemo, useState } from 'react';
import type { InspectorTab, TorrentInfo } from '../../types/qbt';
import { useTorrentDetail } from '../../hooks/useTorrentDetail';
import { parseTorrentName } from '../../utils/parseTorrentName';
import {
  formatBytes,
  formatDate,
  formatDuration,
  formatEta,
  formatPercent,
  formatRatio,
  formatSpeedLimit,
  formatSpeedZero,
  getStateMeta,
  maskTrackerUrl,
} from '../../utils/format';
import { SimpleSpeedSvg } from '../desktop/DesktopDetailDrawer';
import { TorrentFileTree } from '../components/TorrentFileTree';
import { TorrentSpeedLimitPanel } from '../components/TorrentSpeedLimitPanel';
import {
  IconArrowDown,
  IconArrowUp,
  IconBack,
  IconMore,
  IconPlay,
  IconStop,
  IconWarningTriangle,
} from '../../components/ui/Icons';

interface MobileDetailV3Props {
  torrent: TorrentInfo;
  smartNameParsing: boolean;
  initialTab?: InspectorTab;
  onBack: () => void;
  onOpenSheet: () => void;
  onAction: (action: 'start' | 'stop' | 'force' | 'recheck' | 'delete', hashes: string[]) => Promise<void> | void;
  onUpdateSpeedLimits: (
    hashes: string[],
    limits: { dlLimit?: number; upLimit?: number },
  ) => Promise<void>;
  onNotify?: (msg: string) => void;
}

const TABS: { id: InspectorTab; label: string }[] = [
  { id: 'general', label: '常规' },
  { id: 'trackers', label: 'Tracker' },
  { id: 'peers', label: '用户' },
  { id: 'files', label: '文件' },
  { id: 'speed', label: '速度' },
  { id: 'http', label: 'HTTP 源' },
];

export const MobileDetailV3: React.FC<MobileDetailV3Props> = ({
  torrent,
  smartNameParsing,
  initialTab = 'general',
  onBack,
  onOpenSheet,
  onAction,
  onUpdateSpeedLimits,
  onNotify,
}) => {
  const [tab, setTab] = useState<InspectorTab>(initialTab);
  const [revealPasskey, setRevealPasskey] = useState(false);

  useEffect(() => {
    setRevealPasskey(false);
  }, [torrent.hash]);

  const {
    loading,
    properties: props,
    trackers,
    peers,
    files,
    webSeeds: httpSources,
    speedHistory,
    changeFilesPriority,
    renameTorrentFile,
  } = useTorrentDetail(torrent, tab, onNotify);

  const parsed = useMemo(
    () => parseTorrentName(torrent.name, smartNameParsing),
    [torrent.name, smartNameParsing],
  );
  const meta = getStateMeta(torrent.state);
  const isStopped = meta.kind === 'stopped';
  const isDownloading = meta.kind === 'downloading';

  const maskedPrimaryTracker = maskTrackerUrl(torrent.tracker);
  const primaryHasSecret = Boolean(torrent.tracker && maskedPrimaryTracker !== torrent.tracker);
  const anyTrackerHasSecret = useMemo(
    () => trackers.some((tr) => tr.url && maskTrackerUrl(tr.url) !== tr.url),
    [trackers],
  );

  return (
    <div className="h-dvh-app w-full flex flex-col bg-[var(--color-background)] text-[var(--color-text-primary)] overflow-hidden">
      {/* Top Bar */}
      <header className="safe-top shrink-0 bg-[var(--color-background)]">
        <div className="px-2 h-14 border-b-2 border-[var(--color-border-strong)] flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onBack}
            className="min-w-[68px] h-11 px-2 inline-flex items-center gap-1 text-[15px] font-medium cursor-pointer"
          >
            <IconBack size={18} />
            <span>返回</span>
          </button>
          <span className="text-[16px] font-bold truncate">{parsed.title}</span>
          <button
            type="button"
            onClick={onOpenSheet}
            aria-label="更多操作"
            className="w-11 h-11 flex items-center justify-center cursor-pointer"
          >
            <IconMore size={20} />
          </button>
        </div>
      </header>

      {/* Main Scrollable Content */}
      <div className="flex-1 overflow-y-auto safe-bottom">
        {/* Hero Title & Metrics */}
        <section className="px-4 py-5 border-b border-[var(--color-border)] space-y-4">
          <div>
            <div className="flex items-center gap-2 text-[13px] text-[var(--color-text-secondary)]">
              {meta.kind === 'error' && (
                <IconWarningTriangle size={13} className="text-[var(--color-accent)]" />
              )}
              <span className={meta.kind === 'error' ? 'text-[var(--color-accent-text)] font-semibold' : ''}>
                {meta.label}
              </span>
              <span>·</span>
              <span className="tabular-nums-strict">{formatBytes(torrent.size)}</span>
              {torrent.category && (
                <>
                  <span>·</span>
                  <span>{torrent.category}</span>
                </>
              )}
            </div>
            <h1 className="font-display font-extrabold text-[23px] leading-tight tracking-[-0.03em] mt-1.5 break-words">
              {parsed.title}
            </h1>
            <div className="font-mono-tech text-[12.5px] text-[var(--color-text-secondary)] mt-1.5 break-all">
              {torrent.name}
            </div>
          </div>

          {torrent.error_msg && (
            <div className="p-3 border border-[var(--color-accent)] flex items-start gap-2 text-[13px] text-[var(--color-accent-text)] font-medium">
              <IconWarningTriangle size={14} className="text-[var(--color-accent)] mt-0.5 shrink-0" />
              <span>{torrent.error_msg}</span>
            </div>
          )}

          {/* Editorial Speed & Progress Summary */}
          <div className="grid grid-cols-2 gap-4 pt-1 tabular-nums-strict">
            <div>
              <div className="text-[12px] text-[var(--color-text-tertiary)]">完成进度</div>
              <div className="font-display font-extrabold text-[32px] leading-none mt-1">
                {formatPercent(torrent.progress)}
              </div>
            </div>
            <div>
              <div className="text-[12px] text-[var(--color-text-tertiary)]">实时速率</div>
              <div className="mt-1 space-y-1 text-[14px] font-semibold">
                <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                  <span className="inline-flex items-center gap-1">
                    <IconArrowDown size={13} className="text-[var(--color-accent)]" />
                    <span>{formatSpeedZero(torrent.dlspeed)}</span>
                  </span>
                  {torrent.dl_limit > 0 && (
                    <span className="text-[11px] font-mono-tech font-semibold text-[var(--color-accent-text)] border border-[var(--color-accent)] px-1 py-0.5 leading-none">
                      限 {formatSpeedLimit(torrent.dl_limit)}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[var(--color-text-secondary)] text-[13px]">
                  <span className="inline-flex items-center gap-1">
                    <IconArrowUp size={12} />
                    <span>{formatSpeedZero(torrent.upspeed)}</span>
                  </span>
                  {torrent.up_limit > 0 && (
                    <span className="text-[11px] font-mono-tech font-semibold text-[var(--color-text-primary)] border border-[var(--color-border-strong)] px-1 py-0.5 leading-none">
                      限 {formatSpeedLimit(torrent.up_limit)}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {torrent.progress < 1 && (
            <div className="h-[4px] bg-[var(--color-progress-track)]">
              <div
                className="h-full bg-[var(--color-accent)]"
                style={{ width: `${Math.min(100, torrent.progress * 100)}%` }}
              />
            </div>
          )}

          {/* Quick Primary Action Row */}
          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => void onAction(isStopped ? 'start' : 'stop', [torrent.hash])}
              className="h-11 bg-[var(--color-cta-bg)] text-[var(--color-cta-text)] text-[14px] font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              {isStopped ? <IconPlay size={13} /> : <IconStop size={13} />}
              <span>{isStopped ? '启动任务' : '停止任务'}</span>
            </button>
            <button
              type="button"
              onClick={() => void onAction('recheck', [torrent.hash])}
              className="h-11 border border-[var(--color-border-strong)] text-[14px] font-semibold cursor-pointer"
            >
              重新校验
            </button>
          </div>
        </section>

        {/* Scrollable Sub-Tabs */}
        <nav className="sticky top-0 z-10 bg-[var(--color-background)] border-b-2 border-[var(--color-border-strong)] px-4 flex items-stretch gap-5 overflow-x-auto no-scrollbar h-12 select-none">
          {TABS.map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`relative flex items-center text-[15px] whitespace-nowrap cursor-pointer ${
                  active
                    ? 'font-bold text-[var(--color-text-primary)]'
                    : 'font-medium text-[var(--color-text-secondary)]'
                }`}
              >
                <span>{t.label}</span>
                {active && (
                  <span className="absolute bottom-0 left-0 right-0 h-[3px] bg-[var(--color-accent)]" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Tab Body */}
        <div className="px-4 py-5">
          {tab === 'general' && (
            <div className="space-y-5">
              {/* Compact 4-metric strip */}
              <div className="grid grid-cols-2 gap-4 pb-4 border-b border-[var(--color-border-subtle)] text-[14px] tabular-nums-strict">
                <div>
                  <div className="text-[12px] text-[var(--color-text-tertiary)]">已下载</div>
                  <div className="font-semibold mt-0.5">{formatBytes(torrent.downloaded)}</div>
                </div>
                <div>
                  <div className="text-[12px] text-[var(--color-text-tertiary)]">已上传</div>
                  <div className="font-semibold mt-0.5">{formatBytes(torrent.uploaded)}</div>
                </div>
                <div>
                  <div className="text-[12px] text-[var(--color-text-tertiary)]">分享率</div>
                  <div className="font-semibold mt-0.5">{formatRatio(torrent.ratio)}</div>
                </div>
                <div>
                  <div className="text-[12px] text-[var(--color-text-tertiary)]">做种时间 / ETA</div>
                  <div className="font-semibold mt-0.5">
                    {torrent.progress >= 1 ? formatDuration(props.seeding_time) : formatEta(torrent.eta)}
                  </div>
                </div>
              </div>

              {/* Per-Torrent Speed Limits (View & Edit) */}
              <TorrentSpeedLimitPanel
                torrentHash={torrent.hash}
                dlLimitBytes={torrent.dl_limit}
                upLimitBytes={torrent.up_limit}
                mobile
                onSaveLimits={(limits) => onUpdateSpeedLimits([torrent.hash], limits)}
                onNotify={onNotify}
              />

              {/* Pieces bar */}
              <div className="space-y-1.5 pb-4 border-b border-[var(--color-border-subtle)]">
                <div className="flex items-center justify-between text-[12px] text-[var(--color-text-tertiary)] tabular-nums-strict">
                  <span>分块进度</span>
                  <span>
                    {loading && props.pieces_num === 0
                      ? '正在加载…'
                      : `${props.pieces_have} / ${props.pieces_num}`}
                  </span>
                </div>
                <div className="w-full h-1.5 bg-[var(--color-progress-track)] flex overflow-hidden">
                  {props.piece_states.map((st, idx) => (
                    <span
                      key={idx}
                      className={`flex-1 h-full ${
                        st === 2
                          ? isDownloading
                            ? 'bg-[var(--color-accent)]'
                            : 'bg-[var(--color-text-primary)]'
                          : st === 1
                            ? 'bg-[var(--color-text-secondary)]'
                            : 'bg-transparent'
                      }`}
                    />
                  ))}
                </div>
              </div>

              {/* Vertical Key-Value List */}
              <dl className="divide-y divide-[var(--color-border-subtle)]">
                {[
                  { k: '保存路径', v: props.save_path || torrent.save_path || '—', mono: true },
                  { k: 'InfoHash v1', v: torrent.infohash_v1 || '—', mono: true },
                  { k: 'InfoHash v2', v: torrent.infohash_v2 || '—', mono: true },
                  {
                    k: '主 Tracker',
                    v: torrent.tracker ? (revealPasskey ? torrent.tracker : maskedPrimaryTracker) : '无',
                    mono: true,
                    isTracker: true,
                  },
                  { k: '添加时间', v: formatDate(torrent.added_on), mono: true },
                  { k: '完成时间', v: formatDate(torrent.completion_on), mono: true },
                  { k: '做种 / 用户', v: `${torrent.num_seeds} (${torrent.num_complete}) / ${torrent.num_leechs} (${torrent.num_incomplete})`, mono: true },
                  { k: '创建工具', v: props.created_by || '—', mono: true },
                ].map((r) => (
                  <div key={r.k} className="py-3">
                    <dt className="text-[12px] text-[var(--color-text-tertiary)] flex items-center justify-between">
                      <span>{r.k}</span>
                      {r.isTracker && primaryHasSecret && (
                        <button
                          type="button"
                          onClick={() => setRevealPasskey((v) => !v)}
                          className="text-[12px] font-semibold text-[var(--color-accent-text)] cursor-pointer"
                        >
                          {revealPasskey ? '隐藏凭据' : '显示完整地址'}
                        </button>
                      )}
                    </dt>
                    <dd
                      className={`mt-1 text-[13.5px] break-all ${
                        r.mono ? 'font-mono-tech' : ''
                      }`}
                    >
                      {r.v}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          )}

          {tab === 'trackers' && (
            <div className="space-y-2">
              {anyTrackerHasSecret && (
                <div className="pb-2 border-b border-[var(--color-border-subtle)] flex items-center justify-between text-[12px] text-[var(--color-text-tertiary)]">
                  <span>Passkey 已默认脱敏</span>
                  <button
                    type="button"
                    onClick={() => setRevealPasskey((v) => !v)}
                    className="font-semibold text-[var(--color-accent-text)] cursor-pointer"
                  >
                    {revealPasskey ? '隐藏凭据' : '显示完整地址'}
                  </button>
                </div>
              )}
              <div className="divide-y divide-[var(--color-border-subtle)]">
                {trackers.length === 0 ? (
                  <div className="py-10 text-center text-[14px] text-[var(--color-text-secondary)]">
                    {loading ? '正在加载 Tracker 信息…' : '暂无 Tracker 记录'}
                  </div>
                ) : (
                  trackers.map((tr, i) => (
                    <div key={i} className="py-3.5 space-y-1">
                      <div className="font-mono-tech text-[13px] font-medium break-all">
                        {revealPasskey ? tr.url : maskTrackerUrl(tr.url)}
                      </div>
                      <div className="flex items-center justify-between text-[12.5px] tabular-nums-strict">
                        <span
                          className={
                            tr.status === 'error'
                              ? 'text-[var(--color-accent-text)] font-semibold'
                              : 'text-[var(--color-text-secondary)]'
                          }
                        >
                          {tr.status_label} · 做种 {tr.num_seeds} · 下载 {tr.num_leeches}
                        </span>
                        <span className="text-[var(--color-text-tertiary)]">{tr.next_announce}</span>
                      </div>
                      <div className="text-[12.5px] text-[var(--color-text-secondary)]">{tr.msg}</div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {tab === 'peers' && (
            <div className="divide-y divide-[var(--color-border-subtle)]">
              {peers.length === 0 ? (
                <div className="py-10 text-center text-[14px] text-[var(--color-text-secondary)]">
                  {loading ? '正在加载对等用户…' : '当前无活跃连接的对等用户'}
                </div>
              ) : (
                peers.map((p, idx) => (
                  <div key={`${p.ip}:${p.port}:${idx}`} className="py-3.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-mono-tech text-[13px] font-medium">
                        {p.country} · {p.ip}:{p.port}
                      </div>
                      <div className="text-[12px] text-[var(--color-text-tertiary)] mt-0.5 truncate">
                        {p.client} · {p.connection}
                      </div>
                    </div>
                    <div className="text-right tabular-nums-strict shrink-0 text-[13px]">
                      <div className="font-semibold">{formatPercent(p.progress)}</div>
                      <div className="text-[12px] text-[var(--color-text-secondary)]">
                        {p.dl_speed > 0 ? `↓ ${formatSpeedZero(p.dl_speed)}` : p.up_speed > 0 ? `↑ ${formatSpeedZero(p.up_speed)}` : '空闲'}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'files' && (
            <TorrentFileTree
              torrentHash={torrent.hash}
              files={files}
              loading={loading}
              mobile
              onChangeFilesPriority={changeFilesPriority}
              onRenameFile={renameTorrentFile}
            />
          )}

          {tab === 'speed' && (
            <div className="space-y-4">
              <TorrentSpeedLimitPanel
                torrentHash={torrent.hash}
                dlLimitBytes={torrent.dl_limit}
                upLimitBytes={torrent.up_limit}
                mobile
                onSaveLimits={(limits) => onUpdateSpeedLimits([torrent.hash], limits)}
                onNotify={onNotify}
              />
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[12.5px] tabular-nums-strict">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3.5 h-[2px] bg-[var(--color-accent)]" />
                  下载（{(speedHistory[speedHistory.length - 1]?.dl ?? 0).toFixed(2)} MiB/s）
                </span>
                <span className="inline-flex items-center gap-1.5 text-[var(--color-text-secondary)]">
                  <span className="w-3.5 h-[2px] bg-[var(--color-text-primary)]" />
                  上传（{(speedHistory[speedHistory.length - 1]?.up ?? 0).toFixed(2)} MiB/s）
                </span>
              </div>
              <SimpleSpeedSvg
                samples={speedHistory}
                dlLimitBytes={torrent.dl_limit}
                upLimitBytes={torrent.up_limit}
              />
            </div>
          )}

          {tab === 'http' && (
            <div className="space-y-3">
              <div className="text-[12.5px] text-[var(--color-text-tertiary)]">
                只读列表（当前 qBittorrent Web API v2 不支持在线添加或移除 HTTP 源）
              </div>
              {httpSources.length === 0 ? (
                <div className="py-10 text-center text-[14px] text-[var(--color-text-secondary)] border-t border-[var(--color-border-subtle)]">
                  {loading ? '正在加载 HTTP 源…' : '当前任务未配置 HTTP 源 (Web Seeds)'}
                </div>
              ) : (
                <div className="divide-y divide-[var(--color-border-subtle)] border-t border-[var(--color-border-subtle)]">
                  {httpSources.map((src) => (
                    <div key={src} className="py-3 flex items-center justify-between gap-3">
                      <span className="font-mono-tech text-[12.5px] break-all">{src}</span>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(src).catch(() => {});
                          onNotify?.('已复制 HTTP 源地址');
                        }}
                        className="text-[13px] font-semibold text-[var(--color-text-secondary)] shrink-0 cursor-pointer"
                      >
                        复制
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
