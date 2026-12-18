# qb-webui-swiss

**Swiss Editorial Alternative WebUI for qBittorrent (Web API v2)**

一款采用瑞士国际主义排印风格（Swiss Editorial Design）打造的 qBittorrent 纯静态 Alternative WebUI。基于 React 19、TypeScript 与 Tailwind CSS v4 构建，支持桌面端双视图、独立移动端界面、镜像双轨速率波形、单种子限速面板、千级种子虚拟滚动、PT Passkey 默认脱敏以及零外部 CDN 自托管可变字体。

[![License: MIT](https://img.shields.io/badge/License-MIT-E63222.svg)](./LICENSE)
[![qBittorrent](https://img.shields.io/badge/qBittorrent-v5.x%20Web%20API%20v2-111111.svg)](https://github.com/qbittorrent/qBittorrent)
[![React 19](https://img.shields.io/badge/React-19-111111.svg)](https://react.dev/)
[![Tailwind CSS v4](https://img.shields.io/badge/Tailwind%20CSS-v4-111111.svg)](https://tailwindcss.com/)

---

## 界面预览 / Screenshots

### 桌面端 — 浅色编辑视图与镜像双轨波形（Editorial View · Light）
![Desktop Light Editorial View](docs/screenshots/desktop-light.png)

### 桌面端 — 深色详情抽屉与单种子限速（Detail Drawer · Dark）
![Desktop Dark Detail Drawer](docs/screenshots/desktop-dark.png)

### 桌面端 — 专业紧凑表格视图（Compact Table View）
![Desktop Compact View](docs/screenshots/desktop-compact.png)

### 独立移动端界面（Mobile Light & Dark）

| 浅色模式（Light） | 深色模式（Dark） |
| :---: | :---: |
| ![Mobile Light](docs/screenshots/mobile-light.png) | ![Mobile Dark](docs/screenshots/mobile-dark.png) |

---

## 核心特性 / Features

- **瑞士编辑排印体系**：以极简黑白灰与瑞士朱红（Swiss Vermilion `#E63222`）为核心，提供 **设计视图（Editorial）** 与 **专业视图（Compact Table）** 一键切换，兼顾阅读秩序与高密度批量管理。
- **镜像双轨速率波形**：下载速率向上（朱红）、上传速率向下（墨黑/浅灰）实时同步展示 60 秒传输走势，支持一键折叠。
- **完整种子管理与详情抽屉**：
  - 支持磁力链 / `.torrent` 文件添加、启停、强制开始、重新校验、重新汇报、分类与标签管理、顺序下载与首尾优先、删除（可选同时删除文件）。
  - 详情面板涵盖 **常规、Tracker、用户（Peers）、文件树、HTTP 源、单种子限速** 6 大标签页；文件列表支持多级目录折叠、虚拟滚动与单文件优先级调整。
  - **PT 隐私保护**：Tracker URL 中的 Passkey 与认证参数默认脱敏显示，按需手动显隐且切换种子后自动重置。
- **独立移动端体验**：非简单响应式缩放，提供专属移动壳层、底部标签栏、手势底部操作表与移动端独立详情/添加/筛选页面。
- **高性能大列表渲染**：基于 `@tanstack/react-virtual` 实现列表与文件树虚拟化，适配上千个做种任务的流畅浏览。
- **零外部 CDN · 本地自托管字体**：内置 `Geist Variable`、`Geist Mono Variable` 与 `Noto Sans SC Variable` 切片（`.woff2`），纯内网 / 离线环境也可完整呈现排印效果。
- **原生 qBittorrent v5.x 兼容**：全程使用同源相对路径 `./api/v2/...` 与 HTTP-Only SID Cookie，兼容根路径与 Nginx/Caddy 子路径反向代理部署；内置浅色/深色/跟随系统主题切换与首屏防闪烁脚本（`theme-init.js`）。
- **零 Mock 生产构建**：所有演示与调试代码严格隔离在 `import.meta.env.DEV` 分支中，生产构建（`pnpm build`）由 Rollup 静态剔除并通过自动化门禁校验。

---

## 快速安装 / Installation

### 环境要求
- **qBittorrent / qbittorrent-nox**：推荐 `v5.0+`（已在 `v5.0.4` 真机实测通过）
- **构建环境**：Node.js `>= 20` 与 `pnpm`（`9.x`）

### 1. 构建静态产物

```bash
git clone https://github.com/GuMOring/qb-webui-swiss.git
cd qb-webui-swiss
pnpm install
pnpm build
```

构建完成后，纯静态产物位于 `dist/public/` 目录（目录权限 `0755`，文件权限 `0644`，零符号链接）。

### 2. 配置 qBittorrent Alternative WebUI

qBittorrent 要求在 `WebUI\RootFolder` 下存在名为 `public/` 的子目录：

```bash
# 示例部署目录：/opt/qb-webui
sudo mkdir -p /opt/qb-webui
sudo cp -r dist/public /opt/qb-webui/public
```

随后在 qBittorrent WebUI 设置中启用：
1. 打开 **选项（Options）→ Web UI**
2. 勾选 **使用备用 Web UI（Use alternative Web UI）**
3. **文件位置（Files location）** 填写：`/opt/qb-webui`（注意：填写 `public` 的**上级目录**）
4. 保存并刷新浏览器即可。

> **qBittorrent v5.0.4+ 免重启升级与版本化回滚**：
> qBittorrent v5.0.4 会对静态文件进行内存缓存（仅当文件 `mtime` 严格大于缓存时间戳时重新加载）且禁止 `public/` 内部出现符号链接。本仓库内置了基于顶层原子软链接与单调递增 `mtime` 的零重启发布/回滚脚本，详见 [DEPLOYMENT.md](./DEPLOYMENT.md)。

### 3. 反向代理缓存建议（Nginx / Caddy）

如果通过反向代理暴露 WebUI，请确保入口文件不被浏览器强缓存，仅对带内容哈希的 `/assets/*` 启用长期缓存：

- `index.html`、`theme-init.js`、`version.json`：`Cache-Control: no-cache`
- `/assets/*`：`Cache-Control: public, max-age=31536000, immutable`

---

## 本地开发与测试 / Development

完整开发与环境隔离说明请见 [DEVELOPMENT.md](./DEVELOPMENT.md)。

### 1. Mock 预览模式（无需启动 qBittorrent）

```bash
pnpm dev:mock
```

访问 `http://127.0.0.1:5173/`，该模式下开发服务器中间件会拦截全部 `/api/*` 请求，确保零真实网络写操作。支持以下开发环境演示参数（生产构建自动移除）：

- `?dataset=reference` / `?dataset=pt` / `?dataset=idle` / `?stress=1000`
- `?theme=light` / `?theme=dark`
- `?view=editorial` / `?view=compact`
- `?detail=open&tab=general`

### 2. 连接隔离测试 qBittorrent 实例联调

如果本机已安装 `qbittorrent-nox`，可一键启停完全隔离的本地测试实例（监听 `127.0.0.1:19091`，关闭 DHT/PeX/LSD/UPnP/NAT-PMP，数据存放于 `.qb-test-runtime/`）：

```bash
pnpm test:qb:start   # 启动隔离测试实例
pnpm dev             # 启动 Vite 开发服并代理至 127.0.0.1:19091
pnpm test:qb:stop    # 停止测试实例
pnpm test:qb:clean   # 停止并清理临时运行目录
```

### 3. 类型检查、测试与发布前门禁

```bash
pnpm typecheck       # TypeScript 类型检查
pnpm test            # 自动化隔离与 Playwright E2E 回归测试
pnpm release:check   # 完整门禁（类型检查 + 构建 + 零 Mock 扫描 + 静态资源/权限校验 + 回归测试）
pnpm test:release    # 在 /tmp 临时目录模拟完整发布/升级/自动回滚/清理生命周期
```

---

## 技术栈 / Tech Stack

- **UI 框架**：React 19 + TypeScript 5.8 + Vite 6
- **样式系统**：Tailwind CSS v4 + CSS Custom Properties 设计令牌
- **状态管理**：Zustand 5
- **虚拟滚动**：`@tanstack/react-virtual`
- **字体**：`@fontsource-variable/geist`、`@fontsource-variable/geist-mono`、`@fontsource-variable/noto-sans-sc`
- **自动化验证**：Node.js 原生测试脚本 + Playwright

---

## 字体与开源致谢 / Fonts & Third-Party Licenses

本项目内置以下遵循 **SIL Open Font License 1.1 (OFL-1.1)** 的自托管开源字体，完整许可文本随构建产物一并分发于 [`public/licenses/fonts/`](./public/licenses/fonts/)：

- [Geist](https://github.com/vercel/geist-font) & [Geist Mono](https://github.com/vercel/geist-font) — Copyright 2024 The Geist Project Authors (SIL OFL 1.1)
- [Noto Sans SC](https://fonts.google.com/noto/specimen/Noto+Sans+SC) — Google Inc. (SIL OFL 1.1)

---

## 开源协议 / License

本项目源码基于 [MIT License](./LICENSE) 开源。
