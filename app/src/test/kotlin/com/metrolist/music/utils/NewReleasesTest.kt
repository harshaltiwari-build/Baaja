/**
 * Baaja Project (C) 2026
 * Licensed under GPL-3.0 | See git history for contributors
 */

package com.metrolist.music.utils

import com.metrolist.innertube.models.AlbumItem
import com.metrolist.innertube.models.Artist
import com.metrolist.innertube.models.SongItem
import com.metrolist.music.ui.screens.onboarding.BaajaLanguages
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class NewReleasesTest {
    private fun song(
        id: String,
        vararg artists: String,
    ) = SongItem(id = id, title = "Song $id", artists = artists.map { Artist(it, "id-$it") }, thumbnail = "")

    private fun album(
        id: String,
        artist: String,
        title: String = "Album $id",
        artistId: String? = "id-$artist",
    ) = AlbumItem(browseId = id, playlistId = "OLAK_$id", title = title, artists = listOf(Artist(artist, artistId)), thumbnail = "")

    private fun plays(vararg artists: Pair<String, Int>) =
        ArtistWeights().apply { artists.forEach { (name, weight) -> add("id-$name", name, weight) } }

    private fun List<NewRelease>.ids() = map { it.item.id }

    @Test
    fun `every language that can be chosen has a playlist`() {
        assertEquals(BaajaLanguages.map { it.code }.toSet(), LanguagePlaylists.keys)
        assertEquals(LanguagePlaylists.size, LanguagePlaylists.values.distinctBy { it.id }.size)
    }

    @Test
    fun `a guest gets songs from each chosen language in turn and no other releases`() {
        val result =
            arrangeNewReleases(
                releases = listOf(album("odia", "Aunix Beats")),
                songsByLanguage = mapOf("hi" to listOf(song("h1", "A"), song("h2", "B")), "pa" to listOf(song("p1", "C"))),
                weights = plays(),
            )
        assertEquals(listOf("h1", "p1", "h2"), result.ids())
        assertTrue(result.all { it.isNew })
    }

    @Test
    fun `releases and songs by played artists come first, most played on top`() {
        val result =
            arrangeNewReleases(
                releases = listOf(album("x", "Stranger"), album("a", "Arijit"), album("d", "Diljit")),
                songsByLanguage = mapOf("hi" to listOf(song("h1", "Other"), song("h2", "Arijit"))),
                weights = plays("Arijit" to 2, "Diljit" to 9),
            )
        assertEquals(listOf("d", "a", "h2", "h1"), result.ids())
    }

    @Test
    fun `without languages the general list stays, played artists first`() {
        val result =
            arrangeNewReleases(
                releases = listOf(album("x", "Stranger"), album("a", "Arijit")),
                songsByLanguage = mapOf("hi" to emptyList()),
                weights = plays("Arijit" to 1),
            )
        assertEquals(listOf("a", "x"), result.ids())
    }

    @Test
    fun `current hits stand in without the badge`() {
        val result =
            arrangeNewReleases(
                releases = listOf(album("x", "Stranger")),
                songsByLanguage = mapOf("mr" to listOf(song("m1", "Ajay-Atul"))),
                weights = plays(),
            )
        assertEquals(listOf("m1" to false), result.map { it.item.id to it.isNew })
    }

    @Test
    fun `a favourite artist moves only two songs to the front`() {
        val result =
            arrangeNewReleases(
                releases = emptyList(),
                songsByLanguage = mapOf("ta" to listOf(song("o1", "Other"), song("a1", "Anirudh"), song("a2", "Anirudh"), song("a3", "Anirudh"))),
                weights = plays("Anirudh" to 5),
            )
        assertEquals(listOf("a1", "a2", "o1", "a3"), result.ids())
    }

    @Test
    fun `a single and its song show once`() {
        val result =
            arrangeNewReleases(
                releases = listOf(album("a", "Faheem", title = "Song h1")),
                songsByLanguage = mapOf("hi" to listOf(song("h1", "Faheem"), song("h1", "Faheem"))),
                weights = plays("Faheem" to 1),
            )
        assertEquals(listOf("a"), result.ids())
    }

    @Test
    fun `an artist without an id is matched by name`() {
        assertEquals(4, plays("Arijit Singh" to 4).of(album("a", " arijit singh", artistId = null)))
    }

    @Test
    fun `languages follow the history and shared singers count less`() {
        val songs =
            mapOf(
                "ta" to listOf(song("t1", "Anirudh")),
                "hi" to listOf(song("h1", "Arijit"), song("h2", "Vishal"), song("h3", "Arijit")),
                "bn" to listOf(song("b1", "Arijit")),
                "en" to listOf(song("e1", "Dua Lipa")),
            )
        assertEquals(listOf("hi"), languagesFromHistory(plays("Arijit" to 6, "Vishal" to 4), songs))
        assertEquals(listOf("hi", "ta"), languagesFromHistory(plays("Arijit" to 6, "Vishal" to 4, "Anirudh" to 5), songs))
        assertEquals(emptyList<String>(), languagesFromHistory(plays("Unknown" to 5), songs))
    }
}
