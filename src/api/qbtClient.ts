/**
 * qBittorrent Web API v2 Client (v5.0+ & v4.x Auto-Compatible)
 * - Same-origin relative URLs (`./api/v2/...`) work at root and behind subpath reverse proxies.
 * - Uses HTTP-Only SID cookie (`credentials: 'same-origin'`), zero external origins.
 * - Auto-detects Web API >= 2.11 (qBittorrent v5.0+) for `start`/`stop` vs `resume`/`pause`,
 *   falling back to v4 endpoints ONLY on HTTP 404.
 * - Guards all torrent write endpoints against empty hashes and `'all'`.
 */

import type {
  AddTorrentPayload,
  AppPreferences,
  CategoryInfo,
  PeerInfo,
  ServerState,
  TorrentFile,
  TorrentInfo,
  TorrentProperties,
  TorrentState,
  TrackerInfo,
} from '../types/qbt';

export class QbtUnauthorizedError extends Error {
  constructor() {
    super('Unauthorized (403)');
    this.name = 'QbtUnauthorizedError';
  }
}

export class QbtHttpError extends Error {
  status: number;
  body: string;

  constructor(status: number, body: string, message?: string) {
    super(message ?? `HTTP ${status}: ${body || '请求失败'}`);
    this.name = 'QbtHttpError';
    this.status = status;
    this.body = body;
  }
}

export type ProbeSessionResult =
  | { status: 'authenticated'; appVersion: string; apiVersion: string; isV5: boolean }
  | { status: 'unauthenticated' }
  | { status: 'network_error'; error: string; httpStatus?: number };

export interface MainDataResponse {
  rid: number;
  full_update?: boolean;
  torrents?: Record<string, Partial<RawTorrentApi>>;
  torrents_removed?: string[];
  categories?: Record<string, { name?: string; savePath?: string }>;
  categories_removed?: string[];
  tags?: string[];
  tags_removed?: string[];
  server_state?: Partial<RawServerStateApi>;
}

export interface TorrentPeersSyncResponse {
  rid: number;
  full_update?: boolean;
  peers?: Record<string, Record<string, unknown>>;
  peers_removed?: string[];
}

export interface RawTorrentApi {
  hash?: string;
  infohash_v1?: string;
  infohash_v2?: string;
  name?: string;
  size?: number;
  total_size?: number;
  progress?: number;
  dlspeed?: number;
  upspeed?: number;
  priority?: number;
  num_seeds?: number;
  num_complete?: number;
  num_leechs?: number;
  num_incomplete?: number;
  ratio?: number;
  eta?: number;
  state?: string;
  category?: string;
  tags?: string;
  save_path?: string;
  added_on?: number;
  completion_on?: number;
  downloaded?: number;
  uploaded?: number;
  dl_limit?: number;
  up_limit?: number;
  tracker?: string;
  availability?: number;
  seq_dl?: boolean;
  f_l_piece_prio?: boolean;
  auto_tmm?: boolean;
  seeding_time?: number;
  time_active?: number;
}

export interface RawServerStateApi {
  dl_info_speed?: number;
  up_info_speed?: number;
  dl_info_data?: number;
  up_info_data?: number;
  alltime_dl?: number;
  alltime_ul?: number;
  free_space_on_disk?: number;
  dht_nodes?: number;
  connection_status?: 'connected' | 'firewalled' | 'disconnected';
  use_alt_speed_limits?: boolean;
  dl_rate_limit?: number;
  up_rate_limit?: number;
  global_ratio?: string;
}

export interface RssFeedItem {
  id: string;
  title: string;
  date: string;
  torrentURL: string;
  link?: string;
  isRead?: boolean;
  description?: string;
}

export interface RssFeedNode {
  name: string;
  path: string;
  url: string;
  uid?: string;
  isLoading?: boolean;
  hasError?: boolean;
  articles: RssFeedItem[];
}

export interface SearchPluginInfo {
  name: string;
  fullName: string;
  enabled: boolean;
  version: string;
  url: string;
}

export interface SearchResultItem {
  fileName: string;
  fileUrl: string;
  fileSize: number;
  nbSeeders: number;
  nbLeechers: number;
  siteUrl: string;
  descrLink: string;
}

export interface QbtLogEntry {
  id: number;
  message: string;
  timestamp: number;
  type: number; // 1=NORMAL, 2=INFO, 4=WARNING, 8=CRITICAL
}

let detectedIsV5 = true;
let unauthorizedHandler: (() => void) | null = null;
let mockNetworkBlocked = false;

export function setUnauthorizedHandler(fn: (() => void) | null) {
  unauthorizedHandler = fn;
}

/**
 * Dev-only runtime defense: prevents any network call to qBittorrent APIs while in Mock mode.
 * Dead-code eliminated in production builds via `import.meta.env.DEV`.
 */
export function setMockNetworkBlocked(blocked: boolean) {
  if (import.meta.env.DEV) {
    mockNetworkBlocked = blocked;
  }
}

async function readDevProxyErrorMessage(res: Response): Promise<string | null> {
  if (!import.meta.env.DEV) return null;
  if (!res.headers.get('X-QB-Dev-Proxy-Error')) return null;
  try {
    const data = (await res.json()) as { message?: string };
    if (typeof data?.message === 'string' && data.message.trim()) {
      return data.message.trim();
    }
  } catch {
    // ignore malformed dev proxy payload
  }
  return null;
}

/**
 * Defense-in-depth guard: blocks empty hash lists, wildcard `'all'`, and pipe injection.
 */
