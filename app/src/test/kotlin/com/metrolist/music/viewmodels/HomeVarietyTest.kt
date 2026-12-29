package com.metrolist.music.viewmodels

import com.metrolist.innertube.models.PodcastItem
import com.metrolist.innertube.models.SongItem
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.random.Random

class HomeVarietyTest {
    private val songs = (1..40).map { song("song$it") }

    @Test
    fun `each start of the app shows other songs first`() {
        val firsts = (1..50).map { seed -> songs.mixed(seed) { it.id }.take(7).map { it.id } }
        assertEquals("no two starts alike", 50, firsts.toSet().size)
        assertEquals("every song gets its turn", 40, firsts.flatten().toSet().size)
    }

    @Test
    fun `the order stays while Home is open, also when a song joins`() {
        val before = songs.mixed(7) { it.id }
        assertEquals(before, songs.reversed().mixed(7) { it.id })
        val after = (songs + song("later")).mixed(7) { it.id }
        assertEquals(before, after.filterNot { it.id == "later" })
        assertNotEquals(before, songs.mixed(8) { it.id })
    }

    @Test
    fun `surprises come from the library and from new music, and skip what was played`() {
        val own = songs.take(20)
        val new = songs.drop(20)
        val skip = (songs.take(5) + songs.takeLast(5)).map { it.id }.toSet()
        val picks = (1..2_000).mapNotNull { pickSurprise(own, new, skip, Random(it))?.id }
        assertEquals(songs.map { it.id }.toSet() - skip, picks.toSet())
        assertTrue("about half is new", picks.count { id -> new.any { it.id == id } } in 850..1_150)
    }

    @Test
    fun `a small library still gives a surprise`() {
        assertEquals("song1", pickSurprise(songs.take(1), emptyList(), setOf("song1"))?.id)
        assertEquals("song2", pickSurprise(songs.take(2), emptyList(), setOf("song1"))?.id)
        assertNull(pickSurprise(emptyList<SongItem>(), emptyList(), emptySet()))
    }

    @Test
    fun `podcasts keep their order`() {
        val shows = (1..20).map { PodcastItem(id = "p$it", title = "", author = null, episodeCountText = null, thumbnail = null, playEndpoint = null, shuffleEndpoint = null) }
        assertEquals(shows, shows.shuffledShelf())
        assertEquals(songs.toSet(), songs.shuffledShelf().toSet())
    }

    private fun song(id: String) = SongItem(id = id, title = id, artists = emptyList(), thumbnail = "")
}
