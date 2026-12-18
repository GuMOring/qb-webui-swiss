#!/usr/bin/env node
/**
 * Lightweight versioned release, deploy, rollback, list, and prune manager.
 *
 * Verified qBittorrent v5.0.4 layout at <DEPLOY_ROOT> (default /opt/qb-webui):
 *   <DEPLOY_ROOT>/
 *   ├── public  -> releases/<ver>/public    (POSIX atomic symlink served by qBittorrent RootFolder=<DEPLOY_ROOT>)
 *   ├── current -> releases/<ver>           (human/script pointer to active release root)
 *   ├── releases/
 *   │   └── <ver>/
 *   │       ├── public/                     (100% real files, 0 symlinks, 0755/0644, includes version.json)
 *   │       ├── release.json                (version, gitCommit, buildTimeCst, sha256, buildEnv, notes)
 *   │       └── SHA256SUMS                  (sorted per-file sha256 checksums)
 *   ├── backups/
 *   │   └── initial-<ts>/                   (protected backup of legacy pre-versioned public/)
 *   └── state/
 *       ├── current.json                    (currentVersion, previousVersion, lastSwitchMtimeMs, history)
 *       └── deploy.log                      (append-only audit log, zero secrets)
 *
 * Commands:
 *   prepare  [version] [--notes "..."] [--staging-dir <dir>]
 *   deploy   <version> [--root <dir>] [--health-url <url>] [--dry-run] [--confirm-prod] [--yes]
 *   rollback [version] [--root <dir>] [--health-url <url>] [--dry-run] [--confirm-prod] [--yes]
 *   list               [--root <dir>] [--staging-dir <dir>]
 *   prune              [--root <dir>] [--keep 5] [--dry-run] [--confirm-prod] [--yes]
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  DEFAULT_DEPLOY_ROOT,
  DEFAULT_KEEP_RELEASES,
  DEFAULT_STAGING_DIR,
  DIST_PUBLIC_DIR,
  PROJECT_ROOT,
  assertSafeDeletePath,
  assertValidVersion,
  atomicSymlinkSwap,
  bumpDirectoryMtimeMonotonic,
  computeDirectoryChecksums,
  confirmAction,
  copyTreeStrict,
  formatBeijingTime,
  formatTimestampSlug,
  httpGetNoKeepAlive,
  isProductionRoot,
  mkdirpStrict,
  normalizePermissionsRecursive,
  parseCliArgs,
  readGitMeta,
  readPackageMeta,
  verifyDirectoryChecksums,
  verifyNoSymlinksAndStrictPerms,
} from './lib/common.mjs';
import {
  checkBundleHygiene,
  checkPermissionsAndSymlinks,
  checkStaticAssetIntegrity,
  runAllReleaseChecks,
} from './release-check.mjs';

// Guard against restrictive umask (e.g., root umask 0077 under sudo) so service user `admin`
// can always traverse release/backup/state directories (0755) and read static assets (0644).
process.umask(0o022);

function getDeployPaths(deployRoot) {
  const root = path.resolve(deployRoot);
  return {
    root,
    publicLink: path.join(root, 'public'),
    currentLink: path.join(root, 'current'),
    releasesDir: path.join(root, 'releases'),
    backupsDir: path.join(root, 'backups'),
    stateDir: path.join(root, 'state'),
    stateFile: path.join(root, 'state', 'current.json'),
    logFile: path.join(root, 'state', 'deploy.log'),
  };
}

function readState(stateFile) {
  if (!fs.existsSync(stateFile)) {
    return {
      currentVersion: null,
      previousVersion: null,
      initialBackupName: null,
      lastSwitchMtimeMs: 0,
      updatedAtCst: null,
      history: [],
    };
  }
  return JSON.parse(fs.readFileSync(stateFile, 'utf8'));
}

function writeStateAtomic(stateFile, state) {
  mkdirpStrict(path.dirname(stateFile), 0o755);
  const tmp = `${stateFile}.tmp.${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2) + '\n', { mode: 0o644 });
  fs.chmodSync(tmp, 0o644);
  fs.renameSync(tmp, stateFile);
}

function appendAuditLog(logFile, action, details) {
  mkdirpStrict(path.dirname(logFile), 0o755);
  const line = `[${formatBeijingTime()}] ${action} ${details}\n`;
  fs.appendFileSync(logFile, line, { mode: 0o644 });
  fs.chmodSync(logFile, 0o644);
}

function readReleaseMeta(releaseDir) {
  const metaPath = path.join(releaseDir, 'release.json');
  if (!fs.existsSync(metaPath)) return null;
  try {
    return JSON.parse(fs.readFileSync(metaPath, 'utf8'));
  } catch {
    return null;
  }
}

function verifyStagedOrDeployedRelease(releaseDir, expectedVersion) {
  const pubDir = path.join(releaseDir, 'public');
  const sumsPath = path.join(releaseDir, 'SHA256SUMS');
  const meta = readReleaseMeta(releaseDir);

  if (!meta) {
    throw new Error(`版本目录缺少有效 release.json: ${releaseDir}`);
  }
  if (expectedVersion && meta.version !== expectedVersion) {
    throw new Error(`版本号不匹配: 预期 ${expectedVersion}，release.json 记录为 ${meta.version}`);
  }
  const permCheck = verifyNoSymlinksAndStrictPerms(pubDir);
  if (!permCheck.ok) {
    throw new Error(`版本权限/软链接校验失败:\n  - ${permCheck.errors.join('\n  - ')}`);
  }
  const sumCheck = verifyDirectoryChecksums(pubDir, sumsPath);
  if (!sumCheck.ok) {
    throw new Error(`版本 SHA256 校验失败:\n  - ${sumCheck.errors.join('\n  - ')}`);
  }
  checkBundleHygiene(pubDir);
  checkStaticAssetIntegrity(pubDir);
  return meta;
}

/**
 * Post-switch health verification:
 *   1. Symlink target & release integrity verification
 *   2. Optional live HTTP verification (strongly recommended / used in simulation & prod health URL)
 */
