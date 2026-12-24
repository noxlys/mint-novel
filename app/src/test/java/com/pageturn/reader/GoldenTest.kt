package com.pageturn.reader

import com.pageturn.reader.core.network.ApiJson
import com.pageturn.reader.data.BookApi
import com.pageturn.reader.data.HomeApi
import com.pageturn.reader.data.ReaderApi
import com.pageturn.reader.data.ShelfApi
import com.pageturn.reader.data.StoryApi
import com.pageturn.reader.data.UserApi
import com.pageturn.reader.data.WordsApi
import com.pageturn.reader.data.model.ArticleBrief
import com.pageturn.reader.data.model.ArticleDetail
import com.pageturn.reader.data.model.BookBrief
import com.pageturn.reader.data.model.BookDetail
import com.pageturn.reader.data.model.BookPackageBrief
import com.pageturn.reader.data.model.GradeItem
import com.pageturn.reader.data.model.MyDoneArticlesResult
import com.pageturn.reader.data.model.SettingItem
import com.pageturn.reader.data.model.TagItem
import com.pageturn.reader.data.model.UserStatData
import com.pageturn.reader.data.model.CollectWordsStatistics
import com.pageturn.reader.data.model.KnowledgeCard
import com.pageturn.reader.data.model.NoteItem
import com.pageturn.reader.data.model.StarWordsData
import com.pageturn.reader.data.model.StoryArticle
import com.pageturn.reader.data.model.StoryBookDetail
import com.pageturn.reader.data.model.StoryPathDetail
import com.pageturn.reader.data.model.StoryRunState
import com.pageturn.reader.data.model.StorySummary
import com.pageturn.reader.data.model.StoryVersions
import com.pageturn.reader.data.model.WordDictResult
import com.pageturn.reader.data.model.DailyFreeBook
import com.pageturn.reader.data.model.DailyQuote
import com.pageturn.reader.data.model.PageResult
import com.pageturn.reader.data.model.StoryBooksData
import com.pageturn.reader.data.model.TodayCommend
import com.pageturn.reader.data.model.UserInfo
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import org.junit.Assert.assertEquals
import org.junit.Test

/**
 * 双端一致测试：用与 React 相同的 fixture 调 Kotlin mapper，
 * 结果序列化后与 ui/src/api/__golden__/<name>.golden.json 比对。
 */
class GoldenTest {

    private fun assertGolden(name: String, actual: JsonElement) {
        val goldenText = TestFixtures.readResource("$name.golden.json")
        val golden = ApiJson.parseToJsonElement(goldenText)
        assertEquals("golden 不一致：$name（先确认 npm test / npm run golden）", normalize(golden), normalize(actual))
    }

    private fun normalize(element: JsonElement): JsonElement = when (element) {
        is JsonObject -> JsonObject(
            element.entries
                .sortedBy { it.key }
                .mapNotNull { (key, value) ->
                    if (value is JsonNull) null else key to normalize(value)
                }
                .toMap(),
        )
        is JsonArray -> JsonArray(element.map(::normalize))
        else -> element
    }

    @Test
    fun getUserInfo() = runBlocking {
        val api = UserApi(TestFixtures.apiClient("get_user_info.json", "get_user_info"))
        val actual = api.getUserInfo()
        assertGolden("get_user_info", ApiJson.encodeToJsonElement(UserInfo.serializer(), actual))
    }

    @Test
    fun homeTodayCommend() = runBlocking {
        val api = HomeApi(TestFixtures.apiClient("home__today_commend.json", "home/today_commend"))
        val actual = api.getTodayCommend()
        assertGolden("home_today_commend", ApiJson.encodeToJsonElement(TodayCommend.serializer(), actual))
    }

    @Test
    fun homeBookLists() = runBlocking {
        val serializer = ListSerializer(BookBrief.serializer())
        assertGolden(
            "home_hot_read_books",
            ApiJson.encodeToJsonElement(serializer, HomeApi(TestFixtures.apiClient("home__hot_read_books.json", "home/hot_read_books")).getHotReadBooks()),
        )
        assertGolden(
            "home_recommend_novels",
            ApiJson.encodeToJsonElement(serializer, HomeApi(TestFixtures.apiClient("home__recommend_novels.json", "home/recommend_novels")).getRecommendNovels()),
        )
        assertGolden(
            "home_monthly_top_novels",
            ApiJson.encodeToJsonElement(serializer, HomeApi(TestFixtures.apiClient("home__monthly_top_novels.json", "home/monthly_top_novels")).getMonthlyTopNovels()),
        )
        assertGolden(
            "home_book_friend_recommend",
            ApiJson.encodeToJsonElement(serializer, HomeApi(TestFixtures.apiClient("home__book_friend_recommend.json", "home/book_friend_recommend")).getBookFriendRecommend()),
        )
    }

