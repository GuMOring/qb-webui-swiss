# qb-webui-swiss

一个极简、耐看、好用的 **qBittorrent 第三方 WebUI**。

以黑白灰与一点朱红为主色调，主打清晰的信息层级与流畅的大列表体验。同时提供**桌面端**与**独立设计的移动端界面**，支持亮/暗色模式、离线自托管字体，直接解压就能用，无需额外部署后端。

[![License: MIT](https://img.shields.io/badge/License-MIT-E63222.svg)](./LICENSE)
[![qBittorrent v5.x](https://img.shields.io/badge/qBittorrent-v5.x-111111.svg)](https://github.com/qbittorrent/qBittorrent)
[![Release](https://img.shields.io/github/v/release/GuMOring/qb-webui-swiss?color=111111)](https://github.com/GuMOring/qb-webui-swiss/releases)

---

## 界面预览

### 桌面端 — 浅色主视图
![桌面端浅色主视图](docs/screenshots/desktop-light.png)

### 桌面端 — 深色模式与种子详情
![桌面端深色模式与种子详情](docs/screenshots/desktop-dark.png)

### 桌面端 — 紧凑表格视图（适合批量管理）
![桌面端紧凑表格视图](docs/screenshots/desktop-compact.png)

### 移动端（浅色 / 深色）

| 浅色模式 | 深色模式 |
| :---: | :---: |
| ![移动端浅色](docs/screenshots/mobile-light.png) | ![移动端深色](docs/screenshots/mobile-dark.png) |

---

## 主要特点

- **两种桌面视图随心切换**：默认「设计视图」清爽易读，一键切到「专业视图」即可像传统表格一样高密度批量筛选和管理种子。
- **实时速率波形图**：顶部直观展示最近 60 秒的速度走势——红色向上是下载，深色向下是上传，随时可以收起省空间。
- **常用功能齐全**：添加磁力链 / `.torrent` 文件、启停、强制开始、校验、分类与标签、单种子上传/下载限速、文件树按目录勾选优先级、RSS、搜索、日志和 qBittorrent 设置。
- **照顾 PT 用户习惯**：Tracker 链接里的 Passkey 默认自动打码隐藏，需要时再手动点击查看，切到别的种子自动恢复隐藏，截屏不怕泄露。
- **专门设计的手机端**：不是把电脑页面硬塞进小屏幕，而是独立排版——底部导航、弹窗操作、单手管理种子都很顺手。
- **千级种子也流畅**：列表和文件树都做了虚拟滚动，挂着上千个保种任务也不会卡顿。
- **纯本地离线可用**：内置中英文字体和全部静态资源，不依赖任何外部 CDN，内网、NAS、离线环境打开即用，且支持 Nginx / Caddy 子路径反代。

---

## 安装与使用

> 推荐使用 **qBittorrent v5.0 及以上版本**（已在 v5.0.4 实测通过）。

### 方式一：直接下载成品包（推荐，无需安装 Node.js）

1. 前往 [Releases 页面](https://github.com/GuMOring/qb-webui-swiss/releases) 下载最新版本的 `qb-webui-swiss-v*.tar.gz`。
2. 解压到一个目录，例如 `/opt/qb-webui`，确保解压后的目录结构为：
   ```text
   /opt/qb-webui/
   └── public/
       ├── index.html
       ├── assets/
       └── ...
   ```
3. 打开你当前的 qBittorrent WebUI：
   - 进入 **选项（Options）→ Web UI**
   - 勾选 **使用备用 Web UI（Use alternative Web UI）**
   - **文件位置（Files location）** 填入：`/opt/qb-webui`
     > 注意：填的是 `public` 文件夹的**上一级目录**，不要填 `/opt/qb-webui/public`。
4. 点击保存，刷新浏览器即可看到新界面。

<details>
<summary>常见问题与小贴士（Docker、反代缓存、恢复官方界面）</summary>

- **Docker 部署**：把解压好的目录挂载进容器（例如 `-v /你的宿主机路径/qb-webui:/config/qb-webui:ro`），然后在 Web UI 设置里填容器内路径 `/config/qb-webui` 即可。
- **使用了 Nginx / Caddy 反向代理**：建议不要强缓存 `index.html`、`theme-init.js` 和 `version.json`（设为 `Cache-Control: no-cache`），`/assets/*` 则可以放心长期缓存，这样后续升级界面不会出现旧缓存错乱。
- **想恢复 qBittorrent 官方默认界面**：如果改错路径进不去页面，只需编辑 `qBittorrent.conf`，把 `WebUI\AlternativeUIEnabled=true` 改为 `false` 并重启 qBittorrent 即可。
- **想免重启平滑升级和一键回滚**：项目内置了面向 Linux 服务器的版本化发布与回滚脚本，详见 [DEPLOYMENT.md](./DEPLOYMENT.md)。

</details>

---

### 方式二：从源码自行构建

需要 Node.js `>= 20` 和 `pnpm`：

```bash
git clone https://github.com/GuMOring/qb-webui-swiss.git
cd qb-webui-swiss
pnpm install
pnpm build
```

构建完成后，将生成的 `dist/public` 目录放到你的部署目录（如 `/opt/qb-webui/public`），再按上方方式一的第 3 步启用即可。

---

## 本地预览与开发

只想先看看界面效果、不想连真实 qBittorrent？直接运行模拟模式：

```bash
pnpm install
pnpm dev:mock
```

打开浏览器访问 `http://127.0.0.1:5173/` 即可体验（使用内置模拟数据，不会发出任何真实请求）。

常用预览参数示例（直接拼在网址后面即可）：
- `?theme=dark` / `?theme=light`：切换深浅色
- `?view=compact`：切换到紧凑表格视图
- `?dataset=pt` / `?stress=1000`：查看多分类 PT 数据或 1000 条种子压力列表

如果你希望连接本地隔离的 qBittorrent 实例联调或运行自动化测试，请查阅 [DEVELOPMENT.md](./DEVELOPMENT.md)。

---

## 技术栈与开源协议

- **技术栈**：React 19 · TypeScript · Vite · Tailwind CSS v4 · Zustand · `@tanstack/react-virtual`
- **内置字体（SIL OFL 1.1）**：[Geist](https://github.com/vercel/geist-font)、[Geist Mono](https://github.com/vercel/geist-font)、[Noto Sans SC](https://fonts.google.com/noto/specimen/Noto+Sans+SC)（完整字体许可位于 [`public/licenses/fonts/`](./public/licenses/fonts/)）
- **开源协议**：本项目采用 [MIT License](./LICENSE) 开源。
