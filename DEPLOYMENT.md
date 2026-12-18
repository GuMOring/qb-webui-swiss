# 版本化发布、回滚与平滑迁移说明（DEPLOYMENT）

本文档说明 qBittorrent Alternative WebUI 的轻量级版本化发布机制、qBittorrent v5.0.4 兼容性验证结论、日常发布/回滚命令以及从传统静态目录平滑迁移的完整方案。

---

## 一、qBittorrent v5.0.4 兼容性实测结论

在设计本方案前，已使用隔离环境中的真实 `qbittorrent-nox v5.0.4` 实测软链接、内存缓存及免重启切换行为，得出以下关键结论：

1. **符号链接规则**：
   - `public/` **内部**（如 `public/assets` 或文件级软链接）会被 qBittorrent v5.0.4 拒绝（返回 `500 "Symlinks inside alternative UI folder are forbidden."`）。
   - `WebUI\RootFolder` 顶层的 `public -> releases/<ver>/public` 软链接（且 `releases/<ver>/public/` 内部 **0 符号链接**、全部为实体目录与常规文件）在**未登录态与已登录态**下对 HTML / JS / CSS / SVG / WOFF2 / PNG 全部返回 `200 OK`。
2. **内存文件缓存与回滚陷阱（关键）**：
   - qBittorrent v5.0.4 会在内存中缓存已提供过的 WebUI 静态文件，并且**仅当磁盘文件 `mtime > cachedMtime`（严格大于）时才会重新加载**。
   - 因此，若直接将软链接回滚到构建时间更早的旧版本目录而不刷新 `mtime`，qBittorrent 会继续返回新版本的 `index.html`，而新版本引用的带哈希 JS/CSS 已不存在（返回 `500`），导致**回滚白屏**。
   - **已内置解决方案**：每次发布或回滚执行 POSIX 原子切换（`ln -s` + `rename`）前，脚本都会将目标版本 `public/` 下所有文件的 `mtime` 刷新为严格单调递增时间戳（`max(now, lastSwitchMtimeMs + 2s)`，持久化于 `state/current.json`），从而实现**升级、失败自动回滚、手动回滚全部免重启即时生效**，不中断下载、做种或 Tracker 通信。
3. **带哈希静态资源与旧浏览器页面兼容**：
   - qBittorrent v5.0.4 默认下发 `Cache-Control: no-store`。若前置 Nginx/Caddy 反向代理，须保证 `index.html`、`theme-init.js`、`version.json` 禁用强缓存（`no-cache`），仅 `/assets/*` 可启用长期缓存（`immutable`）。
   - 生产构建保持单入口 JS 包（不产生脆弱的动态业务分片），且自托管 `.woff2` 字体分片按内容哈希命名，纯 UI 升级时字体哈希不变，已打开的旧页面按需加载新汉字切片不会 404。
   - `src/main.tsx` 已内置一次性 `vite:preloadError` 守护（带 `sessionStorage` 防死循环标记），即使未来引入懒加载分片也能在版本切换后平滑自愈刷新。

---

## 二、生产部署目录结构

在 `qBittorrent.conf` 中配置 `WebUI\RootFolder=/opt/qb-webui`（或任意自定义目录，通过 `--deploy-root` 指定）：

```text
/opt/qb-webui/
├── public -> releases/v3.1.2/public      # qBittorrent 实际读取入口（POSIX 原子切换）
├── current -> releases/v3.1.2            # 指向当前版本根目录（含 release.json / SHA256SUMS）
├── releases/
│   ├── v3.1.1/
│   │   ├── public/                       # 100% 实体文件，0 软链接，目录 0755 / 文件 0644
│   │   │   ├── index.html
│   │   │   ├── version.json              # 零敏感信息版本探针（version/commit/buildTimeCst）
│   │   │   ├── theme-init.js
│   │   │   ├── favicon.svg
│   │   │   ├── assets/
│   │   │   └── licenses/
│   │   ├── release.json                  # 版本号、Git Commit、构建时间、SHA256、构建环境、更新说明
│   │   └── SHA256SUMS                    # public/ 全部文件按路径排序的 SHA-256 清单
│   └── v3.1.2/
│       └── ...
├── backups/
│   └── initial-YYYYMMDD-HHMMSS/          # 首次迁移自动保留的原始 public/（永不清理）
│       ├── public/
│       └── backup.json
└── state/
    ├── current.json                      # currentVersion / previousVersion / lastSwitchMtimeMs / history
    └── deploy.log                        # 发布与回滚审计日志（不含任何账号密码、Cookie、Passkey）
```

---

## 三、统一发布与回滚命令

> **关于 `pnpm deploy` 的重要提示**：在 `pnpm v9` 中，`pnpm deploy` 是 pnpm 内置的 workspace 子命令；执行本项目发布脚本请使用 **`pnpm run deploy -- <version>`** 或无冲突别名 **`pnpm release:deploy -- <version>`**。其余命令均可直接 `pnpm <command>` 调用。

### 1. 发布前完整检查（普通用户，零生产写入）

```bash
pnpm release:check
```

依次执行 6 项强制门禁，任意一项失败立即终止：
1. `tsc --noEmit` 类型检查
2. `vite build` 生产构建（仅生成 `dist/public`）
3. Mock / 开发端口 `19091` / 硬编码端口 / SourceMap 零残留扫描
4. 静态资源完整性检查（`index.html` 引用、CSS 字体切片、零外部 CDN）
5. 权限与符号链接检查（0 软链接、目录 `0755`、文件 `0644`）
6. 核心自动化回归测试（`pnpm test`）

### 2. 生成待发布版本（本地暂存至 `.release-staging/<version>`）

```bash
pnpm release:prepare -- v3.1.2 --notes "版本更新说明"
```

