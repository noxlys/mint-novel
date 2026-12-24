package com.pageturn.reader.app

import android.content.Context
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import androidx.navigation.NavDestination.Companion.hasRoute
import androidx.navigation.NavHostController
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import androidx.navigation.toRoute
import com.pageturn.reader.feature.bookdetail.BookDetailScreen
import com.pageturn.reader.feature.bookgroup.BookGroupDetailScreen
import com.pageturn.reader.feature.bookmall.BookMallScreen
import com.pageturn.reader.feature.bookshelf.BookshelfScreen
import com.pageturn.reader.feature.daily.DailyArticleScreen
import com.pageturn.reader.feature.home.HomeScreen
import com.pageturn.reader.feature.home.HomeTab
import com.pageturn.reader.feature.homeStory.HomeStoryScreen
import com.pageturn.reader.feature.mine.MineScreen
import com.pageturn.reader.feature.myfile.MyFileScreen
import com.pageturn.reader.feature.mynotes.MyNotesScreen
import com.pageturn.reader.feature.myreadbooks.MyReadBooksScreen
import com.pageturn.reader.feature.reader.ReaderScreen
import com.pageturn.reader.feature.search.SearchScreen
import com.pageturn.reader.feature.setting.SettingScreen
import com.pageturn.reader.feature.story.StoryCatalogueScreen
import com.pageturn.reader.feature.story.StoryStageScreen
import com.pageturn.reader.feature.wordbook.WordbookScreen

/** 当前已实现的原生路由；未实现的页面走 v2 网页兜底（§4.3 第 3 条）。 */
fun isRouteImplemented(route: AppRoute): Boolean = when (route) {
    Recommend, HomeStory, Bookshelf, Mine, WordsBook, DailyArticle, MyFile, MyNotes, Setting -> true
    is Reader, is StoryCatalogue, is StoryStage, is BookMall, is BookDetail, is BookGroupDetail,
    is MyReadBooks, is Search -> true
}

