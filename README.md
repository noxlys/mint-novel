# 彗星英语（Comet English）· 开源阅读客户端

一个**无需登录、无 VIP、无内购、无广告**的 Android 阅读应用：界面已用 **Kotlin + Jetpack Compose** 原生重写，配合自建的 Node.js + SQLite 后端提供书籍、文章阅读、单词本、笔记、书架和互动小说功能。React H5 版本保留为调试/兜底入口。

- 应用名：彗星英语（`com.pageturn.reader`）
- Android 8.0+（minSdk 26），targetSdk 35，竖屏
- 后端：零依赖 Node.js（需要 Node 22+，使用内置 `node:sqlite`）
- 许可：[MIT](LICENSE)（原创代码）；H5 第三方素材说明见文末

## 特性

- **完全免费**：没有登录、注册、VIP、会员、支付、内购、广告、课程售卖等任何入口
- **固定本地用户**：后端直接返回本地用户，VIP 权限字段内部全开，所有内容可直接阅读
- **阅读**：文章正文、句子翻译、重点词标注、点击查词（音标 + 释义）、加入生词本、笔记、书架
- **单词本**：收藏单词数统计、单词列表、移除
- **互动小说**：列表 → 目录 → 对话/旁白 → 结局 → 阅读完成总结
- **Kotlin + Compose 原生界面**：17 个路由全部原生实现（`app/src/main/java/com/pageturn/reader/`）；桌面入口组件名为 `.ReaderActivity`（`activity-alias`，指向 `MainActivity`）
- **H5 兜底入口**：React 版源码在 `ui/`，构建产物在 `assets/web-v2/`；如需对照网页版，可用 `adb shell am start -n com.pageturn.reader/.WebShellActivity --es ui web`（桌面入口组件名仍为 `.ReaderActivity`，现为指向 `MainActivity` 的 `activity-alias`）
- **应用内更新**：原生 `UpdateManager` + Compose 弹窗，前台每 30 秒检查 `/api/app/version`
- **自建后端**：书籍、文章、词典、生词、笔记、互动小说数据都在本地 SQLite

## 目录结构

```
mint-novel/
├── app/                       Android 工程（Kotlin + Compose 原生 + WebView 兜底）
│   └── src/main/
│       ├── java/com/pageturn/reader/
│       │   ├── reader/feature/  原生页面（首页、书架、阅读器、互动小说等 17 个路由）
│       │   ├── reader/data/     接口与 mapper
│       │   ├── reader/core/     网络、缓存、设置、更新
│       │   └── app/             MainActivity、路由、导航、主题
│       ├── java/.../WebShellActivity.java  WebView 外壳（兜底入口）
│       ├── res/               图标、主题、字符串
│       ├── assets/web/        原版 H5 快照，仅供源码对照
│       └── assets/web-v2/     内置 H5 离线包（ui/ 构建产物）
├── ui/                        React H5 源码（规格与兜底；含 golden 测试）
├── server/                    自建后端（Node.js + SQLite）
│   ├── server.js              全部接口实现（支持完整语料库）
│   ├── import_corpus.py       全库语料 ZIP → SQLite 导入脚本
│   ├── seed.js                示例书籍 / 文章 / 互动小说《守灯人》
│   └── README.md              接口清单
├── dist/彗星英语-0.0.1.apk     已构建 APK
├── docs/                      模拟器截图
└── LICENSE
```

## 原版 H5 存档