async function runPostSwitchHealthCheck({
  deployPaths,
  expectedVersion,
  expectedCommit,
  healthUrl,
  simulateFailure = false,
}) {
  if (simulateFailure) {
    throw new Error('模拟发布后健康检查失败 (--simulate-health-fail)');
  }

  // 1. Filesystem & symlink verification
  if (!fs.existsSync(deployPaths.publicLink)) {
    throw new Error(`健康检查失败: ${deployPaths.publicLink} 不存在`);
  }
  const realPublic = fs.realpathSync(deployPaths.publicLink);
  const expectedPublic = fs.realpathSync(path.join(deployPaths.releasesDir, expectedVersion, 'public'));
  if (realPublic !== expectedPublic) {
    throw new Error(`健康检查失败: public 指向 ${realPublic}，预期 ${expectedPublic}`);
  }

  const sumsPath = path.join(deployPaths.releasesDir, expectedVersion, 'SHA256SUMS');
  const sumRes = verifyDirectoryChecksums(expectedPublic, sumsPath);
  if (!sumRes.ok) {
    throw new Error(`健康检查失败: SHA256 校验异常 (${sumRes.errors.join('; ')})`);
  }

  // 2. Live HTTP verification when healthUrl is configured
  if (!healthUrl) {
    console.log('[health] 文件系统、符号链接与 SHA256 校验通过（未指定 --health-url，跳过 HTTP 探测）。');
    return { httpChecked: false };
  }

  const base = healthUrl.replace(/\/+$/, '');
  const fetchChecked = async (subpath, label) => {
    const res = await httpGetNoKeepAlive(`${base}${subpath}`, 8000);
    if (res.status < 200 || res.status >= 300) {
      throw new Error(`HTTP 健康检查失败 [${label}] ${subpath} -> HTTP ${res.status}`);
    }
    return res;
  };

  // Check index.html
  const idxRes = await fetchChecked('/', 'index.html');
  const html = idxRes.text();
  if (!html.includes('id="root"') && !html.includes("id='root'")) {
    throw new Error('HTTP 健康检查失败: index.html 缺少 #root 挂载节点');
  }

  // Check version.json matches exact expected version & commit (proves qBittorrent cache invalidated!)
  const verRes = await fetchChecked('/version.json', 'version.json');
  const verJson = verRes.json();
  if (verJson.version !== expectedVersion) {
    throw new Error(
      `HTTP 健康检查失败: 线上返回版本 "${verJson.version}" 与目标 "${expectedVersion}" 不一致（可能命中缓存）`,
    );
  }
  if (expectedCommit && verJson.commit && verJson.commit !== expectedCommit) {
    throw new Error(
      `HTTP 健康检查失败: 线上返回 Commit "${verJson.commit}" 与预期 "${expectedCommit}" 不一致`,
    );
  }

  // Check core static resources referenced by index.html
  await fetchChecked('/theme-init.js', 'theme-init.js');
  await fetchChecked('/favicon.svg', 'favicon.svg');

  const refRegex = /(?:src|href)=["'](\.\/assets\/[^"']+)["']/g;
  const assetRefs = [];
  let m;
  while ((m = refRegex.exec(html)) !== null) {
    assetRefs.push(m[1].replace(/^\./, ''));
  }
  if (assetRefs.length < 2) {
    throw new Error(`HTTP 健康检查失败: index.html 中引用的打包资源异常 (${assetRefs.join(', ')})`);
  }
  for (const ref of assetRefs) {
    const aRes = await fetchChecked(ref, `asset ${ref}`);
    if (aRes.buffer.byteLength === 0) {
      throw new Error(`HTTP 健康检查失败: 静态资源为空 ${ref}`);
    }
  }

  console.log(
    `[health] ✅ HTTP 健康检查通过 (${base}): version=${verJson.version}, assets=${assetRefs.length} 项全部 200 OK`,
  );
  return { httpChecked: true, version: verJson.version, assetsChecked: assetRefs.length };
}

