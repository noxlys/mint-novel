# 纸页阅读自建后端（Node.js + SQLite）

零依赖 Node.js 服务（需要 Node 22+，使用了内置 `node:sqlite`），实现了 APK 内 H5 用到的核心接口。

## 启动

```sh
cd server
node server.js
# 默认监听 0.0.0.0:8787，数据库 server/reader.db
# 可选环境变量：PORT=8787 HOST=0.0.0.0 DB_PATH=./reader.db
```

重置数据：删除 `server/reader.db` 后重启即可重新灌入示例书籍与互动小说。

## 模拟器 / 真机连接

- 模拟器：APK 默认后端地址是 `http://10.0.2.2:8787`（即宿主机 127.0.0.1:8787），直接启动即可。
- 真机（同一局域网）：把后端跑在电脑上，然后指定地址启动一次 APK（会记住）：

```sh
adb shell am start -n com.pageturn.reader/.ReaderActivity --es api_base http://192.168.1.100:8787
```

也可以在已 root/可调试设备上修改 `SharedPreferences`（`reader.xml` 的 `api_base`）。

## 已实现接口（统一信封 `{code:1,data:...}`）

- 用户/配置：`get_user_info`（固定用户，VIP 全开）、`get_settings`、`get_survey_result`、`check_migrate/mint_reading`、`get_red_dot`、`get_try_vip_info`、`membership/*`
- 首页/书城：`adv_material/get?advId=40/41/49`、`home/recommend_novels`、`home/monthly_top_novels`、`home/daily_free_book`、`home/daily_quote`、`home/today_commend`、`home/hot_read_books`、`home/book_friend_recommend`、`home/get_article_collection`、`get_books`、`get_book_info`、`get_book_package_info`
- 阅读：`get_article_data`、`get_book_article`、`get_knowledge_cards`、`query_word_dict`、`get_article_comments`、`list_comments`、`submit_article_answer`、`submit_article_done`、`submit_query_word`、`update_reading_time`、`set_read_mode`
- 生词/笔记/书架：`add_star_word`、`del_star_word`、`batch_del_star_words`、`star_words`、`clean_new_star_words`、`collect_words/*`、`add_note`/`get_notes`/`get_my_notes`/`del_note`、`add_bookshelf/*`/`cancel_bookshelf/*`/`get_my_bookshelf`
- 互动小说：`interactive_story/books`、`version_list`、`path_detail`、`current_run_state`、`record_node`、`book_capacities`、`book_tasks`、`play_npc_current_task`、`get_user_npc_play`、`npc_custom_names`、`summary`、`story_endings`、`reshape`、`switch_version`、`replay`、`record_jump_entry` 等
- 静态资源：`/static/cover/:id.svg`、`/static/avatar.svg`、`/static/bg/story.svg`

未实现的接口统一返回 `{code:1,data:null}`，前端会按空态处理，不影响阅读主流程。

## 数据

`seed.js` 内置 3 本公版/改编英文书（6 篇文章）和 1 个互动小说《守灯人》（3 页：对话 → 旁白 → 结局），全部写入 SQLite。可以自行修改 `seed.js` 或直接操作 `mint.db` 扩充内容。
