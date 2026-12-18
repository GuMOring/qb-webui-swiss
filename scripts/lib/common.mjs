import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline/promises';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const PROJECT_ROOT = path.resolve(__dirname, '..', '..');
export const DIST_DIR = path.join(PROJECT_ROOT, 'dist');
export const DIST_PUBLIC_DIR = path.join(DIST_DIR, 'public');
export const DEFAULT_STAGING_DIR = path.join(PROJECT_ROOT, '.release-staging');
export const DEFAULT_TEST_RUNTIME_DIR = path.join(PROJECT_ROOT, '.qb-test-runtime');
export const DEFAULT_DEPLOY_ROOT = '/opt/qb-webui';
export const DEFAULT_TEST_PORT = 19091;
export const FORBIDDEN_PROD_PORT = 9090;
export const DEFAULT_KEEP_RELEASES = 5;

export const VERSION_REGEX = /^v?\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

export function formatBeijingTime(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const hour = map.hour === '24' ? '00' : map.hour;
  return `${map.year}-${map.month}-${map.day} ${hour}:${map.minute}:${map.second} +08:00`;
}

export function formatTimestampSlug(date = new Date()) {
  return formatBeijingTime(date).slice(0, 19).replace(/[-: ]/g, '').replace(/^(\d{8})(\d{6})$/, '$1-$2');
}

export function assertValidVersion(version) {
  if (typeof version !== 'string' || !VERSION_REGEX.test(version.trim())) {
    throw new Error(
      `版本号格式非法: "${version}"。允许格式示例: v3.1.1、3.1.2、v3.2.0-rc.1`,
    );
  }
  return version.trim();
}

export function assertAllowedTestPort(rawPort) {
  const port = Number(rawPort);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    throw new Error(`测试端口非法: "${rawPort}"（须为 1024-65535 整数）`);
  }
  if (port === FORBIDDEN_PROD_PORT) {
    throw new Error(`安全拦截：禁止在测试环境使用生产端口 ${FORBIDDEN_PROD_PORT}！`);
  }
  return port;
}

export function assertAllowedTestUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(`测试目标地址非法: "${rawUrl}"`);
  }
  if (parsed.protocol !== 'http:') {
    throw new Error(`安全拦截：测试目标仅允许 http://，拒绝 "${rawUrl}"`);
  }
  if (parsed.hostname !== '127.0.0.1' && parsed.hostname !== 'localhost') {
    throw new Error(`安全拦截：测试目标仅允许本地回环 127.0.0.1 / localhost，拒绝 "${parsed.hostname}"`);
  }
  const port = Number(parsed.port || 80);
  if (port === FORBIDDEN_PROD_PORT) {
    throw new Error(`安全拦截：测试脚本禁止访问生产 qBittorrent 端口 ${FORBIDDEN_PROD_PORT}！`);
  }
  if (port < 1024 || port > 65535) {
    throw new Error(`安全拦截：测试端口 ${port} 不在允许范围 (1024-65535)`);
  }
  return `${parsed.protocol}//${parsed.hostname}:${port}`;
}

