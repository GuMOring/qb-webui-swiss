import React, { useEffect, useMemo, useRef, useState } from 'react';
import type {
  AppearanceSettings,
  AppPreferences,
  DensityMode,
  ThemePreference,
  ViewMode,
  WaveSource,
} from '../../types/qbt';
import { useQbtStore } from '../../stores/useQbtStore';
import { InlineCheck } from './ModalsV3';
import {
  IconBack,
  IconCheck,
  IconChevronRight,
  IconRefresh,
  IconWarningTriangle,
} from '../../components/ui/Icons';

export type SettingsTabId =
  | 'appearance'
  | 'downloads'
  | 'connection'
  | 'speed'
  | 'bittorrent'
  | 'rss'
  | 'webui'
  | 'advanced'
  | 'about';

const TABS: { id: SettingsTabId; label: string; desc: string }[] = [
  { id: 'appearance', label: '外观', desc: '主题模式、默认视图、传输波形与本地智能名称解析' },
  { id: 'downloads', label: '下载', desc: '保存路径、自动管理、目录布局与文件排除规则' },
  { id: 'connection', label: '连接', desc: '监听端口、传输协议、最大连接数与代理设置' },
  { id: 'speed', label: '速度', desc: '全局与备用上下行速度限制及协议开销控制' },
  { id: 'bittorrent', label: 'BitTorrent', desc: 'DHT / PeX / LSD 隐私选项、队列与分享率上限' },
  { id: 'rss', label: 'RSS', desc: '订阅源拉取间隔与自动下载规则开关' },
  { id: 'webui', label: 'WebUI', desc: '监听地址、端口与 Alternative WebUI 根目录' },
  { id: 'advanced', label: '高级', desc: 'libtorrent I/O 线程、哈希校验线程与磁盘缓存' },
  { id: 'about', label: '关于', desc: '版本信息、CSP 自托管状态与运行模式' },
];

interface SettingsViewV3Props {
  prefs: AppPreferences | null;
  prefsLoading?: boolean;
  prefsError?: string | null;
  onRetryLoadPrefs?: () => void;
  appearance: AppearanceSettings;
  onSavePrefs: (p: AppPreferences) => Promise<void>;
  onUpdateAppearance: (patch: Partial<AppearanceSettings>) => void;
  onOpenLogs?: () => void;
  onLogout?: () => void;
  mobile?: boolean;
  onMobileBack?: () => void;
  initialTab?: SettingsTabId;
}

