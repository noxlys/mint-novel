package com.pageturn.reader.feature.setting

import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import com.pageturn.reader.BuildConfig
import com.pageturn.reader.R
import com.pageturn.reader.app.LocalAppGraph
import com.pageturn.reader.core.query.QueryState
import com.pageturn.reader.designsystem.SystemBarAppearance
import com.pageturn.reader.designsystem.Tokens
import com.pageturn.reader.designsystem.components.ErrorView
import com.pageturn.reader.designsystem.components.NavBar
import com.pageturn.reader.designsystem.components.Skeleton
import com.pageturn.reader.designsystem.components.ToastOverlay
import com.pageturn.reader.designsystem.noRippleClickable

@Composable
fun SettingScreen(
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val graph = LocalAppGraph.current
    val vm: SettingViewModel = viewModel { SettingViewModel(graph) }
    val settingsState by vm.settingsState.collectAsStateWithLifecycle()
    val readerSettings by vm.readerSettings.collectAsStateWithLifecycle()
    val updatePending by vm.updatePending.collectAsStateWithLifecycle()
    val toast by vm.toast.collectAsStateWithLifecycle()
    val context = LocalContext.current
    val appVersion = remember {
        runCatching {
            context.packageManager.getPackageInfo(context.packageName, 0).versionName
        }.getOrNull() ?: ""
    }
    SystemBarAppearance()

    Box(modifier = modifier.fillMaxSize().background(Tokens.BgSubtle)) {
        Column(modifier = Modifier.fillMaxSize()) {
            NavBar(title = "设置", onBack = onBack)
            Column(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .navigationBarsPadding()
                    .verticalScroll(rememberScrollState())
                    .padding(bottom = 28.dp),
            ) {
                SectionLabel("阅读偏好")
                SettingsCard {
                    SettingRowItem(
                        label = "显示译文",
                        desc = "阅读时默认展示句子翻译",
                        showDivider = true,
                    ) {
                        SettingSwitch(
                            checked = readerSettings.showTranslation,
                            enabled = true,
                            onToggle = vm::toggleTranslation,
                        )
                    }
                    SettingRowItem(
                        label = "夜间模式",
                        desc = "阅读器使用深色背景",
                        showDivider = false,
                    ) {
                        SettingSwitch(
                            checked = readerSettings.darkMode,
                            enabled = true,
                            onToggle = vm::toggleDarkMode,
                        )
                    }
                }

                DeviceSync { content ->
                    SectionLabel("设备同步")
                    SettingsCard(content)
                }

                SectionLabel("云端设置")
                when (val state = settingsState) {
                    QueryState.Loading -> Column(modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp)) {
                        Skeleton(rows = 2)
                    }
                    is QueryState.Error -> Column(modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp)) {
                        ErrorView(onRetry = vm::retry)
                    }
                    is QueryState.Success -> {
                        val settings = state.data.orEmpty()
                        if (settings.isEmpty()) {
                            SettingsCard {
                                Text(
                                    text = "暂无云端设置项",
                                    color = Tokens.TextMuted,
                                    fontSize = 13.sp,
                                    textAlign = TextAlign.Center,
                                    modifier = Modifier.fillMaxWidth().padding(vertical = 18.dp),
                                )
                            }
                        } else {
                            SettingsCard {
                                settings.forEachIndexed { index, item ->
                                    SettingRowItem(
                                        label = item.buttonName,
                                        desc = item.settingDetail.takeIf { it.isNotEmpty() },
                                        showDivider = index != settings.lastIndex,
                                    ) {
                                        SettingSwitch(
                                            checked = item.buttonStatus == 1L,
                                            enabled = !updatePending,
                                            onToggle = { vm.updateSetting(item) },
                                        )
                                    }
                                }
                            }
                        }
                    }
                }

                SectionLabel("关于")
                SettingsCard {
                    SettingRowItem(label = "应用版本", desc = null, showDivider = true) {
                        Text(
                            text = if (appVersion.isNotEmpty()) "v$appVersion" else "—",
                            color = Tokens.TextMuted,
                            fontSize = 12.sp,
                        )
                    }
                    SettingRowItem(label = "应用名称", desc = null, showDivider = false) {
                        val label = if (BuildConfig.READER_PREVIEW) R.string.app_name_preview else R.string.app_name
                        Text(text = stringResource(label), color = Tokens.TextMuted, fontSize = 12.sp)
                    }
                }
            }
        }
        ToastOverlay(message = toast)
    }
}

@Composable
private fun SectionLabel(text: String) {
    Text(
        text = text,
        color = Tokens.TextSecondary,
        fontSize = 13.sp,
        fontWeight = FontWeight.Medium,
        modifier = Modifier.padding(start = 16.dp, end = 12.dp, top = 14.dp, bottom = 8.dp),
    )
}

@Composable
private fun SettingsCard(content: @Composable () -> Unit) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 12.dp)
            .shadow(
                elevation = 4.dp,
                shape = RoundedCornerShape(Tokens.RadiusLg),
                ambientColor = Color.Black.copy(alpha = 0.05f),
                spotColor = Color.Black.copy(alpha = 0.05f),
            )
            .clip(RoundedCornerShape(Tokens.RadiusLg))
            .background(Tokens.Bg)
            .padding(horizontal = 14.dp, vertical = 4.dp),
    ) {
        content()
    }
}

@Composable
private fun SettingRowItem(
    label: String,
    desc: String?,
    showDivider: Boolean,
    trailing: @Composable () -> Unit,
) {
    Column(modifier = Modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(vertical = 13.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(text = label, color = Tokens.Text, fontSize = 15.sp)
                if (!desc.isNullOrEmpty()) {
                    Spacer(modifier = Modifier.height(2.dp))
                    Text(text = desc, color = Tokens.TextMuted, fontSize = 12.sp)
                }
            }
            trailing()
        }
        if (showDivider) {
            Box(modifier = Modifier.fillMaxWidth().height(1.dp).background(Tokens.Border))
        }
    }
}

@Composable
private fun SettingSwitch(checked: Boolean, enabled: Boolean, onToggle: () -> Unit) {
    val offset by animateDpAsState(
        targetValue = if (checked) 18.dp else 0.dp,
        animationSpec = tween(durationMillis = 200),
        label = "setting-switch",
    )
    Box(
        modifier = Modifier
            .size(44.dp, 26.dp)
            .clip(RoundedCornerShape(13.dp))
            .background(if (checked) Tokens.Primary else Color(0xFFD9DDE2))
            .noRippleClickable(enabled = enabled, onClick = onToggle),
    ) {
        Box(
            modifier = Modifier
                .offset(x = 3.dp + offset, y = 3.dp)
                .size(20.dp)
                .clip(CircleShape)
                .background(Color.White),
        )
    }
}
