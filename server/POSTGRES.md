# 彗星英语自建后端（Node.js + PostgreSQL）

Android 原生客户端和内置的 React WebView 通过同一设备凭证访问个人记录。独立浏览器和其他安装默认分开。API 根路径为 `/api/ireading/new_reading/`。设置 `DATABASE_URL` 时连接 PostgreSQL，连接失败则退出。未设置时保留单读者 SQLite 服务。

## 启动

使用 Node.js 22、npm 和已创建的 PostgreSQL 数据库。数据库用户需要有建表和修改这些表的权限。以下命令从项目根目录运行。

```sh
cd server
npm ci
export DATABASE_URL=postgres://127.0.0.1:5432/mint_novel
export TZ=Asia/Shanghai
npm start
```

服务默认监听 `0.0.0.0:8787`，可以设置 `HOST` 和 `PORT`。首次启动会自动建表，在未导入语料的空库中写入示例书籍和互动小说。多个实例共享数据库时，请使用相同的 `TZ`。启动 API 必须使用普通数据库角色。超级用户或具备 `BYPASSRLS` 权限的角色会被拒绝。

## 读者隔离与生产部署

`GET /health` 中的 `backend` 为 `postgresql`。正常读写时 `reader_mode` 为 `isolated`。只读维护时为 `public`。书库、章节、书单、知识卡和词典共用。16 张个人表按 `reader_id` 启用并强制执行 [PostgreSQL 行级安全策略](https://www.postgresql.org/docs/16/ddl-rowsecurity.html)。每个请求独占一个事务，先校验设备凭证，再用事务级 `set_config` 设置读者。事务结束后连接回池。已登录的设备凭证只能从请求头传递，客户端传入的用户编号、查询参数及 Cookie 都不授予访问权。

### 设备身份

以下路径相对 API 根路径。所有响应均是 `{code, message, data}` 格式。正式服务仅通过 HTTPS 接受身份操作和携带凭证的请求。

| 方法和路径 | 作用 |
| --- | --- |
| `POST reader/session` | 传空 JSON 对象，为新设备签发 32 字节随机凭证，返回 `data.token` 和 `data.readerId`。同一设备后续复用凭证。 |
| `GET reader/status` | 返回当前读者编号和已连接设备数 `devices`。 |
| `POST reader/pair` | 生成 16 位一次性配对码，5 分钟有效。新码替换上一张。 |
| `POST reader/accept` | 发送 `{"code":"…"}`。只有单设备、没有个人记录的新读者可接收。配对时保留接收端自己的凭证。 |
| `POST reader/revoke_others` | 立即注销该读者的其他设备及待用配对码，保留当前设备和数据。 |

配对会按编号顺序同时锁定双方的读者记录。若旧请求在等待期间发生了身份切换，服务返回 HTTP 409，不执行该请求。客户端应保留凭证、刷新当前身份，由读者确认是否重新操作。配对和解除其他设备同时发生时，后者会使未使用的配对码或刚获得授权的设备失效。

除初次签发外，请求头使用 `Authorization: Bearer <token>`。数据库仅保存设备凭证和配对码的 SHA-256 摘要。读者编号不能用于恢复设备。不要把凭证或配对码放入 URL、日志、截图、分析系统或备份到其他设备的偏好设置。Android 把凭证按服务地址放在应用私有的非备份目录，WebView 通过原生消息通道请求业务数据。浏览器在 HTTPS 或本机回环下使用站点存储。

匿名读取公共内容时，个人字段为空。匿名写入或凭证错误返回 HTTP 401。只有认证服务确认凭证已失效时，返回体中才会包含 `reason: "invalid_device"`。客户端只在这种情况下移除该凭证，并且不重发本次写入。网关返回的普通 401、服务中断和维护不会清除本机身份。只读维护期间，身份接口和携带凭证的请求返回 HTTP 503，匿名访问公共书库仍然可用。

配对码错误或过期返回 400，接收端有历史或已绑定多设备返回 409，短时请求过多返回 429。公开签发和配对有进程内频率限制，部署多实例时可在入口统一限制频率。

### 部署步骤

1. 在受控主机上建独立数据库。仅开放本机 Unix 套接字或受限私网连接，启用数据库认证。准备两个无超级用户、无 `BYPASSRLS` 的角色。迁移角色拥有目标 schema，运行角色有数据库 `CONNECT` 和 schema `USAGE`，不继承迁移角色。连接串通过受限的服务环境文件注入。以下示例的运行角色名为 `mint_api`。
2. 备份源库，在空闲目录安装代码和依赖。以迁移角色执行 `npm ci --omit=dev --ignore-scripts` 后运行 `npm run migrate -- mint_api`。该命令安装或升级表和策略，授予运行角色读取公共资源、操作身份和个人数据以及使用所需序列的权限。使用同一迁移角色执行资源导入。升级已有服务时先停用旧写入端，避免旧代码对新表写入。
3. 运行角色的服务设置 `MINT_MANAGED_SCHEMA=1`、`TZ=Asia/Shanghai`，通过另一个 `DATABASE_URL` 连接。此模式只启动已导入语料的数据库，不在服务启动时建表或写示例。可用 `APK_PATH` 和 `APK_META_PATH` 保留原有下载文件和更新元数据。
4. 在本机反向代理后部署时设置 `MINT_TRUST_HTTPS_PROXY=1`，仅信任回环来源并检查 `X-Forwarded-Proto: https`。反向代理必须覆盖外部传入的转发头，保留 `Authorization`。代理日志应脱敏或关闭，避免记录搜索词、请求正文和认证头。新部署建议设置 `HOST=127.0.0.1`。若兼容原有 HTTP 入口，该入口只能匿名阅读。
5. 先在独立回环端口运行候选服务。检查 `/health` 和 `/api/app/version`，完整快照可执行 `node verify-library.mjs http://127.0.0.1:8788 --all-chapters`。用两个临时读者验证写入、互不可见及配对，确认后切换流量。只读维护可设置 `MINT_PUBLIC_ONLY=1` 并使用只有资源和个人表 SELECT 权限的受限角色。

### 备份与回滚

- 备份应包括原 SQLite 一致性快照、服务配置、旧程序和 PostgreSQL 数据库。使用受控的备份角色执行 `pg_dump -Fc`，确保角色可见全部受行级策略保护的记录。备份存放在权限受限的目录，恢复演练使用独立库。普通应用账号不适合执行全量备份。
- 切换失败时恢复上一个经过验证的服务版本和配套配置，并复查健康状态和下载入口。启用隔离后如需临时关闭写入，优先使用相同 PostgreSQL 的只读模式。禁止把旧版共享写入服务直接接到新表。回切 SQLite 不会包含新产生的 PostgreSQL 记录，也不得覆盖或删除这些记录。
- 在生产环境分发客户端前确认使用原有签名。更新服务端不会替换已安装的 APK。

## 阅读进度和统计

- `update_reading_time` 的 `reading_time` 和 `submit_article_read_duration` 的 `read_msec` 都是本次新增的毫秒数。服务把增量同时记入章节和上报当天，客户端重复发送同一增量会重复计时。
- 原生与 React 阅读器在正文可见后开始计时，每 30 秒或切换到后台、离开时上报，忽略不足 3 秒的取整增量。每次点词单独调用 `submit_query_word`，即使命中词典缓存也能统计。收藏时同时发送 `article_id`，让该章的阅读结果能关联生词。
- `submit_article_answer` 支持批量提交 `{"article_id":1001,"answers":[{"id":41,"answer":0},{"id":72,"answer":1}]}`。题号来自 `problem_info`，选项从 0 开始。服务端核对整批选项并判分，重复题号或越界选项使整批失败。读取 `get_article_data` 时，客户端按照 `user_read_info.user_answers[].problem_index` 找回原题和选择。旧 H5 仍可按下标单题提交。
- `get_my_notes` 用 `page_size` 和上一页最后一条的 `last_comment_id` 翻页，直到 `page_over` 为真。删除笔记用 `cid`。
- `submit_article_done` 第一次完读时记录时间、词数和结果。完读历史按首次完读时间倒序排列。重读会增加上报的时长，词数只计算一次。答题按题号更新，查词逐次累计，书架、章节结果、个人统计和整本总结共享这些记录。
- 有正时长或首次完读的日期计为阅读日。当天所有章节累计满 2 分钟才打卡，首次达到时返回 `dailyRead: "1"`。达标后当天首次完读新章节返回 `dailyDone: "1"`。最后一章完读时，整本书只触发一次 `bookDone`。
- 周统计从周一开始，月统计按自然月计算，`start_date` 使用 `YYYY-MM-DD`。分钟数在汇总毫秒后向下取整。今天尚未打卡时保留截至昨天的连续天数，漏过一整天会中断连续记录。
- 图书计划优先续读最近有进度的未完章节，再选择第一篇未读章节。每日阅读支持 L1 至 L7，按最接近的可用难度选择文章。同一难度下，首页和计划卡按服务所在时区的日期共同轮换，跳过考试和互动章节。

## 互动小说

示例书《守灯人》的书籍 ID 为 201，章节 ID 为 3001。在旧信页领取任务后，保持灯光常亮可以遵守约定，回应三次闪光则会读到另一个结局。首次完读还会收集一张文化卡。

- 版本 1 保留初次选择。重选已访问的选项会切换到版本 2，保留选择之前的章节、角色设置和已发生的数值、任务记录。再次重选会替换重塑版之后的路线。每个版本都可独立续读。
- `record_node` 保存翻页记录。打开章节的标记不会覆盖已有进度。选项用从零开始的序号，跨章入口由 `record_jump_entry` 记录。若重选时找不到目标章节，整个重选会回滚。
- 角色数值按页面、组件、触发类型和选项或对话轮次去重。重复领取任务或结算时返回已保存的结果。带条件的选项按选择前的数值判定，消耗道具后仍可回看当时可用的选项。普通翻页无法改写已经选过的分支。
- 旧 H5 先记录结局，再通过 `submit_article_done` 提交完读。互动章节首次完读返回 `extra_info.firstDone` 为字符串 `1`，重读返回 `0`。两个版本共享已解锁的结局、文化卡和阅读统计。章节总结中的查词列表按单词去重，查词总次数保留每次上报。

### 原生与 WebView 的翻页协议

目录通过 `interactive_story/version_list` 获取当前版本的 `resumeArticleId`，优先选中最近保存的章节。进入章节时通过 `interactive_story/path_detail` 获取 `storyPath.resumePageId`。`hasProgress` 可以区分未访问的起始页和已经跨章、尚未翻页的存档。看完当前页后向 `interactive_story/record_node` 发送 `mode: "advance"`，由服务端在同一事务保存选择、任务、数值变化、跨章入口和完读状态。示例章节先从 42725 翻到 42726，接着在选项页选择第一项。

```json
{"mode":"advance","bookId":201,"articleId":3001,"versionId":1,"fromPageId":42726,"replayComponentId":100004,"content":"0"}
```

普通页省略 `replayComponentId` 和 `content`。成功后按返回的 `nextArticleId` 和 `nextPageId` 导航。跨章时返回的是章节 ID，不能直接把课时 ID 当章节 ID。`nextPageId: null` 表示本次路线已结束。网络错误时留在原页，重试相同选择不会重复结算。收到进度冲突时请重新进入章节读取存档。

从完读页调用 `interactive_story/replay`，传入 `mode: "restart"`、`articleId`、`versionId`、`fromPageId` 和起始页 `toPageId`。服务保留版本 1，并从当前章起重建版本 2。重玩回包丢失后可以重试，旧请求不会抹掉已继续的进度。

### 互动语料格式

章节使用 `article_type: "interactive_version"`，图书使用 `reading_mode: 1`。页面、组件和连接关系取自 `article_info.pages` 与 `article_info.graphMap`。同章选项使用 `nextPage`，跨章选项使用 `nextPageItems` 中的目标课时 ID 和页面 ID。目标课时需匹配同一本书的 `sku_lesson_id`。结局使用 `comName: "ending"` 组件的 ID。

角色数值和任务可在书籍或章节的 `sku_chapter_attrs` 中提供。沿用 H5 字段名 `capacityInformation.capacitys`、`defaultNumer` 和 `taskInformation.tasks`。数值变化来自组件、选项或对话轮次的 `capacityList`。任务根据 `startTrigger` 和 `endTrigger` 领取与结算，判定支持 `gt`、`gte`、`lt`、`lte` 和 `eq`。同一组条件默认全部满足，组内 `operator` 为 `or` 时任意一条满足即可。先判断成功组，再判断失败组，均未命中时按 H5 预览逻辑完成任务。完整示例见 [seed.js](seed.js) 中的 `buildStory`。

导入时按书合并各章的配置，重新导入会同步更新。原有书库在首次读取该书的数值或任务时自动补齐配置。只有数值变化或选项条件、没有对应属性定义时，服务用属性 ID 作为名称，初始值取 0。若作品使用其他初始值，请在语料中明确填写 `defaultNumer`。

## 从旧版 PostgreSQL 升级

既有的个人行在升级后保留为 `reader_id=0` 的归档。设备表约束只允许正数读者，行级策略也排除归档。首次使用设备、更新客户端或配对均不会自动认领这些数据。原 SQLite 的公共导入只读取资源表，个人表保留在原库。以下回填步骤只调整旧记录的结构。

升级前请备份数据库。首次启动或导入时，服务在一个事务中升级 `article_progress`、建立 `reading_daily` 并合并 `kv` 中的 `read_done`。重复启动不会重复回填。旧版只有章节累计时长，因此历史时长和完读日期只能按该章节最后一次更新的日期估算。没有有效日期的记录仍计入累计值，不进入日历。旧数据的词数以升级时可匹配的章节为准。

已有的互动章节完读记录会合并到初次记忆版，没有历史选择的章节不会自动解锁结局。示例库只更新与旧版示例完全相同的《守灯人》和《麦琪的礼物》第一章，保留手工改写的内容。升级只处理已有 PostgreSQL 表，不会读取旧版 SQLite 文件。

## 导入书库和词典

以下命令在 `server` 目录执行。设置 `DATABASE_URL` 指向目标库，先备份已有数据。导入是显式操作，普通启动不会重置书库。原始语料、词典和读者数据库请留在受信任的环境中，勿放进 APK 或 Git。

### 已有 SQLite 全库

使用 Node.js 22.13+。源库需包含由原导入脚本创建的 `meta`、`books`、`articles`、`packages`、`cards`、`article_cards` 和非空 `dict` 表。传入数据库路径，省略时默认使用同目录的 `reader.db`。

```sh
npm ci
npm run import-library:pg -- /path/to/reader.db
```

导入器以只读方式在同一 SQLite 事务中流式读取章节和词典。PostgreSQL 用一个事务替换资源表并核对原库提供的数量，保留目标库的读者数据。词典为空、结构无效或数量不符会回滚。已导入的语料不依赖原始 ZIP。

如需跨机器复制资源，可先在源机器执行 `python3 export_library.py /path/to/mint.db /path/to/library.sqlite`。它只新建资源表和指定的书库元数据，拒绝覆盖已有文件。笔记、书架、生词、设置、进度和互动存档都留在原库。这份副本也可以通过 SQLite 服务的 `DB_PATH` 直接使用。

导出和导入脚本会按同目录的 `reader-fields.json` 清除书籍、目录、章节和书单里嵌套的原读者进度、书架标志及生词。保留可读状态、题目和互动剧情。复制脚本时请带上该配置文件，SQLite 的 ZIP 导入还会调用 `export_library.py` 中的清理函数。

### 使用 ZIP 和 CSV

ZIP 需要系统命令 `unzip`。导入 CSV 还需要 Python 3，脚本会用标准库在私有临时目录中解析文件，结束后清理。请使用有权使用、来源可信的数据。按需要从以下命令中选择一条。

```sh
# 一次导入书库、ECDICT 和语境词条
npm run import-corpus:pg -- /path/to/corpus.zip --ecdict /path/to/ecdict.csv
# 仅更新书库及其语境词条，保留 ECDICT
npm run import-corpus:pg -- /path/to/corpus.zip
# 仅更新 ECDICT，保留书库和语境词条
npm run import-dict:pg -- --ecdict /path/to/ecdict.csv
```

ZIP 的语料目录包含 `catalog.json`、`bookscan/books_all.json`、`bookscan/info/<book_id>.json`、`packages.json` 和 `raw/` 下的章节 JSON。导入在同一事务中替换书籍、章节、知识卡、书单和语料元数据。若缺少正文文件、没有章节能匹配可读书籍或事务写入失败，原书库会保留。

更新会保留阅读进度、每日时长、计划、书架、词汇、笔记、预习、设置和互动故事记录。进度按章节 ID 关联，更新语料时需保持 ID 的含义一致。移除原章节后仍可查看笔记正文，引用原句会留空。锁定书保留元数据，书单过滤锁定或缺失的书。导入成功后，通过 `GET /health` 查看 `data_mode` 和实际语料规模。

更新互动小说时也请保持页面、组件、角色、数值和任务 ID 稳定。替换结局时使用新的组件 ID。再次导入后，找不到的页面或结局不会出现在可续读路径中，已保留的有效步骤可继续使用。

### 查词和全库验收

查询支持单词、词组、大小写、句末标点和所有格。普通词优先使用 ECDICT，短语保留书中释义并追加不同的词典释义。全库预习、生词本、复习和互动章节总结会按页批量查词，已存的自定义释义优先。词典只提供已有音标，缺少发音音频时 URL 为空。

`GET /health` 中的 `dictionary.total` 为去重词数，`ecdict` 和 `corpus` 可以重叠。2026-12-17 的资源副本包含 770,238 条 ECDICT、23,530 条语境词条，共 786,334 个不同的查询键。950 本书中有 836 本可读（含 20 本互动小说），8,575 篇章节，28,129 张知识卡。325 个书单中 250 个有可读成员。

在已导入这一版资源的云端测试服务上，运行 `npm run verify-library -- http://127.0.0.1:8787` 检查上述版本的书城翻页、书单、互动页、普通章节、关键词搜索和词典。只发起读取请求。其他版本可使用普通回归测试。

加上 `--all-chapters` 可在隔离的回环测试服务逐本核对目录。此版本原始目录有 1,022 条记录没有对应正文，另有 4 章在原目录之外。两种后端都按可读书籍的实际正文生成目录和章节数，忽略原始平台过期的上下架标记。该检查要求 8,575 个章节 ID 在可读目录中各出现一次，并且每本书的默认阅读入口指向目录中的章节。

如需验证 Android 和 WebView 能否正确解析完整书库，在同一云端测试机的仓库根目录执行以下只读测试。两者都支持 SQLite 和 PostgreSQL，使用本机回环地址。未设置 `MINT_LIBRARY_API_BASE` 时常规测试会跳过这两个用例。

```sh
export MINT_LIBRARY_API_BASE=http://127.0.0.1:8787
./gradlew :app:testDebugUnitTest --tests com.pageturn.reader.LibraryContractTest
(cd ui && npm ci && npm test -- tests/library.test.ts)
```

书城与书单列表支持 `brief=1`。书籍传 `last_book_id`，书单从 `page=1` 开始，文章搜索用 `get_all_articles?keyword=...` 和 `last_article_id`。每页最多 100 条，直到 `page_over` 为真。导入时为 PostgreSQL 生成章节摘要，旧库没有摘要时仍可从正文获取相同字段。

尚未更新的旧版 SQLite 服务会忽略 `keyword`，首次检索还会扫描全库。Android 仅给带关键词的文章首页请求预留 45 秒读取时间。两端都会先展示已返回的书籍或文章，只重试失败的一项。要让服务端直接筛选章节，请使用本版 SQLite 或 PostgreSQL 服务。

## 连接 Android 客户端

Debug 包默认连接 Android 模拟器的宿主机。使用 `api_base` 可以覆盖已保存的调试地址。真机若连接云端服务，请直接填设备可访问的服务根地址。以下命令先展示模拟器，再展示 USB 真机连接开发机的方式。

```sh
adb shell am start -S -n com.pageturn.reader/.app.MainActivity --es api_base http://10.0.2.2:8787
adb reverse tcp:8787 tcp:8787
adb shell am start -S -n com.pageturn.reader/.app.MainActivity --es api_base http://127.0.0.1:8787
adb shell am start -S -n com.pageturn.reader/.WebShellActivity --es ui web --es api_base http://127.0.0.1:8787
```

Release 包忽略 `api_base`。构建时可用 `-PreaderApiBase=https://reader.example/mint` 或 `READER_API_BASE` 指定默认服务，不能在地址中嵌入凭据、查询参数或片段。

### 用示例库试读

先确认 `/health` 返回 `data_mode: "demo"`，并按上面的方式连接调试包。已经导入语料的服务请使用书城里实际存在的书籍和章节。

```sh
# 原生阅读器，直接打开《麦琪的礼物》第一章
adb shell am start -n com.pageturn.reader/.app.MainActivity --es start_hash '/reading-article?articleId=1001'
# WebView 打开同一章
adb shell am start -n com.pageturn.reader/.WebShellActivity --es ui web --es start_hash '/reading-article?articleId=1001'
# 原生互动小说目录
adb shell am start -n com.pageturn.reader/.app.MainActivity --es start_hash /interactive-fiction/catalogue/201
```

1. 在原生端点击 `dollar` 查词并收藏，写一条笔记，答题后提交。等操作成功再返回。
2. 用 WebView 打开同一章，核对收藏、笔记和已选答案，改答后再从原生端重新查看。
3. 从《守灯人》进入故事，选一条分支并完成本章。重新开始后选另一条分支，在目录切换版本，检查两条路线和两个结局。

### 验证配对和解除同步

在云端独立测试库和专用模拟器上执行。用两个独立客户端分别建立读者 A 和 B，在同一章节各写一条容易区分的测试笔记。不要使用真实读者的数据。

1. 用空白 Android 安装连接相同的测试服务。在「设置 → 设备同步」确认显示「仅此设备」。此时库中有三个读者、三份设备凭证。
2. 在 A 上生成配对码，在 Android 输入并确认。A 应显示两台设备，B 仍为一台。打开 Android 的「我的笔记」，应只看到 A 的笔记。
3. 停止应用，重启后端，保留同一个数据库和客户端所用的服务地址。用内置网页打开 `/my-notes`，核对仍只显示 A 的笔记。确认当前页面属于 `WebShellActivity`，避免将网页异常后的原生回退计为网页验证通过。
4. 在 A 的原设备上解除其他设备同步。重新打开 Android 设置，必要时点击「重新获取设备信息」。此时新身份应显示「仅此设备」，笔记应为空。分别回到 A、B 的原设备，确认两条原笔记都保留，且各自只看到自己的记录。

## 云端回归测试

在云端测试机准备 Node.js 22、PostgreSQL、`zip` 和 `unzip`，创建独立测试数据库并授予测试用户创建 schema 的权限。在 `server` 目录运行以下命令。

```sh
npm ci
export TEST_DATABASE_URL=postgresql://127.0.0.1:5432/mint_novel_test
npm test
npm run test:pg
(cd ../ui && npm ci && npm run build)
npm run test:web
npm run test:handoff
```

`npm test` 只测隔离的 SQLite 示例库。`test:web` 使用 Vitest，`test:android` 运行 Gradle 的 `:app:testDebugUnitTest`，需要 JDK 17+、Android SDK Platform 36 和 Build Tools 36.0.0。两者分别启动新的本机回环 HTTP 服务，把随机端口传给客户端，执行完再向后端核对完读数、阅读分钟数、判分和两个结局。

运行 `test:handoff` 时，Android 测试客户端先通过一次性配对码加入临时读者并写入。服务重启后，TypeScript 客户端用另一份设备凭证和新配对码读取两个存档、更新答题和笔记。只验证原生端可用 `npm run test:android`。直接运行普通单测时会跳过需要临时服务的用例。测试库若使用超级用户，测试脚本会给各 schema 创建临时的非特权角色，并在结束时清理。

使用云端模拟器验证 Android 原生页和内嵌网页共用凭证时，先构建最新的 Web 资源，再从项目根目录运行以下命令。测试在模拟器内部启动独立的回环服务，检查只签发一次凭证、原生页面生成配对码、网页用同一凭证读取设备状态并显示生成配对码按钮。请使用普通 Debug 构建，体验包和正式包均忽略运行时指定的服务地址。

```sh
(cd ui && npm ci && npm run build)
./gradlew :app:connectedDebugAndroidTest \
  '-Pandroid.testInstrumentationRunnerArguments.class=com.pageturn.reader.AppFlowTest#nativeAndBundledWebUseOneDevice'
```

Android 10 及以上的多进程 WebView 还可以将上面的测试方法换成 `rendererExitReturnsToNativeSettingsWithSameDevice`，验证渲染进程退出后回到原生设置并复用设备凭证。只在专用测试模拟器上运行这个用例。

PostgreSQL 测试必须显式传入 `TEST_DATABASE_URL`，不会回退到服务的 `DATABASE_URL`。每组测试创建随机 schema，只在该 schema 中运行服务和导入程序，结束后删除。测试使用自动生成的 ZIP 和章节数据，覆盖新库、旧库升级、并发上报、启动与重启、写入回滚、跨年打卡、续读、书单、重复导入和 8,575 篇模拟文章的分页。互动用例覆盖多版本存档、跨章重选、结局替换、角色改名、任务结算、数值去重和文化卡收集。

## 已实现接口（统一信封 `{code:1,data:...}`）

- 用户/配置：`get_user_info`（按凭证返回读者编号，匿名访问返回 0，公共内容全部可读）、`get_settings`、`submit_setting`、`get_survey_result`、`check_migrate/mint_reading`、`get_red_dot`、`get_try_vip_info`、`membership/*`、`notification_profile/get`、`notification_profile/save`
- 首页/书城：`adv_material/get?advId=40/41/49`、`home/recommend_novels`、`home/monthly_top_novels`、`home/daily_free_book`、`home/daily_quote`、`home/today_commend`、`home/switch_mint_daily_level`、`home/hot_read_books`、`home/recent_online_books`、`home/book_friend_recommend`、`home/get_article_collection`、`home/get_article_briefs`、`home/get_book_briefs`、`get_books`、`get_all_articles`、`get_book_packages`、`get_book_info`、`get_book_package_info`、`get_tags`、`get_grades`、`search`、`get_today_commend`
- 阅读统计支持 `user_stat_data`、`user_stat_detail/week`、`user_stat_detail/month`、`user_stat_detail_total`、`get_continuous_detail` 和 `check_last_continuous`。
- 阅读：`get_article_data`、`get_book_article`、`get_knowledge_cards`、`query_word_dict`、`get_article_comments`、`list_comments`、`submit_article_answer`、`submit_article_done`、`submit_query_word`、`update_reading_time`、`submit_article_read_duration`、`set_read_mode`、`get_article_read_result`、`preview_word_list`、`preview_record_list`、`preview_record`、`preview_done`、`add_preview_star_words`、`get_daily_list`、`get_daily_audio_list`、`get_daily_audio_article_data`、`article_summary/brief`、`article_summary/handout`、`book_done_summary`、`get_lesson_preview`、`user_read_plan/*`、`user_books/get_book_score`、`user_books/book_comments`
- 生词/笔记/书架：`add_star_word`、`del_star_word`、`batch_del_star_words`、`star_words`、`clean_new_star_words`、`list_words_to_learn`、`learn_word`、`cut_word`、`collect_words/*`、`add_note`/`get_notes`/`get_my_notes`/`get_note_detail`/`update_note`/`del_note`、`add_bookshelf/*`/`cancel_bookshelf/*`/`get_my_bookshelf`、`get_my_bookshelf_packages`、`get_my_read_books`、`get_my_done_articles`、`get_user_read_book`
- 互动小说使用 `interactive_story/` 前缀，支持 `books`、`version_list`、`path_detail`、`current_run_state`、`record_node`、`record_jump_entry`、`reshape`、`switch_version`、`replay`、`summary`、`story_endings` 和 `get_user_culture_cards`。
- 角色和任务沿用同一前缀，支持 `play_npc`、`get_user_npc_play`、`npc_custom_name`、`npc_custom_names`、`book_capacities`、`capacities_list`、`capacity_change`、`book_tasks`、`play_npc_current_task`、`play_npc_start_tasks` 和 `play_npc_task_over`。
- 静态资源：`/static/cover/:id.svg`、`/static/avatar.svg`、`/static/bg/story.svg`

未实现的接口统一返回 `{code:1,data:null}`，前端会按空态处理，不影响阅读主流程。

`GET /health` 会探测 PostgreSQL，并返回 `database`、`data_mode`（`demo` 或 `corpus`）以及语料规模。POST/PUT 请求体上限 1 MiB，超限返回 `413`，无效 JSON 返回 `400`。接口处理异常时返回 `500`，进程继续运行。
