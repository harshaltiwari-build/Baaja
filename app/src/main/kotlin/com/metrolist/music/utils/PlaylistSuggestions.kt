/**
 * Baaja Project (C) 2026
 * Licensed under GPL-3.0 | See git history for contributors
 */

package com.metrolist.music.utils

import com.metrolist.innertube.models.SongItem
import com.metrolist.innertube.models.filterExplicit
import com.metrolist.innertube.models.filterVideoSongs
import com.metrolist.music.db.entities.Song
import kotlin.random.Random

private const val SUGGESTION_COUNT = 6

/** YouTube often has the same song under several ids, so songs are also compared by title and artist. */
internal fun nameKey(
    title: String,
    artist: String?,
) = title.trim().lowercase() to artist?.trim()?.lowercase()

/** Picks a few of the [candidates] that aren't in the playlist yet and that the listener's content settings allow. */
fun pickPlaylistSuggestions(
    candidates: List<SongItem>,
    playlistSongs: List<Song>,
    blocklist: ContentBlocklist,
    hideExplicit: Boolean,
    hideVideoSongs: Boolean,
    random: Random = Random.Default,
): List<SongItem> {
    val ids = playlistSongs.mapTo(HashSet()) { it.id }
    val names = playlistSongs.mapTo(HashSet()) { nameKey(it.song.title, it.artists.firstOrNull()?.name) }
    return blocklist
        .filter(candidates.filterExplicit(hideExplicit).filterVideoSongs(hideVideoSongs))
        .filter { ids.add(it.id) && names.add(nameKey(it.title, it.artists.firstOrNull()?.name)) }
        .shuffled(random)
        .take(SUGGESTION_COUNT)
}
