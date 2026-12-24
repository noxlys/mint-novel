# K5 打磨与切换报告（2026-12-19 更新）

## 切换决定

| 项目 | 结论 |
|---|---|
| 默认入口 | 已把 LAUNCHER 从 `ReaderActivity` 移到 `MainActivity`（`com.pageturn.reader.app.MainActivity`） |
| 预测性返回 | 只在 `MainActivity` 的 manifest 中开启 `android:enableOnBackInvokedCallback="true"`，`ReaderActivity` 保持旧返回逻辑 |
| WebView 外壳与 `web-v2` | **保留作为兜底 / 对照**；`ReaderActivity` 仍导出，可用 `adb shell am start -n com.pageturn.reader/.ReaderActivity --es ui web` 打开网页版 |
| targetSdk | **保持 35**。未升 36：Android 16 下 targetSdk 36 会让预测性返回默认开启并强制边到边，影响保留下来的 WebView 外壳（`onBackPressed()` 与 `windowOptOutEdgeToEdgeEnforcement`）。等确认退役外壳或改造完外壳后再评估升级 |
| 包体 | 开启 R8（`minifyEnabled` + `shrinkResources`），release 包 **2,427,336 字节（约 2.3 MiB / 2.43 MB，≤ 5 MB）** |
| 应用内更新 | 原生 `UpdateManager` + Compose 弹窗：前台每 30 秒检查 `/api/app/version`；发现新版本弹窗 → 下载进度 → 校验大小 → 调起 `ApkProvider` 安装；未授权未知来源时跳转系统设置并在返回后自动续装 |

## 性能对比

| 指标 | v2 WebView 基线（K0） | Kotlin 原生（release） |
|---|---|---|
| 冷启动 `am start -W`（3 次） | 1340–1360 ms（WebView 预热后） | 295 / 914 / 339 ms |
| 首页滑动 gfxinfo | 72 帧，Janky 18（25%），50th 25ms，90th 89ms，95th 150ms | 109 帧，Janky 5（4.6%），50th 17ms，90th 23ms，95th 25ms |

## 审查反馈修复（2026-12-19）

1. **全局行高**：`ReaderTheme` 的 Material3 `Typography` 将各层级默认 `lineHeight` / `letterSpacing` 重置为 Unspecified，不再继承 `bodyLarge` 的 24sp；显式 `lineHeight` 逐项对照 CSS，压缩型标题使用 `AppTightTextStyle`（Trim.Both）。
2. **DesignDensity 与 v2 CSS px**：新增 `LocalDesignScale` / `rawCssPx`。阅读器正文内联 `fontSize`（14–24）与 `MyFile` 柱状图内联高度按原始 CSS px 换算；`--radius-*`（4/8/12/16）与 `--tab-bar-height:52` 按未缩放的 CSS px 取值。
3. **首页 / 书架顶部 tab 指示条**：改为 `drawBehind` 绝对定位绘制，不占布局流；书架 tab gap 对齐 CSS 5px。
4. **首页热门榜单卡片**：外层 Row 垂直居中、信息列高度与 CSS `hotInfo` 一致。
5. **互动小说正文页**：按 CSS 盒模型重排（`min-height: calc(100dvh - 56px)`、`padding: 120px 0 72px`、`justify-content: flex-end`），TopBar/丝带/继续按钮位置与背景裁切对齐；底部系统栏白色背景用 `SystemBarBackdrop` 对齐 v2。
6. **互动小说目录**：补卡片顶部 10px 内边距、对齐封面/章节间距，阴影改为 CSS 双层阴影（`0 0 28px rgba(255,245,210,.28), 0 12px 28px rgba(0,0,0,.45)`）。
7. **单词本空态**：「去阅读」按钮按 v2 实际渲染改为约 54×52 CSS px 的圆形/自适应宽度按钮；列表与选中态已重新对照。
8. **阅读器细节**：
   - `QueryCache` 刷新失败时保留上一次成功数据（`QueryState.Error(message, data)`），文章不再因短暂断网被清空；补单测 `queryCacheKeepsLastDataWhenRefreshFails`。
   - 标星生词下划线改为主色并按字母基线偏移（对齐 `text-underline-offset: 3px` 的视觉效果）。
   - 非法 id（`<=0`）不再无限骨架屏：阅读器、书籍详情、书单详情直接显示空态/NavBar。
   - 离开页面时重置阅读器临时状态（展开译文、已加生词、完成态、答题）；阅读设置同步读取初始 DataStore 避免首帧闪烁，字号步进改为原子 `edit` 避免连点丢步（实测 16 → A+ A+ A- → 17）。
   - 暗色模式弹层：React `.sheet` 背景改为 `var(--color-bg)` 并重建 `assets/web-v2`；原生 `ReaderBottomSheet` 跟随阅读器暗色 palette。暗色阅读页与暗色查词弹层已同屏对照（弹层底色均为 `rgb(22,24,28)`）。
