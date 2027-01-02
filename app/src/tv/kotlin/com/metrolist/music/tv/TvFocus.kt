/**
 * Metrolist Project (C) 2026
 * Licensed under GPL-3.0 | See git history for contributors
 */

package com.metrolist.music.tv

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.gestures.BringIntoViewSpec
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.Saver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged

/**
 * Where the remote was on a page. A page that opens puts the focus on its first item; one that is come back
 * to puts it on the item that was left. It happens once per visit, so content that loads later never pulls
 * the focus away from where the viewer has moved it.
 */
internal class TvFocusMemory(
    var key: String? = null,
) {
    var settled = false

    /** The remembered item is no longer on the page, so the first one there takes its place. */
    var anyItem by mutableStateOf(key == null)
        private set

    /** Changes when the items have to claim the focus anew. */
    var round by mutableIntStateOf(0)
        private set

    private var away = false

    /** The viewer is using the panels around the page. */
    fun leave() {
        settled = true
        away = true
    }

    fun arrive(itemKey: String) {
        key = itemKey
        settled = true
        away = false
    }

    fun claims(itemKey: String): Boolean = !settled && (anyItem || key == itemKey)

    fun giveUpOnRemembered() {
        anyItem = true
    }

    /** What had the focus is about to be replaced, so the first item of what comes next takes it. */
    fun restart() {
        if (away) return
        round++
        key = null
        settled = false
        anyItem = true
    }

    companion object {
        val Saver = Saver<TvFocusMemory, String>(save = { it.key.orEmpty() }, restore = { TvFocusMemory(it.ifEmpty { null }) })
    }
}

internal val LocalTvFocus = staticCompositionLocalOf { TvFocusMemory().apply { settled = true } }

@Composable
internal fun rememberTvFocusMemory(): TvFocusMemory = rememberSaveable(saver = TvFocusMemory.Saver) { TvFocusMemory() }

/**
 * Makes an item take part in the page's [TvFocusMemory]. [key] must be unique on the page. With [first] false it
 * only gets the focus back after it had it, and never when the page is new.
 */
internal fun Modifier.tvRemembersFocus(
    key: String,
    first: Boolean = true,
): Modifier =
    composed {
        val memory = LocalTvFocus.current
        val requester = remember { FocusRequester() }
        LaunchedEffect(key, memory, memory.anyItem, memory.round) {
            if (!memory.claims(key) || !first && memory.key != key) return@LaunchedEffect
            // Focus can't go to something without a place on the screen yet, so wait for it to be laid out.
            repeat(5) {
                withFrameNanos {}
                if (!memory.claims(key)) return@LaunchedEffect
                if (runCatching { requester.requestFocus() }.getOrDefault(false)) {
                    memory.settled = true
                    return@LaunchedEffect
                }
            }
        }
        focusRequester(requester).onFocusChanged {
            if (it.hasFocus) memory.arrive(key)
        }
    }

@Composable
internal fun rememberTvScrollSpec(
    list: LazyListState,
    place: Float,
): TvScrollSpec = remember(list) { TvScrollSpec(place) { list.firstVisibleItemIndex == 0 && list.firstVisibleItemScrollOffset == 0 } }

/** Keeps the focused item at a steady place on screen while lists move under it, as TV apps do. */
@OptIn(ExperimentalFoundationApi::class)
internal class TvScrollSpec(
    private val place: Float,
    private val atStart: () -> Boolean = { false },
) : BringIntoViewSpec {
    override fun calculateScrollDistance(
        offset: Float,
        size: Float,
        containerSize: Float,
    ): Float {
        // The top of a page stays in view for as long as what is chosen is well in view too.
        if (offset >= 0 && offset + size <= containerSize * 0.8f && atStart()) return 0f
        // An item too big for its usual place is lined up with the far edge instead of being cut off.
        val target = (containerSize * place).coerceAtMost((containerSize - size).coerceAtLeast(0f))
        return offset - target
    }
}
