package com.pageturn.reader.app

import android.graphics.Color
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import com.pageturn.reader.designsystem.DesignDensity
import com.pageturn.reader.designsystem.ReaderTheme
import com.pageturn.reader.designsystem.SystemBarBackdrop

/** Compose 原生入口。通过 ReaderActivity 的 `--es ui native` 开关进入。 */
class MainActivity : ComponentActivity() {
    private val appGraph get() = (application as ReaderApp).graph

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
        val startHash = intent?.getStringExtra("start_hash")
        setContent {
            DesignDensity {
                ReaderTheme {
                    CompositionLocalProvider(LocalAppGraph provides graph) {
                        Box(modifier = Modifier.fillMaxSize()) {
                            ReaderRoot(startHash = startHash)
                            SystemBarBackdrop()
                            UpdateHost(updateManager = graph.updateManager)
                        }
                    }
                }
            }
        }
    }
}
