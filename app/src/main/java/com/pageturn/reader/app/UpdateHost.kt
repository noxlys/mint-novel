package com.pageturn.reader.app

import androidx.compose.foundation.Image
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
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.pageturn.reader.R
import com.pageturn.reader.core.update.UpdateManager
import com.pageturn.reader.designsystem.DesignDensity
import com.pageturn.reader.designsystem.Tokens
import com.pageturn.reader.designsystem.components.ToastOverlay
import com.pageturn.reader.designsystem.noRippleClickable

@Composable
fun UpdateHost(updateManager: UpdateManager) {
    val state by updateManager.state.collectAsStateWithLifecycle()
    val toast by updateManager.toast.collectAsStateWithLifecycle()
    when (val current = state) {
        is UpdateManager.State.Prompt -> UpdatePromptDialog(
            prompt = current,
            onLater = updateManager::dismissPrompt,
            onUpdate = updateManager::startUpdate,
        )
        is UpdateManager.State.Downloading -> UpdateProgressDialog(current)
        else -> Unit
    }
    ToastOverlay(message = toast)
}

@Composable
private fun UpdatePromptDialog(
    prompt: UpdateManager.State.Prompt,
    onLater: () -> Unit,
    onUpdate: () -> Unit,
) {
    Dialog(
        onDismissRequest = onLater,
        properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false),
    ) {
        DesignDensity {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(Color.Black.copy(alpha = 0.55f))
                .noRippleClickable(onClick = onLater),
            contentAlignment = Alignment.Center,
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth(0.88f)
                    .clip(RoundedCornerShape(20.dp))
                    .background(Tokens.Bg)
                    .noRippleClickable { }
                    .padding(bottom = 20.dp),
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(topStart = 20.dp, topEnd = 20.dp))
                        .background(Brush.verticalGradient(listOf(Tokens.PrimarySoft, Tokens.Bg)))
                        .padding(start = 24.dp, end = 24.dp, top = 24.dp, bottom = 16.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    Box(
                        modifier = Modifier
                            .size(64.dp)
                            .clip(RoundedCornerShape(16.dp))
                            .background(Color.White)
                            .padding(4.dp),
                    ) {
                        Image(
                            painter = painterResource(R.mipmap.ic_launcher),
                            contentDescription = "彗星英语",
                            modifier = Modifier.fillMaxSize(),
                        )
                    }
                    Spacer(modifier = Modifier.height(14.dp))
                    Text(
                        text = "发现新版本",
                        color = Color(0xFF333333),
                        fontSize = 19.sp,
                        fontWeight = FontWeight.Bold,
                    )
                    Spacer(modifier = Modifier.height(8.dp))
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(999.dp))
                            .background(Tokens.PrimarySoft)
                            .padding(horizontal = 12.dp, vertical = 4.dp),
                    ) {
                        Text(
                            text = "新版本 v${prompt.versionName}",
                            color = Color(0xFF00A69D),
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Bold,
                        )
                    }
                    if (prompt.currentVersionName.isNotEmpty()) {
                        Spacer(modifier = Modifier.height(6.dp))
                        Text(
                            text = "当前版本 v${prompt.currentVersionName}",
                            color = Color(0xFF999999),
                            fontSize = 12.sp,
                        )
                    }
                }
                Column(modifier = Modifier.fillMaxWidth().padding(start = 24.dp, end = 24.dp, top = 16.dp)) {
                    Text(
                        text = "更新内容",
                        color = Color(0xFF333333),
                        fontSize = 14.sp,
                        fontWeight = FontWeight.Bold,
                    )
                    Spacer(modifier = Modifier.height(10.dp))
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(max = 150.dp)
                            .clip(RoundedCornerShape(10.dp))
                            .background(Tokens.BgSubtle)
                            .verticalScroll(rememberScrollState())
                            .padding(14.dp),
                    ) {
                        Text(
                            text = prompt.notes.ifBlank { "发现新版本，是否立即更新？" },
                            color = Color(0xFF595959),
                            fontSize = 14.sp,
                            lineHeight = 22.sp,
                        )
                    }
                    Spacer(modifier = Modifier.height(20.dp))
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .height(46.dp)
                                .clip(RoundedCornerShape(23.dp))
                                .background(Color(0xFFF2F3F5))
                                .noRippleClickable(onClick = onLater),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(text = "稍后再说", color = Color(0xFF666666), fontSize = 15.sp)
                        }
                        Box(
                            modifier = Modifier
                                .weight(1.4f)
                                .height(46.dp)
                                .clip(RoundedCornerShape(23.dp))
                                .background(Tokens.Primary)
                                .noRippleClickable(onClick = onUpdate),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(
                                text = "立即更新",
                                color = Color.White,
                                fontSize = 15.sp,
                                fontWeight = FontWeight.Bold,
                            )
                        }
                    }
                }
            }
        }
        }
    }
}

@Composable
private fun UpdateProgressDialog(state: UpdateManager.State.Downloading) {
    Dialog(
        onDismissRequest = {},
        properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false),
    ) {
        DesignDensity {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(Color.Black.copy(alpha = 0.55f)),
            contentAlignment = Alignment.Center,
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth(0.82f)
                    .clip(RoundedCornerShape(20.dp))
                    .background(Tokens.Bg)
                    .padding(24.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Box(
                    modifier = Modifier
                        .size(52.dp)
                        .clip(RoundedCornerShape(13.dp))
                        .background(Color.White)
                        .padding(3.dp),
                ) {
                    Image(
                        painter = painterResource(R.mipmap.ic_launcher),
                        contentDescription = "彗星英语",
                        modifier = Modifier.fillMaxSize(),
                    )
                }
                Spacer(modifier = Modifier.height(12.dp))
                Text(
                    text = "正在下载更新",
                    color = Color(0xFF333333),
                    fontSize = 17.sp,
                    fontWeight = FontWeight.Bold,
                )
                Spacer(modifier = Modifier.height(8.dp))
                Box(
                    modifier = Modifier
                        .clip(RoundedCornerShape(999.dp))
                        .background(Tokens.PrimarySoft)
                        .padding(horizontal = 12.dp, vertical = 4.dp),
                ) {
                    Text(
                        text = if (state.versionName.isNotEmpty()) "v${state.versionName}" else "彗星英语",
                        color = Color(0xFF00A69D),
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Bold,
                    )
                }
                Spacer(modifier = Modifier.height(20.dp))
                LinearProgressIndicator(
                    progress = { state.percent / 100f },
                    modifier = Modifier.fillMaxWidth().height(8.dp).clip(RoundedCornerShape(4.dp)),
                    color = Tokens.Primary,
                    trackColor = Color(0xFFE5E7EB),
                )
                Spacer(modifier = Modifier.height(10.dp))
                Text(
                    text = "${state.percent}%",
                    color = Tokens.Primary,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.Bold,
                )
                Spacer(modifier = Modifier.height(4.dp))
                Text(
                    text = when {
                        state.total > 0 -> "${UpdateManager.formatBytes(state.downloaded)} / ${UpdateManager.formatBytes(state.total)}"
                        state.downloaded > 0 -> "已下载 ${UpdateManager.formatBytes(state.downloaded)}"
                        else -> "正在连接服务器..."
                    },
                    color = Color(0xFF999999),
                    fontSize = 12.sp,
                    textAlign = TextAlign.Center,
                )
            }
        }
        }
    }
}
