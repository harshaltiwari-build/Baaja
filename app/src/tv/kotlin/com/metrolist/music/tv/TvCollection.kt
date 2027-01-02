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
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.metrolist.music.R
import com.metrolist.music.viewmodels.AlbumViewModel
import com.metrolist.music.viewmodels.ArtistViewModel
import com.metrolist.music.viewmodels.LocalPlaylistViewModel
import com.metrolist.music.viewmodels.OnlinePlaylistViewModel
import kotlinx.coroutines.delay

/** The data models don't report a failed first load, so a page still empty after this long says so. */
private const val LOAD_PATIENCE_MS = 15_000L

@Composable
internal fun rememberTvGaveUp(loading: Boolean): Boolean {
    var gaveUp by remember { mutableStateOf(false) }
    LaunchedEffect(loading) {
        gaveUp = false
        if (loading) {
            delay(LOAD_PATIENCE_MS)
            gaveUp = true
        }
    }
    return gaveUp
}

@Composable
internal fun TvAlbumScreen(
    actions: TvActions,
    playingId: String?,
    viewModel: AlbumViewModel = hiltViewModel(),
) {
    val album by viewModel.albumWithSongs.collectAsStateWithLifecycle()
    val loaded = album?.takeIf { it.songs.isNotEmpty() }
    val gaveUp = rememberTvGaveUp(loaded == null)
    if (loaded == null) {
        if (gaveUp) TvMessage(stringResource(R.string.baaja_tv_load_failed)) else TvLoading()
        return
    }
    val songs = remember(loaded.songs) { loaded.songs.map { it.toTvItem() } }
    TvCollectionContent(
        title = loaded.album.title,
        subtitle = listOfNotNull(loaded.artists.joinToString { it.name }.ifEmpty { null }, loaded.album.year?.toString()).joinToString(" · "),
        image = loaded.album.thumbnailUrl,
        songs = songs,
        playingId = playingId,
        actions = actions,
    )
}

@Composable
internal fun TvOnlinePlaylistScreen(
    actions: TvActions,
    playingId: String?,
    viewModel: OnlinePlaylistViewModel = hiltViewModel(),
) {
    val playlist by viewModel.playlist.collectAsStateWithLifecycle()
    val playlistSongs by viewModel.playlistSongs.collectAsStateWithLifecycle()
    val loading by viewModel.isLoading.collectAsStateWithLifecycle()
    val error by viewModel.error.collectAsStateWithLifecycle()
    val songs = remember(playlistSongs) { playlistSongs.mapNotNull { it.toTvItem() } }
    when {
        error != null && songs.isEmpty() -> TvMessage(stringResource(R.string.baaja_tv_load_failed), onRetry = viewModel::retry)
        loading && songs.isEmpty() -> TvLoading()
        else ->
            TvCollectionContent(
                title = playlist?.title.orEmpty(),
                subtitle = playlist?.author?.name.orEmpty(),
                image = playlist?.thumbnail,
                songs = songs,
                playingId = playingId,
                actions = actions,
                songCount = playlist?.songCountText,
            )
    }
}

@Composable
internal fun TvLocalPlaylistScreen(
    actions: TvActions,
    playingId: String?,
    viewModel: LocalPlaylistViewModel = hiltViewModel(),
) {
    val playlist by viewModel.playlist.collectAsStateWithLifecycle()
    val playlistSongs by viewModel.playlistSongs.collectAsStateWithLifecycle()
    val songs = remember(playlistSongs) { playlistSongs.map { it.song.toTvItem() } }
    if (playlist == null) {
        TvLoading()
        return
    }
    TvCollectionContent(
        title = playlist?.title.orEmpty(),
        subtitle = "",
        image = playlist?.thumbnails?.firstOrNull() ?: songs.firstOrNull()?.image,
        songs = songs,
        playingId = playingId,
        actions = actions,
    )
}

