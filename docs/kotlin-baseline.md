# K0 v2 基线记录（2026-12-18）

设备：Pixel_API_36 模拟器（1080×2400，420dpi，411dp 宽），本地后端 `http://10.0.2.2:8787`。

- 冷启动 `am start -W`（WebView 预热后）：约 1.34–1.36 秒；升级工具链后的首次冷启动 6.3 秒（含 WebView 初始化）。
- 首页滑动（两次 300ms 上滑）`dumpsys gfxinfo`：Total frames 72，Janky frames 18（25%），50th 25ms，90th 89ms，95th 150ms，99th 250ms。
- 截图基准：`/tmp/kotlin-ref/v2-home.png`（升级前）、`/tmp/kotlin-ref/k0-v2-after-upgrade.png`（升级后一致）。