export function isSubPath(child, parent) {
  const rel = path.relative(path.resolve(parent), path.resolve(child));
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

/**
 * Verify a deletion target is strictly inside an allowed parent directory and not a critical path.
 */
export function assertSafeDeletePath(targetPath, allowedParents, markerRelPath = null) {
  if (!targetPath || typeof targetPath !== 'string') {
    throw new Error('安全拦截：删除目标路径为空');
  }
  const resolved = path.resolve(targetPath);
  const forbiddenExact = new Set([
    '/',
    '/opt',
    '/opt/qb-webui',
    '/home',
    os.homedir(),
    '/tmp',
    PROJECT_ROOT,
  ]);
  if (forbiddenExact.has(resolved)) {
    throw new Error(`安全拦截：禁止删除关键路径 "${resolved}"`);
  }

  const allowed = allowedParents.some((p) => isSubPath(resolved, p));
  if (!allowed) {
    throw new Error(
      `安全拦截：删除路径 "${resolved}" 超出允许范围 [${allowedParents.map((p) => path.resolve(p)).join(', ')}]`,
    );
  }

  if (fs.existsSync(resolved)) {
    const stat = fs.lstatSync(resolved);
    if (stat.isSymbolicLink()) {
      throw new Error(`安全拦截：拒绝递归删除符号链接目录 "${resolved}"`);
    }
    const real = fs.realpathSync(resolved);
    const realAllowed = allowedParents.some((p) => {
      const rp = fs.existsSync(p) ? fs.realpathSync(p) : path.resolve(p);
      return isSubPath(real, rp);
    });
    if (!realAllowed || forbiddenExact.has(real)) {
      throw new Error(`安全拦截：真实路径 "${real}" 超出允许删除范围`);
    }
    if (markerRelPath) {
      const markerPath = path.join(real, markerRelPath);
      if (!fs.existsSync(markerPath)) {
        throw new Error(`安全拦截：目录 "${real}" 缺少归属标识文件 "${markerRelPath}"，拒绝删除`);
      }
    }
  }
  return resolved;
}

export function assertSafeTestRuntimeDir(dirPath) {
  const resolved = path.resolve(dirPath);
  if (resolved === PROJECT_ROOT || resolved === '/tmp') {
    throw new Error(`安全拦截：测试运行目录不能直接是 "${resolved}"`);
  }
  const inProject = isSubPath(resolved, PROJECT_ROOT);
  const inTmp = isSubPath(resolved, '/tmp');
  if (!inProject && !inTmp) {
    throw new Error(
      `安全拦截：测试运行目录 "${resolved}" 必须位于项目目录或 /tmp 之内`,
    );
  }
  return resolved;
}

export function httpGetNoKeepAlive(urlStr, timeoutMs = 8000) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(urlStr);
    const mod = parsed.protocol === 'https:' ? https : http;
    const req = mod.request(
      parsed,
      {
        method: 'GET',
        agent: false,
        headers: {
          'Cache-Control': 'no-cache',
          Connection: 'close',
        },
        timeout: timeoutMs,
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const buffer = Buffer.concat(chunks);
          resolve({
            status: res.statusCode || 0,
            headers: res.headers,
            buffer,
            text: () => buffer.toString('utf8'),
            json: () => JSON.parse(buffer.toString('utf8')),
          });
        });
      },
    );
    req.on('timeout', () => {
      req.destroy(new Error(`HTTP GET timeout after ${timeoutMs}ms: ${urlStr}`));
    });
    req.on('error', reject);
    req.end();
  });
}

export function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(filePath));
  return hash.digest('hex');
}

export function sha256Text(text) {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

export function walkFiles(dir, baseDir = dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    const rel = path.relative(baseDir, full).split(path.sep).join('/');
    if (entry.isSymbolicLink()) {
      results.push({ full, rel, kind: 'symlink' });
    } else if (entry.isDirectory()) {
      results.push({ full, rel, kind: 'dir' });
      results.push(...walkFiles(full, baseDir));
    } else if (entry.isFile()) {
      results.push({ full, rel, kind: 'file' });
    }
  }
  return results;
}

export function computeDirectoryChecksums(rootDir) {
  const entries = walkFiles(rootDir)
    .filter((e) => e.kind === 'file')
    .sort((a, b) => a.rel.localeCompare(b.rel));

  const lines = [];
  let totalBytes = 0;
  for (const item of entries) {
    const digest = sha256File(item.full);
    const size = fs.statSync(item.full).size;
    totalBytes += size;
    lines.push(`${digest}  ${item.rel}`);
  }
  const sumsText = lines.join('\n') + (lines.length ? '\n' : '');
  const manifestSha256 = sha256Text(sumsText);
  return {
    fileCount: entries.length,
    totalBytes,
    sumsText,
    manifestSha256,
  };
}

export function verifyDirectoryChecksums(rootDir, sumsFilePath) {
  if (!fs.existsSync(sumsFilePath)) {
    return { ok: false, errors: [`缺少校验文件: ${sumsFilePath}`] };
  }
  const errors = [];
  const raw = fs.readFileSync(sumsFilePath, 'utf8');
  const expectedMap = new Map();
  for (const line of raw.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const match = /^([a-f0-9]{64})  (.+)$/.exec(trimmed);
    if (!match) {
      errors.push(`SHA256SUMS 行格式非法: ${trimmed}`);
      continue;
    }
    expectedMap.set(match[2], match[1]);
  }

  const actualFiles = walkFiles(rootDir).filter((e) => e.kind === 'file');
  const actualSet = new Set(actualFiles.map((f) => f.rel));

  for (const [rel, expectedHash] of expectedMap.entries()) {
    const full = path.join(rootDir, rel);
    if (!fs.existsSync(full)) {
      errors.push(`文件缺失: ${rel}`);
      continue;
    }
    const actualHash = sha256File(full);
    if (actualHash !== expectedHash) {
      errors.push(`校验不匹配: ${rel}`);
    }
  }

  for (const rel of actualSet) {
    if (!expectedMap.has(rel)) {
      errors.push(`发现未登记多余文件: ${rel}`);
    }
  }

  return { ok: errors.length === 0, errors, fileCount: expectedMap.size };
}

