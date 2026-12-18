# 彗星英语 H5 前端 React 还原方案

> 分支：`frontend-bai` · 前端工程：`ui/` · 编写日期：2026-12-18
>
> 第一阶段：用 React 重写 WebView 中的 H5。第二阶段：用 Kotlin（Compose）原生重写。
> 本方案只覆盖第一阶段，同时为第二阶段准备好接口契约和页面清单。

---

## 0. 一页看懂

| 项 | 结论 |
|---|---|
| 做什么 | 用自己的 React 代码重写 `app/src/main/assets/web/` 中的旧 H5，视觉和交互对齐旧版核心功能 |
| 不做什么 | 不拷贝旧版压缩代码和素材；不做会员、支付、AI、打卡、导入等后端不支持的功能 |
| 放在哪 | 源码放在 `ui/`，构建产物输出到 `app/src/main/assets/web-v2/`；新旧两套并存，切换完成后再替换旧版 |
| 怎么对照 | 新旧两版使用同一套 hash 路由，用 adb 打开同一路由各截一张图对比 |
| 顺序 | M0 基建 → M1 四个 tab 页 → M2 阅读器与单词本 → M3 互动小说 → M4 次要页面 → M5 打磨与切换（单人约 3~5 周） |

### ⚠️ 开工前必须先改的 3 处

1. **`ui/vite.config.ts` 会清空旧版离线包。** `outDir` 指向 `../app/src/main/assets/web`，且 `emptyOutDir: true`。第一次执行 `npm run build` 就会删除旧版全部 520 个文件。git 可以恢复，但这样对照基准就没了。改为输出到 `web-v2`（见 §4.6）。
2. **外壳给旧版注入的脚本会干扰新页面（见 §1.3）。** 具体有三种情况：
   - class 名包含 `login`、`price`、`vip` 等的元素会被隐藏；
   - 文案命中“登录、注册、试用、¥、优惠……”的按钮会被隐藏；
   - 不在 tab 根路由时，左上角会多出一个悬浮返回按钮。

   新版要在外壳中走一条独立入口，只注入 `__MINT_API_BASE__`（见 §4.6）。
3. **脚手架的路由和页面要按旧版对齐。** 现在的 `/home`、`/bookshelf`、`/mine`、`/article/:id`、`/story` 应改为旧版路径（见 §4.3）。另外，`HomePage` 上的「书籍 / 互动小说 / 文章 / 我的导入」实际是旧版**书架页**的 tab，首页的 tab 应为「推荐 / 互动小说」。

---

## 1. 现状盘点

### 1.1 运行链路

```
MainActivity（WebView）
  └─ 打开 https://reading.baicizhan.com/h5/moon-reading.html   ← 虚拟地址，不走网络
       └─ shouldInterceptRequest 把 /h5/* 映射到 assets/web/*
            └─ React SPA（hash 路由）
                 └─ fetch {__MINT_API_BASE__}/api/ireading/new_reading/<action>
                      └─ server.js → SQLite（mint.db）
```

### 1.2 旧版 H5（只用来对照，不复用）

- 共 520 个文件、36MB：
  - JS 199 个（8.6MB），CSS 100 个（1.5MB）；
  - PNG 12MB，`images/` 2.2MB，SVG 164 个；
  - `fonts/` 22 个字体（11MB）。
- **没有 sourcemap**，无法反推源码，只能按“运行效果 + 接口 + 截图”来还原。
- 约 100 条路由。其中大部分属于会员售卖、带读营、口语、短视频、AI 等本项目用不到的功能。
- 样式使用 CSS Modules（class 形如 `_headerBar_lase1_`）。根字号为 `1rem = 屏宽 / 10`，最大 45px。
- 三个 tab 的根路由（已在模拟器上核实）：
  - 首页：`#/free-read/recommend`
  - 书架：`#/my-reading`
  - 我的：`#/my`

### 1.3 外壳与 H5 之间的约定（`MainActivity.java`）

