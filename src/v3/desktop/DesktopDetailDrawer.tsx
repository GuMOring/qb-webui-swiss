import React, { useEffect, useMemo, useState } from 'react';
import type { InspectorTab, TorrentInfo } from '../../types/qbt';
import { useTorrentDetail, type SpeedSample } from '../../hooks/useTorrentDetail';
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
import { TorrentFileTree } from '../components/TorrentFileTree';
import { TorrentSpeedLimitPanel } from '../components/TorrentSpeedLimitPanel';
import {
  IconArrowDown,
  IconArrowUp,
  IconClose,
  IconExpand,
  IconPlay,
  IconStop,
  IconTrash,
  IconWarningTriangle,
} from '../../components/ui/Icons';

interface DesktopDetailDrawerProps {
  torrent: TorrentInfo;
  smartNameParsing: boolean;
  activeTab: InspectorTab;
  expandedFull: boolean;
  onChangeTab: (t: InspectorTab) => void;
  onToggleExpandFull: () => void;
  onClose: () => void;
  onAction: (action: 'start' | 'stop' | 'force' | 'recheck' | 'delete', hashes: string[]) => void;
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
  { id: 'http', label: 'HTTP 源' },
  { id: 'speed', label: '速度' },
];

export const DesktopDetailDrawer: React.FC<DesktopDetailDrawerProps> = ({
  torrent,
  smartNameParsing,
  activeTab,
  expandedFull,
  onChangeTab,
  onToggleExpandFull,
  onClose,
  onAction,
  onUpdateSpeedLimits,
  onNotify,
}) => {
  const [width, setWidth] = useState(560);
  const [revealPasskey, setRevealPasskey] = useState(false);

  // Reset passkey reveal state whenever switching to another torrent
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
  } = useTorrentDetail(torrent, activeTab, onNotify);

  const parsed = useMemo(
    () => parseTorrentName(torrent.name, smartNameParsing),
    [torrent.name, smartNameParsing],
  );
  const meta = getStateMeta(torrent.state);
  const isDownloading = meta.kind === 'downloading';
  const isStopped = meta.kind === 'stopped';

  const maskedPrimaryTracker = maskTrackerUrl(torrent.tracker);
  const primaryHasSecret = Boolean(torrent.tracker && maskedPrimaryTracker !== torrent.tracker);
  const anyTrackerHasSecret = useMemo(
    () => trackers.some((tr) => tr.url && maskTrackerUrl(tr.url) !== tr.url),
    [trackers],
  );

  const startResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = width;
    const onMove = (ev: MouseEvent) => {
      const next = Math.max(460, Math.min(820, startW + (startX - ev.clientX)));
      setWidth(next);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  return (
    <div
      className="fixed inset-0 z-40 bg-black/35 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="种子详情面板"
      onClick={onClose}
    >
      <aside
        onClick={(e) => e.stopPropagation()}
        style={{ width: expandedFull ? '100%' : `${width}px` }}
        className="relative h-full max-w-full bg-[var(--color-surface)] border-l border-[var(--color-border-strong)] flex flex-col"
      >
        {/* Left Drag Resize Handle */}
        {!expandedFull && (
          <div
            onMouseDown={startResize}
            className="absolute left-0 top-0 bottom-0 w-1.5 cursor-col-resize hover:bg-[var(--color-accent)] z-10"
            title="拖拽调整详情面板宽度"
          />
        )}

        {/* Top Header */}
        <div className="px-7 pt-6 pb-5 border-b border-[var(--color-border)] shrink-0">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[13px] font-medium text-[var(--color-text-secondary)]">
                {meta.kind === 'error' && (
                  <IconWarningTriangle size={14} className="text-[var(--color-accent)]" />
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
              <h2 className="font-display font-extrabold text-[24px] leading-tight tracking-[-0.03em] mt-1.5 text-[var(--color-text-primary)] break-words">
                {parsed.title}
              </h2>
              <div className="font-mono-tech text-[12px] text-[var(--color-text-secondary)] mt-1.5 break-all">
                {torrent.name}
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0 -mr-2 -mt-1">
              <button
                type="button"
                onClick={onToggleExpandFull}
                title={expandedFull ? '退出全屏详情' : '展开为完整详情页'}
                aria-label="切换全屏详情"
                className="w-10 h-10 flex items-center justify-center text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] cursor-pointer"
              >
                <IconExpand size={16} />
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="关闭详情面板"
                className="w-10 h-10 flex items-center justify-center text-[var(--color-text-primary)] hover:text-[var(--color-accent)] cursor-pointer"
              >
                <IconClose size={18} />
              </button>
            </div>
          </div>

          {/* Quick Actions */}
          <div className="mt-4 flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => onAction(isStopped ? 'start' : 'stop', [torrent.hash])}
              className="h-9 px-4 bg-[var(--color-cta-bg)] text-[var(--color-cta-text)] hover:bg-[var(--color-accent)] hover:text-white text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              {isStopped ? <IconPlay size={12} /> : <IconStop size={12} />}
              <span>{isStopped ? '启动' : '停止'}</span>
            </button>
            <button
              type="button"
              onClick={() => onAction('recheck', [torrent.hash])}
              className="h-9 px-3.5 border border-[var(--color-border)] hover:border-[var(--color-border-strong)] text-[13px] font-medium cursor-pointer"
            >
              重新校验
            </button>
            <button
              type="button"
              onClick={() => onAction('delete', [torrent.hash])}
              className="h-9 px-3.5 border border-[var(--color-border)] hover:border-[var(--color-accent)] text-[var(--color-accent-text)] text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer ml-auto"
            >
              <IconTrash size={13} />
              <span>删除</span>
            </button>
          </div>
        </div>

        {/* Clean Error Banner if present */}
        {torrent.error_msg && (
          <div className="px-7 py-3 border-b border-[var(--color-accent)] flex items-start gap-2 text-[13px] text-[var(--color-accent-text)] font-medium shrink-0">
            <IconWarningTriangle size={15} className="text-[var(--color-accent)] mt-0.5 shrink-0" />
            <span>{torrent.error_msg}</span>
          </div>
        )}

        {/* Editorial Tab Bar */}
        <nav className="px-7 h-12 border-b-2 border-[var(--color-border-strong)] flex items-stretch gap-6 shrink-0 select-none overflow-x-auto no-scrollbar">
          {TABS.map((t) => {
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onChangeTab(t.id)}
                className={`relative flex items-center text-[14px] whitespace-nowrap cursor-pointer ${
                  active
                    ? 'font-bold text-[var(--color-text-primary)]'
                    : 'font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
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

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-7 py-6">
          {activeTab === 'general' && (
            <div className="space-y-6">
              {/* Large Editorial Metrics */}
              <div className="grid grid-cols-2 gap-6 pb-6 border-b border-[var(--color-border)]">
                <div>
                  <div className="text-[12px] text-[var(--color-text-tertiary)]">完成度</div>
                  <div className="font-display font-extrabold text-[38px] leading-none mt-1.5 tabular-nums-strict">
                    {formatPercent(torrent.progress)}
                  </div>
                  {torrent.progress < 1 && (
                    <div className="mt-3 h-[4px] bg-[var(--color-progress-track)]">
                      <div
                        className="h-full bg-[var(--color-accent)]"
                        style={{ width: `${torrent.progress * 100}%` }}
                      />
                    </div>
                  )}
                </div>

                <div>
                  <div className="text-[12px] text-[var(--color-text-tertiary)]">实时速率</div>
                  <div className="mt-1.5 space-y-1.5 tabular-nums-strict">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="inline-flex items-center gap-1.5 text-[20px] font-bold">
                        <IconArrowDown size={16} className="text-[var(--color-accent)]" />
                        <span>{formatSpeedZero(torrent.dlspeed)}</span>
                      </span>
                      {torrent.dl_limit > 0 && (
                        <span className="text-[11.5px] font-mono-tech font-semibold text-[var(--color-accent-text)] border border-[var(--color-accent)] px-1.5 py-0.5 leading-none">
                          限 {formatSpeedLimit(torrent.dl_limit)}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[15px] font-medium text-[var(--color-text-secondary)]">
                      <span className="inline-flex items-center gap-1.5">
                        <IconArrowUp size={14} />
                        <span>{formatSpeedZero(torrent.upspeed)}</span>
                      </span>
                      {torrent.up_limit > 0 && (
                        <span className="text-[11.5px] font-mono-tech font-semibold text-[var(--color-text-primary)] border border-[var(--color-border-strong)] px-1.5 py-0.5 leading-none">
                          限 {formatSpeedLimit(torrent.up_limit)}
                        </span>
                      )}
                      <span className="text-[13px] text-[var(--color-text-tertiary)]">
                        ETA {formatEta(torrent.eta)}
                      </span>
                    </div>
                  </div>
                </div>

                <div>
                  <div className="text-[12px] text-[var(--color-text-tertiary)]">已下载 / 已上传</div>
                  <div className="mt-1 text-[16px] font-semibold tabular-nums-strict">
                    {formatBytes(torrent.downloaded)} / {formatBytes(torrent.uploaded)}
                  </div>
                </div>

                <div>
                  <div className="text-[12px] text-[var(--color-text-tertiary)]">分享率 · 做种 / 用户</div>
                  <div className="mt-1 text-[16px] font-semibold tabular-nums-strict">
                    {formatRatio(torrent.ratio)} · {torrent.num_seeds} ({torrent.num_complete}) / {torrent.num_leechs} ({torrent.num_incomplete})
                  </div>
                </div>
              </div>

              {/* Per-Torrent Speed Limits (View & Edit) */}
              <TorrentSpeedLimitPanel
                torrentHash={torrent.hash}
                dlLimitBytes={torrent.dl_limit}
                upLimitBytes={torrent.up_limit}
                onSaveLimits={(limits) => onUpdateSpeedLimits([torrent.hash], limits)}
                onNotify={onNotify}
              />

              {/* Understated Pieces Bar */}
              <div className="space-y-2 pb-6 border-b border-[var(--color-border-subtle)]">
                <div className="flex items-center justify-between text-[12px] text-[var(--color-text-tertiary)]">
                  <span>分块进度</span>
                  <span className="tabular-nums-strict">
                    {loading && props.pieces_num === 0
                      ? '正在加载…'
                      : `${props.pieces_have.toLocaleString()} / ${props.pieces_num.toLocaleString()} (${formatBytes(props.piece_size)})`}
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

              {/* Clean Key-Value List */}
              <dl className="divide-y divide-[var(--color-border-subtle)] text-[14px]">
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
                  { k: '分类 / 标签', v: `${torrent.category || '无'} · ${torrent.tags.join(', ') || '无'}`, mono: false },
                  { k: '添加时间', v: formatDate(torrent.added_on), mono: true },
                  { k: '完成时间', v: formatDate(torrent.completion_on), mono: true },
                  { k: '已耗时 / 做种时间', v: `${formatDuration(props.time_elapsed)} / ${formatDuration(props.seeding_time)}`, mono: true },
                  { k: '创建工具', v: props.created_by || '—', mono: true },
                ].map((row) => (
                  <div key={row.k} className="py-3 grid grid-cols-12 gap-4 items-baseline">
                    <dt className="col-span-4 text-[13px] text-[var(--color-text-tertiary)]">{row.k}</dt>
                    <dd
                      className={`col-span-8 text-[var(--color-text-primary)] break-all ${
                        row.mono ? 'font-mono-tech text-[13px]' : ''
                      }`}
                    >
                      <span>{row.v}</span>
                      {row.isTracker && primaryHasSecret && (
                        <button
                          type="button"
                          onClick={() => setRevealPasskey((v) => !v)}
                          className="ml-2 text-[12px] font-sans font-semibold text-[var(--color-accent-text)] hover:underline cursor-pointer"
                        >
                          {revealPasskey ? '隐藏凭据' : '显示完整地址'}
                        </button>
                      )}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          )}

          {activeTab === 'trackers' && (
            <div className="space-y-2">
              {anyTrackerHasSecret && (
                <div className="pb-2 border-b border-[var(--color-border-subtle)] flex items-center justify-between text-[12px] text-[var(--color-text-tertiary)]">
                  <span>PT Passkey / 鉴权参数已默认脱敏保护</span>
                  <button
                    type="button"
                    onClick={() => setRevealPasskey((v) => !v)}
                    className="font-semibold text-[var(--color-accent-text)] hover:underline cursor-pointer"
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
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono-tech text-[13px] font-medium break-all">
                          {revealPasskey ? tr.url : maskTrackerUrl(tr.url)}
                        </span>
                        <span
                          className={`text-[12px] font-semibold shrink-0 ${
                            tr.status === 'error' ? 'text-[var(--color-accent-text)]' : 'text-[var(--color-text-secondary)]'
                          }`}
                        >
                          {tr.status_label}
                        </span>
                      </div>
                      <div className="text-[12px] text-[var(--color-text-tertiary)] tabular-nums-strict flex items-center gap-4">
                        <span>层 {tr.tier}</span>
                        <span>做种 {tr.num_seeds}</span>
                        <span>下载 {tr.num_leeches}</span>
                        <span>下次汇报 {tr.next_announce}</span>
                      </div>
                      <div className="text-[13px] text-[var(--color-text-secondary)]">{tr.msg}</div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {activeTab === 'peers' && (
            <div className="divide-y divide-[var(--color-border-subtle)]">
              {peers.length === 0 ? (
                <div className="py-10 text-center text-[14px] text-[var(--color-text-secondary)]">
                  {loading ? '正在加载对等用户…' : '当前无活跃连接的对等用户'}
                </div>
              ) : (
                peers.map((p, idx) => (
                  <div key={`${p.ip}:${p.port}:${idx}`} className="py-3.5 flex items-center justify-between gap-4 text-[13px]">
                    <div className="min-w-0">
                      <div className="font-mono-tech font-medium">
                        {p.country} · {p.ip}:{p.port}
                      </div>
                      <div className="text-[12px] text-[var(--color-text-tertiary)] mt-0.5">
                        {p.client} · {p.connection} · {p.flags}
                      </div>
                    </div>
                    <div className="text-right tabular-nums-strict shrink-0">
                      <div className="font-medium">{formatPercent(p.progress)}</div>
                      <div className="text-[12px] text-[var(--color-text-secondary)]">
                        {p.dl_speed > 0 ? `↓ ${formatSpeedZero(p.dl_speed)}` : p.up_speed > 0 ? `↑ ${formatSpeedZero(p.up_speed)}` : '空闲'}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {activeTab === 'files' && (
            <TorrentFileTree
              torrentHash={torrent.hash}
              files={files}
              loading={loading}
              onChangeFilesPriority={changeFilesPriority}
              onRenameFile={renameTorrentFile}
            />
          )}

          {activeTab === 'http' && (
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
                      <span className="font-mono-tech text-[12px] break-all">{src}</span>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(src).catch(() => {});
                          onNotify?.('已复制 HTTP 源地址');
                        }}
                        className="text-[12px] font-semibold text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] cursor-pointer shrink-0"
                      >
                        复制
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'speed' && (
            <div className="space-y-4">
              <TorrentSpeedLimitPanel
                torrentHash={torrent.hash}
                dlLimitBytes={torrent.dl_limit}
                upLimitBytes={torrent.up_limit}
                onSaveLimits={(limits) => onUpdateSpeedLimits([torrent.hash], limits)}
                onNotify={onNotify}
              />
              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[13px] tabular-nums-strict">
                <span className="inline-flex items-center gap-2">
                  <span className="w-4 h-[2px] bg-[var(--color-accent)]" />
                  下载（{(speedHistory[speedHistory.length - 1]?.dl ?? 0).toFixed(2)} MiB/s）
                </span>
                <span className="inline-flex items-center gap-2 text-[var(--color-text-secondary)]">
                  <span className="w-4 h-[2px] bg-[var(--color-text-primary)]" />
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
        </div>
      </aside>
    </div>
  );
};

export const SimpleSpeedSvg: React.FC<{
  samples: SpeedSample[];
  dlLimitBytes?: number;
  upLimitBytes?: number;
}> = ({ samples, dlLimitBytes = 0, upLimitBytes = 0 }) => {
  const width = 520;
  const height = 180;
  const padL = 42;
  const padR = 10;
  const padT = 12;
  const padB = 24;
  const pw = width - padL - padR;
  const ph = height - padT - padB;
  const peak = Math.max(...samples.map((s) => Math.max(s.dl, s.up)), 0);

  let max = 1;
  if (peak > 0) {
    if (peak < 0.1) max = Math.max(0.05, Math.ceil((peak * 1.15) / 0.05) * 0.05);
    else if (peak < 1) max = Math.ceil((peak * 1.15) / 0.2) * 0.2;
    else if (peak < 5) max = Math.ceil((peak * 1.15) / 1) * 1;
    else max = Math.ceil((peak * 1.15) / 5) * 5;
  }

  const dlLimitMiB = dlLimitBytes > 0 ? dlLimitBytes / (1024 * 1024) : 0;
  const upLimitMiB = upLimitBytes > 0 ? upLimitBytes / (1024 * 1024) : 0;

  const toPts = (k: 'dl' | 'up') =>
    samples
      .map((s, i) => {
        const x = padL + (i / Math.max(1, samples.length - 1)) * pw;
        const y = padT + ph - (s[k] / max) * ph;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');

  const decimals = max < 1 ? 2 : max < 5 ? 1 : 0;
  const ticks = [0, max / 3, (max * 2) / 3, max];

  return (
    <div className="border border-[var(--color-border)] p-3 bg-[var(--color-surface)]">
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-44" role="img" aria-label="传输速率曲线">
        {ticks.map((v, idx) => {
          const y = padT + ph - (v / max) * ph;
          return (
            <g key={idx}>
              <line x1={padL} y1={y} x2={width - padR} y2={y} stroke="var(--color-border-subtle)" strokeWidth="1" />
              <text x={padL - 8} y={y + 4} textAnchor="end" fill="var(--color-text-tertiary)" fontSize="11">
                {v === 0 ? '0' : v.toFixed(decimals)}
              </text>
            </g>
          );
        })}
        {dlLimitMiB > 0 && dlLimitMiB <= max && (
          <line
            x1={padL}
            y1={padT + ph - (dlLimitMiB / max) * ph}
            x2={width - padR}
            y2={padT + ph - (dlLimitMiB / max) * ph}
            stroke="var(--color-accent)"
            strokeWidth="1"
            strokeDasharray="4 3"
            opacity="0.7"
          />
        )}
        {upLimitMiB > 0 && upLimitMiB <= max && (
          <line
            x1={padL}
            y1={padT + ph - (upLimitMiB / max) * ph}
            x2={width - padR}
            y2={padT + ph - (upLimitMiB / max) * ph}
            stroke="var(--color-text-primary)"
            strokeWidth="1"
            strokeDasharray="4 3"
            opacity="0.6"
          />
        )}
        <polyline fill="none" stroke="var(--color-text-primary)" strokeWidth="1.75" points={toPts('up')} />
        <polyline fill="none" stroke="var(--color-accent)" strokeWidth="2.25" points={toPts('dl')} />
        {samples.map((s, i) => {
          if (i % 5 !== 0 && i !== samples.length - 1) return null;
          const x = padL + (i / Math.max(1, samples.length - 1)) * pw;
          const anchor = i === samples.length - 1 ? 'end' : i === 0 ? 'start' : 'middle';
          return (
            <text key={`${s.time}-${i}`} x={x} y={height - 4} textAnchor={anchor} fill="var(--color-text-tertiary)" fontSize="11">
              {s.time}
            </text>
          );
        })}
      </svg>
    </div>
  );
};
