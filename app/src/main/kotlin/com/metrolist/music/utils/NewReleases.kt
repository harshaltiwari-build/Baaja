/**
 * Baaja Project (C) 2026
 * Licensed under GPL-3.0 | See git history for contributors
 */

package com.metrolist.music.utils

import android.content.Context
import androidx.datastore.preferences.core.Preferences
import com.metrolist.innertube.YouTube
import com.metrolist.innertube.models.AlbumItem
import com.metrolist.innertube.models.Artist
import com.metrolist.innertube.models.SongItem
import com.metrolist.innertube.models.YTItem
import com.metrolist.innertube.models.filterExplicit
import com.metrolist.innertube.models.filterVideoSongs
import com.metrolist.music.constants.AccountNameKey
import com.metrolist.music.constants.BaajaHistoryLanguagesKey
import com.metrolist.music.constants.BaajaMusicLanguagesKey
import com.metrolist.music.constants.HideExplicitKey
import com.metrolist.music.constants.HideVideoSongsKey
import com.metrolist.music.constants.MusicVideosEnabledKey
import com.metrolist.music.db.MusicDatabase
import com.metrolist.music.ui.screens.accountHistory
import com.metrolist.music.ui.screens.onboarding.decodeLanguages
import com.metrolist.music.ui.utils.HomeFetchCache
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import java.time.LocalDate
import java.time.LocalDateTime
import javax.inject.Inject
import javax.inject.Singleton

/** A card under "New releases". [isNew] is false for current hits, which don't get the NEW badge. */
data class NewRelease(
    val item: YTItem,
    val isNew: Boolean = true,
)

internal class LanguagePlaylist(
    val id: String,
    val onlyNew: Boolean = true,
)

/**
 * YouTube Music's own playlist of new music for each of [com.metrolist.music.ui.screens.onboarding.BaajaLanguages].
 * Marathi, Gujarati, Bengali and Urdu have none, so those use the playlist of current hits.
 */
internal val LanguagePlaylists =
    mapOf(
        "hi" to LanguagePlaylist("RDCLAK5uy_nNhhgRET3NcJ4SJBvqhAIJ6t7vjsQYowc"),
        "ta" to LanguagePlaylist("RDCLAK5uy_nVQAtE2KBWk-ROQIc5o39Oup3hOLnYV0g"),
        "te" to LanguagePlaylist("RDCLAK5uy_l8CaYQvBQWVT2st1VsW9JjODWisR_vd3U"),
        "pa" to LanguagePlaylist("RDCLAK5uy_mk3xwsayv9PxawuXS-U6ao9eMeNmSwYAM"),
        "mr" to LanguagePlaylist("RDCLAK5uy_lPLkuWxHLB8T7LtGhgvzV96RZjkpI93pg", onlyNew = false),
        "gu" to LanguagePlaylist("RDCLAK5uy_n2S5rcCsh7xTdULPMqgPaFdaleM43gKGg", onlyNew = false),
        "bn" to LanguagePlaylist("RDCLAK5uy_nppZBg2AQ7htxIuyqHoMOXX4z2pIjQUP8", onlyNew = false),
        "kn" to LanguagePlaylist("RDCLAK5uy_k2CeIv7y1di4d2-Hu2fSz8o9lqwaccApA"),
        "bho" to LanguagePlaylist("RDCLAK5uy_lNxm8Rc4iPjaqlYqeZ1oHxrjAC0Oi7bso"),
        "ml" to LanguagePlaylist("RDCLAK5uy_kyttsX1y1cRq3B6X-ohiJJHwxkCArzPds"),
        "ur" to LanguagePlaylist("RDCLAK5uy_lybO8CB10PBFfpr2ibdU5avSY0ZyUgRDw", onlyNew = false),
        "en" to LanguagePlaylist("RDCLAK5uy_nOwL35BM_GUTEbdbw_9FmvQhPWWdd3sAg"),
    )

private const val MAX_RELEASES = 60
private const val MAX_HISTORY_LANGUAGES = 3
private const val MIN_LANGUAGE_SHARE = 0.5
private const val HISTORY_LANGUAGES_DAYS = 7

/** Songs by one artist that move to the front, so a favourite doesn't fill the whole row. */
private const val MAX_PER_PLAYED_ARTIST = 2
private const val PARALLEL_REQUESTS = 4

