package com.metrolist.music.playback.car

import android.content.ContentResolver
import android.content.Context
import android.net.Uri
import android.os.Bundle
import android.os.SystemClock
import androidx.annotation.DrawableRes
import androidx.core.net.toUri
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.session.MediaConstants
import com.metrolist.innertube.models.AlbumItem
import com.metrolist.innertube.models.ArtistItem
import com.metrolist.innertube.models.EpisodeItem
import com.metrolist.innertube.models.PlaylistItem
import com.metrolist.innertube.models.PodcastItem
import com.metrolist.innertube.models.SongItem
import com.metrolist.innertube.models.YTItem
import com.metrolist.innertube.models.filterExplicit
import com.metrolist.innertube.models.filterVideoSongs
import com.metrolist.innertube.models.filterYoutubeShorts
import com.metrolist.music.R
import com.metrolist.music.constants.HideExplicitKey
import com.metrolist.music.constants.HideVideoSongsKey
import com.metrolist.music.constants.HideYoutubeShortsKey
import com.metrolist.music.constants.MusicVideosEnabledKey
import com.metrolist.music.db.MusicDatabase
import com.metrolist.music.db.entities.PlaylistEntity
import com.metrolist.music.db.entities.Song
import com.metrolist.music.extensions.toMediaItem
import com.metrolist.music.models.toMediaMetadata
import com.metrolist.music.playback.MusicService
import com.metrolist.music.utils.ContentBlocklist
import com.metrolist.music.utils.currentContentBlocklist
import com.metrolist.music.utils.dataStore
import com.metrolist.music.utils.reportException
import com.metrolist.music.viewmodels.pickSurprise
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withTimeoutOrNull
import java.time.DayOfWeek
import java.time.LocalDate
import java.time.LocalDateTime
import java.util.concurrent.ConcurrentHashMap
import javax.inject.Inject
import com.metrolist.music.models.MediaMetadata as SongInfo

/**
 * The pages of the car screen that don't come straight from the library: Home, Explore, History and
 * whatever is opened from there. A page stays as it is for a while, because the car asks for it piece
 * by piece, and a song that is chosen has to play together with the ones shown around it.
 */
