package com.pageturn.reader.app

import kotlinx.serialization.Serializable

/** 原生路由：与 H5 路径一一对应，字符串转换见 RouteParser。 */
@Serializable
sealed interface AppRoute

@Serializable
data object Recommend : AppRoute

@Serializable
data object HomeStory : AppRoute

@Serializable
data object Bookshelf : AppRoute

@Serializable
data object Mine : AppRoute

@Serializable
data class Reader(val articleId: Long, val bookId: Long = 0L) : AppRoute

@Serializable
data object WordsBook : AppRoute

@Serializable
data class StoryCatalogue(val bookId: Long) : AppRoute

@Serializable
data class StoryStage(val articleId: Long, val bookId: Long = 0L, val pageId: Long? = null) : AppRoute

@Serializable
data class BookMall(val activeCategory: String? = null, val tags: String? = null) : AppRoute

@Serializable
data class BookDetail(val bookId: Long) : AppRoute

@Serializable
data class BookGroupDetail(val packageId: Long) : AppRoute

@Serializable
data object DailyArticle : AppRoute

@Serializable
data object MyFile : AppRoute

@Serializable
data object MyNotes : AppRoute

@Serializable
data class MyReadBooks(val showTab: String? = null) : AppRoute

@Serializable
data object Setting : AppRoute

@Serializable
data class Search(val keyword: String? = null) : AppRoute
