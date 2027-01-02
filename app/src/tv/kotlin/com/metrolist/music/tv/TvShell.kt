/**
 * Metrolist Project (C) 2026
 * Licensed under GPL-3.0 | See git history for contributors
 */

package com.metrolist.music.tv

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.Shader
import androidx.compose.animation.Crossfade
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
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
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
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
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusProperties
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.graphics.ColorUtils
import coil3.compose.AsyncImage
import coil3.request.ImageRequest
import coil3.request.transformations
import coil3.size.Size
import coil3.transform.Transformation
import com.metrolist.music.R
import com.metrolist.music.ui.theme.BaajaLogo
import com.metrolist.music.ui.utils.resize
import kotlinx.coroutines.delay

/** What the slim bar on the left takes away from a page. */
private val RailWidth = 84.dp
private val OpenRailWidth = 232.dp
private val RailItemHeight = 50.dp

internal class TvSearchBar(
    val query: String = "",
    val onQuery: (String) -> Unit = {},
    val onSubmit: (String) -> Unit = {},
    val typing: Boolean = false,
    val onTyping: (Boolean) -> Unit = {},
    val onVoice: (() -> Unit)? = null,
)

/** A page over the whole screen, with the places to go to as symbols on the left that open up when the remote gets there. */
@Composable
internal fun TvFrame(
    /** The player and the sign-in code want the whole screen. */
    showRail: Boolean,
    place: TvPlace?,
    nowPlaying: TvItem?,
    accountImage: String?,
    /** Only while searching. */
    search: TvSearchBar?,
    onPlace: (TvPlace) -> Unit,
    /** The viewer is outside the page, so one that loads meanwhile must not take the focus. */
    onPageLeft: () -> Unit = {},
    content: @Composable () -> Unit,
) {
    val colors = MaterialTheme.colorScheme
    CompositionLocalProvider(LocalContentColor provides colors.onSurface) {
        var used by remember { mutableStateOf(false) }
        Box(
            Modifier.fillMaxSize().background(colors.background).onPreviewKeyEvent {
                used = true
                false
            },
        ) {
            Column(Modifier.fillMaxSize().padding(start = if (showRail) RailWidth else 0.dp)) {
                if (search != null) TvSearchHeader(search, takesFocus = place == TvPlace.SEARCH && !search.typing, Modifier.tvOutsidePage(onPageLeft))
                Box(Modifier.weight(1f)) { content() }
            }
            if (showRail) TvRail(place, nowPlaying, accountImage, used, onPlace, Modifier.tvOutsidePage(onPageLeft))
        }
    }
}

private fun Modifier.tvOutsidePage(onKey: () -> Unit) =
    onPreviewKeyEvent {
        onKey()
        false
    }

