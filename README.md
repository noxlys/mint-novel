# 彗星英语（Comet English）· 开源阅读客户端

一个**无需登录、无 VIP、无内购、无广告**的 Android 阅读应用。Kotlin + Jetpack Compose 客户端和 React WebView 共用 Node.js 阅读接口。使用 PostgreSQL 可在设备之间同步进度、答题记录和互动小说存档，也可沿用 SQLite 运行基础阅读服务。

- 应用名：彗星英语（`com.pageturn.reader`）
- Android 8.0+（minSdk 26），targetSdk 35，竖屏
- 后端使用 Node.js 22.13+。PostgreSQL 模式依赖 `pg`，SQLite 模式使用内置的 `node:sqlite`。
- 许可：[MIT](LICENSE)（原创代码）；H5 第三方素材说明见文末

## 特性

- **完全免费**：没有登录、注册、VIP、会员、支付、内购、广告、课程售卖等任何入口
- **免登录阅读**　首次连接 PostgreSQL 服务会为本次安装创建独立读者。阅读内容全部开放。
- **阅读**：文章正文、句子翻译、重点词标注、点击查词（音标 + 释义）、加入生词本、笔记、书架
- **单词本**：收藏单词数统计、单词列表、移除
- **互动小说**：列表 → 目录 → 对话/旁白 → 结局 → 阅读完成总结
- **Kotlin + Compose 原生界面**：17 个路由全部原生实现（`app/src/main/java/com/pageturn/reader/`）；桌面入口组件名为 `.ReaderActivity`（`activity-alias`，指向 `MainActivity`）
- **H5 兜底入口**：React 版源码在 `ui/`，构建产物在 `assets/web-v2/`；如需对照网页版，可用 `adb shell am start -n com.pageturn.reader/.WebShellActivity --es ui web`（桌面入口组件名仍为 `.ReaderActivity`，现为指向 `MainActivity` 的 `activity-alias`）
- **应用内更新**：原生 `UpdateManager` + Compose 弹窗，前台每 30 秒检查 `/api/app/version`
- **设备同步**　同一安装里的原生界面和 WebView 共用一份设备凭证。其他设备默认各自独立，可在设置里主动配对。SQLite 保留单读者模式，限可信环境使用。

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
├── server/                    自建后端（Node.js）
│   ├── server.js              根据 DATABASE_URL 选择存储
│   ├── postgres-server.js     PostgreSQL 服务，阅读统计和互动存档
│   ├── reader-session.js      设备凭证、配对、解绑及请求身份校验
│   ├── reader-schema.js       个人表升级与行级隔离策略
│   ├── sqlite-server.js       原 SQLite 服务
│   ├── import_corpus.js       SQLite 资源库或语料 ZIP → PostgreSQL
│   ├── import_dictionary.js   PostgreSQL 词典导入与语境词组提取
│   ├── export_library.py      从 SQLite 单独导出书库和词典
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

### 设备间同步

在保留阅读记录的设备上打开「设置 → 设备同步 → 生成配对码」。在另一台尚无阅读数据的设备上选择「输入配对码」，输入 16 位码。配对码 5 分钟内有效，只能使用一次。配对后可以读写同一份书架、笔记、进度、生词和互动存档。配对前请确认两台设备都连接同一个 PostgreSQL 服务。

- 需要停止共享时，在要保留的设备上选择「解除其他设备同步」。其他设备的凭证及未使用的配对码会失效。解除同步会阻止新的访问，无法远程擦除对方已经查看或另行保存的内容。
- 卸载、清空应用数据或清除浏览器站点数据可能丢失本机凭证。更换设备前请先配对并确认能看到原有记录。没有其他有效设备时，公开的读者编号不能找回记录。
- 旧版客户端可以匿名浏览书库和查词。保存个人数据需要支持设备凭证的新客户端。旧共享库里的个人数据不自动归属任何新读者。

### 1. 启动后端

