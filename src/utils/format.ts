import type { TorrentInfo, TorrentState } from '../types/qbt';

const NBSP = '\u00A0';

export function splitBytes(bytes: number): { value: string; unit: string } {
  if (!Number.isFinite(bytes) || bytes <= 0) return { value: '0', unit: 'B' };
  const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB'];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  const decimals = idx === 0 ? 0 : 2;
  return { value: val.toFixed(decimals), unit: units[idx] };
}

export function formatBytes(bytes: number): string {
  const { value, unit } = splitBytes(bytes);
  return `${value}${NBSP}${unit}`;
}

export function splitSpeed(bytesPerSec: number): { value: string; unit: string } {
  if (!Number.isFinite(bytesPerSec) || bytesPerSec <= 0) {
    return { value: '0.00', unit: 'B/s' };
  }
  const units = ['B/s', 'KiB/s', 'MiB/s', 'GiB/s'];
  let idx = 0;
  let val = bytesPerSec;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return { value: val.toFixed(2), unit: units[idx] };
}

export function formatSpeed(bytesPerSec: number): string {
  if (!Number.isFinite(bytesPerSec) || bytesPerSec <= 0) return '—';
  const { value, unit } = splitSpeed(bytesPerSec);
  return `${value}${NBSP}${unit}`;
}

export function formatSpeedZero(bytesPerSec: number): string {
  const { value, unit } = splitSpeed(bytesPerSec);
  return `${value}${NBSP}${unit}`;
}

export function formatSpeedLimit(bytesPerSec: number): string {
  if (!Number.isFinite(bytesPerSec) || bytesPerSec <= 0) return '无限制';
  const { value, unit } = splitSpeed(bytesPerSec);
  return `${value}${NBSP}${unit}`;
}

export function formatEta(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0 || seconds >= 8640000) return '∞';
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  if (d > 0) return `${d}d${NBSP}${h}h`;
  if (h > 0) return `${h}h${NBSP}${String(m).padStart(2, '0')}m`;
  if (m > 0) return `${m}m${NBSP}${String(s).padStart(2, '0')}s`;
  return `${s}s`;
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0m';
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (d > 0) return `${d}d${NBSP}${h}h`;
  if (h > 0) return `${h}h${NBSP}${m}m`;
  return `${m}m`;
}

export function formatPercent(progress: number): string {
  if (progress >= 1) return '100%';
  return `${(progress * 100).toFixed(1)}%`;
}

export function formatRatio(ratio: number): string {
  if (!Number.isFinite(ratio) || ratio < 0) return '—';
  return ratio.toFixed(2);
}

export function formatDate(unixSec: number): string {
  if (!Number.isFinite(unixSec) || unixSec <= 0) return '—';
  const d = new Date(unixSec * 1000);
  if (Number.isNaN(d.getTime())) return '—';
  const mo = String(d.getMonth() + 1).padStart(2, '0');
  const da = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${d.getFullYear()}-${mo}-${da} ${hh}:${mm}`;
}

export function formatClockTime(unixMs: number): string {
  if (!Number.isFinite(unixMs) || unixMs <= 0) return '—';
  const d = new Date(unixMs);
  if (Number.isNaN(d.getTime())) return '—';
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

export function extractHost(url: string): string {
  if (!url) return '无 Tracker';
  const trimmed = url.trim();
  if (!trimmed) return '无 Tracker';
  if (/^\*\*\[[^\]]+\]\*\*$/.test(trimmed)) return trimmed;
  if (/^(?:javascript|data|vbscript):/i.test(trimmed)) return '无效 Tracker';
  try {
    const parsed = new URL(trimmed);
    if (parsed.hostname) return parsed.hostname;
  } catch {
    // Fallback below strips credentials, path, query, and fragment so no passkey can leak
  }
  const withoutQuery = trimmed.split(/[?#]/)[0];
  const withoutScheme = withoutQuery.replace(/^[^/]*:\/\//, '');
  const withoutAuth = withoutScheme.replace(/^[^/]*@/, '');
  const hostPort = withoutAuth.split('/')[0];
  const hostOnly = hostPort.replace(/:\d+$/, '');
  return hostOnly || '无 Tracker';
}

const SAFE_TRACKER_PATH_SEGMENTS = new Set([
  'announce',
  'announce.php',
  'scrape',
  'scrape.php',
  'tracker',
  'bt',
  'torrent',
  'api',
  'v1',
  'v2',
]);

function isSensitivePathSegment(seg: string): boolean {
  if (!seg) return false;
  const lower = seg.toLowerCase();
  if (SAFE_TRACKER_PATH_SEGMENTS.has(lower)) return false;
  if (/passkey|secret|token|auth|key|pid|uid|sign/i.test(seg)) return true;
  if (/^[0-9a-f]{12,}$/i.test(seg)) return true;
  if (seg.length >= 10 && /[0-9]/.test(seg) && /[a-zA-Z_-]/.test(seg)) return true;
  if (seg.length >= 16) return true;
  return false;
}

/**
 * Mask PT passkey / auth tokens in tracker URLs by default.
 * Preserves scheme, hostname, port, standard announce paths, and query parameter names,
 * while hiding credentials, high-entropy path tokens, and all query parameter values.
 */
export function maskTrackerUrl(url: string): string {
  if (!url) return '—';
  const trimmed = url.trim();
  if (!trimmed) return '—';
  if (/^\*\*\[[^\]]+\]\*\*$/.test(trimmed)) return trimmed;
  if (/^(?:javascript|data|vbscript):/i.test(trimmed)) return '[已屏蔽非 HTTP Tracker 地址]';

  try {
    const parsed = new URL(trimmed);
    const maskedPath = parsed.pathname
      .split('/')
      .map((seg) => (isSensitivePathSegment(seg) ? '••••••••' : seg))
      .join('/');

    let maskedQuery = '';
    if (parsed.search) {
      const pairs = parsed.search
        .slice(1)
        .split('&')
        .filter(Boolean)
        .map((pair) => {
          const eqIdx = pair.indexOf('=');
          if (eqIdx === -1) return '••••••••';
          const key = pair.slice(0, eqIdx);
          return `${key}=••••••••`;
        });
      if (pairs.length > 0) maskedQuery = `?${pairs.join('&')}`;
    }

    const authPrefix = parsed.username || parsed.password ? '••••@' : '';
    const hostPart = parsed.port ? `${parsed.hostname}:${parsed.port}` : parsed.hostname;
    const maskedHash = parsed.hash ? '#••••••••' : '';
    return `${parsed.protocol}//${authPrefix}${hostPart}${maskedPath}${maskedQuery}${maskedHash}`;
  } catch {
    // Fallback masking for non-standard URLs so passkeys are never exposed raw
    const qIdx = trimmed.indexOf('?');
    const basePart = qIdx >= 0 ? trimmed.slice(0, qIdx) : trimmed;
    const queryPart = qIdx >= 0 ? trimmed.slice(qIdx + 1) : '';
    const maskedBase = basePart
      .replace(/(\/\/)[^/@]+@/, '$1••••@')
      .split('/')
      .map((seg, i) => (i >= 3 && isSensitivePathSegment(seg) ? '••••••••' : seg))
      .join('/');
    if (!queryPart) return maskedBase;
    const maskedPairs = queryPart
      .split('&')
      .filter(Boolean)
      .map((pair) => {
        const eqIdx = pair.indexOf('=');
        return eqIdx === -1 ? '••••••••' : `${pair.slice(0, eqIdx)}=••••••••`;
      });
    return `${maskedBase}?${maskedPairs.join('&')}`;
  }
}

