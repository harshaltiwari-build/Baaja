package com.metrolist.music.tv

import android.graphics.Bitmap
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.isFocused
import androidx.compose.ui.test.isDialog
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performKeyInput
import androidx.compose.ui.test.pressKey
import androidx.media3.common.Player
import androidx.test.platform.app.InstrumentationRegistry
import com.metrolist.music.lyrics.LyricsEntry
import com.metrolist.music.models.MediaMetadata
import com.metrolist.music.ui.theme.BaajaTheme
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.ExternalResource
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File

private const val FULL_HD = "w960dp-h540dp-land-television-xhdpi"
private const val HD = "w961dp-h541dp-land-television-tvdpi"
private const val BOX_WITHOUT_DENSITY = "w1920dp-h1080dp-land-television-mdpi"
private const val WIDE_PROJECTOR = "w1280dp-h540dp-land-television-xhdpi"
private const val OLD_SHAPE = "w1024dp-h768dp-land-television-mdpi"

@OptIn(ExperimentalTestApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [33], application = android.app.Application::class, qualifiers = FULL_HD)
class TvScreensTest {
    /** A remote is no touch screen, and Compose only lets buttons have the focus away from one. */
    @get:Rule(order = 0)
    val remote =
        object : ExternalResource() {
            override fun before() = InstrumentationRegistry.getInstrumentation().setInTouchMode(false)
        }

    @get:Rule(order = 1)
    val compose = createComposeRule()

    private fun song(
        number: Int,
        title: String = "Song number $number",
    ) = MediaMetadata("s$number", title, listOf(MediaMetadata.Artist("UC$number", "Artist $number")), 180 + number).toTvItem()

    private fun album(number: Int) = TvItem("al$number", "An album with quite a long name $number", "Artist $number", null, route = "album/al$number")

    private val songs = List(30, ::song)
    private val moods = listOf("Chill", "Commute", "Energize", "Feel good", "Focus", "Party", "Romance", "Sad").map { TvMood(it, "mood/$it") }
    private var went = ""
    private var query by mutableStateOf("")
    private var typing by mutableStateOf(false)
    private val rows =
        listOf(
            TvRow("quick", "Quick picks", songs.take(12)),
            TvRow("albums", "New releases", List(12, ::album)),
            TvRow("artists", "Artists", List(12) { TvItem("ar$it", "Artist $it", "", null, round = true, route = "artist/ar$it") }),
        )

    private fun show(
        place: TvPlace? = TvPlace.HOME,
        rail: Boolean = true,
        dark: Boolean = true,
        playing: Boolean = true,
        content: @Composable () -> Unit,
    ) {
        compose.setContent {
            BaajaTheme(darkTheme = dark) {
                TvFitScreen {
                    CompositionLocalProvider(LocalTvFocus provides remember { TvFocusMemory().apply { settled = place == TvPlace.SEARCH } }) {
                        TvFrame(
                            showRail = rail,
                            place = place,
                            nowPlaying = songs[3].takeIf { playing },
                            accountImage = null,
                            search = TvSearchBar(query, { query = it }, { went = it }, typing, { typing = it }, onVoice = {}).takeIf { place == TvPlace.SEARCH },
                            onPlace = { went = it.route },
                        ) { content() }
                    }
                }
            }
        }
        compose.waitForIdle()
    }

