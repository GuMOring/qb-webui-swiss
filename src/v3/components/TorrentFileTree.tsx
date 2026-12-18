import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import type { TorrentFile } from '../../types/qbt';
import { buildFileTree, flattenVisibleFileTree } from '../../utils/fileTree';
import { formatBytes, formatPercent } from '../../utils/format';
import { IconCheck, IconChevronDown, IconChevronRight } from '../../components/ui/Icons';

interface TorrentFileTreeProps {
  torrentHash: string;
  files: TorrentFile[];
  loading: boolean;
  mobile?: boolean;
  onChangeFilesPriority: (indices: number[], priority: 0 | 1 | 6 | 7) => Promise<void> | void;
  onRenameFile?: (index: number, oldPath: string, newPath: string) => Promise<void> | void;
}

export const TorrentFileTree: React.FC<TorrentFileTreeProps> = ({
  torrentHash,
  files,
  loading,
  mobile = false,
  onChangeFilesPriority,
  onRenameFile,
}) => {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [initializedForHash, setInitializedForHash] = useState<string>('');
  const [renamingIdx, setRenamingIdx] = useState<number | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  const tree = useMemo(() => buildFileTree(files), [files]);

  // Reset expand state on torrent switch: auto-expand top-level folders only for small torrents
  useEffect(() => {
    if (torrentHash !== initializedForHash && files.length > 0) {
      if (files.length <= 60) {
        setExpanded(new Set(tree.rootFolders.map((f) => f.id)));
      } else {
        setExpanded(new Set());
      }
      setRenamingIdx(null);
      setInitializedForHash(torrentHash);
    }
  }, [torrentHash, initializedForHash, files.length, tree.rootFolders]);

  useEffect(() => {
    setInitializedForHash('');
    setExpanded(new Set());
    setRenamingIdx(null);
  }, [torrentHash]);

  const rows = useMemo(
    () => flattenVisibleFileTree(tree.rootFolders, tree.rootFiles, expanded),
    [tree.rootFolders, tree.rootFiles, expanded],
  );

  const rowHeight = mobile ? 76 : 58;
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => rowHeight,
    overscan: 8,
  });

  const toggleFolder = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  if (files.length === 0) {
    return (
      <div className="py-10 text-center text-[14px] text-[var(--color-text-secondary)]">
        {loading ? '正在加载文件列表…' : '暂无文件记录或正在等待元数据…'}
      </div>
    );
  }

  const hasFolders = tree.allFolderIds.length > 0;
  const allExpanded = hasFolders && expanded.size >= tree.allFolderIds.length;

  return (
    <div className="flex flex-col">
      {/* Compact Toolbar */}
      <div className="pb-3 mb-2 border-b border-[var(--color-border-subtle)] flex items-center justify-between gap-2 text-[12.5px] text-[var(--color-text-secondary)]">
        <span className="tabular-nums-strict">
          共 {files.length.toLocaleString()} 个文件
          {hasFolders ? ` · ${tree.allFolderIds.length.toLocaleString()} 个目录` : ''}
        </span>
        {hasFolders && (
          <button
            type="button"
            onClick={() =>
              setExpanded(allExpanded ? new Set() : new Set(tree.allFolderIds))
            }
            className="text-[12.5px] font-semibold text-[var(--color-text-primary)] hover:text-[var(--color-accent)] cursor-pointer"
          >
            {allExpanded ? '全部折叠' : '展开全部'}
          </button>
        )}
      </div>

      {/* Virtualized Tree Viewport */}
      <div
        ref={scrollRef}
        className={`${
          mobile ? 'h-[60dvh] min-h-[280px]' : 'h-[calc(100dvh-340px)] min-h-[300px] max-h-[680px]'
        } overflow-y-auto`}
      >
        <div className="relative w-full" style={{ height: `${virtualizer.getTotalSize()}px` }}>
          {virtualizer.getVirtualItems().map((vRow) => {
            const row = rows[vRow.index];
            if (!row) return null;
            const indentPx = Math.min(row.depth, 6) * (mobile ? 14 : 18);

            if (row.kind === 'folder') {
              const checked = row.checkedState !== 'none';
              return (
                <div
                  key={`d:${row.id}`}
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    width: '100%',
                    height: `${vRow.size}px`,
                    transform: `translateY(${vRow.start}px)`,
                    paddingLeft: `${indentPx}px`,
                  }}
                  className={`border-b border-[var(--color-border-subtle)] flex items-center gap-2 pr-1 ${
                    !checked ? 'opacity-55' : ''
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => toggleFolder(row.id)}
                    aria-label={row.expanded ? `折叠目录 ${row.name}` : `展开目录 ${row.name}`}
                    className="w-7 h-7 flex items-center justify-center text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] shrink-0 cursor-pointer"
                  >
                    {row.expanded ? <IconChevronDown size={13} /> : <IconChevronRight size={13} />}
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      onChangeFilesPriority(row.fileIndices, row.checkedState === 'none' ? 1 : 0)
                    }
                    aria-label={`切换目录下载状态 ${row.name}`}
                    className={`w-4 h-4 border flex items-center justify-center shrink-0 cursor-pointer ${
                      row.checkedState === 'all'
                        ? 'bg-[var(--color-cta-bg)] border-[var(--color-cta-bg)] text-[var(--color-cta-text)]'
                        : row.checkedState === 'mixed'
                          ? 'bg-[var(--color-surface-selected)] border-[var(--color-border-strong)] text-[var(--color-text-primary)]'
                          : 'border-[var(--color-border-strong)]'
                    }`}
                  >
                    {row.checkedState === 'all' ? (
                      <IconCheck size={10} />
                    ) : row.checkedState === 'mixed' ? (
                      <span className="w-2 h-[2px] bg-[var(--color-text-primary)]" />
                    ) : null}
                  </button>

                  <button
                    type="button"
                    onClick={() => toggleFolder(row.id)}
                    className="flex-1 min-w-0 text-left cursor-pointer"
                  >
                    <div className="font-mono-tech text-[13px] font-bold truncate" title={row.id}>
                      {row.name}/
                    </div>
                    <div className="text-[11.5px] text-[var(--color-text-tertiary)] tabular-nums-strict flex items-center gap-2">
                      <span>{row.fileCount} 项</span>
                      <span>·</span>
                      <span>{formatBytes(row.totalSize)}</span>
                      <span>·</span>
                      <span>{formatPercent(row.progress)}</span>
                    </div>
                  </button>

                  <select
                    aria-label={`目录优先级 ${row.name}`}
                    value={row.commonPriority === 'mixed' ? '' : String(row.commonPriority)}
                    onChange={(e) => {
                      if (!e.target.value) return;
                      void onChangeFilesPriority(
                        row.fileIndices,
                        Number(e.target.value) as 0 | 1 | 6 | 7,
                      );
                    }}
                    className="h-8 px-1.5 bg-[var(--color-surface)] border border-[var(--color-border)] text-[12px] outline-none shrink-0"
                  >
                    {row.commonPriority === 'mixed' && <option value="">混合</option>}
                    <option value="0">不下载</option>
                    <option value="1">正常</option>
                    <option value="6">较高</option>
                    <option value="7">最高</option>
                  </select>
                </div>
              );
            }

            const f = row.file;
            const on = f.priority !== 0;
            const isEditing = renamingIdx === f.index;

            return (
              <div
                key={row.id}
                style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  width: '100%',
                  height: `${vRow.size}px`,
                  transform: `translateY(${vRow.start}px)`,
                  paddingLeft: `${indentPx + (hasFolders ? 24 : 0)}px`,
                }}
                className={`border-b border-[var(--color-border-subtle)] flex items-center gap-2.5 pr-1 ${
                  !on ? 'opacity-50' : ''
                }`}
              >
                <button
                  type="button"
                  onClick={() => void onChangeFilesPriority([f.index], on ? 0 : 1)}
                  aria-label={`切换文件下载状态 ${row.name}`}
                  className={`w-4 h-4 border flex items-center justify-center shrink-0 cursor-pointer ${
                    on
                      ? 'bg-[var(--color-cta-bg)] border-[var(--color-cta-bg)] text-[var(--color-cta-text)]'
                      : 'border-[var(--color-border-strong)]'
                  }`}
                >
                  {on && <IconCheck size={10} />}
                </button>

                <div className="flex-1 min-w-0">
                  {isEditing && onRenameFile ? (
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={renameDraft}
                        onChange={(e) => setRenameDraft(e.target.value)}
                        className="flex-1 min-w-0 h-8 px-2 border border-[var(--color-border-strong)] bg-[var(--color-surface)] font-mono-tech text-[13px] outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          void onRenameFile(f.index, f.name, renameDraft);
                          setRenamingIdx(null);
                        }}
                        className="h-8 px-2.5 bg-[var(--color-cta-bg)] text-[var(--color-cta-text)] text-[12px] font-semibold shrink-0 cursor-pointer"
                      >
                        保存
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="font-mono-tech text-[13px] truncate" title={row.fullPath}>
                        {row.name}
                      </div>
                      <div className="text-[11.5px] text-[var(--color-text-tertiary)] tabular-nums-strict flex items-center gap-2">
                        <span>{formatBytes(f.size)}</span>
                        <span>·</span>
                        <span>{formatPercent(f.progress)}</span>
                        {mobile && onRenameFile && (
                          <button
                            type="button"
                            onClick={() => {
                              setRenamingIdx(f.index);
                              setRenameDraft(f.name);
                            }}
                            className="ml-1 text-[var(--color-text-secondary)] underline underline-offset-2 cursor-pointer"
                          >
                            重命名
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </div>

                {!isEditing && (
                  <select
                    aria-label={`文件优先级 ${row.name}`}
                    value={String(f.priority)}
                    onChange={(e) =>
                      void onChangeFilesPriority([f.index], Number(e.target.value) as 0 | 1 | 6 | 7)
                    }
                    className="h-8 px-1.5 bg-[var(--color-surface)] border border-[var(--color-border)] text-[12px] outline-none shrink-0"
                  >
                    <option value="0">不下载</option>
                    <option value="1">正常</option>
                    <option value="6">较高</option>
                    <option value="7">最高</option>
                  </select>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
