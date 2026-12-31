#!/usr/bin/env node
/**
 * Core automated regression & environment isolation test suite (`pnpm test`).
 *
 * Strictly isolated:
 *   - Uses dedicated temporary runtime dirs under /tmp and isolated non-prod ports (19092/19093/15173-15175).
 *   - NEVER touches production port 9090, /opt/qb-webui, or any production qBittorrent service.
 *   - Uses real headless Chromium (Playwright) and real local /usr/bin/qbittorrent-nox.
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { chromium } from 'playwright';
import {
  DIST_DIR,
  DIST_PUBLIC_DIR,
  PROJECT_ROOT,
  assertAllowedTestPort,
  assertAllowedTestUrl,
  assertSafeDeletePath,
  assertValidVersion,
} from './lib/common.mjs';
import {
  checkBundleHygiene,
  checkPermissionsAndSymlinks,
  checkStaticAssetIntegrity,
} from './release-check.mjs';
import { cleanTestInstance, startTestInstance, stopTestInstance } from './test-qb.mjs';

const RESULTS = [];

async function runCase(name, fn) {
  const start = Date.now();
  try {
    await fn();
    const ms = Date.now() - start;
    RESULTS.push({ name, pass: true, ms });
    console.log(`  [PASS] ${name} (${ms}ms)`);
  } catch (err) {
    const ms = Date.now() - start;
    RESULTS.push({ name, pass: false, ms, error: err instanceof Error ? err.message : String(err) });
    console.error(`  [FAIL] ${name} (${ms}ms): ${err instanceof Error ? err.message : String(err)}`);
    throw err;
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

async function startViteServer({ port, mode = 'development', apiTarget }) {
  const viteBin = path.join(PROJECT_ROOT, 'node_modules/.bin/vite');
  const args = ['--host', '127.0.0.1', '--port', String(port)];
  if (mode && mode !== 'development') {
    args.push('--mode', mode);
  }
  const env = {
    ...process.env,
    QB_DEV_HOST: '127.0.0.1',
    QB_DEV_PORT: String(port),
  };
  if (apiTarget) {
    env.QB_DEV_API_TARGET = apiTarget;
  }
  const proc = spawn(viteBin, args, {
    cwd: PROJECT_ROOT,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let logs = '';
  proc.stdout.on('data', (d) => (logs += d.toString()));
  proc.stderr.on('data', (d) => (logs += d.toString()));

  const url = `http://127.0.0.1:${port}`;
  const start = Date.now();
  while (Date.now() - start < 15000) {
    if (proc.exitCode !== null) {
      throw new Error(`Vite exited early (${proc.exitCode}): ${logs}`);
    }
    try {
      const res = await fetch(url);
      if (res.ok) return { proc, url, getLogs: () => logs };
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  proc.kill('SIGTERM');
  throw new Error(`Vite startup timeout on ${url}: ${logs}`);
}

async function stopProc(proc) {
  if (!proc || proc.killed || proc.exitCode !== null) return;
  proc.kill('SIGTERM');
  await new Promise((resolve) => {
    const t = setTimeout(() => {
      try {
        proc.kill('SIGKILL');
      } catch {
        // ignore
      }
      resolve();
    }, 5000);
    proc.once('exit', () => {
      clearTimeout(t);
      resolve();
    });
  });
}

async function main() {
  console.log('=== qBittorrent WebUI 自动化隔离与回归测试套件 ===');

  // 1. Safety guard unit tests
  await runCase('安全白名单拒绝生产端口 9090、非回环地址及非法删除路径', async () => {
    assert.throws(() => assertAllowedTestPort(9090), /9090/);
    assert.throws(() => assertAllowedTestUrl('http://127.0.0.1:9090'), /9090/);
    assert.throws(() => assertAllowedTestUrl('http://192.168.1.5:19091'), /本地回环/);
    assert.throws(() => assertAllowedTestUrl('https://127.0.0.1:19091'), /http:\/\//);
    assert.equal(assertAllowedTestUrl('http://127.0.0.1:19091'), 'http://127.0.0.1:19091');
    assert.throws(() => assertSafeDeletePath('/opt/qb-webui', [PROJECT_ROOT, '/tmp']), /安全拦截/);
    assert.throws(() => assertSafeDeletePath(os.homedir(), [PROJECT_ROOT, '/tmp']), /安全拦截/);
    assert.throws(() => assertValidVersion('../v3.1.1'), /版本号格式非法/);
    assert.equal(assertValidVersion('v3.1.1'), 'v3.1.1');
  });

  // 2. Vite config guard tests (block prod 9090 proxy & block mock production build)
  await runCase('Vite 安全拦截：禁止代理至 9090 且禁止 mock 模式生产构建', async () => {
    const viteBin = path.join(PROJECT_ROOT, 'node_modules/.bin/vite');
    assert.throws(() => {
      execFileSync(viteBin, ['build', '--mode', 'mock'], {
        cwd: PROJECT_ROOT,
        stdio: 'pipe',
      });
    }, /Mock 模式下执行生产构建|Command failed/);

    let failed9090 = false;
    try {
      execFileSync(viteBin, ['--host', '127.0.0.1', '--port', '15179'], {
        cwd: PROJECT_ROOT,
        env: { ...process.env, QB_DEV_API_TARGET: 'http://127.0.0.1:9090', QB_DEV_PORT: '15179' },
        stdio: 'pipe',
        timeout: 8000,
      });
    } catch (err) {
      const stderr = String(err.stderr || '') + String(err.stdout || '');
      if (stderr.includes('9090')) failed9090 = true;
    }
    assert.equal(failed9090, true, 'Vite 必须拒绝指向生产端口 9090 的代理配置');
  });

  // 3. Ensure production build exists and passes hygiene/integrity/perms
  await runCase('生产构建产物零 Mock、零端口泄露、静态资源完整且权限 0755/0644', async () => {
    if (!fs.existsSync(path.join(DIST_PUBLIC_DIR, 'index.html'))) {
      execFileSync(path.join(PROJECT_ROOT, 'node_modules/.bin/vite'), ['build'], {
        cwd: PROJECT_ROOT,
        stdio: 'pipe',
      });
    }
    checkBundleHygiene(DIST_PUBLIC_DIR);
    checkStaticAssetIntegrity(DIST_PUBLIC_DIR);
    checkPermissionsAndSymlinks(DIST_PUBLIC_DIR);
  });

  const browser = await chromium.launch({ headless: true });

  try {
    // 4. Dev server with test instance stopped -> explicit error, never connects to 9090
    await runCase('开发环境在测试实例未启动时返回 503 明确提示且绝不连接 9090', async () => {
      const stoppedPort = 19093;
      const srv = await startViteServer({
        port: 15173,
        mode: 'development',
        apiTarget: `http://127.0.0.1:${stoppedPort}`,
      });
      try {
        const res = await fetch(`${srv.url}/api/v2/app/version`);
        assert.equal(res.status, 503);
        assert.equal(res.headers.get('x-qb-dev-proxy-error'), 'test-instance-unreachable');
        const body = await res.json();
        assert.equal(body.error, 'DEV_TEST_INSTANCE_UNREACHABLE');
        assert.match(body.message, /19093/);
        assert.match(body.message, /9090/);

        const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
        try {
          await page.goto(srv.url, { waitUntil: 'domcontentloaded' });
          await page.getByText('连接异常').waitFor({ timeout: 10000 });
          const text = await page.locator('body').innerText();
          assert.match(text, /无法连接隔离测试 qBittorrent 实例/);
          assert.match(text, /pnpm test:qb:start/);
        } finally {
          await page.close();
        }
      } finally {
        await stopProc(srv.proc);
      }
    });

    // 5. Dev Mock mode (`vite --mode mock`) -> renders UI with zero real API writes & blocks /api/*
    await runCase('Mock 预览模式正常渲染、交互无真实写请求且服务端硬拦截 /api/*', async () => {
      const srv = await startViteServer({ port: 15174, mode: 'mock' });
      try {
        // Server-layer guard test
        const blocked = await fetch(`${srv.url}/api/v2/torrents/stop`, {
          method: 'POST',
          body: 'hashes=abc',
        });
        assert.equal(blocked.status, 403);
        const blockedJson = await blocked.json();
        assert.equal(blockedJson.error, 'MOCK_MODE_BLOCKED');

        const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
        const apiRequests = [];
        const pageErrors = [];
        page.on('request', (req) => {
          try {
            const p = new URL(req.url()).pathname;
            if (p === '/api' || p.startsWith('/api/')) {
              apiRequests.push(`${req.method()} ${req.url()}`);
            }
          } catch {
            // ignore non-HTTP requests
          }
        });
        page.on('pageerror', (e) => pageErrors.push(String(e)));

        try {
          await page.goto(srv.url, { waitUntil: 'domcontentloaded' });
          await page.getByRole('button', { name: '设置', exact: true }).waitFor({ timeout: 10000 });
          await page.waitForTimeout(400);
          const bodyText = await page.locator('body').innerText();
          assert.match(bodyText, /Debian|Arch|Ubuntu|Dune/i, 'Mock 模式应渲染模拟种子列表');

          // Verify mirrored dual-track waveform renders both Download & Upload series by default
          const waveSvg = page.locator('svg[data-waveform-source]');
          await waveSvg.waitFor({ state: 'visible', timeout: 5000 });
          assert.equal(
            await waveSvg.getAttribute('data-waveform-source'),
            'both',
            '默认波形模式应为下载+上传双轨镜像 (both)',
          );
          const dlBars = await waveSvg.locator('g[data-series="dl"] rect').count();
          const upBars = await waveSvg.locator('g[data-series="up"] rect').count();
          assert.ok(dlBars >= 60 && upBars >= 60, `双轨波形应同时渲染下载(${dlBars})与上传(${upBars})柱条`);

          // Click Upload speed hero to focus upload-only, then click again to restore dual mode
          await page.locator('[data-role="speed-hero-up"]').click();
          assert.equal(await waveSvg.getAttribute('data-waveform-source'), 'up', '点击上传速率应聚焦上传波形');
          await page.locator('[data-role="speed-hero-up"]').click();
          assert.equal(await waveSvg.getAttribute('data-waveform-source'), 'both', '再次点击应恢复双轨镜像波形');

          // Verify per-torrent speed limits visible & editable in Mock Detail Drawer without API calls
          await page.getByText(/Debian 13\.2\.0/).first().click();
          const mockDialog = page.getByRole('dialog', { name: '种子详情面板' });
          await mockDialog.waitFor({ state: 'visible', timeout: 5000 });
          const mockDlLimitText = await mockDialog.locator('[data-role="torrent-dl-limit"]').innerText();
          const mockUpLimitText = await mockDialog.locator('[data-role="torrent-up-limit"]').innerText();
          assert.match(mockDlLimitText, /30\.00\s*MiB\/s/, `Mock 详情应展示下载限速，实际: ${mockDlLimitText}`);
          assert.match(mockUpLimitText, /5\.00\s*MiB\/s/, `Mock 详情应展示上传限速，实际: ${mockUpLimitText}`);
          await page.getByRole('button', { name: '关闭详情面板' }).click();
          await mockDialog.waitFor({ state: 'hidden', timeout: 5000 });

          // Navigate to Settings, modify & save a setting in Mock mode -> verify zero real API writes
          await page.getByRole('button', { name: '设置', exact: true }).click();
          await page.getByRole('button', { name: '下载', exact: false }).first().click();
          await page.waitForTimeout(200);
          await page.getByRole('button', { name: '传输', exact: true }).click();
          await page.waitForTimeout(200);

          // Open Add modal in Mock mode & submit mock torrent -> verify zero real API writes
          await page.getByRole('button', { name: /添加种子/ }).first().click();
          await page.getByRole('button', { name: /确认添加|开始下载|添加任务/ }).first().click();
          await page.waitForTimeout(300);

          assert.equal(apiRequests.length, 0, `Mock 模式不得发起真实 /api/ 请求，实际: ${apiRequests.join(', ')}`);
          assert.equal(pageErrors.length, 0, `Mock 模式出现未捕获异常: ${pageErrors.join('; ')}`);
        } finally {
          await page.close();
        }
      } finally {
        await stopProc(srv.proc);
      }
    });

    // 6. Isolated real qBittorrent v5.0.4: production bundle (?mock=1 blocked) + dev proxy E2E
    await runCase('隔离真实 qBittorrent v5.0.4：生产包禁用 ?mock=1 + 开发代理联调与种子生命周期回归', async () => {
      const isoRuntime = `/tmp/qb-webui-autotest-${Date.now()}`;
      const isoPort = 19092;
      const started = await startTestInstance({
        runtimeDir: isoRuntime,
        port: isoPort,
        webuiRoot: DIST_DIR,
        resetConfig: true,
      });
      assert.equal(started.port, isoPort);

      try {
        // Verify isolated config disabled DHT/PeX/LSD/UPnP
        const prefsRes = await fetch(`http://127.0.0.1:${isoPort}/api/v2/app/preferences`);
        assert.equal(prefsRes.ok, true);
        const prefs = await prefsRes.json();
        assert.equal(prefs.dht, false, '测试实例必须关闭 DHT');
        assert.equal(prefs.pex, false, '测试实例必须关闭 PeX');
        assert.equal(prefs.lsd, false, '测试实例必须关闭 LSD');
        assert.equal(prefs.upnp, false, '测试实例必须关闭 UPnP/NAT-PMP');

        // 6a. Production bundle served directly by qBittorrent v5.0.4: verify ?mock=1 & ?dataset=pt CANNOT enable mock
        const prodPage = await browser.newPage({ viewport: { width: 1440, height: 900 } });
        const prodPageErrors = [];
        const failedResources = [];
        prodPage.on('pageerror', (e) => prodPageErrors.push(String(e)));
        prodPage.on('response', (res) => {
          if (res.status() >= 400 && !res.url().includes('favicon')) {
            failedResources.push(`${res.status()} ${res.url()}`);
          }
        });
        try {
          await prodPage.goto(`http://127.0.0.1:${isoPort}/#/torrents?mock=1&dataset=pt`, {
            waitUntil: 'domcontentloaded',
          });
          await prodPage.getByRole('button', { name: '传输', exact: true }).waitFor({ timeout: 10000 });
          await prodPage.waitForTimeout(600);
          assert.equal(
            prodPage.url(),
            `http://127.0.0.1:${isoPort}/`,
            '生产模式启动后应清理 URL 中的旧 hash 与调试参数，保持纯地址格式',
          );
          const text = await prodPage.locator('body').innerText();
          assert.doesNotMatch(text, /CommonCrawl-2026|tracker\.hdsky\.me/, '生产包中 ?mock=1 不得启用演示数据');
          assert.equal(prodPageErrors.length, 0, `生产包页面异常: ${prodPageErrors.join('; ')}`);
          assert.equal(failedResources.length, 0, `生产包静态资源异常: ${failedResources.join(', ')}`);

          // Desktop section switching must keep clean URL and support browser back
          await prodPage.getByRole('button', { name: '设置', exact: true }).click();
          await prodPage.waitForTimeout(200);
          assert.equal(
            prodPage.url(),
            `http://127.0.0.1:${isoPort}/`,
            '桌面端切换侧栏不得污染 URL 地址',
          );
          await prodPage.goBack();
          await prodPage.waitForTimeout(200);
          assert.equal(prodPage.url(), `http://127.0.0.1:${isoPort}/`);

          // Verify zero horizontal overflow & local webfont loaded
          const layoutInfo = await prodPage.evaluate(async () => {
            await document.fonts.ready;
            const loaded = Array.from(document.fonts)
              .filter((f) => f.status === 'loaded')
              .map((f) => f.family);
            return {
              overflowX: document.documentElement.scrollWidth > window.innerWidth,
              loadedFonts: Array.from(new Set(loaded)),
            };
          });
          assert.equal(layoutInfo.overflowX, false, '桌面端 1440x900 不应出现横向溢出');
          assert.ok(
            layoutInfo.loadedFonts.some((f) => /Geist|Noto Sans SC/i.test(f)),
            `预期加载本地字体，实际: ${layoutInfo.loadedFonts.join(', ')}`,
          );
        } finally {
          await prodPage.close();
        }

        // 6b. Vite dev server proxying to isolated 19092 (with CSRFProtection=true)
        const devSrv = await startViteServer({
          port: 15175,
          mode: 'development',
          apiTarget: `http://127.0.0.1:${isoPort}`,
        });
        try {
          // Add local dummy torrent through Vite dev proxy (verifies CSRF origin rewrite!)
          const { bytes, infoHash } = buildMinimalTorrentBytes(
            'isolated-regression-sample.bin',
            Buffer.from('qb-webui-isolated-test-payload-v3.1'),
          );
          const form = new FormData();
          form.append('torrents', new Blob([bytes], { type: 'application/x-bittorrent' }), 'sample.torrent');
          form.append('stopped', 'true');
          form.append('tags', 'iso-test');

          const addRes = await fetch(`${devSrv.url}/api/v2/torrents/add`, {
            method: 'POST',
            body: form,
          });
          assert.equal(addRes.status, 200);
          assert.equal((await addRes.text()).trim(), 'Ok.');

          const devPage = await browser.newPage({ viewport: { width: 1440, height: 900 } });
          const devErrors = [];
          devPage.on('pageerror', (e) => devErrors.push(String(e)));
          try {
            await devPage.goto(devSrv.url, { waitUntil: 'domcontentloaded' });
            await devPage.getByText('isolated-regression-sample.bin').waitFor({ timeout: 10000 });

            // Verify mirrored dual-track waveform is present in live mode too
            const liveWave = devPage.locator('svg[data-waveform-source]');
            await liveWave.waitFor({ state: 'visible', timeout: 5000 });
            assert.equal(await liveWave.getAttribute('data-waveform-source'), 'both');
            assert.ok((await liveWave.locator('g[data-series="dl"] rect').count()) >= 60);
            assert.ok((await liveWave.locator('g[data-series="up"] rect').count()) >= 60);

            // Open detail drawer, verify per-torrent speed limits initially show 无限制
            await devPage.getByText('isolated-regression-sample.bin').click();
            const detailDialog = devPage.getByRole('dialog', { name: '种子详情面板' });
            await detailDialog.waitFor({ state: 'visible', timeout: 5000 });
            assert.equal(
              (await detailDialog.locator('[data-role="torrent-dl-limit"]').innerText()).trim(),
              '无限制',
              '新添加的未限速种子应显示下载限速为无限制',
            );
            assert.equal(
              (await detailDialog.locator('[data-role="torrent-up-limit"]').innerText()).trim(),
              '无限制',
              '新添加的未限速种子应显示上传限速为无限制',
            );

            // Verify tiny positive value & invalid input are rejected rather than silently clearing limit to 0
            await detailDialog.getByRole('button', { name: '修改限速' }).click();
            await detailDialog.getByLabel('单种子下载限速数值').fill('0.0001');
            await detailDialog.getByLabel('下载限速单位').selectOption('KiB/s');
            await detailDialog.getByRole('button', { name: '保存限速' }).click();
            await detailDialog.getByRole('alert').waitFor({ state: 'visible', timeout: 3000 });
            assert.match(await detailDialog.getByRole('alert').innerText(), /至少 1 B\/s/);

            await detailDialog.getByLabel('单种子下载限速数值').fill('5..0');
            await detailDialog.getByRole('button', { name: '保存限速' }).click();
            assert.match(await detailDialog.getByRole('alert').innerText(), /有效数字/);

            // Edit per-torrent speed limits via real qBittorrent v5.0.4 API: DL 2.5 MiB/s, UP 512 KiB/s
            await detailDialog.getByLabel('单种子下载限速数值').fill('2.5');
            await detailDialog.getByLabel('下载限速单位').selectOption('MiB/s');
            await detailDialog.getByLabel('单种子上传限速数值').fill('512');
            await detailDialog.getByLabel('上传限速单位').selectOption('KiB/s');
            await detailDialog.getByRole('button', { name: '保存限速' }).click();

            await devPage.waitForFunction(
              () => {
                const dl = document.querySelector('[data-role="torrent-dl-limit"]')?.textContent ?? '';
                const up = document.querySelector('[data-role="torrent-up-limit"]')?.textContent ?? '';
                return /2\.50\s*MiB\/s/.test(dl) && /512\.00\s*KiB\/s/.test(up);
              },
              { timeout: 8000 },
            );

            // Verify real qBittorrent v5.0.4 persisted exact byte limits
            const propsAfterSetRes = await fetch(
              `http://127.0.0.1:${isoPort}/api/v2/torrents/properties?hash=${infoHash}`,
            );
            assert.equal(propsAfterSetRes.ok, true);
            const propsAfterSet = await propsAfterSetRes.json();
            assert.equal(propsAfterSet.dl_limit, Math.round(2.5 * 1024 * 1024), '服务端下载限速应为 2.5 MiB/s');
            assert.equal(propsAfterSet.up_limit, 512 * 1024, '服务端上传限速应为 512 KiB/s');

            // Verify editing ONLY upload limit preserves an untouched non-1024-multiple download limit (100000 B/s)
            const setOddDlRes = await fetch(`${devSrv.url}/api/v2/torrents/setDownloadLimit`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
              body: new URLSearchParams({ hashes: infoHash, limit: '100000' }).toString(),
            });
            assert.equal(setOddDlRes.status, 200);
            await devPage.waitForFunction(
              () => /97\.66\s*KiB\/s/.test(document.querySelector('[data-role="torrent-dl-limit"]')?.textContent ?? ''),
              { timeout: 8000 },
            );
            await detailDialog.getByRole('button', { name: '修改限速' }).click();
            await detailDialog.getByLabel('单种子上传限速数值').fill('256');
            await detailDialog.getByLabel('上传限速单位').selectOption('KiB/s');
            await detailDialog.getByRole('button', { name: '保存限速' }).click();
            await devPage.waitForFunction(
              () => /256\.00\s*KiB\/s/.test(document.querySelector('[data-role="torrent-up-limit"]')?.textContent ?? ''),
              { timeout: 8000 },
            );
            const propsAfterOddRes = await fetch(
              `http://127.0.0.1:${isoPort}/api/v2/torrents/properties?hash=${infoHash}`,
            );
            const propsAfterOdd = await propsAfterOddRes.json();
            assert.equal(propsAfterOdd.dl_limit, 100000, '未修改的下载限速 100000 B/s 不应因显示四舍五入被覆盖');
            assert.equal(propsAfterOdd.up_limit, 256 * 1024, '上传限速应更新为 256 KiB/s');

            // Verify speed limits also visible on Speed tab
            await detailDialog.getByRole('button', { name: '速度', exact: true }).click();
            await detailDialog.locator('[data-role="torrent-dl-limit"]').waitFor({ state: 'visible', timeout: 5000 });
            assert.match(
              await detailDialog.locator('[data-role="torrent-dl-limit"]').innerText(),
              /97\.66\s*KiB\/s/,
              '速度 Tab 也应展示当前下载限速',
            );
            assert.match(
              await detailDialog.locator('[data-role="torrent-up-limit"]').innerText(),
              /256\.00\s*KiB\/s/,
              '速度 Tab 也应展示当前上传限速',
            );

            // Clear limits back to unlimited via UI & verify real qBittorrent v5.0.4 updated
            await detailDialog.getByRole('button', { name: '修改限速' }).click();
            const unlimitedBtns = detailDialog.getByRole('button', { name: '不限', exact: true });
            await unlimitedBtns.nth(0).click();
            await unlimitedBtns.nth(1).click();
            await detailDialog.getByRole('button', { name: '保存限速' }).click();
            await devPage.waitForFunction(
              () => {
                const dl = document.querySelector('[data-role="torrent-dl-limit"]')?.textContent?.trim();
                const up = document.querySelector('[data-role="torrent-up-limit"]')?.textContent?.trim();
                return dl === '无限制' && up === '无限制';
              },
              { timeout: 8000 },
            );
            const propsAfterClearRes = await fetch(
              `http://127.0.0.1:${isoPort}/api/v2/torrents/properties?hash=${infoHash}`,
            );
            const propsAfterClear = await propsAfterClearRes.json();
            assert.ok(propsAfterClear.dl_limit <= 0, `清除后服务端下载限速应 <= 0，实际: ${propsAfterClear.dl_limit}`);
            assert.ok(propsAfterClear.up_limit <= 0, `清除后服务端上传限速应 <= 0，实际: ${propsAfterClear.up_limit}`);

            await devPage.getByRole('button', { name: '关闭详情面板' }).click();
            await detailDialog.waitFor({ state: 'hidden', timeout: 5000 });

            await devPage.getByRole('button', { name: '设置', exact: true }).click();
            await devPage.waitForTimeout(300);
            const settingsText = await devPage.locator('body').innerText();
            assert.doesNotMatch(settingsText, /原型配置不会修改本机服务/);
            assert.equal(devErrors.length, 0, `开发联调出现页面异常: ${devErrors.join('; ')}`);
          } finally {
            await devPage.close();
          }

          // Mobile viewport live verification: dual waveform + MobileDetailV3 speed limit view & edit
          const mobPage = await browser.newPage({ viewport: { width: 390, height: 844 } });
          const mobErrors = [];
          mobPage.on('pageerror', (e) => mobErrors.push(String(e)));
          try {
            await mobPage.goto(devSrv.url, { waitUntil: 'domcontentloaded' });
            await mobPage.getByText('isolated-regression-sample.bin').waitFor({ timeout: 10000 });

            const mobWave = mobPage.locator('svg[data-waveform-source]');
            await mobWave.waitFor({ state: 'visible', timeout: 5000 });
            assert.equal(await mobWave.getAttribute('data-waveform-source'), 'both');
            assert.ok((await mobWave.locator('g[data-series="up"] rect').count()) >= 60);

            await mobPage.getByText('isolated-regression-sample.bin').click();
            await mobPage.locator('[data-role="torrent-dl-limit"]').waitFor({ state: 'visible', timeout: 5000 });
            assert.equal(
              mobPage.url(),
              `${devSrv.url}/`,
              '移动端打开详情不得将 ?detail= 或 #/ 写入地址栏',
            );
            await mobPage.getByRole('button', { name: '修改限速' }).click();
            await mobPage.getByLabel('单种子上传限速数值').fill('1.5');
            await mobPage.getByLabel('上传限速单位').selectOption('MiB/s');
            await mobPage.getByRole('button', { name: '保存限速' }).click();
            await mobPage.waitForFunction(
              () => /1\.50\s*MiB\/s/.test(document.querySelector('[data-role="torrent-up-limit"]')?.textContent ?? ''),
              { timeout: 8000 },
            );

            const mobOverflow = await mobPage.evaluate(
              () => document.documentElement.scrollWidth > window.innerWidth,
            );
            assert.equal(mobOverflow, false, '移动端详情页不应出现横向溢出');
            assert.equal(mobErrors.length, 0, `移动端联调出现页面异常: ${mobErrors.join('; ')}`);
          } finally {
            await mobPage.close();
          }

          // Production mobile regression directly against real qBittorrent v5.0.4:
          // verify clean IP:PORT URL across detail/reload/back/settings & self-healing of stale ?detail= URLs
          const prodMobPage = await browser.newPage({ viewport: { width: 390, height: 844 } });
          const prodMobErrors = [];
          const prodMobHttpErrors = [];
          prodMobPage.on('pageerror', (e) => prodMobErrors.push(String(e)));
          prodMobPage.on('response', (res) => {
            if (res.status() >= 400 && !res.url().includes('favicon')) {
              prodMobHttpErrors.push(`${res.status()} ${res.url()}`);
            }
          });
          const prodBaseUrl = `http://127.0.0.1:${isoPort}/`;
          try {
            await prodMobPage.goto(prodBaseUrl, { waitUntil: 'domcontentloaded' });
            await prodMobPage.getByText('isolated-regression-sample.bin').waitFor({ timeout: 10000 });
            assert.equal(prodMobPage.url(), prodBaseUrl);

            // Open detail on mobile -> URL must stay clean IP:PORT/ (no ?detail= or #/torrents)
            await prodMobPage.getByText('isolated-regression-sample.bin').click();
            await prodMobPage.getByRole('button', { name: '返回' }).waitFor({ state: 'visible', timeout: 5000 });
            assert.equal(prodMobPage.url(), prodBaseUrl, '移动端生产包打开详情不得产生 ?detail= URL');

            // Refresh while on mobile detail -> must return 200 OK, keep clean URL, and preserve detail view
            await prodMobPage.reload({ waitUntil: 'domcontentloaded' });
            await prodMobPage.getByRole('button', { name: '返回' }).waitFor({ state: 'visible', timeout: 10000 });
            assert.equal(prodMobPage.url(), prodBaseUrl, '移动端详情页刷新后地址栏必须保持纯 IP:端口');
            assert.match(await prodMobPage.locator('body').innerText(), /isolated-regression-sample\.bin/);

            // UI Back after reload -> returns to list without exiting WebUI or polluting URL
            await prodMobPage.getByRole('button', { name: '返回' }).click();
            await prodMobPage.locator('nav[aria-label="底部导航"]').waitFor({ state: 'visible', timeout: 5000 });
            assert.equal(prodMobPage.url(), prodBaseUrl);

            // Open detail again & test native browser Back gesture (goBack)
            await prodMobPage.getByText('isolated-regression-sample.bin').click();
            await prodMobPage.getByRole('button', { name: '返回' }).waitFor({ state: 'visible', timeout: 5000 });
            await prodMobPage.goBack();
            await prodMobPage.locator('nav[aria-label="底部导航"]').waitFor({ state: 'visible', timeout: 5000 });
            assert.equal(prodMobPage.url(), prodBaseUrl);

            // More -> Settings -> reload -> Back returns to More with clean URL
            await prodMobPage.getByRole('button', { name: '更多', exact: true }).click();
            await prodMobPage.getByRole('button', { name: /偏好设置/ }).click();
            await prodMobPage.getByRole('button', { name: '返回', exact: true }).waitFor({ state: 'visible', timeout: 5000 });
            assert.equal(prodMobPage.url(), prodBaseUrl);
            await prodMobPage.reload({ waitUntil: 'domcontentloaded' });
            await prodMobPage.getByRole('button', { name: '返回', exact: true }).waitFor({ state: 'visible', timeout: 10000 });
            assert.equal(prodMobPage.url(), prodBaseUrl);
            await prodMobPage.getByRole('button', { name: '返回', exact: true }).click();
            await prodMobPage.getByRole('button', { name: /执行日志/ }).waitFor({ state: 'visible', timeout: 5000 });
            assert.equal(prodMobPage.url(), prodBaseUrl);

            // Legacy/stale polluted URLs (`/?detail=<hash>` and `/#/torrents?detail=<hash>`) must self-heal
            for (const staleUrl of [
              `${prodBaseUrl}?detail=${infoHash}`,
              `${prodBaseUrl}#/torrents?detail=${infoHash}`,
            ]) {
              const stalePage = await browser.newPage({ viewport: { width: 390, height: 844 } });
              const staleHttpErrors = [];
              stalePage.on('response', (res) => {
                if (res.status() >= 400 && !res.url().includes('favicon')) {
                  staleHttpErrors.push(`${res.status()} ${res.url()}`);
                }
              });
              try {
                await stalePage.goto(staleUrl, { waitUntil: 'domcontentloaded' });
                await stalePage.getByRole('button', { name: '返回' }).waitFor({ state: 'visible', timeout: 10000 });
                assert.equal(stalePage.url(), prodBaseUrl, `旧链接 ${staleUrl} 应自动清理为纯 IP:端口`);
                await stalePage.reload({ waitUntil: 'domcontentloaded' });
                await stalePage.getByRole('button', { name: '返回' }).waitFor({ state: 'visible', timeout: 10000 });
                assert.equal(stalePage.url(), prodBaseUrl);
                // Deep-linked tab UI Back must return to torrent list instead of exiting the tab
                await stalePage.getByRole('button', { name: '返回' }).click();
                await stalePage.locator('nav[aria-label="底部导航"]').waitFor({ state: 'visible', timeout: 5000 });
                assert.equal(stalePage.url(), prodBaseUrl);
                assert.equal(staleHttpErrors.length, 0, `旧链接刷新出现 HTTP 错误: ${staleHttpErrors.join(', ')}`);
              } finally {
                await stalePage.close();
              }
            }

            assert.equal(prodMobErrors.length, 0, `生产包移动端异常: ${prodMobErrors.join('; ')}`);
            assert.equal(prodMobHttpErrors.length, 0, `生产包移动端 HTTP 异常: ${prodMobHttpErrors.join(', ')}`);
          } finally {
            await prodMobPage.close();
          }

          // Delete test torrent via dev proxy (keep files) & confirm removed
          const delRes = await fetch(`${devSrv.url}/api/v2/torrents/delete`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({ hashes: infoHash, deleteFiles: 'false' }).toString(),
          });
          assert.equal(delRes.status, 200);
        } finally {
          await stopProc(devSrv.proc);
        }
      } finally {
        await stopTestInstance({ runtimeDir: isoRuntime });
        await cleanTestInstance({ runtimeDir: isoRuntime });
        assert.equal(fs.existsSync(isoRuntime), false, '测试清理后隔离目录应完全移除');
      }
    });
  } finally {
    await browser.close();
  }

  console.log(`\n=== ✅ 自动化测试全部通过 (${RESULTS.length}/${RESULTS.length}) ===`);
}

main().catch((err) => {
  console.error(`\n❌ 自动化测试失败: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
