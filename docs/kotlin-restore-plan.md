# 彗星英语 Kotlin 原生还原方案（Jetpack Compose）

> 分支：建议在 React 版合入 `main` 后新开 `kotlin-bai` · 工程：`app/`（与 WebView 外壳同一模块） · 编写日期：2026-12-18
>
> 第一阶段：用 React 重写 H5，产物在 `web-v2/`，方案见 `docs/react-restore-plan.md`。
> 第二阶段（本方案）：用 Kotlin + Jetpack Compose 原生重写界面。后端不动，路由、接口、视觉都以 React 版为准。
>
> **状态（2026-12-19）**：K0–K5 已全部完成（当前分支 `kotlin-bai`，17 个路由全部原生实现），并通过验收报告 `docs/kotlin-acceptance.md` 的复查与修复。§9 的拍板结果：第 1 条最终不需要网页兜底（17 个路由都有原生实现，WebView 外壳仅保留为调试/对照入口）；第 2 条不跟随系统字号（正文与弹层/对话框都不跟随）；第 3 条 React 版保留为调试与兜底入口（`ui/` + `assets/web-v2/`，对应 `.WebShellActivity --es ui web`）；第 4 条暂未升级 Android Studio，沿用已验证的 AGP 9.2.1 / Kotlin 2.2.10 / Compose BOM 2026.02.01；第 5 条按 React 先、Kotlin 后的顺序完成。

---

## 0. 一页看懂

| 项 | 结论 |
|---|---|
| 做什么 | 把 React 版的 17 个路由逐页改写成 Compose 原生界面，外观和交互与 v2 一致 |
| 不做什么 | 不改后端；不加新功能；React 版没做的功能（会员、支付、AI 等），这里也不做 |
| 放在哪 | 同一个 `app` 模块，新增 Kotlin 代码。新入口是 `MainActivity`（Compose）；WebView 外壳 `ReaderActivity` 保留到切换完成 |
| 怎么对照 | 网页版和原生版共用同一套路由：`--es ui web\|native --es start_hash <路由>`，同一路由各截一张图 |
| 怎么保证逻辑一致 | React 的 mapper（`ui/src/api/*.ts`）逐个移植成 Kotlin，两边跑同一批 fixtures，比对同一份期望输出 |
| 顺序 | K0 工具链与骨架 → K1 四个 tab 页 → K2 阅读器与单词本 → K3 互动小说 → K4 次要页面 → K5 打磨与切换（单人约 4~6 周，含 Compose 上手时间） |
| 前置条件 | React 版对应页面已完成，fixtures 覆盖了该页用到的接口 |

### 已在本机验证（2026-12-18，在临时副本里做，仓库没改）

把本项目拷到临时目录，按附录 A 升级工具链并加入 Compose。结果如下：

- **`assembleDebug` 通过。** 现有的 `ReaderActivity.java`（WebView 外壳）和 Kotlin/Compose 代码在同一个模块里一起编译，没有问题。
- **单元测试通过。** 测试直接读取 `ui/src/api/__fixtures__/` 下的 JSON，说明**两端可以共用同一份 fixtures**。
- **开启 R8 后 release 包 1.87MB。** 包里含 Compose、Material3、Navigation、OkHttp、Coil+SVG、DataStore、WebView 外壳和 `web-v2`。引入 Compose 不会让包体明显变大。
- **阅读器要用的关键 API 都能编译：**
  - 可点击文字 `LinkAnnotation`
  - 行内按钮 `InlineTextContent`
  - `ModalBottomSheet`、`BackHandler`
  - 类型安全路由
  - 尺寸换算 `DesignDensity`（见 §4.6）
- **没验证的：** 在模拟器或真机上的实际运行效果。这一项留作 K0 的第一项验收。

### ⚠️ 开工前必须先定的 3 件事

1. **工具链升级会波及 WebView 外壳，`targetSdk` 先别动。**
   Compose 依赖 AndroidX 和 Kotlin，所以必须做三处修改：
   - `android.useAndroidX` 改成 `true`；
   - AGP 从 8.9.2 升到 9.x；
   - `compileSdk` 升到 36。

   但 `targetSdk` 要保持 35，原因有两个：
   - targetSdk 36 后，Android 16 默认开启预测性返回，`onBackPressed()` 不再被调用，`ReaderActivity` 里的网页后退会失效。除非在 manifest 里显式关闭 `enableOnBackInvokedCallback`。
   - `values-v35/styles.xml` 里的 `windowOptOutEdgeToEdgeEnforcement` 会失效，网页会顶到状态栏下面。

   等 K5 退役 WebView 外壳（或者把这两处改完）之后再升 targetSdk。
2. **尺寸必须和 H5 用同一套换算，否则没法逐像素对照。**
   H5 的换算是 `1rem = min(屏宽, 450) / 10`，而且外壳设置了 `setTextZoom(100)`，字号不跟随系统设置。原生界面如果直接用 dp，在 411dp 宽的模拟器上整体会比 v2 小约 9%。
   做法是在根部覆盖 `LocalDensity`，让 375 个设计单位正好等于屏宽（见 §4.6）。之后设计稿上的 `16px` 直接写成 `16.dp` 或 `16.sp`。
3. **以 React 代码为规格，不再回头观察旧版。**
   旧版没有源码，而且已经在删除；React 版有源码：
   - 尺寸和颜色，直接抄 CSS Modules 里的数值；
   - 接口字段的兜底逻辑，直接移植 `ui/src/api/*.ts` 里的 mapper。

   React 阶段还需要补一件事：为 mapper 的输出生成期望结果（golden 文件），Kotlin 端跑同一批用例（见 §4.4）。

---

## 1. 现状

### 1.1 运行链路

