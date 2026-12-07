package com.metrolist.music.playback

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class YouTubeBlockGuardTest {
    private var now = 1_000_000L
    private val guard = YouTubeBlockGuard(clock = { now })

    @Test
    fun lookupsAreSpacedApart() {
        assertEquals(0L, guard.reserveLookup())
        assertEquals(1_500L, guard.reserveLookup())
        assertEquals(3_000L, guard.reserveLookup())
        now += 10_000
        assertEquals(0L, guard.reserveLookup())
    }

    @Test
    fun threeRefusalsInARowHoldBackAndHandBackThoseSongs() {
        assertNull(guard.onRefused("a"))
        assertNull(guard.onRefused("b"))
        val trip = guard.onRefused("c")!!
        assertEquals(15 * 60_000L, trip.backoffMs)
        assertEquals(setOf("a", "b", "c"), trip.songIds)
    }

    @Test
    fun aSuccessInBetweenStartsTheCountAgain() {
        guard.onRefused("a")
        guard.onRefused("b")
        guard.onSucceeded()
        assertNull(guard.onRefused("c"))
        assertNull(guard.onRefused("d"))
    }

    @Test
    fun holdBackDoublesUpToTwoHoursAndResetsAfterASuccess() {
        val waits = (1..6).map { round -> List(3) { guard.onRefused("$round-$it") }.last()!!.backoffMs / 60_000 }
        assertEquals(listOf(15L, 30L, 60L, 120L, 120L, 120L), waits)
        guard.onSucceeded()
        guard.onRefused("x")
        guard.onRefused("y")
        assertEquals(15 * 60_000L, guard.onRefused("z")!!.backoffMs)
    }
}
