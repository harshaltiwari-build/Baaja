/**
 * Metrolist Project (C) 2026
 * Licensed under GPL-3.0 | See git history for contributors
 */

package com.metrolist.music.tv

import android.content.ComponentName
import android.content.Intent
import android.content.ServiceConnection
import android.os.Bundle
import android.os.IBinder
import androidx.activity.compose.setContent
import androidx.activity.addCallback
import androidx.activity.ComponentActivity
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.core.content.ContextCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.lifecycleScope
import com.metrolist.music.LocalDatabase
import com.metrolist.music.LocalDownloadUtil
import com.metrolist.music.LocalPlayerConnection
import com.metrolist.music.LocalSyncUtils
import com.metrolist.music.constants.DarkModeKey
import com.metrolist.music.constants.PureBlackKey
import com.metrolist.music.db.MusicDatabase
import com.metrolist.music.playback.DownloadUtil
import com.metrolist.music.playback.MusicService
import com.metrolist.music.playback.MusicService.MusicBinder
import com.metrolist.music.playback.PlayerConnection
import com.metrolist.music.ui.screens.settings.DarkMode
import com.metrolist.music.ui.theme.BaajaTheme
import com.metrolist.music.utils.SyncUtils
import com.metrolist.music.utils.rememberEnumPreference
import com.metrolist.music.utils.rememberPreference
import dagger.hilt.android.AndroidEntryPoint
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import timber.log.Timber
import javax.inject.Inject

/** Baaja on a TV: the same player and library as on the phone, with pages made for a remote. */
@AndroidEntryPoint
class TvActivity : ComponentActivity() {
    @Inject lateinit var database: MusicDatabase

    @Inject lateinit var downloadUtil: DownloadUtil

    @Inject lateinit var syncUtils: SyncUtils

    private var connection by mutableStateOf<PlayerConnection?>(null)
    private var bound = false
    private var rebinds = 0

    private val serviceConnection =
        object : ServiceConnection {
            override fun onServiceConnected(
                name: ComponentName?,
                service: IBinder?,
            ) {
                if (service !is MusicBinder) return
                if (!service.service.isPlayerReady.value) {
                    // That service could not make its player and never will, so ask for a fresh one.
                    rebind()
                    return
                }
                rebinds = 0
                connection?.dispose()
                connection = PlayerConnection(this@TvActivity, service, database, lifecycleScope)
            }

            override fun onServiceDisconnected(name: ComponentName?) {
                connection?.dispose()
            }
        }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Pages handle Back first. From Home it leaves Baaja with the music still playing.
        onBackPressedDispatcher.addCallback(this) { moveTaskToBack(true) }
        setContent {
            // The same theme as on the phone and the website. "Automatic" is dark here: a TV has no day and night of its own.
            val theme by rememberEnumPreference(DarkModeKey, DarkMode.AUTO)
            val (black) = rememberPreference(PureBlackKey, false)
            BaajaTheme(darkTheme = theme != DarkMode.OFF, pureBlack = black) {
                CompositionLocalProvider(
                    LocalDatabase provides database,
                    LocalDownloadUtil provides downloadUtil,
                    LocalSyncUtils provides syncUtils,
                    LocalPlayerConnection provides connection,
                ) {
                    TvFitScreen { TvApp(connection) }
                }
            }
        }
    }

    override fun onStart() {
        super.onStart()
        if (!MusicService.isRunning) {
            runCatching { ContextCompat.startForegroundService(this, Intent(this, MusicService::class.java)) }
                .onFailure { Timber.w(it, "TV: the music service could not start yet") }
        }
        bind()
    }

    private fun bind() {
        if (!bound) bound = bindService(Intent(this, MusicService::class.java), serviceConnection, BIND_AUTO_CREATE)
    }

    private fun unbind() {
        if (bound) runCatching { unbindService(serviceConnection) }
        bound = false
    }

    private fun rebind() {
        unbind()
        if (rebinds++ >= MAX_REBINDS) return
        lifecycleScope.launch {
            delay(REBIND_DELAY_MS * rebinds)
            if (lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED)) bind()
        }
    }

    override fun onDestroy() {
        super.onDestroy()
        connection?.dispose()
        unbind()
    }

    private companion object {
        const val MAX_REBINDS = 3
        const val REBIND_DELAY_MS = 500L
    }
}
