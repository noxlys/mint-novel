package com.pageturn.reader.app

import android.content.Intent
import android.graphics.Color
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import com.pageturn.reader.designsystem.DesignDensity
import com.pageturn.reader.designsystem.ReaderTheme
import com.pageturn.reader.designsystem.SystemBarBackdrop

/** Compose 原生入口（桌面入口别名 .ReaderActivity 指向本 Activity）。 */
class MainActivity : ComponentActivity() {
    private val appGraph get() = (application as ReaderApp).graph
    private var startHashState by mutableStateOf<String?>(null)
    private var deepLinkToken by mutableStateOf(0)

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        appGraph.prefs.resolveApiBase(intent.getStringExtra("api_base"))
        val hash = intent.getStringExtra("start_hash")
        if (!hash.isNullOrBlank()) {
            deepLinkToken++
            startHashState = hash
        }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        outState.putInt("deep_link_token", deepLinkToken)
    }

    override fun onResume() {
        super.onResume()
        appGraph.updateManager.onForeground()
    }

    override fun onPause() {
        appGraph.updateManager.onBackground()
        super.onPause()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT),
            navigationBarStyle = SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT),
        )
        val graph = appGraph
        graph.prefs.resolveApiBase(intent?.getStringExtra("api_base"))
        startHashState = intent?.getStringExtra("start_hash")
        if (savedInstanceState != null) {
            deepLinkToken = savedInstanceState.getInt("deep_link_token", 0)
        }
        setContent {
            DesignDensity {
                ReaderTheme {
                    CompositionLocalProvider(LocalAppGraph provides graph) {
                        Box(modifier = Modifier.fillMaxSize()) {
                            ReaderRoot(startHash = startHashState, deepLinkToken = deepLinkToken)
                            SystemBarBackdrop()
                            UpdateHost(updateManager = graph.updateManager)
                        }
                    }
                }
            }
        }
    }
}