- 自动执行完整 `release:check`，禁止覆盖已存在的版本号。
- 生成 `release.json`（含版本号、Git Commit、构建时间、SHA256、Node/pnpm/Vite/React 依赖版本、更新说明）与 `SHA256SUMS`。

### 3. 查看版本列表（只读）

```bash
pnpm releases
```

展示目标部署目录当前激活版本、上一回滚目标、全部历史版本及本地 `.release-staging/` 待发布版本。

### 4. 发布指定版本（默认拒绝未确认的生产写入）

以下命令中的 `http://127.0.0.1:<qb-port>` 请替换为你的 qBittorrent WebUI 监听地址（默认端口通常为 `8080`）：

```bash
# 第一步：Dry-run 预演（不写入任何文件）
pnpm run deploy -- v3.1.2 --health-url http://127.0.0.1:<qb-port> --dry-run
# 或使用无冲突别名：
pnpm release:deploy -- v3.1.2 --health-url http://127.0.0.1:<qb-port> --dry-run

# 第二步：确认执行生产发布（需显式 --confirm-prod 并交互输入版本号二次确认）
pnpm run deploy -- v3.1.2 --health-url http://127.0.0.1:<qb-port> --confirm-prod
```

- 发布流程：校验暂存包 SHA256/权限/无 Mock -> 校验目标版本不存在（禁止覆盖已有版本）-> 拷贝至独立目录 `releases/<ver>` -> 单调递增 `mtime` -> POSIX 原子切换 `public` 与 `current` -> 自动执行健康检查（验证 `/`, `/version.json`, `/theme-init.js`, `/favicon.svg`, `/assets/*` 全部 `200 OK` 且版本一致）。
- **自动回滚**：若发布后健康检查失败，自动单调递增上一版本 `mtime` 并原子切回上一可用版本（或初始备份），同时重新校验健康状态。

### 5. 一键回滚

```bash
# 预演回滚至上一版本
pnpm rollback -- --health-url http://127.0.0.1:<qb-port> --dry-run

# 确认回滚至上一版本（需交互输入目标版本号）
pnpm rollback -- --health-url http://127.0.0.1:<qb-port> --confirm-prod

# 回滚至指定历史版本
pnpm rollback -- v3.1.1 --health-url http://127.0.0.1:<qb-port> --confirm-prod
```

### 6. 单独清理历史旧版本（保留最近 5 个）

```bash
# 预演清理
pnpm release:prune -- --keep 5 --dry-run

# 确认执行清理
pnpm release:prune -- --keep 5 --confirm-prod
```

- 严格保护：**当前激活版本**、**上一回滚目标**、**最近 5 个版本** 以及 **`backups/` 下的初始备份** 均不会被删除。

---

## 四、从传统静态目录平滑迁移

如果你已有非版本化的 `/opt/qb-webui/public` 实体目录并正在运行 `qbittorrent-nox`：

### 迁移特点
- **无需修改 `qBittorrent.conf`**（`WebUI\RootFolder` 保持 `/opt/qb-webui`）。
- **无需重启 `qbittorrent-nox` 服务**，不中断正在进行的下载、做种及 Tracker 通信。
- 首次切换时自动将原 `/opt/qb-webui/public` 完整移至 `/opt/qb-webui/backups/initial-<时间戳>/public` 作为永久初始备份；切换窗口 `< 1 ms`，后续升级与回滚均为单次 `rename()` 原子替换。

### 权限规划（拒绝 `chmod 777`）
- 日常开发与 `pnpm release:prepare` 均以普通用户运行，**无需 root**。
- 写入 `/opt/qb-webui` 时推荐以下两种权限模式之一：
  - **推荐模式 A（最小权限只读防护）**：执行部署/回滚时通过 `sudo` 运行发布命令，使 `/opt/qb-webui` 及 `releases/` 归属 `root:root`（目录 `0755`、文件 `0644`），运行 qBittorrent 的服务账户仅可读不可写。
  - **可选模式 B（服务同属主）**：通过 `sudo -u <qb-user>` 执行发布命令，保持 `<qb-user>:<qb-user>`（目录 `0755`、文件 `0644`）。

### 首次迁移操作步骤

```bash
# 1. 生成首个版本化发布包（普通用户，零生产触碰）
pnpm release:prepare -- v3.1.2 --notes "Initial versioned release"

# 2. 预演生产首次迁移（只读，不修改 /opt/qb-webui）
pnpm run deploy -- v3.1.2 --health-url http://127.0.0.1:<qb-port> --dry-run

# 3. 正式执行首次迁移（交互确认输入 v3.1.2；自动备份原 public/ 并原子切换 + HTTP 健康检查）
sudo env PATH="$PATH" pnpm run deploy -- v3.1.2 --health-url http://127.0.0.1:<qb-port> --confirm-prod

# 4. 核查版本状态与权限（验证服务账户可读且零全局可写文件）
pnpm releases
sudo -u <qb-user> test -r /opt/qb-webui/public/index.html && echo "READABLE_OK"
find /opt/qb-webui/releases -perm /002 | wc -l   # 必须为 0
```

### 应急回退预案

1. **回退至迁移前原始备份**（无需重启 qBittorrent）：
   ```bash
   ls -la /opt/qb-webui/backups/
   sudo rm -f /opt/qb-webui/public
   sudo cp -a /opt/qb-webui/backups/initial-<时间戳>/public /opt/qb-webui/public
   sudo find /opt/qb-webui/public -type f -exec touch {} +
   ```
2. **临时回退至 qBittorrent 官方自带 WebUI**：
   - 停止 `qbittorrent-nox` 服务，编辑 `qBittorrent.conf` 将 `WebUI\AlternativeUIEnabled=false`，再重新启动服务即可恢复官方默认界面。
