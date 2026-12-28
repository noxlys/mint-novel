# GitHub CI/CD、安全加固与本地开发工具指南

本仓库（`noxlys/mint-novel`）参考了 `mihonapp/mihon`、`android/nowinandroid` 及 OSSF Supply-Chain 最佳实践，采用 GitHub Actions 实现持续集成、供应链安全审计与客户端 Release 自动化；线上后端服务器当前保持手动更新。

## 1. 工作流与自动化配置概览

| 配置文件 | 触发时机 | 核心动作与安全特性 |
| --- | --- | --- |
| [.github/workflows/ci.yml](../.github/workflows/ci.yml) | PR / Push 到 `main`、手动触发 | 按路径选择检查，审查 PR 依赖。`ui-check` 运行 oxlint、tsc、Web 客户端 HTTP 测试和 Vite 构建。`server-check` 检查 SQLite、PostgreSQL 和导入脚本。`android-build` 校验 Wrapper，构建 APK，运行 JVM 测试、跨端存档回归与 Android Lint，上传 SARIF。`ci-gate` 汇总结果。 |
| [.github/workflows/release-android.yml](../.github/workflows/release-android.yml) | 推送 Tag `vX.Y.Z`（或 `vX.Y.Z-*`）、手动触发 | 仓库归属校验（防 fork 误触发）→ 禁用缓存防投毒（`package-manager-cache: false` + `cache-disabled: true`）→ Wrapper 校验 → UI/Server 检验与构建 → Secrets 解码 JKS → `lintDebug` + 签名 `assembleRelease` → `apksigner` 验签 → **SLSA 构建溯源证明**（`attest-build-provenance`）→ 生成 `apk.json` / `SHA256SUMS.txt` 并发布 GitHub Release |
| [.github/workflows/security.yml](../.github/workflows/security.yml) | PR / Push 到 `main`、每周定时、手动触发 | `actionlint`（含 `shellcheck`）工作流语法审计 + `zizmor`（`pedantic` 模式）安全审计 + `gitleaks`（含自定义 keystore 密码规则）防泄密扫描 + `gradle/actions/dependency-submission` 上报 Gradle 依赖图 |
| [.github/dependabot.yml](../.github/dependabot.yml) | 每周定时 | 自动检查 `github-actions`（支持 SHA 锁定升级）、`/ui`（npm）与 `/`（Gradle），均配置 **7 天供应链冷却期（`cooldown: 7d`）** |
| [.github/release.yml](../.github/release.yml) | 生成 Release Notes 时 | 按标签（`android` / `ui` / `server` / `security` / `dependencies`）自动分类更新日志 |
| [.gitleaks.toml](../.gitleaks.toml) | 本地与 CI 扫描 | 在默认规则基础上增加 `android-keystore-properties` 规则，阻止 `storePassword` / `keyPassword` 再次误入仓库 |

