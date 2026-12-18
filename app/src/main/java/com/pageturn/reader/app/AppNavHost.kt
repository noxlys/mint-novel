package com.pageturn.reader.app

import android.content.Context
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import androidx.navigation.NavHostController
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import com.pageturn.reader.feature.bookshelf.BookshelfScreen
import com.pageturn.reader.feature.home.HomeScreen
import com.pageturn.reader.feature.home.HomeTab
import com.pageturn.reader.feature.homeStory.HomeStoryScreen
import com.pageturn.reader.feature.mine.MineScreen

/** 当前已实现的原生路由；未实现的页面走 v2 网页兜底（§4.3 第 3 条）。 */
fun isRouteImplemented(route: AppRoute): Boolean = when (route) {
    Recommend, HomeStory, Bookshelf, Mine -> true
    else -> false
}

@Composable
fun ReaderRoot(startHash: String?) {
    val graph = LocalAppGraph.current
    val context = LocalContext.current
    val navController = rememberNavController()
    val startRoute = remember(startHash) { RouteParser.parse(startHash) }

    fun navigate(route: AppRoute) {
        navigateRoute(route, navController, graph, context)
    }

    var deepLinkHandled by remember { mutableStateOf(false) }
    LaunchedEffect(startRoute) {
        if (!deepLinkHandled) {
            deepLinkHandled = true
            if (startRoute != null && startRoute !is Recommend) {
                if (isRouteImplemented(startRoute)) {
                    navController.navigate(startRoute)
                } else {
                    graph.openWeb(context, RouteParser.toPath(startRoute))
                }
            }
        }
    }

    NavHost(navController = navController, startDestination = Recommend) {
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
    }
}

private fun navigateRoute(route: AppRoute, navController: NavHostController, graph: AppGraph, context: Context) {
    if (isRouteImplemented(route)) {
        navController.navigate(route)
    } else {
        graph.openWeb(context, RouteParser.toPath(route))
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
        restoreState = true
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
        restoreState = true
    }
}
