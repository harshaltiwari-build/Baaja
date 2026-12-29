package com.metrolist.music.viewmodels

import com.metrolist.innertube.models.SongItem
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class HomeSpeedDialTest {
    @Test
    fun `home recommendations fill sparse speed dial without replacing pinned items`() {
        val pinned = song("pinned")
        val home = song("home")

        val result =
            buildSpeedDialItems(
                pinned = listOf(pinned),
                keepListening = emptyList(),
                quickPicks = emptyList(),
                home = listOf(pinned.copy(title = "duplicate"), home),
                seed = 1,
            )

        assertEquals(listOf(pinned, home), result)
    }

    @Test
    fun `the first page brings other songs of the listener each time, after the pinned ones`() {
        val pinned = song("pinned")
        val own = (1..45).map { song("own$it") }
        val firstPages =
            (1..100).map { seed ->
                buildSpeedDialItems(
                    pinned = listOf(pinned),
                    youTubeSpeedDial = own.take(9),
                    keepListening = own.drop(9).take(16),
                    quickPicks = own.drop(25),
                    home = listOf(song("home")),
                    seed = seed,
                ).take(7).map { it.id }
            }

        assertTrue(firstPages.all { it.first() == "pinned" && "home" !in it })
        assertEquals("all of them get a turn", own.map { it.id }.toSet(), firstPages.flatten().toSet() - "pinned")
        assertTrue("two in a row share few songs", firstPages.zipWithNext { a, b -> a.intersect(b.toSet()).size - 1 }.average() < 1.5)
    }

    private fun song(id: String) =
        SongItem(
            id = id,
            title = id,
            artists = emptyList(),
            thumbnail = "",
        )
}