/**
 * Switch active `public` & `current` pointers atomically (with monotonic mtime bump for qBittorrent v5.0.4).
 * Handles first-time migration from legacy real `public/` directory cleanly without touching qBittorrent.conf.
 */
function performAtomicSwitch(deployPaths, targetVersion, state) {
  const targetReleaseDir = path.join(deployPaths.releasesDir, targetVersion);
  const targetPublicDir = path.join(targetReleaseDir, 'public');
  if (!fs.existsSync(targetPublicDir)) {
    throw new Error(`目标版本目录不存在: ${targetPublicDir}`);
  }

  // Monotonically bump mtime so qBittorrent v5.0.4 invalidates in-memory file cache immediately without restart
  const nextMtimeMs = bumpDirectoryMtimeMonotonic(targetPublicDir, state.lastSwitchMtimeMs || 0);

  const relPublicTarget = path.posix.join('releases', targetVersion, 'public');
  const relCurrentTarget = path.posix.join('releases', targetVersion);

  // Detect first-time migration where <DEPLOY_ROOT>/public is still a legacy real directory
  let initialBackupName = state.initialBackupName || null;
  if (fs.existsSync(deployPaths.publicLink)) {
    const st = fs.lstatSync(deployPaths.publicLink);
    if (!st.isSymbolicLink() && st.isDirectory()) {
      mkdirpStrict(deployPaths.backupsDir, 0o755);
      const backupSlug = `initial-${formatTimestampSlug()}`;
      const backupDir = path.join(deployPaths.backupsDir, backupSlug);
      mkdirpStrict(backupDir, 0o755);
      const backupPublic = path.join(backupDir, 'public');

      // Stage new symlink right next to public so swap window is minimal (<1ms)
      const tmpPubLink = path.join(deployPaths.root, `.public.migrate.${process.pid}`);
      fs.symlinkSync(relPublicTarget, tmpPubLink);
      fs.renameSync(deployPaths.publicLink, backupPublic);
      fs.renameSync(tmpPubLink, deployPaths.publicLink);

      const backupMetaPath = path.join(backupDir, 'backup.json');
      fs.writeFileSync(
        backupMetaPath,
        JSON.stringify(
          {
            kind: 'initial-legacy-backup',
            createdAtCst: formatBeijingTime(),
            originalPath: deployPaths.publicLink,
            protected: true,
          },
          null,
          2,
        ) + '\n',
        { mode: 0o644 },
      );
      fs.chmodSync(backupMetaPath, 0o644);
      initialBackupName = backupSlug;
      console.log(`[deploy] 已将原非版本化 public/ 备份至: ${backupDir}`);
    } else {
      atomicSymlinkSwap(deployPaths.publicLink, relPublicTarget);
    }
  } else {
    atomicSymlinkSwap(deployPaths.publicLink, relPublicTarget);
  }

  atomicSymlinkSwap(deployPaths.currentLink, relCurrentTarget);
  return { nextMtimeMs, initialBackupName };
}