/** Fewer plain songs than this and a language's music videos are shown too. */
private const val MIN_PLAIN_SONGS = 12

/** How much the listener plays each artist, by artist id and by lowercase name, as YouTube often leaves one of them out. */
internal class ArtistWeights {
    private val weights = HashMap<String, Int>()

    fun add(
        id: String?,
        name: String,
        weight: Int,
    ) = keys(id, name).forEach { weights.merge(it, weight, Int::plus) }

    fun of(artist: Artist): Int = keys(artist.id, artist.name).maxOfOrNull { weights[it] ?: 0 } ?: 0

    fun of(item: YTItem): Int = item.releaseArtists().maxOfOrNull(::of) ?: 0

    private fun keys(
        id: String?,
        name: String,
    ) = listOfNotNull(id, name.trim().lowercase()).filter { it.isNotEmpty() }
}

private fun YTItem.releaseArtists(): List<Artist> =
    when (this) {
        is SongItem -> artists
        is AlbumItem -> artists.orEmpty()
        else -> emptyList()
    }

/** The languages whose new music features the artists in the listener's history, strongest first. */
internal fun languagesFromHistory(
    weights: ArtistWeights,
    songsByLanguage: Map<String, List<SongItem>>,
): List<String> {
    val artists = songsByLanguage.mapValues { (_, songs) -> songs.flatMap { it.artists }.distinctBy { it.nameKey() } }
    // Playback singers record in many languages, so an artist says less about each one the more there are.
    val languageCount = artists.values.flatten().groupingBy { it.nameKey() }.eachCount()
    val scores = artists.mapValues { (_, list) -> list.sumOf { weights.of(it).toDouble() / languageCount.getValue(it.nameKey()) } }
    val best = scores.values.maxOrNull() ?: 0.0
    return scores.entries
        .filter { it.value > 0 && it.value >= best * MIN_LANGUAGE_SHARE }
        .sortedByDescending { it.value }
        .take(MAX_HISTORY_LANGUAGES)
        .map { it.key }
}

private fun Artist.nameKey() = name.trim().lowercase()

/**
 * Releases and a few songs by artists the listener plays, then the songs of each language in turn. Without any
 * language songs it is YouTube's general list of releases, again with played artists first.
 */
internal fun arrangeNewReleases(
    releases: List<AlbumItem>,
    songsByLanguage: Map<String, List<SongItem>>,
    weights: ArtistWeights,
): List<NewRelease> {
    val byPlays = releases.sortedByDescending(weights::of)
    val songLists = songsByLanguage.filterValues { it.isNotEmpty() }
    if (songLists.isEmpty()) return byPlays.map { NewRelease(it) }

    val songs = mutableListOf<NewRelease>()
    for (i in 0 until songLists.values.maxOf { it.size }) {
        songLists.forEach { (language, list) ->
            list.getOrNull(i)?.let { songs += NewRelease(it, isNew = LanguagePlaylists[language]?.onlyNew != false) }
        }
    }
    val timesUsed = HashMap<String?, Int>()
    val played =
        (byPlays.map { NewRelease(it) } + songs)
            .filter { weights.of(it.item) > 0 }
            .sortedByDescending { weights.of(it.item) }
            .filter { timesUsed.merge(it.item.releaseArtists().maxByOrNull(weights::of)?.nameKey(), 1, Int::plus)!! <= MAX_PER_PLAYED_ARTIST }
    return (played + songs)
        .distinctBy { it.item.id }
        .distinctBy { nameKey(it.item.title, it.item.releaseArtists().firstOrNull()?.name) }
        .take(MAX_RELEASES)
}

