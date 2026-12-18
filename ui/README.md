# 彗星英语 H5 前端（React + TypeScript + Vite）

React 版 WebView 离线包，按 `docs/react-restore-plan.md` 迁移。旧版 `app/src/main/assets/web/` 保持不动，新版输出到 `app/src/main/assets/web-v2/`。

## 开发

```sh
# 1. 启动本地后端（另开终端）
cd ../server && node server.js

# 2. 启动前端，/api 和 /static 代理到 http://localhost:8787
cd ../ui && npm run dev
```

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

## 外壳切换

外壳通过 `ui` intent 参数选择入口，并持久化到 SharedPreferences。**默认走旧版**，只有显式传 `ui v2` 才启用新版：

```sh
# 新版（显式开启）
adb shell am start -S -n com.pageturn.reader/.ReaderActivity --es ui v2 --es start_hash /my-reading
# 切回旧版（默认）
adb shell am start -S -n com.pageturn.reader/.ReaderActivity --es ui legacy --es start_hash /my-reading
# 指定后端（模拟器访问宿主机）
adb shell am start -S -n com.pageturn.reader/.ReaderActivity --es ui v2 --es api_base http://10.0.2.2:8787
```

v2 入口：`https://appassets.androidplatform.net/web-v2/index.html`，只注入 `__READER_API_BASE__` / `__MINT_APP_VERSION__`，不带旧版的净化脚本和悬浮返回按钮；`/static/*` 由外壳代理到 `apiBase`。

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
