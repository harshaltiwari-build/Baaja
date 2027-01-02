/**
 * Metrolist Project (C) 2026
 * Licensed under GPL-3.0 | See git history for contributors
 */

package com.metrolist.music.tv

import androidx.annotation.DrawableRes
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.focusGroup
import androidx.compose.foundation.gestures.LocalBringIntoViewSpec
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.focusRestorer
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil3.compose.AsyncImage
import com.metrolist.music.R
import com.metrolist.music.ui.component.home.BaajaPastels
import com.metrolist.music.ui.theme.BaajaInk
import com.metrolist.music.ui.theme.BaajaYellow
import com.metrolist.music.ui.theme.baajaInk
import com.metrolist.music.ui.theme.baajaSurface
import com.metrolist.music.ui.utils.resize
import com.metrolist.music.utils.makeTimeString

/** TVs can cut off the edges of the picture, so nothing that matters goes closer to them than this. */
internal val TvEdge = 20.dp
internal val TvTopEdge = 28.dp
internal val TvCardSize = 150.dp
private val CardGap = 8.dp

/** The colour that says where the remote is. The light theme shows yellow and purple elsewhere, so there it is pink. */
internal val tvFocusColor: Color
    @Composable
    @ReadOnlyComposable
    get() = if (MaterialTheme.colorScheme.background.luminance() < 0.5f) BaajaYellow else MaterialTheme.colorScheme.secondary

/** What is written on [tvFocusColor]. */
internal val tvFocusInk: Color
    @Composable
    @ReadOnlyComposable
    get() = if (MaterialTheme.colorScheme.background.luminance() < 0.5f) BaajaInk else MaterialTheme.colorScheme.onSecondary

/** The colour of second lines, which has to follow when the focus paints what is under them. */
@Composable
internal fun tvQuiet(focused: Boolean): Color = if (focused) tvFocusInk.copy(alpha = 0.75f) else MaterialTheme.colorScheme.onSurfaceVariant

/**
 * Anything the remote can choose. The focus fills it with [tvFocusColor], which nothing else on a page has, so it is
 * seen from the sofa. [fill] false, for things that are mostly a picture or a text field, puts a thick edge around
 * it instead. [sticker] gives Baaja's ink outline, and its hard [shadow], while it has no focus.
 */
@OptIn(ExperimentalFoundationApi::class)
@Composable
internal fun TvFocusBox(
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    shape: Shape = RoundedCornerShape(18.dp),
    color: Color = MaterialTheme.colorScheme.surface,
    focusedScale: Float = 1.05f,
    sticker: Boolean = true,
    shadow: Dp = 2.dp,
    fill: Boolean = true,
    role: Role = Role.Button,
    label: String? = null,
    enabled: Boolean = true,
    outlined: Boolean = false,
    onLongClick: (() -> Unit)? = null,
    contentAlignment: Alignment = Alignment.TopStart,
    content: @Composable BoxScope.(focused: Boolean) -> Unit,
) {
    val source = remember { MutableInteractionSource() }
    val focused by source.collectIsFocusedAsState()
    val scale by animateFloatAsState(if (focused) focusedScale else 1f, tween(140), label = "tvFocusScale")
    val lit = focused || outlined
    Box(
        modifier
            .graphicsLayer {
                scaleX = scale
                scaleY = scale
                alpha = if (enabled) 1f else 0.4f
            }.then(
                when {
                    lit && fill -> Modifier.clip(shape).background(tvFocusColor)
                    lit -> Modifier.baajaSurface(tvFocusColor, color, shape, 0.dp, 4.dp)
                    sticker -> Modifier.baajaSurface(baajaInk, color, shape, shadow, 1.5.dp)
                    else -> Modifier.clip(shape).background(color)
                },
            ).then(if (label != null) Modifier.semantics { contentDescription = label } else Modifier)
            .combinedClickable(source, indication = null, enabled = enabled, role = role, onLongClick = onLongClick, onClick = onClick),
        contentAlignment = contentAlignment,
    ) {
        CompositionLocalProvider(LocalContentColor provides if (lit && fill) tvFocusInk else LocalContentColor.current) { content(focused) }
    }
}