| 约定 | 现状 | 对新前端的影响 |
|---|---|---|
| 入口 | `START_URL = https://reading.baicizhan.com/h5/moon-reading.html`；可以用 `--es start_hash /xxx` 直接打开某个路由 | 新版改走独立入口；`start_hash` 继续可用，对照截图时会用到 |
| 资源映射 | `/h5/*` 映射到 `assets/web/*`；`ali.bczcdn.com`、`ali.baicizhan.com` 的部分路径也映射到本地 | 新版只用相对路径，不需要 CDN 映射 |
| 本地缺失的资源 | `serveAsset` 返回 null，WebView 会去请求**真实的** reading.baicizhan.com | 新入口对缺失资源直接返回 404 |
| 注入的变量 | `window.__MINT_API_BASE__`、`window.__MINT_APP_VERSION__` | 新版只依赖这两个变量 |
| 注入的垫片 | `bcz_system` 代理对象；UA 末尾追加 `bcz_ma_android_ireading/7990000` | 新版不需要 |
| 净化 CSS | class 包含 `vip`、`membership`、`purchase`、`payAlert`、`paywall`、`groupBuy`、`tryVip`、`login`、`price`（不区分大小写）的元素，一律 `display:none` | 新入口不注入；如果仍走旧入口，必须避开这些 class 名 |
| 净化 JS | 用 MutationObserver 持续扫描。叶子节点的文案命中 `会员|VIP|开通|续费|试用|登录|注册|购买|支付|兑换码|客服|¥|优惠|折扣|特价…` 时，连同最近的 button / a / tab / bar / menu 祖先一起隐藏 | 同上；而且全量扫描本身有性能开销 |
| 悬浮返回按钮 | 每 250ms 检查一次。路由不在 tab 根路由白名单内，并且左上角没有 `aria-label="返回"` 或 class 含 `back` 的元素时，显示一个圆形返回按钮 | 新入口不注入；新版自己实现顶部返回 |
| 系统返回键 | 能后退时执行 `webView.goBack()`，否则退出 | 新版要让历史栈符合预期（见 §4.5） |
| 混合内容 | `MIXED_CONTENT_ALWAYS_ALLOW` + `usesCleartextTraffic` | https 页面可以请求 http 后端 |
| 调试 | `setWebContentsDebuggingEnabled(true)` | 可以在 Chrome 打开 `chrome://inspect` 调试 |

### 1.4 后端契约（`server/server.js`）

- **地址**：`{apiBase}/api/ireading/new_reading/<action>`，约 120 个 action。
- **返回格式**：统一为 `{ code: 1, message: 'success', data }`。**未实现的接口也返回 `{code:1, data:null}`**，所以前端必须把 `data === null` 当作空数据处理。
- **参数位置**：
  - 读接口从 query 读取参数。
  - 写接口从 JSON body 读取参数（已核实 `add_note`、`add_star_word`），不识别表单格式。具体以每个 action 的实现为准。
- **字段命名**：snake_case 和 camelCase 混用（如 `article_id` / `articleId`），由前端在 api 层统一转换一次。
- **CORS**：后端会回显 Origin，并处理 OPTIONS 预检，WebView 中跨域 POST JSON 没有问题。
- **资源地址**：封面等资源由后端拼成绝对地址（`/static/cover/:id.svg` 等）。
- **用户**：固定为 10001。
  - 线上后端 `193.112.22.24:8787` 上**所有人共用这个用户**。开发时只能读线上数据；加生词、写笔记等写操作只发到本地后端。
- **数据**：本地后端没有导入语料时只有示例数据（`seed.js`）；需要完整数据时，用 `import_corpus.py` 导入。
- **搜索**：后端**没有搜索接口**。搜索页要么先补接口，要么暂缓。

### 1.5 `ui/` 脚手架现状

已有：
- Vite 8 + React 19 + TypeScript + React Router 7（HashRouter）+ oxlint；
- `api/client.ts`：请求封装，读取 `__MINT_API_BASE__`；
- `TabLayout` 布局和 5 个占位页。

需要修正：

| # | 问题 | 处理 |
|---|---|---|
| 1 | 构建产物会覆盖旧版 `web/`（见 §0） | 改为输出到 `web-v2/` |
| 2 | 路由名与旧版不一致：悬浮返回按钮会出现在 `/bookshelf`、`/mine` 上，`start_hash` 深链也会失效 | 按 §4.3 改名 |
| 3 | 首页用了书架页的 tab | 首页改为「推荐 / 互动小说」；书架页使用「书籍 / 互动小说 / 文章 / 我的导入」 |
| 4 | `ApiEnvelope.msg` 与后端字段名不一致 | 改为 `message` |
| 5 | 没有设置构建目标，minSdk 26 上的旧 WebView 可能运行不了 | 设置 `build.target`（见 §4.7） |
| 6 | 全局 CSS + BEM 命名，页面多了容易冲突 | 改用 CSS Modules |

---

## 2. 原则

