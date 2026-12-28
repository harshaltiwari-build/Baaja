/**
 * Baaja Project (C) 2026
 * Licensed under GPL-3.0 | See git history for contributors
 */

package com.metrolist.music.ui

import android.content.Context
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material3.Surface
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTouchInput
import androidx.media3.database.StandaloneDatabaseProvider
import androidx.media3.datasource.cache.NoOpCacheEvictor
import androidx.media3.datasource.cache.SimpleCache
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.metrolist.innertube.models.Artist
import com.metrolist.innertube.models.SongItem
import com.metrolist.music.LocalDownloadUtil
import com.metrolist.music.db.InternalDatabase
import com.metrolist.music.db.MusicDatabase
import com.metrolist.music.playback.DownloadUtil
import com.metrolist.music.ui.screens.playlist.playlistSuggestions
import com.metrolist.music.ui.theme.BaajaTheme
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [33], application = android.app.Application::class, qualifiers = "w390dp-h700dp-xhdpi")
class PlaylistSuggestionsScreenTest {
    @get:Rule
    val compose = createComposeRule()

    @get:Rule
    val folder = TemporaryFolder()

    private lateinit var database: InternalDatabase
    private lateinit var caches: List<SimpleCache>
    private lateinit var downloadUtil: DownloadUtil

    private var suggestions by mutableStateOf(emptyList<SongItem>())
    private var isLoading by mutableStateOf(false)
    private var added by mutableStateOf(emptySet<String>())
    private val events = mutableListOf<String>()

    @Before
    fun setUp() {
        val context = ApplicationProvider.getApplicationContext<Context>()
        database = Room.inMemoryDatabaseBuilder(context, InternalDatabase::class.java).allowMainThreadQueries().build()
        val provider = StandaloneDatabaseProvider(context)
        caches = List(2) { SimpleCache(folder.newFolder(), NoOpCacheEvictor(), provider) }
        downloadUtil = DownloadUtil(context, MusicDatabase(database), provider, caches[0], caches[1])
    }

    @After
    fun tearDown() {
        caches.forEach { it.release() }
        database.close()
    }

    private fun song(
        id: String,
        title: String,
    ) = SongItem(id = id, title = title, artists = listOf(Artist("Arijit Singh", null)), duration = 240, thumbnail = "")

    private fun show() =
        compose.setContent {
            CompositionLocalProvider(LocalDownloadUtil provides downloadUtil) {
                BaajaTheme(darkTheme = false) {
                    Surface {
                        Box {
                            LazyColumn {
                                playlistSuggestions(
                                    suggestions = suggestions,
                                    isLoading = isLoading,
                                    addedIds = added,
                                    playingId = null,
                                    isPlaying = false,
                                    onLoad = { events += "load" },
                                    onShowOthers = { events += "others" },
                                    onAdd = { events += "add ${it.id}" },
                                    onPlay = { events += "play ${it.id}" },
                                    onShowMenu = { events += "menu ${it.id}" },
                                )
                            }
                        }
                    }
                }
            }
        }

    @Test
    fun `looks songs up once and shows nothing until there are some`() {
        show()
        compose.waitForIdle()
        assertEquals(listOf("load"), events)
        compose.onNodeWithText("Songs that fit").assertDoesNotExist()
        suggestions = listOf(song("a", "Kesariya"))
        compose.onNodeWithText("Songs that fit").assertExists()
        assertEquals(listOf("load"), events)
    }

    @Test
    fun `every control does its own job, and an added song can't be added twice`() {
        suggestions = listOf(song("a", "Kesariya"), song("b", "Raabta"))
        show()
        compose.onNodeWithContentDescription("Add Kesariya to this playlist").assertIsEnabled().performClick()
        compose.onNodeWithText("Raabta").performClick()
        compose.onNodeWithText("Raabta").performTouchInput { longClick() }
        compose.onNodeWithText("Show others").performClick()
        assertEquals(listOf("add a", "play b", "menu b", "others"), events)
        added = setOf("a")
        compose.onNodeWithContentDescription("Kesariya is in this playlist").assertIsNotEnabled()
        compose.onNodeWithContentDescription("Add Raabta to this playlist").assertIsEnabled()
        isLoading = true
        compose.onNodeWithText("Show others").assertIsNotEnabled()
    }
}
