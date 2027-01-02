/**
 * Metrolist Project (C) 2026
 * Licensed under GPL-3.0 | See git history for contributors
 */

package com.metrolist.music.tv

import android.content.Context
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import com.metrolist.music.constants.AccountNameKey
import com.metrolist.music.constants.HideExplicitKey
import com.metrolist.music.utils.dataStore
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import timber.log.Timber
import java.io.File

/** Home settles for a while after YouTube answered, so it is written down a little later. */
private const val SETTLED_MS = 6_000L
private const val WAIT_FOR_ALL_MS = 10_000L
private const val KEPT_ROWS = 8
private const val KEPT_CARDS = 12

/** The last Home on this TV, in the cache folder. [owner] keeps one account's page from showing up for another. */
internal object TvKeptHome {
    @Serializable
    internal data class Kept(
        val owner: String,
        val page: TvHomePage,
    )

    private val json = Json { ignoreUnknownKeys = true }

    private fun file(context: Context) = File(context.cacheDir, "tv_home.json")

    private suspend fun owner(context: Context): String = context.dataStore.data.first().let { "${it[AccountNameKey].orEmpty()}|${it[HideExplicitKey] ?: true}" }

    suspend fun read(context: Context): TvHomePage? =
        withContext(Dispatchers.IO) {
            runCatching {
                file(context).takeIf { it.exists() }?.let { json.decodeFromString<Kept>(it.readText()) }?.takeIf { it.owner == owner(context) }?.page
            }.onFailure { Timber.w(it, "TV: the kept Home can't be read") }.getOrNull()
        }

    suspend fun write(
        context: Context,
        page: TvHomePage,
    ) = withContext(Dispatchers.IO) {
        runCatching {
            val small = page.copy(rows = page.rows.take(KEPT_ROWS).map { it.copy(items = it.items.take(KEPT_CARDS)) })
            val next = File(context.cacheDir, "tv_home.new")
            next.writeText(json.encodeToString(Kept(owner(context), small)))
            next.renameTo(file(context))
        }.onFailure { Timber.w(it, "TV: Home can't be kept") }
    }
}

/**
 * Shows the Home of last time until [fresh] is there. It then changes once: everything when the viewer only
 * looked, and only what is new below when they have begun to choose, so no card vanishes under the remote.
 */
internal class TvHomeSwap(
    private val kept: TvHomePage?,
) {
    var usesKept by mutableStateOf(kept != null)
        private set
    private var joined by mutableStateOf(false)
    private var wasTouched = false

    fun touched() {
        wasTouched = true
    }

    fun page(fresh: TvHomePage): TvHomePage =
        when {
            kept == null || !usesKept -> fresh
            joined -> kept.with(fresh)
            else -> kept
        }

    fun freshArrived(memory: TvFocusMemory) {
        if (!usesKept || joined) return
        if (wasTouched) {
            joined = true
        } else {
            memory.restart()
            usesKept = false
        }
    }
}

internal class TvShownHome(
    val page: TvHomePage,
    /** Until the fresh page has taken its place. */
    val old: Boolean,
    val touched: () -> Unit,
)

@Composable
internal fun rememberTvKeptHome(
    fresh: TvHomePage,
    ready: Boolean,
    /** Everything that loads on its own is there too, so nothing would jump in between the rows any more. */
    complete: Boolean,
): TvShownHome {
    val context = LocalContext.current.applicationContext
    val memory = LocalTvFocus.current
    // Coming back to Home finds what was loaded, so the kept page is only for a new start.
    var swap by remember { mutableStateOf(if (ready) TvHomeSwap(null) else null) }
    LaunchedEffect(Unit) { if (swap == null) swap = TvHomeSwap(TvKeptHome.read(context)) }
    LaunchedEffect(swap, ready, complete) {
        if (!ready) return@LaunchedEffect
        if (!complete) delay(WAIT_FOR_ALL_MS)
        swap?.freshArrived(memory)
    }
    LaunchedEffect(fresh, ready) {
        if (!ready || fresh.isEmpty) return@LaunchedEffect
        delay(SETTLED_MS)
        TvKeptHome.write(context, fresh)
    }
    return TvShownHome(swap?.page(fresh) ?: TvHomePage(), swap?.usesKept == true, { swap?.touched() })
}