1. **自己写（clean-room）。** 只参考运行效果、截图和接口数据。不拷贝旧版压缩代码，也不把旧版图片和字体放进 `ui/`。
2. **只连自己的后端。** 所有请求都通过 `apiBase()` 发出，代码中不出现任何 baicizhan 域名。
3. **路由沿用旧版 hash 路径。** 这样深链、对照截图、后端数据中的跳转链接都可以直接使用。
4. **新旧并存。** 切换完成之前，旧版 `web/` 保持不动。
5. **每个页面都有四种状态**：加载中、空、出错、有数据，每种状态都要有对应界面。

---

## 3. 范围与页面清单

### P0：核心闭环（M1–M3）

| 页面 | 路由（参数） | 主要接口 | 视觉参考 |
|---|---|---|---|
| 首页·推荐 | `/free-read/recommend` | `get_user_info` `get_settings` `home/today_commend` `home/switch_mint_daily_level` `home/hot_read_books` `home/daily_quote` `home/recommend_novels` `home/monthly_top_novels` `home/book_friend_recommend` `home/daily_free_book` `adv_material/get` | `docs/screenshot-home.png` |
| 首页·互动小说 | `/free-read/interactive-fiction` | `interactive_story/books` | `docs/screenshot-interactive-list.png` |
| 书架 | `/my-reading` | `get_my_bookshelf` `cancel_bookshelf/*` | 4 个 tab，空状态显示「去找书」 |
| 我的 | `/my` | `get_user_info` | 头像、昵称、ID；「我的档案」（阅读水平）；「设置」 |
| 阅读器 | `/reading-article?articleId=&bookId=` | `get_article_data` `get_book_article` `get_knowledge_cards` `query_word_dict` `add_star_word` `add_note` `get_notes` `del_note` `update_reading_time` `submit_article_answer` `submit_article_done` `set_read_mode` | `docs/screenshot-reader.png` |
| 单词本 | `/words-book` | `star_words` `get_my_star_words` `collect_words/statistics` `del_star_word` `batch_del_star_words` | `docs/screenshot-wordbook.png` |
| 互动小说目录 | `/interactive-fiction/catalogue/:bookId` | `interactive_story/version_list` `path_detail` `book_capacities` `book_tasks` | `docs/screenshot-interactive-catalogue.png` |
| 互动小说正文 | `/interactive-fiction/stage/:articleId` | `interactive_story/current_run_state` `record_node` `record_jump_entry` `npc_custom_names` `play_npc_*` `capacity_change` | `docs/screenshot-interactive-stage.png` |
| 章节完成 / 结局 / 总结 | 旧版有 `/chapter/done/:bookId/:articleId/:cardAction`、`/book/done/:bookId`、`/summary?articleId=`，各属于哪个流程，开工时用 inspect 确认 | `interactive_story/story_endings` `summary` `book_done_summary` `replay` `switch_version` | `docs/screenshot-interactive-ending.png` |

### P1：内容发现与个人数据（M4）

| 页面 | 路由（参数） | 主要接口 |
|---|---|---|
| 书城 | `/book-mall?activeCategory=&tags=` | `get_books` `get_tags` `get_grades` `get_book_mall_tags` `get_book_packages` |
| 书籍详情 | `/book-detail?bookId=` | `get_book_info` `get_book_comments` `add_bookshelf/books` |
| 书单详情 | `/book-group-detail?packageId=` | `get_book_package_info` `add_bookshelf/book_packages` |
| MintDaily 往期 | `/daily-article` | `get_daily_list` |
| 我的档案 | `/my-file` | `user_stat_data` `user_stat_detail/*` `user_stat_detail_total` |
| 我的笔记 | `/my-notes` | `get_my_notes` `del_note` |
| 已读 | `/my-read-books?showTab=` | `get_my_read_books` `get_my_done_articles` |
| 设置 | `/setting` | `get_settings` `submit_setting` |
| 搜索 | `/search?keyword=` | **后端没有接口**，先补接口或暂缓 |

### 不做（P2，或者直接砍掉）

以下功能不做：
- 会员、支付、拼团、兑换、薄荷币；
- AI 问答（`ai/*`）；
- 带读营、老师、口语、短视频、打卡计划、挑战；
- 导入书籍（`user_import/*`，后端只返回空数据）；
- 大学和少儿频道、消息中心、问卷和分级测试、分享海报、微信相关功能。

对应入口的处理：顶部薄荷叶计数、信封图标、书架的「我的导入」tab，先隐藏，或者只显示静态空状态。

