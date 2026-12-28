package com.pageturn.reader.app

import android.app.Application
import android.content.Context
import android.content.Intent
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.ProcessLifecycleOwner
import coil3.ImageLoader
import coil3.PlatformContext
import coil3.SingletonImageLoader
import coil3.svg.SvgDecoder
import com.pageturn.reader.BuildConfig
import com.pageturn.reader.WebShellActivity
import com.pageturn.reader.core.network.ApiClient
import com.pageturn.reader.core.network.ReaderSessions
import com.pageturn.reader.core.prefs.AppPrefs
import com.pageturn.reader.core.prefs.LocalStoryProgressStore
import com.pageturn.reader.core.prefs.ReaderSettingsStore
import com.pageturn.reader.core.query.QueryCache
import com.pageturn.reader.core.update.UpdateManager
import com.pageturn.reader.data.BookApi
import com.pageturn.reader.data.HomeApi
import com.pageturn.reader.data.ReaderApi
import com.pageturn.reader.data.ShelfApi
import com.pageturn.reader.data.StoryApi
import com.pageturn.reader.data.UserApi
import com.pageturn.reader.data.WordsApi
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancelChildren
import okhttp3.OkHttpClient

/** 手写依赖图（不引入 DI 框架）。 */
class AppGraph(context: Context) {
    val appContext: Context = context.applicationContext
    val prefs = AppPrefs(appContext)
    val okHttpClient: OkHttpClient = OkHttpClient.Builder().build()
    val readerSessions = ReaderSessions(appContext.noBackupFilesDir, okHttpClient, BuildConfig.DEBUG, ::clearReaderData)
    val apiClient = ApiClient(
        http = okHttpClient,
        apiBase = { prefs.apiBase() },
        debugBuild = BuildConfig.DEBUG,
        sessions = readerSessions,
    )
    private val cacheScope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)

    /** 写操作（请求 + 缓存失效）使用的应用级作用域：不随页面离开/ViewModel 清理而取消。 */
    val mutationScope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    val queryCache = QueryCache(cacheScope)
    val storyProgressStore = LocalStoryProgressStore(appContext) { readerSessions.scope(prefs.apiBase()) }
    // 延迟到第一次进入阅读器/设置页时再同步读 DataStore，避免 Application.onCreate（含 ApkProvider 进程）阻塞
    val readerSettingsStore: ReaderSettingsStore by lazy(LazyThreadSafetyMode.NONE) {
        ReaderSettingsStore(appContext, cacheScope)
    }
    val updateManager = UpdateManager(
        context = appContext,
        http = okHttpClient,
        apiBase = { prefs.apiBase() },
        scope = cacheScope,
    )

    val userApi = UserApi(apiClient)
    val homeApi = HomeApi(apiClient)
    val bookApi = BookApi(apiClient)
    val shelfApi = ShelfApi(apiClient)
    val storyApi = StoryApi(apiClient)
    val readerApi = ReaderApi(apiClient)
    val wordsApi = WordsApi(apiClient)

    private fun clearReaderData() {
        mutationScope.coroutineContext.cancelChildren()
        queryCache.invalidate(emptyList(), discardData = true)
    }

    fun resolveApiBase(intentApiBase: String?): String {
        val previous = prefs.apiBase()
        val resolved = prefs.resolveApiBase(intentApiBase)
        if (resolved != previous) clearReaderData()
        return resolved
    }

    /** 过渡期兜底：原生尚未实现的页面交给 v2 网页版（force_web 不改变用户的版本开关）。 */
    fun openWeb(context: Context, path: String) {
        val intent = Intent(context, WebShellActivity::class.java).apply {
            putExtra("force_web", true)
            putExtra("api_base", prefs.apiBase())
            putExtra("start_hash", path)
        }
        context.startActivity(intent)
    }
}

class ReaderApp : Application(), SingletonImageLoader.Factory {
    lateinit var graph: AppGraph
        private set

    override fun onCreate() {
        super.onCreate()
        graph = AppGraph(this)
        ProcessLifecycleOwner.get().lifecycle.addObserver(object : DefaultLifecycleObserver {
            override fun onStart(owner: LifecycleOwner) {
                graph.queryCache.onAppForeground()
            }
        })
    }

    override fun newImageLoader(context: PlatformContext): ImageLoader {
        return ImageLoader.Builder(context)
            .components { add(SvgDecoder.Factory()) }
            .build()
    }
}

val LocalAppGraph = staticCompositionLocalOf<AppGraph> { error("AppGraph 未提供") }