async function cmdPrepare(positional, flags) {
  const pkg = readPackageMeta();
  const rawVer = positional[0] || flags.version || `v${pkg.version}`;
  const version = assertValidVersion(rawVer);
  const notes = typeof flags.notes === 'string' && flags.notes.trim() ? flags.notes.trim() : '例行构建发布';
  const stagingRoot = path.resolve(flags['staging-dir'] || DEFAULT_STAGING_DIR);
  const stageDir = path.join(stagingRoot, version);

  if (fs.existsSync(stageDir)) {
    throw new Error(
      `待发布版本 "${version}" 已存在于暂存目录 (${stageDir})，禁止重复覆盖！请使用新版本号。`,
    );
  }

  // Run mandatory pre-release checks unless explicitly bypassed in controlled test
  runAllReleaseChecks({ skipTests: Boolean(flags['skip-tests']) });

  const git = readGitMeta();
  const buildTimeDate = new Date();
  const buildTimeCst = formatBeijingTime(buildTimeDate);
  const buildTimeIso = buildTimeDate.toISOString();

  mkdirpStrict(stageDir, 0o755);
  const stagePublicDir = path.join(stageDir, 'public');

  try {
    copyTreeStrict(DIST_PUBLIC_DIR, stagePublicDir);

    // Stamp lightweight public/version.json for zero-secret live HTTP health verification
    fs.writeFileSync(
      path.join(stagePublicDir, 'version.json'),
      JSON.stringify(
        {
          version,
          commit: git.shortCommit,
          buildTimeCst,
        },
        null,
        2,
      ) + '\n',
      { mode: 0o644 },
    );

    normalizePermissionsRecursive(stagePublicDir);
    const checksums = computeDirectoryChecksums(stagePublicDir);
    fs.writeFileSync(path.join(stageDir, 'SHA256SUMS'), checksums.sumsText, { mode: 0o644 });

    const releaseMeta = {
      version,
      gitCommit: git.commit,
      gitShortCommit: git.shortCommit,
      gitBranch: git.branch,
      gitDirty: git.dirty,
      buildTimeCst,
      buildTimeIso,
      manifestSha256: checksums.manifestSha256,
      fileCount: checksums.fileCount,
      totalBytes: checksums.totalBytes,
      buildEnv: {
        node: process.version,
        packageManager: pkg.packageManager || 'pnpm',
        platform: `${os.platform()}/${os.arch()}`,
        vite: pkg.devDependencies?.vite || 'unknown',
        typescript: pkg.devDependencies?.typescript || 'unknown',
        react: pkg.dependencies?.react || 'unknown',
        zustand: pkg.dependencies?.zustand || 'unknown',
      },
      releaseChecksPassed: !flags['skip-tests'],
      notes,
    };

    fs.writeFileSync(
      path.join(stageDir, 'release.json'),
      JSON.stringify(releaseMeta, null, 2) + '\n',
      { mode: 0o644 },
    );

    // Self-verify staged release
    verifyStagedOrDeployedRelease(stageDir, version);

    console.log('\n[release:prepare] ✅ 待发布版本已生成:');
    console.log(`  - 版本号:   ${version}`);
    console.log(`  - Git提交:  ${git.shortCommit} (${git.branch}${git.dirty ? ', dirty' : ''})`);
    console.log(`  - 构建时间: ${buildTimeCst}`);
    console.log(`  - SHA256:   ${checksums.manifestSha256}`);
    console.log(`  - 文件数量: ${checksums.fileCount} (${(checksums.totalBytes / (1024 * 1024)).toFixed(2)} MiB)`);
    console.log(`  - 暂存路径: ${stageDir}`);
    console.log(`  - 更新说明: ${notes}`);
  } catch (err) {
    fs.rmSync(stageDir, { recursive: true, force: true });
    throw err;
  }
}