---

## 4. 技术方案

### 4.1 技术栈

| 用途 | 选型 | 说明 |
|---|---|---|
| 构建 / 框架 | Vite 8 + React 19 + TypeScript | 保留脚手架 |
| 路由 | React Router 7 `HashRouter`，配合 `React.lazy` 按路由拆包 | 脚手架已有 HashRouter |
| 服务端数据 | TanStack Query | 负责缓存、重试和四种状态；写操作后自动刷新 |
| 本地状态 | Zustand，持久化到 localStorage | 保存阅读设置：字号、主题、是否显示翻译 |
| 样式 | CSS Modules + postcss-pxtorem（rootValue 37.5） | 按 375 宽设计稿写 px，自动转成 rem，与旧版尺寸一致 |
| 测试 | Vitest + Testing Library；Playwright（移动端视口） | |
| 不引入 | UI 组件库、lodash、moment 等大库 | 控制包体，外观自己实现 |

### 4.2 目录结构

```
ui/src/
├── app/           App.tsx（路由表）、providers.tsx（QueryClient、ErrorBoundary）
├── api/
│   ├── client.ts      request()：解析返回格式、容忍 null、转换字段
│   ├── types/         各领域的响应类型（以录制的真实响应为准）
│   ├── home.ts  reader.ts  words.ts  story.ts  shelf.ts  book.ts  user.ts
│   └── __fixtures__/  从本地后端录制的 JSON：写类型、跑测试用，以后 Kotlin 版也能用
├── pages/         一个路由一个目录：XxxPage.tsx + XxxPage.module.css + useXxxPage.ts
├── features/      跨页面的业务模块：wordLookup（查词弹层）、notes、readerSettings
├── components/    NavBar（带返回）、TabBar、Empty、ErrorView、Skeleton、BookCover、BottomSheet、Toast
├── stores/        zustand
├── styles/        tokens.css（颜色、字号、间距、圆角）、global.css
└── lib/           native.ts（与外壳交互的唯一入口）、format.ts
```

### 4.3 路由表（与旧版一致）

```
/                                   → 重定向到 /free-read/recommend
/free-read/recommend                首页·推荐        ┐
/free-read/interactive-fiction      首页·互动小说    │ TabLayout（底部 tab）
/my-reading                         书架             │
/my                                 我的             ┘
/reading-article                    阅读器
/words-book                         单词本
/interactive-fiction/catalogue/:bookId
/interactive-fiction/stage/:articleId
/book-mall  /book-detail  /book-group-detail  /daily-article
/my-file  /my-notes  /my-read-books  /setting  /search
*                                   → 重定向到首页
```

### 4.4 接口层约定

- **请求方式**：读接口用 `GET` + query，写接口用 `POST` + JSON body。每个 action 以 `server.js` 中的实际实现为准。
- **返回解析**：`request()` 统一处理。
  - `code !== 1` 时抛出错误，并带上 `message`。
  - `data === null` 时原样返回，由各领域函数转成空数组或空对象。
- **字段转换**：在领域函数里统一转成 camelCase。页面组件不直接接触后端原始字段。
- **缓存刷新**：query key 按领域划分，例如 `['words']`、`['shelf']`、`['article', id]`。写操作成功后刷新相关数据，例如 `add_star_word` 成功后刷新 `['words']`。
- **类型来源**：写一个脚本（如 `ui/scripts/record-fixtures.mjs`），调用本地后端，把各 action 的真实返回存成 `__fixtures__/*.json`，再根据这些数据编写 TS 类型。

### 4.5 交互约定

- **返回键**：系统返回键执行的是 `webView.goBack()`，因此：
  - 底部 tab 之间切换时使用 `replace`，避免返回键在几个 tab 之间来回跳；
  - 打开弹层（查词、笔记、设置面板）时写入一条历史记录，让返回键先关闭弹层；
  - 每个二级页面都放一个自己的顶部返回按钮（`aria-label="返回"`）。
- **滚动位置**：从阅读器返回首页或书架时，恢复列表原来的滚动位置。
- **安全区**：使用 `env(safe-area-inset-*)`，配合 `viewport-fit=cover`。
- **屏幕方向**：只支持竖屏（外壳已锁定竖屏）。

### 4.6 工程与外壳改动

**`ui/vite.config.ts`**