```
现在（React 阶段切换完成后）：
ReaderActivity（WebView）
  └─ https://appassets.androidplatform.net/web-v2/index.html → assets/web-v2/（React 版）
       └─ fetch {apiBase}/api/ireading/new_reading/<action> → server.js → SQLite

Kotlin 版：
MainActivity（Compose）
  └─ NavHost（路由与 H5 一致）
       └─ Screen ← ViewModel ← XxxApi（mapper）← ApiClient（OkHttp）
            └─ {apiBase}/api/ireading/new_reading/<action>      ← 后端不变
```

### 1.2 工具链

| 项 | 现在 | Kotlin 版（已验证的组合） |
|---|---|---|
| AGP | 8.9.2 | 9.2.1 |
| Gradle | 8.14 | 9.4.1 |
| Kotlin | 无 | 2.2.10（AGP 9 内置 Kotlin，不需要再单独加 kotlin-android 插件） |
| Compose BOM | 无 | 2026.02.01 |
| compileSdk / targetSdk / minSdk | 35 / 35 / 26 | 36 / **35** / 26 |
| AndroidX | `useAndroidX=false` | `true` |
| 构建脚本 | Groovy | 先保持 Groovy，改动最小；以后可以改成 KTS + version catalog |

- 本机另外两个 Compose 项目（`~/开源/记账本`、`~/android`）用的也是这套版本，Gradle 缓存里都有。
- 截至 2026-12-18，最新稳定版是 AGP 9.5.3、Kotlin 2.5.0、Compose BOM 2026.12.00。较新的 AGP 往往需要较新的 Android Studio 才能同步（本机是 2025.3）。如果想用最新版，先升级 Android Studio，再用它的新建项目模板确认一组能互相配合的版本。

### 1.3 Kotlin 版要接手的外壳职责（`WebShellActivity.java`，桌面别名仍为 `.ReaderActivity`）

| 职责 | 现状 | Kotlin 版 |
|---|---|---|
| 后端地址 | 读取顺序：intent `api_base` → SharedPreferences `reader` → 默认 `http://193.112.22.24:8787`。读到旧值 `10.0.2.2:8787` 时自动改回默认 | 读写同一个 SharedPreferences，两版共用一个设置；**release 包忽略外部传入的 `api_base`，只使用默认地址，仅 debug 包接受外部 `api_base`（便于模拟器本地联调）** |
| 版本切换 | React 阶段切换后，不再有开关 | 加回 `ui` 开关（`web` 或 `native`），持久化保存，K5 前默认 `web`；K5 后桌面入口 `.ReaderActivity` 为指向 `MainActivity` 的 `activity-alias`，网页版走 `.WebShellActivity` |
| 深链 | intent `start_hash` | 解析成原生路由（见 §4.3） |
| 明文 HTTP | manifest 中已设置 `usesCleartextTraffic` | OkHttp 和 Coil 可以直接访问 http 后端 |
| 静态资源 | `/static/*` 由外壳代理到 apiBase | 直接请求 `{apiBase}/static/...`。封面和头像都是 SVG（由 `server.js` 的 `coverSvg()` 生成），图片库需要带 SVG 解码 |
| 应用内更新 | 前台时每 30 秒请求 `/api/app/version`，有新版就下载 APK，通过 `ApkProvider` 安装 | 抽成 `UpdateManager`，配原生弹窗。**切换默认入口之前必须完成，否则已安装的用户收不到后续更新** |
| 离线页 | 加载失败时显示离线页，`ReaderBridge.retry()` 重试 | 每页有自己的出错状态和重试按钮 |
| 系统栏 | 白底、深色图标；关闭了边到边 | 调用 `enableEdgeToEdge()`，自己处理 insets |

### 1.4 React 版可以直接复用的东西

| React 版 | Kotlin 阶段怎么用 |
|---|---|
| `ui/src/app/App.tsx` 路由表 | 原生路由表（§4.3） |
| `ui/src/api/client.ts` | `ApiClient` 的行为规格：GET 与 POST 的用法；`code !== 1` 时报错；`data` 为 null 时原样返回 |
| `ui/src/api/*.ts` 里的 mapper | 逐个移植，字段兜底规则一字不改 |
| `ui/src/api/__fixtures__/`（现有 37 个） | Kotlin 单元测试直接读取（已验证） |
| `ui/tests/*.test.ts` | 用例逐条移植成 Kotlin 测试 |
| `useXxxPage.ts` | ViewModel 的状态和操作清单 |
| `*.module.css`、`styles/tokens.css` | 尺寸、颜色、字号的数值来源 |
| `stores/readerSettings.ts` | 阅读设置的默认值：字号 16（可调范围 14–24），夜间模式和译文默认关闭 |
| v2 截图 | 视觉对照基准 |

需要看旧版原貌时，可以安装 `dist/彗星英语-1.0.12.apk`。它的包名是 `com.mintnovel.app`，能和现在的 App 同时装在一台设备上。

---

## 2. 原则

1. **后端零改动。** 接口、参数、返回格式全部沿用。
2. **React 版就是规格。** 交互、文案、四种状态、返回行为都以 React 版为准，移植过程中不顺手改需求。确实需要改的，两边一起改。
3. **分层一一对应，文件名对得上。** 例如：
   - `api/reader.ts` → `data/ReaderApi.kt`
   - `useReaderPage.ts` → `ReaderViewModel.kt`
   - `ReaderPage.tsx` → `ReaderScreen.kt`

   这样方便对照阅读，以后两边改动也容易同步。
4. **两版并存，逐步切换。** 切换完成前，默认仍然进网页版；原生版通过开关进入。
5. **每页都有四种状态**：加载中、空、出错、有数据。
6. **继续自己写（clean-room）**：不用旧版素材，不用 Apple 字体。

---

## 3. 范围与页面映射

React 版的页面清单见 `docs/react-restore-plan.md` §3。下表列出每页在 Kotlin 中的落点。

