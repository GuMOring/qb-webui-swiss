import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, loadEnv, type Plugin, type ProxyOptions } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const DEFAULT_DEV_HOST = '127.0.0.1';
const DEFAULT_DEV_PORT = 5173;
const DEFAULT_TEST_QB_TARGET = 'http://127.0.0.1:19091';
const FORBIDDEN_PROD_PORT = '9090';

/**
 * Validate dev proxy target to prevent accidental connections to production qBittorrent (9090)
 * or non-loopback hosts.
 */
function resolveSafeDevApiTarget(rawTarget: string | undefined): string {
  const candidate = (rawTarget || DEFAULT_TEST_QB_TARGET).trim();
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new Error(`[vite.config] Invalid DEV API target URL: "${candidate}"`);
  }

  if (parsed.protocol !== 'http:') {
    throw new Error(
      `[vite.config] 安全拦截：开发环境 API 代理仅允许 http:// 本地回环地址，拒绝 "${candidate}"`,
    );
  }

  if (parsed.hostname !== '127.0.0.1' && parsed.hostname !== 'localhost') {
    throw new Error(
      `[vite.config] 安全拦截：开发环境 API 代理仅允许 127.0.0.1 / localhost，拒绝 "${parsed.hostname}"`,
    );
  }

  const port = parsed.port || '80';
  if (port === FORBIDDEN_PROD_PORT) {
    throw new Error(
      `[vite.config] 安全拦截：开发环境禁止连接生产 qBittorrent 端口 ${FORBIDDEN_PROD_PORT}！请使用隔离测试端口 19091。`,
    );
  }

  return `${parsed.protocol}//${parsed.hostname}:${port}`;
}

/**
 * Normalize production build output permissions (dirs 0755, files 0644)
 * so Alternative WebUI assets are readable by qBittorrent service user and never world-writable.
 */
function normalizeDistPermissions(): Plugin {
  const walkChmod = (dir: string) => {
    if (!fs.existsSync(dir)) return;
    fs.chmodSync(dir, 0o755);
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        walkChmod(full);
      } else if (entry.isFile()) {
        fs.chmodSync(full, 0o644);
      }
    }
  };

  return {
    name: 'normalize-dist-permissions',
    closeBundle() {
      const distRoot = path.resolve(process.cwd(), 'dist');
      walkChmod(distRoot);
    },
  };
}

/**
 * In `pnpm dev:mock` (`vite --mode mock`), hard-block all `/api/*` requests at the dev server layer
 * so mock preview mode can never reach any real qBittorrent instance.
 */
function mockModeApiBlocker(isMockServer: boolean): Plugin {
  return {
    name: 'mock-mode-api-blocker',
    apply: 'serve',
    configureServer(server) {
      if (!isMockServer) return;
      server.middlewares.use((req, res, next) => {
        if (req.url && (req.url === '/api' || req.url.startsWith('/api/'))) {
          res.statusCode = 403;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.setHeader('X-QB-Dev-Proxy-Error', 'mock-mode-blocked');
          res.end(
            JSON.stringify({
              error: 'MOCK_MODE_BLOCKED',
              message: '当前处于 Mock 预览模式（pnpm dev:mock），已禁止发送真实 qBittorrent API 请求。',
            }),
          );
          return;
        }
        next();
      });
    },
  };
}

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd(), '');

  if (command === 'build') {
    if (
      mode === 'mock' ||
      env.VITE_DEFAULT_MOCK === '1' ||
      process.env.VITE_DEFAULT_MOCK === '1'
    ) {
      throw new Error(
        '[vite.config] 安全拦截：禁止在 Mock 模式下执行生产构建！请使用标准 `pnpm build`。',
      );
    }
  }

  const isMockServer = command === 'serve' && (mode === 'mock' || env.VITE_DEFAULT_MOCK === '1');
  const devHost = process.env.QB_DEV_HOST || DEFAULT_DEV_HOST;
  if (command === 'serve' && devHost !== '127.0.0.1' && devHost !== 'localhost') {
    throw new Error(
      `[vite.config] 安全拦截：开发服务默认仅允许监听回环地址 127.0.0.1，拒绝 "${devHost}"`,
    );
  }

  const devPort = Number(process.env.QB_DEV_PORT || DEFAULT_DEV_PORT);
  const devApiTarget =
    command === 'serve' && !isMockServer
      ? resolveSafeDevApiTarget(process.env.QB_DEV_API_TARGET || env.QB_DEV_API_TARGET)
      : null;

  const proxyConfig: Record<string, ProxyOptions> | undefined = devApiTarget
    ? {
        '/api': {
          target: devApiTarget,
          changeOrigin: true,
          secure: false,
          configure(proxy) {
            proxy.on('proxyReq', (proxyReq) => {
              // Keep qBittorrent v5.0.4 native CSRFProtection=true happy in local dev proxy
              proxyReq.setHeader('origin', devApiTarget);
              proxyReq.setHeader('referer', `${devApiTarget}/`);
            });
            proxy.on('proxyRes', (proxyRes) => {
              const setCookie = proxyRes.headers['set-cookie'];
              if (Array.isArray(setCookie)) {
                proxyRes.headers['set-cookie'] = setCookie.map((c) =>
                  c.replace(/;\s*Secure/gi, '').replace(/;\s*Domain=[^;]+/gi, ''),
                );
              }
            });
            proxy.on('error', (_err, _req, res) => {
              if ('writeHead' in res && !res.headersSent) {
                res.writeHead(503, {
                  'Content-Type': 'application/json; charset=utf-8',
                  'Cache-Control': 'no-store',
                  'X-QB-Dev-Proxy-Error': 'test-instance-unreachable',
                });
                res.end(
                  JSON.stringify({
                    error: 'DEV_TEST_INSTANCE_UNREACHABLE',
                    target: devApiTarget,
                    message:
                      `无法连接隔离测试 qBittorrent 实例（${devApiTarget}），开发服务不会连接生产端口 9090。` +
                      '请先执行 `pnpm test:qb:start` 启动测试实例，或执行 `pnpm dev:mock` 进行模拟预览。',
                  }),
                );
              }
            });
          },
        },
      }
    : undefined;

  return {
    base: './',
    plugins: [react(), tailwindcss(), mockModeApiBlocker(isMockServer), normalizeDistPermissions()],
    build: {
      outDir: 'dist/public',
      emptyOutDir: true,
      sourcemap: false,
      assetsInlineLimit: 0,
    },
    server: {
      host: devHost,
      port: Number.isFinite(devPort) && devPort > 0 ? devPort : DEFAULT_DEV_PORT,
      strictPort: true,
      proxy: proxyConfig,
    },
    preview: {
      host: '127.0.0.1',
      port: 4173,
      strictPort: true,
    },
  };
});