@Composable
fun ReaderRoot(startHash: String?, deepLinkToken: Int = 0) {
    val graph = LocalAppGraph.current
    val context = LocalContext.current
    val navController = rememberNavController()
    val startRoute = remember(startHash) { RouteParser.parse(startHash) }

    fun navigate(route: AppRoute) {
        if (route is Recommend) {
            // 各页「返回首页 / 去阅读」按切 tab 处理，避免再压一层 Recommend 进返回栈
            handleTabClick(MainTab.Home, navController)
        } else {
            navigateRoute(route, navController, graph, context)
        }
    }

    // rememberSaveable：Activity 因进程被杀/系统字号等重建时不再重复执行深链跳转
    var handledKey by rememberSaveable { mutableStateOf<String?>(null) }
    LaunchedEffect(startHash, deepLinkToken, startRoute) {
        val hash = startHash
        if (hash.isNullOrBlank()) return@LaunchedEffect
        val key = "$deepLinkToken:$hash"
        if (handledKey == key) return@LaunchedEffect
        handledKey = key
        if (startRoute == null) return@LaunchedEffect
        if (startRoute == Recommend) {
            // 冷启动时 startDestination 已经是 Recommend；运行中通过 onNewIntent 收到首页深链时切回首页 tab
            if (shouldNavigateWarmHome(startRoute, deepLinkToken)) {
                handleTabClick(MainTab.Home, navController)
            }
            return@LaunchedEffect
        }
        if (!isRouteImplemented(startRoute)) {
            graph.openWeb(context, RouteParser.toPath(startRoute))
            return@LaunchedEffect
        }
        when {
            // 深链目标是 tab 路由时，用与点 tab 相同的导航参数
            isTabDeepLinkRoute(startRoute) -> {
                navController.navigate(startRoute) {
                    popUpTo<Recommend> { saveState = true }
                    launchSingleTop = true
                    restoreState = true
                }
            }
            startRoute is StoryStage || startRoute is StoryCatalogue -> {
                // React 深链进入互动小说页面时没有历史记录，返回兜底是 HomeStory 而不是推荐页
                navController.navigate(startRoute) {
                    popUpTo<Recommend> { inclusive = true }
                }
            }
            else -> navController.navigate(startRoute)
        }
    }

    // 默认返回动画持续 700ms，已经露出的底栏仍会被退出中的页面拦截触摸。
    NavHost(
        navController = navController,
        startDestination = Recommend,
        popEnterTransition = { fadeIn(tween(150)) },
        popExitTransition = { fadeOut(tween(150)) },
    ) {
        composable<Recommend> {
            TabScaffold(MainTab.Home, onTabClick = { handleTabClick(it, navController) }) {
                HomeScreen(
                    onSelectHomeTab = { handleHomeTabSelect(it, navController) },
                    onNavigate = { navigate(it) },
                )
            }
        }
        composable<HomeStory> {
            TabScaffold(MainTab.Home, onTabClick = { handleTabClick(it, navController) }) {
                HomeStoryScreen(
                    onSelectHomeTab = { handleHomeTabSelect(it, navController) },
                    onNavigate = { navigate(it) },
                )
            }
        }
        composable<Bookshelf> {
            TabScaffold(MainTab.Bookshelf, onTabClick = { handleTabClick(it, navController) }) {
                BookshelfScreen(onNavigate = { navigate(it) })
            }
        }
        composable<Mine> {
            TabScaffold(MainTab.Mine, onTabClick = { handleTabClick(it, navController) }) {
                MineScreen(onNavigate = { navigate(it) })
            }
        }
        composable<Reader> { entry ->
            val route = entry.toRoute<Reader>()
            ReaderScreen(
                articleId = route.articleId,
                bookId = route.bookId,
                onBack = { handleBack(navController) },
                onNavigate = { navigate(it) },
                onReplace = { replaceRoute(it, navController, graph, context) },
            )
        }
        composable<WordsBook> {
            WordbookScreen(
                onBack = { handleBack(navController) },
                onNavigate = { navigate(it) },
            )
        }
        composable<StoryCatalogue> { entry ->
            val route = entry.toRoute<StoryCatalogue>()
            StoryCatalogueScreen(
                bookId = route.bookId,
                onBack = { handleBack(navController, fallback = HomeStory) },
                onNavigate = { navigate(it) },
            )
        }
        composable<BookMall> { entry ->
            val route = entry.toRoute<BookMall>()
            BookMallScreen(
                initialTag = route.tags ?: route.activeCategory ?: "",
                onBack = { handleBack(navController) },
                onNavigate = { navigate(it) },
            )
        }
        composable<BookDetail> { entry ->
            val route = entry.toRoute<BookDetail>()
            BookDetailScreen(
                bookId = route.bookId,
                onBack = { handleBack(navController) },
                onNavigate = { navigate(it) },
            )
        }
        composable<BookGroupDetail> { entry ->
            val route = entry.toRoute<BookGroupDetail>()
            BookGroupDetailScreen(
                packageId = route.packageId,
                onBack = { handleBack(navController) },
                onNavigate = { navigate(it) },
            )
        }
        composable<DailyArticle> {
            DailyArticleScreen(
                onBack = { handleBack(navController) },
                onNavigate = { navigate(it) },
            )
        }
        composable<MyFile> {
            MyFileScreen(onBack = { handleBack(navController) })
        }
        composable<MyNotes> {
            MyNotesScreen(
                onBack = { handleBack(navController) },
                onNavigate = { navigate(it) },
            )
        }
        composable<MyReadBooks> { entry ->
            val route = entry.toRoute<MyReadBooks>()
            MyReadBooksScreen(
                initialShowTab = route.showTab,
                onBack = { handleBack(navController) },
                onNavigate = { navigate(it) },
            )
        }
        composable<Setting> {
            SettingScreen(onBack = { handleBack(navController) })
        }
        composable<Search> { entry ->
            val route = entry.toRoute<Search>()
            SearchScreen(
                initialKeyword = route.keyword,
                onBack = { handleBack(navController) },
                onNavigate = { navigate(it) },
            )
        }
        composable<StoryStage> { entry ->
            val route = entry.toRoute<StoryStage>()
            StoryStageScreen(
                articleId = route.articleId,
                bookIdParam = route.bookId,
                pageIdParam = route.pageId,
                onBack = { handleBack(navController, fallback = HomeStory) },
                onNavigate = { navigate(it) },
                onGoCatalogue = { bookId ->
                    // 返回目录时把中间正文页全部出栈（对应 React replace 到目录）
                    while (navController.currentDestination?.hasRoute<StoryStage>() == true &&
                        navController.previousBackStackEntry != null
                    ) {
                        if (!navController.popBackStack()) break
                    }
                    if (navController.currentDestination?.hasRoute<StoryCatalogue>() == true) {
                        navController.navigate(StoryCatalogue(bookId)) {
                            popUpTo<StoryCatalogue> { inclusive = true }
                            launchSingleTop = true
                        }
                    } else {
                        navController.navigate(StoryCatalogue(bookId)) {
                            if (navController.currentDestination?.hasRoute<StoryStage>() == true) {
                                popUpTo<StoryStage> { inclusive = true }
                            }
                        }
                    }
                },
            )
        }
    }
}

