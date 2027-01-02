/**
 * Metrolist Project (C) 2026
 * Licensed under GPL-3.0 | See git history for contributors
 */

package com.metrolist.music.tv

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.gestures.LocalBringIntoViewSpec
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.metrolist.music.R
import com.metrolist.music.viewmodels.LibraryAlbumsViewModel
import com.metrolist.music.viewmodels.LibraryArtistsViewModel
import com.metrolist.music.viewmodels.LibraryPlaylistsViewModel
import com.metrolist.music.viewmodels.LibrarySongsViewModel

internal enum class TvLibraryTab(
    val title: Int,
    val empty: Int,
) {
    PLAYLISTS(R.string.playlists, R.string.library_playlist_empty),
    LIKED(R.string.liked_songs, R.string.baaja_tv_liked),
    ALBUMS(R.string.albums, R.string.library_album_empty),
    ARTISTS(R.string.artists, R.string.library_artist_empty),
}

@Composable
internal fun TvLibraryScreen(
    actions: TvActions,
    signedIn: Boolean,
    playingId: String?,
) {
    var tab by rememberSaveable { mutableStateOf(TvLibraryTab.PLAYLISTS) }
    val items =
        when (tab) {
            TvLibraryTab.PLAYLISTS -> {
                val all by hiltViewModel<LibraryPlaylistsViewModel>().allPlaylists.collectAsStateWithLifecycle()
                remember(all) { all.map { it.toTvItem() } }
            }

            TvLibraryTab.LIKED -> {
                val all by hiltViewModel<LibrarySongsViewModel>().allSongs.collectAsStateWithLifecycle()
                remember(all) { all.map { it.toTvItem() } }
            }

            TvLibraryTab.ALBUMS -> {
                val all by hiltViewModel<LibraryAlbumsViewModel>().allAlbums.collectAsStateWithLifecycle()
                remember(all) { all.map { it.toTvItem() } }
            }

            TvLibraryTab.ARTISTS -> {
                val all by hiltViewModel<LibraryArtistsViewModel>().allArtists.collectAsStateWithLifecycle()
                remember(all) { all.map { it.toTvItem() } }
            }
        }
    TvLibraryContent(tab, { tab = it }, items, signedIn, playingId, actions)
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
internal fun TvLibraryContent(
    tab: TvLibraryTab,
    onTab: (TvLibraryTab) -> Unit,
    items: List<TvItem>,
    signedIn: Boolean,
    playingId: String?,
    actions: TvActions,
) {
    val songsTitle = stringResource(R.string.liked_songs)
    Column(Modifier.fillMaxSize().padding(top = TvTopEdge)) {
        Row(
            Modifier.padding(horizontal = TvEdge),
            horizontalArrangement = Arrangement.spacedBy(14.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            TvLibraryTab.entries.forEach { entry ->
                TvChip(stringResource(entry.title), entry == tab, { onTab(entry) }, Modifier.tvRemembersFocus("tab/$entry"))
            }
        }
        val spec = remember { TvScrollSpec(place = 0.15f) }
        CompositionLocalProvider(LocalBringIntoViewSpec provides spec) {
            when {
                items.isEmpty() -> TvMessage(stringResource(if (signedIn) tab.empty else R.string.baaja_tv_signed_out_library))

                tab == TvLibraryTab.LIKED ->
                    LazyColumn(contentPadding = PaddingValues(start = TvEdge - 12.dp, top = 16.dp, end = TvEdge, bottom = TvTopEdge)) {
                        item(key = "buttons") { TvPlayButtons(songsTitle, items, actions, Modifier.padding(start = 12.dp, bottom = 12.dp)) }
                        itemsIndexed(items, key = { _, song -> song.id }) { index, song ->
                            TvSongLine(
                                item = song,
                                focusKey = "song/${song.id}",
                                number = index + 1,
                                playing = song.id == playingId,
                                onClick = { actions.playAll(songsTitle, items, index, false) },
                                onLongClick = { actions.menu(song) },
                            )
                        }
                    }

                else ->
                    LazyVerticalGrid(
                        columns = GridCells.Adaptive(156.dp),
                        contentPadding = PaddingValues(start = TvEdge - 10.dp, top = 16.dp, end = TvEdge - 10.dp, bottom = TvTopEdge),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        items(items, key = { it.id }) { item ->
                            TvCard(item, "card/${item.id}", { actions.open(item) }, null)
                        }
                    }
            }
        }
    }
}
