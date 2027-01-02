package com.metrolist.music.playback.car

import com.metrolist.innertube.YouTube
import com.metrolist.innertube.models.YTItem
import com.metrolist.innertube.pages.MoodAndGenres
import com.metrolist.music.utils.NewReleaseFinder
import com.metrolist.music.viewmodels.toTrendingChartsPage
import com.metrolist.music.viewmodels.trendingBySearch
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import javax.inject.Inject

data class CarShelf(
    val title: String?,
    val items: List<YTItem>,
)

/** Everything the car screen asks YouTube Music for. */
open class CarFeed
@Inject
constructor(
    private val newReleaseFinder: NewReleaseFinder,
) {
    open suspend fun home(): List<CarShelf> {
        val first = YouTube.home().getOrThrow()
        val second = first.continuation?.let { YouTube.home(it).getOrNull() }
        return (first.sections + second?.sections.orEmpty()).map { CarShelf(it.title, it.items) }
    }

    open suspend fun newReleases(): List<YTItem> = newReleaseFinder.find().map { it.item }

    open suspend fun charts(): List<CarShelf> {
        val charts =
            YouTube.getChartsPage().getOrNull()?.takeIf { it.sections.isNotEmpty() }
                ?: YouTube.home().getOrNull()?.toTrendingChartsPage()
                ?: trendingBySearch()
        return charts?.sections.orEmpty().map { CarShelf(it.title, it.items) }
    }

    open suspend fun moods(): List<MoodAndGenres> = YouTube.moodAndGenres().getOrThrow()

    open suspend fun mood(
        browseId: String,
        params: String?,
    ): List<CarShelf> = YouTube.browse(browseId, params).getOrThrow().items.map { CarShelf(it.title, it.items) }

    open suspend fun album(id: String): List<YTItem> = YouTube.album(id).getOrThrow().songs

    open suspend fun artist(id: String): List<CarShelf> = YouTube.artist(id).getOrThrow().sections.map { CarShelf(it.title, it.items) }

    open suspend fun playlist(id: String): List<YTItem> {
        val page = YouTube.playlist(id).getOrThrow()
        val songs = page.songs.toMutableList()
        var next = page.songsContinuation
        while (next != null && songs.size < MAX_PLAYLIST_SONGS) {
            val more = YouTube.playlistContinuation(next).getOrNull() ?: break
            songs += more.songs
            next = more.continuation
        }
        return songs
    }

    /** Artists, albums and playlists; the songs are searched apart, together with the library. */
    open suspend fun search(query: String): List<List<YTItem>> =
        coroutineScope {
            listOf(YouTube.SearchFilter.FILTER_ARTIST, YouTube.SearchFilter.FILTER_ALBUM, YouTube.SearchFilter.FILTER_FEATURED_PLAYLIST)
                .map { filter -> async { YouTube.search(query, filter).getOrNull()?.items.orEmpty() } }
                .awaitAll()
        }

    private companion object {
        const val MAX_PLAYLIST_SONGS = 300
    }
}
