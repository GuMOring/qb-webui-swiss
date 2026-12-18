# 开发与隔离测试环境操作指南（DEVELOPMENT）

本项目为纯静态前端 qBittorrent Alternative WebUI（React + Vite + TypeScript + Tailwind CSS）。开发、联调、构建与自动化测试均与生产 qBittorrent 实例及部署目录（默认 `/opt/qb-webui/`）严格隔离。

---

## 一、环境规划与边界

| 角色 | 路径 / 地址 | 用途说明 |
|---|---|---|
| 开发源码目录 | `<project-dir>` | 日常编码、构建、本地测试 |
| 开发前端服务 | `http://127.0.0.1:5173` | Vite 开发服，默认仅监听回环地址 |
| 隔离测试 qb 实例 | `http://127.0.0.1:19091` | 按需启停的独立 `qbittorrent-nox`，独立 profile/配置/下载目录/日志 |
| 生产部署目录 | `/opt/qb-webui/`（可通过参数覆盖） | 仅允许经由显式确认的发布/回滚流程写入 |
| 受保护的生产端口 | `9090` | 开发环境代理与测试脚本默认硬禁止连接，防止误操作生产实例 |

---

## 二、日常开发流程

### 1. 仅预览 UI / 样式 / 交互（Mock 模式）

无需启动 qBittorrent，直接运行：

```bash
pnpm dev:mock
```

- 打开 `http://127.0.0.1:5173/` 直接进入模拟数据预览（使用 `.env.mock`）。
- 三层禁写保护：Store 状态隔离 + 客户端网络拦截 + Vite 开发服中间件直接返回 `403 MOCK_MODE_BLOCKED` 拦截所有 `/api/*` 请求，确保**零真实 qBittorrent 写请求**。
- 支持 URL 演示参数（仅开发环境生效，生产构建已彻底剥离）：
  - `?dataset=reference` / `?dataset=pt` / `?dataset=idle` / `?stress=1000`
  - `?theme=dark` / `?theme=light` / `?view=compact`
  - `?detail=open&tab=general` / `?freeze=1`

### 2. 真实 API 联调（连接隔离测试 qBittorrent）

按需启动独立隔离测试实例，再启动前端开发服：

```bash
# 1. 启动隔离测试实例（监听 127.0.0.1:19091，关闭 DHT/PeX/LSD/UPnP/NAT-PMP）
pnpm test:qb:start

# 2. 查看测试实例状态（可选）
pnpm test:qb:status

# 3. 启动 Vite 开发服（API 代理固定指向 http://127.0.0.1:19091）
pnpm dev
```

访问 `http://127.0.0.1:5173/` 即可联调真实 Web API v2。

- **测试实例未启动时的行为**：`pnpm dev` 绝不会回退或连接受保护的生产端口 `9090`。Vite 代理会返回 `503`（`X-QB-Dev-Proxy-Error: test-instance-unreachable`），界面会明确提示测试实例 `127.0.0.1:19091` 未启动，并指引执行 `pnpm test:qb:start` 或 `pnpm dev:mock`。
- **CSRF 兼容**：Vite 代理会自动将开发环境请求的 `Origin` / `Referer` 改写为 `http://127.0.0.1:19091`，无需削弱测试实例原生的 `CSRFProtection=true`。
- **测试实例零明文密码**：测试实例仅监听 `127.0.0.1:19091` 并启用本地回环免密（`LocalHostAuth=false` + `127.0.0.1/32`），初始化时在内存中生成一次性随机 PBKDF2 哈希写入隔离配置，防止日志打印临时明文密码。

### 3. 测试完成后停止与清理

隔离测试实例**不设置开机自启**，使用完毕后可随时释放资源：

```bash
# 仅停止隔离测试实例（保留临时测试种子与配置，供下次继续）
pnpm test:qb:stop

# 停止并彻底删除隔离测试运行目录（.qb-test-runtime/）
pnpm test:qb:clean
```

- 停止机制：通过 `.qb-test-runtime/instance.pid.json` 读取 PID，并校验 `/proc/<pid>/status`（UID 归属当前用户）与 `/proc/<pid>/cmdline`（精确匹配 `--profile=<隔离目录>`）后才发送 `SIGTERM`，**绝不使用 `pkill` / `killall`**。
- 清理机制：校验真实路径在项目目录或 `/tmp` 内，且校验 `.qb-test-runtime-marker` 归属标识文件匹配当前项目后才执行删除。

---

## 三、构建与自动化测试命令

```bash
# 仅执行 TypeScript 类型检查
pnpm typecheck

# 仅构建生产静态产物至 dist/public（不执行任何部署，不要求 root 权限）
pnpm build

# 运行完整自动化测试套件（安全白名单 + Vite 拦截 + Mock 零写 + 隔离真实 qBittorrent E2E）
pnpm test

# 运行发布前全量门禁检查（typecheck + build + 零 Mock/端口泄露 + 静态资源完整性 + 权限 + pnpm test）
pnpm release:check

# 运行发布/升级/失败自动回滚/清理全链路隔离模拟验证（纯 /tmp 目录，不触碰生产）
pnpm test:release
```

---

## 四、环境变量说明

| 文件 | 模式 | 说明 |
|---|---|---|
| `.env.development` | `pnpm dev` | 开发联调模式（`VITE_DEFAULT_MOCK=0`） |
| `.env.mock` | `pnpm dev:mock` | Mock 预览模式（`VITE_DEFAULT_MOCK=1`，且禁止用于 `vite build`） |
| `.env.production` | `pnpm build` | 生产构建模式（`VITE_DEFAULT_MOCK=0`，Rollup 静态剔除全部 Mock 代码） |

> 严禁在 `.env*` 文件、源码、测试脚本或日志中写入真实账号密码、Cookie、PT Passkey 或生产主机信息。