| 页面 | 路由 | React 源文件 | Kotlin 落点（`feature/`） | 阶段 |
|---|---|---|---|---|
| 首页·推荐 | `/free-read/recommend` | `HomePage`、`api/home.ts` | `home/HomeScreen`、`HomeViewModel` | K1 |
| 首页·互动小说 | `/free-read/interactive-fiction` | `HomeStoryPage`、`api/story.ts` | `home/HomeStoryScreen` | K1 |
| 书架 | `/my-reading` | `BookshelfPage`、`api/shelf.ts` | `bookshelf/` | K1 |
| 我的 | `/my` | `MinePage`、`api/user.ts` | `mine/` | K1 |
| 阅读器 | `/reading-article?articleId=&bookId=` | `ReaderPage`、`api/reader.ts`、`stores/readerSettings.ts` | `reader/` | K2 |
| 单词本 | `/words-book` | `WordbookPage`、`api/words.ts` | `wordbook/` | K2 |
| 互动小说目录 | `/interactive-fiction/catalogue/:bookId` | `StoryCataloguePage` | `story/` | K3 |
| 互动小说正文 | `/interactive-fiction/stage/:articleId?bookId=&pageId=` | `StoryStagePage` | `story/`（包括纯逻辑的 `StoryEngine`） | K3 |
| 书城 | `/book-mall?activeCategory=&tags=` | `BookMallPage`、`api/book.ts` | `bookmall/` | K4 |
| 书籍详情 | `/book-detail?bookId=` | `BookDetailPage` | `bookdetail/` | K4 |
| 书单详情 | `/book-group-detail?packageId=` | `BookGroupDetailPage` | `bookgroup/` | K4 |
| MintDaily 往期 | `/daily-article` | `DailyArticlePage` | `daily/` | K4 |
| 我的档案 | `/my-file` | `MyFilePage` | `myfile/` | K4 |
| 我的笔记 | `/my-notes` | `MyNotesPage` | `mynotes/` | K4 |
| 已读 | `/my-read-books?showTab=` | `MyReadBooksPage` | `myreadbooks/` | K4 |
| 设置 | `/setting` | `SettingPage` | `setting/` | K4 |
| 搜索 | `/search?keyword=` | `SearchPage` | `search/` | K4（照 React 版的实现做） |

截至 12-18 晚，React 版 M4 还在进行，上表中的源文件可能还会变。Kotlin 开工以 React 对应页面完成为准。

---

## 4. 技术方案

### 4.1 技术栈

| 用途 | 选型 | 说明 |
|---|---|---|
| UI | Jetpack Compose + Material3 | Material3 只用基础组件，外观自己定。声明式写法，最接近 React |
| 导航 | Navigation Compose 2.9（类型安全路由） | 路由类用 `@Serializable` 声明 |
| 状态 | ViewModel + `StateFlow` + `collectAsStateWithLifecycle` | 对应 `useXxxPage` |
| 服务端数据缓存 | 自己写一个轻量的 `QueryCache`（约 150 行） | 对应 TanStack Query：按 key 缓存，调用 `invalidate(前缀)` 触发刷新；key 与 React 版保持一致 |
| 网络 | OkHttp 5，**不用 Retrofit** | 所有接口都是同一种形状（`action` + query 或 body），一个通用的 `request()` 就够了，正好对应 `client.ts` |
| JSON | kotlinx.serialization 的 `JsonElement`，配宽松取值函数 | mapper 可以逐行移植；后端字段类型不稳定时也不会崩 |
| 图片 | Coil 3 + `coil-svg` + `coil-network-okhttp` | 后端的封面和头像都是 SVG |
| 本地存储 | 阅读设置用 DataStore；后端地址和版本开关用 SharedPreferences `reader`（与 Java 外壳共用） | |
| 依赖注入 | 不引入框架，在 `Application` 里手写一个 `AppGraph` | 应用规模小，省掉 Hilt 带来的 kapt/ksp 成本 |
| 测试 | JUnit4、kotlinx-coroutines-test、Turbine；Roborazzi（在 JVM 上做截图测试）；Compose UI Test | |

**为什么不用 XML View：** 项目里本来就几乎没有原生界面（只有更新弹窗）。Compose 是 Google 现在主推的写法，组件化思路和 React 一致，迁移成本最低。

### 4.2 目录结构

```
app/src/main/java/com/pageturn/reader/
├── ReaderActivity.java        WebView 外壳（v2），K5 前保留
├── ApkProvider.java           保留
├── app/        MainActivity.kt、ReaderApp.kt（Application + AppGraph）、AppNavHost.kt、Routes.kt、RouteParser.kt
├── core/
│   ├── network/  ApiClient.kt（对应 client.ts）、ApiException.kt、AssetUrls.kt（对应 assetUrl）、
│   │             JsonExt.kt（str/num/arr）、OnlineWriteGuard.kt
│   ├── query/    QueryCache.kt、UiState.kt
│   ├── prefs/    AppPrefs.kt（api_base、ui_version）、ReaderSettingsStore.kt（DataStore）
│   └── update/   UpdateManager.kt（从 ReaderActivity 抽出来）
├── data/       一个领域一个文件，对应 ui/src/api/*.ts
│   ├── HomeApi.kt  ReaderApi.kt  WordsApi.kt  StoryApi.kt  ShelfApi.kt  BookApi.kt  UserApi.kt
│   └── model/      领域模型（加 @Serializable，字段名与 TS 接口一致）
├── designsystem/
│   ├── Tokens.kt  Theme.kt  DesignDensity.kt
│   └── components/ NavBar  TabBar  Empty  ErrorView  Skeleton  BookCover  Toast
└── feature/    一个路由一个包：XxxScreen.kt + XxxViewModel.kt，外加页面私有的组件

app/src/test/        mapper 契约测试、ViewModel 测试、StoryEngine 测试、Roborazzi 截图测试
app/src/androidTest/ 端到端流程测试（连本地后端）
```