export const MAX_QBT_SPEED_LIMIT_BYTES = 2147483647; // libtorrent / qBittorrent int32 ceiling

export function assertSafeHashes(hashes: string[]): string {
  if (!Array.isArray(hashes) || hashes.length === 0) {
    throw new Error('操作目标不能为空');
  }
  const cleaned: string[] = [];
  for (const h of hashes) {
    const trimmed = typeof h === 'string' ? h.trim() : '';
    if (!trimmed || trimmed.toLowerCase() === 'all' || trimmed.includes('|')) {
      throw new Error('检测到非法的任务哈希参数，已拦截操作');
    }
    cleaned.push(trimmed);
  }
  return cleaned.join('|');
}

export function assertSafeHash(hash: string): string {
  const trimmed = typeof hash === 'string' ? hash.trim() : '';
  if (!trimmed || trimmed.toLowerCase() === 'all' || trimmed.includes('|')) {
    throw new Error('检测到非法的任务哈希参数，已拦截操作');
  }
  return trimmed;
}

export function normalizeTorrentState(raw?: string): TorrentState {
  switch (raw) {
    case 'pausedDL':
      return 'stoppedDL';
    case 'pausedUP':
      return 'stoppedUP';
    case 'downloading':
    case 'forcedDL':
    case 'metaDL':
    case 'forcedMetaDL':
    case 'stalledDL':
    case 'queuedDL':
    case 'checkingDL':
    case 'allocating':
    case 'uploading':
    case 'forcedUP':
    case 'stalledUP':
    case 'queuedUP':
    case 'checkingUP':
    case 'checkingResumeData':
    case 'moving':
    case 'stoppedDL':
    case 'stoppedUP':
    case 'missingFiles':
    case 'error':
    case 'unknown':
      return raw;
    default:
      return 'unknown';
  }
}

export function parseTagsField(rawTags?: string | string[]): string[] {
  if (!rawTags) return [];
  if (Array.isArray(rawTags)) return rawTags;
  return rawTags
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export function mapRawTorrent(hash: string, raw: Partial<RawTorrentApi>, prev?: TorrentInfo): TorrentInfo {
  const base: TorrentInfo = prev ?? {
    hash,
    infohash_v1: hash,
    infohash_v2: '',
    name: hash,
    size: 0,
    progress: 0,
    dlspeed: 0,
    upspeed: 0,
    priority: 0,
    num_seeds: 0,
    num_complete: 0,
    num_leechs: 0,
    num_incomplete: 0,
    ratio: 0,
    eta: 8640000,
    state: 'unknown',
    category: '',
    tags: [],
    save_path: '',
    added_on: 0,
    completion_on: -1,
    downloaded: 0,
    uploaded: 0,
    dl_limit: 0,
    up_limit: 0,
    tracker: '',
    availability: 0,
    seq_dl: false,
    f_l_piece_prio: false,
    auto_tmm: false,
  };

  return {
    ...base,
    hash,
    infohash_v1: raw.infohash_v1 ?? base.infohash_v1,
    infohash_v2: raw.infohash_v2 ?? base.infohash_v2,
    name: raw.name ?? base.name,
    size: raw.size ?? raw.total_size ?? base.size,
    progress: raw.progress ?? base.progress,
    dlspeed: raw.dlspeed ?? base.dlspeed,
    upspeed: raw.upspeed ?? base.upspeed,
    priority: raw.priority ?? base.priority,
    num_seeds: raw.num_seeds ?? base.num_seeds,
    num_complete: raw.num_complete ?? base.num_complete,
    num_leechs: raw.num_leechs ?? base.num_leechs,
    num_incomplete: raw.num_incomplete ?? base.num_incomplete,
    ratio: raw.ratio ?? base.ratio,
    eta: raw.eta ?? base.eta,
    state: raw.state !== undefined ? normalizeTorrentState(raw.state) : base.state,
    category: raw.category ?? base.category,
    tags: raw.tags !== undefined ? parseTagsField(raw.tags) : base.tags,
    save_path: raw.save_path ?? base.save_path,
    added_on: raw.added_on ?? base.added_on,
    completion_on: raw.completion_on ?? base.completion_on,
    downloaded: raw.downloaded ?? base.downloaded,
    uploaded: raw.uploaded ?? base.uploaded,
    dl_limit:
      raw.dl_limit !== undefined
        ? Number.isFinite(raw.dl_limit) && raw.dl_limit > 0
          ? raw.dl_limit
          : 0
        : base.dl_limit,
    up_limit:
      raw.up_limit !== undefined
        ? Number.isFinite(raw.up_limit) && raw.up_limit > 0
          ? raw.up_limit
          : 0
        : base.up_limit,
    tracker: raw.tracker ?? base.tracker,
    availability: raw.availability ?? base.availability,
    seq_dl: raw.seq_dl ?? base.seq_dl,
    f_l_piece_prio: raw.f_l_piece_prio ?? base.f_l_piece_prio,
    auto_tmm: raw.auto_tmm ?? base.auto_tmm,
  };
}

export function mapRawServerState(raw?: Partial<RawServerStateApi>, prev?: ServerState): ServerState {
  const base: ServerState = prev ?? {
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
  if (!raw) return base;
  return {
    ...base,
    dl_info_speed: raw.dl_info_speed ?? base.dl_info_speed,
    up_info_speed: raw.up_info_speed ?? base.up_info_speed,
    dl_info_data: raw.dl_info_data ?? base.dl_info_data,
    up_info_data: raw.up_info_data ?? base.up_info_data,
    alltime_dl: raw.alltime_dl ?? base.alltime_dl,
    alltime_ul: raw.alltime_ul ?? base.alltime_ul,
    free_space_on_disk: raw.free_space_on_disk ?? base.free_space_on_disk,
    dht_nodes: raw.dht_nodes ?? base.dht_nodes,
    connection_status: raw.connection_status ?? base.connection_status,
    use_alt_speed_limits: raw.use_alt_speed_limits ?? base.use_alt_speed_limits,
    dl_rate_limit: raw.dl_rate_limit ?? base.dl_rate_limit,
    up_rate_limit: raw.up_rate_limit ?? base.up_rate_limit,
    global_ratio: raw.global_ratio ?? base.global_ratio,
  };
}

interface ApiFetchOptions extends RequestInit {
  timeoutMs?: number;
}

async function apiFetch(path: string, init?: ApiFetchOptions): Promise<Response> {
  if (import.meta.env.DEV && mockNetworkBlocked) {
    throw new Error('Mock 预览模式禁止发送真实 qBittorrent 网络请求');
  }
  const { timeoutMs = 15000, signal: callerSignal, ...fetchInit } = init ?? {};
  const controller = new AbortController();
  let timedOut = false;

  const onCallerAbort = () => controller.abort();
  if (callerSignal) {
    if (callerSignal.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    callerSignal.addEventListener('abort', onCallerAbort, { once: true });
  }

  const timer =
    timeoutMs > 0
      ? window.setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, timeoutMs)
      : undefined;

  let res: Response;
  try {
    res = await fetch(`./api/v2/${path}`, {
      credentials: 'same-origin',
      ...fetchInit,
      signal: controller.signal,
    });
  } catch (err) {
    if (timedOut) {
      throw new Error('网络错误：请求超时，请检查服务连接状态');
    }
    throw err;
  } finally {
    if (timer !== undefined) window.clearTimeout(timer);
    if (callerSignal) callerSignal.removeEventListener('abort', onCallerAbort);
  }

  if (res.status === 403) {
    unauthorizedHandler?.();
    throw new QbtUnauthorizedError();
  }
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    const concise = body.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160);
    throw new QbtHttpError(res.status, body, `HTTP ${res.status}: ${concise || res.statusText}`);
  }
  return res;
}

