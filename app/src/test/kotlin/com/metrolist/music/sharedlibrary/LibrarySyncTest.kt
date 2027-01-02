package com.metrolist.music.sharedlibrary

import android.app.Application
import android.content.Context
import androidx.datastore.preferences.core.edit
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.metrolist.music.constants.BaajaProfileNameKey
import com.metrolist.music.constants.DarkModeKey
import com.metrolist.music.constants.HideExplicitKey
import com.metrolist.music.constants.PauseListenHistoryKey
import com.metrolist.music.constants.SeekDurationSecondsKey
import com.metrolist.music.db.InternalDatabase
import com.metrolist.music.db.MusicDatabase
import com.metrolist.music.db.entities.ArtistEntity
import com.metrolist.music.db.entities.Event
import com.metrolist.music.db.entities.PlaylistEntity
import com.metrolist.music.db.entities.PlaylistSongMap
import com.metrolist.music.models.MediaMetadata
import com.metrolist.music.sharedlibrary.LibraryMerge.item
import com.metrolist.music.ui.screens.settings.HiddenHomeSectionsKey
import com.metrolist.music.utils.blockArtist
import com.metrolist.music.utils.currentContentBlocklist
import com.metrolist.music.utils.dataStore
import com.metrolist.music.utils.hideFromHome
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.time.LocalDateTime
import java.time.ZoneId
import java.util.TimeZone

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [33], application = Application::class)
class LibrarySyncTest {
    private val context: Context = ApplicationProvider.getApplicationContext()
    private val zone = TimeZone.getDefault()
    private lateinit var room: InternalDatabase
    private lateinit var database: MusicDatabase
    private var now = 1_800_000_000_000L

    @Before
    fun setUp() {
        room = Room.inMemoryDatabaseBuilder(context, InternalDatabase::class.java).allowMainThreadQueries().build()
        database = MusicDatabase(room)
        runBlocking { context.dataStore.edit { it.clear() } }
    }

    @After
    fun tearDown() {
        room.close()
        TimeZone.setDefault(zone)
    }

    private fun sync() = LibrarySync(LibraryStore(context, database, youTube = false), now)

    private fun file(
        lists: String,
        songs: String = "{}",
    ): LibraryFile {
        val parsed = Json.parseToJsonElement(lists) as JsonObject
        return LibraryFile(
            parsed.mapValues { (_, list) -> (list as JsonObject).mapValues { it.value as JsonArray } },
            Json.parseToJsonElement(songs) as JsonObject,
        )
    }

    private fun song(id: String) = MediaMetadata(id = id, title = "Song $id", artists = listOf(MediaMetadata.Artist("UC$id", "Artist $id")), duration = 200)

    private fun LibraryFile.live(list: String) = lists[list].orEmpty().filterValues { it.item != null }.keys

    @Test
    fun `everything on the phone goes to an empty shared library, and then there is nothing left to do`() =
        runBlocking {
            database.insert(ArtistEntity("UCone", "One", bookmarkedAt = LocalDateTime.now()))
            database.insert(ArtistEntity("UCtwo", "Two"))
            database.insert(PlaylistEntity(id = "LPmine", name = "Mine", bookmarkedAt = LocalDateTime.now()))
            database.insert(song("s1"))
            database.insert(PlaylistSongMap(playlistId = "LPmine", songId = "s1", position = 0))
            database.insert(PlaylistEntity(name = "Own", browseId = "PLown1234567890", bookmarkedAt = LocalDateTime.now()))
            database.insert(PlaylistEntity(name = "Theirs", browseId = "RDCLAKtheirs12345", isEditable = false, bookmarkedAt = LocalDateTime.now()))
            database.insert(Event(songId = "s1", timestamp = LocalDateTime.of(2026, 12, 1, 10, 0), playTime = 61_400))
            context.blockArtist("UCbad", "Bad")
            context.hideFromHome("PLhide1234567890", "Hidden")

            val first = sync().run(null, LibraryFile())
            val file = first.file!!
            assertEquals(setOf("UCone"), file.live("artists"))
            assertEquals("only playlists that aren't on YouTube", setOf("LPmine"), file.live("playlists"))
            assertEquals(setOf("VLRDCLAKtheirs12345"), file.live("saved"))
            assertEquals(setOf("UCbad"), file.live("blocked"))
            assertEquals(setOf("VLPLhide1234567890"), file.live("hidden"))
            val at = LocalDateTime.of(2026, 12, 1, 10, 0).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()
            assertEquals(Json.parseToJsonElement("""["s1",$at,61]"""), file.lists.getValue("plays").getValue("$at").item)
            assertEquals(setOf("s1"), file.songs.keys)
            assertFalse("liked songs go through YouTube", "liked" in file.lists)

            assertFalse(sync().changedHere(first.known))
            now += 1000
            val second = sync().run(first.known, file)
            assertNull(second.file)
            assertEquals(first.known, second.known)
        }

