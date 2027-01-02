/**
 * Metrolist Project (C) 2026
 * Licensed under GPL-3.0 | See git history for contributors
 */

package com.metrolist.music.tv

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.gestures.BringIntoViewSpec
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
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

    fun claims(itemKey: String): Boolean = !settled && (anyItem || key == itemKey)

    fun giveUpOnRemembered() {
        anyItem = true
    }

    companion object {
        val Saver = Saver<TvFocusMemory, String>(save = { it.key.orEmpty() }, restore = { TvFocusMemory(it.ifEmpty { null }) })
    }
}

internal val LocalTvFocus = staticCompositionLocalOf { TvFocusMemory().apply { settled = true } }

@Composable
internal fun rememberTvFocusMemory(): TvFocusMemory = rememberSaveable(saver = TvFocusMemory.Saver) { TvFocusMemory() }

/** Makes an item take part in the page's [TvFocusMemory]. [key] must be unique on the page. */
internal fun Modifier.tvRemembersFocus(key: String): Modifier =
    composed {
        val memory = LocalTvFocus.current
        val requester = remember { FocusRequester() }
        LaunchedEffect(key, memory, memory.anyItem) {
            if (!memory.claims(key)) return@LaunchedEffect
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
            if (it.hasFocus) {
                memory.key = key
                memory.settled = true
            }
        }
    }

/** Keeps the focused item at a steady place on screen while lists move under it, as TV apps do. */
@OptIn(ExperimentalFoundationApi::class)
internal class TvScrollSpec(
    private val place: Float,
) : BringIntoViewSpec {
    override fun calculateScrollDistance(
        offset: Float,
        size: Float,
        containerSize: Float,
    ): Float {
        // An item too big for its usual place is lined up with the far edge instead of being cut off.
        val target = (containerSize * place).coerceAtMost((containerSize - size).coerceAtLeast(0f))
        return offset - target
    }
}