注：旧文档里提到的 `MainActivity.java` 已经改名为 `ReaderActivity.java`。这里的 `MainActivity.kt` 是新建的 Compose 入口。

`core/`、`data/` 和 `StoryEngine` 都不依赖 Android API，可以直接在 JVM 上测试。

### 4.3 路由与入口

**路由类**：字符串路径与 H5 完全一致，由 `RouteParser` 负责双向转换，并配单元测试。

```kotlin
@Serializable data object Recommend                     // /free-read/recommend
@Serializable data object HomeStory                     // /free-read/interactive-fiction
@Serializable data object Bookshelf                     // /my-reading
@Serializable data object Mine                          // /my
@Serializable data class Reader(val articleId: Long, val bookId: Long = 0)
@Serializable data object WordsBook                     // /words-book
@Serializable data class StoryCatalogue(val bookId: Long)
@Serializable data class StoryStage(val articleId: Long, val bookId: Long = 0, val pageId: Long? = null)
@Serializable data class BookMall(val activeCategory: String? = null, val tags: String? = null)
@Serializable data class BookDetail(val bookId: Long)
// 其余页面同理；未知路径跳到 Recommend（对应 App.tsx 中的 `*`）
```

**行为约定**（与 v2 对齐，个别地方按 Android 习惯）：

- **底部 tab**：只在四个 tab 路由上显示（对应 `TabLayout`）。切换 tab 时使用 `popUpTo(Recommend) { saveState = true }` 加 `restoreState = true`，每个 tab 的滚动位置都会保留。
- **返回键**：
  - 二级页返回上一页；
  - 不在首页的 tab，返回首页；
  - 在首页时退出 App。

  v2 中切换 tab 用的是 replace，所以在任何 tab 按返回都会直接退出；这里改成 Android 的习惯做法。
- **深链进入与返回**：
  - 深链只执行一次：`handledHash` 用 `rememberSaveable` 保存；Activity 因进程被杀/系统字号/显示大小重建时不再重复跳转；`MainActivity` 使用 `singleTask`，运行中收到 `onNewIntent` 的新深链通过 `deepLinkToken` 重新执行一次。
  - 深链目标是 tab 路由（`Bookshelf` / `Mine` / `HomeStory`）时，使用与点 tab 相同的导航参数（`popUpTo<Recommend>{saveState=true}` + `launchSingleTop` + `restoreState`），保证点「首页」能回到推荐页。
  - 深链进入互动小说 `StoryStage` / `StoryCatalogue` 时移除起始 `Recommend`，返回栈的根是 `HomeStory`（保留 React 语义：左上返回按钮和系统返回键都回「互动小说」tab）；普通从 HomeStory 进入目录/正文时仍按栈逐级 pop。
  - 「返回首页 / 去阅读」统一走 `handleTabClick(Home)`，不在首页之上再压一层首页；回首页时 `restoreState=false`，避免恢复刚 pop 掉的非 tab 子页状态。
- **弹层**：查词、笔记、目录、设置、答题都使用 `ModalBottomSheet`，按返回键时先关闭弹层。
- **滚动位置**：从阅读器返回列表页时，通过 `rememberLazyListState` 配合 Navigation 的状态保存，恢复原来的滚动位置。书城标签、搜索关键词、已读 tab 等选中状态放 ViewModel 的 `SavedStateHandle`，切换时不重新 navigate 重建页面。

**入口切换**（已落地）：

1. WebView 外壳类已改名 `WebShellActivity`；桌面组件名保持 `.ReaderActivity` 不变，通过 `<activity-alias android:name=".ReaderActivity" android:targetActivity=".app.MainActivity">` 指向原生 `MainActivity` 并持有 LAUNCHER（Android 官方要求启动入口组件名不能改，老用户桌面图标升级后继续打开原生首页）。
2. 网页版调试/对照入口：`adb shell am start -n com.pageturn.reader/.WebShellActivity --es ui web ...`；`force_web=true` 用于未实现页面的兜底（当前 17 路由已全部原生实现，不再需要）。
3. release 包忽略外部 `api_base` 并使用默认后端，debug 包接受 `api_base` 持久化；`WebShellActivity` 同规则。

### 4.4 接口层与双端一致测试

**`ApiClient`**（`client.ts` 的直接移植）：

```kotlin
class ApiClient(private val http: OkHttpClient, private val apiBase: () -> String) {
    /** 对应 request()：返回 envelope.data；data 为 null 时返回 null */
    suspend fun request(
        action: String,
        query: Map<String, Any?> = emptyMap(),
        body: JsonObject? = null,          // 有 body 时用 POST + JSON，否则用 GET
    ): JsonElement? = withContext(Dispatchers.IO) {
        // 1. 拼出 {apiBase}/api/ireading/new_reading/<action>?query（值为 null 的参数跳过）
        // 2. 网络异常 → ApiException(e.message ?: "网络请求失败", action)
        // 3. HTTP 状态码不是 2xx → ApiException("HTTP $code", action)
        // 4. code != 1 → ApiException(message ?: msg ?: "接口返回异常", action)
        // 5. 返回 data（JsonNull 转成 null）
    }
}
```

**逐个移植 mapper：**
- TS 中的 `str()`、`num()`、`arr()` 写成 `JsonElement` 的扩展函数。
- 领域函数一一对应，例如 `getArticleData()` → `ReaderApi.getArticleData()`。

> 注意：不同文件里的辅助函数语义不一样，要分别保留。比如 `reader.ts` 的 `num()` 只认 number 类型，而 `story.ts` 的 `num()` 会把 `"12"` 转成 `12`。这类细节靠下面的测试兜住。