@Composable
private fun TvRail(
    place: TvPlace?,
    nowPlaying: TvItem?,
    accountImage: String?,
    /** The viewer has pressed a key since the app started. */
    used: Boolean,
    onPlace: (TvPlace) -> Unit,
    modifier: Modifier,
) {
    val colors = MaterialTheme.colorScheme
    val requesters = remember { TvPlace.entries.associateWith { FocusRequester() } }
    // While Home loads there is nothing else to take the focus. That alone is no reason to open.
    var inside by remember { mutableStateOf(false) }
    val open = inside && used
    val width by animateDpAsState(if (open) OpenRailWidth else RailWidth, tween(180), label = "tvRail")
    val shade by animateFloatAsState(if (open) 1f else 0f, tween(180), label = "tvRailShade")
    // Rows that scroll away to the left fade out at the bar; when it opens, the page steps back behind it.
    Box(Modifier.width(RailWidth + 12.dp).fillMaxHeight().background(Brush.horizontalGradient(0.87f to colors.background, 1f to colors.background.copy(alpha = 0f))))
    if (shade > 0f) {
        Box(
            Modifier
                .fillMaxSize()
                .graphicsLayer { alpha = shade }
                .background(Brush.horizontalGradient(0.24f to colors.background, 0.7f to colors.background.copy(alpha = 0.35f))),
        )
    }
    Column(
        modifier
            .width(width)
            .fillMaxHeight()
            .onFocusChanged { inside = it.hasFocus }
            .focusProperties { onEnter = { requesters[place]?.requestFocus() } }
            .focusGroup()
            .padding(start = 20.dp, top = TvTopEdge, bottom = 22.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Row(Modifier.padding(start = 7.dp), horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
            BaajaLogo(size = 36.dp)
            if (open) Text(stringResource(R.string.baaja_home_wordmark), fontSize = 24.sp, fontWeight = FontWeight.ExtraBold, maxLines = 1)
        }
        Spacer(Modifier.weight(1f))
        TvPlace.entries.forEach { entry ->
            if (entry == TvPlace.PLAYER && nowPlaying == null) return@forEach
            if (entry == TvPlace.ACCOUNT) Spacer(Modifier.weight(1f))
            TvFocusBox(
                { onPlace(entry) },
                Modifier.fillMaxWidth().height(RailItemHeight).focusRequester(requesters.getValue(entry)),
                CircleShape,
                Color.Transparent,
                focusedScale = 1f,
                sticker = false,
                label = stringResource(entry.label),
                contentAlignment = Alignment.CenterStart,
            ) { focused ->
                val ink = if (focused) tvFocusInk else if (entry == place) colors.primary else colors.onSurface
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Box(Modifier.size(RailItemHeight), contentAlignment = Alignment.Center) {
                        when {
                            entry == TvPlace.PLAYER -> TvArtwork(nowPlaying?.image, 34.dp, shape = RoundedCornerShape(10.dp), pastel = nowPlaying?.id.orEmpty(), edge = false)
                            entry == TvPlace.ACCOUNT && !accountImage.isNullOrEmpty() -> TvArtwork(accountImage, 34.dp, shape = CircleShape, edge = false)
                            else -> Icon(painterResource(if (entry == place) entry.chosenIcon else entry.icon), null, tint = ink, modifier = Modifier.size(26.dp))
                        }
                    }
                    if (open) {
                        Text(
                            if (entry == TvPlace.PLAYER) nowPlaying?.title.orEmpty() else stringResource(entry.label),
                            style = MaterialTheme.typography.titleMedium,
                            color = ink,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.padding(start = 8.dp, end = 16.dp),
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun TvSearchHeader(
    search: TvSearchBar,
    takesFocus: Boolean,
    modifier: Modifier,
) {
    val box = remember { FocusRequester() }
    LaunchedEffect(Unit) {
        if (!takesFocus) return@LaunchedEffect
        withFrameNanos {}
        runCatching { box.requestFocus() }
    }
    Row(
        modifier
            .padding(start = TvEdge, top = TvTopEdge)
            // Coming up from the list is for typing, not for the microphone that happens to be nearer.
            .focusProperties { onEnter = { box.requestFocus() } }
            .focusGroup(),
        horizontalArrangement = Arrangement.spacedBy(14.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        TvSearchBox(search, Modifier.width(520.dp).focusRequester(box))
        search.onVoice?.let { TvRoundButton(R.drawable.mic, stringResource(R.string.baaja_tv_voice_search), it, size = 50.dp) }
    }
}

/**
 * The picture of what is chosen, large in the corner and fading into the page. It changes a moment after the
 * focus, so walking along a row doesn't load every cover in between.
 */
@Composable
internal fun TvBackdrop(
    image: String?,
    modifier: Modifier = Modifier,
) {
    val page = MaterialTheme.colorScheme.background.toArgb()
    var shown by remember { mutableStateOf(image) }
    LaunchedEffect(image) {
        delay(250)
        shown = image
    }
    BoxWithConstraints(modifier) {
        val fade = remember(page, maxWidth, maxHeight) { TvCornerFade(page, maxHeight / maxWidth) }
        Crossfade(shown, Modifier.fillMaxSize(), tween(450), label = "tvBackdrop") { url ->
            if (!url.isNullOrEmpty()) {
                AsyncImage(
                    ImageRequest
                        .Builder(LocalContext.current)
                        .data(url.resize(BACKDROP_PIXELS, BACKDROP_PIXELS))
                        .size(BACKDROP_PIXELS)
                        .transformations(fade)
                        .build(),
                    contentDescription = null,
                    contentScale = ContentScale.FillBounds,
                    modifier = Modifier.fillMaxSize(),
                )
            }
        }
    }
}

/** The colors of a song behind its lyrics. A tiny picture drawn large is as soft as a blur, which costs old TVs too much. */
@Composable
internal fun TvSoftBackdrop(
    image: String?,
    modifier: Modifier = Modifier,
) {
    val page = MaterialTheme.colorScheme.background
    Crossfade(image, modifier, tween(450), label = "tvSoftBackdrop") { url ->
        if (!url.isNullOrEmpty()) {
            AsyncImage(
                ImageRequest
                    .Builder(LocalContext.current)
                    .data(url.resize(SOFT_PIXELS, SOFT_PIXELS))
                    .size(SOFT_PIXELS)
                    .build(),
                contentDescription = null,
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxSize().clipToBounds().tvWithoutBars(url),
            )
        }
    }
    Box(modifier.background(Brush.verticalGradient(0.5f to page.copy(alpha = 0.6f), 1f to page)))
}

/**
 * Draws the fade to the page into the picture itself, once. As layers on top of it, the TV's graphics chip would
 * have to mix them anew in every frame of a scrolling row, and couldn't keep up.
 */
private class TvCornerFade(
    private val page: Int,
    /** Height to width of the place it fills. */
    private val ratio: Float,
) : Transformation() {
    override val cacheKey = "tvCornerFade-$page-$ratio"

    override suspend fun transform(
        input: Bitmap,
        size: Size,
    ): Bitmap {
        // 4:3 pictures are the ones with black bars, see tvWithoutBars.
        val usable = if (input.height * 4 == input.width * 3) input.height * 3 / 4 else input.height
        val width = minOf(input.width.toFloat(), usable / ratio)
        val height = width * ratio
        val left = (input.width - width) / 2
        val top = (input.height - height) / 2
        val output = Bitmap.createBitmap(BACKDROP_PIXELS, (BACKDROP_PIXELS * ratio).toInt().coerceAtLeast(1), Bitmap.Config.ARGB_8888)
        val place = RectF(0f, 0f, output.width.toFloat(), output.height.toFloat())
        val canvas = Canvas(output)
        canvas.drawBitmap(input, Rect(left.toInt(), top.toInt(), (left + width).toInt(), (top + height).toInt()), place, Paint(Paint.FILTER_BITMAP_FLAG))

        fun fade(
            x: Float,
            y: Float,
            vararg stops: Pair<Float, Float>,
        ) {
            val colors = IntArray(stops.size) { ColorUtils.setAlphaComponent(page, (stops[it].second * 255).toInt()) }
            val paint = Paint(Paint.DITHER_FLAG)
            paint.shader = LinearGradient(0f, 0f, x, y, colors, FloatArray(stops.size) { stops[it].first }, Shader.TileMode.CLAMP)
            canvas.drawRect(place, paint)
        }
        fade(place.right, 0f, 0f to 1f, 0.5f to 0.15f, 1f to 0f)
        fade(0f, place.bottom, 0f to 0.2f, 0.3f to 0f, 0.5f to 0.1f, 0.97f to 1f, 1f to 1f)
        return output
    }
}

private const val BACKDROP_PIXELS = 720
private const val SOFT_PIXELS = 24
