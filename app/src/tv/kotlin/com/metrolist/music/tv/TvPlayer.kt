/**
 * Metrolist Project (C) 2026
 * Licensed under GPL-3.0 | See git history for contributors
 */

package com.metrolist.music.tv

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.border
import androidx.compose.foundation.focusable
import androidx.compose.foundation.gestures.LocalBringIntoViewSpec
import androidx.compose.foundation.gestures.animateScrollBy
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onKeyEvent
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.media3.common.C
import androidx.media3.common.Player
import com.metrolist.music.LocalDatabase
import com.metrolist.music.R
import com.metrolist.music.db.entities.LyricsEntity
import com.metrolist.music.di.LyricsHelperEntryPoint
import com.metrolist.music.extensions.metadata
import com.metrolist.music.extensions.toggleRepeatMode
import com.metrolist.music.lyrics.LyricsEntry
import com.metrolist.music.lyrics.LyricsUtils
import com.metrolist.music.playback.PlayerConnection
import com.metrolist.music.utils.makeTimeString
import dagger.hilt.android.EntryPointAccessors
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import timber.log.Timber

private const val SEEK_STEP_MS = 10_000L
private const val REST_AFTER_MS = 8_000L
private val PadKeys = setOf(Key.DirectionUp, Key.DirectionDown, Key.DirectionLeft, Key.DirectionRight, Key.DirectionCenter, Key.Enter)

internal data class TvPlayerState(
    val song: TvItem,
    val playing: Boolean,
    val loading: Boolean = false,
    val liked: Boolean = false,
    val shuffle: Boolean = false,
    val repeat: Int = Player.REPEAT_MODE_OFF,
    val canPrevious: Boolean = true,
    val canNext: Boolean = true,
    val durationMs: Long = 0,
    val error: String? = null,
    val queue: List<TvItem> = emptyList(),
    val queueIndex: Int = -1,
    /** Null while they are looked up, empty when there are none. */
    val lyrics: List<LyricsEntry>? = null,
    val lyricsTimed: Boolean = false,
)

internal class TvPlayerActions(
    val playPause: () -> Unit = {},
    val previous: () -> Unit = {},
    val next: () -> Unit = {},
    val shuffle: () -> Unit = {},
    val repeat: () -> Unit = {},
    val like: () -> Unit = {},
    val seekTo: (Long) -> Unit = {},
    val playFromQueue: (Int) -> Unit = {},
)

@Composable
internal fun TvPlayerScreen(connection: PlayerConnection?) {
    val metadata by (connection ?: return TvMessage(stringResource(R.string.baaja_tv_nothing_playing))).mediaMetadata.collectAsStateWithLifecycle()
    val song = metadata ?: return TvMessage(stringResource(R.string.baaja_tv_nothing_playing))
    val playing by connection.isPlaying.collectAsStateWithLifecycle()
    val playWhenReady by connection.playWhenReady.collectAsStateWithLifecycle()
    val playbackState by connection.playbackState.collectAsStateWithLifecycle()
    val librarySong by connection.currentSong.collectAsStateWithLifecycle()
    val shuffle by connection.shuffleModeEnabled.collectAsStateWithLifecycle()
    val repeat by connection.repeatMode.collectAsStateWithLifecycle()
    val canPrevious by connection.canSkipPrevious.collectAsStateWithLifecycle()
    val canNext by connection.canSkipNext.collectAsStateWithLifecycle()
    val error by connection.error.collectAsStateWithLifecycle()
    val windows by connection.queueWindows.collectAsStateWithLifecycle()
    val index by connection.currentWindowIndex.collectAsStateWithLifecycle()
    val savedLyrics by connection.currentLyrics.collectAsStateWithLifecycle()

    var position by remember(song.id) { mutableLongStateOf(0L) }
    var duration by remember(song.id) { mutableLongStateOf(0L) }
    fun look() {
        position = connection.player.currentPosition
        duration = connection.player.duration.takeIf { it != C.TIME_UNSET && it > 0 } ?: 0L
    }
    var visible by remember { mutableStateOf(true) }
    LifecycleResumeEffect(Unit) {
        visible = true
        onPauseOrDispose { visible = false }
    }
    LaunchedEffect(song.id, playing, playbackState, visible) {
        look()
        while (isActive && playing && visible) {
            delay(200)
            look()
        }
    }

    val context = LocalContext.current
    val database = LocalDatabase.current
    val lyricsText = savedLyrics?.takeIf { it.id == song.id }?.lyrics
    LaunchedEffect(song.id, lyricsText == null) {
        if (lyricsText != null) return@LaunchedEffect
        delay(500)
        withContext(Dispatchers.IO) {
            try {
                val helper = EntryPointAccessors.fromApplication(context.applicationContext, LyricsHelperEntryPoint::class.java).lyricsHelper()
                val found = helper.getLyrics(song)
                database.query { upsert(LyricsEntity(song.id, found.lyrics, found.provider)) }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                Timber.w(e, "TV player: no lyrics")
            }
        }
    }
    val lyrics = remember(lyricsText) { lyricsText?.let(::tvLyrics) }
    val queue = remember(windows) { windows.mapNotNull { it.mediaItem.metadata?.toTvItem() } }

    TvPlayerContent(
        state =
            TvPlayerState(
                song = song.toTvItem(),
                playing = playWhenReady && playbackState != Player.STATE_ENDED,
                loading = playWhenReady && playbackState == Player.STATE_BUFFERING,
                liked = librarySong?.song?.liked == true,
                shuffle = shuffle,
                repeat = repeat,
                canPrevious = canPrevious,
                canNext = canNext,
                durationMs = if (duration > 0) duration else song.duration.coerceAtLeast(0) * 1000L,
                error = error?.let { stringResource(R.string.baaja_tv_play_failed) },
                queue = queue,
                queueIndex = index,
                lyrics = lyrics?.first,
                lyricsTimed = lyrics?.second == true,
            ),
        position = { position },
        actions =
            TvPlayerActions(
                playPause = {
                    // After an error the player waits to be prepared again.
                    if (error != null) connection.player.prepare()
                    if (error != null) connection.play() else connection.togglePlayPause()
                },
                previous = connection::seekToPrevious,
                next = connection::seekToNext,
                shuffle = { connection.player.shuffleModeEnabled = !shuffle },
                repeat = { connection.player.toggleRepeatMode() },
                like = connection::toggleLike,
                seekTo = {
                    connection.seekTo(it)
                    position = it
                },
                playFromQueue = { place ->
                    windows.getOrNull(place)?.let {
                        connection.player.seekToDefaultPosition(it.firstPeriodIndex)
                        connection.play()
                    }
                },
            ),
    )
}