export const SettingsViewV3: React.FC<SettingsViewV3Props> = ({
  prefs,
  prefsLoading = false,
  prefsError = null,
  onRetryLoadPrefs,
  appearance,
  onSavePrefs,
  onUpdateAppearance,
  onOpenLogs,
  onLogout,
  mobile = false,
  onMobileBack,
  initialTab = 'appearance',
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTabId>(initialTab);
  const [mobileSubpage, setMobileSubpage] = useState<SettingsTabId | null>(
    mobile && initialTab !== 'appearance' ? initialTab : null,
  );
  const [draft, setDraft] = useState<AppPreferences | null>(prefs);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [savedBanner, setSavedBanner] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const dataMode = useQbtStore((s) => s.dataMode);
  const appVersion = useQbtStore((s) => s.appVersion);
  const apiVersion = useQbtStore((s) => s.apiVersion);

  useEffect(() => {
    setDraft(prefs);
  }, [prefs]);

  const dirtyCount = useMemo(() => {
    if (!draft || !prefs) return 0;
    let n = 0;
    for (const k of Object.keys(draft) as (keyof AppPreferences)[]) {
      if (draft[k] !== prefs[k]) n++;
    }
    return n;
  }, [draft, prefs]);

  const setField = <K extends keyof AppPreferences>(k: K, v: AppPreferences[K]) => {
    setSavedBanner(false);
    setSaveError(null);
    setDraft((prev) => (prev ? { ...prev, [k]: v } : prev));
  };

  const handleSave = async () => {
    if (!draft || savingRef.current || saving) return;
    savingRef.current = true;
    setSaving(true);
    setSaveError(null);
    setSavedBanner(false);
    try {
      await onSavePrefs(draft);
      setSavedBanner(true);
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : '保存设置失败，请重试');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const renderPrefsUnavailable = () => (
    <div className="py-12 space-y-3">
      {prefsLoading ? (
        <div className="text-[14px] text-[var(--color-text-secondary)]">正在加载服务端配置…</div>
      ) : (
        <>
          <div className="inline-flex items-center gap-2 text-[14px] font-semibold text-[var(--color-accent-text)]">
            <IconWarningTriangle size={15} className="text-[var(--color-accent)]" />
            <span>{prefsError || '尚未获取到服务端配置'}</span>
          </div>
          {onRetryLoadPrefs && (
            <div>
              <button
                type="button"
                onClick={onRetryLoadPrefs}
                className="h-10 px-4 border border-[var(--color-border-strong)] text-[14px] font-semibold inline-flex items-center gap-2 cursor-pointer hover:bg-[var(--color-surface-hover)]"
              >
                <IconRefresh size={14} />
                <span>重新加载配置</span>
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );

  const renderSectionContent = (tab: SettingsTabId) => {
    if (tab === 'appearance') {
      return (
        <div className="space-y-8">
          <SectionBlock title="主题模式" hint="支持纯白浅色、纯黑深色及跟随操作系统偏好。">
            <div className="grid grid-cols-3 border border-[var(--color-border-strong)] max-w-md">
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
                  onClick={() => onUpdateAppearance({ themePref: item.id })}
                  className={`h-11 text-[14px] cursor-pointer ${
                    idx > 0 ? 'border-l border-[var(--color-border-strong)]' : ''
                  } ${
                    appearance.themePref === item.id
                      ? 'bg-[var(--color-cta-bg)] text-[var(--color-cta-text)] font-bold'
                      : 'hover:bg-[var(--color-surface-hover)]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </SectionBlock>

          <SectionBlock title="默认列表视图与密度" hint="Editorial 视图侧重排版与浏览舒适度；Compact 视图适合批量 PT 精细管理。">
            <div className="space-y-4 max-w-md">
              <div className="grid grid-cols-2 border border-[var(--color-border-strong)]">
                {(
                  [
                    { id: 'editorial', label: 'Editorial 设计视图' },
                    { id: 'compact', label: 'Compact 专业视图' },
                  ] as { id: ViewMode; label: string }[]
                ).map((item, idx) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onUpdateAppearance({ defaultView: item.id })}
                    className={`h-11 text-[14px] cursor-pointer ${
                      idx > 0 ? 'border-l border-[var(--color-border-strong)]' : ''
                    } ${
                      appearance.defaultView === item.id
                        ? 'bg-[var(--color-cta-bg)] text-[var(--color-cta-text)] font-bold'
                        : 'hover:bg-[var(--color-surface-hover)]'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <div>
                <label className="block text-[13px] font-medium text-[var(--color-text-secondary)] mb-1.5">
                  专业视图默认行密度
                </label>
                <select
                  value={appearance.defaultDensity}
                  onChange={(e) =>
                    onUpdateAppearance({ defaultDensity: e.target.value as DensityMode })
                  }
                  className="w-full h-11 px-3 bg-[var(--color-surface)] border border-[var(--color-border)] text-[14px] outline-none"
                >
                  <option value="compact">紧凑 (36px)</option>
                  <option value="standard">标准 (42px)</option>
                  <option value="comfortable">舒适 (50px)</option>
                </select>
              </div>
            </div>
          </SectionBlock>

          <SectionBlock title="波形与名称解析" hint="所有名称解析均在本地离线完成，不修改真实种子名或上传任何信息。">
            <div className="space-y-4">
              <div className="flex flex-col gap-3.5">
                <InlineCheck
                  checked={appearance.showWaveform}
                  onChange={(v) => onUpdateAppearance({ showWaveform: v })}
                  label="主工作台默认显示实时传输波形"
                />
                <InlineCheck
                  checked={appearance.smartNameParsing}
                  onChange={(v) => onUpdateAppearance({ smartNameParsing: v })}
                  label="启用本地种子名称智能解析（提取易读主标题）"
                />
                <InlineCheck
                  checked={appearance.showRawFilename}
                  onChange={(v) => onUpdateAppearance({ showRawFilename: v })}
                  label="在主标题下方显示原始种子文件名"
                />
              </div>

              <div className="max-w-xs pt-2">
                <label className="block text-[13px] font-medium text-[var(--color-text-secondary)] mb-1.5">
                  默认波形数据源
                </label>
                <select
                  value={appearance.defaultWaveSource}
                  onChange={(e) =>
                    onUpdateAppearance({ defaultWaveSource: e.target.value as WaveSource })
                  }
                  className="w-full h-11 px-3 bg-[var(--color-surface)] border border-[var(--color-border)] text-[14px] outline-none"
                >
                  <option value="both">下载 + 上传（中轴镜像双轨）</option>
                  <option value="dl">仅下载速度</option>
                  <option value="up">仅上传速度</option>
                </select>
              </div>
            </div>
          </SectionBlock>
        </div>
      );
    }

    if (tab === 'about') {
      return (
        <div className="space-y-6 max-w-xl">
          <div className="divide-y divide-[var(--color-border-subtle)] text-[14px]">
            {[
              { k: '目标服务', v: appVersion ? `qBittorrent ${appVersion}` : 'qBittorrent v5.0.4' },
              { k: 'API 协议', v: apiVersion ? `Web API v${apiVersion} (Alternative WebUI)` : 'Web API v2.11 (Alternative WebUI)' },
              { k: '界面版本', v: 'Swiss Editorial V3.1 (Geist + Noto Sans SC + Geist Mono)' },
              { k: '字体与资源', v: '100% 本地可变 WOFF2 自托管 · 零外部 CDN' },
              { k: '运行模式', v: dataMode === 'live' ? '生产直连 · 同源 Web API v2' : '本地演示模式' },
            ].map((r) => (
              <div key={r.k} className="py-3 flex items-center justify-between gap-4">
                <span className="text-[var(--color-text-tertiary)]">{r.k}</span>
                <span className="font-mono-tech text-[13px] text-right">{r.v}</span>
              </div>
            ))}
          </div>
          <div className="flex items-center gap-3 pt-2">
            {onOpenLogs && (
              <button
                type="button"
                onClick={onOpenLogs}
                className="h-10 px-4 border border-[var(--color-border-strong)] text-[14px] font-semibold cursor-pointer"
              >
                查看执行日志
              </button>
            )}
            {onLogout && (
              <button
                type="button"
                onClick={onLogout}
                className="h-10 px-4 border border-[var(--color-accent)] text-[var(--color-accent-text)] text-[14px] font-semibold cursor-pointer"
              >
                退出登录
              </button>
            )}
          </div>
        </div>
      );
    }

    if (!draft) {
      return renderPrefsUnavailable();
    }

    if (tab === 'downloads') {
      return (
        <div className="space-y-8">
          <SectionBlock title="保存路径" hint="默认下载目录与未完成任务的临时缓存路径。">
            <div className="space-y-4 max-w-xl">
              <Field label="默认保存路径">
                <input
                  type="text"
                  value={draft.save_path}
                  onChange={(e) => setField('save_path', e.target.value)}
                  className="w-full h-11 px-3 bg-[var(--color-surface)] border border-[var(--color-border)] focus:border-[var(--color-border-strong)] font-mono-tech text-[14px] outline-none"
                />
              </Field>
              <InlineCheck
                checked={draft.temp_path_enabled}
                onChange={(v) => setField('temp_path_enabled', v)}
                label="为未完成任务启用临时文件夹"
              />
              <Field label="临时目录路径">
                <input
                  type="text"
                  value={draft.temp_path}
                  disabled={!draft.temp_path_enabled}
                  onChange={(e) => setField('temp_path', e.target.value)}
                  className="w-full h-11 px-3 bg-[var(--color-surface)] border border-[var(--color-border)] font-mono-tech text-[14px] outline-none disabled:opacity-45"
                />
              </Field>
            </div>
          </SectionBlock>

          <SectionBlock title="管理与队列" hint="目录布局、Auto TMM 及文件扩展名选项。">
            <div className="space-y-4 max-w-xl">
              <Field label="内容布局">
                <select
                  value={draft.torrent_content_layout}
                  onChange={(e) =>
                    setField('torrent_content_layout', e.target.value as AppPreferences['torrent_content_layout'])
                  }
                  className="w-full h-11 px-3 bg-[var(--color-surface)] border border-[var(--color-border)] text-[14px] outline-none"
                >
                  <option value="Original">原始结构 (Original)</option>
                  <option value="Subfolder">创建子文件夹</option>
                  <option value="NoSubfolder">不创建子文件夹</option>
                </select>
              </Field>
              <div className="flex flex-col gap-3.5 pt-1">
                <InlineCheck checked={draft.auto_tmm_enabled} onChange={(v) => setField('auto_tmm_enabled', v)} label="默认启用自动 Torrent 管理 (Auto TMM)" />
                <InlineCheck checked={draft.incomplete_files_ext} onChange={(v) => setField('incomplete_files_ext', v)} label="未完成文件附加 .!qB 扩展名" />
                <InlineCheck checked={draft.preallocate_all} onChange={(v) => setField('preallocate_all', v)} label="为所有文件预分配磁盘空间" />
                <InlineCheck checked={draft.start_paused_enabled} onChange={(v) => setField('start_paused_enabled', v)} label="添加种子后保持停止状态" />
              </div>
            </div>
          </SectionBlock>
        </div>
      );
    }

    if (tab === 'connection') {
      return (
        <SectionBlock title="监听端口与连接数" hint="配置传入端口、协议与全局连接上限。">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 max-w-xl">
            <Field label="监听端口">
              <input type="number" value={draft.listen_port} onChange={(e) => setField('listen_port', Number(e.target.value))} className="w-full h-11 px-3 bg-[var(--color-surface)] border border-[var(--color-border)] font-mono-tech outline-none" />
            </Field>
            <Field label="对等连接协议">
              <select value={draft.bittorrent_protocol} onChange={(e) => setField('bittorrent_protocol', e.target.value as AppPreferences['bittorrent_protocol'])} className="w-full h-11 px-3 bg-[var(--color-surface)] border border-[var(--color-border)] outline-none">
                <option value="TCP_uTP">TCP 和 μTP</option>
                <option value="TCP">仅 TCP</option>
                <option value="uTP">仅 μTP</option>
              </select>
            </Field>
            <Field label="全局最大连接数">
              <input type="number" value={draft.max_connec} onChange={(e) => setField('max_connec', Number(e.target.value))} className="w-full h-11 px-3 bg-[var(--color-surface)] border border-[var(--color-border)] font-mono-tech outline-none" />
            </Field>
            <Field label="单种子最大连接数">
              <input type="number" value={draft.max_connec_per_torrent} onChange={(e) => setField('max_connec_per_torrent', Number(e.target.value))} className="w-full h-11 px-3 bg-[var(--color-surface)] border border-[var(--color-border)] font-mono-tech outline-none" />
            </Field>
          </div>
        </SectionBlock>
      );
    }

    if (tab === 'speed') {
      return (
        <SectionBlock title="速度限制 (KiB/s)" hint="0 表示无限制。">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 max-w-xl">
            <Field label="全局下载限速">
              <input type="number" value={draft.dl_limit} onChange={(e) => setField('dl_limit', Number(e.target.value))} className="w-full h-11 px-3 bg-[var(--color-surface)] border border-[var(--color-border)] font-mono-tech outline-none" />
            </Field>
            <Field label="全局上传限速">
              <input type="number" value={draft.up_limit} onChange={(e) => setField('up_limit', Number(e.target.value))} className="w-full h-11 px-3 bg-[var(--color-surface)] border border-[var(--color-border)] font-mono-tech outline-none" />
            </Field>
            <Field label="备用下载限速">
              <input type="number" value={draft.alt_dl_limit} onChange={(e) => setField('alt_dl_limit', Number(e.target.value))} className="w-full h-11 px-3 bg-[var(--color-surface)] border border-[var(--color-border)] font-mono-tech outline-none" />
            </Field>
            <Field label="备用上传限速">
              <input type="number" value={draft.alt_up_limit} onChange={(e) => setField('alt_up_limit', Number(e.target.value))} className="w-full h-11 px-3 bg-[var(--color-surface)] border border-[var(--color-border)] font-mono-tech outline-none" />
            </Field>
          </div>
        </SectionBlock>
      );
    }

    if (tab === 'bittorrent') {
      return (
        <SectionBlock title="节点发现与排队" hint="私有 PT 站建议按站点要求调整 DHT / PeX。">
          <div className="space-y-4 max-w-xl">
            <div className="flex flex-col gap-3.5">
              <InlineCheck checked={draft.dht} onChange={(v) => setField('dht', v)} label="启用 DHT 网络" />
              <InlineCheck checked={draft.pex} onChange={(v) => setField('pex', v)} label="启用节点交换 (PeX)" />
              <InlineCheck checked={draft.lsd} onChange={(v) => setField('lsd', v)} label="启用本地发现 (LSD)" />
              <InlineCheck checked={draft.queueing_enabled} onChange={(v) => setField('queueing_enabled', v)} label="启用任务排队机制" />
            </div>
            <div className="grid grid-cols-3 gap-3 pt-2">
              <Field label="活动下载">
                <input type="number" value={draft.max_active_downloads} onChange={(e) => setField('max_active_downloads', Number(e.target.value))} className="w-full h-11 px-3 bg-[var(--color-surface)] border border-[var(--color-border)] font-mono-tech outline-none" />
              </Field>
              <Field label="活动上传">
                <input type="number" value={draft.max_active_uploads} onChange={(e) => setField('max_active_uploads', Number(e.target.value))} className="w-full h-11 px-3 bg-[var(--color-surface)] border border-[var(--color-border)] font-mono-tech outline-none" />
              </Field>
              <Field label="活动总数">
                <input type="number" value={draft.max_active_torrents} onChange={(e) => setField('max_active_torrents', Number(e.target.value))} className="w-full h-11 px-3 bg-[var(--color-surface)] border border-[var(--color-border)] font-mono-tech outline-none" />
              </Field>
            </div>
          </div>
        </SectionBlock>
      );
    }

    if (tab === 'rss') {
      return (
        <SectionBlock title="RSS 订阅" hint="订阅拉取频率与自动下载开关。">
          <div className="space-y-4 max-w-xl">
            <InlineCheck checked={draft.rss_processing_enabled} onChange={(v) => setField('rss_processing_enabled', v)} label="启用获取 RSS 订阅源" />
            <InlineCheck checked={draft.rss_auto_downloading_enabled} onChange={(v) => setField('rss_auto_downloading_enabled', v)} label="启用自动下载规则" />
            <Field label="刷新间隔（分钟）">
              <input type="number" value={draft.rss_refresh_interval} onChange={(e) => setField('rss_refresh_interval', Number(e.target.value))} className="w-40 h-11 px-3 bg-[var(--color-surface)] border border-[var(--color-border)] font-mono-tech outline-none" />
            </Field>
          </div>
        </SectionBlock>
      );
    }

    if (tab === 'webui') {
      return (
        <SectionBlock title="WebUI 与 Alternative UI" hint="本机部署路径及安全防护选项。">
          <div className="space-y-4 max-w-xl">
            <div className="grid grid-cols-2 gap-4">
              <Field label="监听地址">
                <input type="text" value={draft.web_ui_address} onChange={(e) => setField('web_ui_address', e.target.value)} className="w-full h-11 px-3 bg-[var(--color-surface)] border border-[var(--color-border)] font-mono-tech outline-none" />
              </Field>
              <Field label="端口">
                <input type="number" value={draft.web_ui_port} onChange={(e) => setField('web_ui_port', Number(e.target.value))} className="w-full h-11 px-3 bg-[var(--color-surface)] border border-[var(--color-border)] font-mono-tech outline-none" />
              </Field>
            </div>
            <InlineCheck checked={draft.alternative_webui_enabled} onChange={(v) => setField('alternative_webui_enabled', v)} label="启用备用 WebUI" />
            <Field label="备用 WebUI 根目录">
              <input type="text" value={draft.alternative_webui_path} onChange={(e) => setField('alternative_webui_path', e.target.value)} className="w-full h-11 px-3 bg-[var(--color-surface)] border border-[var(--color-border)] font-mono-tech outline-none" />
            </Field>
          </div>
        </SectionBlock>
      );
    }

    // Advanced tab
    return (
      <SectionBlock title="libtorrent 高级参数" hint="线程并发与文件池大小。">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 max-w-xl">
          <Field label="异步 I/O 线程">
            <input type="number" value={draft.async_io_threads} onChange={(e) => setField('async_io_threads', Number(e.target.value))} className="w-full h-11 px-3 bg-[var(--color-surface)] border border-[var(--color-border)] font-mono-tech outline-none" />
          </Field>
          <Field label="哈希校验线程">
            <input type="number" value={draft.hashing_threads} onChange={(e) => setField('hashing_threads', Number(e.target.value))} className="w-full h-11 px-3 bg-[var(--color-surface)] border border-[var(--color-border)] font-mono-tech outline-none" />
          </Field>
          <Field label="文件句柄池">
            <input type="number" value={draft.file_pool_size} onChange={(e) => setField('file_pool_size', Number(e.target.value))} className="w-full h-11 px-3 bg-[var(--color-surface)] border border-[var(--color-border)] font-mono-tech outline-none" />
          </Field>
        </div>
      </SectionBlock>
    );
  };

  // Mobile Drill-down Settings Architecture: Category List -> Independent Subpage
  if (mobile) {
    if (mobileSubpage) {
      const subMeta = TABS.find((t) => t.id === mobileSubpage)!;
      const isServerTab = mobileSubpage !== 'appearance' && mobileSubpage !== 'about';
      return (
        <div className="h-dvh-app w-full flex flex-col bg-[var(--color-background)] text-[var(--color-text-primary)] overflow-hidden">
          <header className="safe-top border-b-2 border-[var(--color-border-strong)] shrink-0 bg-[var(--color-background)]">
            <div className="h-14 px-2 flex items-center justify-between">
              <button
                type="button"
                onClick={() => {
                  setMobileSubpage(null);
                  setSaveError(null);
                  setSavedBanner(false);
                }}
                className="min-w-[68px] h-11 px-2 flex items-center gap-1 text-[15px] font-medium cursor-pointer"
              >
                <IconBack size={18} />
                <span>设置</span>
              </button>
              <h1 className="font-display font-extrabold text-[17px]">{subMeta.label}</h1>
              {isServerTab ? (
                <button
                  type="button"
                  disabled={saving || !draft}
                  onClick={() => {
                    void handleSave();
                  }}
                  className="min-w-[64px] h-10 px-3.5 bg-[var(--color-cta-bg)] text-[var(--color-cta-text)] disabled:opacity-45 text-[14px] font-semibold cursor-pointer mr-1"
                >
                  {saving ? '保存中…' : '保存'}
                </button>
              ) : (
                <span className="w-[68px]" />
              )}
            </div>
          </header>

          {saveError && (
            <div
              role="alert"
              className="px-4 py-2.5 bg-[var(--color-surface-secondary)] border-b border-[var(--color-accent)] flex items-center gap-2 text-[13px] font-medium text-[var(--color-accent-text)]"
            >
              <IconWarningTriangle size={14} className="text-[var(--color-accent)] shrink-0" />
              <span>保存失败：{saveError}</span>
            </div>
          )}

          {savedBanner && !saveError && (
            <div className="px-4 py-2.5 bg-[var(--color-surface-secondary)] border-b border-[var(--color-border-subtle)] flex items-center gap-2 text-[13px] font-medium">
              <IconCheck size={13} />
              <span>已保存更改</span>
            </div>
          )}

          <div className="flex-1 overflow-y-auto px-4 py-5 safe-bottom">
            {renderSectionContent(mobileSubpage)}
          </div>
        </div>
      );
    }

    return (
      <div className="h-dvh-app w-full flex flex-col bg-[var(--color-background)] text-[var(--color-text-primary)] overflow-hidden">
        <header className="safe-top border-b-2 border-[var(--color-border-strong)] shrink-0">
          <div className="h-14 px-2 flex items-center justify-between">
            <button
              type="button"
              onClick={onMobileBack}
              className="min-w-[68px] h-11 px-2 flex items-center gap-1 text-[15px] font-medium cursor-pointer"
            >
              <IconBack size={18} />
              <span>返回</span>
            </button>
            <h1 className="font-display font-extrabold text-[18px]">偏好设置</h1>
            <span className="w-[68px]" />
          </div>
        </header>

        <div className="flex-1 overflow-y-auto safe-bottom">
          <div className="px-4 py-5 border-b border-[var(--color-border)]">
            <div className="font-display font-extrabold text-[28px] leading-none">设置</div>
            <p className="text-[13px] text-[var(--color-text-secondary)] mt-1.5">
              {dataMode === 'live'
                ? `qBittorrent ${appVersion || 'v5.0.4'} · 保存后将直接写入当前服务端配置`
                : '本地演示模式'}
            </p>
          </div>
          <div className="divide-y divide-[var(--color-border-subtle)]">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setMobileSubpage(t.id);
                  setSaveError(null);
                  setSavedBanner(false);
                }}
                className="w-full min-h-[60px] px-4 py-3 flex items-center justify-between text-left active:bg-[var(--color-surface-hover)] cursor-pointer"
              >
                <div className="pr-4">
                  <div className="text-[16px] font-semibold">{t.label}</div>
                  <div className="text-[13px] text-[var(--color-text-secondary)] mt-0.5 line-clamp-1">
                    {t.desc}
                  </div>
                </div>
                <IconChevronRight size={16} className="text-[var(--color-text-tertiary)] shrink-0" />
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // Desktop / Tablet Swiss Editorial Settings Page
  const activeMeta = TABS.find((t) => t.id === activeTab)!;

  return (
    <div className="flex-1 overflow-y-auto bg-[var(--color-background)]">
      <div className="page-shell py-8">
        <div className="pb-5 border-b-2 border-[var(--color-border-strong)] flex items-end justify-between gap-4">
          <div>
            <h1 className="font-display font-extrabold text-[40px] leading-none tracking-[-0.04em]">
              设置
            </h1>
            <p className="text-[14px] text-[var(--color-text-secondary)] mt-2">
              {activeMeta.desc}
            </p>
          </div>

          <div className="flex items-center gap-3">
            {dirtyCount > 0 && (
              <span className="text-[13px] font-semibold text-[var(--color-accent-text)]">
                有 {dirtyCount} 项未保存修改
              </span>
            )}
            {savedBanner && !saveError && (
              <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold">
                <IconCheck size={13} />
                已保存
              </span>
            )}
            <button
              type="button"
              disabled={!prefs || dirtyCount === 0 || saving}
              onClick={() => {
                if (prefs) setDraft(prefs);
                setSavedBanner(false);
                setSaveError(null);
              }}
              className="h-10 px-4 border border-[var(--color-border)] hover:border-[var(--color-border-strong)] disabled:opacity-40 text-[14px] font-medium cursor-pointer"
            >
              撤销未保存修改
            </button>
            <button
              type="button"
              disabled={!draft || saving}
              onClick={() => {
                void handleSave();
              }}
              className="h-10 px-5 bg-[var(--color-cta-bg)] text-[var(--color-cta-text)] hover:bg-[var(--color-accent)] hover:text-white disabled:opacity-45 text-[14px] font-semibold cursor-pointer transition-colors"
            >
              {saving ? '正在保存…' : '保存设置'}
            </button>
          </div>
        </div>

        {saveError && (
          <div
            role="alert"
            className="mt-4 px-4 py-3 border border-[var(--color-accent)] flex items-center gap-2 text-[13px] font-semibold text-[var(--color-accent-text)]"
          >
            <IconWarningTriangle size={15} className="text-[var(--color-accent)] shrink-0" />
            <span>保存设置失败：{saveError}</span>
          </div>
        )}

        <div className="grid grid-cols-12 gap-10 pt-8">
          {/* Left Category Navigation */}
          <nav className="col-span-3 border-r border-[var(--color-border-subtle)] pr-4 space-y-1">
            {TABS.map((t) => {
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`w-full h-11 px-4 text-left flex items-center text-[15px] relative cursor-pointer transition-colors ${
                    active
                      ? 'bg-[var(--color-surface-selected)] font-bold text-[var(--color-text-primary)]'
                      : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-surface-hover)] font-medium'
                  }`}
                >
                  {active && (
                    <span className="absolute left-0 top-0 bottom-0 w-[3px] bg-[var(--color-accent)]" />
                  )}
                  <span>{t.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Right Spacious Form Area */}
          <div className="col-span-9 pb-12">{renderSectionContent(activeTab)}</div>
        </div>
      </div>
    </div>
  );
};

const SectionBlock: React.FC<{ title: string; hint: string; children: React.ReactNode }> = ({
  title,
  hint,
  children,
}) => (
  <section className="pb-8 border-b border-[var(--color-border-subtle)] last:border-b-0 space-y-4">
    <div>
      <h3 className="font-display font-bold text-[18px] tracking-[-0.02em]">{title}</h3>
      <p className="text-[13px] text-[var(--color-text-secondary)] mt-1">{hint}</p>
    </div>
    <div>{children}</div>
  </section>
);

const Field: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div>
    <label className="block text-[13px] font-medium text-[var(--color-text-secondary)] mb-1.5">
      {label}
    </label>
    {children}
  </div>
);