class CarCatalog
@Inject
constructor(
    @ApplicationContext private val context: Context,
    private val database: MusicDatabase,
    private val feed: CarFeed,
) {
    private class Page(
        val items: List<MediaItem>,
        val queues: List<List<SongInfo>>,
        val complete: Boolean,
        val loadedAt: Long,
    )

    class Queue(
        val items: List<MediaItem>,
        val startIndex: Int,
    )

    private val pages = ConcurrentHashMap<String, Page>()
    private val loading = ConcurrentHashMap<String, Mutex>()
    private val surprised = mutableSetOf<String>()
    internal var now: () -> Long = SystemClock::elapsedRealtime

    /** Android Auto shows four tabs at most and leaves out the rest without a word. */
    fun tabs(): List<MediaItem> =
        listOf(
            folder(HOME, context.getString(R.string.home), R.drawable.home_outlined, songsAsGrid = true),
            folder(LIBRARY, context.getString(R.string.filter_library), R.drawable.library_music_outlined),
            folder(EXPLORE, context.getString(R.string.baaja_car_explore), R.drawable.explore_outlined),
            folder(HISTORY, context.getString(R.string.history), R.drawable.history),
        )

    suspend fun children(parentId: String): List<MediaItem> = page(parentId).items

    /** What to play when [mediaId], a song from one of these pages, is chosen. */
    suspend fun queue(mediaId: String): Queue? {
        val songId = mediaId.substringAfterLast('/')
        val shelfPath = mediaId.substringBeforeLast('/')
        val shelf = shelfPath.substringAfterLast('/').toIntOrNull() ?: return null
        val parentId = shelfPath.substringBeforeLast('/')
        val page = pages[parentId]?.takeIf { page -> page.queues.any { songs -> songs.any { it.id == songId } } } ?: page(parentId)
        val shelves = listOfNotNull(page.queues.getOrNull(shelf)) + page.queues
        val songs = (shelves.firstOrNull { songs -> songs.any { it.id == songId } } ?: shelves.firstOrNull()).orEmpty()
        if (songId == MusicService.SHUFFLE_ACTION) {
            return Queue(songs.shuffled().map { it.toMediaItem() }, 0).takeIf { songs.isNotEmpty() }
        }
        val index = songs.indexOfFirst { it.id == songId }
        if (index >= 0) return Queue(songs.map { it.toMediaItem() }, index)
        // The page has been made again since the car showed it.
        return database.song(songId).first()?.let { Queue(listOf(it.toMediaItem()), 0) }
    }

    /** A song from the library or from what YouTube suggests, not one of the last week. */
    suspend fun surprise(): SongInfo? {
        val filter = filter()
        val own =
            (
                database.likedSongsByCreateDateAsc().first() + database.songsByCreateDateAsc().first() +
                    database.quickPicks().first()
            ).filter(filter::allows).map { it.toMediaMetadata() }
        val new = page(HOME).queues.flatten().filterNot { song -> own.any { it.id == song.id } }
        val played = database.songIdsPlayedSince(LocalDateTime.now().minusWeeks(1))
        val byId = (own + new).associateBy { it.id }
        val asItems = { songs: List<SongInfo> -> songs.map { SongItem(it.id, it.title, emptyList(), thumbnail = "") } }
        val song = pickSurprise(asItems(own), asItems(new), surprised + played) ?: return null
        surprised += song.id
        return byId[song.id]
    }

    /** Artists, albums and playlists found for [query], to show below the songs. */
    suspend fun search(query: String): List<MediaItem> {
        val filter = filter()
        val own = database.searchPlaylists(query, SEARCH_ITEMS).first()
        val builder = PageBuilder(MusicService.SEARCH, filter)
        val (artists, albums, playlists) = builder.quietly { feed.search(query) } ?: List(3) { emptyList() }
        builder.shelf(context.getString(R.string.artists), artists.filterIsInstance<ArtistItem>(), SEARCH_ITEMS)
        builder.shelf(context.getString(R.string.albums), albums.filterIsInstance<AlbumItem>(), SEARCH_ITEMS)
        own.forEach { playlist ->
            builder.items +=
                browsable(
                    "${MusicService.PLAYLIST}/${playlist.id}",
                    playlist.playlist.name,
                    context.resources.getQuantityString(R.plurals.n_song, playlist.songCount, playlist.songCount),
                    playlist.thumbnails.firstOrNull()?.toUri(),
                    MediaMetadata.MEDIA_TYPE_PLAYLIST,
                    context.getString(R.string.playlists),
                )
        }
        builder.shelf(context.getString(R.string.playlists), playlists.filterIsInstance<PlaylistItem>(), SEARCH_ITEMS)
        return builder.items
    }

    private suspend fun page(parentId: String): Page =
        loading.getOrPut(parentId) { Mutex() }.withLock {
            pages[parentId]
                ?.takeIf { now() - it.loadedAt < if (parentId == HISTORY || !it.complete) SHORTLY_KEPT_MS else PAGE_KEPT_MS }
                ?.let { return@withLock it }
            val page = load(parentId)
            if (page.items.isEmpty()) return@withLock pages[parentId] ?: page
            if (pages.size >= MAX_PAGES) pages.entries.minByOrNull { it.value.loadedAt }?.let { pages.remove(it.key) }
            page.also { pages[parentId] = it }
        }

    private suspend fun load(parentId: String): Page {
        val builder = PageBuilder(parentId, filter())
        val root = parentId.substringBefore('/')
        val id = parentId.substringAfter('/', "")
        when (root) {
            HOME -> builder.home()
            EXPLORE -> builder.explore()
            HISTORY -> builder.history()
            NEW_RELEASES -> builder.quietly { feed.newReleases() }?.let { builder.shelf(null, it) }
            CHARTS -> builder.quietly { feed.charts() }?.forEach { builder.shelf(it.title, it.items) }
            MOOD -> {
                val params = Uri.decode(id.substringAfter('/', "")).ifEmpty { null }
                builder.quietly { feed.mood(Uri.decode(id.substringBefore('/')), params) }?.forEach { builder.shelf(it.title, it.items) }
            }
            ONLINE_ALBUM -> builder.quietly { feed.album(id) }?.let { builder.shelf(null, it, shuffle = true) }
            ONLINE_ARTIST -> builder.quietly { feed.artist(id) }?.forEachIndexed { index, it -> builder.shelf(it.title, it.items, shuffle = index == 0) }
            MusicService.YOUTUBE_PLAYLIST -> builder.quietly { feed.playlist(id) }?.let { builder.shelf(null, it, shuffle = true) }
        }
        return Page(builder.items, builder.queues, builder.complete, now())
    }

    private suspend fun PageBuilder.home() =
        coroutineScope {
            val online = async { quietly { feed.home() } }
            val releases = async { quietly { feed.newReleases() } }

            items += playable(SURPRISE, context.getString(R.string.baaja_tv_surprise), null, drawable(R.drawable.baaja_sd_dice), null)
            val picks =
                (database.quickPicks().first() + database.forgottenFavorites().first().take(8))
                    .filter(filter::allows)
                    .distinctBy { it.id }
                    .shuffled()
                    .take(HOME_ITEMS)
            songs(context.getString(R.string.quick_picks), picks.map { it.toMediaMetadata() })

            val recently = LocalDateTime.now().minusWeeks(4)
            val keepListening = context.getString(R.string.keep_listening)
            database.mostPlayedAlbums(recently).first().forEach { album ->
                items +=
                    browsable(
                        "$ONLINE_ALBUM/${album.id}",
                        album.album.title,
                        album.artists.joinToString { it.name },
                        album.album.thumbnailUrl?.toUri(),
                        MediaMetadata.MEDIA_TYPE_ALBUM,
                        keepListening,
                    )
            }
            database.mostPlayedArtists(recently).first().filter { it.artist.isYouTubeArtist }.forEach { artist ->
                items +=
                    browsable(
                        "$ONLINE_ARTIST/${artist.id}",
                        artist.artist.name,
                        null,
                        artist.artist.thumbnailUrl?.toUri(),
                        MediaMetadata.MEDIA_TYPE_ARTIST,
                        keepListening,
                    )
            }

            val shelves = online.await()
            if (shelves == null) {
                // Without internet there is still what was downloaded.
                items.add(
                    0,
                    browsable(
                        "${MusicService.PLAYLIST}/${PlaylistEntity.DOWNLOADED_PLAYLIST_ID}",
                        context.getString(R.string.downloaded_songs),
                        null,
                        drawable(R.drawable.download),
                        MediaMetadata.MEDIA_TYPE_PLAYLIST,
                    ),
                )
            }
            shelf(context.getString(R.string.baaja_car_new_releases), releases.await().orEmpty(), HOME_ITEMS)
            shelves.orEmpty().take(HOME_SHELVES).forEach { shelf(it.title, it.items, HOME_ITEMS) }
        }

    private suspend fun PageBuilder.explore() {
        items += folder(NEW_RELEASES, context.getString(R.string.baaja_car_new_releases), R.drawable.album)
        items += folder(CHARTS, context.getString(R.string.charts), R.drawable.trending_up)
        quietly { feed.moods() }.orEmpty().forEach { group ->
            group.items.forEach { mood ->
                val path = listOfNotNull(mood.endpoint.browseId, mood.endpoint.params).joinToString("/") { Uri.encode(it) }
                items += browsable("$MOOD/$path", mood.title, null, null, MediaMetadata.MEDIA_TYPE_FOLDER_MIXED, group.title)
            }
        }
    }

    private suspend fun PageBuilder.history() {
        val today = LocalDate.now()
        val monday = today.with(DayOfWeek.MONDAY)
        database
            .historyEvents(
                tomorrowStart = today.plusDays(1).atStartOfDay(),
                todayStart = today.atStartOfDay(),
                yesterdayStart = today.minusDays(1).atStartOfDay(),
                thisMondayStart = monday.atStartOfDay(),
                lastMondayStart = monday.minusWeeks(1).atStartOfDay(),
            ).first()
            .asSequence()
            .filter { filter.allows(it.song) }
            .distinctBy { it.song.id }
            .take(HISTORY_SONGS)
            .groupBy {
                val day = it.event.timestamp.toLocalDate()
                when {
                    day >= today -> R.string.today
                    day == today.minusDays(1) -> R.string.yesterday
                    day >= monday -> R.string.this_week
                    day >= monday.minusWeeks(1) -> R.string.last_week
                    else -> R.string.baaja_car_earlier
                }
            }.forEach { (day, events) -> songs(context.getString(day), events.map { it.song.toMediaMetadata() }) }
    }

    private inner class PageBuilder(
        private val parentId: String,
        val filter: Filter,
    ) {
        val items = mutableListOf<MediaItem>()
        val queues = mutableListOf<List<SongInfo>>()

        @Volatile
        var complete = true
            private set

        /** Nothing may keep the car waiting: a page shows what has arrived in time. */
        suspend fun <T : Any> quietly(block: suspend () -> T): T? =
            try {
                withTimeoutOrNull(WAIT_MS) { block() }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                reportException(e)
                null
            }.also { if (it == null) complete = false }

        fun songs(
            title: String?,
            songs: List<SongInfo>,
        ) {
            if (songs.isEmpty()) return
            val path = "$parentId/${queues.size}"
            queues += songs
            items += songs.map { it.toCarItem(path, title) }
        }

        fun shelf(
            title: String?,
            content: List<YTItem>,
            limit: Int = Int.MAX_VALUE,
            shuffle: Boolean = false,
        ) {
            val allowed = filter.allowed(content).distinctBy { it.id }.take(limit)
            val songs =
                allowed.mapNotNull {
                    when (it) {
                        is SongItem -> it.toMediaMetadata()
                        is EpisodeItem -> it.toMediaMetadata()
                        else -> null
                    }
                }
            val path = "$parentId/${queues.size}"
            if (songs.isNotEmpty()) queues += songs
            if (shuffle && songs.size > 1) {
                items +=
                    playable("$path/${MusicService.SHUFFLE_ACTION}", context.getString(R.string.shuffle), null, drawable(R.drawable.shuffle), title)
            }
            val songsById = songs.associateBy { it.id }
            allowed.forEach { item ->
                val subtitle: String?
                val id: String
                val type: Int
                when (item) {
                    is SongItem, is EpisodeItem -> {
                        items += songsById.getValue(item.id).toCarItem(path, title)
                        return@forEach
                    }
                    is AlbumItem -> {
                        id = "$ONLINE_ALBUM/${item.browseId}"
                        subtitle = item.artists?.joinToString { it.name }
                        type = MediaMetadata.MEDIA_TYPE_ALBUM
                    }
                    is ArtistItem -> {
                        id = "$ONLINE_ARTIST/${item.id}"
                        subtitle = null
                        type = MediaMetadata.MEDIA_TYPE_ARTIST
                    }
                    is PlaylistItem -> {
                        id = "${MusicService.YOUTUBE_PLAYLIST}/${item.id}"
                        subtitle = item.author?.name
                        type = MediaMetadata.MEDIA_TYPE_PLAYLIST
                    }
                    // Podcasts have pages of their own that the car can't open yet.
                    is PodcastItem -> return@forEach
                }
                items += browsable(id, item.title, subtitle, item.thumbnail?.toUri(), type, title)
            }
        }
    }

    private class Filter(
        private val hideExplicit: Boolean,
        private val hideVideos: Boolean,
        private val hideShorts: Boolean,
        private val blocklist: ContentBlocklist,
    ) {
        fun allowed(items: List<YTItem>) =
            blocklist.filterHome(items.filterExplicit(hideExplicit).filterVideoSongs(hideVideos).filterYoutubeShorts(hideShorts))

        fun allows(song: Song) =
            !(hideExplicit && song.song.explicit) && !(hideVideos && song.song.isVideo) && !blocklist.blocks(song.toMediaMetadata())
    }

    private suspend fun filter(): Filter {
        val settings = context.dataStore.data.first()
        return Filter(
            hideExplicit = settings[HideExplicitKey] ?: true,
            hideVideos = settings[HideVideoSongsKey] ?: false || settings[MusicVideosEnabledKey] == false,
            hideShorts = settings[HideYoutubeShortsKey] ?: true,
            blocklist = context.currentContentBlocklist(),
        )
    }

    private fun SongInfo.toCarItem(
        path: String,
        group: String?,
    ) = playable("$path/$id", title, artists.joinToString { it.name }, thumbnailUrl?.toUri(), group, explicit)

    private fun playable(
        id: String,
        title: String,
        subtitle: String?,
        artwork: Uri?,
        group: String?,
        explicit: Boolean = false,
    ) = item(id, title, subtitle, artwork, MediaMetadata.MEDIA_TYPE_MUSIC, browsable = false) {
        if (group != null) putString(MediaConstants.EXTRAS_KEY_CONTENT_STYLE_GROUP_TITLE, group)
        if (explicit) putLong(MediaConstants.EXTRAS_KEY_IS_EXPLICIT, MediaConstants.EXTRAS_VALUE_ATTRIBUTE_PRESENT)
    }

    private fun browsable(
        id: String,
        title: String,
        subtitle: String?,
        artwork: Uri?,
        type: Int,
        group: String? = null,
    ) = item(id, title, subtitle, artwork, type, browsable = true) {
        if (group != null) putString(MediaConstants.EXTRAS_KEY_CONTENT_STYLE_GROUP_TITLE, group)
        putInt(MediaConstants.EXTRAS_KEY_CONTENT_STYLE_BROWSABLE, MediaConstants.EXTRAS_VALUE_CONTENT_STYLE_GRID_ITEM)
    }

    private fun folder(
        id: String,
        title: String,
        @DrawableRes icon: Int,
        songsAsGrid: Boolean = false,
    ) = item(id, title, null, drawable(icon), MediaMetadata.MEDIA_TYPE_FOLDER_MIXED, browsable = true) {
        // The library and Explore are short lists of words with an icon; covers need the grid.
        val folders = if (id == LIBRARY) MediaConstants.EXTRAS_VALUE_CONTENT_STYLE_CATEGORY_LIST_ITEM else MediaConstants.EXTRAS_VALUE_CONTENT_STYLE_GRID_ITEM
        putInt(MediaConstants.EXTRAS_KEY_CONTENT_STYLE_BROWSABLE, folders)
        putInt(
            MediaConstants.EXTRAS_KEY_CONTENT_STYLE_PLAYABLE,
            if (songsAsGrid) MediaConstants.EXTRAS_VALUE_CONTENT_STYLE_GRID_ITEM else MediaConstants.EXTRAS_VALUE_CONTENT_STYLE_LIST_ITEM,
        )
    }

    private inline fun item(
        id: String,
        title: String,
        subtitle: String?,
        artwork: Uri?,
        type: Int,
        browsable: Boolean,
        extras: Bundle.() -> Unit,
    ) = MediaItem
        .Builder()
        .setMediaId(id)
        .setMediaMetadata(
            MediaMetadata
                .Builder()
                .setTitle(title)
                .setSubtitle(subtitle)
                .setArtist(subtitle)
                .setArtworkUri(artwork)
                .setIsPlayable(!browsable)
                .setIsBrowsable(browsable)
                .setMediaType(type)
                .setExtras(Bundle().apply(extras))
                .build(),
        ).build()

    private fun drawable(
        @DrawableRes id: Int,
    ): Uri =
        Uri
            .Builder()
            .scheme(ContentResolver.SCHEME_ANDROID_RESOURCE)
            .authority(context.resources.getResourcePackageName(id))
            .appendPath(context.resources.getResourceTypeName(id))
            .appendPath(context.resources.getResourceEntryName(id))
            .build()

    companion object {
        const val HOME = "home"
        const val LIBRARY = "library"
        const val EXPLORE = "explore"
        const val HISTORY = "history"
        const val NEW_RELEASES = "new_releases"
        const val CHARTS = "charts"
        const val MOOD = "mood"
        const val ONLINE_ALBUM = "online_album"
        const val ONLINE_ARTIST = "online_artist"
        const val SURPRISE = "$HOME/surprise"

        private val wholePages = setOf(HOME, EXPLORE, HISTORY, NEW_RELEASES, CHARTS)
        private val openedPages = setOf(MOOD, ONLINE_ALBUM, ONLINE_ARTIST, MusicService.YOUTUBE_PLAYLIST)

        /** Whether [parentId] is a page of this catalog that can be opened. */
        fun isPage(parentId: String): Boolean =
            parentId in wholePages || (parentId.substringBefore('/') in openedPages && parentId.substringAfter('/', "").isNotEmpty())

        /** Whether [mediaId] is a song on one of these pages. */
        fun isSong(mediaId: String): Boolean = mediaId.count { it == '/' } >= 2 && mediaId.substringBefore('/') in wholePages + openedPages

        private const val WAIT_MS = 8_000L
        private const val PAGE_KEPT_MS = 20 * 60_000L
        private const val SHORTLY_KEPT_MS = 20_000L
        private const val MAX_PAGES = 24
        private const val HOME_ITEMS = 12
        private const val HOME_SHELVES = 8
        private const val HISTORY_SONGS = 200
        private const val SEARCH_ITEMS = 6
    }
}