@Composable
internal fun TvButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    @DrawableRes icon: Int? = null,
    primary: Boolean = false,
    enabled: Boolean = true,
    color: Color = if (primary) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surface,
    ink: Color = if (primary) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurface,
) {
    TvFocusBox(onClick, modifier, CircleShape, color, enabled = enabled, contentAlignment = Alignment.Center) { focused ->
        Row(
            Modifier.heightIn(min = 44.dp).padding(horizontal = 20.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            val color = if (focused) tvFocusInk else ink
            if (icon != null) Icon(painterResource(icon), null, tint = color, modifier = Modifier.size(20.dp))
            Text(text, color = color, style = MaterialTheme.typography.titleMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}

/** One choice out of a few. The chosen one is purple, like the filters on the website. */
@Composable
internal fun TvChip(
    text: String,
    chosen: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    @DrawableRes icon: Int? = null,
) = TvButton(
    text,
    onClick,
    modifier,
    icon,
    primary = chosen,
)

@Composable
internal fun TvRoundButton(
    @DrawableRes icon: Int,
    label: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    size: Dp = 48.dp,
    primary: Boolean = false,
    active: Boolean = false,
    enabled: Boolean = true,
    activeInk: Color = MaterialTheme.colorScheme.primary,
) {
    val colors = MaterialTheme.colorScheme
    val container = if (primary) colors.primary else colors.surface
    val ink = if (primary) colors.onPrimary else if (active) activeInk else colors.onSurface
    TvFocusBox(
        onClick,
        modifier.size(size),
        CircleShape,
        container,
        focusedScale = 1.1f,
        label = label,
        enabled = enabled,
        contentAlignment = Alignment.Center,
    ) { focused ->
        Icon(painterResource(icon), null, tint = if (focused) tvFocusInk else ink, modifier = Modifier.size(size * 0.48f))
    }
}

/** Baaja's pastels without the yellow: that is the focus. */
internal val tvPastels = BaajaPastels - BaajaYellow

private fun tvPastel(key: String): Color = tvPastels[Math.floorMod(key.hashCode(), tvPastels.size)]

/** YouTube's smaller video pictures have black bars above and below, which this moves out of sight. */
internal fun Modifier.tvWithoutBars(url: String): Modifier =
    if (BarredPictures.none(url::contains)) {
        this
    } else {
        graphicsLayer {
            scaleX = 1.35f
            scaleY = 1.35f
        }
    }

private val BarredPictures = listOf("/hqdefault.jpg", "/sddefault.jpg", "/default.jpg")

/** Artwork asked for at the size it is drawn, which matters on TVs with little memory. */
@Composable
internal fun TvArtwork(
    url: String?,
    size: Dp,
    modifier: Modifier = Modifier,
    shape: Shape = RoundedCornerShape(16.dp),
    shadow: Dp = 3.dp,
    focused: Boolean = false,
    edge: Boolean = true,
    /** Which of Baaja's pastels to show while there is no picture. */
    pastel: String = url.orEmpty(),
) {
    // At most what a 1080p screen shows: on 4K the difference can't be seen from a sofa, but the memory it takes can.
    val pixels = (size.value * LocalDensity.current.density.coerceAtMost(2f)).toInt()
    val color = tvPastel(pastel)
    val surface = if (focused) Modifier.baajaSurface(tvFocusColor, color, shape, 3.dp, 4.dp) else if (edge) Modifier.baajaSurface(baajaInk, color, shape, shadow, 1.5.dp) else Modifier.clip(shape).background(color)
    Box(modifier.size(size).then(surface), contentAlignment = Alignment.Center) {
        if (url.isNullOrEmpty()) {
            Icon(painterResource(R.drawable.music_note), null, tint = BaajaInk, modifier = Modifier.size(size * 0.35f))
        } else {
            AsyncImage(url.resize(pixels, pixels), contentDescription = null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize().tvWithoutBars(url))
        }
    }
}

@Composable
internal fun TvCard(
    item: TvItem,
    focusKey: String,
    onClick: () -> Unit,
    onLongClick: (() -> Unit)?,
    modifier: Modifier = Modifier,
    /** Home says who it is by in large letters on top, so there the card only needs its name. */
    subtitle: Boolean = true,
    onFocus: () -> Unit = {},
) {
    // The artwork is the sticker here, so the focus lights that up and not a box around the text too.
    val source = remember { MutableInteractionSource() }
    val focused by source.collectIsFocusedAsState()
    val scale by animateFloatAsState(if (focused) 1.07f else 1f, tween(140), label = "tvCardScale")
    val name = listOf(item.title, item.subtitle).filter { it.isNotBlank() }.joinToString()
    Column(
        modifier
            .tvRemembersFocus(focusKey)
            .onFocusChanged { if (it.isFocused) onFocus() }
            .graphicsLayer {
                scaleX = scale
                scaleY = scale
            }.semantics { contentDescription = name }
            .combinedClickable(source, indication = null, role = Role.Button, onLongClick = onLongClick, onClick = onClick)
            .padding(CardGap)
            .width(TvCardSize),
        horizontalAlignment = if (item.round) Alignment.CenterHorizontally else Alignment.Start,
    ) {
        TvArtwork(
            item.image,
            TvCardSize,
            shape = if (item.round) CircleShape else RoundedCornerShape(16.dp),
            edge = false,
            focused = focused,
            pastel = item.id,
        )
        Spacer(Modifier.height(9.dp))
        Text(
            item.title,
            style = MaterialTheme.typography.titleMedium,
            color = if (focused) tvFocusColor else MaterialTheme.colorScheme.onSurface,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
        if (!subtitle) return@Column
        // Kept even when empty, so every card in a row is equally tall.
        Text(
            item.subtitle,
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
internal fun TvCardRow(
    row: TvRow,
    onItem: (TvItem) -> Unit,
    onItemMenu: (TvItem) -> Unit,
    subtitles: Boolean = true,
    onFocus: (TvItem) -> Unit = {},
) {
    Column(Modifier.padding(bottom = if (subtitles) 0.dp else 14.dp)) {
        Text(
            row.title,
            style = MaterialTheme.typography.titleLarge,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.padding(start = TvEdge, end = TvEdge, bottom = 4.dp),
        )
        val page = LocalBringIntoViewSpec.current
        val state = rememberLazyListState()
        val along = rememberTvScrollSpec(state, place = 0.06f)
        CompositionLocalProvider(LocalBringIntoViewSpec provides along) {
            LazyRow(
                state = state,
                // Going up and down between rows comes back to the card that was left in each.
                modifier = Modifier.focusRestorer().focusGroup(),
                contentPadding = PaddingValues(horizontal = TvEdge - CardGap, vertical = 4.dp),
                horizontalArrangement = Arrangement.spacedBy(2.dp),
            ) {
                items(row.items, key = { it.id }) { item ->
                    CompositionLocalProvider(LocalBringIntoViewSpec provides page) {
                        TvCard(item, "${row.id}/${item.id}", { onItem(item) }, { onItemMenu(item) }, subtitle = subtitles) { onFocus(item) }
                    }
                }
            }
        }
    }
}

/** A titled page of rows, such as search results. */
@OptIn(ExperimentalFoundationApi::class)
@Composable
internal fun TvRowsPage(
    title: String?,
    rows: List<TvRow>,
    actions: TvActions,
) {
    val list = rememberLazyListState()
    val down = rememberTvScrollSpec(list, place = 0.2f)
    CompositionLocalProvider(LocalBringIntoViewSpec provides down) {
        LazyColumn(
            Modifier.fillMaxSize(),
            list,
            contentPadding = PaddingValues(vertical = TvTopEdge),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            if (title != null) item(key = "title") {
                Text(
                    title,
                    style = MaterialTheme.typography.headlineMedium,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.padding(horizontal = TvEdge),
                )
            }
            items(rows, key = { it.id }) { TvCardRow(it, actions.open, actions.menu) }
        }
    }
}

/** One song in a list: number, artwork, title and artist, length. */
@Composable
internal fun TvSongLine(
    item: TvItem,
    focusKey: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    number: Int? = null,
    playing: Boolean = false,
    onLongClick: (() -> Unit)? = null,
) {
    TvFocusBox(
        onClick = onClick,
        onLongClick = onLongClick,
        focusedScale = 1.01f,
        sticker = false,
        color = Color.Transparent,
        shape = RoundedCornerShape(14.dp),
        label = listOf(item.title, item.subtitle).filter { it.isNotBlank() }.joinToString(),
        modifier = modifier.fillMaxWidth().tvRemembersFocus(focusKey),
    ) { focused ->
        val accent = if (focused) tvFocusInk else MaterialTheme.colorScheme.primary
        Row(Modifier.padding(horizontal = 10.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
            if (number != null) {
                Box(Modifier.width(30.dp)) {
                    if (playing) {
                        Icon(painterResource(R.drawable.play), null, tint = accent, modifier = Modifier.size(18.dp))
                    } else {
                        Text("$number", style = MaterialTheme.typography.bodyMedium, color = tvQuiet(focused))
                    }
                }
            }
            TvArtwork(item.image, 46.dp, shape = if (item.round) CircleShape else RoundedCornerShape(10.dp), pastel = item.id, edge = false)
            Column(Modifier.weight(1f).padding(horizontal = 14.dp)) {
                Text(
                    item.title,
                    style = MaterialTheme.typography.titleMedium,
                    color = if (playing) accent else LocalContentColor.current,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                if (item.subtitle.isNotBlank()) {
                    Text(
                        item.subtitle,
                        style = MaterialTheme.typography.bodyMedium,
                        color = tvQuiet(focused),
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
            item.song?.duration?.takeIf { it > 0 }?.let {
                Text(makeTimeString(it * 1000L), style = MaterialTheme.typography.bodyMedium, color = tvQuiet(focused))
            }
        }
    }
}

@Composable
internal fun TvLoading(modifier: Modifier = Modifier) {
    Box(modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
}

/** A page with nothing to show: why, and what to do about it. */
@Composable
internal fun TvMessage(
    text: String,
    modifier: Modifier = Modifier,
    onRetry: (() -> Unit)? = null,
) {
    Column(
        modifier.fillMaxSize().padding(horizontal = 48.dp),
        verticalArrangement = Arrangement.spacedBy(18.dp, Alignment.CenterVertically),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(text, style = MaterialTheme.typography.titleMedium, fontSize = 18.sp, textAlign = TextAlign.Center)
        if (onRetry != null) TvButton(stringResource(R.string.retry), onRetry, Modifier.tvRemembersFocus("retry"), primary = true)
    }
}