/** An album or a playlist: what it is and its main buttons on the left, its songs on the right. */
@OptIn(ExperimentalFoundationApi::class)
@Composable
internal fun TvCollectionContent(
    title: String,
    subtitle: String,
    image: String?,
    songs: List<TvItem>,
    playingId: String?,
    actions: TvActions,
    songCount: String? = null,
) {
    Row(Modifier.fillMaxSize()) {
        Column(
            Modifier.width(264.dp).fillMaxHeight().padding(start = TvEdge, top = TvTopEdge, bottom = TvTopEdge),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            TvArtwork(image, 196.dp, Modifier.padding(bottom = 4.dp), RoundedCornerShape(28.dp), shadow = 5.dp, pastel = title)
            Text(title, style = MaterialTheme.typography.titleLarge, maxLines = 2, overflow = TextOverflow.Ellipsis)
            Text(
                listOf(subtitle, songCount ?: pluralStringResource(R.plurals.n_song, songs.size, songs.size)).filter { it.isNotBlank() }.joinToString("\n"),
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 3,
                overflow = TextOverflow.Ellipsis,
            )
            if (songs.isNotEmpty()) TvPlayButtons(title, songs, actions, Modifier.padding(top = 4.dp))
        }
        if (songs.isEmpty()) {
            TvMessage(stringResource(R.string.baaja_tv_empty_songs))
        } else {
            val spec = remember { TvScrollSpec(place = 0.35f) }
            CompositionLocalProvider(LocalBringIntoViewSpec provides spec) {
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(start = 20.dp, top = TvTopEdge, end = TvEdge, bottom = TvTopEdge),
                ) {
                    // A playlist can hold the same song twice, so the place in the list is part of the key.
                    itemsIndexed(songs, key = { index, song -> "$index/${song.id}" }) { index, song ->
                        TvSongLine(
                            item = song,
                            focusKey = "song/$index",
                            number = index + 1,
                            playing = song.id == playingId,
                            onClick = { actions.playAll(title, songs, index, false) },
                            onLongClick = { actions.menu(song) },
                        )
                    }
                }
            }
        }
    }
}

@Composable
internal fun TvPlayButtons(
    title: String,
    songs: List<TvItem>,
    actions: TvActions,
    modifier: Modifier = Modifier,
) {
    Row(modifier, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        TvButton(
            stringResource(R.string.play),
            { actions.playAll(title, songs, 0, false) },
            Modifier.tvRemembersFocus("play"),
            icon = R.drawable.play,
            primary = true,
        )
        TvRoundButton(R.drawable.shuffle, stringResource(R.string.shuffle), { actions.playAll(title, songs, 0, true) })
    }
}

@Composable
internal fun TvArtistScreen(
    actions: TvActions,
    viewModel: ArtistViewModel = hiltViewModel(),
) {
    val page = viewModel.artistPage
    val gaveUp = rememberTvGaveUp(page == null)
    if (page == null) {
        if (gaveUp) TvMessage(stringResource(R.string.baaja_tv_load_failed), onRetry = viewModel::fetchArtistsFromYTM) else TvLoading()
        return
    }
    val rows = remember(page) { page.sections.mapIndexedNotNull { index, section -> tvRow("section_$index", section.title, section.items.map { it.toTvItem() }) } }
    TvArtistContent(
        name = page.artist.title,
        image = page.artist.thumbnail,
        listeners = page.monthlyListenerCount ?: page.subscriberCountText,
        rows = rows,
        actions = actions,
    )
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
internal fun TvArtistContent(
    name: String,
    image: String?,
    listeners: String?,
    rows: List<TvRow>,
    actions: TvActions,
) {
    val spec = remember { TvScrollSpec(place = 0.2f) }
    val songs = remember(rows) { rows.firstOrNull { row -> row.items.all { it.song != null } }?.items.orEmpty() }
    CompositionLocalProvider(LocalBringIntoViewSpec provides spec) {
        LazyColumn(
            Modifier.fillMaxSize(),
            contentPadding = PaddingValues(top = TvTopEdge, bottom = 48.dp),
            verticalArrangement = Arrangement.spacedBy(18.dp),
        ) {
            item(key = "header") {
                Row(
                    Modifier.padding(horizontal = TvEdge),
                    horizontalArrangement = Arrangement.spacedBy(24.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    TvArtwork(image, 132.dp, shape = CircleShape, shadow = 5.dp, pastel = name)
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text(name, style = MaterialTheme.typography.headlineLarge, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        if (!listeners.isNullOrBlank()) Text(listeners, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        if (songs.isNotEmpty()) TvPlayButtons(name, songs, actions)
                    }
                }
            }
            items(rows, key = { it.id }) { TvCardRow(it, actions.open, actions.menu) }
        }
    }
}