```ts
build: {
  outDir: '../app/src/main/assets/web-v2',   // 不再覆盖旧版 web/
  emptyOutDir: true,                          // 现在只会清空 web-v2
  target: 'chrome80',                         // 按 §4.7 定下的最低 WebView 版本调整
  // 入口只保留 index.html；moon-reading.html 可以删掉
}
```

**`MainActivity.java`（改动量不大）**

1. **新增 v2 入口。** 使用独立的虚拟域名，不再借用 baicizhan 域名，也不会和旧版共享 localStorage：
   `https://appassets.androidplatform.net/web-v2/index.html` → `assets/web-v2/`
2. **用 intent 参数选择版本。** 参数为 `--es ui v2|legacy`，像 `api_base` 一样持久化保存。
   - debug 包默认用 v2；release 包在切换完成前默认用 legacy。
   - 判断是否为 debug 包，使用 `ApplicationInfo.FLAG_DEBUGGABLE`（AGP 8 默认不生成 `BuildConfig`）。
3. **v2 的 HTML 只注入** `__MINT_API_BASE__` 和 `__MINT_APP_VERSION__`，不注入净化 CSS、净化 JS、`bcz_system` 垫片和返回按钮脚本。做法是给 `serveAsset` 增加 `rootDir` 和 `legacyInject` 两个参数。
4. **v2 域名下找不到的文件返回 404 响应**，不回落到网络。
5. **`onReceivedError`** 判断是否显示离线页时，把 v2 域名也算进去。

**对照截图**（同一路由，新旧各截一张）：

```sh
adb shell am start -S -n com.mintnovel.app/.MainActivity --es ui legacy --es start_hash /my-reading
adb exec-out screencap -p > ref/my-reading.legacy.png
adb shell am start -S -n com.mintnovel.app/.MainActivity --es ui v2 --es start_hash /my-reading
adb exec-out screencap -p > ref/my-reading.v2.png
```

**切换完成时（M5）**：
- 删除旧版 `web/`，把 `web-v2` 设为默认入口；
- 删除外壳中的旧注入代码、`bcz_system` 垫片和 CDN 映射；
- 更新 README。

### 4.7 兼容性

- minSdk 26（Android 8）出厂自带的 WebView 版本较老。设备没有通过应用商店更新 WebView 时，现代 JS 语法可能无法运行。
- 先确定最低支持的 WebView 版本（建议 Chrome 80+），据此设置 `build.target`。如果要支持更老的版本，再加 `@vitejs/plugin-legacy`。
- 在 Android Studio 中新建一台 API 26 模拟器，和现有的 API 36/37 模拟器一起做兼容验证。

### 4.8 样式与素材

- **尺寸**：沿用 `1rem = 屏宽 / 10`（最大 45px）。按 375 宽设计稿写 px，由 pxtorem 转换成 rem，就能和旧版逐像素对照。
- **颜色**：主色为 `#00B4AA`，与外壳进度条同色。其余颜色以 `chrome://inspect` 中读到的旧版计算样式为准，统一写进 `tokens.css`。
- **字体**：
  - 中文使用系统字体；
  - 英文阅读字体选开源字体，例如 Inter、Merriweather、Literata 等 OFL 字体；
  - **旧版中的 SF Pro Rounded 和 New York 是 Apple 字体，不能随 App 分发。**
- **图标和插图**：自己绘制 SVG，或使用开源图标集（如 Lucide）。不要从 `assets/web` 复制。

### 4.9 性能预算

| 指标 | 旧版 | 新版目标 |
|---|---|---|
| 离线包总体积 | 36MB | ≤ 5MB（不含字体） |
| 首页首屏 JS（gzip） | — | ≤ 200KB |
| 运行时额外开销 | 净化脚本全量扫描 DOM，外加 250ms 定时器 | 无 |

其他措施：
- 长列表（单词本、书城）使用分页或虚拟列表；
- 图片使用 `loading="lazy"`，并固定宽高；
- 在 `chrome://inspect` 的 Performance 面板中测量两项指标：冷启动到首页可交互的时间、滚动帧率。

---

## 5. 里程碑

工作量为单人粗估。

