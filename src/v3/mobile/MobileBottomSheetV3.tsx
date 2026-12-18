import React, { useEffect, useRef, useState } from 'react';
import type { CategoryInfo, TorrentInfo } from '../../types/qbt';
import { parseTorrentName } from '../../utils/parseTorrentName';
import { formatBytes, getStateMeta } from '../../utils/format';
import { InlineCheck } from '../shared/ModalsV3';
import { IconClose, IconWarningTriangle } from '../../components/ui/Icons';

interface MobileBottomSheetV3Props {
  torrent: TorrentInfo;
  categories: CategoryInfo[];
  smartNameParsing: boolean;
  onClose: () => void;
  onOpenDetail: () => void;
  onAction: (
    action: 'start' | 'stop' | 'force' | 'recheck' | 'reannounce' | 'delete',
    hashes: string[],
    deleteFiles?: boolean,
  ) => Promise<void> | void;
  onSetCategory: (category: string) => Promise<void> | void;
  onCopy: (text: string, label: string) => void;
}

export const MobileBottomSheetV3: React.FC<MobileBottomSheetV3Props> = ({
  torrent,
  categories,
  smartNameParsing,
  onClose,
  onOpenDetail,
  onAction,
  onSetCategory,
  onCopy,
}) => {
  const [step, setStep] = useState<'actions' | 'category' | 'delete'>('actions');
  const [deleteFiles, setDeleteFiles] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);

  // Force safe reset whenever target torrent changes
  useEffect(() => {
    setStep('actions');
    setDeleteFiles(false);
    submittingRef.current = false;
    setSubmitting(false);
  }, [torrent.hash]);

  const parsed = parseTorrentName(torrent.name, smartNameParsing);
  const meta = getStateMeta(torrent.state);
  const isStopped = meta.kind === 'stopped';

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 flex flex-col justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="任务操作菜单"
      onClick={() => {
        if (!submitting) {
          setDeleteFiles(false);
          onClose();
        }
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full bg-[var(--color-surface)] border-t-2 border-[var(--color-border-strong)] safe-bottom max-h-[82dvh] flex flex-col"
      >
        {/* Sheet Header */}
        <div className="px-4 py-3.5 border-b border-[var(--color-border)] flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="font-editorial-title font-bold text-[18px] leading-snug truncate">
              {parsed.title}
            </div>
            <div className="text-[12.5px] text-[var(--color-text-secondary)] truncate mt-0.5 tabular-nums-strict">
              {formatBytes(torrent.size)} · {meta.label}
            </div>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={() => {
              setDeleteFiles(false);
              onClose();
            }}
            aria-label="关闭菜单"
            className="w-11 h-11 -mr-2 -mt-1 flex items-center justify-center shrink-0 disabled:opacity-40 cursor-pointer"
          >
            <IconClose size={18} />
          </button>
        </div>

        {/* Sheet Body */}
        <div className="overflow-y-auto overscroll-contain">
          {step === 'actions' && (
            <div className="divide-y divide-[var(--color-border-subtle)] text-[16px]">
              {[
                {
                  label: isStopped ? '启动任务' : '停止任务',
                  run: () => {
                    void onAction(isStopped ? 'start' : 'stop', [torrent.hash]);
                    onClose();
                  },
                },
                {
                  label: '查看任务详情',
                  run: () => {
                    onClose();
                    onOpenDetail();
                  },
                },
                {
                  label: '强制继续',
                  run: () => {
                    void onAction('force', [torrent.hash]);
                    onClose();
                  },
                },
                {
                  label: '强制重新校验',
                  run: () => {
                    void onAction('recheck', [torrent.hash]);
                    onClose();
                  },
                },
                {
                  label: '重新汇报 Tracker',
                  run: () => {
                    void onAction('reannounce', [torrent.hash]);
                    onClose();
                  },
                },
                {
                  label: `修改分类（当前：${torrent.category || '无'}）`,
                  run: () => setStep('category'),
                },
                {
                  label: '复制原始文件名',
                  run: () => {
                    onCopy(torrent.name, '已复制原始名称');
                    onClose();
                  },
                },
                {
                  label: '复制磁力链接',
                  run: () => {
                    onCopy(
                      `magnet:?xt=urn:btih:${torrent.infohash_v1}&dn=${encodeURIComponent(torrent.name)}`,
                      '已复制磁力链接',
                    );
                    onClose();
                  },
                },
              ].map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={item.run}
                  className="w-full min-h-[52px] px-4 text-left flex items-center active:bg-[var(--color-surface-hover)] cursor-pointer"
                >
                  {item.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  setDeleteFiles(false);
                  setStep('delete');
                }}
                className="w-full min-h-[54px] px-4 text-left flex items-center text-[var(--color-accent-text)] font-bold active:bg-[var(--color-surface-hover)] cursor-pointer"
              >
                删除任务…
              </button>
            </div>
          )}

          {step === 'category' && (
            <div className="divide-y divide-[var(--color-border-subtle)] text-[16px]">
              <button
                type="button"
                onClick={() => {
                  void onSetCategory('');
                  onClose();
                }}
                className="w-full min-h-[50px] px-4 text-left flex items-center justify-between cursor-pointer"
              >
                <span>（无分类）</span>
                {torrent.category === '' && (
                  <span className="text-[12px] font-bold text-[var(--color-accent-text)]">当前</span>
                )}
              </button>
              {categories.map((c) => (
                <button
                  key={c.name}
                  type="button"
                  onClick={() => {
                    void onSetCategory(c.name);
                    onClose();
                  }}
                  className="w-full min-h-[50px] px-4 text-left flex items-center justify-between cursor-pointer"
                >
                  <span>{c.name}</span>
                  {torrent.category === c.name && (
                    <span className="text-[12px] font-bold text-[var(--color-accent-text)]">当前</span>
                  )}
                </button>
              ))}
            </div>
          )}

          {step === 'delete' && (
            <div className="p-4 space-y-4">
              <div className="text-[15px] text-[var(--color-text-secondary)]">
                确定要删除 <strong className="text-[var(--color-text-primary)]">{parsed.title}</strong> 吗？
              </div>

              <div
                className={`p-3.5 border ${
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
                  <div className="mt-2.5 flex items-start gap-2 text-[13px] font-medium text-[var(--color-accent-text)]">
                    <IconWarningTriangle size={14} className="text-[var(--color-accent)] mt-0.5 shrink-0" />
                    <span>磁盘文件将被彻底删除且无法撤销。</span>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3 pt-1">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    setDeleteFiles(false);
                    setStep('actions');
                  }}
                  className="h-12 border border-[var(--color-border-strong)] disabled:opacity-45 text-[15px] font-semibold cursor-pointer"
                >
                  取消
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={async () => {
                    if (submittingRef.current || submitting) return;
                    submittingRef.current = true;
                    setSubmitting(true);
                    try {
                      await onAction('delete', [torrent.hash], deleteFiles);
                      setDeleteFiles(false);
                      onClose();
                    } finally {
                      submittingRef.current = false;
                      setSubmitting(false);
                    }
                  }}
                  className="h-12 bg-[var(--color-accent)] disabled:opacity-45 text-white text-[15px] font-semibold cursor-pointer"
                >
                  {submitting ? '正在删除…' : deleteFiles ? '永久删除文件' : '确认移除'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