9. **其他页面与交互**：
   - 「我的」功能入口在用户信息加载/失败时仍显示。
   - 书籍详情缺书 CTA 改为高 42 / 水平内边距 16 / 字号 15。
   - 搜索结果卡片顶部对齐；搜索查询 staleTime 5 分钟。
   - 书城网格同行卡片等高；空态水平内边距 24dp。
   - 设置页云端加载/错误态补 12dp 水平外边距；移除设置开关与书单「收藏书单」额外 disabled alpha。
   - 路由 query 同步：搜索关键词、书城 tag、已读 showTab 读写路由 query；`RouteParser` 重复 query key 取第一个（对齐 `URLSearchParams.get`）。

## 互动小说 / 目录页逐行核对补充修复（2026-12-19）

- **正文面板（stage）**：`nameRibbon` 改为 `offset(y = -14dp)` 负向偏移，不再用 `padding(top = 14dp)` 顶高面板；面板与按钮阴影改用自绘 `CssShadow`（`0 12px 32px rgba(0,0,0,.35)`、`0 0 18px rgba(94,230,220,.45)`、丝带 `0 4px 12px rgba(0,0,0,.25)`），并像 CSS 一样把外阴影裁剪在 border box 之外（避免透过半透明按钮/面板背景）。stage 内容区已同时带 `statusBarsPadding` + `navigationBarsPadding`；summary 页补 `navigationBarsPadding`，避免被导航栏遮挡。
- **返回按钮**：stage 顶部与结局页改用 `.iconButton` 样式（`rgba(8,22,31,.45)` 底、`rgba(255,255,255,.16)` 边框），不再复用目录页的浅色按钮。
- **结局页**：`UNLOCKED` 水平居中；结局卡片改为 `fillMaxWidth` + `max-width:320`，径向渐变中心 `50% 40%` 并按 farthest-corner 计算半径。
- **兜底背景**：径向光晕按 CSS farthest-corner 的 32% 衰减，不再用 `0.6 × width`。
- **Summary 查词头部**：用支持基线对齐的 `BaselineFlowRow` 实现 `flex-wrap + align-items: baseline`，间距 8px；exam 标签通过自定义 `BaselineTag` 传播基线；`wordMeans` 为空时仍保留 `margin-top: 6px` 容器；标题右侧 spacer 改 38dp。
- **版本/初始页竞态**：`StoryStageViewModel` 新增 `VersionInfo` / `PathInfo`，等 versions 解析完成后按 `activeVersionId` 对应 path 重算初始页；未确定版本前不锁定 `currentPageId`、不发送 `record_node`，并对外暴露 `initializing` 驱动骨架屏。用户翻页后（`manualNavigation`）不再被初始页重算覆盖。
- **`record_node` 重查语义**：`QueryCache` 内部增加 revision（每次请求完成递增），`observe` 在数据相等时也会再次发射；stage 以 `StoryArticle` 引用身份 + pageId + versionId 去重，对齐 React effect 依赖 `article` 对象身份的语义。
- **目录页**：`card` 顶部 10dp 内边距（此前已补）、卡片阴影改为 `drawBehind` 自绘暖色零偏移光晕 + 向下投影两层（`CssShadow`）；`completedStamp` 改为相对 `chapterInfo` padding box 定位（bottom 8px，不再叠加 22dp 底内边距），文字色 `rgba(0,150,142,.85)`；恢复 `book_capacities` / `book_tasks` 查询（`SharingStarted.Eagerly`），随 `invalidate(['story'])` 一起失效重拉。
- **返回兜底**：`handleBack` 支持按页面指定兜底目标；目录页 / stage / 结局页兜底改为 `HomeStory`，深链进入互动小说页面时移除起始 `Recommend`（等价 React 无历史记录时 replace 到 `/free-read/interactive-fiction`），已实测深链进入 stage/catalogue/ending 后返回均落到「互动小说」tab。
- 未改动：`JsonExt` 的 `jsNumber/jsString` 边缘语义（低优先级，暂未需要）。

## 复查修复（2026-12-19 第三轮）

- **深链系统返回键**：`StoryStageScreen`、`StoryCatalogueScreen` 增加 `BackHandler`，与页面左上返回完全一致（stage 结局/普通页回上一页或兜底 HomeStory，summary  page 按左上按钮语义回目录；catalogue 回上一页/兜底 HomeStory）。已实测：
  - 深链 stage → 系统返回键（`input keyevent 4`）→ HomeStory（「互动小说」tab，截图与左上返回 100% 一致）；
  - 深链 catalogue → 系统返回键 → HomeStory；
  - 普通路径：首页 → 互动小说 tab → 目录 → stage，系统返回 stage 回目录、再返回回 HomeStory。