/** The lines of [text], and whether they say when they are sung. */
internal fun tvLyrics(text: String): Pair<List<LyricsEntry>, Boolean> {
    val clean = text.trim()
    return when {
        clean.isEmpty() || clean == LyricsEntity.LYRICS_NOT_FOUND -> emptyList<LyricsEntry>() to false
        clean.startsWith("[") -> LyricsUtils.parseLyrics(clean).filter { it.text.isNotBlank() } to true
        else -> clean.lines().map { LyricsEntry(0, it) } to false
    }
}

@Composable
internal fun TvPlayerContent(
    state: TvPlayerState,
    position: () -> Long,
    actions: TvPlayerActions,
) {
    var showQueue by rememberSaveable { mutableStateOf(false) }
    // While a song plays and nobody uses the remote, only the picture, the name and the lyrics stay.
    var touches by remember { mutableIntStateOf(0) }
    var resting by remember { mutableStateOf(false) }
    val canRest = state.playing && !state.loading && !showQueue && state.error == null
    LaunchedEffect(touches, canRest) {
        resting = false
        if (!canRest) return@LaunchedEffect
        delay(REST_AFTER_MS)
        resting = true
    }
    val controls by animateFloatAsState(if (resting) 0f else 1f, tween(if (resting) 700 else 150), label = "tvControls")
    TvSoftBackdrop(state.song.image, Modifier.fillMaxSize())
    Column(
        Modifier
            .fillMaxSize()
            .onPreviewKeyEvent {
                val woke = resting && it.key in PadKeys
                if (it.type == KeyEventType.KeyDown) touches++
                // The first press only brings the buttons back: nobody can see which one it would use.
                woke
            }.padding(horizontal = 48.dp, vertical = TvTopEdge),
    ) {
        Row(Modifier.weight(1f).fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(40.dp)) {
            Column(Modifier.width(280.dp).fillMaxHeight(), verticalArrangement = Arrangement.Center) {
                TvArtwork(state.song.image, 244.dp, shape = RoundedCornerShape(32.dp), shadow = 6.dp, pastel = state.song.id)
                Spacer(Modifier.height(20.dp))
                Text(state.song.title, style = MaterialTheme.typography.headlineSmall, maxLines = 2, overflow = TextOverflow.Ellipsis)
                Text(
                    state.error ?: state.song.subtitle,
                    style = MaterialTheme.typography.titleMedium,
                    color = if (state.error != null) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = if (state.error != null) 2 else 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            Box(Modifier.weight(1f).fillMaxHeight()) {
                if (showQueue) {
                    TvQueue(state, actions)
                } else {
                    TvLyrics(state, position)
                }
            }
        }
        Spacer(Modifier.height(10.dp))
        TvSeekBar(position, state.durationMs, actions.seekTo, Modifier.tvFade { controls })
        Spacer(Modifier.height(8.dp))
        Row(Modifier.fillMaxWidth().tvFade { controls }, verticalAlignment = Alignment.CenterVertically) {
            Row(Modifier.weight(1f)) {
                TvRoundButton(
                    if (state.liked) R.drawable.favorite else R.drawable.favorite_border,
                    stringResource(if (state.liked) R.string.action_remove_like else R.string.action_like),
                    actions.like,
                    active = state.liked,
                    activeInk = MaterialTheme.colorScheme.secondary,
                )
            }
            Row(horizontalArrangement = Arrangement.spacedBy(16.dp), verticalAlignment = Alignment.CenterVertically) {
                TvRoundButton(R.drawable.shuffle, stringResource(R.string.shuffle), actions.shuffle, active = state.shuffle)
                TvRoundButton(R.drawable.skip_previous, stringResource(R.string.previous), actions.previous, enabled = state.canPrevious)
                TvRoundButton(
                    if (state.playing) R.drawable.pause else R.drawable.play,
                    stringResource(if (state.playing) R.string.pause else R.string.play),
                    actions.playPause,
                    Modifier.tvRemembersFocus("play").tvFade { if (state.loading) 0.7f else 1f },
                    size = 60.dp,
                    primary = true,
                )
                TvRoundButton(R.drawable.skip_next, stringResource(R.string.next), actions.next, enabled = state.canNext)
                TvRoundButton(
                    if (state.repeat == Player.REPEAT_MODE_ONE) R.drawable.repeat_one else R.drawable.repeat,
                    stringResource(
                        when (state.repeat) {
                            Player.REPEAT_MODE_ONE -> R.string.repeat_mode_one
                            Player.REPEAT_MODE_ALL -> R.string.repeat_mode_all
                            else -> R.string.repeat_mode_off
                        },
                    ),
                    actions.repeat,
                    active = state.repeat != Player.REPEAT_MODE_OFF,
                )
            }
            Row(Modifier.weight(1f), horizontalArrangement = Arrangement.spacedBy(16.dp, Alignment.End)) {
                TvChip(stringResource(R.string.lyrics), !showQueue, { showQueue = false }, icon = R.drawable.lyrics)
                TvChip(stringResource(R.string.queue), showQueue, { showQueue = true }, icon = R.drawable.queue_music)
            }
        }
    }
}

/** Unlike Modifier.alpha it doesn't cut off what the focus lets stand out. */
private fun Modifier.tvFade(amount: () -> Float) =
    graphicsLayer {
        alpha = amount()
        compositingStrategy = CompositingStrategy.ModulateAlpha
    }

/** Left and right on the remote move through the song. Holding one goes faster, because its key repeats. */
@Composable
private fun TvSeekBar(
    position: () -> Long,
    durationMs: Long,
    onSeek: (Long) -> Unit,
    modifier: Modifier,
) {
    val source = remember { MutableInteractionSource() }
    val focused by source.collectIsFocusedAsState()
    // Where the keys have gone so far. The player is asked once they rest, not at every repeat.
    var wanted by remember { mutableStateOf<Long?>(null) }
    LaunchedEffect(wanted) {
        wanted?.let {
            delay(350)
            onSeek(it)
            wanted = null
        }
    }
    val at = (wanted ?: position()).coerceIn(0, durationMs.coerceAtLeast(0))
    val label = stringResource(R.string.baaja_tv_seek)
    Row(
        modifier
            .fillMaxWidth()
            .semantics { contentDescription = "$label ${makeTimeString(at)}" }
            .onKeyEvent {
                val step =
                    when (it.key) {
                        Key.DirectionLeft -> -SEEK_STEP_MS
                        Key.DirectionRight -> SEEK_STEP_MS
                        else -> return@onKeyEvent false
                    }
                if (it.type == KeyEventType.KeyDown && durationMs > 0) {
                    wanted = ((wanted ?: position()) + step).coerceIn(0, (durationMs - 1_000).coerceAtLeast(0))
                }
                true
            }.focusable(interactionSource = source)
            .height(28.dp),
        horizontalArrangement = Arrangement.spacedBy(14.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(makeTimeString(at), style = MaterialTheme.typography.bodyMedium, modifier = Modifier.width(56.dp))
        val colors = MaterialTheme.colorScheme
        val edge = if (focused) tvFocusColor else colors.onSurface
        val played = if (durationMs > 0) at / durationMs.toFloat() else 0f
        // The phone's seek bar: a thin line, and a round knob with an edge where the song is.
        Canvas(Modifier.weight(1f).fillMaxHeight()) {
            val line = 6.dp.toPx()
            val knob = (if (focused) 12 else 9).dp.toPx()
            val middle = size.height / 2
            val x = knob + (size.width - 2 * knob) * played
            drawLine(colors.surfaceContainerHighest, Offset(line / 2, middle), Offset(size.width - line / 2, middle), line, StrokeCap.Round)
            drawLine(colors.primary, Offset(line / 2, middle), Offset(x, middle), line, StrokeCap.Round)
            drawCircle(edge, knob, Offset(x, middle))
            drawCircle(colors.primary, knob - 2.5.dp.toPx(), Offset(x, middle))
        }
        Text(makeTimeString(durationMs), style = MaterialTheme.typography.bodyMedium, modifier = Modifier.width(56.dp))
    }
}

@Composable
private fun TvLyrics(
    state: TvPlayerState,
    position: () -> Long,
) {
    val lines = state.lyrics
    if (lines == null) return TvLoading()
    if (lines.isEmpty()) return TvMessage(stringResource(R.string.lyrics_not_found))
    val list = rememberLazyListState()
    val scope = rememberCoroutineScope()
    val current by remember(lines) { derivedStateOf { if (state.lyricsTimed) LyricsUtils.findCurrentLineIndex(lines, position()) else -1 } }
    LaunchedEffect(lines, current) {
        if (!state.lyricsTimed) return@LaunchedEffect
        // Keeps the line being sung in the upper half, with what comes next below it.
        val height = snapshotFlow { list.layoutInfo.viewportSize.height }.first { it > 0 }
        val offset = -(height * 0.3f).toInt()
        if (current < 0) list.scrollToItem(0) else list.animateScrollToItem(current, offset)
    }
    val source = remember { MutableInteractionSource() }
    val focused by source.collectIsFocusedAsState()
    val step = with(LocalDensity.current) { 140.dp.toPx() }
    LazyColumn(
        state = list,
        userScrollEnabled = false,
        contentPadding = PaddingValues(horizontal = 18.dp, vertical = 24.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
        modifier =
            Modifier
                .fillMaxSize()
                .clip(RoundedCornerShape(24.dp))
                .border(3.dp, if (focused) tvFocusColor else Color.Transparent, RoundedCornerShape(24.dp))
                .then(
                    if (state.lyricsTimed) {
                        Modifier
                    } else {
                        // Without times the viewer scrolls them: up and down do, until there is nothing more that way.
                        Modifier
                            .onKeyEvent {
                                val down = it.key == Key.DirectionDown
                                if (!down && it.key != Key.DirectionUp) return@onKeyEvent false
                                if (!(if (down) list.canScrollForward else list.canScrollBackward)) return@onKeyEvent false
                                if (it.type == KeyEventType.KeyDown) scope.launch { list.animateScrollBy(if (down) step else -step) }
                                true
                            }.focusable(interactionSource = source)
                    },
                ),
    ) {
        itemsIndexed(lines) { index, line ->
            Text(
                line.text,
                fontSize = 26.sp,
                lineHeight = 34.sp,
                fontWeight = FontWeight.Bold,
                color = MaterialTheme.colorScheme.onSurface,
                modifier = Modifier.alpha(if (!state.lyricsTimed || index == current) 1f else 0.38f),
            )
        }
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun TvQueue(
    state: TvPlayerState,
    actions: TvPlayerActions,
) {
    val list = rememberLazyListState(initialFirstVisibleItemIndex = state.queueIndex.coerceAtLeast(0))
    val spec = remember { TvScrollSpec(place = 0.3f) }
    Column {
        Text(stringResource(R.string.queue), style = MaterialTheme.typography.titleLarge, modifier = Modifier.padding(start = 12.dp, bottom = 6.dp))
        CompositionLocalProvider(LocalBringIntoViewSpec provides spec) {
            LazyColumn(state = list, contentPadding = PaddingValues(end = 6.dp, bottom = 8.dp)) {
                itemsIndexed(state.queue, key = { index, song -> "$index/${song.id}" }) { index, song ->
                    TvSongLine(
                        item = song,
                        focusKey = "queue/$index",
                        number = index + 1,
                        playing = index == state.queueIndex,
                        onClick = { actions.playFromQueue(index) },
                    )
                }
            }
        }
    }
}
