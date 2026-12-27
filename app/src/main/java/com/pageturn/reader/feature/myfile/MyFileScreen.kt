package com.pageturn.reader.feature.myfile

import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import com.pageturn.reader.app.LocalAppGraph
import com.pageturn.reader.core.query.QueryState
import com.pageturn.reader.data.model.UserStatData
import com.pageturn.reader.data.model.WeeklyStatDetail
import com.pageturn.reader.designsystem.LocalDesignScale
import com.pageturn.reader.designsystem.SystemBarAppearance
import com.pageturn.reader.designsystem.Tokens
import com.pageturn.reader.designsystem.components.ErrorView
import com.pageturn.reader.designsystem.components.NavBar
import com.pageturn.reader.designsystem.components.Skeleton
import com.pageturn.reader.designsystem.noRippleClickable
import kotlin.math.max
import kotlin.math.roundToLong

@Composable
fun MyFileScreen(
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val graph = LocalAppGraph.current
    val vm: MyFileViewModel = viewModel { MyFileViewModel(graph) }
    val statState by vm.statState.collectAsStateWithLifecycle()
    val weekState by vm.weekState.collectAsStateWithLifecycle()
    val userState by vm.userState.collectAsStateWithLifecycle()
    val totalState by vm.totalState.collectAsStateWithLifecycle()
    totalState.hashCode()
    SystemBarAppearance()

    val userLevel = (userState as? QueryState.Success)?.data?.level ?: ""

    Column(modifier = modifier.fillMaxSize().background(Tokens.BgSubtle)) {
        NavBar(title = "我的档案", onBack = onBack)
        Column(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
                .navigationBarsPadding()
                .verticalScroll(rememberScrollState())
                .padding(bottom = 28.dp),
        ) {
            when (val state = statState) {
                QueryState.Loading -> Skeleton(rows = 4)
                is QueryState.Error -> {
                    ErrorView(onRetry = vm::retryStat)
                    val data = state.data
                    if (data != null) {
                        MyFileBody(
                            stat = data,
                            weekState = weekState,
                            userLevel = userLevel,
                            onRetryWeek = vm::retryWeek,
                        )
                    }
                }
                is QueryState.Success -> MyFileBody(
                    stat = state.data,
                    weekState = weekState,
                    userLevel = userLevel,
                    onRetryWeek = vm::retryWeek,
                )
            }
        }
    }
}

