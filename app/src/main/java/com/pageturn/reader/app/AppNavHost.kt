package com.pageturn.reader.app

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.navigation.NavHostController
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import com.pageturn.reader.designsystem.Tokens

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
                PlaceholderScreen("推荐（原生骨架）")
            }
        }
        composable<HomeStory> {
            TabScaffold(MainTab.Home, onTabClick = { handleTabClick(it, navController) }) {
                PlaceholderScreen("互动小说（原生骨架）")
            }
        }
        composable<Bookshelf> {
            TabScaffold(MainTab.Bookshelf, onTabClick = { handleTabClick(it, navController) }) {
                PlaceholderScreen("书架（原生骨架）")
            }
        }
        composable<Mine> {
            TabScaffold(MainTab.Mine, onTabClick = { handleTabClick(it, navController) }) {
                PlaceholderScreen("我的（原生骨架）")
            }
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
        restoreState = true
    }
}

@Composable
private fun PlaceholderScreen(title: String) {
    Box(
        modifier = Modifier.fillMaxSize().background(Tokens.Bg),
        contentAlignment = Alignment.Center,
    ) {
        Text(text = title, color = Tokens.Text, fontSize = Tokens.FontXl)
    }
}
