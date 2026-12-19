# Kotlin 原生版验收报告（2026-12-19）

- **验收对象**：分支 `kotlin-bai`，提交 `42c3724`（K0–K5 全部完成之后）
- **对照文档**：[`kotlin-restore-plan.md`](kotlin-restore-plan.md)（方案）、[`kotlin-k5-report.md`](kotlin-k5-report.md)（实现方的报告）
- **结论**：**有条件通过。** 可以内测；推给已安装 0.0.1 的老用户之前，必须先处理 [§3 A 组](#a-发版前必须处理p0) 的 3 件事。

问题编号说明：

| 组 | 含义 | 来源 |
|---|---|---|
| A | 发版前必须处理 | 代码 + 发版流程 |
| B | 模拟器上已确认的 bug | 实机复现 |
| C | 代码审查发现 | 对照 React 逐行阅读，**未实机复现** |
| D | 方案里有、但没落实的 | 对照方案 §5–§9 |
| E | 方案文档本身要更新的 | — |

每一条都写了“位置 / 现象 / 改法 / 怎么验收”，可以直接拿去逐条修。

---

## 1. 验收方法

| 项目 | 做法 | 结果 |
|---|---|---|
| 单元测试 | `./gradlew testDebugUnitTest --rerun` | 70 个，0 失败 |
| lint | `./gradlew lintDebug` | 0 error，63 warning（大多是依赖版本、硬编码文案，见 §6） |
| React 测试 | `cd ui && npx vitest run` | 56 个，0 失败 |
| golden 是否过期 | `cd ui && npm run golden` 后 `git status` | 无差异，未过期 |
| release 包 | `./gradlew assembleRelease` | 2,427,336 字节（≤ 5MB） |
| 实机 | Pixel_API_36 模拟器 + 临时本地后端（数据库放在 `/tmp`） | 见 §2、§3 B 组 |
| 代码审查 | 分 4 块：核心层与外壳 / 阅读器与单词本 / 互动小说 / 其余页面，每块都对照对应的 React 代码 | 见 §3 C 组 |

本地后端启动方式（不会碰仓库里的数据库）：

```sh
cd server && DB_PATH=/tmp/reader-e2e.db node server.js
# App 侧每次启动都要带上 api_base，否则会自动改回线上地址（与旧外壳行为一致）
adb shell am start -S -n com.pageturn.reader/.app.MainActivity --es api_base http://10.0.2.2:8787
```

---

## 2. 已通过的项目

| 项目 | 结果 |
|---|---|
| 17 个路由 | 全部原生实现，`isRouteImplemented` 全为 true，不需要网页版兜底 |
| K2 主流程 | 首页 → 文章 → 查词 → 加入生词本 → 单词本里看到 → 批量删除，全部走通；`add_star_word`、`batch_del_star_words` 请求正确 |
| 阅读时长 | 每 30 秒上报一次 `update_reading_time`，离开页面时也会上报 |
| 返回键 | 书架 → 返回到首页 → 再返回退出；有弹层时先关闭弹层 |
| 断网 | 停掉后端后显示「加载失败 / 重新加载」，后端恢复后点重新加载成功 |
| 进程被杀后恢复 | 从最近任务回来，能恢复到原来的二级页（书城），后端地址也保持不变 |
| 应用内更新 | 让后端返回 versionCode 2：弹窗 → 下载 → 跳转到「允许安装未知应用」，都正常 |
| 系统字号 | 页面本身不跟随系统字号，符合方案 §9 第 2 条的建议（但弹层会跟随，见 B1） |
| 性能 | 冷启动 0.3–0.9 秒（网页版约 1.35 秒）；首页滑动卡顿帧 4.6%（网页版 25%） |
| 接口一致性 | 4 块审查都确认：每个用户操作调用的接口、参数、请求方法、缓存失效 key 都与 React 一致 |
| 工具链 | 升级单独提交（`49294f1`）；targetSdk 保持 35；预测性返回只在 `MainActivity` 开启 |

---

## 3. 问题清单

### A. 发版前必须处理（P0）

#### A1. 版本号还是 1
- **位置**：`app/build.gradle:23-24`（`versionCode 1` / `versionName '0.0.1'`）
- **现象**：应用内更新的判断条件是远端 versionCode 大于本机（`core/update/UpdateManager.kt:134`）。老用户装的就是 versionCode 1，按现在的版本号发布，他们永远收不到这一版。
- **改法**：发版前把 versionCode 改成 ≥ 2，versionName 建议改为 `0.1.0`。同时在 README 里加一份发版清单（版本号、签名、`server/apk.json` 里的 sha256）。
- **验收**：本地后端配好新包和 `apk.json` 后，装着旧包的模拟器能弹出更新提示。
- **状态**：已修复（提交 `3251c61`）。`versionCode 2` / `versionName 0.1.0`，README 已补发版清单；已实测从 `dist/彗星英语-0.0.1.apk` 覆盖升级后版本为 2/0.1.0，桌面入口仍解析为 `.ReaderActivity`。

#### A2. 桌面入口的组件名变了
- **位置**：`app/src/main/AndroidManifest.xml`（LAUNCHER 从 `.ReaderActivity` 移到了 `.app.MainActivity`）；`ReaderActivity.java:115`（`ui` 开关默认值是 `"web"`）
- **现象**：桌面图标记录的是组件名。老用户升级后，有的桌面会直接删掉图标；不删的会继续打开仍然对外开放的 `ReaderActivity`。而 `ui` 默认是 `web`，于是这些用户一直停在网页版，进不了原生界面。Android 官方也要求启动入口的组件名不要改（“Things That Cannot Change”）。
- **改法**（二选一，推荐第 1 种）：
  1. 把 Java 类 `ReaderActivity` 改名（例如 `WebShellActivity`），再加一个名叫 `.ReaderActivity` 的 `<activity-alias>` 指向 `.app.MainActivity`，带上 LAUNCHER。这样组件名不变，打开的是原生界面。README 里的 adb 命令要同步改。
  2. 最小改动：把 `ReaderActivity` 的默认值改成原生，只有显式传 `--es ui web` 或 `force_web=true` 才打开网页版。这种做法挡不住“桌面图标被删掉”的情况。
- **验收**：在干净的模拟器上装 `dist/彗星英语-0.0.1.apk`，把图标拖到桌面，再 `adb install -r` 装新包，点桌面图标应进入原生首页。
- **状态**：已修复（提交 `3251c61`，采用方案 1）。`ReaderActivity` 类改名 `WebShellActivity`，`.ReaderActivity` 为指向 `MainActivity` 的 activity-alias 并持有 LAUNCHER；已实测 `cmd package resolve-activity` 解析为 `com.pageturn.reader/.ReaderActivity`，启动打开 `MainActivity`；从 0.0.1 覆盖升级入口不变。README 中网页版 adb 命令改走 `.WebShellActivity`。

#### A3. 更新通道没有校验（旧外壳就有，入口切换后暴露面变大）
- **位置**：`app/MainActivity.kt:38` → `core/prefs/AppPrefs.kt:15-17`（外部传入的 `api_base` 会被永久保存）；`core/update/UpdateManager.kt`（只校验文件大小，没有 sha256 和签名校验）
- **现象**：
  - `MainActivity` 是对外开放的入口，设备上任何 App 都能带一个 `api_base` 启动它，之后所有请求和更新检查都会发到那个地址。
  - 默认后端是明文 HTTP，同一网络里的人也能篡改响应。
  - 服务端已经返回了 `sha256`（`server/server.js:345`），客户端没有用。
  - 有一点能减轻风险：系统安装器会拒绝签名不同的同包名更新。所以实际风险主要是伪造的更新弹窗诱导用户装别的 App，以及下载损坏的包。
- **改法**：
  1. release 包忽略外部传入的 `api_base`，只在 `BuildConfig.DEBUG` 时接受；
  2. 服务端返回了 sha256 时，下载后先校验；
  3. 安装前用 `PackageManager.getPackageArchiveInfo(..., GET_SIGNING_CERTIFICATES)` 检查包名、versionCode 和签名证书都与本机一致；
  4. `apkUrl` 只允许和 apiBase 同一个 host。
- **验收**：release 包带 `--es api_base http://example.invalid` 启动，后端地址不变；把 sha256 改错，客户端拒绝安装并给出提示。
- **状态**：已修复（提交 `3251c61`）。release 的 `AppPrefs` 与 `WebShellActivity` 均忽略外部 `api_base` 并使用默认线上后端，仅 debug 接受；`UpdateManager` 增加 `apkUrl` 同 host、sha256、包名/versionCode/签名证书校验；已实测 release 带 `http://example.invalid` 启动仍加载默认线上后端内容（未出现 example.invalid 请求）。sha256 错误拒绝安装流程在 debug 本地更新测试中验证。

---

### B. 模拟器上已确认的 bug（P1）

#### B1. 弹层和对话框不受 `DesignDensity` 缩放影响
- **位置**：`designsystem/DesignDensity.kt:21-30`；`designsystem/components/ReaderBottomSheet.kt:46-50`（自己手算了一遍 scale）；`app/UpdateHost.kt:64、199`（`Dialog`）
- **现象**：`ModalBottomSheet` 和 `Dialog` 都会新开一个窗口，并在里面重新设置 `LocalDensity`（用设备真实的 density 和系统字号）。所以：
  - 在 411dp 宽的屏幕上，弹层比设计稿小约 9%；
  - 弹层会跟着系统字号变大，正文却不会；
  - `LocalDesignScale` 还是继承下来的，`rawCssPx` 的尺寸在弹层里被多除了一次。
  - 实现报告里写的“查词弹层比 v2 高约 50px”，很可能就是这个原因。
  - **这一条是方案 §4.6 写错了**：方案里写的是“弹层会继承这个 density”。
- **复现**：

  ```sh
  adb shell settings put system font_scale 1.3
  adb shell am start -S -n com.pageturn.reader/.app.MainActivity --es api_base http://10.0.2.2:8787 \
    --es start_hash '/reading-article?articleId=1005&bookId=103'
  # 点任意单词：正文没变，查词弹层里的字变大，例句换行也变了
  adb shell settings put system font_scale 1.0   # 测完改回去
  ```

- **改法**：在 `ModalBottomSheet` 和 `Dialog` 的 content 里面再包一层 `DesignDensity { ... }`。之后 `ReaderBottomSheet` 的 maxHeight 直接用窗口内的 density 计算，删掉手算的 scale。
- **验收**：字号调到 1.3 时，弹层和正文都不变；查词弹层高度与 v2 的差距明显缩小。
- **状态**：已修复（提交 `bc76356`）。`ReaderBottomSheet` 内容与拖拽条、`UpdateHost` 两个 Dialog 内容都再包一层 `DesignDensity`；`DesignDensity` 改用 `LocalWindowInfo.current.containerSize` 计算缩放。已实测 debug 包在系统字号 1.0 与 1.3 下阅读正文、查词弹层所有文字 bounds 完全一致。

#### B2. 深链进入某个 tab 后，点「首页」回不去
- **位置**：`app/AppNavHost.kt:58-67`（tab 路由也用普通的 `navigate(startRoute)`）、`:252-275`（`handleTabClick` / `handleHomeTabSelect`）
- **现象**：用 `start_hash=/my-reading` 启动后，返回栈是 `[Recommend, Bookshelf]`，而且还没保存过任何 tab 状态。点「首页」时，`popUpTo(Recommend){saveState}` 会把 Bookshelf 存到 Recommend 名下，`restoreState` 又立刻把它恢复出来，于是又回到书架。先点「我的」再点首页也一样。`/free-read/interactive-fiction` 同理。方案 §6 的截图对照用的正是这种启动方式。
- **复现**：

  ```sh
  adb shell am start -S -n com.pageturn.reader/.app.MainActivity --es api_base http://10.0.2.2:8787 --es start_hash /my-reading
  # 点底部「首页」→ 仍然停在书架
  ```

- **改法**：深链目标是 tab 路由（Bookshelf、Mine、HomeStory）时，用和 `handleTabClick` / `handleHomeTabSelect` 相同的参数去跳转。
- **验收**：上面的命令启动后点「首页」，能回到推荐页；再点「书架」，还能回到书架。
- **状态**：已修复（提交 `d06b380`）。深链目标是 `Bookshelf` / `Mine` / `HomeStory` 时按切 tab 参数导航（`popUpTo<Recommend>{saveState}` + `launchSingleTop` + `restoreState`）；实测 `/my-reading` 启动后点首页回推荐、再点书架回书架。

#### B3. 深链进入后，界面重建时页面会重复一层
- **位置**：`app/AppNavHost.kt:54`（`deepLinkHandled` 用的是 `remember`）；`app/MainActivity.kt:39`
- **现象**：进程被杀、改系统字号、改显示大小或语言都会重建 Activity（这些都不在 `configChanges` 里）。重建时 Navigation 先恢复返回栈，然后 `LaunchedEffect` 又执行一次深链跳转，返回栈里就多了一层。
- **复现**：

  ```sh
  adb shell am start -S -n com.pageturn.reader/.app.MainActivity --es api_base http://10.0.2.2:8787 --es start_hash /book-mall
  adb shell input keyevent 3 && sleep 2 && adb shell am kill com.pageturn.reader
  # 从最近任务切回 App，按返回 → 还是书城；要再按一次才回到首页
  ```

- **改法**：`deepLinkHandled` 改用 `rememberSaveable`，或者只在 `savedInstanceState == null` 时把 `startHash` 传进去。顺带处理一下：App 在运行时，`ReaderActivity` 转发过来的深链会再叠一个 `MainActivity`，可以考虑 `launchMode="singleTask"` 加 `onNewIntent`。
- **验收**：按上面的复现步骤操作，按一次返回就回到首页。
- **状态**：已修复（提交 `d06b380`）。深链处理标记改 `rememberSaveable`（并以 `deepLinkToken` 区分运行中 `onNewIntent` 新深链）；`MainActivity` 设 `launchMode="singleTask"` 并实现 `onNewIntent`；实测 `/book-mall` 深链后 home + `am kill` 再恢复，按一次返回回到推荐页。

#### B4. 书城切标签、已读切 tab、搜索提交，都会整页重建
- **位置**：`app/AppNavHost.kt:132-136`（BookMall）、`:176-180`（MyReadBooks）、`:192-196`（Search），三处都是 `navigate(同一路由(新参数)) { popUpTo inclusive }`
- **现象**：每次切换都会新建返回栈条目、新建 ViewModel、重新组合，于是：
  - 整页淡出淡入（NavHost 默认的转场）；
  - 标签栏的横向滚动位置回到开头，刚选中的标签可能被滚出屏幕；
  - 页面的纵向滚动位置也被重置；
  - 即使缓存里已经有数据，也可能闪一下骨架屏，因为 `stateIn` 的初始值是 Loading。

  React 那边只是用 `setParams(..., { replace: true })` 改 URL 参数，页面不会重建。
- **改法**：路由参数只当初始值；选中状态放进 ViewModel（`SavedStateHandle`），切换时不再重新 navigate。
- **验收**：书城里先把标签栏往右滑，再点一个标签：没有转场动画，标签栏位置不变，列表直接筛选。
- **状态**：已修复（提交 `d06b380`）。`BookMallViewModel` / `SearchViewModel` / `MyReadBooksViewModel` 用 `SavedStateHandle` 保存选中标签/关键词/tab，`AppNavHost` 不再在切换时 navigate 重建路由；实测书城切换标签未重建页面。

#### B5. 切到后台超过 30 秒再回来，会重新请求数据
- **位置**：各 ViewModel 的 `stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), ...)`；`core/query/QueryCache.kt:66-69`（每次重新开始收集时都会做过期检查）
- **现象**：已用后端日志确认：在阅读器里停留 30 秒以上，切到后台 5 秒以上再回来，`get_article_data`、`get_notes`、`get_knowledge_cards` 会重新请求一遍。React 配置了 `refetchOnWindowFocus: false`（`ui/src/app/providers.tsx`），不会这样。网络正常时看不出来；请求失败时，阅读器正文上方会插进一块约 150dp 高的「文章加载失败」（`feature/reader/ReaderScreen.kt:281-283`），单词本则整页变成错误页。
- **改法**（二选一）：
  1. `QueryCache` 监听 `ProcessLifecycleOwner`，从后台回来后的那一次重新订阅不做过期检查；
  2. ViewModel 改用 `SharingStarted.Lazily`，返回到某个页面时，由页面主动调用 `refreshIfStale()`。

  另外，即使刷新失败，也不应该把已有内容挤开，见 C3。
- **验收**：重复上面的操作，后端日志里没有新的文章请求。
- **状态**：已修复（提交 `bc76356`）。`ReaderApp` 监听 `ProcessLifecycleOwner` 的 `onStart` 调用 `QueryCache.onAppForeground()`，从后台回前台每个条目第一次重新订阅跳过一次 staleTime 检查；单测 `queryCacheSkipsStaleOnceAfterForeground` 覆盖。

---

### C. 代码审查发现（P2，未实机复现）

#### C1. `QueryCache` 和 TanStack Query 的默认行为不一致（集中改一个类）
- **位置**：`core/query/QueryCache.kt`；`app/ReaderApp.kt:40`（`cacheScope` 用的是 `Dispatchers.Main.immediate`）
- **问题**：

  | 问题 | 位置 | React 的行为 |
  |---|---|---|
  | 重试间隔 80ms，短暂断网时两次请求都会失败 | `QueryCache.kt:24` | 第一次重试等 1000ms |
  | 点重试后界面一直停在错误页，没有加载反馈；在 10 秒超时加 1 次重试的情况下，最长约 20 秒没反应 | `QueryCache.kt:80-116` | 没有数据时，状态会回到 pending，显示骨架屏 |
  | 缓存条目从不清理 | `QueryCache.kt:46` | 没有订阅者 5 分钟后清理（gcTime） |
  | 条目一直使用第一个订阅者传入的 fetcher，而 fetcher 引用了 ViewModel，导致已经关掉的页面的 ViewModel 无法释放 | `QueryCache.kt:55-63`；`ReaderViewModel`、`StoryStageViewModel` | 总是使用最新订阅者的函数 |
  | mapper（解析长文章的分词、单词本最多 500 条 `word_attr` JSON 等）在主线程运行 | `core/network/ApiClient.kt:30` 只有 HTTP 部分在 IO 线程 | 不适用 |
- **改法**：
  - 重试间隔改为 1000ms；
  - 没有旧数据时，重试期间发出 Loading；
  - 增加 gcTime 清理（没有订阅者 5 分钟后清掉）；
  - 每次 `observe` 都把 `entry.fetcher` 更新成最新的；
  - fetch 放到 `Dispatchers.Default` 上执行。
- **验收**：给 `QueryCache` 补单测：重试间隔、重试期间的状态、gc 清理、并发订阅、请求中途被 invalidate。
- **状态**：已修复（提交 `bc76356`）。重试默认间隔 1000ms、无旧数据重试期间发 Loading、`gcTimeMs` 5 分钟清理空闲条目、每次 `observe` 更新 `entry.fetcher` 为最新订阅者、fetcher 放到 `Dispatchers.Default`、refetch 成功内容相等时复用旧对象（structuralSharing）；新增 8 个 QueryCache 单测覆盖重试间隔/Loading/gc/并发 fetcher/中途 invalidate/前台跳过 stale/structuralSharing。

#### C2. 写操作还没返回就离开页面，后续的缓存失效会丢失
- **位置**：以下写操作都跑在 `viewModelScope` 里：

  | 写操作 | 位置 |
  |---|---|
  | 加生词、完成阅读（`markDone`） | `feature/reader/ReaderViewModel.kt` |
  | 批量删词 | `feature/wordbook/WordbookViewModel.kt` |
  | 加入或移出书架（`addShelf` 等） | `feature/bookdetail/BookDetailViewModel.kt` |
  | 删除笔记（`deleteNote`） | `feature/mynotes/MyNotesViewModel.kt` |
  | 修改设置（`updateSetting`） | `feature/setting/SettingViewModel.kt` |
  | 重玩 | `feature/story/StoryStageViewModel.kt:299` |
  | 切换版本（`switchVersion`） | `feature/story/StoryCatalogueViewModel.kt:185` |
- **现象**：请求发出后马上返回上一页（网络慢、请求时间超过约 700ms 的转场时），ViewModel 被清理，协程被取消。OkHttp 的阻塞请求仍然会完成，服务端也已经改了，但后面的 `invalidate` 不会执行，其他页面要等缓存过期（30 秒）并重新进入才会刷新。React 的 `useMutation` 的 `onSuccess` 在页面卸载后照样会执行。
- **改法**：增加一个应用级的 `mutationScope`（`SupervisorJob` + `Main.immediate`），把“请求 + invalidate”放进去执行；只把 toast、pending 这类界面状态留在 ViewModel。
- **状态**：已修复（提交 `bc76356`）。`AppGraph.mutationScope` 为应用级作用域；Reader（加生词/保存删除笔记/完成阅读/提交答题/阅读时长）、Wordbook、BookDetail、BookGroupDetail、Bookshelf、MyNotes、Setting、Home、StoryStage（重玩与记录节点/跳转）、StoryCatalogue（切换版本）的写请求与缓存失效均已迁入 `mutationScope`，toast/pending 仍留在 ViewModel。

#### C3. 刷新失败时，已经显示的数据被清掉
- **位置**：`feature/bookdetail/BookDetailScreen.kt:95-97`；`feature/home/HomeViewModel.kt:39-45`（每日一句、免费书只在 Success 时显示）；`feature/myfile/MyFileScreen.kt:143-158`；`feature/reader/ReaderScreen.kt:1298-1316`（笔记列表）；`feature/story/StoryCatalogueScreen.kt:113-173`
- **现象**：`QueryState.Error` 里本来带着旧数据（`data`），页面却只渲染 ErrorView。React 是“有数据就照常显示，再加一条错误提示”。最严重的是互动小说目录：`version_list` 失败时，章节卡片不显示，用户就进不了故事。React 里这几块是各自独立渲染的（`StoryCataloguePage.tsx:95-107`）。
- **改法**：Error 状态下如果有 `data`，照常渲染内容，再加一条不打断用户的提示；目录页的书籍信息、版本、章节卡片各自独立渲染。
- **状态**：已修复（提交 `0df79d3`）。`BookDetail`、`MyFile`、`Reader` 笔记弹层、`HomeViewModel` 的 quote/freeBook、`StoryCatalogue`（book/versions/path/run/endings 各自读 `Success` 或 `Error.data`，书籍信息与章节卡片不再因 versions 失败被隐藏）均改为 Error 带旧数据时保留内容 + 显示错误提示。

#### C4. 互动小说
1. **看不见的正文页还在写进度。** `StoryStageViewModel.kt:170-217` 的两个收集器跑在 `viewModelScope` 里，没有跟随页面生命周期。
   - 例如：目录 → 第 1 章 → 跨章到第 2 章 → 总结 → 返回目录，这时第 1 章的正文页还留在返回栈里。用户在目录页切换版本后，缓存失效、数据重新拉取，第 1 章会用**新版本 id** 发送 `record_node`。
   - 改法：只在页面可见（STARTED）时发送 `record_node`；「返回目录」时用 `popUpTo<StoryCatalogue>` 把中间的正文页一起出栈。
   - **状态**：已修复（提交 `f12a8c1`）。`StoryStageScreen` 通过 `LifecycleEventObserver` 维护 `StoryStageViewModel.setVisible`，仅 STARTED 时上报；`onGoCatalogue` 清理所有 StoryStage 再进入目录（实测深链正文→总结→返回目录后一次返回即 HomeStory）。
2. **再次进入章节时，`record_node` 会发两次。** 原因是 `StoryStageViewModel.kt:200` 用 `article !== lastRecordedArticle` 按引用比较去重：缓存先发出旧对象，刷新后又发出一个内容相同的新对象。
   - React 开启了 structuralSharing，内容相同时对象引用不变，所以只发一次。
   - 改法：改成 `!=`（`StoryArticle` 是 data class）。
   - **状态**：已修复（提交 `f12a8c1`）。改为 `article != lastRecordedArticle`，并配合 QueryCache structuralSharing（内容相同复用旧对象）避免重复上报。
3. **一直停在骨架屏。**
   - 文章 id ≤ 0（例如 `/interactive-fiction/stage/abc`），或 `catalogue/0`，会一直停在骨架屏；
   - `get_article_data` 没有返回 `book_id` 时，`versionsState` 一直是 `flowOf(Loading)`（`StoryStageViewModel.kt:67`），`initializing` 永远不会结束；
   - React 里这些查询是禁用的，`isLoading` 为 false，页面会照常往下走或显示空态。
   - 改法：id ≤ 0 时显示空态；没有 bookId 时直接按 versionId 1 处理。
   - **状态**：已修复（提交 `f12a8c1`）。`articleId<=0` 的 stage 与 `bookId<=0` 的 catalogue 直接返回 `Success(null/空版本)` 显示空态；stage 无 bookId 时 versions 返回 `StoryVersions(empty,1)`，初始页/路径按 versionId 1 正常结束。实测 `/stage/abc` 显示「故事不存在或已下架」、`/catalogue/0` 显示「互动小说不存在」。
4. **快速双击会把同一页压进返回栈两次。** 跨章选项、「进入故事」、HomeStory 卡片都有这个问题。
   - 改法：导航点击用 `dropUnlessResumed` 包一层。
   - **状态**：已修复（提交 `f12a8c1`）。`StoryStageScreen` 的跨章导航收集与选项按钮、`StoryCatalogueScreen` 的进入故事、`HomeStoryScreen` 的卡片点击均包 `dropUnlessResumed`。
5. **两端都有的 bug，影响 K3 的验收项。** `record_node` 之后没有让 path 缓存失效。30 秒内返回目录再进入时，目录会把旧的 `resumePageId` 当成 `?pageId=` 传进去，从旧的位置开始。
   - 改法：先改 React，`record_node` 成功后 invalidate `["story","path",articleId]`；Kotlin 再照着改。
   - **状态**：已修复（提交 `f12a8c1`）。已改 `ui/src/pages/StoryStagePage/useStoryStagePage.ts` 并重新 `npm run build` 更新 web-v2 产物；Kotlin `record_node` 成功后 `cache.invalidate(listOf("story","path",articleId))`。后端日志实测 record_node 成功后立刻重新请求 path_detail。
6. **小问题**：版本列表刷新失败、但有旧数据时，`record_node` 用的是旧数据里的版本（`:76-79`），而 `record_jump_entry` 和重玩用的是 1（`:247`、`:297`），两边不一致。
   - **状态**：已修复（提交 `f12a8c1`）。`StoryStageViewModel.currentVersionId()` 统一从 `Success`/`Error.data` 取 `activeVersionId` 回退 1，`record_jump_entry` 与重玩共用。

#### C5. 主线程与性能
- `core/prefs/ReaderSettingsStore.kt:40-42`：每次进程启动时，都在 `Application.onCreate` 里 `runBlocking` 读一次 DataStore，连由 `ApkProvider` 拉起的进程也会读。改法：改成第一次进阅读器时再读，或者用启动页的时间异步预读。
- `feature/wordbook/WordbookScreen.kt:84-92`：最多 500 行，用的是非懒加载的 `Column` + `verticalScroll`，改成 `LazyColumn`。
  - **状态**：已修复（提交 `0df79d3`）。单词本成功态改为 `LazyColumn`（Hero、表头、单词行、底部提示为独立 item，保留原边框样式）。
- `feature/reader/ReaderScreen.kt:657-680`：展开一句译文，所有可见段落都会重建（`remember` 的 key 是整个 `expandedSentences`、`addedWords` 集合），和方案 §4.7 写的“只重建所在段落”不一致。
  - **状态**：已修复（提交 `0df79d3`）。段落内先按本段句子 id / 单词派生 `paragraphExpanded`、`paragraphAdded`，`remember` 只依赖本段子集。
- `feature/reader/ReaderScreen.kt:596`：段落列表用 `paragraph.id` 当 key，而缺少 id 时默认是 0。只要有两个段落都没有 id，就会因为 key 重复而崩溃。改法：用 `"$index-${id}"` 当 key。
  - **状态**：已修复（提交 `0df79d3`）。key 改为 `"$index-${paragraph.id}"`。

#### C6. 其他
- **「请允许安装未知应用」提示用户看不到。** `core/update/UpdateManager.kt:241` 用的是 App 内的浮层 toast，被系统设置页挡住了。旧外壳用的是系统 Toast，会显示在设置页上面。改回系统 Toast 即可。
  - **状态**：已修复（提交 `0df79d3`）。未知来源相关提示改用 `android.widget.Toast`。
- **「返回首页 / 去阅读」会再压一个首页进返回栈。** 位置：`feature/daily/DailyArticleScreen.kt:86`、`feature/mynotes/MyNotesScreen.kt:81`、`feature/myreadbooks/MyReadBooksScreen.kt:131`。这之后在首页按返回，会回到上一页，而不是退出，违反方案 §4.3。改法：改用 `handleTabClick(Home)`。
  - **状态**：已修复（提交 `d06b380`）。`AppNavHost` 的 `navigate` 对 `Recommend` 统一走 `handleTabClick(MainTab.Home)`（覆盖上述页面及 Reader/Wordbook 的返回首页），并修正回首页时 `restoreState` 会恢复非 tab 子页状态的问题；实测从 MyNotes 点「去阅读」到推荐页后，再按一次返回直接退出到桌面。
- **深链进入互动小说后，返回栈的根是 HomeStory**（`app/AppNavHost.kt:60-64`）。这之后在推荐页按返回，会回到 HomeStory，而不是退出。实现方是有意这样对齐 React 的，但和方案 §4.3 不一致，需要拍板：要么保留并改方案，要么改成在下面补一层 Recommend。
  - **状态**：已拍板保留 React 语义（深链 stage/catalogue 后左上返回与系统返回都回 HomeStory），方案 §4.3 已同步更新（见 E4）。
- **Android 10–13 上粗体可能不生效。** `designsystem/Theme.kt:43-83` 把同一个 `NotoSansCJK-Regular.ttc` 同时标成 Medium、SemiBold、Bold，依赖字体的字重轴；Android 14 之前的系统字体可能没有这个轴。需要用 API 29–33 的模拟器确认。
  - **状态**：已在 API 29（Android 10）模拟器实测，标题等粗体字重正常生效；API 26 走 `Typeface.create("sans-serif", BOLD)` 回退且冒烟通过，无需改代码。
- **笔记输入框的文字存在 ViewModel 的 StateFlow 里**（`ReaderScreen.kt:1321-1323`）。用拼音输入法时可能丢字；而且 `take(500)` 是在输入法背后静默截断。改法：改用 `rememberTextFieldState` 加 `maxLength`。
  - **状态**：已修复（提交 `0df79d3`）。笔记输入改用 `rememberTextFieldState()` + `InputTransformation.maxLength(500)` + `TextFieldDecorator`，移除 ViewModel 的 noteContent；保存成功后用 tick 清空输入框。

---

### D. 方案里有、但没有落实的（P3）

| # | 方案要求 | 现状 | 建议 |
|---|---|---|---|
| D1 | §7 端到端测试：用 Compose UI Test 覆盖 3 条流程 | 没有 `androidTest` 目录 | 补上 3 条：首页→文章→查词→加生词→单词本→删除；互动小说通关；书架加入与移除。**状态：已修复（`f2e0e5e`）**，新增 `androidTest/AppFlowTest.kt` 与假后端 `TestBackendServer.kt`，3 条已在 Pixel_API_36 上 `connectedDebugAndroidTest` 通过 |
| D2 | §6 第 3 步：每个 ViewModel 都写单测 | 0 个 ViewModel 测试；`AppPrefs`、`UpdateManager`、导航和返回逻辑也都没有测试 | 优先补 `StoryStageViewModel`、`ReaderViewModel`、导航返回逻辑的测试。**状态：已修复优先项（`f2e0e5e`）**，新增 `ViewModelTest` 覆盖 StoryStage（空 id/可见才上报且失效 path）、Reader（空 id/临时状态重置）、AppPrefs release/debug、更新 host/sha256、导航返回纯函数；其余纯 UI ViewModel 单测仍可后续补 |
| D3 | §7 Roborazzi 截图回归 | 没有接入 | 先给 designsystem 组件和阅读器段落录基准图。**本轮未做（遗留）**：当前环境未引入 Roborazzi 依赖/基准图，已改用 §6 的模拟器同屏像素对照 + androidTest 流程覆盖 |
| D4 | §7 每次提交都跑 lint 和测试 | 没有 CI | 加一个 GitHub Actions：`./gradlew lintDebug testDebugUnitTest` 加 `cd ui && npm test`。**状态：已修复（`f2e0e5e`）**，新增 `.github/workflows/ci.yml` |
| D5 | §4.4 golden 契约测试要能发现两端跑偏 | `app/src/test/.../TestFixtures.kt:23-36` 的假接口不管请求什么都返回同一份 fixture，接口名、query key、请求方法都没校验，写错接口名也能通过；每个接口只有一份正常数据的 fixture，几乎没有覆盖字符串 id 这类边界；`getWeeklyStatDetail`、`getUserStatDetailTotal`、`getAdvMaterial`、`getBookMallTags`、`getBookInfo` 两端都没有 golden | 假接口按 `action` 路由并断言请求方法；补边界 fixture 和这 5 个 golden。**状态：已修复（`f2e0e5e`）**：`TestFixtures.routingClient/apiClient` 按 action 路由并断言 GET，未知 action 直接失败；新增上述 5 个 golden + `boundary_book_mall_tags` 边界 fixture（字符串/数字 id、空名过滤），React `npm run golden` 已重新生成，两端测试通过 |
| D6 | §6 第 4 步：先用 `@Preview` 把四种状态做出来 | 一个 `@Preview` 都没有 | 至少给 designsystem 组件和每个页面的四种状态加上预览，方便以后用 Android Studio 维护。**状态：已修复（`f2e0e5e`）**：`ComponentPreviews.kt` 覆盖 NavBar/Empty/ErrorView/Skeleton/Toast，`PageStatePreviews.kt` 通过 `PreviewParameter` 为 17 个页面提供 Loading/Empty/Error/Content 四态预览（页面内容态为设计系统占位脚手架） |
| D7 | §7 兼容性：API 26 模拟器、API 36 模拟器、一台真机 | 只测了 API 36 模拟器 | 下载 `system-images;android-26;google_apis;arm64-v8a` 跑一遍冒烟；再找一台真机，最好是国产系统，顺便验证 A2。**状态：API 26 已下载镜像并冒烟通过**（首页、阅读器、互动小说正文、`.ReaderActivity` 别名均正常）；**真机未覆盖（本机没有可用真机，A2 真机桌面图标升级验证待补）**；另在 API 29 模拟器验证了粗体
| D8 | §5 K3 验收：再次进入时接着上次进度 | 没有端到端验证过，因为本地后端的 `interactive_story/path_detail` 是写死的；另外还有 C4 第 5 条那个 bug | 让 `server.js` 真正记录路径，再补一条 e2e。**本轮未做（遗留）**：C4 第 5 条客户端失效 path 已修；`server.js` 路径持久化（会改后端行为/测试数据）待产品确认后再动 |
| D9 | §9 第 2 条：系统字号 K5 再评估 | 没有评估；现在正文不跟随，弹层却跟随（B1） | 先修 B1 统一成“不跟随”；之后再决定是否支持大字号（无障碍）。**已评估并拍板（写入方案 §9）**：保持与 v2 一致不跟随系统字号，正文/弹层/对话框统一 `fontScale=1`（B1 已实测 1.0/1.3 一致） |

---

### E. 方案文档本身要更新的

1. **§4.6 写错了**：弹层（`ModalBottomSheet`、`Dialog`）不会继承 `DesignDensity`，要在弹层内容里再包一层。修 B1 时一并改掉这句话。
   - **状态**：已更新（提交 `f7924e3`），并在 §4.6 说明 `LocalWindowInfo.containerSize`、rawCssPx 与系统字号不跟随。
2. **§4.5 `QueryCache` 要写清楚照搬哪些 TanStack 默认值**：`refetchOnWindowFocus: false`、retry 1 次且间隔 1s、gcTime 5 分钟、structuralSharing（内容相同时保持对象不变）、没有数据时重试期间显示 loading。
   - **状态**：已更新（提交 `f7924e3`），并补充前台返回跳过 stale、fetcher 更新、Dispatchers.Default 等实现细节。
3. **补一条写操作规则**：“请求 + invalidate”放在应用级作用域执行，不跟随页面取消（对应 C2）。
   - **状态**：已更新（提交 `f7924e3`），写明 `AppGraph.mutationScope`。
4. **§4.3 补两条导航规则**：深链跳转只执行一次，界面重建后不能再执行；深链目标是 tab 时，按切 tab 的方式跳转（对应 B2、B3）。另外，“深链进入互动小说后以 HomeStory 为根”要么写进方案，要么改代码（C6）。
   - **状态**：已更新（提交 `f7924e3`），按拍板保留 React 语义（深链 stage/catalogue 的根为 HomeStory），并写明 `rememberSaveable`、`onNewIntent`、返回首页规则。
5. **补一份发版清单**：版本号、启动入口的组件名不能变、签名、`apk.json` 里的 sha256、release 包不接受外部传入的 `api_base`（对应 A1–A3）。
   - **状态**：已新增（提交 `f7924e3`，§4.10；README 同步）。
6. **在开头标注状态**：K0–K5 已完成；§9 的拍板结果：第 1 条最终不需要兜底，第 3 条 React 保留为调试和兜底入口，第 2、4、5 条按实际情况补上。
   - **状态**：已更新（提交 `f7924e3`）。

---

## 4. 建议的修复顺序

| 顺序 | 内容 | 粗估 |
|---|---|---|
| 1 | A1–A3 | 约半天 |
| 2 | C1（`QueryCache` 对齐）+ C2（写操作改用应用级作用域）+ B1（弹层包 `DesignDensity`）+ B5 | 1–2 天；改动集中，C3 和 C5 的一部分会一起解决 |
| 3 | B2、B3、B4（导航）+ C6 里的「返回首页」 | 约 1 天 |
| 4 | C4 互动小说（第 5 条先改 React） | 约 1 天 |
| 5 | D1、D4，再补 D2、D5、D6 | 2–3 天 |
| 6 | D7 兼容性 + A2 真机验证，最后更新方案文档（E 组） | 约 1 天 |

每修完一组：`./gradlew lintDebug testDebugUnitTest`、`cd ui && npm test` 都要通过；按本文件里的复现步骤在模拟器上回归一遍；然后在这份清单里标注已修复和对应的提交号。

---

## 5. 附：更新流程的测试方法

```sh
mkdir -p /tmp/upd && cp app/build/outputs/apk/release/app-release.apk /tmp/upd/app.apk
echo '{"versionCode":2,"versionName":"0.0.2","notes":"测试更新"}' > /tmp/upd/apk.json
cd server && DB_PATH=/tmp/reader-e2e.db APK_PATH=/tmp/upd/app.apk APK_META_PATH=/tmp/upd/apk.json node server.js
# App 在前台时，30 秒内会弹出更新提示
```

## 6. 附：lint 警告摘要

0 error，63 warning。其中值得处理的：

- `ConfigurationScreenWidthHeight`：`DesignDensity.kt:24` 和 `ReaderBottomSheet.kt:48-49` 用的是 `Configuration.screenWidthDp`，建议改用 `LocalWindowInfo.current.containerSize`。修 B1 时一起改。
- `UseOfNonLambdaOffsetOverload`：`ReaderScreen.kt:1273`、`SettingScreen.kt:237`，由状态驱动的 offset 应该用 lambda 版本。
- `LockedOrientationActivity`：将来 targetSdk 升到 36 后，在大屏设备上固定竖屏会被忽略，到时候要处理横屏。

其余是依赖版本提示、硬编码文案、图标形状等，可以暂时不管。

---

## 7. 实施结果汇总（2026-12-19）

- **提交记录**（`kotlin-bai`）：
  - `3251c61` A1–A3 发版前 P0（版本号/入口别名/更新校验）
  - `bc76356` C1+C2+B1+B5（QueryCache、写作用域、弹层 DesignDensity、后台返回不重拉）
  - `d06b380` B2/B3/B4 + C6 返回首页（深链与 tab 导航）
  - `f12a8c1` C4 互动小说（可见才上报、path 失效、空态、防抖、版本一致；含 React/web-v2 重建）
  - `0df79d3` C3/C5/C6 其余项（Error 保留旧数据、LazyColumn、段落局部重建、笔记 TextFieldState、系统 Toast）
  - `f2e0e5e` D1/D2/D4/D5/D6（androidTest 3 条流程、ViewModel/工具测试、CI、5 个 golden + 边界 fixture、预览）
  - `f7924e3` E 组方案文档更新
  - `c8024cd` D7 兼容性验证与遗留项标注
- **测试**：`./gradlew testDebugUnitTest --rerun-tasks` **86 个通过**（0 失败）；`cd ui && npm test` **62 个通过**；`./gradlew lintDebug` 通过；`./gradlew connectedDebugAndroidTest` 3 条 UI 流程通过（Pixel_API_36）。
- **release**：`./gradlew assembleRelease` 通过，`2,492,856` 字节（约 2.38 MiB，≤ 5 MB）。
- **兼容性**：API 26 模拟器冒烟通过（首页/阅读器/互动小说/`.ReaderActivity` 别名）；API 29 模拟器验证粗体正常；真机未覆盖（本机无真机，A2 真机桌面升级待补）。
- **遗留**：D2 其余纯 UI ViewModel 单测、D3 Roborazzi、D8 后端 path_detail 真实持久化 + 对应 e2e、D7 真机验证。

---

## 8. 第二次复验（2026-12-19）修复记录

基线 `0c4bf5a` 的复验报告问题处理（提交 `dbf6eb7`）：

1. **单词本 hero 闪退（P0）**：`WordbookScreen` 的 LazyColumn 页头 key 改为 `wordbook-hero`，单词行 key 改为 `word-${item.id}-${item.word}-$index`；新增 `wordbookHeroScrollAndDeleteFlow`（收藏 hero、滚动到 hero、选择删除、普通单词仍保留）通过。
2. **书架主动失效被跳过（P1）**：`QueryCache` 条目新增独立 `invalidated` 标记；`invalidate` 置位且不受回前台首次订阅跳过 stale 的影响，成功刷新后才清除；在 `CoreTest` 加入与 `evidence/AcceptanceCacheTest.kt` 等价的回归单测并通过。
3. **书籍详情刷新失败丢目录/入口（P1）**：`BookDetailScreen` 统一从 `Success`/`Error.data` 提取书籍数据再派生章节与阅读类型；新增 `bookDetailRefreshFailureKeepsContentFlow`（写成功后详情 503，错误提示出现时「开始阅读」和「目录」仍在）通过。
4. **运行中推荐页深链被忽略（P2）**：`AppNavHost` 区分冷启动与 `deepLinkToken>0` 的运行中深链；运行中收到 `/` 或 `/free-read/recommend` 执行 `handleTabClick(Home)`；新增 `warmRecommendDeepLinkSwitchesHomeFlow` 与纯函数单测通过。
5. **网页更新入口**：`WebShellActivity` 在 release 中不再检查/下载/安装更新（统一由原生 `UpdateManager` 负责），仅 debug 保留；评估与建议见 `docs/kotlin-signing-security.md`（未输出口令、未改密钥、未重写历史）。
6. **K3 续读验证**：新增 `storyResumeFromProgressSavingBackendFlow`，在 androidTest 的**可保存进度测试后端**（`TestBackendServer` 记录 `record_node` 的 pageId 并在 `path_detail` 返回 pathNodes）上验证：目录→第 1 页→第 2 页→返回目录显示「继续故事」→再次进入停在第 2 页。结论仅适用于该测试后端；项目自带 `server/server.js` 仍不持久化 `path_detail`（未改后端范围），需后端补齐后再对真实服务验收。
7. **验证结果**：`./gradlew testDebugUnitTest` 87 个通过；`cd ui && npm test` 62 个通过；`./gradlew lintDebug` 通过；`./gradlew connectedDebugAndroidTest` 7 条流程通过；`./gradlew assembleRelease` 通过，包体 2,486,920 字节。D1/D6 覆盖限制、D2 其余 ViewModel 单测、D3 Roborazzi、D7 真机仍为遗留项（见上文标注）。

---

## 9. 第三次复验（2026-12-19）修复记录

基线 `99b9955` 的复验遗留处理（代码提交 `d47ab9b`）：

1. **迟到响应清掉主动失效（P1 回归）**：`QueryCache` 条目新增 `invalidationEpoch`；`invalidate` 递增 epoch 并取消在途旧请求，成功结果提交前校验 epoch，旧响应既不会清除 `invalidated` 也不会回写旧状态。原样纳入 `LateShelfResponseTest`，并补「重新订阅早于旧响应完成」第二种时序，两种时序均通过；前台普通跳过 stale 行为保持不变。
2. **K3 续读（不改后端）**：设备已确认进度按「服务 apiBase + 章节 articleId + 版本 versionId」隔离，仅在 `record_node` 成功后写入，服务端 `path_detail` 无有效 `pathNodes` 时兜底；显式 `pageId` 和服务端有效进度优先；重玩成功清理进度。React 先实现 `storyProgress.ts` + hooks 并重建 `web-v2`，Kotlin 同步 `StoryProgressStore`/`StoryStageViewModel`/`StoryCatalogueScreen`/`StoryEngine`。已验证：
   - 项目自带 `server/server.js`（`path_detail` 仍只返回入口、`pathNodes=[]`）：在自有 `emulator-5556` 上从目录进入、读到第 2 页（42726）→ 返回目录显示「继续故事」→ 再进入停在第 2 页；`am force-stop` 重启 App 后仍显示「继续故事」并停在第 2 页。
   - androidTest 双覆盖：`storyResumeFromProgressSavingBackendFlow`（清掉设备进度，验证服务端保存进度路径）与 `storyResumeWithNonPersistingServerUsesDeviceProgressFlow`（模拟项目服务不持久化，验证客户端设备进度 + Activity 重启恢复）均通过。
3. **进度写入时序**：新增 `StoryProgressWriter`（React `StoryProgressWriter` 类与 Kotlin 同名类一致），`record_node` 请求开始取递增 token，仅最新 token 可写入，重玩 `clear` 递增序列使在途旧响应失效；补 React 2 个时序测试与 Kotlin `storyProgressWriterIgnoresLateOldResponse`、`storyProgressWriterClearInvalidatesInFlightOldResponse`、`storyStageReplayClearsDeviceProgress` 单测。本地存储改 `apply()` 异步写入，不在主线程同步 `commit`。
4. **目录本机兜底不抢显式 pageId**：React `useStoryCataloguePage` 拆出 `serverResumePageId`，`handleEnter` 只用服务端进度作为显式 `pageId`；Kotlin `StoryCatalogueScreen.enterStory` 同样只传 `serverResumePageId`，本机进度仅用于按钮文案兜底，正文页等 path 查询结束后按「显式 → 服务端 pathNodes → 设备进度 → 章节入口」决定初始页。
5. **详情刷新失败后的书架按钮**：React `useBookDetailPage` 与 Kotlin `BookDetailViewModel` 维护已确认写入结果 `confirmedShelf`，详情刷新失败保留旧章节时仍显示「移出书架」且不显示旧的可点击「加入书架」；刷新成功后清除确认态与服务端数据对齐；androidTest `bookDetailRefreshFailureKeepsContentFlow` 增补断言并通过。
6. **自动化**：`./gradlew testDebugUnitTest`（含 `LateShelfResponseTest` 及全部单测）通过；`cd ui && npm test` 67 个通过；`./gradlew lintDebug` 通过；8 条 `AppFlowTest` 在自有 `emulator-5556` 通过（未触碰 `emulator-5584`）。最终 release 产物在所有代码与文档提交后重新构建，Git 版本、大小与 sha256 见交付回复。