@Composable
private fun MyFileBody(
    stat: UserStatData,
    weekState: QueryState<WeeklyStatDetail>,
    userLevel: String,
    onRetryWeek: () -> Unit,
) {
    val designScale = LocalDesignScale.current
    Column(
        modifier = Modifier.fillMaxWidth().padding(start = 12.dp, end = 12.dp, top = 12.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(Tokens.RadiusLg))
                .background(Brush.linearGradient(listOf(Color(0xFF0FBFB5), Color(0xFF72DDD6))))
                .padding(horizontal = 16.dp, vertical = 20.dp),
        ) {
            Text(text = "当前阅读水平", color = Color.White.copy(alpha = 0.9f), fontSize = 13.sp)
            Spacer(modifier = Modifier.height(4.dp))
            Text(
                text = userLevel.ifEmpty { "—" },
                color = Color.White,
                fontSize = 34.sp,
                fontWeight = FontWeight.Bold,
                fontFamily = FontFamily.Serif,
            )
            Spacer(modifier = Modifier.height(8.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                Text(
                    text = "连续打卡 ${stat.maxContinuousDays} 天",
                    color = Color.White.copy(alpha = 0.92f),
                    fontSize = 12.sp,
                )
                Text(
                    text = "信用分 ${stat.userCredit}",
                    color = Color.White.copy(alpha = 0.92f),
                    fontSize = 12.sp,
                )
            }
        }

        CardBox {
            Text(
                text = "本周阅读",
                color = Tokens.Text,
                fontSize = 16.sp,
                fontWeight = FontWeight.Bold,
                modifier = Modifier.padding(bottom = 12.dp),
            )
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                WeekStat(stat.weekReadMinutes.toString(), "分钟", Modifier.weight(1f))
                WeekStat(stat.weekReadWordCount.toString(), "词数", Modifier.weight(1f))
                WeekStat(stat.weekReadDays.toString(), "阅读天数", Modifier.weight(1f))
            }
            when (weekState) {
                QueryState.Loading -> HintText("加载本周明细…")
                is QueryState.Error -> Row(
                    modifier = Modifier.fillMaxWidth().padding(top = 10.dp),
                    horizontalArrangement = Arrangement.Center,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(text = "本周明细加载失败", color = Tokens.TextMuted, fontSize = 12.sp)
                    Text(
                        text = "重试",
                        color = Tokens.Primary,
                        fontSize = 12.sp,
                        modifier = Modifier.noRippleClickable(onClick = onRetryWeek).padding(horizontal = 4.dp),
                    )
                }
                is QueryState.Success -> Unit
            }
            val weekData = (weekState as? QueryState.Success)?.data ?: (weekState as? QueryState.Error)?.data
            if (weekData != null) {
                    val days = weekData.readDaysInfos
                    if (days.isNotEmpty()) {
                        val maxMinutes = max(1L, days.maxOf { it.readMinutes })
                        Row(
                            modifier = Modifier.fillMaxWidth().padding(top = 18.dp),
                            verticalAlignment = Alignment.Bottom,
                            horizontalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            days.forEach { day ->
                                val height = if (day.readMinutes > 0) {
                                    max(6L, (day.readMinutes.toDouble() / maxMinutes * 80).roundToLong())
                                } else {
                                    3L
                                }
                                Column(
                                    modifier = Modifier.weight(1f),
                                    horizontalAlignment = Alignment.CenterHorizontally,
                                    verticalArrangement = Arrangement.spacedBy(4.dp),
                                ) {
                                    Text(
                                        text = if (day.readMinutes > 0) day.readMinutes.toString() else "",
                                        color = Tokens.TextMuted,
                                        fontSize = 10.sp,
                                        modifier = Modifier.heightIn(min = 14.dp),
                                    )
                                    Box(modifier = Modifier.height(84.dp), contentAlignment = Alignment.BottomCenter) {
                                        Box(
                                            modifier = Modifier
                                                .width(16.dp)
                                                .height((height / designScale).dp)
                                                .clip(RoundedCornerShape(topStart = 8.dp, topEnd = 8.dp))
                                                .background(if (day.isDaka) Tokens.Primary else Color(0xFFC8E5E2)),
                                        )
                                    }
                                    Text(
                                        text = day.date.drop(5),
                                        color = Tokens.TextSecondary,
                                        fontSize = 10.sp,
                                    )
                                }
                            }
                        }
                    }
                }
        }

        CardBox {
            Text(
                text = "累计数据",
                color = Tokens.Text,
                fontSize = 16.sp,
                fontWeight = FontWeight.Bold,
                modifier = Modifier.padding(bottom = 12.dp),
            )
            DataRow("今日阅读词数", stat.todayReadWordsCount.toString())
            DataRow("累计阅读时长", "${stat.totalReadMinutes} 分钟")
            DataRow("累计阅读词数", stat.totalReadWordCount.toString())
            DataRow("累计阅读天数", "${stat.totalReadDays} 天")
            DataRow("最长连续打卡", "${stat.maxContinuousDays} 天", last = true)
        }

        CardBox {
            Text(
                text = "我的收藏",
                color = Tokens.Text,
                fontSize = 16.sp,
                fontWeight = FontWeight.Bold,
                modifier = Modifier.padding(bottom = 12.dp),
            )
            DataRow("生词数", stat.starWordCount.toString())
            DataRow("笔记数", stat.totalNoteCount.toString())
            DataRow("已完成文章", stat.doneCount.toString())
            DataRow("已读书籍", stat.doneBookCount.toString())
            DataRow("收藏文章", stat.favorArticleCount.toString())
            DataRow("收藏书单", stat.favorBookPackageCount.toString(), last = true)
        }
    }
}

@Composable
private fun CardBox(content: @Composable () -> Unit) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .shadow(
                elevation = 4.dp,
                shape = RoundedCornerShape(Tokens.RadiusLg),
                ambientColor = Color.Black.copy(alpha = 0.05f),
                spotColor = Color.Black.copy(alpha = 0.05f),
            )
            .clip(RoundedCornerShape(Tokens.RadiusLg))
            .background(Tokens.Bg)
            .padding(16.dp),
    ) {
        content()
    }
}

@Composable
private fun WeekStat(value: String, label: String, modifier: Modifier = Modifier) {
    Column(
        modifier = modifier
            .clip(RoundedCornerShape(Tokens.RadiusMd))
            .background(Tokens.BgSubtle)
            .padding(horizontal = 4.dp, vertical = 12.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        Text(
            text = value,
            color = Tokens.Primary,
            fontSize = 22.sp,
            fontWeight = FontWeight.Bold,
            fontFamily = FontFamily.Serif,
        )
        Text(text = label, color = Tokens.TextSecondary, fontSize = 11.sp)
    }
}

@Composable
private fun DataRow(label: String, value: String, last: Boolean = false) {
    Column(modifier = Modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(vertical = 11.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Text(text = label, color = Tokens.Text, fontSize = 14.sp)
            Text(text = value, color = Tokens.TextSecondary, fontSize = 13.sp)
        }
        if (!last) {
            Box(modifier = Modifier.fillMaxWidth().height(1.dp).background(Tokens.Border))
        }
    }
}

@Composable
private fun HintText(text: String) {
    Text(
        text = text,
        color = Tokens.TextMuted,
        fontSize = 12.sp,
        textAlign = TextAlign.Center,
        modifier = Modifier.fillMaxWidth().padding(top = 10.dp),
    )
}