/** Finds "New releases" that suit the listener: their YouTube Music history when signed in, else their chosen languages. */
@Singleton
class NewReleaseFinder
@Inject
constructor(
    @ApplicationContext private val context: Context,
    private val database: MusicDatabase,
) {
    private val mutex = Mutex()

    val chosenLanguages: Flow<Set<String>> =
        context.dataStore.data
            .map { decodeLanguages(it[BaajaMusicLanguagesKey].orEmpty()) }
            .distinctUntilChanged()

    // Home and Explore ask at the same time; the second one then finds everything in HomeFetchCache.
    suspend fun find(): List<NewRelease> =
        mutex.withLock {
            val settings = context.dataStore.data.first()
            val signedIn = YouTube.cookie != null
            val weights = artistWeights(signedIn)
            val chosen = decodeLanguages(settings[BaajaMusicLanguagesKey].orEmpty())
            val fromHistory = if (signedIn) historyLanguages(settings, weights) else emptyList()
            val blocklist = context.currentContentBlocklist()
            val hideExplicit = settings[HideExplicitKey] ?: true
            val hideVideoSongs = settings[HideVideoSongsKey] ?: false || settings[MusicVideosEnabledKey] == false
            val songs =
                languageSongs(fromHistory + (chosen - fromHistory.toSet())).mapValues { (_, songs) ->
                    val allowed = blocklist.filterHome(songs.filterExplicit(hideExplicit))
                    val plain = allowed.filterVideoSongs(true)
                    if (hideVideoSongs || plain.size >= MIN_PLAIN_SONGS) plain else allowed
                }
            arrangeNewReleases(
                releases = blocklist.filterHome(generalReleases().filterExplicit(hideExplicit)),
                songsByLanguage = songs,
                weights = weights,
            )
        }

    private suspend fun artistWeights(signedIn: Boolean): ArtistWeights {
        val weights = ArtistWeights()
        database.mostPlayedArtists(LocalDateTime.now().minusWeeks(8), limit = 20).first().forEach { weights.add(it.id, it.title, 3) }
        database.artistsBookmarkedByCreateDateAsc().first().forEach { weights.add(it.id, it.title, 3) }
        database.likedSongsByCreateDateDesc(limit = 50, offset = 0).forEach { song -> song.artists.forEach { weights.add(it.id, it.name, 1) } }
        if (signedIn) accountHistory().take(100).forEach { song -> song.artists.forEach { weights.add(it.id, it.name, 1) } }
        return weights
    }

    /** Needs every language's playlist, so the answer is kept for a week for the account it belongs to. */
    private suspend fun historyLanguages(
        settings: Preferences,
        weights: ArtistWeights,
    ): List<String> {
        val account = settings[AccountNameKey].orEmpty()
        val today = LocalDate.now().toEpochDay()
        val saved = settings[BaajaHistoryLanguagesKey]?.split('\n')
        if (saved?.size == 3 && saved[0] == account && today - (saved[1].toLongOrNull() ?: 0) in 0 until HISTORY_LANGUAGES_DAYS) {
            return saved[2].split(',')
        }
        val found = languagesFromHistory(weights, languageSongs(LanguagePlaylists.keys))
        if (found.isNotEmpty() && account.isNotEmpty()) {
            context.safeDataStoreEdit { it[BaajaHistoryLanguagesKey] = "$account\n$today\n${found.joinToString(",")}" }
        }
        return found
    }

    private suspend fun languageSongs(languages: Collection<String>): Map<String, List<SongItem>> =
        coroutineScope {
            languages
                .mapNotNull { language -> LanguagePlaylists[language]?.let { language to it.id } }
                .chunked(PARALLEL_REQUESTS)
                .flatMap { chunk ->
                    chunk
                        .map { (language, id) ->
                            async {
                                language to
                                    HomeFetchCache.get("new_music:$language") {
                                        YouTube.playlist(id).getOrNull()?.songs?.takeIf { it.isNotEmpty() }
                                    }.orEmpty()
                            }
                        }.awaitAll()
                }.toMap()
        }

    /** The dedicated page sometimes comes back empty, especially when signed in, so Explore and then a search stand in for it. */
    private suspend fun generalReleases(): List<AlbumItem> =
        HomeFetchCache.get("new_releases") {
            YouTube.newReleaseAlbums().onFailure(::reportException).getOrNull()?.takeIf { it.isNotEmpty() }
                ?: YouTube.explore().getOrNull()?.newReleaseAlbums?.takeIf { it.isNotEmpty() }
                ?: YouTube
                    .search("new albums ${LocalDate.now().year}", YouTube.SearchFilter.FILTER_ALBUM)
                    .getOrNull()
                    ?.items
                    ?.filterIsInstance<AlbumItem>()
                    ?.takeIf { it.isNotEmpty() }
        }.orEmpty()
}