    @Test
    fun `a TV that joins takes over the shared settings instead of spreading its own`() =
        runBlocking {
            context.dataStore.edit { it[HideExplicitKey] = true }
            val cloud = file("""{"settings":{"hideExplicit":[5,false],"similar":[5,false]}}""")
            val joined = LibrarySync(LibraryStore(context, database, youTube = false), now, settingsFromHere = false).run(null, cloud)
            assertEquals(false, context.dataStore.data.first()[HideExplicitKey])
            assertEquals(JsonPrimitive(false), (joined.file ?: cloud).lists.getValue("settings").getValue("hideExplicit").item)
            assertEquals(JsonPrimitive(false), (joined.file ?: cloud).lists.getValue("settings").getValue("similar").item)
        }

    @Test
    fun `what the website has comes to the phone, and what only it knows stays in the file`() =
        runBlocking {
            val cloud =
                file(
                    """{"artists":{"UCweb":[5,{"type":"artist","id":"UCweb","title":"Web","folder":"f","at":1700000000000}]},
                    "playlists":{"yt:PLown":[5,{"id":"x","name":"Own","songs":[]}],
                      "11aa":[5,{"id":"11aa","name":"From web","at":1700000000000,"songs":[{"type":"song","id":"w1","title":"W1","artists":[{"name":"A","id":"UCa"}],"duration":180.0,"explicit":true,"playId":"p"}]}]},
                    "saved":{"VLRDCLAKx123456789":[5,{"type":"playlist","id":"VLRDCLAKx123456789","title":"Hits","thumb":"t"}],"MPSPpod":[5,{"type":"podcast","id":"MPSPpod","title":"Pod","subtitle":"Host"}]},
                    "pins":{"w1":[5,{"type":"song","id":"w1","title":"W1","artists":[{"name":"A","id":"UCa"}],"at":3}],"11aa":[5,{"type":"playlist","id":"11aa","title":"From web"}]},
                    "blocked":{"UCbad":[5,{"type":"artist","id":"UCbad","title":"Bad"}]},
                    "liked":{"w1":[5,{"id":"w1"}]},"folders":{"f":[5,{"id":"f","name":"F"}]},
                    "settings":{"theme":[5,"light"],"wavy":[5,false]},
                    "plays":{"1700000000000":[5,["w1",1700000000000,42]]}}""",
                    """{"w1":{"type":"song","id":"w1","title":"W1","artists":[{"name":"A","id":"UCa"}],"duration":180}}""",
                )
            context.dataStore.edit {
                it[DarkModeKey] = "ON"
                it[HideExplicitKey] = false
            }
            val result = sync().run(null, cloud)
            assertFalse(result.known.unfinished)
            assertNotNull(database.artistEntity("UCweb")!!.bookmarkedAt)
            val playlist = database.playlist("11aa").first()!!.playlist
            assertEquals("From web", playlist.name)
            assertNotNull(playlist.bookmarkedAt)
            assertEquals(listOf("w1"), database.playlistSongs("11aa").first().map { it.map.songId })
            assertEquals("Hits", database.playlistByBrowseId("RDCLAKx123456789").first()!!.playlist.name)
            assertNotNull(database.podcast("MPSPpod").first()!!.bookmarkedAt)
            assertEquals(listOf("SONG", "LOCAL_PLAYLIST"), database.speedDialDao.getAll().first().sortedByDescending { it.type }.map { it.type })
            assertEquals(listOf("UCbad"), context.currentContentBlocklist().blockedArtists.map { it.id })
            assertEquals(listOf(42_000L), database.sharedLibraryDao.plays(10).map { it.playTime })
            assertNull("a playlist from YouTube comes from YouTube", database.playlistByBrowseId("PLown").first())

            val file = result.file!!
            assertEquals("the settings of the phone win", JsonPrimitive("dark"), file.lists.getValue("settings").getValue("theme").item)
            assertEquals(JsonPrimitive(false), file.lists.getValue("settings").getValue("hideExplicit").item)
            for (list in listOf("artists", "saved", "playlists", "pins", "blocked", "liked", "folders", "plays")) {
                assertEquals(list, cloud.lists[list], file.lists[list])
            }
            assertEquals(cloud.lists.getValue("settings")["wavy"], file.lists.getValue("settings")["wavy"])

            now += 200_000
            assertFalse(sync().changedHere(result.known))
            assertNull(sync().run(result.known, file).file)
        }