[原版 H5](app/src/main/assets/web/) 保留在原路径，入口文件是 [moon-reading.html](app/src/main/assets/web/moon-reading.html)。配套的旧 WebView 加载逻辑可在 [原版 ReaderActivity.java](https://github.com/noxlys/mint-novel/blob/4cf13d59153e21c94d57c869678ccd6240360229/app/src/main/java/com/pageturn/reader/ReaderActivity.java) 中查看。

Android 构建会排除这个存档。桌面启动仍进入 Kotlin 原生页面，WebShellActivity 加载 React 版。运行 `npm run build` 只更新 `web-v2/`。

## 快速开始

### 1. 启动后端

```sh
cd server
node server.js
# 默认监听 0.0.0.0:8787，首次启动自动创建 reader.db 并灌入示例数据
# 可选环境变量：PORT=8787 HOST=0.0.0.0 DB_PATH=./reader.db
```

导入完整语料（836 本可读书、8,575 篇章节、325 个书单、20 本互动小说）：

```sh
cd server
python3 import_corpus.py /path/to/百词斩薄荷阅读全库_20261217.zip --db ./reader.db
```

导入本地词典（ECDICT 英汉词典 + 语料上下文词汇，约 78 万词条）：

```sh
cd server
python3 import_dict.py --db ./reader.db --ecdict /path/to/ecdict.csv
```

重置数据：删除 `server/reader.db` 后重启。

当前线上后端：`http://193.112.22.24:8787`（systemd 服务 `mint-novel`，数据目录 `/opt/mint-novel`）。

### 2. 安装并运行 APK

- **手机直接下载**：浏览器打开 `http://193.112.22.24:8787/apk` 下载最新 APK（当前 0.0.1，正式签名版）。
- **应用内更新**：启动 App 时会自动检查 `http://193.112.22.24:8787/api/app/version`，有新版本会弹窗提示，一键下载并调起安装器（首次需要允许“安装未知应用”）。
- **默认后端**：APK 默认连接已部署的 `http://193.112.22.24:8787`，直接安装启动即可（入口为 `MainActivity`）：

  ```sh
  adb install -r dist/彗星英语-0.0.1.apk
  adb shell am start -n com.pageturn.reader/.app.MainActivity
  ```

- **临时指定其他后端**（仅 debug 包有效，会持久化记住）：

  ```sh
  # 仅 debug 包接受外部传入的 api_base（release 包忽略并使用默认线上后端）
  adb shell am start -n com.pageturn.reader/.app.MainActivity --es api_base http://192.168.1.100:8787
  ```

- **打开网页版对照 / 兜底**：

  ```sh
  adb shell am start -n com.pageturn.reader/.WebShellActivity --es ui web --es api_base http://192.168.1.100:8787
  ```
  网页版页面按旧方式访问；原生页面统一由 `MainActivity` 承载。

### 3. 自行构建 APK

```sh
export ANDROID_HOME=/path/to/android-sdk   # 需要 platform android-36、build-tools 36.x、JDK 17
./gradlew assembleDebug                    # 调试包（默认入口 MainActivity）
./gradlew testDebugUnitTest                # 单元测试 + golden 契约测试
./gradlew assembleRelease                  # 开启 R8 的正式包
# 产物：app/build/outputs/apk/release/app-release.apk
```

与 React 侧的 mapper 契约测试：修改 `ui/src/api/*.ts` 后，在 `ui/` 下执行 `npm run golden` 重新生成 `ui/src/api/__golden__/*.golden.json`，再跑 `./gradlew testDebugUnitTest` 校验 Kotlin 端输出一致。

发布签名配置位于根目录 `keystore.properties`，密钥库为 `release/mint-novel-release.jks`（alias：`mintnovel`，有效期 10000 天）。`assembleRelease` 会自动使用该签名；证书 SHA-256：`0a5170670c69817315061ca019be232571ea222458a94d314a6376c8f1a70057`。

## 发版清单

发版前逐项确认（对应验收报告 A1–A3）：

1. **版本号**：`app/build.gradle` 的 `versionCode` 每次发布必须递增（当前 `2`，`versionName 0.1.0`）；老用户靠 `versionCode` 判断是否有更新。
2. **启动入口组件名不能变**：桌面 `LAUNCHER` 固定在 `.ReaderActivity`（`activity-alias` → `MainActivity`）；`WebShellActivity` 只作为网页兜底/调试入口。不要改别名或把 `LAUNCHER` 移走。
3. **签名**：使用 `keystore.properties` 指定的 `release/mint-novel-release.jks`；证书 SHA-256 应为 `0a5170670c69817315061ca019be232571ea222458a94d314a6376c8f1a70057`。客户端安装更新前会校验下载包签名与当前安装一致。
4. **后端 `apk.json`**：`versionCode` 与包内一致、`sha256` 填 `shasum -a 256 app-release.apk` 的结果（客户端会校验 sha256、文件大小、包名与 versionCode；sha256 不匹配会拒绝安装）；`apkUrl` 只允许与 `apiBase` 同 host。
5. **后端地址**：release 包忽略外部传入的 `--es api_base`，始终使用默认 `http://193.112.22.24:8787`；本地联调请用 debug 包。
6. **验证**：`./gradlew lintDebug testDebugUnitTest`、`cd ui && npm test`、`./gradlew assembleRelease` 全部通过，包体 ≤ 5 MB。

## 已去除的内容

- 登录/注册/账号体系：无登录页、无跳转登录、无账号绑定
- VIP/会员：无会员横幅、无会员中心、无续费/开通入口、无试用会员提示
- 支付/内购/售卖：无支付弹窗、无购买按钮、无价格/套餐入口
- 后端固定本地用户并在内部返回内容已解锁状态，前端不展示任何会员/支付相关 UI

## 后端接口

见 [server/README.md](server/README.md)。未实现的接口统一返回 `{code:1,data:null}`，前端按空态处理。

## 开源许可与第三方素材说明

- 本项目**原创代码**（Android 容器、Node.js 后端、示例数据、脚本与文档）采用 [MIT License](LICENSE)。
- `app/src/main/assets/web-v2/` 是 `ui/` 的构建产物，与原创代码同样采用 [MIT License](LICENSE)。
- `app/src/main/assets/web/` 中的 H5 页面代码、字体与图片素材来自对原应用快照的整理，版权归原权利人所有，**不在 MIT 许可范围内**，仅用于个人学习研究，请勿商用或公开再分发。如需公开商用发布，请替换为自有 H5 实现与素材（clean-room）。