    @Test
    fun homeDailyQuote() = runBlocking {
        val api = HomeApi(TestFixtures.apiClient("home__daily_quote.json", "home/daily_quote"))
        val actual = api.getDailyQuote()!!
        assertGolden("home_daily_quote", ApiJson.encodeToJsonElement(DailyQuote.serializer(), actual))
    }

    @Test
    fun homeDailyFreeBook() = runBlocking {
        val api = HomeApi(TestFixtures.apiClient("home__daily_free_book.json", "home/daily_free_book"))
        val actual = api.getDailyFreeBook()!!
        assertGolden("home_daily_free_book", ApiJson.encodeToJsonElement(DailyFreeBook.serializer(), actual))
    }

    @Test
    fun myBookshelf() = runBlocking {
        val api = ShelfApi(TestFixtures.apiClient("get_my_bookshelf.json", "get_my_bookshelf"))
        val actual = api.getMyBookshelf()
        assertGolden(
            "get_my_bookshelf",
            ApiJson.encodeToJsonElement(PageResult.serializer(BookBrief.serializer()), actual),
        )
    }

    @Test
    fun storyBooks() = runBlocking {
        val api = StoryApi(TestFixtures.apiClient("interactive_story__books.json", "interactive_story/books"))
        val actual = api.getStoryBooks()
        assertGolden("interactive_story_books", ApiJson.encodeToJsonElement(StoryBooksData.serializer(), actual))
    }

    @Test
    fun articleData() = runBlocking {
        val api = ReaderApi(TestFixtures.apiClient("get_article_data__article_id-1005_book_id-103.json", "get_article_data"))
        val actual = api.getArticleData(1005, 103)!!
        assertGolden("get_article_data", ApiJson.encodeToJsonElement(ArticleDetail.serializer(), actual))
    }

    @Test
    fun wordDict() = runBlocking {
        val api = ReaderApi(TestFixtures.apiClient("query_word_dict__word-gift.json", "query_word_dict"))
        val actual = api.queryWordDict("gift")
        assertGolden("query_word_dict", ApiJson.encodeToJsonElement(WordDictResult.serializer(), actual))
    }

    @Test
    fun starWords() = runBlocking {
        val api = WordsApi(TestFixtures.apiClient("star_words.json", "star_words"))
        val actual = api.getStarWords()
        assertGolden("star_words", ApiJson.encodeToJsonElement(StarWordsData.serializer(), actual))
    }

    @Test
    fun collectWordsStatistics() = runBlocking {
        val api = WordsApi(TestFixtures.apiClient("collect_words__statistics.json", "collect_words/statistics"))
        val actual = api.getCollectWordsStatistics()
        assertGolden("collect_words_statistics", ApiJson.encodeToJsonElement(CollectWordsStatistics.serializer(), actual))
    }

    @Test
    fun notes() = runBlocking {
        val api = ReaderApi(TestFixtures.apiClient("get_notes__article_id-1005.json", "get_notes"))
        val actual = api.getNotes(1005)
        assertGolden("get_notes", ApiJson.encodeToJsonElement(ListSerializer(NoteItem.serializer()), actual))
    }

    @Test
    fun knowledgeCards() = runBlocking {
        val api = ReaderApi(TestFixtures.apiClient("get_knowledge_cards__article_id-1005.json", "get_knowledge_cards"))
        val actual = api.getKnowledgeCards(1005)
        assertGolden("get_knowledge_cards", ApiJson.encodeToJsonElement(ListSerializer(KnowledgeCard.serializer()), actual))
    }

    @Test
    fun storyBookDetail() = runBlocking {
        val api = StoryApi(TestFixtures.apiClient("get_book_info__book_id-101.json", "get_book_info"))
        val actual = api.getStoryBookDetail(101)!!
        assertGolden("story_book_detail", ApiJson.encodeToJsonElement(StoryBookDetail.serializer(), actual))
    }