async function cmdDeploy(positional, flags) {
  const rawVer = positional[0] || flags.version;
  if (!rawVer) {
    throw new Error('请指定待发布版本号，例如: pnpm run deploy -- v3.1.1');
  }
  const version = assertValidVersion(rawVer);
  const deployRoot = path.resolve(flags.root || process.env.QB_DEPLOY_ROOT || DEFAULT_DEPLOY_ROOT);
  const stagingRoot = path.resolve(flags['staging-dir'] || DEFAULT_STAGING_DIR);
  const stageDir = path.join(stagingRoot, version);
  const deployPaths = getDeployPaths(deployRoot);
  const healthUrl = flags['health-url'] || process.env.QB_HEALTH_URL || null;
  const isProd = isProductionRoot(deployRoot);

  if (!fs.existsSync(stageDir)) {
    throw new Error(
      `未找到待发布暂存版本 "${version}" (${stageDir})。请先执行: pnpm release:prepare -- ${version}`,
    );
  }

  // Verify staged release integrity & hygiene BEFORE touching deployRoot
  const meta = verifyStagedOrDeployedRelease(stageDir, version);
  if (isProd && meta.releaseChecksPassed !== true) {
    throw new Error(
      `安全拦截：暂存版本 "${version}" 未完成全量发布前测试 (releaseChecksPassed=${String(meta.releaseChecksPassed)})，禁止发布至生产环境！`,
    );
  }

  const destReleaseDir = path.join(deployPaths.releasesDir, version);
  if (fs.existsSync(destReleaseDir)) {
    throw new Error(
      `安全拦截：目标版本 "${version}" 已存在于 ${destReleaseDir}，禁止重复覆盖已有版本！`,
    );
  }

  const state = readState(deployPaths.stateFile);
  if (state.currentVersion === version) {
    throw new Error(`安全拦截：版本 "${version}" 已是当前线上版本，禁止覆盖正在使用的版本！`);
  }

  console.log('\n[deploy] 发布计划预览:');
  console.log(`  - 目标环境: ${isProd ? '⚠️  生产环境 (PRODUCTION)' : '隔离/模拟部署目录'}`);
  console.log(`  - 部署根目录: ${deployPaths.root}`);
  console.log(`  - 当前版本: ${state.currentVersion || '(无/首次版本化部署)'}`);
  console.log(`  - 目标版本: ${version} (commit ${meta.gitShortCommit}, SHA256 ${meta.manifestSha256.slice(0, 12)}…)`);
  console.log(`  - 健康检查: ${healthUrl || '仅文件系统/SHA256 校验（未指定 --health-url）'}`);
  console.log(`  - 服务影响: 仅原子切换静态目录，不修改 qBittorrent 配置，不重启服务`);

  const conf = await confirmAction({
    isProd,
    actionLabel: `发布 ${version} 至 ${deployPaths.root}`,
    expectedToken: version,
    flags,
  });
  if (conf.dryRun) {
    console.log('\n[deploy] [DRY-RUN] 预演完成，未对目标目录执行任何写入。');
    return;
  }

  mkdirpStrict(deployPaths.releasesDir, 0o755);
  mkdirpStrict(deployPaths.backupsDir, 0o755);
  mkdirpStrict(deployPaths.stateDir, 0o755);

  // Copy staged version into immutable version directory inside releases/
  const tmpReleaseDir = path.join(deployPaths.releasesDir, `.${version}.staging.${process.pid}`);
  try {
    copyTreeStrict(stageDir, tmpReleaseDir);
    normalizePermissionsRecursive(tmpReleaseDir);
    fs.renameSync(tmpReleaseDir, destReleaseDir);
  } catch (err) {
    fs.rmSync(tmpReleaseDir, { recursive: true, force: true });
    throw err;
  }

  const prevVersion = state.currentVersion;
  const { nextMtimeMs, initialBackupName } = performAtomicSwitch(deployPaths, version, state);

  const nextState = {
    currentVersion: version,
    previousVersion: prevVersion,
    initialBackupName,
    lastSwitchMtimeMs: nextMtimeMs,
    updatedAtCst: formatBeijingTime(),
    history: [
      {
        action: 'deploy',
        from: prevVersion,
        to: version,
        atCst: formatBeijingTime(),
        commit: meta.gitShortCommit,
      },
      ...(Array.isArray(state.history) ? state.history.slice(0, 29) : []),
    ],
  };
  writeStateAtomic(deployPaths.stateFile, nextState);

  // Post-deploy health verification with automatic rollback on failure
  try {
    await runPostSwitchHealthCheck({
      deployPaths,
      expectedVersion: version,
      expectedCommit: meta.gitShortCommit,
      healthUrl,
      simulateFailure: Boolean(flags['simulate-health-fail']),
    });
    appendAuditLog(
      deployPaths.logFile,
      'DEPLOY_OK',
      `from=${prevVersion || 'none'} to=${version} commit=${meta.gitShortCommit} sha256=${meta.manifestSha256.slice(0, 12)}`,
    );
    console.log(`\n[deploy] ✅ 版本 ${version} 发布成功并已通过健康检查！`);
  } catch (healthErr) {
    console.error(
      `\n[deploy] ❌ 健康检查失败: ${healthErr instanceof Error ? healthErr.message : String(healthErr)}`,
    );
    console.error('[deploy] 正在触发自动回滚至上一可用版本...');

    if (prevVersion && fs.existsSync(path.join(deployPaths.releasesDir, prevVersion, 'public'))) {
      const rollbackSwitch = performAtomicSwitch(deployPaths, prevVersion, nextState);
      const restoredState = {
        ...nextState,
        currentVersion: prevVersion,
        previousVersion: state.previousVersion,
        lastSwitchMtimeMs: rollbackSwitch.nextMtimeMs,
        updatedAtCst: formatBeijingTime(),
        history: [
          {
            action: 'auto-rollback',
            from: version,
            to: prevVersion,
            atCst: formatBeijingTime(),
            reason: healthErr instanceof Error ? healthErr.message : String(healthErr),
          },
          ...nextState.history.slice(0, 29),
        ],
      };
      writeStateAtomic(deployPaths.stateFile, restoredState);

      const prevMeta = readReleaseMeta(path.join(deployPaths.releasesDir, prevVersion));
      await runPostSwitchHealthCheck({
        deployPaths,
        expectedVersion: prevVersion,
        expectedCommit: prevMeta?.gitShortCommit,
        healthUrl,
        simulateFailure: false,
      });
      appendAuditLog(
        deployPaths.logFile,
        'DEPLOY_FAILED_AUTO_ROLLBACK_OK',
        `failed=${version} restored=${prevVersion}`,
      );
      console.error(`[deploy] ✅ 已自动回滚恢复至上一可用版本: ${prevVersion}`);
    } else if (initialBackupName) {
      const backupPublic = path.join(deployPaths.backupsDir, initialBackupName, 'public');
      if (fs.existsSync(backupPublic)) {
        const restoreMtime = bumpDirectoryMtimeMonotonic(backupPublic, nextState.lastSwitchMtimeMs);
        atomicSymlinkSwap(
          deployPaths.publicLink,
          path.posix.join('backups', initialBackupName, 'public'),
        );
        try {
          if (fs.lstatSync(deployPaths.currentLink)) fs.unlinkSync(deployPaths.currentLink);
        } catch {
          // ignore
        }
        writeStateAtomic(deployPaths.stateFile, {
          ...nextState,
          currentVersion: null,
          previousVersion: null,
          lastSwitchMtimeMs: restoreMtime,
          updatedAtCst: formatBeijingTime(),
        });
        appendAuditLog(
          deployPaths.logFile,
          'DEPLOY_FAILED_RESTORED_INITIAL_BACKUP',
          `failed=${version} backup=${initialBackupName}`,
        );
        console.error(`[deploy] ✅ 已自动恢复至初始备份: ${initialBackupName}`);
      }
    }

    throw new Error(`发布 ${version} 健康检查失败并已完成自动恢复`);
  }
}

