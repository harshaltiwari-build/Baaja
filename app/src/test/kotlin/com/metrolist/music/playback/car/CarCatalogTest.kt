package com.metrolist.music.playback.car

import android.app.Application
import android.content.Context
import android.os.SystemClock
import androidx.media3.common.MediaItem
import androidx.media3.session.MediaConstants
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.metrolist.innertube.models.AlbumItem
import com.metrolist.innertube.models.Artist
import com.metrolist.innertube.models.ArtistItem
import com.metrolist.innertube.models.BrowseEndpoint
import com.metrolist.innertube.models.PlaylistItem
import com.metrolist.innertube.models.SongItem
import com.metrolist.innertube.models.YTItem
import com.metrolist.innertube.pages.MoodAndGenres
import com.metrolist.music.db.InternalDatabase
import com.metrolist.music.db.MusicDatabase
import com.metrolist.music.db.entities.Event
import com.metrolist.music.db.entities.SongEntity
import com.metrolist.music.playback.MusicService
import com.metrolist.music.playback.isBrowsableMediaId
import com.metrolist.music.utils.NewReleaseFinder
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.IOException
import java.time.LocalDateTime

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [33], application = Application::class)
class CarCatalogTest {
    private val context = ApplicationProvider.getApplicationContext<Context>()
    private lateinit var internal: InternalDatabase
    private lateinit var database: MusicDatabase
    private lateinit var feed: FakeFeed
    private lateinit var catalog: CarCatalog

    private fun song(
        id: String,
        explicit: Boolean = false,
    ) = SongItem(id, "Song $id", listOf(Artist("Singer", "UC1")), duration = 200, thumbnail = "https://x/$id.jpg", explicit = explicit)

    private val album = AlbumItem("MPRE1", "OLAK1", title = "An album", artists = listOf(Artist("Singer", "UC1")), thumbnail = "https://x/a.jpg")
    private val playlist = PlaylistItem("PL1", "A playlist", null, null, null, null, null, null)
    private val artist = ArtistItem("UC1", "Singer", null, shuffleEndpoint = null, radioEndpoint = null)

    private inner class FakeFeed : CarFeed(NewReleaseFinder(context, database)) {
        var online = true
        var asked = 0

        private fun <T> answer(value: T): T {
            asked++
            return if (online) value else throw IOException("offline")
        }

        override suspend fun home() = answer(listOf(CarShelf("For you", listOf(song("h1"), song("h2"), song("h3", explicit = true), playlist, album)), CarShelf("More", listOf(song("m1")))))

        override suspend fun newReleases(): List<YTItem> = answer(listOf(album, song("n1")))

        override suspend fun charts() = answer(listOf(CarShelf("Top songs", (1..5).map { song("c$it") })))

        override suspend fun moods() = answer(listOf(MoodAndGenres("Moods", listOf(MoodAndGenres.Item("Chill", 0, BrowseEndpoint("FEmood", "a/b%3D="))))))

        override suspend fun mood(
            browseId: String,
            params: String?,
        ) = answer(listOf(CarShelf("$browseId $params", listOf(playlist))))

        override suspend fun album(id: String): List<YTItem> = answer((1..3).map { song("$id-$it") })

        override suspend fun artist(id: String) = answer(listOf(CarShelf("Songs", listOf(song("t1"), song("t2"))), CarShelf("Albums", listOf(album))))

        override suspend fun playlist(id: String): List<YTItem> = answer((1..120).map { song("p$it") })

        override suspend fun search(query: String) = answer(listOf(listOf(artist), listOf<YTItem>(album), listOf<YTItem>(playlist)))
    }

    @Before
    fun setUp() {
        internal = Room.inMemoryDatabaseBuilder(context, InternalDatabase::class.java).allowMainThreadQueries().build()
        database = MusicDatabase(internal)
        feed = FakeFeed()
        catalog = CarCatalog(context, database, feed)
    }

    @After
    fun tearDown() = internal.close()

    private fun played(
        id: String,
        daysAgo: Long,
    ) {
        internal.dao.insert(SongEntity(id, "Song $id", inLibrary = LocalDateTime.now()))
        internal.dao.insert(Event(songId = id, timestamp = LocalDateTime.now().minusDays(daysAgo), playTime = 60_000))
    }

    private val MediaItem.group get() = mediaMetadata.extras?.getString(MediaConstants.EXTRAS_KEY_CONTENT_STYLE_GROUP_TITLE)

    @Test
    fun `the car gets no more than the four tabs it can show, and all can be opened`() {
        val tabs = catalog.tabs()
        assertEquals(listOf("Home", "Library", "Explore", "History"), tabs.map { it.mediaMetadata.title.toString() })
        tabs.forEach { assertTrue(it.mediaId, isBrowsableMediaId(it.mediaId)) }
    }