**双端一致测试（golden）：**
1. **React 侧**：加一个测试脚本，用 fixture 模拟 `fetch`，调用领域函数，再把返回结果写成 `ui/src/api/__golden__/<fixture 名>.json`。现有的 `reader.test.ts`、`story.test.ts` 已经在用 fixture 模拟 `fetch`，可以照着写。
2. **Kotlin 侧**：用 OkHttp 拦截器返回同一份 fixture，调用对应的 `XxxApi` 函数，把结果序列化后与 golden 文件比对。比对前先做归一化：去掉值为 null 的字段，忽略 key 的顺序。
3. **共用目录**：在 Gradle 里把 `ui/src/api/__fixtures__` 和 `__golden__` 加进测试资源目录（已验证可行）。

以后 React 改了 mapper，就要重新生成 golden，两边不一致时 Kotlin 测试会立刻报错。

**其他约定：**
- **`AssetUrls.resolve(path)`**：
  1. 把 `/h5/static/` 统一成 `/static/`；
  2. 绝对地址中路径是 `/static/...` 的，也改为指向 apiBase。`server.js` 里有一处写死了 `reading.baicizhan.com/h5/static/cover/201.svg`，就属于这种情况；
  3. 最终拼成 `{apiBase}/static/...`。
- **`OnlineWriteGuard`**（只在 debug 包中启用）：后端是线上共享地址时，拦截所有 POST 请求，并提示“线上后端所有人共用一个用户，调试请连本地后端”。

### 4.5 状态与缓存

```kotlin
sealed interface UiState<out T> {
    data object Loading : UiState<Nothing>
    data object Empty : UiState<Nothing>
    data class Error(val message: String) : UiState<Nothing>
    data class Content<T>(val data: T) : UiState<T>
}
```

- **`QueryCache`**（按 TanStack Query 默认值对齐）：
  - `observe(key) { fetch }` 返回一个 `Flow`；`invalidate(prefix)` 让匹配前缀的 key 重新请求；key 照抄 React 版，例如 `["article", id]`、`["words"]`、`["notes", articleId]`、`["shelf"]`、`["story", "article", id]`。
  - `retry = 1`，重试间隔 **1000ms**；没有旧数据时重试期间状态回到 `Loading`（界面显示骨架屏，不停在错误页）；有旧数据刷新失败保留 `Error(message, data)` 中的旧数据。
  - `staleTime = 30s`；`gcTime = 5 分钟`：没有订阅者 5 分钟后清理缓存条目并取消在途请求。
  - `refetchOnWindowFocus = false`：应用从后台回前台后，每个缓存条目第一次重新订阅跳过一次 staleTime 检查（通过 `ProcessLifecycleOwner` 通知 `onAppForeground()`）。
  - 每次 `observe` 都把条目的 `fetcher` 更新为最新订阅者的函数，避免缓存条目持有已关闭页面的 ViewModel。
  - `structuralSharing`：refetch 成功且内容相等时复用旧对象引用（不触发重复发射/重复上报）。
  - fetcher/mapper 在 `Dispatchers.Default` 上执行（HTTP + JSON 解析不在主线程）。
- **写操作作用域**：`AppGraph.mutationScope`（`SupervisorJob + Dispatchers.Main.immediate`）为应用级作用域；ViewModel 中「请求 + 缓存失效」全部在该作用域执行，不随页面离开/ViewModel 清理而取消；pending / toast 等界面状态仍留在 ViewModel。
- **只做缓存、去重和失效刷新。** 分页缓存和乐观更新先不做，React 版用到了再补。
- **阅读设置**：`ReaderSettingsStore` 基于 DataStore，对外提供 `StateFlow<ReaderSettings>`，默认值与 `readerSettings.ts` 相同；延迟到首次进入阅读器/设置页初始化，避免 `Application.onCreate` 阻塞（ApkProvider 进程也不会读）。

### 4.6 尺寸、颜色、字体

**尺寸换算**（已编译验证）：

```kotlin
/** 与 H5 的 1rem = min(屏宽, 450) / 10 对齐：375 个设计单位 = 屏宽 */
@Composable
fun DesignDensity(content: @Composable () -> Unit) {
    val conf = LocalConfiguration.current
    val base = LocalDensity.current
    val scale = minOf(conf.screenWidthDp, 450) / 375f
    CompositionLocalProvider(
        // 外壳设置了 setTextZoom(100)，原生版同样不跟随系统字号
        LocalDensity provides Density(base.density * scale, fontScale = 1f),
        content = content,
    )
}
```

- **用法**：设计稿和 CSS 里的 `16px`，直接写成 `16.dp` 或 `16.sp`。缩放系数用 `LocalWindowInfo.current.containerSize` 计算（避免依赖 `Configuration.screenWidthDp`）。CSS 里未经过 postcss-pxtorem 的原始 px（阅读器内联字号、MyFile 柱状图高度、`tokens.css :root` 里的 `--radius-*` / `--tab-bar-height`）用 `LocalDesignScale` / `rawCssPx` 换算。
- **弹层（修正原方案错误）**：`ModalBottomSheet` 和 `Dialog` 会新开窗口并按窗口重新设置 `LocalDensity`（设备真实 density + 系统字号），**不会继承外层 `DesignDensity`**。因此必须在弹层/对话框的内容里再包一层 `DesignDensity { ... }`（`ReaderBottomSheet` 的内容与拖拽条、`UpdateHost` 的两个 Dialog 均已包）；`ReaderBottomSheet` 的 maxHeight 在内部用 `LocalWindowInfo.current.containerSize` 与 `WindowInsets.systemBars` 计算，不再手算 scale。
- **系统字号**：与 v2 保持一致，不跟随系统字号（正文与弹层/对话框都已固定 fontScale=1；实测系统字号 1.0 与 1.3 下弹层文字 bounds 完全一致）。阅读器自带 14–24 的字号设置，已经能满足主要需求。

**颜色和间距**：把 `tokens.css` 一比一转成 `Tokens.kt`。

