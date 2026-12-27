# 彗星英语自建后端（Node.js + SQLite）

零依赖 Node.js 服务（需要 Node 22+，使用了内置 `node:sqlite`），实现了 APK 内 H5 用到的核心接口。

## 启动

```sh
cd server
node server.js
# 默认监听 0.0.0.0:8787，数据库 server/reader.db
# 可选环境变量：PORT=8787 HOST=0.0.0.0 DB_PATH=./reader.db
```

## 导入完整语料

用 Python 标准库将语料 ZIP 导入 SQLite。导入会替换书籍、章节、知识卡和书单表，同时保留 `notes`、`star_words`、`bookshelf`、`settings`、`kv`、`story_state`：

```sh
cd server
python3 import_corpus.py /path/to/百词斩薄荷阅读全库_20261217.zip --db ./reader.db
```

导入包含 950 本书籍元数据、836 本可读书、8,575 篇章节、325 个书单和关联知识卡。锁定书保留元数据，但不出现在书城/阅读列表中。重复运行可安全更新语料。

## 导入本地词典

词典表 `dict` 支持 ECDICT 完整英汉词典 + 语料中的上下文词汇/词组释义：

```sh
cd server
python3 import_dict.py --db ./reader.db --ecdict /path/to/ecdict.csv
# 只从已导入语料提取词汇/词组释义：
python3 import_dict.py --db ./reader.db --skip-ecdict
```

`query_word_dict` 会优先查询 `dict` 表（约 78 万词条），再回退到内置示例词典。ECDICT 数据来源：https://github.com/skywind3000/ECDICT （MIT）。

## APK 下载与应用内更新

- `GET /apk`：下载最新 APK
- `GET /api/app/version`：返回 `apk.json` 中的版本信息（`versionCode` / `versionName` / `notes` / `size` / `sha256` / `apkUrl`）
- App 启动/回到前台时检查该接口，若服务端 `versionCode` 大于本地版本则弹窗提示，下载 `/apk` 后通过内置 `ApkProvider` 调起系统安装器
- 发布新版本：替换 `mint-novel.apk`，并同步更新 `apk.json` 中的 `versionCode`、`versionName`、`notes`、`sha256`、`publishedAt`（`size` 会自动读取文件大小）

重置数据：删除 `server/reader.db` 后重启即可重新灌入示例书籍与互动小说。

## 模拟器 / 真机连接

- 默认后端：APK 默认后端地址是 `http://193.112.22.24:8787`，直接启动即可。
- 其他地址：把后端跑在电脑上，然后指定地址启动一次 APK（会记住）：

```sh
adb shell am start -n com.pageturn.reader/.WebShellActivity --es api_base http://192.168.1.100:8787
```

也可以在已 root/可调试设备上修改 `SharedPreferences`（`reader.xml` 的 `api_base`）。

## 已实现接口（统一信封 `{code:1,data:...}`）

- 用户/配置：`get_user_info`（固定用户，VIP 全开）、`get_settings`、`get_survey_result`、`check_migrate/mint_reading`、`get_red_dot`、`get_try_vip_info`、`membership/*`
- 首页/书城：`adv_material/get?advId=40/41/49`、`home/recommend_novels`、`home/monthly_top_novels`、`home/daily_free_book`、`home/daily_quote`、`home/today_commend`、`home/hot_read_books`、`home/recent_online_books`、`home/book_friend_recommend`、`home/get_article_collection`、`home/get_article_briefs`、`home/get_book_briefs`、`get_books`、`get_all_articles`、`get_book_packages`、`get_book_info`、`get_book_package_info`、`get_tags`、`get_grades`
- 阅读：`get_article_data`、`get_book_article`、`get_all_articles`（外刊文章列表）、`get_latest_articles`（今日最新文章/按标签分类）、`get_daily_list`（Mint Daily 往期文章）、`get_knowledge_cards`、`query_word_dict`、`get_article_comments`、`list_comments`、`submit_article_answer`、`submit_article_done`、`submit_query_word`、`update_reading_time`、`set_read_mode`
- 生词/笔记/书架：`add_star_word`、`del_star_word`、`batch_del_star_words`、`star_words`、`clean_new_star_words`、`collect_words/*`、`add_note`/`get_notes`/`get_my_notes`/`del_note`、`add_bookshelf/*`/`cancel_bookshelf/*`/`get_my_bookshelf`、`get_my_done_articles`、`get_my_read_books`
- 互动小说：`interactive_story/books`、`version_list`、`path_detail`、`current_run_state`、`record_node`、`book_capacities`、`book_tasks`、`play_npc_current_task`、`get_user_npc_play`、`npc_custom_names`、`summary`、`story_endings`、`reshape`、`switch_version`、`replay`、`record_jump_entry` 等
- 静态资源：`/static/cover/:id.svg`、`/static/avatar.svg`、`/static/bg/story.svg`

未实现的接口统一返回 `{code:1,data:null}`，前端会按空态处理，不影响阅读主流程。

## 数据

未导入语料时，服务保留内置示例数据作为开发回退。完整语料导入后，首页、书城、阅读、书单和互动小说接口从 SQLite 读取语料数据。
