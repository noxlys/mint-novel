package com.pageturn.reader.feature.setting

import android.content.Intent
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.pageturn.reader.app.LocalAppGraph
import com.pageturn.reader.app.MainActivity
import com.pageturn.reader.core.network.ApiException
import com.pageturn.reader.designsystem.Tokens
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

private enum class SyncPanel { Show, Enter, Revoke }

@Composable
internal fun DeviceSync(card: @Composable (@Composable () -> Unit) -> Unit) {
    val graph = LocalAppGraph.current
    val api = graph.userApi
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var devices by remember { mutableStateOf<Int?>(null) }
    var panel by remember { mutableStateOf<SyncPanel?>(null) }
    var code by remember { mutableStateOf("") }
    var input by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }

    fun perform(block: suspend () -> Unit) {
        if (busy) return
        busy = true
        error = ""
        scope.launch {
            try {
                block()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                error = (e as? ApiException)?.message ?: "同步失败，请重试"
            } finally {
                busy = false
            }
        }
    }

    fun close() {
        if (busy) return
        code = ""
        input = ""
        error = ""
        panel = null
    }

    LaunchedEffect(panel) {
        if (panel == null) {
            try {
                devices = api.connectedDevices()
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                error = "暂时无法获取设备信息"
            }
        } else if (panel == SyncPanel.Show) {
            delay(300_000)
            close()
        }
    }
    if (devices == null && error.isEmpty()) return
    card {
        Column(Modifier.fillMaxWidth().padding(top = 12.dp, bottom = 4.dp)) {
            val count = devices
            if (count != null) {
                Text(if (count == 1) "仅此设备" else "已连接 $count 台设备", fontSize = 15.sp, color = Tokens.Text)
                Text("旧设备生成配对码，在空白设备输入，书架、笔记和进度将同步。", color = Tokens.TextMuted,
                    fontSize = 12.sp, modifier = Modifier.padding(top = 5.dp))
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    TextButton(enabled = !busy, onClick = {
                        perform {
                            code = api.issuePairingCode()
                            panel = SyncPanel.Show
                        }
                    }) { Text("生成配对码", color = Tokens.Primary) }
                    TextButton(enabled = !busy, onClick = {
                        error = ""
                        panel = SyncPanel.Enter
                    }) { Text("输入配对码", color = Tokens.Primary) }
                }
                if (count > 1) {
                    TextButton(enabled = !busy, onClick = { panel = SyncPanel.Revoke }) {
                        Text("解除其他设备同步", color = Tokens.TextSecondary)
                    }
                }
            } else {
                TextButton(enabled = !busy, onClick = { perform { devices = api.connectedDevices() } }) {
                    Text("重新获取设备信息", color = Tokens.Primary)
                }
            }
            if (panel == null && error.isNotEmpty()) Text(error, fontSize = 13.sp, color = Tokens.TextSecondary)
        }
    }

    val visible = panel ?: return
    AlertDialog(
        onDismissRequest = ::close,
        title = { Text(when (visible) {
            SyncPanel.Show -> "本机配对码"
            SyncPanel.Enter -> "连接已有设备"
            SyncPanel.Revoke -> "解除其他设备同步？"
        }) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                when (visible) {
                    SyncPanel.Show -> {
                        SelectionContainer {
                            Text(code.chunked(4).joinToString(" "), fontFamily = FontFamily.Monospace, fontSize = 18.sp)
                        }
                        Text("5 分钟内有效，只能使用一次。请勿向他人透露，持码人可以读写你的阅读数据。")
                    }
                    SyncPanel.Enter -> {
                        Text("从旧设备的设置页获取配对码。已有数据的设备不能接收配对。")
                        OutlinedTextField(
                            value = input,
                            onValueChange = { raw -> input = raw.uppercase().filter { it in "0123456789ABCDEF" }.take(16) },
                            label = { Text("16 位配对码") }, singleLine = true, enabled = !busy,
                            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Characters),
                        )
                    }
                    SyncPanel.Revoke -> Text("本机保留全部记录。其他设备不能再访问这些记录，未使用的配对码也会失效。")
                }
                if (error.isNotEmpty()) Text(error, fontSize = 13.sp, color = Tokens.TextSecondary)
            }
        },
        dismissButton = {
            if (visible != SyncPanel.Show) TextButton(onClick = ::close, enabled = !busy) { Text("取消") }
        },
        confirmButton = {
            TextButton(
                enabled = !busy && (visible != SyncPanel.Enter || input.length == 16),
                onClick = {
                    when (visible) {
                        SyncPanel.Show -> close()
                        SyncPanel.Enter -> perform {
                            api.acceptPairingCode(input)
                            context.startActivity(Intent(context, MainActivity::class.java).apply {
                                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK
                                putExtra("start_hash", "/setting")
                            })
                        }
                        SyncPanel.Revoke -> perform {
                            api.revokeOtherDevices()
                            devices = 1
                            panel = null
                        }
                    }
                },
            ) {
                Text(when (visible) {
                    SyncPanel.Show -> "完成"
                    SyncPanel.Enter -> "连接"
                    SyncPanel.Revoke -> "确认解除"
                })
            }
        },
    )
}