async function cmdRollback(positional, flags) {
  const deployRoot = path.resolve(flags.root || process.env.QB_DEPLOY_ROOT || DEFAULT_DEPLOY_ROOT);
  const deployPaths = getDeployPaths(deployRoot);
  const healthUrl = flags['health-url'] || process.env.QB_HEALTH_URL || null;
  const isProd = isProductionRoot(deployRoot);

  const state = readState(deployPaths.stateFile);
  const rawTarget = positional[0] || flags.version || state.previousVersion;
  if (!rawTarget) {
    throw new Error('无法确定回滚目标版本（无 previousVersion 记录且未显式指定版本号）。请先运行 `pnpm releases` 查看可用历史版本。');
  }
  const targetVersion = assertValidVersion(rawTarget);
  if (state.currentVersion === targetVersion) {
    throw new Error(`目标版本 "${targetVersion}" 已经是当前激活版本，无需回滚。`);
  }

  const targetDir = path.join(deployPaths.releasesDir, targetVersion);
  if (!fs.existsSync(targetDir)) {
    throw new Error(`历史版本 "${targetVersion}" 不存在: ${targetDir}`);
  }

  const meta = verifyStagedOrDeployedRelease(targetDir, targetVersion);

  console.log('\n[rollback] 回滚计划预览:');
  console.log(`  - 目标环境: ${isProd ? '⚠️  生产环境 (PRODUCTION)' : '隔离/模拟部署目录'}`);
  console.log(`  - 部署根目录: ${deployPaths.root}`);
  console.log(`  - 当前版本: ${state.currentVersion || '(未知)'}`);
  console.log(`  - 回滚目标: ${targetVersion} (commit ${meta.gitShortCommit}, 构建于 ${meta.buildTimeCst})`);
  console.log(`  - 缓存策略: 单调递增 mtime + POSIX 原子切换，免重启 qBittorrent`);

  const conf = await confirmAction({
    isProd,
    actionLabel: `回滚 ${deployPaths.root} 从 ${state.currentVersion || 'unknown'} 至 ${targetVersion}`,
    expectedToken: targetVersion,
    flags,
  });
  if (conf.dryRun) {
    console.log('\n[rollback] [DRY-RUN] 预演完成，未执行任何写入。');
    return;
  }

  const prevCurrent = state.currentVersion;
  const { nextMtimeMs } = performAtomicSwitch(deployPaths, targetVersion, state);

  const nextState = {
    ...state,
    currentVersion: targetVersion,
    previousVersion: prevCurrent,
    lastSwitchMtimeMs: nextMtimeMs,
    updatedAtCst: formatBeijingTime(),
    history: [
      {
        action: 'rollback',
        from: prevCurrent,
        to: targetVersion,
        atCst: formatBeijingTime(),
        commit: meta.gitShortCommit,
      },
      ...(Array.isArray(state.history) ? state.history.slice(0, 29) : []),
    ],
  };
  writeStateAtomic(deployPaths.stateFile, nextState);

  await runPostSwitchHealthCheck({
    deployPaths,
    expectedVersion: targetVersion,
    expectedCommit: meta.gitShortCommit,
    healthUrl,
    simulateFailure: false,
  });

  appendAuditLog(
    deployPaths.logFile,
    'ROLLBACK_OK',
    `from=${prevCurrent || 'none'} to=${targetVersion} commit=${meta.gitShortCommit}`,
  );
  console.log(`\n[rollback] ✅ 已成功回滚至 ${targetVersion} 并通过健康检查！`);
}