- **残留纵向偏移收口**：
  - 根因一：`NavBar` 的 CSS `.bar` 是 `box-sizing:border-box; height:44px`（含底部 1px 边框），原生原为 `Row 44dp + 1dp border = 45dp`；改为 `Row 43dp + 1dp border = 44dp`，所有带 NavBar 的页面顶部内容上移 1 设计 px（约 1.1 CSS px）。
  - 根因二：CSS `line-height` 小于字体自然行高（约 1.45em）的紧行高标题，Compose `Trim.None` 的行盒不会收缩到指定 lineHeight；`BookDetail` 标题（20/26）、`BookMall` 卡片标题（14/18.9）改用 `AppTightTextStyle`（Trim.Both），卡片高度与 CSS 对齐。
  - 复查剩余纵向偏移（web/native 同模板匹配，单位设备 px）：bookdetail 顶部 0、下方区块 1–2；bookmall 顶部 0、首行卡片 1、次行卡片 4（单卡仍高约 3px≈1.1 CSS px）；search 1–3；myfile 1–6（含衬线等级数字与累计行盒）；reader 0–4。已逐项核对 CSS padding/margin（bookdetail header 16 / section 14+16、bookmall filters 12/16/4 + body 12/16 + card 12/gap10、myfile body gap12 + card16 + row 11、search body 12/12 + card12/gap10）与原生一致，剩余差异来自 Compose 字体基线/行盒取整与 WebView 的渲染差异，不再继续用 padding 补偿。

## 17 路由视觉对照（release 包 vs web 模式）

**方法**：同一份 release APK 安装到 `Pixel_API_36`（1080×2400），`MainActivity --es start_hash` 跑原生、`ReaderActivity --es ui web` 跑同一 APK 内置的 React v2；同一本地后端（`http://10.0.2.2:8787`）与同一路由逐页截图，裁掉顶部 66px 状态栏后，统计 RGB 任一通道差值 > 30 的像素占比。

| 路由 | 审查时（b55308c） | 本次（2026-12-19） |
|---|---:|---:|
| stage | 24.9% | 1.48% |
| home | 12.2% | 2.34% |
| catalogue | 10.5% | 1.45% |
| reader | 10.2% | 4.79% |
| bookdetail | 8.3% | 3.75% |
| myfile | 6.7% | 2.74% |
| wordbook | 5.8% | 1.55% |
| bookmall | 5.5% | 2.59% |
| search | 3.2% | 0.65% |
| daily | 3.0% | 1.28% |
| setting | 2.8% | 1.06% |
| mynotes | 2.1% | 0.43% |
| mine | 1.5% | 1.24% |
| bookshelf | 1.4% | 1.05% |
| homestory | 1.4% | 0.72% |
| myreadbooks | 1.2% | 0.80% |
| bookgroup | 1.1% | 0.99% |
| **17 路由均值** | **6.4%** | **1.70%** |

> 注：本轮最新截图使用同一测试后端状态（本地测试库中 article 1005 处于「已完成」状态，reader 底部显示完成区块，文字面积增大使该项占比高于上一轮 3.93%）。

**剩余差异说明**：剩余 1–5% 的像素差主要来自字体渲染差异（WebView 平台字体与 Compose 加载系统 NotoSansCJK / 衬线回退的抗锯齿与字重观感不同）、若干页面约 2–3 CSS px 的纵向基线偏移，以及个别长句换行位置差异。数值上并不是「像素级完全一致」，但布局、字号、行高、间距、配色与状态已基本对齐 v2。

## 测试与验收

- `./gradlew lintDebug testDebugUnitTest` 通过：**70 个单元测试**（Golden 契约 31、StoryEngine 7、K2 8、K3 6、K4 6、Core 12，0 失败）。
- `cd ui && npm test` 通过：**56 个测试**（5 个测试文件，0 失败）。
- `./gradlew assembleRelease` 通过，release APK **2,427,336 字节**（≤ 5 MB），已重新安装到模拟器并按上表完成 17 路由截图对照；补充核对结局页、summary 页（web/native 同流程截图差分别为 1.8% / 2.7%）。
- 实机（模拟器）回归补充验证：
  - 非法文章 id 显示 NavBar + 空态；非法书籍/书单 id 显示空态。
  - 「我的」在用户接口加载中/失败时仍显示功能入口。
  - 暗色阅读页、暗色查词弹层背景与卡片配色和 v2 一致。
  - 标星生词下划线主色 + 基线偏移与 v2 对齐。
  - 阅读器字号连点 A+ A+ A- 正确落到 17。
  - 书城 tag、已读 tab 点击后更新筛选与内容；搜索提交同步 keyword 路由。
  - 单词本空态、列表、选中态对照；书城网格同行卡片等高。

## 已知说明

- 本地示例后端对 `interactive_story/path_detail` 固定返回空 `pathNodes` 与固定 `storyEntry`，所以「再次进入接着上次进度」无法在本地后端上端到端演示；`StoryEngine.initialPageId` 的优先级（显式 pageId → 上次进度 → 章节入口 → 第一页）已由单元测试覆盖，`?pageId=` 深链已在模拟器验证。
- 阅读器查词弹层：暗色背景/卡片/主色已与 v2 一致，但弹层内容总高度与 v2 仍有约 50px 差异（正文衬线字体换行位置不同导致例句卡片行数/高度略有差别），尚未做到完全一致。
- 字体回退：Compose 的 `FontFamily.Serif` 与 WebView 的衬线字体在字宽上仍有细微差异，个别长句换行位置与 v2 不完全一致。
