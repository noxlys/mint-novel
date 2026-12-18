# 薄荷小说（薄荷阅读 / 互动小说 H5）独立 APK

把百词斩内嵌的「薄荷阅读 / 互动小说」H5（`moon-reading`）还原为一个独立可安装的 Android 应用。

## 成品

- **APK**：`dist/薄荷小说-1.0.0.apk`（约 13 MB，debug 签名，可直接 `adb install`）
- 包名：`com.mintnovel.app`；应用名：薄荷小说
- minSdk 26（Android 8.0+），targetSdk 35，竖屏
- 截图：`docs/screenshot-login.png`（模拟器 Android 15 实机启动截图）

## 实现方式

1. **H5 全量离线包**：`app/src/main/assets/web/`
   - 从进度包 `work/out/h5` 与 CDN `ali.bczcdn.com/moon-reading/assets/` 补齐了全部 198 个 JS 分包（含 `interactiveFiction`、`index-57fc3311` 等懒加载 chunk）、CSS、22 个字体、16 张背景图、`mint.svg`，共 239 个文件 / 22.9 MB。
   - `moon-reading.html` 与 `index-83f77e89.css` 已改写为本地相对路径。
2. **WebView 容器**：`MainActivity.java`
   - 加载 `https://reading.baicizhan.com/h5/moon-reading.html`，通过 `shouldInterceptRequest` 把 `/h5/*`、`ali.bczcdn.com/moon-reading/assets/*`、`mint-reading/yzy/*` 等请求映射到 APK 内置资源（带正确 MIME 与 CORS 头），页面 URL/源仍保持为 `reading.baicizhan.com`，因此同源接口、Cookie、登录回跳都正常。
   - 其余请求（接口 `device.baicizhan.com` / `du.baicizhan.com`、登录页 `cya-account.baicizhan.com`、CDN 兜底资源）走真实网络。
   - 开启 JS / DOM Storage / 第三方 Cookie / 媒体自动播放 / 混合内容；白底浅色状态栏，顶部品牌薄荷绿进度条，断网时显示重试页，支持返回键回退。
3. **图标**：由线上 `mint.svg` 渲染生成各密度 `ic_launcher.png`。

## 自建后端（方案 B，已接入）

APK 内 H5 的接口地址已改为读取运行时注入的 `window.__MINT_API_BASE__`（由 `MainActivity` 从 SharedPreferences / Intent 读取，默认 `http://10.0.2.2:8787`）。同时已把 H5 里写死的 `https://du.baicizhan.com` 等接口地址替换掉，并把 401 跳登录、VIP 横幅跳登录逻辑改为控制台提示，不再跳转百词斩登录页。

后端在 [`server/`](server/README.md)：零依赖 Node.js + 内置 SQLite，启动：

```sh
cd server && node server.js        # 0.0.0.0:8787，首次自动建库并灌入示例数据
```

- 模拟器：直接启动 APK（默认连 `http://10.0.2.2:8787`）。
- 真机：`adb shell am start -n com.mintnovel.app/.MainActivity --es api_base http://<电脑局域网IP>:8787`
- 已实现：固定用户（VIP 全开）、首页/推荐/热榜、书籍列表/详情、文章阅读（段落/句子/翻译/单词标注/词典查词）、生词本（加入/删除/统计/列表）、笔记、书架、互动小说（列表/目录/章节/对话/旁白/结局/总结）。
- 内容：内置 3 本公版/改编英文书（6 篇）与原创互动小说《守灯人》（3 页）；可在 `server/seed.js` 自行扩充。
- 未实现接口统一返回 `{code:1,data:null}`，前端按空态处理。

## 构建

```sh
export ANDROID_HOME=/opt/homebrew/share/android-commandlinetools
cd mint-novel
./gradlew assembleDebug
# 产物：app/build/outputs/apk/debug/app-debug.apk
```

## 已知边界

- 这是 H5 的 WebView 封装，不包含百词斩原生壳的支付 SDK、微信分享、原生录音等能力；相关按钮可能不可用或回退到 H5 逻辑。
- 页面与接口属于线上服务，若官方更新接口/资源哈希，内置快照可能需要同步更新。
- 字体、图片、页面代码版权归百词斩及原权利人所有，仅供学习研究，请勿商用再分发。
