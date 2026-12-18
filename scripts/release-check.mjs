#!/usr/bin/env node
/**
 * Pre-release gate checks (`pnpm release:check`).
 * Fails immediately if any mandatory check fails:
 *   1. TypeScript typecheck
 *   2. Production build (`vite build`)
 *   3. Zero Mock / Dev-port / Prod-port / SourceMap leakage check
 *   4. Static asset integrity check (index.html references, CSS font slices, zero external CDN)
 *   5. Strict permissions (0755/0644) & zero symlinks check
 *   6. Core automated regression test suite (`pnpm test`)
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import {
  DIST_PUBLIC_DIR,
  PROJECT_ROOT,
  parseCliArgs,
  verifyNoSymlinksAndStrictPerms,
  walkFiles,
} from './lib/common.mjs';

const FORBIDDEN_BUNDLE_PATTERNS = [
  { label: 'Mock dataset (CommonCrawl-2026)', re: /CommonCrawl-2026/ },
  { label: 'Mock PT tracker (tracker.hdsky.me)', re: /tracker\.hdsky\.me/ },
  { label: 'Mock PT tracker (tracker.m-team.cc)', re: /tracker\.m-team\.cc/ },
  { label: 'Mock symbol (MOCK_PREFERENCES)', re: /MOCK_PREFERENCES/ },
  { label: 'Mock symbol (MOCK_TORRENTS)', re: /MOCK_TORRENTS/ },
  { label: 'Mock symbol (MOCK_LOGS)', re: /MOCK_LOGS/ },
  { label: 'Mock symbol (MOCK_PEERS)', re: /MOCK_PEERS/ },
  { label: 'Dev proxy header (X-QB-Dev-Proxy-Error)', re: /X-QB-Dev-Proxy-Error/ },
  { label: 'Dev proxy code (DEV_TEST_INSTANCE_UNREACHABLE)', re: /DEV_TEST_INSTANCE_UNREACHABLE/ },
  { label: 'Test qBittorrent port (19091)', re: /\b19091\b/ },
  { label: 'Hardcoded prod port (9090)', re: /\b9090\b/ },
  { label: 'Dev CLI hint (test:qb:start)', re: /test:qb:start/ },
  { label: 'Dev CLI hint (dev:mock)', re: /dev:mock/ },
  { label: 'Legacy prototype warning string', re: /原型配置不会修改本机服务/ },
];

function runBin(binRelPath, args, label) {
  console.log(`\n[release:check] >>> ${label}`);
  const binPath = path.join(PROJECT_ROOT, binRelPath);
  execFileSync(binPath, args, { cwd: PROJECT_ROOT, stdio: 'inherit' });
  console.log(`[release:check] [PASS] ${label}`);
}

export function checkBundleHygiene(publicDir = DIST_PUBLIC_DIR) {
  console.log('\n[release:check] >>> 检查生产产物 Mock / 调试 / 端口 / SourceMap 残留');
  const files = walkFiles(publicDir).filter((f) => f.kind === 'file');
  const errors = [];

  for (const file of files) {
    if (file.rel.endsWith('.map')) {
      errors.push(`发现 Source Map 泄露: ${file.rel}`);
    }
    if (/mockData/i.test(file.rel)) {
      errors.push(`发现 Mock Chunk 文件: ${file.rel}`);
    }
    if (/\.(js|mjs|css|html)$/i.test(file.rel)) {
      const content = fs.readFileSync(file.full, 'utf8');
      for (const { label, re } of FORBIDDEN_BUNDLE_PATTERNS) {
        if (re.test(content)) {
          errors.push(`${file.rel} 命中禁止残留项: ${label}`);
        }
      }
    }
  }

  if (errors.length > 0) {
    throw new Error(`生产产物卫生检查失败:\n  - ${errors.join('\n  - ')}`);
  }
  console.log(`[release:check] [PASS] 零 Mock、零测试端口、零 SourceMap 残留（已扫描 ${files.length} 个文件）`);
}

export function checkStaticAssetIntegrity(publicDir = DIST_PUBLIC_DIR) {
  console.log('\n[release:check] >>> 检查静态资源完整性与零外部 CDN 依赖');
  const errors = [];
  const required = ['index.html', 'theme-init.js', 'favicon.svg'];
  for (const rel of required) {
    const full = path.join(publicDir, rel);
    if (!fs.existsSync(full) || fs.statSync(full).size === 0) {
      errors.push(`关键静态文件缺失或为空: ${rel}`);
    }
  }

  const indexPath = path.join(publicDir, 'index.html');
  if (fs.existsSync(indexPath)) {
    const html = fs.readFileSync(indexPath, 'utf8');
    // Verify no external script/stylesheet CDN
    if (/<(?:script|link)[^>]+(?:src|href)=["']https?:\/\//i.test(html)) {
      errors.push('index.html 存在外部 CDN script/link 引用');
    }
    // Verify all local relative references exist
    const refRegex = /(?:src|href)=["'](\.\/[^"']+)["']/g;
    let match;
    let refCount = 0;
    while ((match = refRegex.exec(html)) !== null) {
      refCount++;
      const rel = match[1].replace(/^\.\//, '');
      const full = path.join(publicDir, rel);
      if (!fs.existsSync(full) || fs.statSync(full).size === 0) {
        errors.push(`index.html 引用的资源不存在或为空: ${match[1]}`);
      }
    }
    if (refCount < 3) {
      errors.push(`index.html 引用的本地资源过少 (${refCount})`);
    }
  }

  const assetsDir = path.join(publicDir, 'assets');
  if (!fs.existsSync(assetsDir)) {
    errors.push('缺少 assets/ 目录');
  } else {
    const assetFiles = fs.readdirSync(assetsDir);
    const jsFiles = assetFiles.filter((f) => f.endsWith('.js'));
    const cssFiles = assetFiles.filter((f) => f.endsWith('.css'));
    const woffFiles = assetFiles.filter((f) => f.endsWith('.woff2'));
    if (jsFiles.length !== 1) {
      errors.push(`预期生产 JS 入口包为 1 个，实际为 ${jsFiles.length} 个 (${jsFiles.join(', ')})`);
    }
    if (cssFiles.length !== 1) {
      errors.push(`预期生产 CSS 包为 1 个，实际为 ${cssFiles.length} 个`);
    }
    if (woffFiles.length === 0) {
      errors.push('缺少本地自托管 .woff2 字体文件');
    }
    // Verify every url(./*.woff2) referenced in CSS exists
    for (const cssFile of cssFiles) {
      const css = fs.readFileSync(path.join(assetsDir, cssFile), 'utf8');
      const fontRegex = /url\(\.\/([^)]+\.woff2)\)/g;
      let fm;
      while ((fm = fontRegex.exec(css)) !== null) {
        const fontFull = path.join(assetsDir, fm[1]);
        if (!fs.existsSync(fontFull) || fs.statSync(fontFull).size === 0) {
          errors.push(`CSS 引用的字体切片缺失: assets/${fm[1]}`);
        }
      }
    }
  }

  if (errors.length > 0) {
    throw new Error(`静态资源完整性检查失败:\n  - ${errors.join('\n  - ')}`);
  }
  console.log('[release:check] [PASS] 静态资源完整、零外部 CDN、全部字体切片校验通过');
}

export function checkPermissionsAndSymlinks(publicDir = DIST_PUBLIC_DIR) {
  console.log('\n[release:check] >>> 检查目录权限 (0755/0644) 与符号链接禁令');
  const res = verifyNoSymlinksAndStrictPerms(publicDir);
  if (!res.ok) {
    throw new Error(`权限与符号链接检查失败:\n  - ${res.errors.join('\n  - ')}`);
  }
  console.log('[release:check] [PASS] 零符号链接、零全局可写、全部目录 0755 / 文件 0644');
}

export function runAllReleaseChecks({ skipTests = false } = {}) {
  runBin('node_modules/.bin/tsc', ['--noEmit'], 'TypeScript 类型检查 (tsc --noEmit)');
  runBin('node_modules/.bin/vite', ['build'], '生产静态构建 (vite build -> dist/public)');
  checkBundleHygiene(DIST_PUBLIC_DIR);
  checkStaticAssetIntegrity(DIST_PUBLIC_DIR);
  checkPermissionsAndSymlinks(DIST_PUBLIC_DIR);

  if (!skipTests) {
    console.log('\n[release:check] >>> 执行核心自动化回归测试 (scripts/run-tests.mjs)');
    execFileSync(process.execPath, [path.join(PROJECT_ROOT, 'scripts/run-tests.mjs')], {
      cwd: PROJECT_ROOT,
      stdio: 'inherit',
    });
    console.log('[release:check] [PASS] 核心自动化回归测试全部通过');
  }

  console.log('\n[release:check] ✅ 全部发布前检查已通过！');
}

async function main() {
  const { flags } = parseCliArgs(process.argv.slice(2));
  runAllReleaseChecks({ skipTests: Boolean(flags['skip-tests']) });
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  main().catch((err) => {
    console.error(`\n[release:check] ❌ 检查失败:\n${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  });
}
