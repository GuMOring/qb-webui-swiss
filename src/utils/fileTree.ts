import type { TorrentFile } from '../types/qbt';

export interface FileTreeFolderNode {
  kind: 'folder';
  id: string; // full folder path
  name: string;
  depth: number;
  totalSize: number;
  completedSize: number;
  progress: number;
  fileCount: number;
  fileIndices: number[];
  checkedState: 'all' | 'none' | 'mixed';
  commonPriority: 0 | 1 | 6 | 7 | 'mixed';
  folders: FileTreeFolderNode[];
  files: FileTreeLeafNode[];
}

export interface FileTreeLeafNode {
  kind: 'file';
  id: string;
  name: string; // leaf filename only
  fullPath: string;
  depth: number;
  file: TorrentFile;
}

export type FlatFileTreeRow =
  | {
      kind: 'folder';
      id: string;
      name: string;
      depth: number;
      expanded: boolean;
      totalSize: number;
      progress: number;
      fileCount: number;
      fileIndices: number[];
      checkedState: 'all' | 'none' | 'mixed';
      commonPriority: 0 | 1 | 6 | 7 | 'mixed';
    }
  | {
      kind: 'file';
      id: string;
      name: string;
      fullPath: string;
      depth: number;
      file: TorrentFile;
    };

interface MutableFolder {
  id: string;
  name: string;
  depth: number;
  folderMap: Map<string, MutableFolder>;
  files: FileTreeLeafNode[];
}

/**
 * Single-pass O(N) directory tree builder for large multi-thousand-file torrents.
 */
export function buildFileTree(files: TorrentFile[]): {
  rootFolders: FileTreeFolderNode[];
  rootFiles: FileTreeLeafNode[];
  allFolderIds: string[];
} {
  const root: MutableFolder = {
    id: '',
    name: '',
    depth: -1,
    folderMap: new Map(),
    files: [],
  };

  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    const normalized = f.name.replace(/\\/g, '/');
    const parts = normalized.split('/').filter(Boolean);
    if (parts.length === 0) {
      root.files.push({
        kind: 'file',
        id: `f:${f.index}`,
        name: f.name || `file_${f.index}`,
        fullPath: f.name,
        depth: 0,
        file: f,
      });
      continue;
    }

    let curr = root;
    let accPath = '';
    for (let d = 0; d < parts.length - 1; d++) {
      const seg = parts[d];
      accPath = accPath ? `${accPath}/${seg}` : seg;
      let child = curr.folderMap.get(seg);
      if (!child) {
        child = {
          id: accPath,
          name: seg,
          depth: d,
          folderMap: new Map(),
          files: [],
        };
        curr.folderMap.set(seg, child);
      }
      curr = child;
    }

    const leafName = parts[parts.length - 1];
    curr.files.push({
      kind: 'file',
      id: `f:${f.index}`,
      name: leafName,
      fullPath: f.name,
      depth: parts.length - 1,
      file: f,
    });
  }

  const allFolderIds: string[] = [];

  const finalizeFolder = (node: MutableFolder): FileTreeFolderNode => {
    allFolderIds.push(node.id);
    const subFolders = Array.from(node.folderMap.values())
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(finalizeFolder);
    const leafFiles = node.files.sort((a, b) => a.name.localeCompare(b.name));

    let totalSize = 0;
    let completedSize = 0;
    let fileCount = 0;
    let checkedCount = 0;
    const fileIndices: number[] = [];
    let commonPriority: 0 | 1 | 6 | 7 | 'mixed' | null = null;

    for (let i = 0; i < subFolders.length; i++) {
      const sf = subFolders[i];
      totalSize += sf.totalSize;
      completedSize += sf.completedSize;
      fileCount += sf.fileCount;
      for (let j = 0; j < sf.fileIndices.length; j++) {
        fileIndices.push(sf.fileIndices[j]);
      }
      if (sf.checkedState === 'all') checkedCount += sf.fileCount;
      else if (sf.checkedState === 'mixed') checkedCount += 0.5;
      if (commonPriority === null) commonPriority = sf.commonPriority;
      else if (commonPriority !== sf.commonPriority) commonPriority = 'mixed';
    }

    for (let i = 0; i < leafFiles.length; i++) {
      const lf = leafFiles[i].file;
      totalSize += lf.size;
      completedSize += lf.size * Math.min(1, Math.max(0, lf.progress));
      fileCount += 1;
      fileIndices.push(lf.index);
      if (lf.priority !== 0) checkedCount += 1;
      if (commonPriority === null) commonPriority = lf.priority;
      else if (commonPriority !== lf.priority) commonPriority = 'mixed';
    }

    const checkedState: 'all' | 'none' | 'mixed' =
      checkedCount === 0 ? 'none' : checkedCount === fileCount ? 'all' : 'mixed';

    return {
      kind: 'folder',
      id: node.id,
      name: node.name,
      depth: node.depth,
      totalSize,
      completedSize,
      progress: totalSize > 0 ? Math.min(1, completedSize / totalSize) : 1,
      fileCount,
      fileIndices,
      checkedState,
      commonPriority: commonPriority ?? 1,
      folders: subFolders,
      files: leafFiles,
    };
  };

  const rootFolders = Array.from(root.folderMap.values())
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(finalizeFolder);
  const rootFiles = root.files.sort((a, b) => a.name.localeCompare(b.name));

  return { rootFolders, rootFiles, allFolderIds };
}

/**
 * Flatten only expanded branches into a linear array for @tanstack/react-virtual.
 */
export function flattenVisibleFileTree(
  rootFolders: FileTreeFolderNode[],
  rootFiles: FileTreeLeafNode[],
  expanded: Set<string>,
): FlatFileTreeRow[] {
  const rows: FlatFileTreeRow[] = [];

  const visitFolder = (folder: FileTreeFolderNode) => {
    const isExpanded = expanded.has(folder.id);
    rows.push({
      kind: 'folder',
      id: folder.id,
      name: folder.name,
      depth: folder.depth,
      expanded: isExpanded,
      totalSize: folder.totalSize,
      progress: folder.progress,
      fileCount: folder.fileCount,
      fileIndices: folder.fileIndices,
      checkedState: folder.checkedState,
      commonPriority: folder.commonPriority,
    });
    if (isExpanded) {
      for (let i = 0; i < folder.folders.length; i++) {
        visitFolder(folder.folders[i]);
      }
      for (let i = 0; i < folder.files.length; i++) {
        const f = folder.files[i];
        rows.push({
          kind: 'file',
          id: f.id,
          name: f.name,
          fullPath: f.fullPath,
          depth: f.depth,
          file: f.file,
        });
      }
    }
  };

  for (let i = 0; i < rootFolders.length; i++) {
    visitFolder(rootFolders[i]);
  }
  for (let i = 0; i < rootFiles.length; i++) {
    const f = rootFiles[i];
    rows.push({
      kind: 'file',
      id: f.id,
      name: f.name,
      fullPath: f.fullPath,
      depth: f.depth,
      file: f.file,
    });
  }

  return rows;
}
