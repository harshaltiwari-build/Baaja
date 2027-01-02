/**
 * Metrolist Project (C) 2026
 * Licensed under GPL-3.0 | See git history for contributors
 */

package com.metrolist.music.tv

import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavHostController
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import com.metrolist.innertube.models.WatchEndpoint
import com.metrolist.innertube.utils.parseCookieString
import com.metrolist.music.R
import com.metrolist.music.constants.BaajaAccountImageKey
import com.metrolist.music.constants.InnerTubeCookieKey
import com.metrolist.music.extensions.toMediaItem
import com.metrolist.music.playback.PlayerConnection
import com.metrolist.music.playback.queues.ListQueue
import com.metrolist.music.playback.queues.YouTubeQueue
import com.metrolist.music.utils.SearchRoutes
import com.metrolist.music.utils.rememberPreference
import kotlinx.coroutines.delay

/** What the pages can ask for. */
internal class TvActions(
    /** Plays a song, or opens what the card stands for. */
    val open: (TvItem) -> Unit = {},
    val menu: (TvItem) -> Unit = {},
    val go: (route: String) -> Unit = {},
    val playAll: (title: String, songs: List<TvItem>, start: Int, shuffle: Boolean) -> Unit = { _, _, _, _ -> },
)

internal enum class TvPlace(
    val route: String,
    val label: Int,
    val icon: Int,
    val chosenIcon: Int = icon,
) {
    SEARCH("search", R.string.search, R.drawable.search),
    HOME("home", R.string.home, R.drawable.home_outlined, R.drawable.home_filled),
    LIBRARY("library", R.string.filter_library, R.drawable.library_music_outlined, R.drawable.library_music_filled),
    PLAYER("player", R.string.baaja_tv_now_playing, R.drawable.play),
    ACCOUNT("account", R.string.account, R.drawable.account),
}

private const val SIGN_IN = "tv_sign_in"
private const val PAGE_WIDTH = 960f
private const val PAGE_HEIGHT = 540f
private const val MOST_FONT_SCALE = 1.2f

/**
 * Gives every screen the room of a standard 960 × 540 dp TV page, whatever its resolution is and whatever
 * density the TV box claims. Other shapes, like 21:9 projectors or 4:3, get more room on one side.
 */
@Composable
internal fun TvFitScreen(content: @Composable () -> Unit) {
    BoxWithConstraints(Modifier.fillMaxSize()) {
        val fontScale = LocalDensity.current.fontScale.coerceAtMost(MOST_FONT_SCALE)
        val density = minOf(constraints.maxWidth / PAGE_WIDTH, constraints.maxHeight / PAGE_HEIGHT)
        CompositionLocalProvider(LocalDensity provides Density(density, fontScale), content = content)
    }
}

