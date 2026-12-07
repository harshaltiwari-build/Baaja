/**
 * Metrolist Project (C) 2026
 * Licensed under GPL-3.0 | See git history for contributors
 */

package com.metrolist.music.ui.utils

import androidx.compose.runtime.Composable
import androidx.compose.runtime.State
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import com.metrolist.music.db.MusicDatabase
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.flowOn
import kotlinx.coroutines.flow.map

/**
 * Which songs are liked and which albums are saved, watched once for the whole app so list rows
 * can show their heart without each running its own database query as it scrolls into view.
 */
class LibraryMarks(
    private val likedSongs: State<Set<String>>,
    private val savedAlbums: State<Set<String>>,
) {
    fun isSongLiked(id: String) = id in likedSongs.value

    fun isAlbumSaved(id: String) = id in savedAlbums.value
}

val LocalLibraryMarks =
    staticCompositionLocalOf {
        val none = mutableStateOf(emptySet<String>())
        LibraryMarks(none, none)
    }

@Composable
fun rememberLibraryMarks(database: MusicDatabase): LibraryMarks {
    val liked = remember(database) { database.likedSongIdsFlow().asIdSet() }.collectAsState(emptySet())
    val saved = remember(database) { database.bookmarkedAlbumIdsFlow().asIdSet() }.collectAsState(emptySet())
    return remember(liked, saved) { LibraryMarks(liked, saved) }
}

private fun kotlinx.coroutines.flow.Flow<List<String>>.asIdSet() =
    map { it.toHashSet() as Set<String> }.distinctUntilChanged().flowOn(Dispatchers.Default)