    private fun picture(
        name: String,
        window: SemanticsMatcher = isRoot(),
    ) {
        val folder = File(System.getProperty("user.dir"), "build/tv-pictures").apply { mkdirs() }
        val image = compose.onAllNodes(window).onFirst().captureToImage().asAndroidBitmap()
        File(folder, "$name.png").outputStream().use { image.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }

    private fun focused(): String =
        compose.onAllNodes(isFocused()).fetchSemanticsNodes().lastOrNull()?.config?.let { config ->
            config.getOrElseNullable(SemanticsProperties.ContentDescription) { null }?.joinToString()
                ?: config.getOrElseNullable(SemanticsProperties.Text) { null }?.joinToString { it.text }
        } ?: "nothing"

    private fun press(key: Key) {
        compose.onAllNodes(isFocused()).onFirst().performKeyInput { pressKey(key) }
        compose.waitForIdle()
    }

    private val page get() = TvHomePage(songs.drop(12).take(11), moods, rows)

    private fun home(
        actions: TvActions = TvActions(),
        dark: Boolean = true,
        playing: Boolean = true,
        onSurprise: () -> Unit = {},
    ) = show(dark = dark, playing = playing) {
        TvHomeContent(page, failed = false, finding = false, actions, { went = it.title }, onSurprise, {}, {})
    }

    private fun state(timed: Boolean = true) =
        TvPlayerState(
            song = song(3, "A song with a title that is too long to fit on one line"),
            playing = true,
            liked = true,
            repeat = Player.REPEAT_MODE_ALL,
            durationMs = 200_000,
            queue = songs,
            queueIndex = 3,
            lyrics = List(20) { LyricsEntry(if (timed) it * 10_000L else 0, "This is line $it of the song") },
            lyricsTimed = timed,
        )

    private fun player(
        timed: Boolean = true,
        actions: TvPlayerActions = TvPlayerActions(),
    ) = show(TvPlace.PLAYER, rail = false) {
        TvPlayerContent(
            state(timed),
            position = { 65_000 },
            actions,
        )
    }

    @Test
    fun `home starts on the first shortcut and the remote walks down the rows`() {
        var opened: TvItem? = null
        home(TvActions(open = { opened = it }))
        picture("home")
        assertTrue(focused(), focused().startsWith("Song number 12"))
        press(Key.DirectionRight)
        press(Key.DirectionRight)
        picture("home-third-card")
        assertTrue(focused(), focused().startsWith("Song number 14"))
        press(Key.DirectionDown)
        picture("moods")
        press(Key.DirectionDown)
        picture("home-row")
        assertTrue(focused(), focused().startsWith("Song number"))
        press(Key.DirectionDown)
        assertTrue(focused(), focused().startsWith("An album"))
        press(Key.DirectionCenter)
        assertEquals("al", opened?.id?.take(2))
        press(Key.DirectionDown)
        picture("home-last-row")
        assertTrue(focused(), focused().startsWith("Artist"))
    }

    @Test
    fun `surprise me and the moods`() {
        var surprised = false
        home(playing = false, onSurprise = { surprised = true })
        press(Key.DirectionDown)
        picture("surprise")
        assertEquals("Surprise me", focused())
        press(Key.DirectionCenter)
        assertTrue(surprised)
        press(Key.DirectionRight)
        press(Key.DirectionCenter)
        assertEquals("Chill", went)
    }

    @Test
    fun `the bar opens where the viewer is and gives the page its place back`() {
        home()
        press(Key.DirectionRight)
        val left = focused()
        press(Key.DirectionLeft)
        press(Key.DirectionLeft)
        compose.mainClock.advanceTimeBy(500)
        picture("bar")
        assertEquals("Home", focused())
        press(Key.DirectionDown)
        press(Key.DirectionDown)
        assertEquals("Playing", focused())
        press(Key.DirectionCenter)
        assertEquals("player", went)
        press(Key.DirectionRight)
        assertTrue("$left -> ${focused()}", focused().startsWith("Song number"))
    }

    @Test
    fun `what Home keeps comes back as it was`() {
        val json = Json { ignoreUnknownKeys = true }
        val back = json.decodeFromString<TvHomePage>(json.encodeToString(page))
        assertEquals(page, back)
    }

    @Test
    fun `a fresh Home replaces the kept one only while nobody has chosen anything`() {
        val kept = TvHomePage(rows = rows.take(1))
        val fresh = TvHomePage(rows = rows)
        val watched = TvHomeSwap(kept)
        assertEquals(kept, watched.page(fresh))
        watched.freshArrived(TvFocusMemory())
        assertEquals(fresh, watched.page(fresh))

        val used = TvHomeSwap(kept)
        used.touched()
        used.freshArrived(TvFocusMemory())
        assertEquals(rows.map { it.title }, used.page(fresh).rows.map { it.title })
        assertEquals(kept.rows.first(), used.page(fresh).rows.first())
    }

    @Test
    fun `the first shortcut keeps the remote when Home changes`() {
        val memory = TvFocusMemory()
        var shown by mutableStateOf(page.copy(rows = emptyList()))
        show {
            CompositionLocalProvider(LocalTvFocus provides memory) { TvHomeContent(shown, false, false, TvActions(), {}, {}, {}, {}) }
        }
        assertTrue(focused(), focused().startsWith("Song number 12"))
        memory.restart()
        shown = page
        compose.waitForIdle()
        assertTrue(memory.settled)
        memory.restart()
        shown = page.copy(shortcuts = songs.take(5))
        compose.waitForIdle()
        assertTrue(focused(), focused().startsWith("Song number 0"))

        press(Key.DirectionLeft)
        val inBar = focused()
        memory.leave()
        memory.restart()
        shown = page
        compose.waitForIdle()
        assertEquals(inBar, focused())
    }

    @Test
    fun `holding OK opens the menu of a card`() {
        var choices = 0
        show {
            TvDialog("Song number 1", listOf(TvChoice("Play") { choices++ }, TvChoice("Play next") {}, TvChoice("Add to queue") {}), onDismiss = {})
        }
        picture("menu", isDialog())
        assertEquals("Play", focused())
        press(Key.DirectionCenter)
        assertEquals(1, choices)
    }

    @Test
    fun `an album lists its songs`() {
        var played = -1
        show(place = null) { TvCollectionContent("The name of the album", "Artist 1 · 2026", null, songs, "s2", TvActions(playAll = { _, _, start, _ -> played = start })) }
        picture("album")
        assertEquals("Play", focused())
        press(Key.DirectionRight)
        press(Key.DirectionDown)
        press(Key.DirectionCenter)
        assertTrue("$played", played >= 0)
    }

    @Test
    fun `an artist`() {
        show(place = null) { TvArtistContent("Artist 1", null, "1.2M monthly listeners", rows, TvActions()) }
        picture("artist")
        assertEquals("Play", focused())
    }

    @Test
    fun `the library`() {
        var tab by mutableStateOf(TvLibraryTab.ALBUMS)
        show(TvPlace.LIBRARY) { TvLibraryContent(tab, { tab = it }, if (tab == TvLibraryTab.LIKED) songs else List(20, ::album), true, null, TvActions()) }
        picture("library-albums")
        tab = TvLibraryTab.LIKED
        compose.waitForIdle()
        picture("library-liked")
    }

    @Test
    fun `search`() {
        show(TvPlace.SEARCH) {
            TvSearchContent(false, listOf("lofi beats", "old hindi songs"), List(5) { "Popular $it" }, songs.take(6), {}, TvActions())
        }
        picture("search")
        assertEquals("Search", focused())
        press(Key.DirectionDown)
        assertEquals("lofi beats", focused())
        press(Key.DirectionUp)
        press(Key.DirectionCenter)
        assertTrue(typing)
        picture("search-typing")
    }

    @Test
    fun `the player's buttons rest while nobody uses the remote`() {
        var paused = 0
        player(actions = TvPlayerActions(playPause = { paused++ }))
        compose.mainClock.advanceTimeBy(10_000)
        picture("player-resting")
        press(Key.DirectionCenter)
        assertEquals(0, paused)
        press(Key.DirectionCenter)
        assertEquals(1, paused)
    }

    @Test
    fun `the player seeks with left and right`() {
        var sought = -1L
        player(actions = TvPlayerActions(seekTo = { sought = it }))
        picture("player")
        assertEquals("Pause", focused())
        press(Key.DirectionUp)
        assertTrue(focused(), focused().startsWith("Position"))
        press(Key.DirectionRight)
        press(Key.DirectionRight)
        compose.mainClock.advanceTimeBy(1_000)
        assertEquals(85_000L, sought)
        compose.onNodeWithText("Queue").assertIsDisplayed()
    }

    @Test
    fun `signing in shows the code`() {
        show(TvPlace.ACCOUNT, rail = false) { TvSignInContent(TvSignInState.Waiting("K7QM4XPT"), {}) }
        picture("sign-in")
        compose.onNodeWithText("K7QM  4XPT").assertIsDisplayed()
    }

    @Test
    fun `the account page asks before logging out`() {
        var out = 0
        show(TvPlace.ACCOUNT) {
            TvAccountContent("Asha", null, true, false, "Shares one library with your phone and the Baaja website.", {}, {}, {}, { out++ })
        }
        picture("account")
        assertEquals("Update library", focused())
        press(Key.DirectionRight)
        press(Key.DirectionCenter)
        picture("account-log-out", isDialog())
        assertEquals("Cancel", focused())
        assertEquals(0, out)
    }

    @Test
    fun `home in the light theme`() {
        home(dark = false)
        press(Key.DirectionDown)
        picture("home-light")
    }

    @Test
    fun `the player shows what comes next`() {
        player()
        repeat(4) { press(Key.DirectionRight) }
        press(Key.DirectionCenter)
        picture("player-queue")
    }

    @Test
    @Config(qualifiers = HD)
    fun `home on a 720p TV`() {
        home()
        picture("home-720p")
    }

    @Test
    @Config(qualifiers = BOX_WITHOUT_DENSITY)
    fun `home on a box that reports a phone's density`() {
        home()
        picture("home-mdpi-box")
    }

    @Test
    @Config(qualifiers = WIDE_PROJECTOR)
    fun `the player on a wide projector`() {
        player()
        picture("player-21-9")
    }

    @Test
    @Config(qualifiers = OLD_SHAPE)
    fun `the player on a 4 by 3 screen`() {
        player()
        picture("player-4-3")
    }
}