export function verifyNoSymlinksAndStrictPerms(rootDir) {
  const errors = [];
  if (!fs.existsSync(rootDir)) {
    return { ok: false, errors: [`目录不存在: ${rootDir}`] };
  }

  const rootStat = fs.lstatSync(rootDir);
  if (rootStat.isSymbolicLink()) {
    errors.push(`目标目录本身不能是软链接: ${rootDir}`);
  } else {
    const mode = rootStat.mode & 0o777;
    if (mode & 0o002) errors.push(`目录全局可写 (${mode.toString(8)}): ${rootDir}`);
    if ((mode & 0o005) !== 0o005) errors.push(`目录不可读/不可遍历 (${mode.toString(8)}): ${rootDir}`);
  }

  for (const item of walkFiles(rootDir)) {
    if (item.kind === 'symlink') {
      errors.push(`禁止目录内出现符号链接: ${item.rel}`);
      continue;
    }
    const mode = fs.lstatSync(item.full).mode & 0o777;
    if (mode & 0o002) {
      errors.push(`禁止全局可写权限 (${mode.toString(8)}): ${item.rel}`);
    }
    if (item.kind === 'dir' && (mode & 0o005) !== 0o005) {
      errors.push(`目录缺少可读/遍历权限 (${mode.toString(8)}): ${item.rel}`);
    }
    if (item.kind === 'file' && (mode & 0o004) !== 0o004) {
      errors.push(`文件缺少可读权限 (${mode.toString(8)}): ${item.rel}`);
    }
  }
  return { ok: errors.length === 0, errors };
}

export function mkdirpStrict(dirPath, mode = 0o755) {
  const resolved = path.resolve(dirPath);
  const missing = [];
  let cur = resolved;
  while (!fs.existsSync(cur)) {
    missing.push(cur);
    const parent = path.dirname(cur);
    if (parent === cur) break;
    cur = parent;
  }
  fs.mkdirSync(resolved, { recursive: true, mode });
  for (const created of missing.reverse()) {
    fs.chmodSync(created, mode);
  }
  fs.chmodSync(resolved, mode);
}

export function normalizePermissionsRecursive(rootDir) {
  if (!fs.existsSync(rootDir)) return;
  fs.chmodSync(rootDir, 0o755);
  for (const entry of fs.readdirSync(rootDir, { withFileTypes: true })) {
    const full = path.join(rootDir, entry.name);
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) {
      normalizePermissionsRecursive(full);
    } else if (entry.isFile()) {
      fs.chmodSync(full, 0o644);
    }
  }
}

/**
 * Copy directory as strictly regular files & directories (dereferencing nothing unexpected, rejecting symlinks)
 * with normalized 0755/0644 permissions.
 */
export function copyTreeStrict(srcDir, destDir) {
  fs.mkdirSync(destDir, { recursive: true, mode: 0o755 });
  fs.chmodSync(destDir, 0o755);
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) {
      throw new Error(`安全拦截：源目录中存在符号链接 "${path.join(srcDir, entry.name)}"，拒绝复制`);
    }
    const srcPath = path.join(srcDir, entry.name);
    const dstPath = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      copyTreeStrict(srcPath, dstPath);
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, dstPath);
      fs.chmodSync(dstPath, 0o644);
    }
  }
}

/**
 * qBittorrent v5.0.4 caches served WebUI files in memory and only reloads from disk
 * when `newMtime > cachedMtime`. Bumping every file's mtime to a strictly monotonic timestamp
 * guarantees zero-restart immediate switching on BOTH upgrades and rollbacks.
 */
export function bumpDirectoryMtimeMonotonic(rootDir, prevSwitchMtimeMs = 0) {
  const nowSec = Math.ceil(Date.now() / 1000) * 1000;
  const minNextSec = Math.ceil(((prevSwitchMtimeMs || 0) + 2000) / 1000) * 1000;
  const targetMs = Math.max(nowSec, minNextSec);
  const targetDate = new Date(targetMs);

  for (const item of walkFiles(rootDir)) {
    if (item.kind === 'file') {
      fs.utimesSync(item.full, targetDate, targetDate);
    }
  }
  return targetMs;
}

