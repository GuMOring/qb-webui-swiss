import React, { useRef, useState } from 'react';
import type { AddTorrentPayload, CategoryInfo } from '../../types/qbt';
import { InlineCheck } from '../shared/ModalsV3';
import {
  IconBack,
  IconChevronDown,
  IconChevronRight,
  IconUpload,
  IconWarningTriangle,
} from '../../components/ui/Icons';

interface MobileAddV3Props {
  categories: CategoryInfo[];
  defaultSavePath?: string;
  isLiveMode?: boolean;
  onBack: () => void;
  onSubmit: (payload: AddTorrentPayload) => Promise<void> | void;
}

export const MobileAddV3: React.FC<MobileAddV3Props> = ({
  categories,
  defaultSavePath = '',
  isLiveMode = true,
  onBack,
  onSubmit,
}) => {
  const [sourceTab, setSourceTab] = useState<'url' | 'file'>('url');
  const [urls, setUrls] = useState(
    isLiveMode || !import.meta.env.DEV
      ? ''
      : 'magnet:?xt=urn:btih:8f9d1a2c3e4b5a6f7d8e9c0a1b2c3d4e5f6a7b8c&dn=debian-13.2.0-arm64-netinst.iso',
  );
  const [rawFiles, setRawFiles] = useState<File[]>([]);
  const [category, setCategory] = useState(isLiveMode || !import.meta.env.DEV ? '' : 'linux-iso');
  const [savePath, setSavePath] = useState(
    defaultSavePath || (isLiveMode || !import.meta.env.DEV ? '' : '/data/downloads/linux-iso'),
  );
  const [tags, setTags] = useState(isLiveMode || !import.meta.env.DEV ? '' : '开源镜像');
  const [autoTmm, setAutoTmm] = useState(true);
  const [startImmediately, setStartImmediately] = useState(true);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [skipChecking, setSkipChecking] = useState(false);
  const [sequentialDownload, setSequentialDownload] = useState(false);
  const [firstLastPiecePrio, setFirstLastPiecePrio] = useState(true);
  const [dlLimit, setDlLimit] = useState('0');
  const [upLimit, setUpLimit] = useState('0');
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleCatChange = (val: string) => {
    setCategory(val);
    const matched = categories.find((c) => c.name === val);
    if (matched && autoTmm) setSavePath(matched.savePath);
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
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
        contentLayout: 'Original',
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
    <form
      onSubmit={handleFormSubmit}
      className="h-dvh-app w-full flex flex-col bg-[var(--color-background)] text-[var(--color-text-primary)] overflow-hidden"
    >
      {/* Top Bar */}
      <header className="safe-top shrink-0 bg-[var(--color-background)]">
        <div className="px-2 h-14 border-b-2 border-[var(--color-border-strong)] flex items-center justify-between">
          <button
            type="button"
            disabled={submitting}
            onClick={onBack}
            className="min-w-[68px] h-11 px-2 inline-flex items-center gap-1 text-[15px] font-medium disabled:opacity-45 cursor-pointer"
          >
            <IconBack size={18} />
            <span>返回</span>
          </button>
          <h1 className="font-display font-extrabold text-[18px]">添加种子</h1>
          <button
            type="submit"
            disabled={submitting}
            className="min-w-[64px] h-10 px-4 mr-1 bg-[var(--color-cta-bg)] text-[var(--color-cta-text)] disabled:opacity-45 text-[14px] font-semibold cursor-pointer"
          >
            {submitting ? '提交中…' : '添加'}
          </button>
        </div>
      </header>

      {/* Source Tabs */}
      <div className="px-4 h-12 border-b border-[var(--color-border)] flex items-stretch gap-7 shrink-0">
        <button
          type="button"
          onClick={() => setSourceTab('url')}
          className={`relative text-[15px] cursor-pointer ${
            sourceTab === 'url'
              ? 'font-bold text-[var(--color-text-primary)]'
              : 'font-medium text-[var(--color-text-secondary)]'
          }`}
        >
          磁力 / HTTP 链接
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

      {/* Scrollable Form Fields */}
      <div className="flex-1 overflow-y-auto px-4 py-5 space-y-5">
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
              粘贴 Magnet 或 HTTP 链接（每行一条）
            </label>
            <textarea
              rows={4}
              value={urls}
              onChange={(e) => {
                setUrls(e.target.value);
                if (errorMsg) setErrorMsg(null);
              }}
              placeholder="magnet:?xt=urn:btih:..."
              className="w-full p-3.5 bg-[var(--color-surface-secondary)] border border-[var(--color-border-strong)] font-mono-tech text-[16px] outline-none resize-none"
            />
          </div>
        ) : (
          <div className="space-y-3">
            <label className="block border border-dashed border-[var(--color-border-strong)] bg-[var(--color-surface-secondary)] p-6 text-center cursor-pointer">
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
              <div className="text-[15px] font-semibold">选择手机本地 .torrent 文件</div>
              <div className="text-[12.5px] text-[var(--color-text-tertiary)] mt-1">支持多选批量导入</div>
            </label>
            {rawFiles.map((f, idx) => (
              <div
                key={`${f.name}-${idx}`}
                className="min-h-[44px] px-3 border border-[var(--color-border)] flex items-center justify-between font-mono-tech text-[13px]"
              >
                <span className="truncate pr-2">{f.name}</span>
                <button
                  type="button"
                  onClick={() => setRawFiles((prev) => prev.filter((_, i) => i !== idx))}
                  className="text-[var(--color-accent-text)] font-semibold shrink-0"
                >
                  移除
                </button>
              </div>
            ))}
          </div>
        )}

        <div>
          <label className="block text-[13px] font-semibold text-[var(--color-text-secondary)] mb-1.5">
            分类
          </label>
          <select
            value={category}
            onChange={(e) => handleCatChange(e.target.value)}
            className="w-full h-12 px-3 bg-[var(--color-surface)] border border-[var(--color-border)] focus:border-[var(--color-border-strong)] outline-none"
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
            保存路径
          </label>
          <input
            type="text"
            value={savePath}
            disabled={autoTmm}
            onChange={(e) => setSavePath(e.target.value)}
            className="w-full h-12 px-3 bg-[var(--color-surface)] border border-[var(--color-border)] font-mono-tech outline-none disabled:opacity-55"
          />
        </div>

        <div>
          <label className="block text-[13px] font-semibold text-[var(--color-text-secondary)] mb-1.5">
            标签（逗号分隔）
          </label>
          <input
            type="text"
            value={tags}
            onChange={(e) => setTags(e.target.value)}
            className="w-full h-12 px-3 bg-[var(--color-surface)] border border-[var(--color-border)] outline-none"
          />
        </div>

        <div className="flex flex-col gap-3.5 pt-1">
          <InlineCheck checked={autoTmm} onChange={setAutoTmm} label="自动种子管理 (Auto TMM)" />
          <InlineCheck checked={startImmediately} onChange={setStartImmediately} label="添加后立即开始下载" />
        </div>

        <div className="border-t border-[var(--color-border-subtle)] pt-4">
          <button
            type="button"
            onClick={() => setAdvancedOpen((v) => !v)}
            className="min-h-[44px] flex items-center gap-1.5 text-[14px] font-semibold text-[var(--color-text-secondary)] cursor-pointer"
          >
            {advancedOpen ? <IconChevronDown size={14} /> : <IconChevronRight size={14} />}
            <span>高级选项（限速、顺序下载、跳过校验）</span>
          </button>

          {advancedOpen && (
            <div className="mt-3 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12px] text-[var(--color-text-secondary)] mb-1">
                    下载限速 (KiB/s)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={dlLimit}
                    onChange={(e) => setDlLimit(e.target.value)}
                    className="w-full h-11 px-3 border border-[var(--color-border)] bg-[var(--color-surface)] font-mono-tech outline-none"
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
                    className="w-full h-11 px-3 border border-[var(--color-border)] bg-[var(--color-surface)] font-mono-tech outline-none"
                  />
                </div>
              </div>
              <div className="flex flex-col gap-3">
                <InlineCheck checked={skipChecking} onChange={setSkipChecking} label="跳过哈希校验" />
                <InlineCheck checked={sequentialDownload} onChange={setSequentialDownload} label="顺序下载" />
                <InlineCheck checked={firstLastPiecePrio} onChange={setFirstLastPiecePrio} label="首尾块优先" />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Sticky Full-Width Black CTA */}
      <div className="p-4 border-t border-[var(--color-border-strong)] bg-[var(--color-background)] safe-bottom shrink-0">
        <button
          type="submit"
          disabled={submitting}
          className="w-full h-12 bg-[var(--color-cta-bg)] text-[var(--color-cta-text)] disabled:opacity-45 text-[15px] font-semibold cursor-pointer"
        >
          {submitting ? '正在提交…' : '确认添加种子'}
        </button>
      </div>
    </form>
  );
};
