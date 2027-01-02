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
import androidx.compose.foundation.border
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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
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
import com.metrolist.music.ui.component.home.baajaPastelFor
import com.metrolist.music.ui.theme.BaajaInk
import com.metrolist.music.ui.theme.BaajaYellow
import com.metrolist.music.ui.theme.baajaInk
import com.metrolist.music.ui.theme.baajaSurface
import com.metrolist.music.ui.utils.resize
import com.metrolist.music.utils.makeTimeString

/** TVs can cut off the edges of the picture, so nothing that matters goes closer to them than this. */
internal val TvEdge = 40.dp
internal val TvTopEdge = 28.dp
private val CardSize = 132.dp

/** The colour that says where the remote is. Yellow would be lost on the white of the light theme. */
internal val tvFocusColor: Color
    @Composable
    @ReadOnlyComposable
    get() = if (MaterialTheme.colorScheme.background.luminance() < 0.5f) BaajaYellow else MaterialTheme.colorScheme.primary

/** The focus, with a gap in the colour of the page so it also shows around things that have the focus colour themselves. */
@Composable
private fun Modifier.tvFocusRing(shape: Shape): Modifier =
    border(3.dp, tvFocusColor, shape).border(5.5.dp, MaterialTheme.colorScheme.background, shape)

/**
 * Anything the remote can choose. [sticker] gives it Baaja's ink outline and hard shadow; the focus turns both
 * into [tvFocusColor] and lifts it a little. Without [sticker] they only appear with the focus.
 */
@OptIn(ExperimentalFoundationApi::class)
@Composable
internal fun TvFocusBox(
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    shape: Shape = RoundedCornerShape(18.dp),
    color: Color = MaterialTheme.colorScheme.surface,
    focusedColor: Color = color,
    focusedScale: Float = 1.05f,
    sticker: Boolean = true,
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
                    lit -> Modifier.baajaSurface(tvFocusColor, focusedColor, shape, borderWidth = 0.dp).tvFocusRing(shape)
                    sticker -> Modifier.baajaSurface(baajaInk, color, shape)
                    else -> Modifier.clip(shape).background(color)
                },
            ).then(if (label != null) Modifier.semantics { contentDescription = label } else Modifier)
            .combinedClickable(source, indication = null, enabled = enabled, role = role, onLongClick = onLongClick, onClick = onClick),
        contentAlignment = contentAlignment,
    ) { content(focused) }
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
    TvFocusBox(onClick, modifier, CircleShape, color, enabled = enabled, contentAlignment = Alignment.Center) {
        Row(
            Modifier.heightIn(min = 44.dp).padding(horizontal = 20.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (icon != null) Icon(painterResource(icon), null, tint = ink, modifier = Modifier.size(20.dp))
            Text(text, color = ink, style = MaterialTheme.typography.titleMedium, maxLines = 1)
        }
    }
}

/** One choice out of a few. The chosen one is filled with the ink, like the filters in the phone app. */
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
    color = if (chosen) baajaInk else MaterialTheme.colorScheme.surface,
    ink = if (chosen) MaterialTheme.colorScheme.surface else MaterialTheme.colorScheme.onSurface,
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
    activeColor: Color = MaterialTheme.colorScheme.secondaryContainer,
    activeInk: Color = MaterialTheme.colorScheme.onSecondaryContainer,
) {
    val colors = MaterialTheme.colorScheme
    val container = if (primary) colors.primary else if (active) activeColor else colors.surface
    val ink = if (primary) colors.onPrimary else if (active) activeInk else colors.onSurface
    TvFocusBox(onClick, modifier.size(size), CircleShape, container, focusedScale = 1.12f, label = label, enabled = enabled, contentAlignment = Alignment.Center) {
        Icon(painterResource(icon), null, tint = ink, modifier = Modifier.size(size * 0.46f))
    }
}

