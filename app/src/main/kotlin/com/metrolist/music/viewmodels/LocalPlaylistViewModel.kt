/**
 * Metrolist Project (C) 2026
 * Licensed under GPL-3.0 | See git history for contributors
 */

package com.metrolist.music.viewmodels

import android.content.Context
import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.metrolist.innertube.YouTube
import com.metrolist.innertube.models.PlaylistItem
import com.metrolist.innertube.models.SongItem
import com.metrolist.innertube.models.WatchEndpoint
import com.metrolist.music.constants.AddToPlaylistPosition
import com.metrolist.music.constants.AddToPlaylistPositionKey
import com.metrolist.music.constants.HideExplicitKey
import com.metrolist.music.constants.HideVideoSongsKey
import com.metrolist.music.constants.PlaylistSongSortDescendingKey
import com.metrolist.music.constants.PlaylistSongSortType
import com.metrolist.music.constants.PlaylistSongSortTypeKey
import com.metrolist.music.db.MusicDatabase
import com.metrolist.music.db.entities.PlaylistSong
import com.metrolist.music.extensions.reversed
import com.metrolist.music.extensions.toEnum
import com.metrolist.music.models.toMediaMetadata
import com.metrolist.music.utils.SyncUtils
import com.metrolist.music.utils.currentContentBlocklist
import com.metrolist.music.utils.dataStore
import com.metrolist.music.utils.pickPlaylistSuggestions
import dagger.hilt.android.lifecycle.HiltViewModel
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.text.Collator
import java.util.Locale
import javax.inject.Inject

@HiltViewModel
class LocalPlaylistViewModel
@Inject
constructor(
    @ApplicationContext private val context: Context,
    private val database: MusicDatabase,
    private val syncUtils: SyncUtils,
    savedStateHandle: SavedStateHandle,
) : ViewModel() {
    val playlistId = savedStateHandle.get<String>("playlistId")!!
    val playlist =
        database
            .playlist(playlistId)
            .stateIn(viewModelScope, SharingStarted.Lazily, null)

    private val _onlinePlaylist = MutableStateFlow<PlaylistItem?>(null)
    val onlinePlaylist: StateFlow<PlaylistItem?> = _onlinePlaylist
    val playlistSongs: StateFlow<List<PlaylistSong>> =
        combine(
            database.playlistSongs(playlistId),
            context.dataStore.data
                .map {
                    Triple(
                        it[PlaylistSongSortTypeKey].toEnum(PlaylistSongSortType.CUSTOM),
                        it[PlaylistSongSortDescendingKey] ?: true,
                        it[HideVideoSongsKey] ?: false
                    )
                }.distinctUntilChanged(),
        ) { songs, (sortType, sortDescending, hideVideoSongs) ->
            val filteredSongs = if (hideVideoSongs) {
                songs.filter { !it.song.song.isVideo }
            } else {
                songs
            }
            when (sortType) {
                PlaylistSongSortType.CUSTOM -> filteredSongs
                PlaylistSongSortType.CREATE_DATE -> filteredSongs.sortedBy { it.map.id }
                PlaylistSongSortType.NAME -> {
                    val collator = Collator.getInstance(Locale.getDefault())
                    collator.strength = Collator.PRIMARY
                    filteredSongs.sortedWith(compareBy(collator) { it.song.song.title })
                }
                PlaylistSongSortType.ARTIST -> {
                    val collator = Collator.getInstance(Locale.getDefault())
                    collator.strength = Collator.PRIMARY
                    filteredSongs.sortedWith(
                        compareBy<PlaylistSong, String>(collator) { song -> song.song.artists.joinToString("") { it.name } }
                            .thenBy(collator) { it.song.album?.title.orEmpty() },
                    )
                }

                PlaylistSongSortType.PLAY_TIME -> filteredSongs.sortedBy { it.song.song.totalPlayTime }
            }.reversed(sortDescending && sortType != PlaylistSongSortType.CUSTOM)
        }.stateIn(viewModelScope, SharingStarted.Lazily, emptyList())

    private val _suggestions = MutableStateFlow<List<SongItem>>(emptyList())
    val suggestions: StateFlow<List<SongItem>> = _suggestions
    private val _isLoadingSuggestions = MutableStateFlow(false)
    val isLoadingSuggestions: StateFlow<Boolean> = _isLoadingSuggestions

    fun loadSuggestions(onNothingNew: () -> Unit = {}) {
        if (!_isLoadingSuggestions.compareAndSet(expect = false, update = true)) return
        viewModelScope.launch {
            try {
                val found = withContext(Dispatchers.IO) { findSuggestions() }
                if (found.isEmpty()) onNothingNew() else _suggestions.value = found
            } finally {
                _isLoadingSuggestions.value = false
            }
        }
    }

    private suspend fun findSuggestions(): List<SongItem> {
        val songs = database.playlistSongs(playlistId).first().map { it.song }
        val settings = context.dataStore.data.first()
        val blocklist = context.currentContentBlocklist()
        val hideVideoSongs = settings[HideVideoSongsKey] ?: false
        // The radio of a music video is made of music videos, so it has nothing to offer when those are hidden.
        val seeds =
            songs
                .filterNot { it.song.isLocal || it.song.isEpisode || (hideVideoSongs && it.song.isVideo) }
                .shuffled()
                .take(MAX_SUGGESTION_SEEDS)
        for (seed in seeds) {
            val radio =
                YouTube
                    .next(WatchEndpoint(videoId = seed.id, playlistId = "RDAMVM${seed.id}"))
                    .getOrNull()
                    ?.items
                    .orEmpty()
            val found =
                pickPlaylistSuggestions(
                    candidates = radio,
                    playlistSongs = songs,
                    blocklist = blocklist,
                    hideExplicit = settings[HideExplicitKey] ?: true,
                    hideVideoSongs = hideVideoSongs,
                )
            if (found.isNotEmpty()) return found
        }
        return emptyList()
    }

    fun addSuggestion(song: SongItem) {
        viewModelScope.launch(Dispatchers.IO) {
            val target = database.playlist(playlistId).first() ?: return@launch
            val position =
                context.dataStore.data
                    .first()[AddToPlaylistPositionKey]
                    .toEnum(AddToPlaylistPosition.BEGINNING)
            var added = false
            database.withTransaction {
                if (song.id in playlistSongIds(playlistId)) return@withTransaction
                insert(song.toMediaMetadata())
                addSongsToPlaylist(target, listOf(song.id to null), prepend = position.prepend)
                added = true
            }
            if (added) {
                target.playlist.browseId?.let { syncUtils.scheduleAddToPlaylist(it, target.id, listOf(song.id)) }
            }
        }
    }

    init {
        viewModelScope.launch {
            val sortedSongs =
                playlistSongs.first().sortedWith(compareBy({ it.map.position }, { it.map.id }))
            database.transaction {
                sortedSongs.forEachIndexed { index, playlistSong ->
                    if (playlistSong.map.position != index) {
                        update(playlistSong.map.copy(position = index))
                    }
                }
            }
        }

        viewModelScope.launch {
            val localPlaylist = playlist.first { it != null }
            val browseId = localPlaylist?.playlist?.browseId
            if (browseId != null) {
                val page = withContext(Dispatchers.IO) {
                    YouTube.playlist(browseId).getOrNull()
                }
                val online = page?.playlist
                _onlinePlaylist.value = online
            }
        }
    }

    private companion object {
        const val MAX_SUGGESTION_SEEDS = 3
    }
}