三个需要数据库的检查各自启动 PostgreSQL 17 服务容器。测试只读取 `TEST_DATABASE_URL`，每组使用隔离的 schema。Android 测试客户端先配对并写入。后端重启后，Web 测试客户端使用独立凭证和新的配对码连接同一读者，核对并修改记录。服务器实现、依赖或共用测试夹具变化也会触发两个客户端的回归。命令见 [PostgreSQL 联调说明](../server/POSTGRES.md#云端回归测试)。

### 已实施的供应链安全加固（`zizmor --persona=pedantic` 零告警）

- **全量 Commit-SHA 锁定**：所有第三方与官方 Action 均锁定 40 位 Commit SHA（并附版本号注释），防止上游 Tag 劫持。
- **最小权限原则**：所有工作流顶层统一 `permissions: {}`，仅按 Job 声明必要权限并附带用途注释；所有 `actions/checkout` 显式关闭 `persist-credentials: false`。
- **零模板注入**：所有动态上下文均通过 `env:` 传入，不在 `run:` 中直接插值 `${{ ... }}`。
- **发布构建防缓存投毒**：`release-android.yml` 显式禁用 npm 与 Gradle 缓存，确保签名 APK 完全从锁文件与官方源干净构建。
- **SLSA 溯源验证**：下载任意正式版 APK 后，可通过以下官方命令验证其确由本仓库工作流构建且未经篡改：
  ```sh
  gh attestation verify comet-english-1.0.13.apk --repo noxlys/mint-novel
  ```

---

## 2. 本地工具链配置（Windows `D:\APP` 规范）

为支持本地完整运行前端测试、Android 构建/Lint 以及 CI 工作流安全审计，本机工具按 `D:\APP` 既有目录约定配置如下：

| 工具 | 目录路径 | 环境变量 / PATH | 说明 |
| --- | --- | --- | --- |
| **Android SDK** | `D:\APP\Android\Sdk` | `ANDROID_HOME`、`ANDROID_SDK_ROOT`、`platform-tools`、`cmdline-tools\latest\bin` | 当前构建需要 `platforms;android-36` 和 `build-tools;36.0.0`，SDK 路径也可在未跟踪的 `local.properties` 中指定 |
| **JDK 17 (Temurin)** | `D:\APP\jdk-17.0.21.1` | `JAVA17_HOME` | 专供 Gradle 9.4.1 / AGP 9.2.1 使用，**不覆盖**现有 `D:\APP\java`（Java 25） |
| **actionlint** | `D:\APP\actionlint-1.7.12` | 已加入用户 `Path` | 本地校验 `.github/workflows/*.yml` 语法与表达式 |
| **shellcheck** | `D:\APP\shellcheck-0.12.0` | 已加入用户 `Path` | 由 `actionlint` 自动调用，校验工作流内嵌 Bash 脚本 |
| **zizmor** | `D:\APP\zizmor-1.33.1` | 已加入用户 `Path` | 本地执行 GitHub Actions 安全静态审计 |
| **gitleaks** | `D:\APP\gitleaks-8.30.1` | 已加入用户 `Path` | 本地预检密钥/口令泄露 |

### 本地常用验收命令（PowerShell）

```powershell
# 1. 前端检查
cd ui; npm run lint; npm run typecheck; npm test; cd ..

# 2. 后端检查与冒烟测试
cd server; npm run check; npm test; python -m py_compile import_corpus.py import_dict.py export_library.py; cd ..

# 3. Android Debug 构建与 Lint（使用 JDK 17，不影响全局 Java 25）
$env:JAVA_HOME = $env:JAVA17_HOME
& 'C:\wangan\gongju\Git\bin\bash.exe' -lc './gradlew assembleDebug testDebugUnitTest lintDebug --no-daemon'

# 4. CI/CD 工作流与防泄密本地审计
actionlint -color
zizmor --persona=pedantic --offline .
gitleaks git --staged --config .gitleaks.toml --redact --no-banner
```

---

## 3. 签名密钥轮换与 GitHub Secrets 配置（重要）

由于仓库为公开仓库，旧的 `keystore.properties` 与 `release/mint-novel-release.jks` 曾提交至 Git 历史中，现已从 Git 跟踪移除并加入 `.gitignore`。请按以下步骤生成新密钥并配置到 GitHub Secrets：

### 3.1 本地生成新签名密钥

```sh
keytool -genkeypair -v \
  -keystore mint-novel-release-v2.jks \
  -storetype PKCS12 \
  -keyalg RSA -keysize 4096 -validity 10000 \
  -alias cometenglish
```

> **注意**：
> - 请将生成的 `.jks` 文件与口令妥善离线备份（切勿再提交到 Git）。
> - 若签名变更导致无法覆盖升级，请先在旧安装中打开「设置 → 设备同步」，将记录配对到另一份空白安装，并核对书架和笔记。确认数据可读后再卸载。装好新版本后，由保留记录的设备生成新码，重新配对。只保留读者编号无法恢复数据。
> - 如需彻底清除历史提交中的旧密钥文件，可另行使用 `git-filter-repo` 清理历史（但因仓库公开过，仍必须以**更换新密钥**为根本修复手段）。

### 3.2 编码为 Base64

- **Windows PowerShell**：
  ```powershell
  [Convert]::ToBase64String([IO.File]::ReadAllBytes("mint-novel-release-v2.jks")) | Set-Clipboard
  ```
- **Linux / macOS**：
  ```sh
  base64 -w 0 mint-novel-release-v2.jks
  ```

### 3.3 配置 GitHub Actions Secrets

打开 `https://github.com/noxlys/mint-novel/settings/secrets/actions`，新增以下 4 个 Repository Secrets：

| Secret 名称 | 说明 |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | 新 `.jks` 文件的 Base64 编码字符串 |
| `ANDROID_KEYSTORE_PASSWORD` | Keystore 密码（`-storepass`） |
| `ANDROID_KEY_ALIAS` | 密钥别名（例如 `cometenglish`） |
| `ANDROID_KEY_PASSWORD` | 密钥密码（`-keypass`；PKCS12 通常与 storepass 相同） |

### 3.4 本地 Release 签名（可选）

如需在本地构建 Release APK，可在仓库根目录自行创建未跟踪的 `keystore.properties`：

```properties
storeFile=/absolute/or/relative/path/to/mint-novel-release-v2.jks
storePassword=YOUR_STORE_PASSWORD
keyAlias=cometenglish
keyPassword=YOUR_KEY_PASSWORD
```

或直接通过环境变量传入：`ANDROID_KEYSTORE_PATH`、`ANDROID_KEYSTORE_PASSWORD`、`ANDROID_KEY_ALIAS`、`ANDROID_KEY_PASSWORD`。

---

## 4. 版本号与发版流程（Git Tag 驱动）

`release-android.yml` 根据语义化 Tag 自动计算版本号：

- `versionName`：去掉前缀 `v`（例如 Tag `v1.0.13` → `1.0.13`；预发布 Tag `v1.0.13-rc.1` → `1.0.13-rc.1` 并自动标记为 GitHub Pre-release）
- `versionCode`：`MAJOR * 10000 + MINOR * 100 + PATCH`（例如 `1.0.13` → `10013`、`1.1.0` → `10100`，严格大于历史版本 `13` 与当前默认 `10012`）

### 触发正式发版

```sh
git checkout main
git pull
git tag v1.0.13
git push origin v1.0.13
```

也可在 GitHub Actions 页面的 **Release Android APK → Run workflow** 手动触发，并可自定义 `version_code` 与 `release_notes`。

---

## 5. 服务器手动更新 OTA（APK + `apk.json`）

GitHub Release 发布完成后，登录服务器（`/opt/mint-novel`）下载对应版本的 APK 与 `apk.json` 并原子替换：

```sh
TAG=v1.0.13
VER=${TAG#v}
REPO=noxlys/mint-novel
DIR=/opt/mint-novel

curl -fL "https://github.com/${REPO}/releases/download/${TAG}/comet-english-${VER}.apk" -o "${DIR}/mint-novel.apk.tmp"
curl -fL "https://github.com/${REPO}/releases/download/${TAG}/apk.json" -o "${DIR}/apk.json.tmp"
curl -fL "https://github.com/${REPO}/releases/download/${TAG}/SHA256SUMS.txt" -o "${DIR}/SHA256SUMS.txt"

# 校验 SHA-256
EXPECTED=$(awk '{print $1}' "${DIR}/SHA256SUMS.txt")
ACTUAL=$(sha256sum "${DIR}/mint-novel.apk.tmp" | awk '{print $1}')
test "$EXPECTED" = "$ACTUAL"

# 原子替换（无需重启后端，server.js 实时读取 apk.json 与 APK 文件）
mv "${DIR}/mint-novel.apk.tmp" "${DIR}/mint-novel.apk"
mv "${DIR}/apk.json.tmp" "${DIR}/apk.json"

# 校验线上接口
curl -s http://127.0.0.1:8787/api/app/version
```

---

## 6. 推荐的 GitHub 分支保护配置

在 `https://github.com/noxlys/mint-novel/settings/branches` 为 `main` 分支启用保护规则：

- 勾选 **Require a pull request before merging**
- 勾选 **Require status checks to pass before merging**，并添加必选检查：
  - `CI Gate`
  - `Workflow Lint & Security (actionlint + zizmor)`
  - `Secret Scan (gitleaks)`

---

## 7. 关于 `app/src/main/assets/web-v2/` 的说明

CI 与 Release 工作流均会实时编译 `ui/` 生成最新的 `app/src/main/assets/web-v2/`（即便该目录未提交至 Git 也会自动兜底构建）。为避免每次修改前端产生大量哈希文件名 diff 与合并冲突，后续建议将该目录移出 Git 跟踪：

```sh
git rm -r --cached app/src/main/assets/web-v2
echo "app/src/main/assets/web-v2/" >> .gitignore
```