export function atomicSymlinkSwap(linkPath, targetRelative) {
  const parent = path.dirname(linkPath);
  const base = path.basename(linkPath);
  const tmpLink = path.join(parent, `.${base}.next.${process.pid}.${Date.now()}`);
  try {
    fs.symlinkSync(targetRelative, tmpLink);
    fs.renameSync(tmpLink, linkPath);
  } catch (err) {
    try {
      if (fs.existsSync(tmpLink) || fs.lstatSync(tmpLink)) fs.unlinkSync(tmpLink);
    } catch {
      // ignore cleanup error
    }
    throw err;
  }
}

export function readGitMeta() {
  const runGit = (args) => {
    try {
      return execFileSync('git', args, { cwd: PROJECT_ROOT, encoding: 'utf8' }).trim();
    } catch {
      return '';
    }
  };
  const commit = runGit(['rev-parse', 'HEAD']) || 'unknown';
  const shortCommit = runGit(['rev-parse', '--short', 'HEAD']) || 'unknown';
  const branch = runGit(['rev-parse', '--abbrev-ref', 'HEAD']) || 'unknown';
  const dirty = Boolean(runGit(['status', '--porcelain', '--untracked-files=no']));
  return { commit, shortCommit, branch, dirty };
}

export function readPackageMeta() {
  const pkg = JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT, 'package.json'), 'utf8'));
  return pkg;
}

export function isProductionRoot(deployRoot) {
  const resolved = path.resolve(deployRoot);
  return resolved === DEFAULT_DEPLOY_ROOT || isSubPath(resolved, DEFAULT_DEPLOY_ROOT);
}

/**
 * Parse CLI arguments while cleanly ignoring standalone `--` separator forwarded by pnpm.
 */
export function parseCliArgs(argv) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === '--') continue;
    if (token.startsWith('--')) {
      const eqIdx = token.indexOf('=');
      if (eqIdx !== -1) {
        flags[token.slice(2, eqIdx)] = token.slice(eqIdx + 1);
      } else {
        const key = token.slice(2);
        const next = argv[i + 1];
        if (next !== undefined && next !== '--' && !next.startsWith('--')) {
          flags[key] = next;
          i++;
        } else {
          flags[key] = true;
        }
      }
    } else {
      positional.push(token);
    }
  }
  return { positional, flags };
}

export async function confirmAction({ isProd, actionLabel, expectedToken, flags }) {
  if (flags['dry-run']) {
    return { confirmed: false, dryRun: true };
  }

  if (isProd) {
    if (!flags['confirm-prod']) {
      throw new Error(
        `安全拦截：目标路径属于生产环境 (${DEFAULT_DEPLOY_ROOT})。\n` +
          `默认拒绝未经确认的生产变更！请先使用 --dry-run 预览，确认无误后显式附加 --confirm-prod 参数。`,
      );
    }
    if (flags.yes && process.env.QB_ALLOW_PROD_NON_INTERACTIVE === '1') {
      return { confirmed: true, dryRun: false };
    }
    if (!process.stdin.isTTY) {
      throw new Error(
        '安全拦截：非交互终端下拒绝直接修改生产环境。请在交互终端运行并确认，或显式确认授权后重试。',
      );
    }
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    try {
      const answer = (
        await rl.question(
          `\n[生产变更二次确认] 即将执行：${actionLabel}\n请输入 "${expectedToken}" 确认继续（其他任意输入取消）: `,
        )
      ).trim();
      if (answer !== expectedToken) {
        throw new Error('已取消生产变更（输入与确认口令不匹配）。');
      }
      return { confirmed: true, dryRun: false };
    } finally {
      rl.close();
    }
  }

  // Non-production target (e.g., temporary simulation root)
  if (flags.yes) {
    return { confirmed: true, dryRun: false };
  }
  if (!process.stdin.isTTY) {
    throw new Error(
      `默认拒绝未经确认的变更：请附加 --dry-run 预览，或在确认后附加 --yes 执行 (${actionLabel})。`,
    );
  }
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = (
      await rl.question(`\n[确认] 即将执行：${actionLabel}\n继续请输入 y/yes: `)
    )
      .trim()
      .toLowerCase();
    if (answer !== 'y' && answer !== 'yes') {
      throw new Error('已取消操作。');
    }
    return { confirmed: true, dryRun: false };
  } finally {
    rl.close();
  }
}