    @Test
    fun `changes go both ways after that`() =
        runBlocking {
            database.insert(ArtistEntity("UCone", "One", bookmarkedAt = LocalDateTime.now()))
            database.insert(ArtistEntity("UCtwo", "Two", bookmarkedAt = LocalDateTime.now()))
            val first = sync().run(null, LibraryFile())

            now += 200_000
            database.update(database.artistEntity("UCone")!!.copy(bookmarkedAt = null))
            context.dataStore.edit { it[PauseListenHistoryKey] = true }
            assertTrue(sync().changedHere(first.known))
            val there = first.file!!.lists.toMutableMap()
            there["artists"] = there.getValue("artists") + ("UCtwo" to JsonArray(listOf(JsonPrimitive(now + 5))))
            there["settings"] = there.getValue("settings") + ("theme" to Json.parseToJsonElement("[${now + 5},\"light\"]") as JsonArray)
            val second = sync().run(first.known, LibraryFile(there, first.file.songs))
            assertNull(database.artistEntity("UCtwo")!!.bookmarkedAt)
            assertEquals("OFF", context.dataStore.data.first()[DarkModeKey])
            assertEquals(emptySet<String>(), second.file!!.live("artists"))
            assertEquals(JsonPrimitive(false), second.file.lists.getValue("settings").getValue("history").item)
        }

    @Test
    fun `travelling does not change the history`() =
        runBlocking {
            TimeZone.setDefault(TimeZone.getTimeZone("Asia/Kolkata"))
            database.insert(song("s1"))
            database.insert(Event(songId = "s1", timestamp = LocalDateTime.of(2026, 12, 1, 10, 0), playTime = 60_000))
            val first = sync().run(null, LibraryFile())
            TimeZone.setDefault(TimeZone.getTimeZone("Europe/London"))
            now += 1000
            assertFalse(sync().changedHere(first.known))
            val at = first.file!!.live("plays").single()
            val there = first.file.lists + ("plays" to mapOf(at to Json.parseToJsonElement("[$now,[\"s1\",$at,90]]") as JsonArray))
            val second = sync().run(first.known, LibraryFile(there, first.file.songs))
            assertNull(second.file)
            assertEquals(listOf(90_000L), database.sharedLibraryDao.plays(10).map { it.playTime })
        }

    @Test
    fun `only the newest plays are shared, and older ones stay on the phone`() =
        runBlocking {
            database.insert(song("s1"))
            val start = LocalDateTime.of(2026, 1, 1, 0, 0)
            val most = LibraryStore.MOST_PLAYS
            database.withTransaction { repeat(most + 50) { insert(Event(songId = "s1", timestamp = start.plusMinutes(it.toLong()), playTime = 30_000)) } }
            val first = sync().run(null, LibraryFile())
            assertEquals(most, first.file!!.live("plays").size)
            database.insert(Event(songId = "s1", timestamp = start.plusDays(300), playTime = 30_000))
            now += 1000
            val second = sync().run(first.known, first.file)
            assertEquals(most, second.file!!.lists.getValue("plays").size)
            assertEquals(most + 51, database.sharedLibraryDao.plays(99_999).size)
            now += 1000
            assertNull(sync().run(second.known, second.file).file)
        }

    @Test
    fun `a sync with YouTube that is too early to know does not take a new artist away everywhere`() =
        runBlocking {
            val cloud = file("""{"artists":{"UCweb":[5,{"type":"artist","id":"UCweb","title":"Web"}]}}""")
            val first = sync().run(null, cloud)
            database.update(database.artistEntity("UCweb")!!.copy(bookmarkedAt = null))
            now += 30_000
            assertTrue(sync().changedHere(first.known))
            val second = sync().run(first.known, first.file!!)
            assertNull(second.file)
            assertNotNull(database.artistEntity("UCweb")!!.bookmarkedAt)
        }

    @Test
    fun `settings become what the other side can have`() =
        runBlocking {
            context.dataStore.edit {
                it[SeekDurationSecondsKey] = 25
                it[HiddenHomeSectionsKey] = setOf("speed_dial", "quick_picks")
            }
            val first = sync().run(null, file("""{"settings":{"homeOff":[5,["fresh","moods"]],"name":[5,"Asha"],"seekStep":[5,10]}}"""))
            val settings = first.file!!.lists.getValue("settings")
            assertEquals(Json.parseToJsonElement("""["fresh","dial"]"""), settings.getValue("homeOff").item)
            assertEquals(JsonPrimitive(30), settings.getValue("seekStep").item)
            assertEquals("Asha", context.dataStore.data.first()[BaajaProfileNameKey])
            assertFalse("a setting that was never chosen is not sent", "languages" in settings)
            now += 1000
            assertNull(sync().run(first.known, first.file).file)
            now += 1000
            val there = settings + ("homeOff" to Json.parseToJsonElement("[$now,[\"moods\"]]") as JsonArray)
            sync().run(first.known, LibraryFile(first.file.lists + ("settings" to there)))
            assertEquals(setOf("quick_picks", "mood_and_genres"), context.dataStore.data.first()[HiddenHomeSectionsKey])
        }
}