async function parseJsonSafe<T>(res: Response, label = '响应'): Promise<T> {
  const text = await res.text();
  if (!text.trim()) {
    throw new Error(`${label}为空`);
  }
  try {
    const parsed = JSON.parse(text);
    if (parsed === null || typeof parsed !== 'object') {
      throw new Error(`${label}格式异常`);
    }
    return parsed as T;
  } catch {
    throw new Error(`${label}非合法 JSON`);
  }
}

async function postForm(
  path: string,
  params: Record<string, string | number | boolean>,
  options?: { signal?: AbortSignal; timeoutMs?: number },
): Promise<string> {
  const body = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    body.set(k, String(v));
  }
  const res = await apiFetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
    signal: options?.signal,
    timeoutMs: options?.timeoutMs,
  });
  return res.text();
}

function downsamplePieces(pieces: number[], maxBuckets = 96): number[] {
  if (!Array.isArray(pieces) || pieces.length === 0) return [];
  if (pieces.length <= maxBuckets) return pieces;
  const out: number[] = [];
  const step = pieces.length / maxBuckets;
  for (let i = 0; i < maxBuckets; i++) {
    const start = Math.floor(i * step);
    const end = Math.max(start + 1, Math.floor((i + 1) * step));
    let have = 0;
    let downloading = 0;
    for (let j = start; j < end && j < pieces.length; j++) {
      if (pieces[j] === 2) have++;
      else if (pieces[j] === 1) downloading++;
    }
    const len = Math.max(1, end - start);
    if (have / len >= 0.6) out.push(2);
    else if (downloading > 0 || have > 0) out.push(1);
    else out.push(0);
  }
  return out;
}

function mapTrackerStatus(status: number): { key: TrackerInfo['status']; label: string } {
  switch (status) {
    case 0:
      return { key: 'disabled', label: '已禁用' };
    case 1:
      return { key: 'updating', label: '尚未连接' };
    case 2:
      return { key: 'working', label: '正常工作中' };
    case 3:
      return { key: 'updating', label: '正在汇报…' };
    default:
      return { key: 'error', label: '汇报异常' };
  }
}

export function mapRawPeer(raw: Record<string, unknown>, prev?: PeerInfo): PeerInfo {
  return {
    ip: raw.ip !== undefined ? String(raw.ip) : (prev?.ip ?? ''),
    port: raw.port !== undefined ? Number(raw.port) : (prev?.port ?? 0),
    country:
      raw.country_code !== undefined || raw.country !== undefined
        ? String(raw.country_code ?? raw.country ?? '--').toUpperCase()
        : (prev?.country ?? '--'),
    client: raw.client !== undefined ? String(raw.client) : (prev?.client ?? 'Unknown'),
    connection: raw.connection !== undefined ? String(raw.connection) : (prev?.connection ?? 'BT'),
    flags: raw.flags !== undefined ? String(raw.flags) : (prev?.flags ?? ''),
    progress: raw.progress !== undefined ? Number(raw.progress) : (prev?.progress ?? 0),
    dl_speed: raw.dl_speed !== undefined ? Number(raw.dl_speed) : (prev?.dl_speed ?? 0),
    up_speed: raw.up_speed !== undefined ? Number(raw.up_speed) : (prev?.up_speed ?? 0),
    downloaded: raw.downloaded !== undefined ? Number(raw.downloaded) : (prev?.downloaded ?? 0),
    uploaded: raw.uploaded !== undefined ? Number(raw.uploaded) : (prev?.uploaded ?? 0),
    relevance: raw.relevance !== undefined ? Number(raw.relevance) : (prev?.relevance ?? 0),
  };
}

