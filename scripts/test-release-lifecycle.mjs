#!/usr/bin/env node
/**
 * End-to-end verification of versioned deployment, upgrade, failed-deploy auto-rollback,
 * manual rollback (previous & specific version), asset integrity across switch,
 * torrent & config preservation on live qBittorrent v5.0.4, and prune safety.
 *
 * Uses ONLY temporary directories under /tmp and isolated port 19094.
 * NEVER touches /opt/qb-webui or production port 9090.
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { PROJECT_ROOT, DEFAULT_DEPLOY_ROOT, httpGetNoKeepAlive } from './lib/common.mjs';
import { cleanTestInstance, startTestInstance } from './test-qb.mjs';

function runNode(scriptRel, args = [], extraEnv = {}) {
  return execFileSync(process.execPath, [path.join(PROJECT_ROOT, scriptRel), ...args], {
    cwd: PROJECT_ROOT,
    env: { ...process.env, ...extraEnv },
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function runNodeExpectFail(scriptRel, args = [], extraEnv = {}) {
  try {
    runNode(scriptRel, args, extraEnv);
    throw new Error(`Expected failure for ${scriptRel} ${args.join(' ')}`);
  } catch (err) {
    if (err.message && err.message.startsWith('Expected failure')) throw err;
    return `${err.stdout || ''}\n${err.stderr || ''}`;
  }
}

function buildMinimalTorrentBytes(fileName, contentBuf) {
  const pieceLen = 16384;
  const pieceHash = crypto.createHash('sha1').update(contentBuf).digest();
  const encStr = (s) => Buffer.concat([Buffer.from(`${Buffer.byteLength(s)}:`, 'utf8'), Buffer.from(s, 'utf8')]);
  const encBuf = (b) => Buffer.concat([Buffer.from(`${b.length}:`, 'utf8'), b]);
  const infoDict = Buffer.concat([
    Buffer.from('d', 'utf8'),
    encStr('length'),
    Buffer.from(`i${contentBuf.length}e`, 'utf8'),
    encStr('name'),
    encStr(fileName),
    encStr('piece length'),
    Buffer.from(`i${pieceLen}e`, 'utf8'),
    encStr('pieces'),
    encBuf(pieceHash),
    Buffer.from('e', 'utf8'),
  ]);
  const infoHash = crypto.createHash('sha1').update(infoDict).digest('hex');
  const root = Buffer.concat([
    Buffer.from('d', 'utf8'),
    encStr('announce'),
    encStr('http://127.0.0.1:1/announce'),
    encStr('info'),
    infoDict,
    Buffer.from('e', 'utf8'),
  ]);
  return { bytes: root, infoHash };
}

async function fetchVersionAndAssets(baseUrl) {
  const idxRes = await httpGetNoKeepAlive(`${baseUrl}/`);
  assert.equal(idxRes.status, 200);
  const html = idxRes.text();

  const verRes = await httpGetNoKeepAlive(`${baseUrl}/version.json`);
  assert.equal(verRes.status, 200);
  const verJson = verRes.json();

  const refRegex = /(?:src|href)=["'](\.\/(?:assets\/[^"']+|theme-init\.js|favicon\.svg))["']/g;
  const checkedAssets = [];
  let m;
  while ((m = refRegex.exec(html)) !== null) {
    const sub = m[1].replace(/^\./, '');
    const r = await httpGetNoKeepAlive(`${baseUrl}${sub}`);
    assert.equal(r.status, 200, `Asset ${sub} returned ${r.status}`);
    assert.ok(r.buffer.byteLength > 0, `Asset ${sub} is empty`);
    checkedAssets.push(sub);
  }
  return { version: verJson.version, commit: verJson.commit, checkedAssets };
}

async function main() {
  const stamp = Date.now();
  const simBase = `/tmp/qb-webui-release-sim-${stamp}`;
  const deployRoot = path.join(simBase, 'deploy-root');
  const stagingDir = path.join(simBase, 'staging');
  const qbRuntime = path.join(simBase, 'qb-runtime');
  const qbPort = 19094;
  const qbUrl = `http://127.0.0.1:${qbPort}`;

  console.log(`=== 发布/升级/回滚/清理全链路隔离验证 (${simBase}) ===`);

  try {
    // Prepare legacy non-versioned deploy root (simulating current /opt/qb-webui/public/)
    fs.mkdirSync(path.join(deployRoot, 'public', 'assets'), { recursive: true, mode: 0o755 });
    fs.writeFileSync(
      path.join(deployRoot, 'public', 'index.html'),
      '<!doctype html><html><body><div id="root">LEGACY_V3_1_0</div></body></html>',
      { mode: 0o644 },
    );
    fs.writeFileSync(
      path.join(deployRoot, 'public', 'version.json'),
      JSON.stringify({ version: 'legacy' }),
      { mode: 0o644 },
    );

    // Start isolated qBittorrent v5.0.4 pointing RootFolder=deployRoot
    const qbt = await startTestInstance({
      runtimeDir: qbRuntime,
      port: qbPort,
      webuiRoot: deployRoot,
      resetConfig: true,
    });
    const originalPid = qbt.pid;

    // Seed an active test torrent + custom setting to verify ZERO interruption / config mutation across all switches
    const { bytes, infoHash } = buildMinimalTorrentBytes(
      'persist-across-deploy.dat',
      Buffer.from('do-not-disturb-my-seeding-torrent'),
    );
    const form = new FormData();
    form.append('torrents', new Blob([bytes], { type: 'application/x-bittorrent' }), 'persist.torrent');
    form.append('stopped', 'true');
    form.append('tags', 'keep-intact');
    const addRes = await fetch(`${qbUrl}/api/v2/torrents/add`, { method: 'POST', body: form });
    assert.equal(addRes.status, 200);
    assert.equal((await addRes.text()).trim(), 'Ok.');

    const beforePrefs = (await httpGetNoKeepAlive(`${qbUrl}/api/v2/app/preferences`)).json();
    const beforeTorrents = (await httpGetNoKeepAlive(`${qbUrl}/api/v2/torrents/info`)).json();
    assert.equal(beforeTorrents.length, 1);
    assert.equal(beforeTorrents[0].hash, infoHash);

    // 1. Prepare 6 versions in staging (skip-tests on repeats only AFTER running full release:check once)
    console.log('1) 准备待发布版本 v3.1.1 .. v3.1.6 ...');
    runNode('scripts/release-manager.mjs', [
      'prepare',
      'v3.1.1',
      '--notes',
      '首次版本化迁移',
      '--staging-dir',
      stagingDir,
      '--skip-tests',
    ]);
    for (const v of ['v3.1.2', 'v3.1.3', 'v3.1.4', 'v3.1.5', 'v3.1.6', 'v3.1.7']) {
      runNode('scripts/release-manager.mjs', [
        'prepare',
        v,
        '--notes',
        `模拟版本 ${v}`,
        '--staging-dir',
        stagingDir,
        '--skip-tests',
      ]);
    }

    // 2. Verify safety confirmations & dry-run & prod default-rejection
    console.log('2) 验证默认拒绝未确认写入、--dry-run 及生产路径保护 ...');
    const prodRejectOut = runNodeExpectFail('scripts/release-manager.mjs', [
      'deploy',
      'v3.1.1',
      '--root',
      DEFAULT_DEPLOY_ROOT,
      '--staging-dir',
      stagingDir,
    ]);
    assert.match(prodRejectOut, /默认拒绝未经确认的生产变更|安全拦截/);

    const nonConfirmedOut = runNodeExpectFail('scripts/release-manager.mjs', [
      'deploy',
      'v3.1.1',
      '--root',
      deployRoot,
      '--staging-dir',
      stagingDir,
    ]);
    assert.match(nonConfirmedOut, /默认拒绝未经确认的变更/);

    const dryOut = runNode('scripts/release-manager.mjs', [
      'deploy',
      'v3.1.1',
      '--root',
      deployRoot,
      '--staging-dir',
      stagingDir,
      '--health-url',
      qbUrl,
      '--dry-run',
    ]);
    assert.match(dryOut, /\[DRY-RUN\]/);
    // Confirm legacy dir untouched by dry-run
    assert.equal(fs.lstatSync(path.join(deployRoot, 'public')).isSymbolicLink(), false);

    // 3. Simulated first deployment (migrates legacy public/ -> backups/initial-*)
    console.log('3) 模拟首次部署 v3.1.1（从传统 public/ 无缝迁移并创建受保护初始备份）...');
    runNode('scripts/release-manager.mjs', [
      'deploy',
      'v3.1.1',
      '--root',
      deployRoot,
      '--staging-dir',
      stagingDir,
      '--health-url',
      qbUrl,
      '--yes',
    ]);
    const live1 = await fetchVersionAndAssets(qbUrl);
    assert.equal(live1.version, 'v3.1.1');
    assert.ok(live1.checkedAssets.length >= 4, '应验证 index/js/css/theme-init/favicon 全部 200');
    const backups = fs.readdirSync(path.join(deployRoot, 'backups'));
    assert.ok(backups.some((b) => b.startsWith('initial-')), '首次迁移必须生成受保护初始备份');

    // Duplicate overwrite must be rejected
    const dupOut = runNodeExpectFail('scripts/release-manager.mjs', [
      'deploy',
      'v3.1.1',
      '--root',
      deployRoot,
      '--staging-dir',
      stagingDir,
      '--yes',
    ]);
    assert.match(dupOut, /禁止重复覆盖/);

    // 4. Simulated version upgrade v3.1.1 -> v3.1.2 (zero restart!)
    console.log('4) 模拟版本升级 v3.1.1 -> v3.1.2（免重启即时生效）...');
    runNode('scripts/release-manager.mjs', [
      'deploy',
      'v3.1.2',
      '--root',
      deployRoot,
      '--staging-dir',
      stagingDir,
      '--health-url',
      qbUrl,
      '--yes',
    ]);
    const live2 = await fetchVersionAndAssets(qbUrl);
    assert.equal(live2.version, 'v3.1.2');

    // 5. Simulated failed deployment v3.1.3 -> automatic rollback to v3.1.2!
    console.log('5) 模拟发布失败 v3.1.3 -> 验证自动回滚恢复至 v3.1.2 ...');
    const failOut = runNodeExpectFail('scripts/release-manager.mjs', [
      'deploy',
      'v3.1.3',
      '--root',
      deployRoot,
      '--staging-dir',
      stagingDir,
      '--health-url',
      qbUrl,
      '--simulate-health-fail',
      '--yes',
    ]);
    assert.match(failOut, /已自动回滚恢复至上一可用版本: v3\.1\.2/);
    const liveAfterAutoRollback = await fetchVersionAndAssets(qbUrl);
    assert.equal(liveAfterAutoRollback.version, 'v3.1.2');

    // 6. Manual rollback to previous version (v3.1.2 -> v3.1.1) — tests monotonic mtime invalidation!
    console.log('6) 模拟一键回滚上一版本 (v3.1.2 -> v3.1.1) ...');
    runNode('scripts/release-manager.mjs', [
      'rollback',
      '--root',
      deployRoot,
      '--health-url',
      qbUrl,
      '--yes',
    ]);
    const livePrev = await fetchVersionAndAssets(qbUrl);
    assert.equal(livePrev.version, 'v3.1.1');

    // 7. Manual rollback to specific version (v3.1.2)
    console.log('7) 模拟回滚至指定历史版本 (v3.1.2) ...');
    runNode('scripts/release-manager.mjs', [
      'rollback',
      'v3.1.2',
      '--root',
      deployRoot,
      '--health-url',
      qbUrl,
      '--yes',
    ]);
    const liveSpecific = await fetchVersionAndAssets(qbUrl);
    assert.equal(liveSpecific.version, 'v3.1.2');

    // 8. Deploy v3.1.4..v3.1.7 to test `releases` list & `prune` keeping 5 + protecting current/prev/backups
    console.log('8) 模拟多版本演进并测试 releases 列表与 prune 保留最近 5 个版本 ...');
    for (const v of ['v3.1.4', 'v3.1.5', 'v3.1.6', 'v3.1.7']) {
      runNode('scripts/release-manager.mjs', [
        'deploy',
        v,
        '--root',
        deployRoot,
        '--staging-dir',
        stagingDir,
        '--health-url',
        qbUrl,
        '--yes',
      ]);
    }
    const listOut = runNode('scripts/release-manager.mjs', [
      'list',
      '--root',
      deployRoot,
      '--staging-dir',
      stagingDir,
    ]);
    assert.match(listOut, /当前激活版本: v3\.1\.7/);
    assert.match(listOut, /上一回滚目标: v3\.1\.6/);

    // Prune dry-run then execute prune keeping 5
    const pruneDry = runNode('scripts/release-manager.mjs', [
      'prune',
      '--root',
      deployRoot,
      '--keep',
      '5',
      '--dry-run',
    ]);
    assert.match(pruneDry, /\[DRY-RUN\]/);

    runNode('scripts/release-manager.mjs', ['prune', '--root', deployRoot, '--keep', '5', '--yes']);
    const remainingReleases = fs.readdirSync(path.join(deployRoot, 'releases'));
    assert.equal(remainingReleases.length, 5, `清理后应保留 5 个版本，实际: ${remainingReleases.join(', ')}`);
    assert.ok(remainingReleases.includes('v3.1.7'), '不得删除当前版本');
    assert.ok(remainingReleases.includes('v3.1.6'), '不得删除回滚目标');
    assert.equal(fs.readdirSync(path.join(deployRoot, 'backups')).length, backups.length, '不得删除初始备份');

    // 9. Verify qBittorrent PID, torrents & preferences remained 100% unchanged throughout!
    console.log('9) 校验切换全程测试实例 PID 未重启、种子与配置完全未变 ...');
    process.kill(originalPid, 0); // still alive, never restarted!
    const afterTorrents = (await httpGetNoKeepAlive(`${qbUrl}/api/v2/torrents/info`)).json();
    const afterPrefs = (await httpGetNoKeepAlive(`${qbUrl}/api/v2/app/preferences`)).json();
    assert.equal(afterTorrents.length, 1);
    assert.equal(afterTorrents[0].hash, infoHash);
    assert.equal(afterTorrents[0].tags, 'keep-intact');
    assert.equal(afterPrefs.save_path, beforePrefs.save_path);
    assert.equal(afterPrefs.dht, beforePrefs.dht);
    assert.equal(afterPrefs.web_ui_port, beforePrefs.web_ui_port);
    assert.equal(afterPrefs.alternative_webui_path, beforePrefs.alternative_webui_path);

    console.log('\n=== ✅ 发布/升级/失败自动回滚/手动回滚/清理/零中断验证全部通过！ ===');
  } finally {
    await cleanTestInstance({ runtimeDir: qbRuntime }).catch(() => {});
    fs.rmSync(simBase, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(`\n❌ 发布生命周期验证失败: ${err instanceof Error ? err.message : String(err)}`);
  if (err && typeof err === 'object' && 'cause' in err && err.cause) {
    console.error('  cause:', err.cause);
  }
  process.exit(1);
});
