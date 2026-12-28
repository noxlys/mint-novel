# 彗星英语 H5 前端（React + TypeScript + Vite）

React 版 WebView 离线包，按 `docs/react-restore-plan.md` 迁移。源码在 `ui/`，构建输出到 `app/src/main/assets/web-v2/`。原版 H5 保留在 [`assets/web/`](../app/src/main/assets/web/) 供对照，React 构建不会覆盖它，Android 构建也不会将它打入 APK。

## 开发

```sh
# 从仓库根目录启动后端，需先创建 PostgreSQL 数据库
cd server
npm ci
DATABASE_URL=postgresql://127.0.0.1:5432/mint_novel TZ=Asia/Shanghai npm start

# 另开终端，从仓库根目录启动前端
cd ui
npm ci
npm run dev
```

开发代理会把 `/api` 和 `/static` 转发给同一个服务。未设置 `DATABASE_URL` 时沿用 SQLite 基础服务。计时、答题和多版本存档的联调及跨客户端回归见 [PostgreSQL 说明](../server/POSTGRES.md)。

浏览器在 HTTPS 或回环地址下为每个服务保存一份独立设备凭证。Android 内置页面通过只发给应用资源页的消息通道调用原生 ApiClient，网页脚本不接收 Android 的凭证。新设备可在「设置 → 设备同步」输入原设备生成的一次性配对码。清除站点数据或卸载应用前，请先确保另一台设备已能访问原有记录。

可选环境变量：

- `VITE_API_BASE`：直接指定后端地址（开发时一般不用设，走 Vite 代理）
- `VITE_DEV_PROXY_TARGET`：开发代理目标，默认 `http://localhost:8787`

## 脚本

```sh
npm run dev         # 本地开发
npm run build       # 类型检查 + 构建到 ../app/src/main/assets/web-v2
npm run lint        # oxlint
npm run typecheck   # tsc -b
npm test            # vitest
npm run fixtures    # 从本地后端录制接口返回（src/api/__fixtures__/）
```

## 外壳入口

`WebShellActivity` 加载 `https://appassets.androidplatform.net/web-v2/index.html`，离线包来自 `assets/web-v2/`：

```sh
# 启动应用
adb shell am start -S -n com.pageturn.reader/.WebShellActivity --es ui web
# 直接打开某个路由
adb shell am start -S -n com.pageturn.reader/.WebShellActivity --es ui web --es start_hash /my-reading
# 指定后端（模拟器访问宿主机）
adb shell am start -S -n com.pageturn.reader/.WebShellActivity --es ui web --es api_base http://10.0.2.2:8787
```

外壳向内置网页注入服务地址 `__READER_API_BASE__`、应用版本 `__MINT_APP_VERSION__` 和通道标记 `__MINT_NATIVE_API__`。页面通过 `MessagePort` 调用接口，凭证只由 Android 端保管。`/static/*` 由外壳代理到 `apiBase`，缺失资源返回 404。

如果前台 WebView 的渲染进程退出，应用会关闭消息通道并回到对应的原生页面。进行中的写入不会自动重发，请先查看记录再决定是否重试。

## 约定

- 路由沿用旧版 hash 路径：`/free-read/recommend`、`/free-read/interactive-fiction`、`/my-reading`、`/my` 等
- 后端地址：`window.__READER_API_BASE__`（兼容 `__MINT_API_BASE__`）→ `VITE_API_BASE` → 当前域名
- 接口封装：`src/api/client.ts`，统一前缀 `/api/ireading/new_reading/<action>`；返回 `{code, message, data}`，`data === null` 由领域层兜底
- 页面组件只负责渲染，数据获取与业务逻辑放在 `useXxxPage.ts` 和 `src/api/`
- 样式使用 CSS Modules + `postcss-pxtorem`（rootValue 37.5，设计稿宽 375）
- 设计变量集中在 `src/styles/tokens.css`

## 目录

```
src/
├── app/            App.tsx 路由表、providers.tsx（QueryClient、ErrorBoundary）
├── api/            client.ts、领域模块、types、__fixtures__
├── pages/          一个路由一个目录：XxxPage.tsx + XxxPage.module.css + useXxxPage.ts
├── components/     NavBar、TabBar/TabLayout、Empty、ErrorView、Skeleton、BookCover
├── stores/         zustand（阅读设置，持久化到 localStorage）
├── styles/         tokens.css、global.css
└── lib/            native.ts（与外壳交互）、format.ts
```