```kotlin
object Tokens {
    val Primary = Color(0xFF00B4AA); val PrimarySoft = Color(0xFFE5F7F6); val PrimaryTint = Color(0xFFD6F3F1)
    val Text = Color(0xFF282828); val TextSecondary = Color(0xFF808080); val TextMuted = Color(0xFFB0B0B0)
    val Bg = Color.White; val BgSubtle = Color(0xFFF7F8FA); val Border = Color(0xFFEEEEEE)
    val FontXs = 11.sp; val FontSm = 12.sp; val FontMd = 14.sp; val FontLg = 16.sp; val FontXl = 20.sp
    val RadiusSm = 4.dp; val RadiusMd = 8.dp; val RadiusLg = 12.dp; val RadiusXl = 16.dp
    val TabBarHeight = 52.dp
}
```

**字体**：
- 正文用系统字体。
- 阅读字体用 `FontFamily.Serif`。`tokens.css` 里写的是 Georgia，但 Android 上没有这个字体，v2 在 WebView 中实际显示的也是系统衬线体，所以两边效果一致。
- 如果想让各设备显示统一，可以再打包一个 OFL 字体（如 Literata）。

**图标**：v2 里的内联 SVG，用 Android Studio 的 Vector Asset 转成 VectorDrawable。不引入 `material-icons-extended`，它体积太大。

### 4.7 阅读器（最复杂的一页）

后端返回的正文**已经分好词**，结构是 `paragraphs[].sentences[].words[]`。其中 `type` 为 0 表示单词、1 表示空格、2 表示标点。所以原生端既不用解析 HTML，也不用自己分词。

| 功能 | v2 的做法 | Compose 的做法 |
|---|---|---|
| 正文 | 段落用 `div`，句子用 `span` | `LazyColumn`，每段是一个 item（key 为段落 id） |
| 点词查词 | 每个词是一个 `button` | 每段拼成一个 `AnnotatedString`，每个单词挂一个 `LinkAnnotation.Clickable` |
| 重点词、已加生词 | class `keyWord`、`starred` | 给对应区间加 `SpanStyle` |
| 句末的「译」「记」按钮 | 行内小按钮 | `appendInlineContent` + `InlineTextContent`（18×18） |
| 句子译文 | `.translation` 是块级元素，插在句子后面 | 段落在展开译文的句子处断开：前半段一个 Text，接一个译文块，再接后半段 |
| 查词、笔记、目录、设置、答题 | 自己写的 BottomSheet，打开时压入一条历史记录 | ViewModel 中用一个 `sheet` 状态控制，配合 `ModalBottomSheet` |
| 阅读时长 | 每 30 秒上报一次；页面隐藏时补报 | 页面在前台时计时，每 30 秒上报；`ON_STOP` 时补报 |
| 字号、夜间、译文开关 | zustand 持久化 | `ReaderSettingsStore` |

**性能**：每段的 `AnnotatedString` 用 `remember(段落, 已加生词, 展开的句子, 字号)` 缓存。展开或收起某一句的译文时，只重建这一段。

### 4.8 互动小说

- **纯逻辑独立出来**：把 `findNextPage()` 和 `useStoryStagePage` 里的状态合成 `StoryEngine`，写成纯 Kotlin 的 `reduce(state, action)`。这些状态包括：当前页、步骤、对话序号、已翻译的句子、是否显示总结。`ui/tests/story.test.ts` 的用例逐条移植过来。
- **副作用放在 ViewModel 里**：包括 `record_node`、`record_jump_entry`、`replay`、`switch_version`，以及跨章节跳转。
- **界面**：对话气泡、旁白、选项、结局卡片。背景图（`bgImg`）用 Coil 加载。

### 4.9 React → Compose 速查

| React / CSS | Compose |
|---|---|
| 组件 + props | `@Composable` 函数 + 参数 |
| `children` | 槽位参数 `content: @Composable () -> Unit` |
| `useState` | `remember { mutableStateOf(…) }`；旋转屏幕后还要保留的状态用 `rememberSaveable` |
| `useEffect(fn, [deps])` | `LaunchedEffect(deps) { … }`；需要清理的用 `DisposableEffect` |
| `useMemo` | `remember(deps) { … }` |
| `useXxxPage()` | `XxxViewModel`，对外暴露 `uiState: StateFlow` |
| `useQuery` / `useMutation` | `QueryCache.observe` / `viewModelScope.launch` + `invalidate` |
| flex 纵向 / 横向，`gap` | `Column` / `Row`，`Arrangement.spacedBy(…)` |
| `position: fixed` 的底栏 | `Scaffold(bottomBar = …)` |
| 长列表 | `LazyColumn` / `LazyVerticalGrid`（一定要给 `key`） |
| `display: none` | `if (visible) { … }` |
| `border-radius` / `box-shadow` | `Modifier.clip(RoundedCornerShape(…))` / `Modifier.shadow(…)` |
| `env(safe-area-inset-*)` | `WindowInsets.safeDrawing` |
| `navigate(url)` / `<Link>` | `navController.navigate(Route)` |
| Toast | 自己画（Snackbar 的外观对不上） |
| Skeleton | 占位块 + `rememberInfiniteTransition` 做呼吸动画 |
| Storybook | `@Preview`，用 fixtures 数据把四种状态都预览出来 |
| Vite 热更新 | Live Edit（模拟器需 API 30 及以上） |

---

### 4.10 发版清单