    @Test
    fun storyVersions() = runBlocking {
        val api = StoryApi(TestFixtures.apiClient("interactive_story__version_list__book_id-201.json", "interactive_story/version_list"))
        val actual = api.getStoryVersions(201)
        assertGolden("story_versions", ApiJson.encodeToJsonElement(StoryVersions.serializer(), actual))
    }

    @Test
    fun storyPathDetail() = runBlocking {
        val api = StoryApi(TestFixtures.apiClient("interactive_story__path_detail__book_id-201.json", "interactive_story/path_detail"))
        val actual = api.getStoryPathDetail(3001, 1)
        assertGolden("story_path_detail", ApiJson.encodeToJsonElement(StoryPathDetail.serializer(), actual))
    }

    @Test
    fun storyRunState() = runBlocking {
        val api = StoryApi(TestFixtures.apiClient("interactive_story__current_run_state__book_id-201.json", "interactive_story/current_run_state"))
        val actual = api.getStoryRunState(201, 1)
        assertGolden("story_run_state", ApiJson.encodeToJsonElement(StoryRunState.serializer(), actual))
    }

    @Test
    fun storyCapacitiesAndTasks() = runBlocking {
        val capApi = StoryApi(TestFixtures.apiClient("interactive_story__book_capacities__book_id-201.json", "interactive_story/book_capacities"))
        assertGolden("story_capacities", JsonArray(StoryApi(TestFixtures.apiClient("interactive_story__book_capacities__book_id-201.json", "interactive_story/book_capacities")).getStoryCapacities(201, 1)))
        val tasksApi = StoryApi(TestFixtures.apiClient("interactive_story__book_tasks__book_id-201.json", "interactive_story/book_tasks"))
        assertGolden("story_tasks", JsonArray(tasksApi.getStoryTasks(201, 1)))
    }

    @Test
    fun storyArticle() = runBlocking {
        val api = StoryApi(TestFixtures.apiClient("get_article_data__article_id-3001.json", "get_article_data"))
        val actual = api.getStoryArticle(3001)!!
        assertGolden("story_article", ApiJson.encodeToJsonElement(StoryArticle.serializer(), actual))
    }

    @Test
    fun storySummary() = runBlocking {
        val api = StoryApi(TestFixtures.apiClient("interactive_story__summary__article_id-3001.json", "interactive_story/summary"))
        val actual = api.getStorySummary(3001, 2)
        assertGolden("story_summary", ApiJson.encodeToJsonElement(StorySummary.serializer(), actual))
    }

    @Test
    fun getBooks() = runBlocking {
        val api = BookApi(TestFixtures.apiClient("get_books.json", "get_books"))
        val actual = api.getBooks()
        assertGolden("get_books", ApiJson.encodeToJsonElement(PageResult.serializer(BookBrief.serializer()), actual))
    }

    @Test
    fun getBookDetail() = runBlocking {
        val api = BookApi(TestFixtures.apiClient("get_book_info__book_id-101.json", "get_book_info"))
        val actual = api.getBookDetail(101)!!
        assertGolden("get_book_detail", ApiJson.encodeToJsonElement(BookDetail.serializer(), actual))
    }

    @Test
    fun getBookPackagesAndPackageInfo() = runBlocking {
        val listApi = BookApi(TestFixtures.apiClient("get_book_packages.json", "get_book_packages"))
        assertGolden("get_book_packages", ApiJson.encodeToJsonElement(ListSerializer(BookPackageBrief.serializer()), listApi.getBookPackages()))
        val infoApi = BookApi(TestFixtures.apiClient("get_book_package_info__package_id-1.json", "get_book_package_info"))
        val info = infoApi.getBookPackageInfo(1)!!
        assertGolden("get_book_package_info", ApiJson.encodeToJsonElement(BookPackageBrief.serializer(), info))
    }

    @Test
    fun getTagsAndGrades() = runBlocking {
        val tagsApi = BookApi(TestFixtures.apiClient("get_tags.json", "get_tags"))
        assertGolden("get_tags", ApiJson.encodeToJsonElement(ListSerializer(TagItem.serializer()), tagsApi.getTags()))
        val gradesApi = BookApi(TestFixtures.apiClient("get_grades.json", "get_grades"))
        assertGolden("get_grades", ApiJson.encodeToJsonElement(ListSerializer(GradeItem.serializer()), gradesApi.getGrades()))
    }

