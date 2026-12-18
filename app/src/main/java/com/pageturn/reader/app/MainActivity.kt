package com.pageturn.reader.app

import android.graphics.Color
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.runtime.CompositionLocalProvider
import com.pageturn.reader.designsystem.DesignDensity
import com.pageturn.reader.designsystem.ReaderTheme

/** Compose 原生入口。通过 ReaderActivity 的 `--es ui native` 开关进入。 */
class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT),
            navigationBarStyle = SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT),
        )
        val graph = (application as ReaderApp).graph
        graph.prefs.resolveApiBase(intent?.getStringExtra("api_base"))
        val startHash = intent?.getStringExtra("start_hash")
        setContent {
            DesignDensity {
                ReaderTheme {
                    CompositionLocalProvider(LocalAppGraph provides graph) {
                        ReaderRoot(startHash = startHash)
                    }
                }
            }
        }
    }
}