1. **版本号**：`app/build.gradle` 的 `versionCode` 每次发布必须递增（当前 `2`，`versionName 0.1.0`）；应用内更新按远端 `versionCode > 本机 versionCode` 判断。
2. **启动入口组件名不能变**：桌面 `LAUNCHER` 固定在 `.ReaderActivity`（`activity-alias` → `MainActivity`），不要改别名或把 LAUNCHER 移走；`WebShellActivity` 仅作网页兜底/调试入口。
3. **签名**：使用根目录 `keystore.properties` 指定的 `release/mint-novel-release.jks`（alias `mintnovel`，证书 SHA-256 `0a5170670c69817315061ca019be232571ea222458a94d314a6376c8f1a70057`）；安装更新前客户端会校验下载包签名与当前安装一致。
4. **`server/apk.json` 与 `sha256`**：`versionCode`/`versionName` 与包内一致，`sha256` 填 `shasum -a 256 app-release.apk`（客户端下载后会校验 sha256、文件大小，并用 `PackageManager.getPackageArchiveInfo` 校验包名、versionCode 与签名证书，不匹配会拒绝安装）。
5. **`apkUrl` 限制**：只允许与 `apiBase` 同一 host（客户端会拒绝跨 host 的下载地址）。
6. **后端地址**：release 包忽略外部传入的 `--es api_base` 与旧持久化值，始终使用默认线上地址；本地联调使用 debug 包。
7. **检查**：`./gradlew lintDebug testDebugUnitTest`、`cd ui && npm test`、`./gradlew assembleRelease` 全部通过，release 包 ≤ 5 MB。

## 5. 里程碑

工作量为单人粗估，包含 Compose 上手时间。

| 阶段 | 内容 | 验收标准 | 粗估 |
|---|---|---|---|
| **K0 工具链与骨架** | ① 工具链升级**单独提交**，并在模拟器上确认 v2 照常运行；② `MainActivity` 和 `ui=native` 开关；③ `DesignDensity`、`Tokens`、`Theme`；④ `ApiClient`、`AppPrefs`、`OnlineWriteGuard`；⑤ 搭好 golden 测试流程，先跑通 1 个接口；⑥ `RouteParser`、`NavHost` 骨架，四个 tab 先放占位页；⑦ 用 `am start -W` 和 `dumpsys gfxinfo` 记录 v2 的冷启动时间和滑动基线 | `--es ui native` 能打开原生 tab；v2 不受影响；`./gradlew test` 通过 | 2–3 天 |
| **K1 四个 tab 页** | 首页·推荐（各个区块）、首页·互动小说、书架（4 个 tab 和空状态）、我的 | 与 v2 同一路由的截图一致；四种状态齐全；对应 mapper 的 golden 测试通过 | 4–5 天 |
| **K2 阅读器与单词本** | §4.7 的全部内容；单词本（列表、统计、删除、批量删除） | 能走通“首页 → 文章 → 查词 → 加生词 → 在单词本中看到 → 删除”；阅读时长能正常上报；重启 App 后阅读设置仍在 | 6–8 天 |
| **K3 互动小说** | 列表 → 目录 → 正文 → 选项 → 结局 → 总结；重玩；切换版本 | 能从头玩到结局；再次进入时接着上次的进度；`StoryEngine` 的用例全部通过 | 4–6 天 |
| **K4 次要页面** | 书城、书籍详情、书单、MintDaily 往期、我的档案、我的笔记、已读、设置、搜索 | 点任何入口都不会出现空白页；不再需要 v2 兜底 | 4–5 天 |
| **K5 打磨与切换** | 视觉走查；`UpdateManager` 和原生更新弹窗；开启 R8；冷启动和滑动不差于 K0 记录的基线；只在 `MainActivity` 上开启预测性返回；把 LAUNCHER 移到 `MainActivity`；决定 WebView 外壳和 `web-v2` 是删除还是留作兜底；评估是否升 targetSdk 36；更新 README | §7 全部通过；release 包 ≤ 5MB | 3–4 天 |

合计约 23–31 个工作日，也就是 4~6 周。

---

## 6. 单个页面的还原流程

1. **读 React 版的对应文件**：
   - `pages/XxxPage/*`：页面结构和样式数值；
   - `useXxxPage.ts`：状态和操作；
   - `api/*.ts`：接口和 mapper。
2. **移植 mapper**，一直跑 golden 测试，直到通过。
3. **写 ViewModel**，状态和操作与 `useXxxPage` 一一对应，同时写单元测试。
4. **写 Screen**：先用 `@Preview` 加 fixture 数据把四种状态都做出来，再接真实数据。
5. **在模拟器上截图对照**：

   ```sh
   adb shell am start -S -n com.pageturn.reader/.WebShellActivity --es ui web --es api_base http://10.0.2.2:8787 --es start_hash /my-reading
   adb exec-out screencap -p > ref/my-reading.web.png
   # 原生版请用 debug 包（release 包忽略外部 api_base，始终连接默认后端）
   adb shell am start -S -n com.pageturn.reader/.app.MainActivity --es api_base http://10.0.2.2:8787 --es start_hash /my-reading
   adb exec-out screencap -p > ref/my-reading.native.png
   ```

6. **自测交互**：返回键、弹层、下拉刷新、出错后重试（可以停掉后端试一次）。全部通过后，在 §3 的页面清单中打勾。

---

## 7. 测试与验收

- **每次提交**：运行 `./gradlew lint test`，其中包括 golden 契约测试、ViewModel 测试和 `StoryEngine` 测试。
- **截图回归**：用 Roborazzi 在 JVM 上为关键组件录制基准图，改完样式后自动对比，不需要启动模拟器。
- **端到端测试**：用 Compose UI Test 连接本地后端。
  - 启动后端：`DB_PATH=/tmp/reader-e2e.db node server.js`；
  - 模拟器通过 `--es api_base http://10.0.2.2:8787` 访问宿主机；
  - 覆盖三条流程：
    - 首页 → 文章 → 查词 → 加生词 → 单词本 → 删除；
    - 互动小说从列表一直玩到结局；
    - 书架的加入与移除。
- **每轮开发结束都自测**：装到模拟器上，按 §6 第 5 步截图对照，再把本轮做的流程完整走一遍。
- **兼容性**：
  - API 26 模拟器：需要先下载 API 26 的系统镜像。原生版不依赖 WebView 的版本，这方面比 v2 省心；
  - API 36 模拟器；
  - 一台真机。
- **包体与性能**：release 包不超过 5MB；冷启动和首页滑动不差于 K0 记录的 v2 基线。