function cmdList(flags) {
  const deployRoot = path.resolve(flags.root || process.env.QB_DEPLOY_ROOT || DEFAULT_DEPLOY_ROOT);
  const stagingRoot = path.resolve(flags['staging-dir'] || DEFAULT_STAGING_DIR);
  const deployPaths = getDeployPaths(deployRoot);
  const state = readState(deployPaths.stateFile);

  console.log(`=== 部署目录状态: ${deployPaths.root} ===`);
  if (!fs.existsSync(deployPaths.root)) {
    console.log('  (部署目录尚未初始化)');
  } else {
    let activeTarget = '(非软链接/传统目录)';
    if (fs.existsSync(deployPaths.publicLink)) {
      const st = fs.lstatSync(deployPaths.publicLink);
      activeTarget = st.isSymbolicLink() ? fs.readlinkSync(deployPaths.publicLink) : '(传统实体 public/ 目录)';
    }
    console.log(`  当前激活版本: ${state.currentVersion || '(未启用版本化结构)'}`);
    console.log(`  上一回滚目标: ${state.previousVersion || '(无)'}`);
    console.log(`  public 指向:  ${activeTarget}`);
    console.log(`  初始备份:     ${state.initialBackupName || '(无)'}`);

    if (fs.existsSync(deployPaths.releasesDir)) {
      const dirs = fs
        .readdirSync(deployPaths.releasesDir, { withFileTypes: true })
        .filter((d) => d.isDirectory() && !d.name.startsWith('.'))
        .map((d) => {
          const meta = readReleaseMeta(path.join(deployPaths.releasesDir, d.name));
          return { name: d.name, meta };
        })
        .sort((a, b) => (b.meta?.buildTimeIso || '').localeCompare(a.meta?.buildTimeIso || ''));

      console.log(`\n  已发布历史版本 (共 ${dirs.length} 个):`);
      if (dirs.length === 0) {
        console.log('    (空)');
      } else {
        for (const item of dirs) {
          const badges = [];
          if (item.name === state.currentVersion) badges.push('ACTIVE');
          if (item.name === state.previousVersion) badges.push('PREVIOUS');
          const tag = badges.length ? `[${badges.join(',')}]` : '[AVAILABLE]';
          const commit = item.meta?.gitShortCommit || 'unknown';
          const built = item.meta?.buildTimeCst || 'unknown';
          const sha = item.meta?.manifestSha256 ? item.meta.manifestSha256.slice(0, 12) : 'unknown';
          const notes = item.meta?.notes || '';
          console.log(`    - ${item.name.padEnd(12)} ${tag.padEnd(18)} commit=${commit}  built="${built}"  sha256=${sha}  ${notes}`);
        }
      }
    }
  }

  console.log(`\n=== 本地待发布暂存目录: ${stagingRoot} ===`);
  if (!fs.existsSync(stagingRoot)) {
    console.log('  (无待发布版本)');
  } else {
    const staged = fs
      .readdirSync(stagingRoot, { withFileTypes: true })
      .filter((d) => d.isDirectory() && !d.name.startsWith('.'))
      .map((d) => ({ name: d.name, meta: readReleaseMeta(path.join(stagingRoot, d.name)) }))
      .sort((a, b) => (b.meta?.buildTimeIso || '').localeCompare(a.meta?.buildTimeIso || ''));
    if (staged.length === 0) {
      console.log('  (无待发布版本)');
    } else {
      for (const item of staged) {
        console.log(
          `  - ${item.name.padEnd(12)} [STAGED]           commit=${item.meta?.gitShortCommit || 'unknown'}  built="${item.meta?.buildTimeCst || 'unknown'}"  ${item.meta?.notes || ''}`,
        );
      }
    }
  }
}

