package com.pageturn.reader.core.update

import android.content.ClipData
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import com.pageturn.reader.ApkProvider
import com.pageturn.reader.core.network.ApiJson
import com.pageturn.reader.core.network.jsLong
import com.pageturn.reader.core.network.strictString
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.util.Locale

/**
 * 从 ReaderActivity 抽出来的应用内更新：前台时每 30 秒检查一次 /api/app/version，
 * 有新版本用原生 Compose 弹窗提示并下载安装。
 */
class UpdateManager(
    context: Context,
    private val http: OkHttpClient,
    private val apiBase: () -> String,
    private val scope: CoroutineScope,
) {
    sealed interface State {
        data object Idle : State
        data class Prompt(
            val versionCode: Long,
            val versionName: String,
            val notes: String,
            val apkUrl: String,
            val expectedSize: Long,
            val currentVersionName: String,
        ) : State

        data class Downloading(
            val versionName: String,
            val percent: Int,
            val downloaded: Long,
            val total: Long,
        ) : State
    }

    private val appContext = context.applicationContext
    private val _state = MutableStateFlow<State>(State.Idle)
    val state: StateFlow<State> = _state.asStateFlow()

    private val _toast = MutableStateFlow("")
    val toast: StateFlow<String> = _toast.asStateFlow()

    private var checkJob: Job? = null
    private var downloadJob: Job? = null
    private var toastJob: Job? = null
    private var lastUpdateCheck = 0L
    private var dismissedVersionCode = 0L
    private var promptedVersionCode = 0L
    private var updateDownloading = false
    private var pendingApk: File? = null

    fun onForeground() {
        if (pendingApk != null && canInstallPackages()) {
            val apk = pendingApk
            pendingApk = null
            doInstallApk(apk!!)
            return
        }
        startCheckLoop()
    }

    fun onBackground() {
        checkJob?.cancel()
        checkJob = null
    }

    private fun startCheckLoop() {
        checkJob?.cancel()
        checkJob = scope.launch {
            delay(1000L)
            while (isActive) {
                maybeCheckForUpdate()
                delay(30_000L)
            }
        }
    }

    private suspend fun maybeCheckForUpdate() {
        if (_state.value !is State.Idle || updateDownloading) return
        val now = System.currentTimeMillis()
        if (now - lastUpdateCheck < 5000L) return
        lastUpdateCheck = now

        val base = apiBase().trimEnd('/')
        val raw = withContext(Dispatchers.IO) {
            runCatching {
                val request = Request.Builder().url("$base/api/app/version").get().build()
                http.newCall(request).execute().use { response ->
                    if (!response.isSuccessful) return@use null
                    response.body.string()
                }
            }.getOrNull()
        } ?: return

        val root = runCatching { ApiJson.parseToJsonElement(raw).jsonObject }.getOrNull() ?: return
        val data = root["data"] as? JsonObject ?: return
        val remoteCode = data["versionCode"].jsLong()
        val remoteName = data["versionName"].strictString()
        val notes = data["notes"].strictString()
        val apkUrl = data["apkUrl"].strictString("/apk")
        val expectedSize = data["size"].jsLong()

        val info = runCatching {
            appContext.packageManager.getPackageInfo(appContext.packageName, 0)
        }.getOrNull() ?: return
        val currentCode = if (Build.VERSION.SDK_INT >= 28) info.longVersionCode else info.versionCode.toLong()
        val currentName = info.versionName ?: ""
        if (remoteCode > currentCode && remoteCode != dismissedVersionCode && remoteCode != promptedVersionCode) {
            promptedVersionCode = remoteCode
            _state.value = State.Prompt(
                versionCode = remoteCode,
                versionName = remoteName,
                notes = notes,
                apkUrl = apkUrl,
                expectedSize = expectedSize,
                currentVersionName = currentName,
            )
        }
    }

    fun dismissPrompt() {
        val prompt = _state.value as? State.Prompt ?: return
        dismissedVersionCode = prompt.versionCode
        promptedVersionCode = prompt.versionCode
        _state.value = State.Idle
    }

    fun startUpdate() {
        val prompt = _state.value as? State.Prompt ?: return
        promptedVersionCode = prompt.versionCode
        updateDownloading = true
        _state.value = State.Downloading(
            versionName = prompt.versionName,
            percent = 0,
            downloaded = 0L,
            total = prompt.expectedSize,
        )
        downloadJob?.cancel()
        downloadJob = scope.launch { download(prompt) }
    }

    private suspend fun download(prompt: State.Prompt) {
        try {
            val apkFile = withContext(Dispatchers.IO) { downloadApk(prompt) }
            updateDownloading = false
            _state.value = State.Idle
            installApk(apkFile)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            updateDownloading = false
            promptedVersionCode = 0L
            _state.value = State.Idle
            showToast("更新下载失败：${e.message}")
        }
    }

    private fun downloadApk(prompt: State.Prompt): File {
        var fullUrl = prompt.apkUrl
        if (!fullUrl.startsWith("http://") && !fullUrl.startsWith("https://")) {
            val base = apiBase().trimEnd('/')
            fullUrl = base + if (fullUrl.startsWith("/")) fullUrl else "/$fullUrl"
        }
        val request = Request.Builder().url(fullUrl).get().build()
        http.newCall(request).execute().use { response ->
            if (!response.isSuccessful) throw IOException("HTTP ${response.code}")
            var total = response.body.contentLength()
            if (total <= 0 && prompt.expectedSize > 0) total = prompt.expectedSize
            val dir = File(appContext.cacheDir, "update")
            if (!dir.exists()) dir.mkdirs()
            val apkFile = File(dir, "update.apk")
            val input = response.body.byteStream()
            FileOutputStream(apkFile).use { output ->
                val buffer = ByteArray(8192)
                var read = 0L
                var lastTick = 0L
                while (true) {
                    val n = input.read(buffer)
                    if (n == -1) break
                    output.write(buffer, 0, n)
                    read += n
                    val now = System.currentTimeMillis()
                    if (now - lastTick > 200 || (total > 0 && read >= total)) {
                        lastTick = now
                        val percent = if (total > 0) minOf(100L, read * 100 / total).toInt() else 0
                        _state.value = State.Downloading(prompt.versionName, percent, read, total)
                    }
                }
                output.flush()
            }
            input.close()
            if (prompt.expectedSize > 0 && apkFile.length() != prompt.expectedSize) {
                throw IOException("文件大小不一致")
            }
            return apkFile
        }
    }

    private fun canInstallPackages(): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            appContext.packageManager.canRequestPackageInstalls()
        } else {
            true
        }
    }

    private fun installApk(apkFile: File) {
        if (!canInstallPackages()) {
            pendingApk = apkFile
            try {
                val intent = Intent(
                    Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:${appContext.packageName}"),
                ).apply { addFlags(Intent.FLAG_ACTIVITY_NEW_TASK) }
                appContext.startActivity(intent)
                showToast("请允许安装未知应用，返回后将自动安装")
            } catch (_: Exception) {
                showToast("请到系统设置中允许安装未知应用")
            }
            return
        }
        doInstallApk(apkFile)
    }

    private fun doInstallApk(apkFile: File) {
        try {
            val uri = ApkProvider.uriFor(apkFile)
            val intent = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(uri, "application/vnd.android.package-archive")
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
                clipData = ClipData.newRawUri("apk", uri)
            }
            appContext.startActivity(intent)
        } catch (e: Exception) {
            showToast("无法启动安装器：${e.message}")
        }
    }

    private fun showToast(text: String) {
        _toast.value = text
        toastJob?.cancel()
        toastJob = scope.launch {
            delay(2600L)
            _toast.value = ""
        }
    }

    companion object {
        fun formatBytes(bytes: Long): String {
            if (bytes <= 0) return "0 MB"
            val mb = bytes / 1048576.0
            return if (mb >= 1.0) {
                String.format(Locale.US, "%.1f MB", mb)
            } else {
                String.format(Locale.US, "%.0f KB", bytes / 1024.0)
            }
        }
    }
}