---

## 8. 风险与对策

| 风险 | 对策 |
|---|---|
| Compose 上手有成本（前端背景） | 用 §4.9 速查表；从最简单的「我的」页开始；多用 `@Preview` |
| 工具链升级影响现有外壳 | 升级单独提交；升级后先在模拟器上把 v2 冒烟测一遍 |
| targetSdk 36 带来的行为变化（返回键、边到边） | K5 之前保持 35；WebView 外壳退役或改完后再升 |
| React 和 Kotlin 两边逻辑跑偏 | 共用 fixtures；做 golden 契约测试；React 改了 mapper 必须重新生成 golden |
| 后端字段类型不稳定 | 用 `JsonElement` 宽松取值，并保留各文件各自的取值语义 |
| 封面是 SVG | Coil 加上 `coil-svg`（已验证可以编译） |
| 线上后端所有人共用一个用户 | debug 包启用 `OnlineWriteGuard` |
| 切换默认入口后，老用户收不到更新 | 原生 `UpdateManager` 是 K5 的必做项，没做完不切换 |
| 当前 Android Studio 限制了能用的 AGP 版本 | 先用已验证的 9.2.1；想用 AGP 9.5、Kotlin 2.5，就先升级 Android Studio |

---

## 9. 需要你拍板的事

| # | 问题 | 建议 | 拍板结果（2026-12-19） |
|---|---|---|---|
| 1 | 过渡期原生版还没做的页面，是打开 v2 网页兜底（§4.3 第 3 条），还是显示「施工中」？ | 用 v2 兜底。每个阶段做完都能发版，成本约半天 | 最终 17 个路由全部原生实现，不再需要网页兜底；WebView 外壳保留为调试/对照入口 |
| 2 | 是否跟随系统字号？ | 先不跟随，和 v2 保持一致；K5 再评估 | 不跟随系统字号：正文、弹层、对话框全部固定 fontScale=1（B1 已修复并实测 1.0/1.3 一致） |
| 3 | Kotlin 版完成后，React 版怎么处理：保留成网页版、只当规格存档，还是删除？ | K5 时再定。如果保留，`ui/` 可以单独部署成网页版 | React 版保留为调试/兜底入口，构建产物继续打进 `assets/web-v2/` |
| 4 | 开工前要不要升级 Android Studio，用最新的 AGP 和 Kotlin？ | 建议升级。升级后用新建项目模板确认一组版本，再套用到本项目 | 未升级 Android Studio，沿用已验证的 AGP 9.2.1 / Kotlin 2.2.10 / Compose BOM 2026.02.01 |
| 5 | React 和 Kotlin 是严格先后做，还是流水线（React 做完一页，Kotlin 跟一页）？ | 按你说的先后做。React 的 P0 页面都完成后，可以提前开始 K0 | 按 React 先、Kotlin 后的顺序完成 K0–K5 |

---

## 10. 下一步

1. [ ] React 阶段收尾：P0、P1 页面全部完成，fixtures 覆盖所有用到的接口
2. [ ] React 侧加上 golden 生成脚本，输出到 `ui/src/api/__golden__/`
3. [ ] 新开分支（如 `kotlin-bai`），K0 的第一个提交只做工具链升级（附录 A）
4. [ ] 在模拟器上确认升级后 v2 照常运行，再继续 K0 的其余部分

---

## 附录 A：K0 工具链改动（已在临时副本中编译通过）

`gradle/wrapper/gradle-wrapper.properties`：

```properties
distributionUrl=https\://services.gradle.org/distributions/gradle-9.4.1-bin.zip
```

`gradle.properties`：

```properties
android.useAndroidX=true
```

`app/build.gradle`（只列出改动的部分）：

```groovy
plugins {
    id 'com.android.application' version '9.2.1'
    id 'org.jetbrains.kotlin.plugin.compose' version '2.2.10'        // 与 AGP 9.2.1 内置的 Kotlin 版本一致
    id 'org.jetbrains.kotlin.plugin.serialization' version '2.2.10'
}

android {
    compileSdk 36
    defaultConfig { targetSdk 35 }   // 先不动，原因见 §0
    buildFeatures { compose true }
    sourceSets {
        test { resources.srcDir '../ui/src/api/__fixtures__' }   // 与 React 共用 fixtures
    }
}

dependencies {
    implementation platform('androidx.compose:compose-bom:2026.02.01')
    implementation 'androidx.compose.ui:ui'
    implementation 'androidx.compose.foundation:foundation'
    implementation 'androidx.compose.material3:material3'
    implementation 'androidx.compose.ui:ui-tooling-preview'
    debugImplementation 'androidx.compose.ui:ui-tooling'
    implementation 'androidx.activity:activity-compose:1.13.0'
    implementation 'androidx.lifecycle:lifecycle-runtime-compose:2.9.4'
    implementation 'androidx.lifecycle:lifecycle-viewmodel-compose:2.9.4'
    implementation 'androidx.navigation:navigation-compose:2.9.8'
    implementation 'androidx.datastore:datastore-preferences:1.1.7'
    implementation 'org.jetbrains.kotlinx:kotlinx-serialization-json:1.9.0'
    implementation 'com.squareup.okhttp3:okhttp:5.3.2'
    implementation 'io.coil-kt.coil3:coil-compose:3.4.0'
    implementation 'io.coil-kt.coil3:coil-svg:3.4.0'
    implementation 'io.coil-kt.coil3:coil-network-okhttp:3.4.0'
    testImplementation 'junit:junit:4.13.2'
    testImplementation 'org.jetbrains.kotlinx:kotlinx-coroutines-test:1.10.2'
}
```

release 包开启 R8 的配置如下，实测骨架包为 1.87MB：
- `minifyEnabled true`
- `shrinkResources true`
- `proguardFiles getDefaultProguardFile('proguard-android-optimize.txt')`