private fun navigateRoute(route: AppRoute, navController: NavHostController, graph: AppGraph, context: Context) {
    if (isRouteImplemented(route)) {
        navController.navigate(route)
    } else {
        graph.openWeb(context, RouteParser.toPath(route))
    }
}

private fun replaceRoute(route: AppRoute, navController: NavHostController, graph: AppGraph, context: Context) {
    if (isRouteImplemented(route)) {
        navController.navigate(route) {
            popUpTo<Reader> { inclusive = true }
        }
    } else {
        graph.openWeb(context, RouteParser.toPath(route))
    }
}

private fun handleBack(navController: NavHostController, fallback: AppRoute = Recommend) {
    val previous = navController.previousBackStackEntry?.destination
    if (shouldReplaceWithHomeStory(previous?.hasRoute<Recommend>() == true, fallback)) {
        // 深链直接进入互动小说页面时，栈里只有起始页 Recommend，按 React 语义替换为 HomeStory
        navController.navigate(HomeStory) {
            popUpTo<Recommend> { inclusive = true }
        }
        return
    }
    if (!navController.popBackStack()) {
        navController.navigate(fallback) {
            popUpTo<Recommend> { inclusive = true }
        }
    }
}

internal fun handleTabClick(tab: MainTab, navController: NavHostController) {
    val route: AppRoute = when (tab) {
        MainTab.Home -> Recommend
        MainTab.Bookshelf -> Bookshelf
        MainTab.Mine -> Mine
    }
    navController.navigate(route) {
        popUpTo<Recommend> { saveState = true }
        launchSingleTop = true
        // 回首页时 Recommend 是起始页，本身没有保存的状态；开启 restoreState 会把刚 pop 掉的
        // 非 tab 子页面状态恢复回来（例如 MyNotes 的「去阅读」），因此仅非首页 tab 才恢复。
        restoreState = shouldRestoreTabState(route)
    }
}

private fun handleHomeTabSelect(tab: HomeTab, navController: NavHostController) {
    val route: AppRoute = when (tab) {
        HomeTab.Recommend -> Recommend
        HomeTab.InteractiveFiction -> HomeStory
    }
    navController.navigate(route) {
        popUpTo<Recommend> { saveState = true }
        launchSingleTop = true
        restoreState = shouldRestoreTabState(route)
    }
}

internal fun shouldNavigateWarmHome(route: AppRoute?, deepLinkToken: Int): Boolean =
    route == Recommend && deepLinkToken > 0

internal fun isTabDeepLinkRoute(route: AppRoute): Boolean =
    route == HomeStory || route == Bookshelf || route == Mine

internal fun shouldRestoreTabState(target: AppRoute): Boolean = target != Recommend

internal fun shouldReplaceWithHomeStory(previousIsRecommend: Boolean, fallback: AppRoute): Boolean =
    fallback == HomeStory && previousIsRecommend
