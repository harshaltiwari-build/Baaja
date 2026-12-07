/**
 * Metrolist Project (C) 2026
 * Licensed under GPL-3.0 | See git history for contributors
 */

package com.metrolist.music.playback

import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import java.util.concurrent.TimeUnit

@RunWith(RobolectricTestRunner::class)
class MusicVideoStoreTest {
    private var clock = 1_000_000L
    private val store = MusicVideoStore(ApplicationProvider.getApplicationContext()) { clock }

    @Test
    fun unknownSongsAreNotRemembered() {
        assertNull(store.recall("unknown"))
    }

    @Test
    fun aFoundVideoIsKeptForAMonth() {
        store.remember("song", "video")
        clock += TimeUnit.DAYS.toMillis(29)
        assertEquals("video", store.recall("song")?.orElse(null))
        clock += TimeUnit.DAYS.toMillis(2)
        assertNull(store.recall("song"))
    }

    @Test
    fun noVideoIsRecheckedAfterAFewDays() {
        store.remember("song", null)
        assertTrue(store.recall("song")?.isEmpty == true)
        clock += TimeUnit.DAYS.toMillis(4)
        assertNull(store.recall("song"))
    }

    @Test
    fun offsetsAreKept() {
        assertNull(store.offset("a>b"))
        store.rememberOffset("a>b", 34_880)
        assertEquals(34_880L, store.offset("a>b"))
    }
}
