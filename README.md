# 彗星英语（Comet English）· 开源阅读客户端

一个**无需登录、无 VIP、无内购、无广告**的 Android 阅读应用：内置离线 H5 阅读界面，配合自建的 Node.js + SQLite 后端提供书籍、文章阅读、单词本、笔记、书架和互动小说功能。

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
- **离线 H5 外壳**：H5 资源内置在 APK `assets/web-v2/`（React 前端源码在 `ui/`），不依赖原服务端页面
- **自建后端**：书籍、文章、词典、生词、笔记、互动小说数据都在本地 SQLite

## 目录结构

```
mint-novel/
├── app/                       Android 工程（Java + WebView 容器）
│   └── src/main/
│       ├── java/.../ReaderActivity.java
│       ├── res/               图标、主题、字符串
│       └── assets/web-v2/     内置 H5 离线包（ui/ 构建产物）
├── ui/                        H5 前端源码（Vite + React + TypeScript）
├── server/                    自建后端（Node.js + SQLite）
│   ├── server.js              全部接口实现（支持完整语料库）
│   ├── import_corpus.py       全库语料 ZIP → SQLite 导入脚本
│   ├── seed.js                示例书籍 / 文章 / 互动小说《守灯人》
│   └── README.md              接口清单
├── dist/彗星英语-0.0.1.apk     已构建 APK
├── docs/                      模拟器截图
└── LICENSE
```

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
- **默认后端**：APK 默认连接已部署的 `http://193.112.22.24:8787`，直接安装启动即可：

  ```sh
  adb install -r dist/彗星英语-0.0.1.apk
  adb shell am start -n com.pageturn.reader/.ReaderActivity
  ```

- **临时指定其他后端**（会持久化记住）：

  ```sh
  adb shell am start -n com.pageturn.reader/.ReaderActivity --es api_base http://192.168.1.100:8787
  ```

### 3. 自行构建 APK

```sh
export ANDROID_HOME=/path/to/android-sdk   # 需要 platform android-35、build-tools 35.0.0、JDK 17
./gradlew assembleRelease
# 产物：app/build/outputs/apk/release/app-release.apk
```

发布签名配置位于根目录 `keystore.properties`，密钥库为 `release/mint-novel-release.jks`（alias：`mintnovel`，有效期 10000 天）。`assembleRelease` 会自动使用该签名；证书 SHA-256：`0a5170670c69817315061ca019be232571ea222458a94d314a6376c8f1a70057`。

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
