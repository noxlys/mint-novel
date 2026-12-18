# K5 打磨与切换报告（2026-12-18）

## 切换决定

| 项目 | 结论 |
|---|---|
| 默认入口 | 已把 LAUNCHER 从 `ReaderActivity` 移到 `MainActivity`（`com.pageturn.reader.app.MainActivity`） |
| 预测性返回 | 只在 `MainActivity` 的 manifest 中开启 `android:enableOnBackInvokedCallback="true"`，`ReaderActivity` 保持旧返回逻辑 |
| WebView 外壳与 `web-v2` | **保留作为兜底 / 对照**；`ReaderActivity` 仍导出，可用 `adb shell am start -n com.pageturn.reader/.ReaderActivity --es ui web` 打开网页版 |
| targetSdk | **保持 35**。未升 36：Android 16 下 targetSdk 36 会让预测性返回默认开启并强制边到边，影响保留下来的 WebView 外壳（`onBackPressed()` 与 `windowOptOutEdgeToEdgeEnforcement`）。等确认退役外壳或改造完外壳后再评估升级 |
| 包体 | 开启 R8（`minifyEnabled` + `shrinkResources`），release 包 **2.3 MB**（要求 ≤ 5 MB） |
| 应用内更新 | 原生 `UpdateManager` + Compose 弹窗：前台每 30 秒检查 `/api/app/version`；发现新版本弹窗 → 下载进度 → 校验大小 → 调起 `ApkProvider` 安装；未授权未知来源时跳转系统设置并在返回后自动续装 |

## 性能对比

| 指标 | v2 WebView 基线（K0） | Kotlin 原生（release） |
|---|---|---|
| 冷启动 `am start -W`（3 次） | 1340–1360 ms（WebView 预热后） | 295 / 914 / 339 ms |
| 首页滑动 gfxinfo | 72 帧，Janky 18（25%），50th 25ms，90th 89ms，95th 150ms | 109 帧，Janky 5（4.6%），50th 17ms，90th 23ms，95th 25ms |

## 测试与验收

- `./gradlew lintDebug testDebugUnitTest` 通过：67 个单元测试（Golden 契约 31、StoryEngine 7、K2 8、K3 6、K4 6、Core 9）。
- `cd ui && npm test` 通过：56 个测试（含 37 个 golden 用例）。
- `./gradlew assembleRelease` 通过，R8 包已实机（模拟器）验证：首页、互动小说目录/正文、阅读器、网页版兜底、更新弹窗/下载/未知来源授权后续装均正常。
- 模拟器回归覆盖：
  - K0：`--es ui native` 打开原生 tab；v2 升级后正常；返回键行为正常。
  - K1：推荐/互动小说/书架/我的 四页与 v2 对照；加载、空、出错重试、有数据四态；切等级刷新；书架移出。
  - K2：首页 → 文章 → 查词 → 加生词 → 单词本看到 → 批量删除；句子笔记新增/删除；目录切章；文末答题；完成阅读与下一章；夜间/字号/译文设置重启后仍保留；阅读时长 30 秒上报与切后台补报。
  - K3：目录 → 正文（对话/旁白）→ 结局 → 总结 → 重玩；深链 `pageId` 进入指定页；跨章/选项跳转逻辑由 `StoryEngine` 单测覆盖。
  - K4：书城筛选、书籍详情与加书架、书单、往期、我的档案、我的笔记（查看原文/删除）、已读双 tab、设置、搜索（输入与深链 keyword）。
  - K5：原生入口、预测性返回返回栈、R8 release 运行、更新流程（版本提示、立即更新、下载、未知来源授权、安装器拉起）、网页兜底入口。

## 已知说明

- 本地示例后端对 `interactive_story/path_detail` 固定返回空 `pathNodes` 与固定 `storyEntry`，所以「再次进入接着上次进度」无法在本地后端上端到端演示；`StoryEngine.initialPageId` 的优先级（显式 pageId → 上次进度 → 章节入口 → 第一页）已由单元测试覆盖，`?pageId=` 深链已在模拟器验证。
- 字体回退：Compose 的 `FontFamily.Serif` 与 WebView 的衬线字体在字宽上略有差异，个别长句换行位置与 v2 不完全一致；字号、行高、间距数值均按 CSS 对齐。
- 单词本空态「去阅读」按钮：React 版因 `.action` 宽度收缩显示成圆形，原生版按 CSS 本意渲染为通栏胶囊按钮。