    @Test
    fun `everything that looks like a folder opens, and everything else plays`() =
        runBlocking {
            val seen = mutableSetOf<String>()
            val waiting = ArrayDeque(listOf(CarCatalog.HOME, CarCatalog.EXPLORE, CarCatalog.NEW_RELEASES, CarCatalog.CHARTS))
            while (waiting.isNotEmpty()) {
                val page = waiting.removeFirst()
                if (!seen.add(page)) continue
                val items = catalog.children(page)
                assertTrue("$page is empty", items.isNotEmpty())
                items.forEach { item ->
                    if (item.mediaMetadata.isBrowsable == true) {
                        assertTrue(item.mediaId, isBrowsableMediaId(item.mediaId))
                        waiting += item.mediaId
                    } else if (item.mediaId != CarCatalog.SURPRISE) {
                        assertTrue(item.mediaId, CarCatalog.isSong(item.mediaId))
                        val queue = catalog.queue(item.mediaId)
                        assertNotNull(item.mediaId, queue)
                        val id = item.mediaId.substringAfterLast('/')
                        if (id != MusicService.SHUFFLE_ACTION) assertEquals(id, queue!!.items[queue.startIndex].mediaId)
                    }
                }
            }
            assertTrue(seen.any { it.startsWith(CarCatalog.MOOD) })
            assertTrue(seen.any { it.startsWith(CarCatalog.ONLINE_ALBUM) })
            assertTrue(seen.any { it.startsWith(MusicService.YOUTUBE_PLAYLIST) })
        }

    @Test
    fun `a song plays together with the shelf it is on, without explicit songs`() =
        runBlocking {
            val item = catalog.children(CarCatalog.HOME).single { it.mediaId.endsWith("/h2") }
            assertEquals("For you", item.group)
            val queue = catalog.queue(item.mediaId)!!
            assertEquals(listOf("h1", "h2"), queue.items.map { it.mediaId })
            assertEquals(1, queue.startIndex)
        }

    @Test
    fun `a mood keeps its address, whatever is in it`() =
        runBlocking {
            val mood = catalog.children(CarCatalog.EXPLORE).single { it.mediaMetadata.title == "Chill" }
            assertEquals("Moods", mood.group)
            assertEquals("FEmood a/b%3D=", catalog.children(mood.mediaId).single().group)
        }

    @Test
    fun `a page is asked for once, however often the car comes back to it`() =
        runBlocking {
            val id = "${MusicService.YOUTUBE_PLAYLIST}/PL1"
            val first = catalog.children(id).map { it.mediaId }
            assertEquals(121, first.size)
            assertEquals(first, catalog.children(id).map { it.mediaId })
            catalog.queue(first.last())
            assertEquals(1, feed.asked)
        }

    @Test
    fun `without internet Home starts with the downloads, and comes back by itself`() =
        runBlocking {
            feed.online = false
            val offline = catalog.children(CarCatalog.EXPLORE)
            assertEquals(listOf(CarCatalog.NEW_RELEASES, CarCatalog.CHARTS), offline.map { it.mediaId })
            assertEquals("Downloaded songs", catalog.children(CarCatalog.HOME).first().mediaMetadata.title)
            assertTrue(catalog.children(CarCatalog.CHARTS).isEmpty())
            feed.online = true
            catalog.now = { SystemClock.elapsedRealtime() + 60_000 }
            assertEquals(5, catalog.children(CarCatalog.CHARTS).size)
            assertTrue(catalog.children(CarCatalog.EXPLORE).any { it.mediaMetadata.title == "Chill" })
            assertTrue(catalog.children(CarCatalog.HOME).any { it.group == "For you" })
        }

    @Test
    fun `history is grouped by day and plays from the song on`() =
        runBlocking {
            played("old", 60)
            played("new", 0)
            played("before", 1)
            val items = catalog.children(CarCatalog.HISTORY)
            assertEquals(listOf("Song new", "Song before", "Song old"), items.map { it.mediaMetadata.title.toString() })
            assertEquals(listOf("Today", "Yesterday", "Earlier"), items.map { it.group })
            assertEquals("old", catalog.queue(items.last().mediaId)!!.items.first().mediaId)
        }

    @Test
    fun `surprise me doesn't repeat itself`() =
        runBlocking {
            played("yesterday", 1)
            val songs = (1..4).map { catalog.surprise()!!.id }
            assertEquals(4, songs.toSet().size)
            assertFalse("yesterday" in songs)
        }

    @Test
    fun `search finds more than songs`() =
        runBlocking {
            val found = catalog.search("AC/DC")
            assertEquals(listOf("Artists", "Albums", "Playlists"), found.map { it.group })
            found.forEach { assertTrue(isBrowsableMediaId(it.mediaId)) }
        }
}