@Composable
internal fun TvApp(
    connection: PlayerConnection?,
    nav: NavHostController = rememberNavController(),
) {
    val (cookie) = rememberPreference(InnerTubeCookieKey, "")
    val signedIn = remember(cookie) { "SAPISID" in parseCookieString(cookie) }
    val (accountImage) = rememberPreference(BaajaAccountImageKey, "")
    val playing = connection?.mediaMetadata?.collectAsStateWithLifecycle()?.value
    var menuItem by remember { mutableStateOf<TvItem?>(null) }
    var libraryTab by rememberSaveable { mutableStateOf(TvLibraryTab.PLAYLISTS) }
    var query by rememberSaveable { mutableStateOf("") }
    var typing by remember { mutableStateOf(false) }

    fun openPlayer() = nav.navigate(TvPlace.PLAYER.route) { launchSingleTop = true }

    val actions =
        remember(connection, nav) {
            TvActions(
                open = { item ->
                    val song = item.song
                    if (song == null) {
                        item.route?.let { nav.navigate(it) }
                    } else if (connection != null) {
                        if (connection.mediaMetadata.value?.id != song.id) {
                            connection.playQueue(YouTubeQueue(item.endpoint ?: WatchEndpoint(videoId = song.id), song))
                        }
                        openPlayer()
                    }
                },
                menu = { menuItem = it },
                go = { nav.navigate(it) },
                playAll = { title, songs, start, shuffle ->
                    val items = songs.mapNotNull { it.song?.toMediaItem() }.let { if (shuffle) it.shuffled() else it }
                    if (connection != null && items.isNotEmpty()) {
                        connection.playQueue(ListQueue(title, items, if (shuffle) 0 else start.coerceIn(items.indices)))
                        openPlayer()
                    }
                },
            )
        }

    val entry by nav.currentBackStackEntryAsState()
    val route = entry?.destination?.route
    val place = TvPlace.entries.firstOrNull { it.route == route }
    var page by remember { mutableStateOf<TvFocusMemory?>(null) }

    fun go(chosen: TvPlace) {
        if (chosen == place) return
        if (chosen == TvPlace.PLAYER) return openPlayer()
        if (chosen != TvPlace.SEARCH) query = ""
        if (chosen == TvPlace.HOME) {
            nav.popBackStack(chosen.route, inclusive = false)
        } else {
            nav.navigate(chosen.route) { popUpTo(TvPlace.HOME.route) }
        }
    }

    fun search(words: String) {
        query = words
        nav.navigate(SearchRoutes.resultRoute(words)) { popUpTo(TvPlace.HOME.route) }
    }

    val onVoice = rememberTvVoice(::search)
    val searching = place == TvPlace.SEARCH || route == SearchRoutes.ROUTE
    TvFrame(
        showRail = place != TvPlace.PLAYER && route != SIGN_IN,
        place = place,
        nowPlaying = remember(playing) { playing?.toTvItem() },
        accountImage = accountImage.takeIf { signedIn },
        search =
            if (searching) {
                TvSearchBar(
                    query = query,
                    onQuery = { query = it },
                    onSubmit = ::search,
                    typing = typing,
                    onTyping = {
                        typing = it
                        if (it) go(TvPlace.SEARCH)
                    },
                    onVoice = onVoice,
                )
            } else {
                null
            },
        onPlace = ::go,
        onPageLeft = { page?.leave() },
    ) {
        /** [waits] leaves the focus with the search field above the page. */
        @Composable
        fun Page(
            waits: Boolean = false,
            content: @Composable () -> Unit,
        ) {
            val memory = rememberTvFocusMemory()
            if (waits && memory.key == null) memory.settled = true
            LaunchedEffect(memory) {
                page = memory
                delay(1_500)
                if (!memory.settled) memory.giveUpOnRemembered()
            }
            CompositionLocalProvider(LocalTvFocus provides memory, content = content)
        }
        NavHost(nav, startDestination = TvPlace.HOME.route, modifier = Modifier.fillMaxSize()) {
            composable(TvPlace.HOME.route) { Page { TvHomeScreen(actions) } }
            composable(TvPlace.SEARCH.route) { Page(waits = true) { TvSearchScreen(query, actions, ::search) } }
            composable(SearchRoutes.ROUTE) { Page { TvSearchResultsScreen(actions) } }
            composable(TvPlace.LIBRARY.route) { Page { TvLibraryScreen(libraryTab, { libraryTab = it }, actions, signedIn, playing?.id) } }
            composable(TvPlace.PLAYER.route) { Page { TvPlayerScreen(connection) } }
            composable(TvPlace.ACCOUNT.route) { Page { TvAccountScreen(signedIn, onSignIn = { nav.navigate(SIGN_IN) }) } }
            composable(SIGN_IN) { Page { TvSignInScreen(onDone = { nav.popBackStack() }) } }
            composable("album/{albumId}") { Page { TvAlbumScreen(actions, playing?.id) } }
            composable("artist/{artistId}") { Page { TvArtistScreen(actions) } }
            composable("online_playlist/{playlistId}") { Page { TvOnlinePlaylistScreen(actions, playing?.id) } }
            composable("youtube_browse/{browseId}?params={params}") { Page { TvBrowseScreen(actions) } }
            composable("local_playlist/{playlistId}") { Page { TvLocalPlaylistScreen(actions, playing?.id) } }
        }
    }

    menuItem?.let { item ->
        val song = item.song
        TvDialog(
            title = item.title,
            onDismiss = { menuItem = null },
            choices =
                buildList {
                    add(TvChoice(stringResource(if (song != null) R.string.play else R.string.baaja_tv_open), R.drawable.play) { actions.open(item) })
                    if (song == null) return@buildList
                    add(TvChoice(stringResource(R.string.play_next), R.drawable.playlist_play) { connection?.playNext(song.toMediaItem()) })
                    add(TvChoice(stringResource(R.string.add_to_queue), R.drawable.queue_music) { connection?.addToQueue(song.toMediaItem()) })
                    song.artists.firstNotNullOfOrNull { it.id }?.let { id ->
                        add(TvChoice(stringResource(R.string.view_artist), R.drawable.artist) { nav.navigate("artist/$id") })
                    }
                    song.album?.id?.let { id ->
                        add(TvChoice(stringResource(R.string.view_album), R.drawable.album) { nav.navigate("album/$id") })
                    }
                },
        )
    }
}
