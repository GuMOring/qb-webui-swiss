import React, { useRef, useState } from 'react';
import type { AddTorrentPayload, CategoryInfo, TorrentInfo } from '../../types/qbt';
import { formatBytes } from '../../utils/format';
import {
  IconCheck,
  IconChevronDown,
  IconChevronRight,
  IconClose,
  IconUpload,
  IconWarningTriangle,
} from '../../components/ui/Icons';

interface AddModalV3Props {
  categories: CategoryInfo[];
  defaultSavePath?: string;
  isLiveMode?: boolean;
  onClose: () => void;
  onSubmit: (payload: AddTorrentPayload) => Promise<void> | void;
}

export const AddTorrentModalV3: React.FC<AddModalV3Props> = ({
  categories,
  defaultSavePath = '',
  isLiveMode = true,
  onClose,
  onSubmit,
}) => {
  const [sourceTab, setSourceTab] = useState<'url' | 'file'>('url');
  const [urls, setUrls] = useState(
    isLiveMode || !import.meta.env.DEV
      ? ''
      : 'magnet:?xt=urn:btih:8f9d1a2c3e4b5a6f7d8e9c0a1b2c3d4e5f6a7b8c&dn=debian-13.2.0-arm64-netinst.iso',
  );
  const [rawFiles, setRawFiles] = useState<File[]>([]);
  const [savePath, setSavePath] = useState(
    defaultSavePath || (isLiveMode || !import.meta.env.DEV ? '' : '/data/downloads/linux-iso'),
  );
  const [category, setCategory] = useState(isLiveMode || !import.meta.env.DEV ? '' : 'linux-iso');
  const [tags, setTags] = useState(isLiveMode || !import.meta.env.DEV ? '' : '开源镜像');
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [contentLayout, setContentLayout] = useState<'Original' | 'Subfolder' | 'NoSubfolder'>('Original');
  const [dlLimit, setDlLimit] = useState('0');
  const [upLimit, setUpLimit] = useState('0');
  const [autoTmm, setAutoTmm] = useState(true);
  const [startImmediately, setStartImmediately] = useState(true);
  const [skipChecking, setSkipChecking] = useState(false);
  const [sequentialDownload, setSequentialDownload] = useState(false);
  const [firstLastPiecePrio, setFirstLastPiecePrio] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleCatChange = (val: string) => {
    setCategory(val);
    const matched = categories.find((c) => c.name === val);
    if (matched && autoTmm) setSavePath(matched.savePath);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current || submitting) return;
    if (!urls.trim() && rawFiles.length === 0) {
      setErrorMsg('请输入磁力/HTTP 链接或选择至少一个 .torrent 文件');
      return;
    }
    submittingRef.current = true;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await onSubmit({
        urls,
        files: rawFiles.map((f) => f.name),
        rawFiles,
        savePath,
        category,
        tags,
        contentLayout,
        dlLimit: Number(dlLimit) || 0,
        upLimit: Number(upLimit) || 0,
        stopCondition: 'None',
        autoTmm,
        startImmediately,
        skipChecking,
        sequentialDownload,
        firstLastPiecePrio,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '添加种子失败');
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-v3-title"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[660px] bg-[var(--color-surface)] border border-[var(--color-border-strong)] flex flex-col max-h-[88vh]"
      >
        {/* Clean Editorial Header */}
        <div className="px-7 h-16 border-b-2 border-[var(--color-border-strong)] flex items-center justify-between shrink-0">
          <h2 id="add-v3-title" className="font-display font-extrabold text-[22px] tracking-[-0.03em]">
            添加种子
          </h2>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="关闭"
            className="w-10 h-10 -mr-2 flex items-center justify-center text-[var(--color-text-primary)] hover:text-[var(--color-accent)] disabled:opacity-40 cursor-pointer"
          >
            <IconClose size={18} />
          </button>
        </div>

        {/* Flush Source Switcher */}
        <div className="px-7 border-b border-[var(--color-border)] flex items-stretch gap-7 h-12 shrink-0">
          <button
            type="button"
            onClick={() => setSourceTab('url')}
            className={`relative text-[15px] cursor-pointer ${
              sourceTab === 'url'
                ? 'font-bold text-[var(--color-text-primary)]'
                : 'font-medium text-[var(--color-text-secondary)]'
            }`}
          >
            磁力链接 / URL
            {sourceTab === 'url' && (
              <span className="absolute bottom-0 left-0 right-0 h-[3px] bg-[var(--color-accent)]" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setSourceTab('file')}
            className={`relative text-[15px] cursor-pointer ${
              sourceTab === 'file'
                ? 'font-bold text-[var(--color-text-primary)]'
                : 'font-medium text-[var(--color-text-secondary)]'
            }`}
          >
            本地 .torrent 文件
            {sourceTab === 'file' && (
              <span className="absolute bottom-0 left-0 right-0 h-[3px] bg-[var(--color-accent)]" />
            )}
          </button>
        </div>

        {/* Form Body */}
        <div className="flex-1 overflow-y-auto px-7 py-6 space-y-5">
          {errorMsg && (
            <div
              role="alert"
              className="p-3 border border-[var(--color-accent)] flex items-start gap-2 text-[13px] font-semibold text-[var(--color-accent-text)]"
            >
              <IconWarningTriangle size={14} className="text-[var(--color-accent)] mt-0.5 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {sourceTab === 'url' ? (
            <div>
              <label className="block text-[13px] font-semibold text-[var(--color-text-secondary)] mb-2">
                下载链接（每行一条 Magnet 或 HTTP 链接）
              </label>
              <textarea
                rows={3}
                value={urls}
                onChange={(e) => {
                  setUrls(e.target.value);
                  if (errorMsg) setErrorMsg(null);
                }}
                placeholder="magnet:?xt=urn:btih:..."
                className="w-full p-3.5 bg-[var(--color-surface-secondary)] border border-[var(--color-border)] focus:border-[var(--color-border-strong)] focus:bg-[var(--color-surface)] font-mono-tech text-[13px] outline-none resize-none"
              />
            </div>
          ) : (
            <div
              className="space-y-3"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const dropped = Array.from(e.dataTransfer.files).filter((f) =>
                  f.name.toLowerCase().endsWith('.torrent'),
                );
                if (dropped.length > 0) {
                  setRawFiles((prev) => [...prev, ...dropped]);
                  if (errorMsg) setErrorMsg(null);
                }
              }}
            >
              <label className="block border border-dashed border-[var(--color-border-strong)] bg-[var(--color-surface-secondary)] hover:bg-[var(--color-surface-hover)] p-7 text-center cursor-pointer">
                <input
                  type="file"
                  accept=".torrent,application/x-bittorrent"
                  multiple
                  className="sr-only"
                  onChange={(e) => {
                    const picked = Array.from(e.target.files ?? []);
                    if (picked.length > 0) {
                      setRawFiles((prev) => [...prev, ...picked]);
                      if (errorMsg) setErrorMsg(null);
                    }
                    e.target.value = '';
                  }}
                />
                <IconUpload size={22} className="mx-auto mb-2" />
                <div className="text-[14px] font-semibold">点击选择或拖拽 .torrent 种子文件</div>
                <div className="text-[12px] text-[var(--color-text-tertiary)] mt-1">支持批量选择多个文件</div>
              </label>
              {rawFiles.map((f, idx) => (
                <div
                  key={`${f.name}-${idx}`}
                  className="h-9 px-3 border border-[var(--color-border-subtle)] flex items-center justify-between font-mono-tech text-[12px]"
                >
                  <span className="truncate">{f.name}</span>
                  <button
                    type="button"
                    onClick={() => setRawFiles((prev) => prev.filter((_, i) => i !== idx))}
                    className="text-[var(--color-accent-text)] font-semibold cursor-pointer"
                  >
                    移除
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* High-Frequency Fields */}
          <div className="space-y-4 pt-1">
            <div>
              <label className="block text-[13px] font-semibold text-[var(--color-text-secondary)] mb-1.5">
                保存路径
              </label>
              <input
                type="text"
                value={savePath}
                disabled={autoTmm}
                onChange={(e) => setSavePath(e.target.value)}
                className={`w-full h-10 px-3 border border-[var(--color-border)] focus:border-[var(--color-border-strong)] font-mono-tech text-[13px] outline-none ${
                  autoTmm ? 'bg-[var(--color-surface-secondary)] text-[var(--color-text-secondary)]' : 'bg-[var(--color-surface)]'
                }`}
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-[13px] font-semibold text-[var(--color-text-secondary)] mb-1.5">
                  分类
                </label>
                <select
                  value={category}
                  onChange={(e) => handleCatChange(e.target.value)}
                  className="w-full h-10 px-3 bg-[var(--color-surface)] border border-[var(--color-border)] focus:border-[var(--color-border-strong)] text-[14px] outline-none"
                >
                  <option value="">（无分类）</option>
                  {categories.map((c) => (
                    <option key={c.name} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[13px] font-semibold text-[var(--color-text-secondary)] mb-1.5">
                  标签
                </label>
                <input
                  type="text"
                  value={tags}
                  onChange={(e) => setTags(e.target.value)}
                  placeholder="逗号分隔"
                  className="w-full h-10 px-3 bg-[var(--color-surface)] border border-[var(--color-border)] focus:border-[var(--color-border-strong)] text-[14px] outline-none"
                />
              </div>
            </div>

            <div className="flex items-center gap-6 pt-1">
              <InlineCheck checked={autoTmm} onChange={setAutoTmm} label="自动种子管理 (Auto TMM)" />
              <InlineCheck checked={startImmediately} onChange={setStartImmediately} label="添加后立即开始" />
            </div>
          </div>

          {/* Collapsible Advanced Options */}
          <div className="border-t border-[var(--color-border-subtle)] pt-4">
            <button
              type="button"
              onClick={() => setAdvancedOpen((v) => !v)}
              className="flex items-center gap-1.5 text-[13px] font-semibold text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] cursor-pointer"
            >
              {advancedOpen ? <IconChevronDown size={13} /> : <IconChevronRight size={13} />}
              <span>高级设置（限速、顺序下载、内容布局）</span>
            </button>

            {advancedOpen && (
              <div className="mt-4 space-y-4">
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[12px] text-[var(--color-text-secondary)] mb-1">
                      内容布局
                    </label>
                    <select
                      value={contentLayout}
                      onChange={(e) =>
                        setContentLayout(e.target.value as 'Original' | 'Subfolder' | 'NoSubfolder')
                      }
                      className="w-full h-9 px-2.5 bg-[var(--color-surface)] border border-[var(--color-border)] text-[13px] outline-none"
                    >
                      <option value="Original">原始结构</option>
                      <option value="Subfolder">创建子文件夹</option>
                      <option value="NoSubfolder">不创建子文件夹</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[12px] text-[var(--color-text-secondary)] mb-1">
                      下载限速 (KiB/s)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={dlLimit}
                      onChange={(e) => setDlLimit(e.target.value)}
                      className="w-full h-9 px-2.5 bg-[var(--color-surface)] border border-[var(--color-border)] font-mono-tech text-[13px] outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[12px] text-[var(--color-text-secondary)] mb-1">
                      上传限速 (KiB/s)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={upLimit}
                      onChange={(e) => setUpLimit(e.target.value)}
                      className="w-full h-9 px-2.5 bg-[var(--color-surface)] border border-[var(--color-border)] font-mono-tech text-[13px] outline-none"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap gap-x-6 gap-y-2.5">
                  <InlineCheck checked={skipChecking} onChange={setSkipChecking} label="跳过哈希校验" />
                  <InlineCheck checked={sequentialDownload} onChange={setSequentialDownload} label="顺序下载" />
                  <InlineCheck checked={firstLastPiecePrio} onChange={setFirstLastPiecePrio} label="首尾块优先" />
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer with Solid Black Primary CTA */}
        <div className="px-7 h-16 border-t border-[var(--color-border)] flex items-center justify-end gap-3 shrink-0">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="h-11 px-5 border border-[var(--color-border)] hover:border-[var(--color-border-strong)] disabled:opacity-45 text-[14px] font-medium cursor-pointer"
          >
            取消
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="h-11 px-6 bg-[var(--color-cta-bg)] text-[var(--color-cta-text)] hover:bg-[var(--color-accent)] hover:text-white disabled:opacity-45 text-[14px] font-semibold cursor-pointer transition-colors"
          >
            {submitting ? '正在提交…' : '确认添加'}
          </button>
        </div>
      </form>
    </div>
  );
};

interface DeleteModalV3Props {
  torrents: TorrentInfo[];
  onClose: () => void;
  onConfirm: (deleteFiles: boolean) => Promise<void> | void;
}

export const DeleteModalV3: React.FC<DeleteModalV3Props> = ({
  torrents,
  onClose,
  onConfirm,
}) => {
  const [deleteFiles, setDeleteFiles] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const totalSize = torrents.reduce((acc, t) => acc + t.size, 0);

  const handleConfirm = async () => {
    if (submittingRef.current || submitting) return;
    submittingRef.current = true;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await onConfirm(deleteFiles);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '删除失败');
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-6"
      role="dialog"
      aria-modal="true"
      aria-label="确认删除任务"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[520px] bg-[var(--color-surface)] border border-[var(--color-border-strong)]"
      >
        <div className="px-7 h-16 border-b-2 border-[var(--color-border-strong)] flex items-center justify-between">
          <h2 className="font-display font-extrabold text-[20px]">
            删除 {torrents.length} 项任务
          </h2>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="关闭"
            className="w-10 h-10 -mr-2 flex items-center justify-center disabled:opacity-40 cursor-pointer"
          >
            <IconClose size={18} />
          </button>
        </div>

        <div className="px-7 py-6 space-y-5">
          {errorMsg && (
            <div
              role="alert"
              className="p-3 border border-[var(--color-accent)] flex items-start gap-2 text-[13px] font-semibold text-[var(--color-accent-text)]"
            >
              <IconWarningTriangle size={14} className="text-[var(--color-accent)] mt-0.5 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="text-[14px] text-[var(--color-text-secondary)]">
            共选中 <strong className="text-[var(--color-text-primary)]">{torrents.length}</strong> 项，总计{' '}
            <strong className="text-[var(--color-text-primary)] tabular-nums-strict">
              {formatBytes(totalSize)}
            </strong>
          </div>

          <div className="max-h-32 overflow-y-auto divide-y divide-[var(--color-border-subtle)] border border-[var(--color-border-subtle)]">
            {torrents.slice(0, 6).map((t) => (
              <div key={t.hash} className="px-3 py-2 text-[13px] font-mono-tech truncate">
                {t.name}
              </div>
            ))}
            {torrents.length > 6 && (
              <div className="px-3 py-2 text-[12px] text-[var(--color-text-tertiary)]">
                其余 {torrents.length - 6} 项…
              </div>
            )}
          </div>

          <div
            className={`p-4 border ${
              deleteFiles ? 'border-[var(--color-accent)]' : 'border-[var(--color-border)]'
            }`}
          >
            <InlineCheck
              checked={deleteFiles}
              onChange={(v) => {
                if (!submitting) setDeleteFiles(v);
              }}
              danger={deleteFiles}
              label="同时永久删除磁盘上已下载的文件"
            />
            {deleteFiles && (
              <div className="mt-2.5 flex items-center gap-2 text-[13px] font-medium text-[var(--color-accent-text)]">
                <IconWarningTriangle size={14} className="text-[var(--color-accent)] shrink-0" />
                <span>高危操作：磁盘上的数据文件将被永久清除，无法恢复。</span>
              </div>
            )}
          </div>
        </div>

        <div className="px-7 h-16 border-t border-[var(--color-border)] flex items-center justify-end gap-3">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="h-11 px-5 border border-[var(--color-border-strong)] disabled:opacity-45 text-[14px] font-semibold cursor-pointer"
          >
            取消
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={() => {
              void handleConfirm();
            }}
            className="h-11 px-6 bg-[var(--color-accent)] hover:bg-[var(--color-accent-hover)] disabled:opacity-45 text-white text-[14px] font-semibold cursor-pointer transition-colors"
          >
            {submitting ? '正在删除…' : deleteFiles ? '永久删除文件' : '确认移除'}
          </button>
        </div>
      </div>
    </div>
  );
};

export const InlineCheck: React.FC<{
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  danger?: boolean;
}> = ({ checked, onChange, label, danger = false }) => (
  <label
    className={`inline-flex items-center gap-2.5 text-[14px] cursor-pointer select-none ${
      danger ? 'text-[var(--color-accent-text)] font-semibold' : 'text-[var(--color-text-primary)]'
    }`}
  >
    <span className="relative w-4 h-4 flex items-center justify-center shrink-0">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="sr-only"
      />
      <span
        className={`w-4 h-4 border flex items-center justify-center ${
          checked
            ? danger
              ? 'bg-[var(--color-accent)] border-[var(--color-accent)] text-white'
              : 'bg-[var(--color-cta-bg)] border-[var(--color-cta-bg)] text-[var(--color-cta-text)]'
            : danger
              ? 'border-[var(--color-accent)]'
              : 'border-[var(--color-border-strong)]'
        }`}
      >
        {checked && <IconCheck size={11} />}
      </span>
    </span>
    <span>{label}</span>
  </label>
);