    @Test
    fun getAllArticles() = runBlocking {
        val api = BookApi(TestFixtures.apiClient("get_all_articles.json", "get_all_articles"))
        val actual = api.getAllArticles()
        assertGolden("get_all_articles", ApiJson.encodeToJsonElement(PageResult.serializer(ArticleBrief.serializer()), actual))
    }

    @Test
    fun getDailyList() = runBlocking {
        val api = BookApi(TestFixtures.apiClient("get_daily_list.json", "get_daily_list"))
        val actual = api.getDailyList()
        assertGolden("get_daily_list", ApiJson.encodeToJsonElement(PageResult.serializer(ArticleBrief.serializer()), actual))
    }

    @Test
    fun getMyReadBooks() = runBlocking {
        val api = BookApi(TestFixtures.apiClient("get_my_read_books.json", "get_my_read_books"))
        val actual = api.getMyReadBooks()
        assertGolden("get_my_read_books", ApiJson.encodeToJsonElement(PageResult.serializer(BookBrief.serializer()), actual))
    }

    @Test
    fun getMyDoneArticles() = runBlocking {
        val api = BookApi(TestFixtures.apiClient("get_my_done_articles.json", "get_my_done_articles"))
        val actual = api.getMyDoneArticles()
        assertGolden("get_my_done_articles", ApiJson.encodeToJsonElement(MyDoneArticlesResult.serializer(), actual))
    }

    @Test
    fun getMyNotes() = runBlocking {
        val api = ReaderApi(TestFixtures.apiClient("get_my_notes.json", "get_my_notes"))
        val actual = api.getMyNotes()
        assertGolden("get_my_notes", ApiJson.encodeToJsonElement(ListSerializer(NoteItem.serializer()), actual))
    }

    @Test
    fun getSettings() = runBlocking {
        val api = UserApi(TestFixtures.apiClient("get_settings.json", "get_settings"))
        val actual = api.getSettings()
        assertGolden("get_settings", ApiJson.encodeToJsonElement(ListSerializer(SettingItem.serializer()), actual))
    }

    @Test
    fun getUserStatData() = runBlocking {
        val api = UserApi(TestFixtures.apiClient("user_stat_data.json", "user_stat_data"))
        val actual = api.getUserStatData()
        assertGolden("user_stat_data", ApiJson.encodeToJsonElement(UserStatData.serializer(), actual))
    }

    @Test
    fun getWeeklyStatDetail() = runBlocking {
        val api = UserApi(TestFixtures.apiClient("user_stat_detail__week.json", "user_stat_detail/week"))
        val actual = api.getWeeklyStatDetail()
        assertGolden("get_weekly_stat_detail", ApiJson.encodeToJsonElement(com.pageturn.reader.data.model.WeeklyStatDetail.serializer(), actual))
    }

    @Test
    fun getUserStatDetailTotal() = runBlocking {
        val api = UserApi(TestFixtures.apiClient("user_stat_detail_total.json", "user_stat_detail_total"))
        val actual = api.getUserStatDetailTotal()
        assertGolden("get_user_stat_detail_total", actual)
    }

    @Test
    fun getAdvMaterial() = runBlocking {
        val api = HomeApi(TestFixtures.apiClient("adv_material__get__advId-40.json", "adv_material/get"))
        val actual = api.getAdvMaterial(40)!!
        assertGolden("get_adv_material", actual)
    }

    @Test
    fun getBookMallTagsAndBoundary() = runBlocking {
        val serializer = ListSerializer(TagItem.serializer())
        val api = BookApi(TestFixtures.apiClient("get_book_mall_tags.json", "get_book_mall_tags"))
        assertGolden("get_book_mall_tags", ApiJson.encodeToJsonElement(serializer, api.getBookMallTags()))
        val boundaryApi = BookApi(TestFixtures.apiClient("boundary_book_mall_tags.json", "get_book_mall_tags"))
        assertGolden("boundary_book_mall_tags", ApiJson.encodeToJsonElement(serializer, boundaryApi.getBookMallTags()))
    }

    @Test
    fun getBookInfo() = runBlocking {
        val api = BookApi(TestFixtures.apiClient("get_book_info__book_id-101.json", "get_book_info"))
        val actual = api.getBookInfo(101)!!
        assertGolden("get_book_info", actual)
    }
}
