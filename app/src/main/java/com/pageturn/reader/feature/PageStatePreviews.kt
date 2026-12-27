package com.pageturn.reader.feature

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.tooling.preview.PreviewParameter
import androidx.compose.ui.tooling.preview.PreviewParameterProvider
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.pageturn.reader.designsystem.DesignDensity
import com.pageturn.reader.designsystem.ReaderTheme
import com.pageturn.reader.designsystem.Tokens
import com.pageturn.reader.designsystem.components.Empty
import com.pageturn.reader.designsystem.components.ErrorView
import com.pageturn.reader.designsystem.components.NavBar
import com.pageturn.reader.designsystem.components.Skeleton

enum class PagePreviewState { Loading, Empty, Error, Content }

class PagePreviewStateProvider : PreviewParameterProvider<PagePreviewState> {
    override val values: Sequence<PagePreviewState> = PagePreviewState.entries.asSequence()
}

@Composable
private fun PageStateScaffold(
    title: String,
    emptyText: String,
    state: PagePreviewState,
) {
    ReaderTheme {
        DesignDensity {
            Column(Modifier.fillMaxSize().background(Tokens.BgSubtle)) {
                NavBar(title = title, onBack = {})
                Box(Modifier.weight(1f).fillMaxWidth()) {
                    when (state) {
                        PagePreviewState.Loading -> Skeleton(rows = 4)
                        PagePreviewState.Empty -> Empty(description = emptyText)
                        PagePreviewState.Error -> ErrorView(message = "加载失败", onRetry = {})
                        PagePreviewState.Content -> Column(
                            modifier = Modifier.fillMaxWidth().padding(12.dp),
                            verticalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            repeat(3) { index ->
                                Column(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clip(RoundedCornerShape(Tokens.RadiusLg))
                                        .background(Tokens.Bg)
                                        .padding(16.dp),
                                ) {
                                    Text(text = "$title 内容 ${index + 1}", color = Tokens.Text, fontSize = 16.sp)
                                    Text(text = "示例数据占位", color = Tokens.TextSecondary, fontSize = 13.sp)
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Preview(name = "Home", widthDp = 375, heightDp = 667)
@Composable
private fun HomePreview(@PreviewParameter(PagePreviewStateProvider::class) state: PagePreviewState) =
    PageStateScaffold("推荐", "今日暂未推荐文章", state)

@Preview(name = "HomeStory", widthDp = 375, heightDp = 667)
@Composable
private fun HomeStoryPreview(@PreviewParameter(PagePreviewStateProvider::class) state: PagePreviewState) =
    PageStateScaffold("互动小说", "暂无互动小说", state)

@Preview(name = "Bookshelf", widthDp = 375, heightDp = 667)
@Composable
private fun BookshelfPreview(@PreviewParameter(PagePreviewStateProvider::class) state: PagePreviewState) =
    PageStateScaffold("书架", "书架还是空的", state)

@Preview(name = "Mine", widthDp = 375, heightDp = 667)
@Composable
private fun MinePreview(@PreviewParameter(PagePreviewStateProvider::class) state: PagePreviewState) =
    PageStateScaffold("我的", "暂无用户信息", state)

@Preview(name = "Reader", widthDp = 375, heightDp = 667)
@Composable
private fun ReaderPreview(@PreviewParameter(PagePreviewStateProvider::class) state: PagePreviewState) =
    PageStateScaffold("阅读", "文章不存在或已下架", state)

@Preview(name = "Wordbook", widthDp = 375, heightDp = 667)
@Composable
private fun WordbookPreview(@PreviewParameter(PagePreviewStateProvider::class) state: PagePreviewState) =
    PageStateScaffold("单词本", "还没有收藏的单词", state)

@Preview(name = "StoryCatalogue", widthDp = 375, heightDp = 667)
@Composable
private fun StoryCataloguePreview(@PreviewParameter(PagePreviewStateProvider::class) state: PagePreviewState) =
    PageStateScaffold("互动小说目录", "互动小说不存在", state)

@Preview(name = "StoryStage", widthDp = 375, heightDp = 667)
@Composable
private fun StoryStagePreview(@PreviewParameter(PagePreviewStateProvider::class) state: PagePreviewState) =
    PageStateScaffold("互动小说正文", "故事不存在或已下架", state)

@Preview(name = "BookMall", widthDp = 375, heightDp = 667)
@Composable
private fun BookMallPreview(@PreviewParameter(PagePreviewStateProvider::class) state: PagePreviewState) =
    PageStateScaffold("书城", "书城暂无书籍", state)

@Preview(name = "BookDetail", widthDp = 375, heightDp = 667)
@Composable
private fun BookDetailPreview(@PreviewParameter(PagePreviewStateProvider::class) state: PagePreviewState) =
    PageStateScaffold("书籍详情", "书籍不存在或已下架", state)

@Preview(name = "BookGroupDetail", widthDp = 375, heightDp = 667)
@Composable
private fun BookGroupDetailPreview(@PreviewParameter(PagePreviewStateProvider::class) state: PagePreviewState) =
    PageStateScaffold("书单详情", "书单不存在或已下架", state)

@Preview(name = "DailyArticle", widthDp = 375, heightDp = 667)
@Composable
private fun DailyArticlePreview(@PreviewParameter(PagePreviewStateProvider::class) state: PagePreviewState) =
    PageStateScaffold("MintDaily 往期", "还没有往期文章", state)

@Preview(name = "MyFile", widthDp = 375, heightDp = 667)
@Composable
private fun MyFilePreview(@PreviewParameter(PagePreviewStateProvider::class) state: PagePreviewState) =
    PageStateScaffold("我的档案", "暂无档案数据", state)

@Preview(name = "MyNotes", widthDp = 375, heightDp = 667)
@Composable
private fun MyNotesPreview(@PreviewParameter(PagePreviewStateProvider::class) state: PagePreviewState) =
    PageStateScaffold("我的笔记", "还没有笔记", state)

@Preview(name = "MyReadBooks", widthDp = 375, heightDp = 667)
@Composable
private fun MyReadBooksPreview(@PreviewParameter(PagePreviewStateProvider::class) state: PagePreviewState) =
    PageStateScaffold("已读", "还没有读完的书", state)

@Preview(name = "Setting", widthDp = 375, heightDp = 667)
@Composable
private fun SettingPreview(@PreviewParameter(PagePreviewStateProvider::class) state: PagePreviewState) =
    PageStateScaffold("设置", "暂无设置项", state)

@Preview(name = "Search", widthDp = 375, heightDp = 667)
@Composable
private fun SearchPreview(@PreviewParameter(PagePreviewStateProvider::class) state: PagePreviewState) =
    PageStateScaffold("搜索", "输入书名、文章名或作者开始搜索", state)
