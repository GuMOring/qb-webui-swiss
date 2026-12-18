#!/usr/bin/env node
/**
 * Isolated qBittorrent test instance manager (on-demand only, never touches prod 9090 or /opt/qb-webui).
 *
 * Commands:
 *   node scripts/test-qb.mjs start [--port 19091] [--runtime-dir <dir>] [--webui-root <dir>]
 *   node scripts/test-qb.mjs stop [--runtime-dir <dir>]
 *   node scripts/test-qb.mjs clean [--runtime-dir <dir>]
 *   node scripts/test-qb.mjs status [--runtime-dir <dir>]
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import {
  DEFAULT_TEST_PORT,
  DEFAULT_TEST_RUNTIME_DIR,
  PROJECT_ROOT,
  assertAllowedTestPort,
  assertAllowedTestUrl,
  assertSafeDeletePath,
  assertSafeTestRuntimeDir,
  formatBeijingTime,
  parseCliArgs,
} from './lib/common.mjs';

const QBT_BIN = '/usr/bin/qbittorrent-nox';
const MARKER_FILENAME = '.qb-test-runtime-marker';
const PID_FILENAME = 'instance.pid.json';

function readProcCmdline(pid) {
  try {
    const raw = fs.readFileSync(`/proc/${pid}/cmdline`);
    return raw.toString('utf8').split('\0').filter(Boolean);
  } catch {
    return null;
  }
}

function readProcUid(pid) {
  try {
    const status = fs.readFileSync(`/proc/${pid}/status`, 'utf8');
    const match = /^Uid:\s+(\d+)/m.exec(status);
    return match ? Number(match[1]) : null;
  } catch {
    return null;
  }
}

function readProcState(pid) {
  try {
    const status = fs.readFileSync(`/proc/${pid}/status`, 'utf8');
    const match = /^State:\s+(\S)/m.exec(status);
    return match ? match[1] : null;
  } catch {
    return null;
  }
}

function isVerifiedIsolatedProcess(pid, expectedProfileDir) {
  if (!Number.isInteger(pid) || pid <= 1) return false;
  const state = readProcState(pid);
  if (!state || state === 'Z' || state === 'X') return false;
  const uid = readProcUid(pid);
  if (uid === null || uid !== process.getuid()) return false;
  const cmdline = readProcCmdline(pid);
  if (!cmdline || cmdline.length === 0) return false;
  const binOk = cmdline[0].endsWith('qbittorrent-nox');
  const expectedFlag = `--profile=${path.resolve(expectedProfileDir)}`;
  const profileOk = cmdline.includes(expectedFlag);
  return binOk && profileOk;
}

function isPortListening(port) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host: '127.0.0.1', port });
    const done = (result) => {
      socket.removeAllListeners();
      socket.destroy();
      resolve(result);
    };
    socket.setTimeout(500);
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
    socket.once('timeout', () => done(false));
  });
}

function writeIsolatedConfig({ profileDir, downloadsDir, port, webuiRoot }) {
  const cfgDir = path.join(profileDir, 'qBittorrent', 'config');
  fs.mkdirSync(cfgDir, { recursive: true, mode: 0o755 });
  const confPath = path.join(cfgDir, 'qBittorrent.conf');

  const altUiLines = webuiRoot
    ? `WebUI\\AlternativeUIEnabled=true\nWebUI\\RootFolder=${path.resolve(webuiRoot)}\n`
    : `WebUI\\AlternativeUIEnabled=false\nWebUI\\RootFolder=\n`;

  // Generate an ephemeral non-recoverable PBKDF2 hash in memory so qBittorrent never prints
  // a temporary plaintext password to stdout/logs (loopback access uses LocalHostAuth=false).
  const salt = crypto.randomBytes(16);
  const ephemeralSecret = crypto.randomBytes(24);
  const derived = crypto.pbkdf2Sync(ephemeralSecret, salt, 100000, 64, 'sha512');
  const pbkdf2Value = `@ByteArray(${salt.toString('base64')}:${derived.toString('base64')})`;

  const conf = `[BitTorrent]
Session\\DHTEnabled=false
Session\\LSDEnabled=false
Session\\PeXEnabled=false
Session\\Port=0
Session\\UPnPEnabled=false
Session\\QueueingSystemEnabled=false
Session\\DefaultSavePath=${path.resolve(downloadsDir)}

[LegalNotice]
Accepted=true

[Network]
PortForwardingEnabled=false

[Preferences]
WebUI\\Address=127.0.0.1
WebUI\\Port=${port}
WebUI\\LocalHostAuth=false
WebUI\\AuthSubnetWhitelistEnabled=true
WebUI\\AuthSubnetWhitelist=127.0.0.1/32
WebUI\\Password_PBKDF2="${pbkdf2Value}"
WebUI\\CSRFProtection=true
WebUI\\ClickjackingProtection=true
${altUiLines}`;

  fs.writeFileSync(confPath, conf, { mode: 0o600 });
  return confPath;
}

async function waitUntilHealthy(baseUrl, timeoutMs = 12000) {
  const safeBase = assertAllowedTestUrl(baseUrl);
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${safeBase}/api/v2/app/version`);
      if (res.ok) {
        const version = (await res.text()).trim();
        return version;
      }
    } catch {
      // retry until ready
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`隔离测试 qBittorrent 实例启动超时 (${safeBase})`);
}

async function waitProcessExit(pid, timeoutMs = 8000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const state = readProcState(pid);
    if (!state || state === 'Z' || state === 'X') {
      return true;
    }
    try {
      process.kill(pid, 0);
    } catch {
      return true;
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  return false;
}

function getRuntimePaths(runtimeDir) {
  const root = assertSafeTestRuntimeDir(runtimeDir);
  return {
    root,
    markerPath: path.join(root, MARKER_FILENAME),
    pidPath: path.join(root, PID_FILENAME),
    profileDir: path.join(root, 'profile'),
    downloadsDir: path.join(root, 'downloads'),
    logsDir: path.join(root, 'logs'),
    logFile: path.join(root, 'logs', 'qbittorrent-test.log'),
  };
}

function readPidRecord(pidPath) {
  if (!fs.existsSync(pidPath)) return null;
  try {
    return JSON.parse(fs.readFileSync(pidPath, 'utf8'));
  } catch {
    return null;
  }
}

export async function startTestInstance(opts = {}) {
  if (!fs.existsSync(QBT_BIN)) {
    throw new Error(`未找到 ${QBT_BIN}，无法启动隔离测试实例。`);
  }

  const runtimeDir = opts.runtimeDir || process.env.QB_TEST_RUNTIME_DIR || DEFAULT_TEST_RUNTIME_DIR;
  const port = assertAllowedTestPort(opts.port || process.env.QB_TEST_PORT || DEFAULT_TEST_PORT);
  const webuiRoot = opts.webuiRoot || null;
  const paths = getRuntimePaths(runtimeDir);
  const baseUrl = assertAllowedTestUrl(`http://127.0.0.1:${port}`);

  const existing = readPidRecord(paths.pidPath);
  if (existing && isVerifiedIsolatedProcess(existing.pid, paths.profileDir)) {
    const version = await waitUntilHealthy(`http://127.0.0.1:${existing.port}`, 3000).catch(() => 'running');
    console.log(
      `[test:qb] 隔离测试实例已在运行: PID=${existing.pid}, URL=http://127.0.0.1:${existing.port}, Version=${version}`,
    );
    return { alreadyRunning: true, pid: existing.pid, port: existing.port, baseUrl: `http://127.0.0.1:${existing.port}` };
  }

  if (await isPortListening(port)) {
    throw new Error(
      `[test:qb] 端口 127.0.0.1:${port} 已被其他进程占用（非当前受管隔离实例），拒绝启动以避免冲突。`,
    );
  }

  fs.mkdirSync(paths.root, { recursive: true, mode: 0o755 });
  fs.mkdirSync(paths.profileDir, { recursive: true, mode: 0o755 });
  fs.mkdirSync(paths.downloadsDir, { recursive: true, mode: 0o755 });
  fs.mkdirSync(paths.logsDir, { recursive: true, mode: 0o755 });

  fs.writeFileSync(
    paths.markerPath,
    JSON.stringify(
      {
        kind: 'qb-webui-isolated-test',
        projectRoot: PROJECT_ROOT,
        runtimeDir: paths.root,
        port,
        createdAtCst: formatBeijingTime(),
      },
      null,
      2,
    ) + '\n',
    { mode: 0o644 },
  );

  // Preserve existing isolated test config if present unless webuiRoot was explicitly provided or missing
  const confPath = path.join(paths.profileDir, 'qBittorrent', 'config', 'qBittorrent.conf');
  if (!fs.existsSync(confPath) || webuiRoot !== null || opts.resetConfig) {
    writeIsolatedConfig({
      profileDir: paths.profileDir,
      downloadsDir: paths.downloadsDir,
      port,
      webuiRoot,
    });
  }

  const logFd = fs.openSync(paths.logFile, 'a', 0o644);
  const child = spawn(QBT_BIN, [`--profile=${paths.profileDir}`], {
    detached: true,
    stdio: ['ignore', logFd, logFd],
  });
  child.unref();
  fs.closeSync(logFd);

  if (!child.pid) {
    throw new Error('[test:qb] 无法获取隔离测试实例 PID');
  }

  const record = {
    pid: child.pid,
    port,
    profileDir: paths.profileDir,
    downloadsDir: paths.downloadsDir,
    logFile: paths.logFile,
    uid: process.getuid(),
    startedAtCst: formatBeijingTime(),
  };
  fs.writeFileSync(paths.pidPath, JSON.stringify(record, null, 2) + '\n', { mode: 0o644 });

  try {
    const version = await waitUntilHealthy(baseUrl, 12000);
    console.log(`[test:qb] 隔离测试实例已启动:`);
    console.log(`  - 地址: ${baseUrl} (仅 127.0.0.1 回环，严禁触碰 9090)`);
    console.log(`  - 版本: qBittorrent ${version}`);
    console.log(`  - PID:  ${child.pid}`);
    console.log(`  - 配置: DHT=关, PeX=关, LSD=关, UPnP/NAT-PMP=关`);
    console.log(`  - 目录: ${paths.root}`);
    console.log(`  - 日志: ${paths.logFile}`);
    return { alreadyRunning: false, pid: child.pid, port, baseUrl, version, runtimeDir: paths.root };
  } catch (err) {
    // Cleanup failed startup cleanly
    if (isVerifiedIsolatedProcess(child.pid, paths.profileDir)) {
      try {
        process.kill(child.pid, 'SIGTERM');
      } catch {
        // ignore
      }
    }
    try {
      fs.unlinkSync(paths.pidPath);
    } catch {
      // ignore
    }
    throw err;
  }
}

export async function stopTestInstance(opts = {}) {
  const runtimeDir = opts.runtimeDir || process.env.QB_TEST_RUNTIME_DIR || DEFAULT_TEST_RUNTIME_DIR;
  const paths = getRuntimePaths(runtimeDir);
  const record = readPidRecord(paths.pidPath);

  if (!record) {
    console.log(`[test:qb] 未检测到受管隔离测试实例 PID 记录 (${paths.pidPath})，无需停止。`);
    return { stopped: false, reason: 'no_pid_record' };
  }

  const { pid } = record;
  if (!isVerifiedIsolatedProcess(pid, paths.profileDir)) {
    console.log(
      `[test:qb] PID=${pid} 已不存在或不属于当前隔离测试目录（${paths.profileDir}），已清理失效 PID 记录（未发送任何 kill 信号）。`,
    );
    try {
      fs.unlinkSync(paths.pidPath);
    } catch {
      // ignore
    }
    return { stopped: false, reason: 'not_running_or_mismatch' };
  }

  console.log(`[test:qb] 已校验进程归属 (PID=${pid}, UID=${process.getuid()}, profile=${paths.profileDir})，正在优雅停止...`);
  process.kill(pid, 'SIGTERM');
  let exited = await waitProcessExit(pid, 8000);
  if (!exited && isVerifiedIsolatedProcess(pid, paths.profileDir)) {
    console.log(`[test:qb] PID=${pid} 优雅停止超时，发送 SIGKILL...`);
    process.kill(pid, 'SIGKILL');
    exited = await waitProcessExit(pid, 3000);
  }
  if (!exited) {
    throw new Error(`[test:qb] 无法停止隔离测试实例 PID=${pid}`);
  }
  try {
    fs.unlinkSync(paths.pidPath);
  } catch {
    // ignore
  }
  console.log(`[test:qb] 隔离测试实例 (PID=${pid}) 已安全停止。`);
  return { stopped: true, pid };
}

export async function cleanTestInstance(opts = {}) {
  const runtimeDir = opts.runtimeDir || process.env.QB_TEST_RUNTIME_DIR || DEFAULT_TEST_RUNTIME_DIR;
  const paths = getRuntimePaths(runtimeDir);

  if (!fs.existsSync(paths.root)) {
    console.log(`[test:qb] 隔离测试目录不存在，无需清理: ${paths.root}`);
    return { cleaned: false };
  }

  await stopTestInstance({ runtimeDir: paths.root });

  // Double-verify ownership marker before deletion
  const safeRoot = assertSafeDeletePath(paths.root, [PROJECT_ROOT, '/tmp'], MARKER_FILENAME);
  const marker = JSON.parse(fs.readFileSync(path.join(safeRoot, MARKER_FILENAME), 'utf8'));
  if (marker.kind !== 'qb-webui-isolated-test' || marker.projectRoot !== PROJECT_ROOT) {
    throw new Error(`安全拦截：标识文件内容不匹配，拒绝删除 "${safeRoot}"`);
  }

  fs.rmSync(safeRoot, { recursive: true, force: true });
  console.log(`[test:qb] 已安全清理隔离测试目录: ${safeRoot}`);
  return { cleaned: true, path: safeRoot };
}

export async function statusTestInstance(opts = {}) {
  const runtimeDir = opts.runtimeDir || process.env.QB_TEST_RUNTIME_DIR || DEFAULT_TEST_RUNTIME_DIR;
  const paths = getRuntimePaths(runtimeDir);
  const record = readPidRecord(paths.pidPath);
  if (!record || !isVerifiedIsolatedProcess(record.pid, paths.profileDir)) {
    console.log(`[test:qb] 状态: 未运行 (目录: ${paths.root})`);
    return { running: false };
  }
  const baseUrl = `http://127.0.0.1:${record.port}`;
  let version = 'unknown';
  try {
    const r = await fetch(`${baseUrl}/api/v2/app/version`);
    if (r.ok) version = (await r.text()).trim();
  } catch {
    version = 'unreachable';
  }
  console.log(`[test:qb] 状态: 运行中 | PID=${record.pid} | URL=${baseUrl} | Version=${version} | 启动=${record.startedAtCst}`);
  return { running: true, pid: record.pid, port: record.port, baseUrl, version };
}

async function main() {
  const { positional, flags } = parseCliArgs(process.argv.slice(2));
  const cmd = positional[0] || 'status';
  const opts = {
    port: flags.port,
    runtimeDir: flags['runtime-dir'],
    webuiRoot: flags['webui-root'] || null,
    resetConfig: Boolean(flags['reset-config']),
  };

  if (cmd === 'start') {
    await startTestInstance(opts);
  } else if (cmd === 'stop') {
    await stopTestInstance(opts);
  } else if (cmd === 'clean') {
    await cleanTestInstance(opts);
  } else if (cmd === 'status') {
    await statusTestInstance(opts);
  } else {
    console.error(`未知子命令: ${cmd}。用法: start | stop | clean | status`);
    process.exit(1);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
