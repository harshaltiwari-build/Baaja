/**
 * Metrolist Project (C) 2026
 * Licensed under GPL-3.0 | See git history for contributors
 */

package com.metrolist.music.viewmodels

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.metrolist.innertube.YouTube
import com.metrolist.innertube.models.SongItem
import com.metrolist.music.antakshari.AntakshariGame
import com.metrolist.music.antakshari.AntakshariRules
import com.metrolist.music.db.MusicDatabase
import com.metrolist.music.models.MediaMetadata
import com.metrolist.music.models.toMediaMetadata
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.time.LocalDateTime
import javax.inject.Inject

/** Runs a game of Antakshari and finds songs for each letter. */
@HiltViewModel
class AntakshariViewModel
@Inject
constructor(
    private val database: MusicDatabase,
) : ViewModel() {
    sealed interface Stage {
        data object Setup : Stage

        data class Playing(val game: AntakshariGame) : Stage

        data class Finished(val game: AntakshariGame) : Stage
    }

    private val _stage = MutableStateFlow<Stage>(Stage.Setup)
    val stage: StateFlow<Stage> = _stage.asStateFlow()

    private val _suggestions = MutableStateFlow<List<MediaMetadata>?>(null)

    /** Songs that start with the current letter; null while they load. */
    val suggestions: StateFlow<List<MediaMetadata>?> = _suggestions.asStateFlow()

    private val _searchResults = MutableStateFlow<List<MediaMetadata>>(emptyList())
    val searchResults: StateFlow<List<MediaMetadata>> = _searchResults.asStateFlow()

    private val suggestionCache = mutableMapOf<Char, List<MediaMetadata>>()
    private var suggestionJob: Job? = null
    private var searchJob: Job? = null
    private var lastTeams: List<String> = emptyList()
    private var lastTurnSeconds = 30

    fun start(
        teamNames: List<String>,
        turnSeconds: Int,
    ) {
        lastTeams = teamNames
        lastTurnSeconds = turnSeconds
        suggestionCache.clear()
        setGame(AntakshariGame.start(teamNames, turnSeconds))
    }

    fun playAgain() = start(lastTeams, lastTurnSeconds)

    fun newTeams() {
        _stage.value = Stage.Setup
    }

    /** The team on turn sang [song]; returns false when it doesn't count (wrong letter or already sung). */
    fun sang(song: MediaMetadata): Boolean {
        val game = (stage.value as? Stage.Playing)?.game ?: return false
        val next = game.sang(song.id, song.title)
        if (next === game) return false
        setGame(next)
        return true
    }

    fun pass() {
        val game = (stage.value as? Stage.Playing)?.game ?: return
        setGame(game.pass())
    }

    fun end() {
        val game = (stage.value as? Stage.Playing)?.game ?: return
        _stage.value = Stage.Finished(game)
    }

    fun search(query: String) {
        searchJob?.cancel()
        if (query.isBlank()) {
            _searchResults.value = emptyList()
            return
        }
        searchJob =
            viewModelScope.launch {
                delay(350)
                val local = withContext(Dispatchers.IO) { database.searchSongs(query, 10).first().map { it.toMediaMetadata() } }
                val online = onlineSongs(query)
                _searchResults.value = (local + online).distinctBy { it.id }.take(20)
            }
    }

    private fun setGame(game: AntakshariGame) {
        val letterChanged = (stage.value as? Stage.Playing)?.game?.letter != game.letter
        _stage.value = Stage.Playing(game)
        if (letterChanged) loadSuggestions(game.letter) else filterUsed(game)
    }

    private fun filterUsed(game: AntakshariGame) {
        _suggestions.value = _suggestions.value?.filterNot { it.id in game.usedSongs }
    }

    private fun loadSuggestions(letter: Char) {
        suggestionJob?.cancel()
        _searchResults.value = emptyList()
        val used = (stage.value as? Stage.Playing)?.game?.usedSongs.orEmpty()
        suggestionCache[letter]?.let { cached ->
            _suggestions.value = cached.filterNot { it.id in used }
            return
        }
        _suggestions.value = null
        suggestionJob =
            viewModelScope.launch {
                // Songs you play come first: they're the ones the room is most likely to know.
                val local =
                    withContext(Dispatchers.IO) {
                        database
                            .mostPlayedSongs(fromTimeStamp = LocalDateTime.now().minusYears(3), limit = 400)
                            .first()
                            .map { it.toMediaMetadata() }
                    }.filter { AntakshariRules.answers(it.title, letter) }
                val online =
                    coroutineScope {
                        AntakshariRules
                            .searchSeeds(letter)
                            .take(3)
                            .map { seed -> async { onlineSongs("$seed song") } }
                            .awaitAll()
                            .flatten()
                    }.filter { AntakshariRules.answers(it.title, letter) }
                val songs =
                    (local + online)
                        .distinctBy { it.id }
                        .distinctBy { AntakshariRules.cleanTitle(it.title).lowercase() }
                        .take(30)
                suggestionCache[letter] = songs
                val nowUsed = (stage.value as? Stage.Playing)?.game?.usedSongs.orEmpty()
                _suggestions.value = songs.filterNot { it.id in nowUsed }
            }
    }

    private suspend fun onlineSongs(query: String): List<MediaMetadata> =
        withContext(Dispatchers.IO) {
            YouTube
                .search(query, YouTube.SearchFilter.FILTER_SONG)
                .getOrNull()
                ?.items
                ?.filterIsInstance<SongItem>()
                ?.filterNot { it.isEpisode }
                ?.map { it.toMediaMetadata() }
                .orEmpty()
        }
}
