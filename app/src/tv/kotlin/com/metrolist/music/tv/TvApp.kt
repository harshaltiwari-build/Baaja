/**
 * Metrolist Project (C) 2026
 * Licensed under GPL-3.0 | See git history for contributors
 */

package com.metrolist.music.tv

import androidx.compose.foundation.background
import androidx.compose.foundation.focusGroup
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusProperties
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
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
import com.metrolist.music.constants.InnerTubeCookieKey
import com.metrolist.music.extensions.toMediaItem
import com.metrolist.music.playback.PlayerConnection
import com.metrolist.music.playback.queues.ListQueue
import com.metrolist.music.playback.queues.YouTubeQueue
import com.metrolist.music.ui.theme.BaajaLogo
import com.metrolist.music.ui.theme.baajaInk
import com.metrolist.music.ui.theme.baajaSurface
import com.metrolist.music.utils.SearchRoutes
import com.metrolist.music.utils.rememberPreference
import kotlinx.coroutines.delay

/** What the pages can ask for. */
internal class TvActions(
    /** Plays a song, or opens what the card stands for. */
    val open: (TvItem) -> Unit = {},
    val menu: (TvItem) -> Unit = {},
    val playAll: (title: String, songs: List<TvItem>, start: Int, shuffle: Boolean) -> Unit = { _, _, _, _ -> },
)

internal enum class TvPlace(
    val route: String,
    val label: Int,
    val icon: Int,
    val chosenIcon: Int = icon,
) {
    HOME("home", R.string.home, R.drawable.home_outlined, R.drawable.home_filled),
    SEARCH("search", R.string.search, R.drawable.search),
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
    val playing = connection?.mediaMetadata?.collectAsStateWithLifecycle()?.value
    var menuItem by remember { mutableStateOf<TvItem?>(null) }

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

    TvFrame(
        // The player and the sign-in code want the whole screen.
        showRail = route != TvPlace.PLAYER.route && route != SIGN_IN,
        place = place,
        nowPlaying = playing?.toTvItem(),
        onPlace = { chosen ->
            if (chosen == TvPlace.PLAYER) {
                openPlayer()
            } else if (chosen != place) {
                nav.navigate(chosen.route) {
                    popUpTo(TvPlace.HOME.route) { saveState = true }
                    launchSingleTop = true
                    restoreState = true
                }
            }
        },
        onRailMoved = { page?.settled = true },
    ) {
        @Composable
        fun Page(content: @Composable () -> Unit) {
            val memory = rememberTvFocusMemory()
            LaunchedEffect(memory) {
                page = memory
                delay(1_500)
                if (!memory.settled) memory.giveUpOnRemembered()
            }
            CompositionLocalProvider(LocalTvFocus provides memory, content = content)
        }
        NavHost(nav, startDestination = TvPlace.HOME.route, modifier = Modifier.fillMaxSize()) {
            composable(TvPlace.HOME.route) { Page { TvHomeScreen(actions) } }
            composable(TvPlace.SEARCH.route) { Page { TvSearchScreen(actions, onSearch = { nav.navigate(SearchRoutes.resultRoute(it)) }) } }
            composable(SearchRoutes.ROUTE) { Page { TvSearchResultsScreen(actions) } }
            composable(TvPlace.LIBRARY.route) { Page { TvLibraryScreen(actions, signedIn, playing?.id) } }
            composable(TvPlace.PLAYER.route) { Page { TvPlayerScreen(connection) } }
            composable(TvPlace.ACCOUNT.route) { Page { TvAccountScreen(signedIn, onSignIn = { nav.navigate(SIGN_IN) }) } }
            composable(SIGN_IN) { Page { TvSignInScreen(onDone = { nav.popBackStack() }) } }
            composable("album/{albumId}") { Page { TvAlbumScreen(actions, playing?.id) } }
            composable("artist/{artistId}") { Page { TvArtistScreen(actions) } }
            composable("online_playlist/{playlistId}") { Page { TvOnlinePlaylistScreen(actions, playing?.id) } }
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

/** The bar on the left with the main places, and the page next to it. */
@Composable
internal fun TvFrame(
    showRail: Boolean,
    place: TvPlace?,
    nowPlaying: TvItem?,
    onPlace: (TvPlace) -> Unit,
    onRailMoved: () -> Unit = {},
    content: @Composable () -> Unit,
) {
    val colors = MaterialTheme.colorScheme
    CompositionLocalProvider(LocalContentColor provides colors.onSurface) {
        Row(Modifier.fillMaxSize().background(colors.background)) {
            if (showRail) {
                val requesters = remember { TvPlace.entries.associateWith { FocusRequester() } }
                Column(
                    Modifier.width(124.dp).fillMaxHeight().padding(start = 24.dp, end = 6.dp, top = TvTopEdge, bottom = TvTopEdge),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    BaajaLogo(size = 40.dp)
                    Spacer(Modifier.weight(1f))
                    // The phone's floating bar, standing up.
                    Column(
                        Modifier
                            .fillMaxWidth()
                            .baajaSurface(baajaInk, colors.surface, RoundedCornerShape(30.dp), 4.dp)
                            .padding(7.dp)
                            // Somebody who walks through the bar shouldn't be pulled out of it when the page has loaded.
                            .onPreviewKeyEvent {
                                if (it.key == Key.DirectionUp || it.key == Key.DirectionDown) onRailMoved()
                                false
                            }.focusProperties { onEnter = { requesters[place]?.requestFocus() } }
                            .focusGroup(),
                        verticalArrangement = Arrangement.spacedBy(5.dp),
                    ) {
                        TvPlace.entries.forEach { entry ->
                            if (entry == TvPlace.PLAYER && nowPlaying == null) return@forEach
                            TvRailItem(entry, entry == place, nowPlaying, { onPlace(entry) }, Modifier.focusRequester(requesters.getValue(entry)))
                        }
                    }
                    Spacer(Modifier.weight(1f))
                }
            }
            Box(Modifier.weight(1f).fillMaxHeight()) {
                content()
                // Rows that scroll away to the left fade out instead of being cut off at the bar.
                if (showRail) Box(Modifier.width(28.dp).fillMaxHeight().background(Brush.horizontalGradient(0.3f to colors.background, 1f to colors.background.copy(alpha = 0f))))
            }
        }
    }
}

@Composable
private fun TvRailItem(
    place: TvPlace,
    chosen: Boolean,
    nowPlaying: TvItem?,
    onClick: () -> Unit,
    modifier: Modifier,
) {
    val colors = MaterialTheme.colorScheme
    TvFocusBox(
        onClick = onClick,
        modifier = modifier.fillMaxWidth(),
        shape = RoundedCornerShape(24.dp),
        color = if (chosen) colors.primary else colors.surface,
        sticker = false,
        focusedScale = 1f,
        contentAlignment = Alignment.Center,
    ) {
        Column(Modifier.padding(vertical = 8.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(3.dp)) {
            val ink = if (chosen) colors.onPrimary else colors.onSurface
            if (place == TvPlace.PLAYER) {
                TvArtwork(nowPlaying?.image, 30.dp, shape = RoundedCornerShape(9.dp), shadow = 0.dp, pastel = nowPlaying?.id.orEmpty())
            } else {
                Icon(painterResource(if (chosen) place.chosenIcon else place.icon), null, tint = ink, modifier = Modifier.size(24.dp))
            }
            Text(stringResource(place.label), style = MaterialTheme.typography.labelMedium, color = ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}