/** Artwork asked for at the size it is drawn, which matters on TVs with little memory. */
@Composable
internal fun TvArtwork(
    url: String?,
    size: Dp,
    modifier: Modifier = Modifier,
    shape: Shape = RoundedCornerShape(16.dp),
    shadow: Dp = 3.dp,
    focused: Boolean = false,
    /** Which of Baaja's pastels to show while there is no picture. */
    pastel: String = url.orEmpty(),
) {
    // At most what a 1080p screen shows: on 4K the difference can't be seen from a sofa, but the memory it takes can.
    val pixels = (size.value * LocalDensity.current.density.coerceAtMost(2f)).toInt()
    val color = baajaPastelFor(pastel)
    val surface = if (focused) Modifier.baajaSurface(tvFocusColor, color, shape, 5.dp, 0.dp).tvFocusRing(shape) else Modifier.baajaSurface(baajaInk, color, shape, shadow)
    Box(modifier.size(size).then(surface), contentAlignment = Alignment.Center) {
        if (url.isNullOrEmpty()) {
            Icon(painterResource(R.drawable.music_note), null, tint = BaajaInk, modifier = Modifier.size(size * 0.35f))
        } else {
            AsyncImage(url.resize(pixels, pixels), contentDescription = null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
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
) {
    // The artwork is the sticker here, so the focus lights that up and not a box around the text too.
    val source = remember { MutableInteractionSource() }
    val focused by source.collectIsFocusedAsState()
    val scale by animateFloatAsState(if (focused) 1.07f else 1f, tween(140), label = "tvCardScale")
    val name = listOf(item.title, item.subtitle).filter { it.isNotBlank() }.joinToString()
    Column(
        modifier
            .tvRemembersFocus(focusKey)
            .graphicsLayer {
                scaleX = scale
                scaleY = scale
            }.semantics { contentDescription = name }
            .combinedClickable(source, indication = null, role = Role.Button, onLongClick = onLongClick, onClick = onClick)
            .padding(10.dp)
            .width(CardSize),
        horizontalAlignment = if (item.round) Alignment.CenterHorizontally else Alignment.Start,
    ) {
        TvArtwork(
            item.image,
            CardSize,
            shape = if (item.round) CircleShape else RoundedCornerShape(20.dp),
            focused = focused,
            pastel = item.id,
        )
        Spacer(Modifier.height(11.dp))
        Text(item.title, style = MaterialTheme.typography.titleSmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
        // Kept even when empty, so every card in a row is equally tall.
        Text(
            item.subtitle,
            style = MaterialTheme.typography.bodySmall,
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
) {
    Column {
        Text(
            row.title,
            style = MaterialTheme.typography.titleLarge,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.padding(start = TvEdge, end = TvEdge, bottom = 4.dp),
        )
        val page = LocalBringIntoViewSpec.current
        val along = remember { TvScrollSpec(place = 0.06f) }
        CompositionLocalProvider(LocalBringIntoViewSpec provides along) {
            LazyRow(
                // Going up and down between rows comes back to the card that was left in each.
                modifier = Modifier.focusRestorer().focusGroup(),
                contentPadding = PaddingValues(horizontal = TvEdge - 10.dp, vertical = 6.dp),
                horizontalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                items(row.items, key = { it.id }) { item ->
                    CompositionLocalProvider(LocalBringIntoViewSpec provides page) {
                        TvCard(item, "${row.id}/${item.id}", { onItem(item) }, { onItemMenu(item) })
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
    title: String,
    rows: List<TvRow>,
    actions: TvActions,
) {
    val down = remember { TvScrollSpec(place = 0.2f) }
    CompositionLocalProvider(LocalBringIntoViewSpec provides down) {
        LazyColumn(
            Modifier.fillMaxSize(),
            contentPadding = PaddingValues(top = TvTopEdge, bottom = 48.dp),
            verticalArrangement = Arrangement.spacedBy(18.dp),
        ) {
            item(key = "title") {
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
        focusedColor = MaterialTheme.colorScheme.surfaceContainerHigh,
        shape = RoundedCornerShape(18.dp),
        label = listOf(item.title, item.subtitle).filter { it.isNotBlank() }.joinToString(),
        modifier = modifier.fillMaxWidth().tvRemembersFocus(focusKey),
    ) {
        Row(Modifier.padding(horizontal = 12.dp, vertical = 7.dp), verticalAlignment = Alignment.CenterVertically) {
            if (number != null) {
                Box(Modifier.width(34.dp)) {
                    if (playing) {
                        Icon(painterResource(R.drawable.play), null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(18.dp))
                    } else {
                        Text("$number", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
            }
            TvArtwork(item.image, 42.dp, shape = RoundedCornerShape(12.dp), shadow = 2.dp, pastel = item.id)
            Column(Modifier.weight(1f).padding(horizontal = 14.dp)) {
                Text(
                    item.title,
                    style = MaterialTheme.typography.titleMedium,
                    color = if (playing) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurface,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                if (item.subtitle.isNotBlank()) {
                    Text(
                        item.subtitle,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
            item.song?.duration?.takeIf { it > 0 }?.let {
                Text(makeTimeString(it * 1000L), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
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
        modifier.fillMaxSize().padding(horizontal = 80.dp),
        verticalArrangement = Arrangement.spacedBy(18.dp, Alignment.CenterVertically),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(text, style = MaterialTheme.typography.titleMedium, fontSize = 18.sp, textAlign = TextAlign.Center)
        if (onRetry != null) TvButton(stringResource(R.string.retry), onRetry, Modifier.tvRemembersFocus("retry"), primary = true)
    }
}
