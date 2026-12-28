/**
 * Baaja Project (C) 2026
 * Licensed under GPL-3.0 | See git history for contributors
 */

package com.metrolist.music.utils

import com.metrolist.innertube.models.Artist
import com.metrolist.innertube.models.SongItem
import com.metrolist.innertube.models.WatchEndpoint.WatchEndpointMusicSupportedConfigs.WatchEndpointMusicConfig.Companion.MUSIC_VIDEO_TYPE_OMV
import com.metrolist.music.db.entities.ArtistEntity
import com.metrolist.music.db.entities.Song
import com.metrolist.music.db.entities.SongEntity
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class PlaylistSuggestionsTest {
    private fun candidate(
        id: String,
        title: String = "Title $id",
        artist: String = "Artist",
        explicit: Boolean = false,
        videoType: String? = null,
        duration: Int = 200,
    ) = SongItem(
        id = id,
        title = title,
        artists = listOf(Artist(artist, "id-$artist")),
        duration = duration,
        musicVideoType = videoType,
        thumbnail = "",
        explicit = explicit,
    )

    private fun inPlaylist(
        id: String,
        title: String,
        artist: String,
    ) = Song(song = SongEntity(id = id, title = title), artists = listOf(ArtistEntity(id = "id-$artist", name = artist)))

    private fun pick(
        candidates: List<SongItem>,
        playlist: List<Song> = emptyList(),
        blocklist: ContentBlocklist = ContentBlocklist(),
        hideExplicit: Boolean = false,
        hideVideoSongs: Boolean = false,
    ) = pickPlaylistSuggestions(candidates, playlist, blocklist, hideExplicit, hideVideoSongs).map { it.id }.toSet()

    @Test
    fun `suggests at most six different songs`() {
        val picked = pickPlaylistSuggestions(List(20) { candidate("$it") }, emptyList(), ContentBlocklist(), false, false)
        assertEquals(6, picked.distinctBy { it.id }.size)
        assertEquals(6, picked.size)
    }

    @Test
    fun `leaves out songs already in the playlist, also under another id`() {
        val playlist = listOf(inPlaylist("a", "Kesariya", "Arijit Singh"))
        val candidates = listOf(candidate("a"), candidate("b", " kesariya", "Arijit singh"), candidate("c", "Kesariya", "Someone else"))
        assertEquals(setOf("c"), pick(candidates, playlist))
    }

    @Test
    fun `offers a song once when the radio repeats it`() {
        assertEquals(1, pick(listOf(candidate("a", "Same"), candidate("b", "Same"), candidate("a", "Same"))).size)
    }

    @Test
    fun `follows the content settings`() {
        val candidates = listOf(candidate("plain"), candidate("explicit", explicit = true), candidate("video", videoType = MUSIC_VIDEO_TYPE_OMV))
        assertEquals(setOf("plain", "explicit", "video"), pick(candidates))
        assertEquals(setOf("plain"), pick(candidates, hideExplicit = true, hideVideoSongs = true))
    }

    @Test
    fun `leaves out blocked artists and short clips`() {
        val blocklist = ContentBlocklist(blockedArtists = listOf(BlockedEntry("id-Blocked", "Blocked")))
        assertEquals(setOf("ok"), pick(listOf(candidate("ok"), candidate("no", artist = "Blocked"), candidate("clip", duration = 12)), blocklist = blocklist))
    }

    @Test
    fun `nothing to suggest is an empty list`() {
        assertTrue(pick(emptyList()).isEmpty())
    }
}