联调建议准备一个独立的 PostgreSQL 空库，以下命令假定库名为 `mint_novel`，当前用户有建表权限且不是超级用户，也没有 BYPASSRLS 权限。首次启动会在空库写入示例书籍、练习题和互动小说《守灯人》。

```sh
cd server
npm ci
export DATABASE_URL=postgresql://127.0.0.1:5432/mint_novel
export TZ=Asia/Shanghai
# 已有带词典的 reader.db 时，首次使用完整书库前执行一次
# npm run import-library:pg
npm start
```

访问 `GET /health` 可查看 `data_mode`、书库规模和 `dictionary.total`。完整库应为 `corpus`。从已有 SQLite、语料 ZIP 或单独的 ECDICT CSV 导入，见 [书库与词典导入](server/POSTGRES.md#导入书库和词典)。

未设置 `DATABASE_URL` 时，服务保留原有 SQLite 工作方式。两种存储独立，切换不会迁移原有进度。空字符串或无法连接的 PostgreSQL 地址会导致启动失败。

```sh
cd server
unset DATABASE_URL
node server.js
# 默认监听 0.0.0.0:8787，直接使用 reader.db，仅空库载入示例数据
# 可选环境变量：PORT=8787 HOST=0.0.0.0 DB_PATH=./reader.db
```

已有完整的 `server/reader.db` 时可以直接使用。原始数据和读者记录均不随仓库或 APK 分发。自行准备 SQLite 时，依次运行下列两个 Python 脚本。2026-12-17 版有 836 本可读书（含 20 本互动小说）、8,575 篇章节和 325 个书单，其中 250 个书单含可读书。

```sh
cd server
python3 import_corpus.py /path/to/百词斩薄荷阅读全库_20261217.zip --db ./reader.db
```

导入本地词典（ECDICT 英汉词典 + 语料上下文词汇，约 78 万词条）：

```sh
cd server
python3 import_dict.py --db ./reader.db --ecdict /path/to/ecdict.csv
```

需要新的 SQLite 示例库时，设置 `DB_PATH` 指向新文件再启动。已有数据库请先备份。

### 2. 安装并运行 Kotlin 客户端

在云端构建环境中先运行 `(cd ui && npm ci && npm run build)`，把最新网页和设备同步逻辑打入 APK。

如需和正式应用并排安装，运行 `./gradlew :app:assembleDebug -PreaderPreview=true`。体验版的包名为 `com.pageturn.reader.preview`，拥有独立的存储和设备身份。它使用调试签名，关闭了应用调试和正式包更新。服务地址在构建时确定，默认为正式 HTTPS 服务，忽略外部传入的地址。体验版不会自动复制旧安装的数据。请在卸载前将需要保留的记录配对到另一份安装。

使用当前源码构建的 Debug 包体验 Kotlin 界面。`dist/彗星英语-0.0.1.apk` 保留旧版 H5 界面。合并源码不会自动更新 GitHub Release 或服务器的 `/apk`。

```sh
# 在仓库根目录运行，需要 JDK 17、Android SDK Platform 36 和 Build Tools 36.0.0
export ANDROID_HOME=/path/to/android-sdk
./gradlew assembleDebug
adb install -r app/build/outputs/apk/debug/app-debug.apk
adb shell am start -n com.pageturn.reader/.app.MainActivity
```

Debug 首次启动默认通过 `http://10.0.2.2:8787` 连接 Android 模拟器的宿主机。调试包支持用 `api_base` 指定可达的测试地址，原生和 WebView 共用该设置。以下是通过 USB 连接真机，并把设备端口转给开发机上服务的示例。

```sh
adb reverse tcp:8787 tcp:8787
adb shell am start -S -n com.pageturn.reader/.app.MainActivity --es api_base http://127.0.0.1:8787
adb shell am start -S -n com.pageturn.reader/.WebShellActivity --es ui web --es api_base http://127.0.0.1:8787
```

构建时可通过 `-PreaderApiBase=https://reader.example/mint` 或环境变量 `READER_API_BASE` 设置默认地址。填写服务根地址，不要附加 `/api/ireading/new_reading`。使用路径前缀时，反向代理需要把该前缀下的 API、静态文件和 APK 请求一并转发。

### 3. 构建与验证

```sh
(cd ui && npm ci && npm run lint && npm run typecheck && npm test && npm run build)
./gradlew assembleDebug testDebugUnitTest lintDebug
# 配置签名后构建启用 R8 的发布包
./gradlew assembleRelease -PrequireReleaseSigning=true
# 产物 app/build/outputs/apk/release/app-release.apk
```

修改 `ui/src/api/*.ts` 的数据映射后，在 `ui/` 下运行 `npm run golden` 重新生成契约样本，再运行 `./gradlew testDebugUnitTest` 校验 Kotlin 端输出。Gradle 命令均在仓库根目录运行。

独立运行单测会跳过需要临时后端的用例。CI 另用隔离的 PostgreSQL 测试库运行 [服务端与两个真实客户端的 HTTP 回归](server/POSTGRES.md#云端回归测试)，并检查答题、阅读时长和两个结局是否实际保存。

发布签名配置保存在未跟踪的 `keystore.properties` 或环境变量中。GitHub Actions 发布流程使用仓库 Secrets。完整 CI/CD 流程、密钥轮换与服务器手动更新方式见 [docs/ci-cd.md](docs/ci-cd.md)。

## 发版清单

1. **版本号**　默认构建沿用 `1.0.12`（`versionCode 10012`）。可通过 Gradle 参数 `-PversionName` 和 `-PversionCode` 或环境变量 `APP_VERSION_NAME` 和 `APP_VERSION_CODE` 覆盖。发布时确认新版本码高于已分发版本。
2. **启动入口**　保留 `.ReaderActivity` 桌面别名并指向 `MainActivity`。通过 `WebShellActivity` 打开 React 对照页。
3. **签名**　使用受控的签名材料，发布前核对证书与存量安装的升级兼容性。不要提交密钥或密码。
4. **后端 `apk.json`**　`versionCode` 与包内一致、`sha256` 填 `shasum -a 256 app-release.apk` 的结果（客户端会校验 sha256、文件大小、包名与 versionCode；sha256 不匹配会拒绝安装）；`apkUrl` 只允许与 `apiBase` 同 host。
5. **后端地址**　Release 包忽略外部传入的 `--es api_base`，默认使用 `https://193.112.22.24/mint`。自建服务可在构建时指定 `-PreaderApiBase=https://reader.example.org`。
6. **验证**　`./gradlew lintDebug testDebugUnitTest`、`cd ui && npm test`、`./gradlew assembleRelease -PrequireReleaseSigning=true` 全部通过，包体 ≤ 5 MB。

## 已去除的内容

- 登录/注册/账号体系：无登录页、无跳转登录、无账号绑定
- VIP/会员：无会员横幅、无会员中心、无续费/开通入口、无试用会员提示
- 支付/内购/售卖：无支付弹窗、无购买按钮、无价格/套餐入口
- 内容默认解锁。PostgreSQL 使用独立读者身份，SQLite 使用单读者。前端不展示会员和支付入口。

## 后端接口

见 [server/README.md](server/README.md)。未实现的接口统一返回 `{code:1,data:null}`，前端按空态处理。

## 开源许可与第三方素材说明

- 本项目**原创代码**（Android 容器、Node.js 后端、示例数据、脚本与文档）采用 [MIT License](LICENSE)。
- `app/src/main/assets/web-v2/` 是 `ui/` 的构建产物，与原创代码同样采用 [MIT License](LICENSE)。
- `app/src/main/assets/web/` 中的 H5 页面代码、字体与图片素材来自对原应用快照的整理，版权归原权利人所有，**不在 MIT 许可范围内**，仅用于个人学习研究，请勿商用或公开再分发。如需公开商用发布，请替换为自有 H5 实现与素材（clean-room）。
