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
│       │   ├── feature/  原生页面（首页、书架、阅读器、互动小说等 17 个路由）
│       │   ├── data/     接口与 mapper
│       │   ├── core/     网络、缓存、设置、更新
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
├── dist/彗星英语-0.0.1.apk     历史 H5 安装包
├── docs/                      模拟器截图
└── LICENSE
```

## 原版 H5 存档

[原版 H5](app/src/main/assets/web/) 保留在原路径，入口文件是 [moon-reading.html](app/src/main/assets/web/moon-reading.html)。配套的旧 WebView 加载逻辑可在 [原版 ReaderActivity.java](https://github.com/noxlys/mint-novel/blob/4cf13d59153e21c94d57c869678ccd6240360229/app/src/main/java/com/pageturn/reader/ReaderActivity.java) 中查看。

Android 构建会排除这个存档。桌面启动仍进入 Kotlin 原生页面，WebShellActivity 加载 React 版。在 `ui/` 运行 `npm run build` 只更新 `web-v2/`。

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

### 2. 安装并运行 Kotlin 客户端

使用当前源码构建的 Debug 包体验 Kotlin 界面。`dist/彗星英语-0.0.1.apk` 保留旧版 H5 界面。合并源码不会自动更新 GitHub Release 或服务器的 `/apk`。

```sh
# 在仓库根目录运行，需要 JDK 17、Android SDK Platform 36 和 Build Tools 36.0.0
export ANDROID_HOME=/path/to/android-sdk
./gradlew assembleDebug
adb install -r app/build/outputs/apk/debug/app-debug.apk
adb shell am start -n com.pageturn.reader/.app.MainActivity
```

APK 默认使用已部署的后端。Debug 包可以通过 `api_base` 指定测试服务并记住地址，Release 包忽略该参数。将以下示例地址换成本机后端的地址。

```sh
# 原生页面
adb shell am start -n com.pageturn.reader/.app.MainActivity --es api_base http://192.168.1.100:8787
# React 网页对照
adb shell am start -n com.pageturn.reader/.WebShellActivity --es ui web --es api_base http://192.168.1.100:8787
```

### 3. 构建与验证

```sh
(cd ui && npm ci && npm run lint && npm run typecheck && npm test && npm run build)
./gradlew assembleDebug testDebugUnitTest lintDebug
# 配置签名后构建启用 R8 的发布包
./gradlew assembleRelease -PrequireReleaseSigning=true
# 产物 app/build/outputs/apk/release/app-release.apk
```

修改 `ui/src/api/*.ts` 的数据映射后，在 `ui/` 下运行 `npm run golden` 重新生成契约样本，再运行 `./gradlew testDebugUnitTest` 校验 Kotlin 端输出。Gradle 命令均在仓库根目录运行。

发布签名配置保存在未跟踪的 `keystore.properties` 或环境变量中。GitHub Actions 发布流程使用仓库 Secrets。完整 CI/CD 流程、密钥轮换与服务器手动更新方式见 [docs/ci-cd.md](docs/ci-cd.md)。

## 发版清单

1. **版本号**　默认构建沿用 `1.0.12`（`versionCode 10012`）。可通过 Gradle 参数 `-PversionName` 和 `-PversionCode` 或环境变量 `APP_VERSION_NAME` 和 `APP_VERSION_CODE` 覆盖。发布时确认新版本码高于已分发版本。
2. **启动入口**　保留 `.ReaderActivity` 桌面别名并指向 `MainActivity`。通过 `WebShellActivity` 打开 React 对照页。
3. **签名**　使用受控的签名材料，发布前核对证书与存量安装的升级兼容性。不要提交密钥或密码。
4. **后端 `apk.json`**　`versionCode` 与包内一致、`sha256` 填 `shasum -a 256 app-release.apk` 的结果（客户端会校验 sha256、文件大小、包名与 versionCode；sha256 不匹配会拒绝安装）；`apkUrl` 只允许与 `apiBase` 同 host。
5. **后端地址**　Release 包忽略外部传入的 `--es api_base`，始终使用默认 `http://193.112.22.24:8787`；本地联调请用 debug 包。
6. **验证**　`./gradlew lintDebug testDebugUnitTest`、`cd ui && npm test`、`./gradlew assembleRelease -PrequireReleaseSigning=true` 全部通过，包体 ≤ 5 MB。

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