async function cmdPrune(flags) {
  const deployRoot = path.resolve(flags.root || process.env.QB_DEPLOY_ROOT || DEFAULT_DEPLOY_ROOT);
  const keep = Math.max(1, Number(flags.keep || DEFAULT_KEEP_RELEASES));
  const deployPaths = getDeployPaths(deployRoot);
  const isProd = isProductionRoot(deployRoot);

  if (!fs.existsSync(deployPaths.releasesDir)) {
    console.log(`[prune] 发布目录不存在，无需清理: ${deployPaths.releasesDir}`);
    return;
  }

  const state = readState(deployPaths.stateFile);
  const allReleases = fs
    .readdirSync(deployPaths.releasesDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith('.'))
    .map((d) => {
      const full = path.join(deployPaths.releasesDir, d.name);
      const meta = readReleaseMeta(full);
      const mtime = fs.statSync(full).mtimeMs;
      return { name: d.name, full, sortKey: meta?.buildTimeIso || new Date(mtime).toISOString() };
    })
    .sort((a, b) => b.sortKey.localeCompare(a.sortKey));

  const protectedSet = new Set();
  if (state.currentVersion) protectedSet.add(state.currentVersion);
  if (state.previousVersion) protectedSet.add(state.previousVersion);
  for (const r of allReleases.slice(0, keep)) {
    protectedSet.add(r.name);
  }

  const candidates = allReleases.filter((r) => !protectedSet.has(r.name));
  console.log(`\n[prune] 版本清理计划 (保留最近 ${keep} 个 + 当前版本 + 回滚目标，初始备份 backups/ 永不删除):`);
  console.log(`  - 受保护版本: ${Array.from(protectedSet).join(', ') || '(无)'}`);
  console.log(`  - 待清理版本: ${candidates.map((c) => c.name).join(', ') || '(无)'}`);

  if (candidates.length === 0) {
    console.log('[prune] 无需清理旧版本。');
    return;
  }

  const conf = await confirmAction({
    isProd,
    actionLabel: `清理 ${candidates.length} 个旧版本 (${candidates.map((c) => c.name).join(', ')})`,
    expectedToken: `prune-${candidates.length}`,
    flags,
  });
  if (conf.dryRun) {
    console.log('[prune] [DRY-RUN] 预演完成，未删除任何版本。');
    return;
  }

  for (const item of candidates) {
    const safePath = assertSafeDeletePath(item.full, [deployPaths.releasesDir], 'release.json');
    fs.rmSync(safePath, { recursive: true, force: true });
    console.log(`[prune] 已删除旧版本: ${item.name}`);
  }
  appendAuditLog(
    deployPaths.logFile,
    'PRUNE_OK',
    `removed=${candidates.map((c) => c.name).join(',')} kept=${Array.from(protectedSet).join(',')}`,
  );
}

async function main() {
  const { positional, flags } = parseCliArgs(process.argv.slice(2));
  const cmd = positional[0];
  const rest = positional.slice(1);

  if (cmd === 'prepare') {
    await cmdPrepare(rest, flags);
  } else if (cmd === 'deploy') {
    await cmdDeploy(rest, flags);
  } else if (cmd === 'rollback') {
    await cmdRollback(rest, flags);
  } else if (cmd === 'list') {
    cmdList(flags);
  } else if (cmd === 'prune') {
    await cmdPrune(flags);
  } else {
    console.error('未知命令。支持: prepare | deploy | rollback | list | prune');
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(`\n[release-manager] ❌ ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
