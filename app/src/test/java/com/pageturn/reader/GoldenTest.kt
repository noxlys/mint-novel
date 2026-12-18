package com.pageturn.reader

import com.pageturn.reader.core.network.ApiJson
import com.pageturn.reader.data.HomeApi
import com.pageturn.reader.data.ReaderApi
import com.pageturn.reader.data.ShelfApi
import com.pageturn.reader.data.StoryApi
import com.pageturn.reader.data.UserApi
import com.pageturn.reader.data.WordsApi
import com.pageturn.reader.data.model.ArticleDetail
import com.pageturn.reader.data.model.BookBrief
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
        val api = UserApi(TestFixtures.apiClient("get_user_info.json"))
        val actual = api.getUserInfo()
        assertGolden("get_user_info", ApiJson.encodeToJsonElement(UserInfo.serializer(), actual))
    }

    @Test
    fun homeTodayCommend() = runBlocking {
        val api = HomeApi(TestFixtures.apiClient("home__today_commend.json"))
        val actual = api.getTodayCommend()
        assertGolden("home_today_commend", ApiJson.encodeToJsonElement(TodayCommend.serializer(), actual))
    }

    @Test
    fun homeBookLists() = runBlocking {
        val serializer = ListSerializer(BookBrief.serializer())
        assertGolden(
            "home_hot_read_books",
            ApiJson.encodeToJsonElement(serializer, HomeApi(TestFixtures.apiClient("home__hot_read_books.json")).getHotReadBooks()),
        )
        assertGolden(
            "home_recommend_novels",
            ApiJson.encodeToJsonElement(serializer, HomeApi(TestFixtures.apiClient("home__recommend_novels.json")).getRecommendNovels()),
        )
        assertGolden(
            "home_monthly_top_novels",
            ApiJson.encodeToJsonElement(serializer, HomeApi(TestFixtures.apiClient("home__monthly_top_novels.json")).getMonthlyTopNovels()),
        )
        assertGolden(
            "home_book_friend_recommend",
            ApiJson.encodeToJsonElement(serializer, HomeApi(TestFixtures.apiClient("home__book_friend_recommend.json")).getBookFriendRecommend()),
        )
    }

    @Test
    fun homeDailyQuote() = runBlocking {
        val api = HomeApi(TestFixtures.apiClient("home__daily_quote.json"))
        val actual = api.getDailyQuote()!!
        assertGolden("home_daily_quote", ApiJson.encodeToJsonElement(DailyQuote.serializer(), actual))
    }

    @Test
    fun homeDailyFreeBook() = runBlocking {
        val api = HomeApi(TestFixtures.apiClient("home__daily_free_book.json"))
        val actual = api.getDailyFreeBook()!!
        assertGolden("home_daily_free_book", ApiJson.encodeToJsonElement(DailyFreeBook.serializer(), actual))
    }

    @Test
    fun myBookshelf() = runBlocking {
        val api = ShelfApi(TestFixtures.apiClient("get_my_bookshelf.json"))
        val actual = api.getMyBookshelf()
        assertGolden(
            "get_my_bookshelf",
            ApiJson.encodeToJsonElement(PageResult.serializer(BookBrief.serializer()), actual),
        )
    }

    @Test
    fun storyBooks() = runBlocking {
        val api = StoryApi(TestFixtures.apiClient("interactive_story__books.json"))
        val actual = api.getStoryBooks()
        assertGolden("interactive_story_books", ApiJson.encodeToJsonElement(StoryBooksData.serializer(), actual))
    }

    @Test
    fun articleData() = runBlocking {
        val api = ReaderApi(TestFixtures.apiClient("get_article_data__article_id-1005_book_id-103.json"))
        val actual = api.getArticleData(1005, 103)!!
        assertGolden("get_article_data", ApiJson.encodeToJsonElement(ArticleDetail.serializer(), actual))
    }

    @Test
    fun wordDict() = runBlocking {
        val api = ReaderApi(TestFixtures.apiClient("query_word_dict__word-gift.json"))
        val actual = api.queryWordDict("gift")
        assertGolden("query_word_dict", ApiJson.encodeToJsonElement(WordDictResult.serializer(), actual))
    }

    @Test
    fun starWords() = runBlocking {
        val api = WordsApi(TestFixtures.apiClient("star_words.json"))
        val actual = api.getStarWords()
        assertGolden("star_words", ApiJson.encodeToJsonElement(StarWordsData.serializer(), actual))
    }

    @Test
    fun collectWordsStatistics() = runBlocking {
        val api = WordsApi(TestFixtures.apiClient("collect_words__statistics.json"))
        val actual = api.getCollectWordsStatistics()
        assertGolden("collect_words_statistics", ApiJson.encodeToJsonElement(CollectWordsStatistics.serializer(), actual))
    }

    @Test
    fun notes() = runBlocking {
        val api = ReaderApi(TestFixtures.apiClient("get_notes__article_id-1005.json"))
        val actual = api.getNotes(1005)
        assertGolden("get_notes", ApiJson.encodeToJsonElement(ListSerializer(NoteItem.serializer()), actual))
    }

    @Test
    fun knowledgeCards() = runBlocking {
        val api = ReaderApi(TestFixtures.apiClient("get_knowledge_cards__article_id-1005.json"))
        val actual = api.getKnowledgeCards(1005)
        assertGolden("get_knowledge_cards", ApiJson.encodeToJsonElement(ListSerializer(KnowledgeCard.serializer()), actual))
    }

    @Test
    fun storyBookDetail() = runBlocking {
        val api = StoryApi(TestFixtures.apiClient("get_book_info__book_id-101.json"))
        val actual = api.getStoryBookDetail(101)!!
        assertGolden("story_book_detail", ApiJson.encodeToJsonElement(StoryBookDetail.serializer(), actual))
    }

    @Test
    fun storyVersions() = runBlocking {
        val api = StoryApi(TestFixtures.apiClient("interactive_story__version_list__book_id-201.json"))
        val actual = api.getStoryVersions(201)
        assertGolden("story_versions", ApiJson.encodeToJsonElement(StoryVersions.serializer(), actual))
    }

    @Test
    fun storyPathDetail() = runBlocking {
        val api = StoryApi(TestFixtures.apiClient("interactive_story__path_detail__book_id-201.json"))
        val actual = api.getStoryPathDetail(3001, 1)
        assertGolden("story_path_detail", ApiJson.encodeToJsonElement(StoryPathDetail.serializer(), actual))
    }

    @Test
    fun storyRunState() = runBlocking {
        val api = StoryApi(TestFixtures.apiClient("interactive_story__current_run_state__book_id-201.json"))
        val actual = api.getStoryRunState(201, 1)
        assertGolden("story_run_state", ApiJson.encodeToJsonElement(StoryRunState.serializer(), actual))
    }

    @Test
    fun storyCapacitiesAndTasks() = runBlocking {
        val capApi = StoryApi(TestFixtures.apiClient("interactive_story__book_capacities__book_id-201.json"))
        assertGolden("story_capacities", JsonArray(StoryApi(TestFixtures.apiClient("interactive_story__book_capacities__book_id-201.json")).getStoryCapacities(201, 1)))
        val tasksApi = StoryApi(TestFixtures.apiClient("interactive_story__book_tasks__book_id-201.json"))
        assertGolden("story_tasks", JsonArray(tasksApi.getStoryTasks(201, 1)))
    }

    @Test
    fun storyArticle() = runBlocking {
        val api = StoryApi(TestFixtures.apiClient("get_article_data__article_id-3001.json"))
        val actual = api.getStoryArticle(3001)!!
        assertGolden("story_article", ApiJson.encodeToJsonElement(StoryArticle.serializer(), actual))
    }

    @Test
    fun storySummary() = runBlocking {
        val api = StoryApi(TestFixtures.apiClient("interactive_story__summary__article_id-3001.json"))
        val actual = api.getStorySummary(3001, 2)
        assertGolden("story_summary", ApiJson.encodeToJsonElement(StorySummary.serializer(), actual))
    }
}
