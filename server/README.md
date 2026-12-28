# 彗星英语自建后端

Android 原生客户端和 React WebView 都使用 `/api/ireading/new_reading/` 下的接口。入口 `server.js` 根据环境变量选择存储。PostgreSQL 按读者隔离个人记录，SQLite 仅适合可信环境中单人使用。

## PostgreSQL 联调

准备 Node.js 22.13+ 和空的 PostgreSQL 数据库。联调用普通建表角色，禁止用超级用户或具备 BYPASSRLS 权限的角色启动 API。生产环境请分开配置迁移和运行角色，见[部署与隔离](POSTGRES.md#读者隔离与生产部署)。

```sh
cd server
npm ci
DATABASE_URL=postgresql://127.0.0.1:5432/mint_novel TZ=Asia/Shanghai npm start
```

首次启动在空库载入示例数据。`GET /health` 显示连接状态和语料模式。阅读计时、答题回显、版本存档、服务端翻页、语料导入与云端测试详见 [PostgreSQL 说明](POSTGRES.md)。显式传入空的或不可用的 `DATABASE_URL` 会报错，不会切换到其他数据库。

## SQLite 快速启动

未设置 `DATABASE_URL` 时使用 Node.js 内置的 `node:sqlite`，无须安装 npm 依赖。此模式沿用原来的基础接口，部分统计、答题和互动写入只返回兼容响应。两个数据库之间没有自动迁移。

```sh
cd server
unset DATABASE_URL
node server.js
# 默认监听 0.0.0.0:8787，数据库 server/reader.db
# 可选环境变量：PORT=8787 HOST=0.0.0.0 DB_PATH=./reader.db
```

### 复用已有书库和词典

未设置 `DATABASE_URL` 时，已有完整 `server/reader.db` 可以直接启动。使用 PostgreSQL 时，设置目标库的 `DATABASE_URL`，在 `server` 目录运行 `npm run import-library:pg`。只读取资源表，不复制源库读者的笔记、书架、生词、设置或存档。资源替换在事务中完成，保留目标读者的数据。详见 [导入书库和词典](POSTGRES.md#导入书库和词典)。

### 导入完整语料

用 Python 标准库将语料 ZIP 导入 SQLite。导入会替换书籍、章节、知识卡和书单表，同时保留 `notes`、`star_words`、`bookshelf`、`settings`、`kv`、`story_state`：

```sh
cd server
python3 import_corpus.py /path/to/百词斩薄荷阅读全库_20261217.zip --db ./reader.db
```

导入包含 950 本书籍元数据、836 本可读书、8,575 篇章节、325 个书单和关联知识卡。锁定书保留元数据，但不出现在书城和阅读列表中。更新时会清除资源中夹带的原读者进度，保留目标库的阅读记录和词典。如果没有章节能匹配可读书籍，导入会失败并保留原书库。

首次打开未建立章节索引的 SQLite 书库时，服务会在开始监听前生成章节摘要。完整书库需要几十秒，之后的启动直接复用摘要。重新导入语料后会重建摘要。

### 导入本地词典

词典表 `dict` 支持 ECDICT 完整英汉词典 + 语料中的上下文词汇/词组释义：

```sh
cd server
python3 import_dict.py --db ./reader.db --ecdict /path/to/ecdict.csv
# 只从已导入语料提取词汇/词组释义：
python3 import_dict.py --db ./reader.db
```

`query_word_dict` 优先查询 `dict` 表，未命中时回退到内置示例词典。支持短语、多义词和所有格。两个后端的 `GET /health` 均会返回去重后的 `dictionary.total`。词典来源为 [ECDICT](https://github.com/skywind3000/ECDICT) 和书中语境释义。

## APK 下载与应用内更新

- `GET /apk`：下载最新 APK
- `GET /api/app/version`：返回 `apk.json` 中的版本信息（`versionCode` / `versionName` / `notes` / `size` / `sha256` / `apkUrl`）
- App 启动/回到前台时检查该接口，若服务端 `versionCode` 大于本地版本则弹窗提示，下载 `/apk` 后通过内置 `ApkProvider` 调起系统安装器
- 发布新版本：替换 `mint-novel.apk`，并同步更新 `apk.json` 中的 `versionCode`、`versionName`、`notes`、`sha256`、`publishedAt`（`size` 会自动读取文件大小）

## 模拟器 / 真机连接

Debug 包默认通过 `http://10.0.2.2:8787` 连接模拟器宿主机。真机通过 USB 连接时可使用以下命令。原生和 WebView 会共用保存的调试地址。

```sh
adb reverse tcp:8787 tcp:8787
adb shell am start -S -n com.pageturn.reader/.app.MainActivity --es api_base http://127.0.0.1:8787
adb shell am start -S -n com.pageturn.reader/.WebShellActivity --es ui web --es api_base http://127.0.0.1:8787
```

Release 包只使用构建时的服务地址。构建选项见 [根目录说明](../README.md#2-安装并运行-kotlin-客户端)。

## SQLite 接口（统一信封 `{code:1,data:...}`）

- 用户/配置：`get_user_info`（当前读者，所有内容可读）、`get_settings`、`get_survey_result`、`check_migrate/mint_reading`、`get_red_dot`、`get_try_vip_info`、`membership/*`
- 首页/书城：`adv_material/get?advId=40/41/49`、`home/recommend_novels`、`home/monthly_top_novels`、`home/daily_free_book`、`home/daily_quote`、`home/today_commend`、`home/hot_read_books`、`home/recent_online_books`、`home/book_friend_recommend`、`home/get_article_collection`、`home/get_article_briefs`、`home/get_book_briefs`、`get_books`、`get_all_articles`、`get_book_packages`、`get_book_info`、`get_book_package_info`、`get_tags`、`get_grades`
- 阅读：`get_article_data`、`get_book_article`、`get_all_articles`（外刊文章列表）、`get_latest_articles`（今日最新文章/按标签分类）、`get_daily_list`（Mint Daily 往期文章）、`get_knowledge_cards`、`query_word_dict`、`get_article_comments`、`list_comments`、`submit_article_answer`、`submit_article_done`、`submit_query_word`、`update_reading_time`、`set_read_mode`
- 生词/笔记/书架：`add_star_word`、`del_star_word`、`batch_del_star_words`、`star_words`、`clean_new_star_words`、`collect_words/*`、`add_note`/`get_notes`/`get_my_notes`/`del_note`、`add_bookshelf/*`/`cancel_bookshelf/*`/`get_my_bookshelf`、`get_my_done_articles`、`get_my_read_books`
- 互动小说：`interactive_story/books`、`version_list`、`path_detail`、`current_run_state`、`record_node`、`book_capacities`、`book_tasks`、`play_npc_current_task`、`get_user_npc_play`、`npc_custom_names`、`summary`、`story_endings`、`reshape`、`switch_version`、`replay`、`record_jump_entry` 等
- 静态资源：`/static/cover/:id.svg`、`/static/avatar.svg`、`/static/bg/story.svg`

未实现的接口统一返回 `{code:1,data:null}`，前端会按空态处理，不影响阅读主流程。

## 数据

未导入语料时，服务保留内置示例数据作为开发回退。完整语料导入后，首页、书城、阅读、书单和互动小说接口从 SQLite 读取语料数据。