export const qbtApi = {
  /** Probe session with 3-state outcome distinguishing 403 unauthenticated vs 5xx/network errors */
  async probeSession(signal?: AbortSignal): Promise<ProbeSessionResult> {
    if (import.meta.env.DEV && mockNetworkBlocked) {
      return { status: 'network_error', error: 'Mock 预览模式不连接真实服务端' };
    }
    const controller = new AbortController();
    const onAbort = () => controller.abort();
    if (signal) {
      if (signal.aborted) return { status: 'network_error', error: '连接检测已取消' };
      signal.addEventListener('abort', onAbort, { once: true });
    }
    const timer = window.setTimeout(() => controller.abort(), 10000);
    try {
      const [verRes, apiRes] = await Promise.all([
        fetch('./api/v2/app/version', { credentials: 'same-origin', signal: controller.signal }),
        fetch('./api/v2/app/webapiVersion', { credentials: 'same-origin', signal: controller.signal }),
      ]);
      if (verRes.status === 403 || apiRes.status === 403) {
        return { status: 'unauthenticated' };
      }
      if (!verRes.ok || !apiRes.ok) {
        const badRes = !verRes.ok ? verRes : apiRes;
        const devMsg = await readDevProxyErrorMessage(badRes);
        return {
          status: 'network_error',
          httpStatus: badRes.status,
          error:
            devMsg ??
            `无法连接服务端（HTTP ${badRes.status}），请确认 qBittorrent 与反向代理运行正常。`,
        };
      }
      const appVersion = (await verRes.text()).trim();
      const apiVersion = (await apiRes.text()).trim();
      const [maj, min] = apiVersion.split('.').map((n) => Number(n) || 0);
      detectedIsV5 = maj > 2 || (maj === 2 && min >= 11);
      return { status: 'authenticated', appVersion, apiVersion, isV5: detectedIsV5 };
    } catch {
      return {
        status: 'network_error',
        error: '无法连接到 qBittorrent 服务，请检查网络连接或服务端状态。',
      };
    } finally {
      window.clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onAbort);
    }
  },

  async login(username: string, password: string): Promise<{ ok: boolean; error?: string }> {
    if (import.meta.env.DEV && mockNetworkBlocked) {
      return { ok: false, error: 'Mock 预览模式禁止发送真实登录请求' };
    }
    const body = new URLSearchParams({ username, password });
    const res = await fetch('./api/v2/auth/login', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
    if (res.status === 403) {
      const devMsg = await readDevProxyErrorMessage(res);
      return { ok: false, error: devMsg ?? '登录失败次数过多，当前 IP 已被暂时封禁。' };
    }
    if (!res.ok) {
      const devMsg = await readDevProxyErrorMessage(res);
      return {
        ok: false,
        error:
          devMsg ?? `登录失败：服务端或反向代理异常（HTTP ${res.status}），请稍后重试。`,
      };
    }
    const text = (await res.text()).trim();
    if (text === 'Ok.') return { ok: true };
    if (text === 'Fails.') return { ok: false, error: '用户名或密码错误，请重新检查。' };
    return { ok: false, error: '登录失败：服务端返回了意外响应，请检查反向代理配置。' };
  },

  async logout(): Promise<void> {
    if (import.meta.env.DEV && mockNetworkBlocked) return;
    await fetch('./api/v2/auth/logout', { method: 'POST', credentials: 'same-origin' }).catch(() => {});
  },

  async syncMainData(rid: number, signal?: AbortSignal): Promise<MainDataResponse> {
    const safeRid = Number.isFinite(rid) ? rid : 0;
    const res = await apiFetch(`sync/maindata?rid=${safeRid}`, { signal, timeoutMs: 15000 });
    return parseJsonSafe<MainDataResponse>(res, '同步响应');
  },

  async startTorrents(hashes: string[]): Promise<void> {
    const joined = assertSafeHashes(hashes);
    if (detectedIsV5) {
      try {
        await postForm('torrents/start', { hashes: joined });
      } catch (err) {
        if (err instanceof QbtHttpError && err.status === 404) {
          detectedIsV5 = false;
          await postForm('torrents/resume', { hashes: joined });
          return;
        }
        throw err;
      }
    } else {
      await postForm('torrents/resume', { hashes: joined });
    }
  },

  async stopTorrents(hashes: string[]): Promise<void> {
    const joined = assertSafeHashes(hashes);
    if (detectedIsV5) {
      try {
        await postForm('torrents/stop', { hashes: joined });
      } catch (err) {
        if (err instanceof QbtHttpError && err.status === 404) {
          detectedIsV5 = false;
          await postForm('torrents/pause', { hashes: joined });
          return;
        }
        throw err;
      }
    } else {
      await postForm('torrents/pause', { hashes: joined });
    }
  },

  async forceStartTorrents(hashes: string[], value = true): Promise<void> {
    const joined = assertSafeHashes(hashes);
    await postForm('torrents/setForceStart', { hashes: joined, value });
  },

  async recheckTorrents(hashes: string[]): Promise<void> {
    const joined = assertSafeHashes(hashes);
    await postForm('torrents/recheck', { hashes: joined });
  },

  async reannounceTorrents(hashes: string[]): Promise<void> {
    const joined = assertSafeHashes(hashes);
    await postForm('torrents/reannounce', { hashes: joined });
  },

  async deleteTorrents(hashes: string[], deleteFiles: boolean): Promise<void> {
    const joined = assertSafeHashes(hashes);
    await postForm('torrents/delete', { hashes: joined, deleteFiles });
  },

  async setCategory(hashes: string[], category: string): Promise<void> {
    const joined = assertSafeHashes(hashes);
    await postForm('torrents/setCategory', { hashes: joined, category });
  },

  async addTags(hashes: string[], tags: string[]): Promise<void> {
    const joined = assertSafeHashes(hashes);
    if (tags.length === 0) return;
    await postForm('torrents/addTags', { hashes: joined, tags: tags.join(',') });
  },

  async removeTags(hashes: string[], tags: string[]): Promise<void> {
    const joined = assertSafeHashes(hashes);
    if (tags.length === 0) return;
    await postForm('torrents/removeTags', { hashes: joined, tags: tags.join(',') });
  },

  async renameTorrent(hash: string, name: string): Promise<void> {
    const safeHash = assertSafeHash(hash);
    await postForm('torrents/rename', { hash: safeHash, name });
  },

  async setLocation(hashes: string[], location: string): Promise<void> {
    const joined = assertSafeHashes(hashes);
    await postForm('torrents/setLocation', { hashes: joined, location });
  },

  async setDownloadLimit(hashes: string[], limitBytesPerSec: number): Promise<void> {
    const joined = assertSafeHashes(hashes);
    if (!Number.isFinite(limitBytesPerSec) || limitBytesPerSec < 0) {
      throw new Error('下载限速必须为非负数值');
    }
    const rounded = Math.round(limitBytesPerSec);
    if (rounded > MAX_QBT_SPEED_LIMIT_BYTES) {
      throw new Error('下载限速超出 qBittorrent 支持上限（2047 MiB/s）');
    }
    await postForm('torrents/setDownloadLimit', {
      hashes: joined,
      limit: rounded,
    });
  },

  async setUploadLimit(hashes: string[], limitBytesPerSec: number): Promise<void> {
    const joined = assertSafeHashes(hashes);
    if (!Number.isFinite(limitBytesPerSec) || limitBytesPerSec < 0) {
      throw new Error('上传限速必须为非负数值');
    }
    const rounded = Math.round(limitBytesPerSec);
    if (rounded > MAX_QBT_SPEED_LIMIT_BYTES) {
      throw new Error('上传限速超出 qBittorrent 支持上限（2047 MiB/s）');
    }
    await postForm('torrents/setUploadLimit', {
      hashes: joined,
      limit: rounded,
    });
  },

  async addTorrents(payload: AddTorrentPayload): Promise<void> {
    const fd = new FormData();
    if (payload.urls.trim()) {
      fd.append('urls', payload.urls.trim());
    }
    if (payload.rawFiles && payload.rawFiles.length > 0) {
      for (const file of payload.rawFiles) {
        fd.append('torrents', file, file.name);
      }
    }
    if (!payload.urls.trim() && (!payload.rawFiles || payload.rawFiles.length === 0)) {
      throw new Error('请输入下载链接或选择 .torrent 文件');
    }
    if (payload.savePath.trim() && !payload.autoTmm) {
      fd.append('savepath', payload.savePath.trim());
    }
    if (payload.category) fd.append('category', payload.category);
    if (payload.tags.trim()) fd.append('tags', payload.tags.trim());
    fd.append('autoTMM', String(payload.autoTmm));
    fd.append('contentLayout', payload.contentLayout);
    if (payload.dlLimit > 0) fd.append('dlLimit', String(payload.dlLimit * 1024));
    if (payload.upLimit > 0) fd.append('upLimit', String(payload.upLimit * 1024));
    if (payload.skipChecking) fd.append('skip_checking', 'true');
    if (payload.sequentialDownload) fd.append('sequentialDownload', 'true');
    if (payload.firstLastPiecePrio) fd.append('firstLastPiecePrio', 'true');
    fd.append(detectedIsV5 ? 'stopped' : 'paused', String(!payload.startImmediately));

    const res = await apiFetch('torrents/add', { method: 'POST', body: fd });
    const text = (await res.text()).trim();
    if (text !== 'Ok.') {
      throw new Error(
        text === 'Fails.'
          ? '添加种子失败（可能为重复种子、无效链接或损坏的种子文件）'
          : text || '添加种子失败',
      );
    }
  },

  async toggleAltSpeed(): Promise<void> {
    await apiFetch('transfer/toggleSpeedLimitsMode', { method: 'POST' });
  },

  async getTorrentGeneral(hash: string, signal?: AbortSignal): Promise<TorrentProperties> {
    const safeHash = assertSafeHash(hash);
    const [propRes, pieceRes] = await Promise.all([
      apiFetch(`torrents/properties?hash=${encodeURIComponent(safeHash)}`, { signal }),
      apiFetch(`torrents/pieceStates?hash=${encodeURIComponent(safeHash)}`, { signal }),
    ]);
    const rawProps = await parseJsonSafe<Record<string, unknown>>(propRes, '种子属性');
    const rawPieces: number[] = await pieceRes.json().catch(() => []);
    return {
      save_path: String(rawProps.save_path ?? ''),
      creation_date: Number(rawProps.creation_date ?? 0),
      piece_size: Number(rawProps.piece_size ?? 0),
      pieces_have: Number(rawProps.pieces_have ?? 0),
      pieces_num: Number(rawProps.pieces_num ?? 0),
      comment: String(rawProps.comment ?? ''),
      created_by: String(rawProps.created_by ?? '—'),
      total_wasted: Number(rawProps.total_wasted ?? 0),
      total_uploaded: Number(rawProps.total_uploaded ?? 0),
      total_downloaded: Number(rawProps.total_downloaded ?? 0),
      dl_speed_avg: Number(rawProps.dl_speed_avg ?? 0),
      up_speed_avg: Number(rawProps.up_speed_avg ?? 0),
      dl_limit:
        Number.isFinite(Number(rawProps.dl_limit)) && Number(rawProps.dl_limit) > 0
          ? Number(rawProps.dl_limit)
          : 0,
      up_limit:
        Number.isFinite(Number(rawProps.up_limit)) && Number(rawProps.up_limit) > 0
          ? Number(rawProps.up_limit)
          : 0,
      time_elapsed: Number(rawProps.time_elapsed ?? 0),
      seeding_time: Number(rawProps.seeding_time ?? 0),
      nb_connections: Number(rawProps.nb_connections ?? 0),
      nb_connections_limit: Number(rawProps.nb_connections_limit ?? 0),
      share_ratio: Number(rawProps.share_ratio ?? 0),
      piece_states: downsamplePieces(rawPieces, 96),
    };
  },

  async getTorrentTrackers(hash: string, signal?: AbortSignal): Promise<TrackerInfo[]> {
    const safeHash = assertSafeHash(hash);
    const trRes = await apiFetch(`torrents/trackers?hash=${encodeURIComponent(safeHash)}`, { signal });
    const rawTrackers: Array<Record<string, unknown>> = await trRes.json().catch(() => []);
    if (!Array.isArray(rawTrackers)) return [];
    return rawTrackers.map((tr) => {
      const st = mapTrackerStatus(Number(tr.status ?? 0));
      return {
        url: String(tr.url ?? ''),
        status: st.key,
        status_label: st.label,
        tier: Number(tr.tier ?? 0),
        num_peers: Math.max(0, Number(tr.num_peers ?? 0)),
        num_seeds: Math.max(0, Number(tr.num_seeds ?? 0)),
        num_leeches: Math.max(0, Number(tr.num_leeches ?? 0)),
        num_downloaded: Math.max(0, Number(tr.num_downloaded ?? 0)),
        msg: String(tr.msg ?? ''),
        next_announce: '—',
      };
    });
  },

  async getTorrentFiles(hash: string, signal?: AbortSignal): Promise<TorrentFile[]> {
    const safeHash = assertSafeHash(hash);
    const fileRes = await apiFetch(`torrents/files?hash=${encodeURIComponent(safeHash)}`, { signal });
    const rawFiles: Array<Record<string, unknown>> = await fileRes.json().catch(() => []);
    if (!Array.isArray(rawFiles)) return [];
    return rawFiles.map((f, idx) => ({
      index: Number(f.index ?? idx),
      name: String(f.name ?? ''),
      size: Number(f.size ?? 0),
      progress: Number(f.progress ?? 0),
      priority: Number(f.priority ?? 1) as 0 | 1 | 6 | 7,
      availability: Number(f.availability ?? 0),
    }));
  },

  async getTorrentPeers(
    hash: string,
    rid = 0,
    signal?: AbortSignal,
  ): Promise<TorrentPeersSyncResponse> {
    const safeHash = assertSafeHash(hash);
    const safeRid = Number.isFinite(rid) ? rid : 0;
    const peerRes = await apiFetch(
      `sync/torrentPeers?hash=${encodeURIComponent(safeHash)}&rid=${safeRid}`,
      { signal },
    );
    return parseJsonSafe<TorrentPeersSyncResponse>(peerRes, '用户列表');
  },

  async getTorrentWebSeeds(hash: string, signal?: AbortSignal): Promise<string[]> {
    const safeHash = assertSafeHash(hash);
    const seedRes = await apiFetch(`torrents/webseeds?hash=${encodeURIComponent(safeHash)}`, { signal });
    const rawSeeds: Array<{ url: string }> = await seedRes.json().catch(() => []);
    if (!Array.isArray(rawSeeds)) return [];
    return rawSeeds.map((s) => s.url).filter(Boolean);
  },

  async setFilePriority(hash: string, ids: number[], priority: 0 | 1 | 6 | 7): Promise<void> {
    const safeHash = assertSafeHash(hash);
    if (!Array.isArray(ids) || ids.length === 0) return;
    await postForm('torrents/filePrio', { hash: safeHash, id: ids.join('|'), priority });
  },

  async renameFile(hash: string, oldPath: string, newPath: string): Promise<void> {
    const safeHash = assertSafeHash(hash);
    await postForm('torrents/renameFile', { hash: safeHash, oldPath, newPath });
  },

  async getPreferences(signal?: AbortSignal): Promise<AppPreferences> {
    const res = await apiFetch('app/preferences', { signal });
    const raw = await parseJsonSafe<Record<string, unknown>>(res, '偏好配置');
    const protoMap: Record<number, AppPreferences['bittorrent_protocol']> = {
      0: 'TCP_uTP',
      1: 'TCP',
      2: 'uTP',
    };
    const encMap: Record<number, AppPreferences['encryption']> = {
      0: 'Prefer',
      1: 'ForceOn',
      2: 'ForceOff',
    };
    return {
      save_path: String(raw.save_path ?? ''),
      temp_path_enabled: Boolean(raw.temp_path_enabled),
      temp_path: String(raw.temp_path ?? ''),
      auto_tmm_enabled: Boolean(raw.auto_tmm_enabled),
      torrent_content_layout: (raw.torrent_content_layout ?? 'Original') as AppPreferences['torrent_content_layout'],
      preallocate_all: Boolean(raw.preallocate_all),
      incomplete_files_ext: Boolean(raw.incomplete_files_ext),
      start_paused_enabled: Boolean(raw.start_paused_enabled ?? raw.add_stopped_enabled),
      add_to_top_of_queue: Boolean(raw.add_to_top_of_queue),
      export_dir_enabled: Boolean(raw.export_dir),
      export_dir: String(raw.export_dir ?? ''),
      export_dir_fin_enabled: Boolean(raw.export_dir_fin),
      export_dir_fin: String(raw.export_dir_fin ?? ''),
      autorun_enabled: Boolean(raw.autorun_enabled),
      autorun_program: String(raw.autorun_program ?? ''),
      excluded_file_names_enabled: Boolean(raw.excluded_file_names_enabled),
      excluded_file_names: String(raw.excluded_file_names ?? ''),

      listen_port: Number(raw.listen_port ?? 6881),
      upnp: Boolean(raw.upnp),
      bittorrent_protocol: protoMap[Number(raw.bittorrent_protocol ?? 0)] ?? 'TCP_uTP',
      max_connec: Number(raw.max_connec ?? 500),
      max_connec_per_torrent: Number(raw.max_connec_per_torrent ?? 100),
      max_uploads: Number(raw.max_uploads ?? 20),
      max_uploads_per_torrent: Number(raw.max_uploads_per_torrent ?? 4),
      proxy_type: raw.proxy_type === 'SOCKS5' || raw.proxy_type === 'HTTP' ? raw.proxy_type : 'None',
      proxy_ip: String(raw.proxy_ip ?? ''),
      proxy_port: Number(raw.proxy_port ?? 8080),

      dl_limit: Math.round(Number(raw.dl_limit ?? 0) / 1024),
      up_limit: Math.round(Number(raw.up_limit ?? 0) / 1024),
      alt_dl_limit: Math.round(Number(raw.alt_dl_limit ?? 0) / 1024),
      alt_up_limit: Math.round(Number(raw.alt_up_limit ?? 0) / 1024),
      scheduler_enabled: Boolean(raw.scheduler_enabled),
      limit_utp_rate: Boolean(raw.limit_utp_rate),
      limit_tcp_overhead: Boolean(raw.limit_tcp_overhead),
      limit_lan_peers: Boolean(raw.limit_lan_peers),

      dht: Boolean(raw.dht),
      pex: Boolean(raw.pex),
      lsd: Boolean(raw.lsd),
      encryption: encMap[Number(raw.encryption ?? 0)] ?? 'Prefer',
      anonymous_mode: Boolean(raw.anonymous_mode),
      queueing_enabled: Boolean(raw.queueing_enabled),
      max_active_downloads: Number(raw.max_active_downloads ?? 5),
      max_active_uploads: Number(raw.max_active_uploads ?? 10),
      max_active_torrents: Number(raw.max_active_torrents ?? 15),
      max_ratio_enabled: Boolean(raw.max_ratio_enabled),
      max_ratio: Number(raw.max_ratio ?? 1),
      max_seeding_time_enabled: Boolean(raw.max_seeding_time_enabled),
      max_seeding_time: Number(raw.max_seeding_time ?? 1440),

      web_ui_address: String(raw.web_ui_address ?? '*'),
      web_ui_port: Number(raw.web_ui_port ?? 8080),
      web_ui_username: String(raw.web_ui_username ?? 'admin'),
      alternative_webui_enabled: Boolean(raw.alternative_webui_enabled),
      alternative_webui_path: String(raw.alternative_webui_path ?? ''),
      bypass_local_auth: Boolean(raw.bypass_local_auth),
      web_ui_csrf_protection_enabled: Boolean(raw.web_ui_csrf_protection_enabled),
      web_ui_clickjacking_protection_enabled: Boolean(raw.web_ui_clickjacking_protection_enabled),
      web_ui_session_timeout: Number(raw.web_ui_session_timeout ?? 3600),

      rss_processing_enabled: Boolean(raw.rss_processing_enabled),
      rss_refresh_interval: Number(raw.rss_refresh_interval ?? 30),
      rss_max_articles_per_feed: Number(raw.rss_max_articles_per_feed ?? 50),
      rss_auto_downloading_enabled: Boolean(raw.rss_auto_downloading_enabled),

      async_io_threads: Number(raw.async_io_threads ?? 10),
      hashing_threads: Number(raw.hashing_threads ?? 2),
      file_pool_size: Number(raw.file_pool_size ?? 100),
      disk_cache: Number(raw.disk_cache ?? -1),
      send_buffer_watermark: Number(raw.send_buffer_watermark ?? 500),
      socket_backlog_size: Number(raw.socket_backlog_size ?? 30),
      announce_to_all_trackers: Boolean(raw.announce_to_all_trackers),
      announce_to_all_tiers: Boolean(raw.announce_to_all_tiers),
      recheck_completed_torrents: Boolean(raw.recheck_completed_torrents),
    };
  },

  /** Only send explicitly modified official fields to avoid accidentally overwriting sensitive server settings */
  async setPreferences(prev: AppPreferences, next: AppPreferences): Promise<void> {
    const patch: Record<string, unknown> = {};
    const protoToNum: Record<AppPreferences['bittorrent_protocol'], number> = {
      TCP_uTP: 0,
      TCP: 1,
      uTP: 2,
    };
    const encToNum: Record<AppPreferences['encryption'], number> = {
      Prefer: 0,
      ForceOn: 1,
      ForceOff: 2,
    };

    for (const k of Object.keys(next) as (keyof AppPreferences)[]) {
      if (next[k] === prev[k]) continue;
      if (k === 'export_dir_enabled') {
        if (!next[k]) patch.export_dir = '';
        continue;
      }
      if (k === 'export_dir_fin_enabled') {
        if (!next[k]) patch.export_dir_fin = '';
        continue;
      }
      if (k === 'dl_limit' || k === 'up_limit' || k === 'alt_dl_limit' || k === 'alt_up_limit') {
        patch[k] = Number(next[k]) * 1024;
      } else if (k === 'bittorrent_protocol') {
        patch[k] = protoToNum[next[k]];
      } else if (k === 'encryption') {
        patch[k] = encToNum[next[k]];
      } else if (k === 'start_paused_enabled') {
        patch[detectedIsV5 ? 'add_stopped_enabled' : 'start_paused_enabled'] = next[k];
      } else {
        patch[k] = next[k];
      }
    }
    if (Object.keys(patch).length === 0) return;
    await postForm('app/setPreferences', { json: JSON.stringify(patch) });
  },

  async getRssFeeds(signal?: AbortSignal): Promise<RssFeedNode[]> {
    const res = await apiFetch('rss/items?withData=true', { signal });
    const data = await parseJsonSafe<Record<string, unknown>>(res, 'RSS 数据');
    const feeds: RssFeedNode[] = [];
    const walk = (node: Record<string, unknown>, prefix: string) => {
      for (const [name, val] of Object.entries(node)) {
        if (!val || typeof val !== 'object') continue;
        const obj = val as Record<string, unknown>;
        const fullPath = prefix ? `${prefix}\\${name}` : name;
        if (typeof obj.url === 'string') {
          const arts = Array.isArray(obj.articles) ? obj.articles : [];
          feeds.push({
            name,
            path: fullPath,
            url: obj.url,
            uid: typeof obj.uid === 'string' ? obj.uid : undefined,
            isLoading: Boolean(obj.isLoading),
            hasError: Boolean(obj.hasError),
            articles: arts.map((a: Record<string, unknown>) => ({
              id: String(a.id ?? a.title ?? Math.random()),
              title: String(a.title ?? ''),
              date: String(a.date ?? ''),
              torrentURL: String(a.torrentURL ?? a.link ?? ''),
              link: typeof a.link === 'string' ? a.link : undefined,
              isRead: Boolean(a.isRead),
            })),
          });
        } else {
          walk(obj, fullPath);
        }
      }
    };
    walk(data, '');
    return feeds;
  },

  async addRssFeed(url: string, path = ''): Promise<void> {
    await postForm('rss/addFeed', path ? { url, path } : { url });
  },

  async refreshRssItem(itemPath: string): Promise<void> {
    await postForm('rss/refreshItem', { itemPath });
  },

  async getSearchPlugins(signal?: AbortSignal): Promise<SearchPluginInfo[]> {
    const res = await apiFetch('search/plugins', { signal });
    const data = await res.json();
    return Array.isArray(data) ? data : [];
  },

  async startSearch(
    pattern: string,
    plugins = 'enabled',
    category = 'all',
    signal?: AbortSignal,
  ): Promise<number> {
    const text = await postForm('search/start', { pattern, plugins, category }, { signal });
    const parsed = JSON.parse(text);
    const id = Number(parsed?.id);
    if (!Number.isFinite(id)) throw new Error('创建搜索任务失败');
    return id;
  },

  async getSearchResults(
    id: number,
    signal?: AbortSignal,
  ): Promise<{ results: SearchResultItem[]; status: string; total: number }> {
    const res = await apiFetch(`search/results?id=${id}&limit=100`, { signal });
    return parseJsonSafe<{ results: SearchResultItem[]; status: string; total: number }>(
      res,
      '搜索结果',
    );
  },

  async stopAndDeleteSearch(id: number): Promise<void> {
    await postForm('search/stop', { id }).catch(() => {});
    await postForm('search/delete', { id }).catch(() => {});
  },

  async getLogs(lastKnownId = -1, signal?: AbortSignal): Promise<QbtLogEntry[]> {
    const res = await apiFetch(
      `log/main?normal=true&info=true&warning=true&critical=true&last_known_id=${lastKnownId}`,
      { signal },
    );
    const data = await res.json();
    return Array.isArray(data) ? data : [];
  },
};

export function mapCategoriesMap(
  rawCats: Record<string, { name?: string; savePath?: string }>,
  existing?: Map<string, CategoryInfo>,
): CategoryInfo[] {
  return Object.entries(rawCats)
    .map(([key, val]) => {
      const name = val.name || key;
      const prev = existing?.get(name) ?? existing?.get(key);
      return {
        name,
        savePath: val.savePath !== undefined ? val.savePath : (prev?.savePath ?? ''),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}