| 阶段 | 内容 | 验收标准 | 粗估 |
|---|---|---|---|
| **M0 基建** | 修改 vite 输出目录和构建目标；外壳 v2 开关；路由骨架；api 层和 fixtures 录制脚本；tokens；配置 oxlint、类型检查和 vitest 脚本 | 在模拟器上用 `--es ui v2` 能打开新版；四个 tab 可以切换；返回键行为正确 | 1–2 天 |
| **M1 四个 tab 页** | 首页·推荐（各区块）、首页·互动小说、书架（4 个 tab 和空状态）、我的 | 与旧版截图对照，主要区块齐全；四种状态都有 | 3–4 天 |
| **M2 阅读器** | 正文、句子翻译开关、重点词标注、点词查词弹层、加入生词本、笔记、阅读时长上报、答题、完成页；单词本 | 能走通完整流程：首页 → 文章 → 查词 → 加生词 → 在单词本中看到 | 4–6 天 |
| **M3 互动小说** | 列表 → 目录 → 对话 / 旁白 → 选项 → 结局 → 总结；重玩；切换版本 | 能从头玩到结局，并且可以接着上次进度读 | 3–5 天 |
| **M4 次要页面** | 书城、书籍详情、书单、MintDaily 往期、我的档案、我的笔记、已读、设置；搜索（视后端情况而定） | 点任何入口都不再出现空白页 | 3–4 天 |
| **M5 打磨与切换** | 视觉走查；性能达标；API 26 兼容；切换默认入口；删除旧包和旧注入 | §7 全部通过 | 2–3 天 |

---

## 6. 单个页面的还原流程

1. 用 `--es ui legacy --es start_hash <路由>` 打开旧版的对应页面。
2. 在 `chrome://inspect` 中：
   - 用 Elements 面板读取尺寸、颜色、字号；
   - 用 Network 面板记录这一页调用了哪些接口、带了哪些参数。
3. 截图保存到 `ui/reference/`。这些截图只在本地对照用，记得加进 `.gitignore`，不要公开发布。
4. 按“数据 → 结构 → 样式 → 交互”的顺序实现，并先把四种状态都做出来。
5. 用 `--es ui v2` 打开同一路由截图，和旧版对比，修正差异。
6. 在 §3 的页面清单中标记该页已完成。

---

## 7. 测试与验收

- **每次提交**：运行 `oxlint`、`tsc` 和 `vitest`。
- **端到端测试**：使用 Playwright，视口 375×812，本地后端使用临时数据库（`DB_PATH=/tmp/mint-e2e.db`）。覆盖以下流程：
  - 首页 → 文章 → 查词 → 加生词 → 在单词本中看到 → 删除；
  - 互动小说从列表一直玩到结局；
  - 书架的加入和移除。
- **视觉**：P0 页面逐页对照新旧截图，并人工走查。
- **兼容**：在 API 26 模拟器、API 36 模拟器和一台真机上测试。
- **返回键**：在 tab 页、二级页、弹层三种场景下，行为都符合 §4.5。

---

## 8. 为 Kotlin 版做的准备

| React 版 | 对应到 Kotlin / Compose |
|---|---|
| `api/types` + `__fixtures__` | `data class` + 单元测试数据 |
| `api/*.ts` 中的领域函数 | Retrofit 接口 + Repository |
| `useXxxPage()`（返回状态和操作） | `ViewModel` + `UiState`（四种状态） |
| `tokens.css` | Compose Theme |
| §3 的页面清单和路由 | Navigation 路由表 |

因此，React 阶段有一条要求：页面组件只负责渲染，数据获取和业务逻辑全部放在 `useXxxPage` 和 api 层。

---

## 9. 风险与对策

| 风险 | 对策 |
|---|---|
| 没有源码，细节只能靠观察 | 逐页录制接口、截图对照，按页验收 |
| 旧外壳的注入脚本误伤新页面 | v2 使用独立入口，不注入旧脚本 |
| 老 WebView 运行不了 | 设置 `build.target`，并在 API 26 模拟器上测试 |
| 线上后端所有人共用一个用户 | 写操作只发到本地后端 |
| 本地只有示例数据，很多页面是空的 | 导入全量语料；或者把开发代理以只读方式指向线上（`VITE_DEV_PROXY_TARGET`） |
| 后端字段命名不统一 | 在 api 层统一转换 |
| 素材和字体有版权问题 | 用自制或开源素材替换，不使用 Apple 字体 |

---

## 10. 下一步

1. [ ] 修改 `ui/vite.config.ts` 的输出目录（**必须在第一次 build 之前完成**）
2. [ ] 在 `MainActivity` 中增加 v2 入口和版本开关
3. [ ] 路由改名，修正首页和书架的 tab
4. [ ] api 层：把 `msg` 改成 `message`，接入 TanStack Query，编写 fixtures 录制脚本
5. [ ] 开始 M1