export interface StateMeta {
  label: string;
  idleSpeedText: string;
  kind: 'downloading' | 'seeding' | 'stopped' | 'checking' | 'queued' | 'error';
}

export function getStateMeta(state: TorrentState): StateMeta {
  switch (state) {
    case 'downloading':
      return { label: '下载中', idleSpeedText: '等待连接', kind: 'downloading' };
    case 'forcedDL':
      return { label: '下载中', idleSpeedText: '等待连接', kind: 'downloading' };
    case 'metaDL':
    case 'forcedMetaDL':
      return { label: '获取元数据…', idleSpeedText: '等待连接', kind: 'downloading' };
    case 'stalledDL':
      return { label: '等待连接', idleSpeedText: '等待连接', kind: 'queued' };
    case 'queuedDL':
      return { label: '排队中', idleSpeedText: '排队中', kind: 'queued' };
    case 'checkingDL':
    case 'checkingUP':
    case 'checkingResumeData':
      return { label: '校验中', idleSpeedText: '校验中', kind: 'checking' };
    case 'allocating':
      return { label: '分配空间中', idleSpeedText: '分配空间中', kind: 'checking' };
    case 'moving':
      return { label: '移动中', idleSpeedText: '移动中', kind: 'checking' };
    case 'uploading':
    case 'forcedUP':
    case 'stalledUP':
    case 'queuedUP':
      return { label: '做种中', idleSpeedText: '空闲', kind: 'seeding' };
    case 'stoppedDL':
      return { label: '已停止', idleSpeedText: '已停止', kind: 'stopped' };
    case 'stoppedUP':
      return { label: '已完成', idleSpeedText: '—', kind: 'stopped' };
    case 'missingFiles':
      return { label: '文件缺失', idleSpeedText: '—', kind: 'error' };
    case 'error':
      return { label: '异常', idleSpeedText: '—', kind: 'error' };
    case 'unknown':
    default:
      return { label: '未知状态', idleSpeedText: '—', kind: 'queued' };
  }
}

export function matchesStatusFilter(t: TorrentInfo, filter: string): boolean {
  switch (filter) {
    case 'all':
      return true;
    case 'downloading':
      return [
        'downloading',
        'forcedDL',
        'metaDL',
        'forcedMetaDL',
        'stalledDL',
        'queuedDL',
        'checkingDL',
        'allocating',
      ].includes(t.state);
    case 'seeding':
      return ['uploading', 'forcedUP', 'stalledUP', 'queuedUP'].includes(t.state);
    case 'completed':
      return t.progress >= 1;
    case 'stopped':
      return t.state === 'stoppedDL' || t.state === 'stoppedUP';
    case 'active':
      return t.dlspeed > 0 || t.upspeed > 0;
    case 'inactive':
      return t.dlspeed === 0 && t.upspeed === 0;
    case 'checking':
      return (
        t.state === 'checkingDL' ||
        t.state === 'checkingUP' ||
        t.state === 'checkingResumeData' ||
        t.state === 'moving' ||
        t.state === 'allocating'
      );
    case 'errored':
      return t.state === 'error' || t.state === 'missingFiles';
    default:
      return true;
  }
}
