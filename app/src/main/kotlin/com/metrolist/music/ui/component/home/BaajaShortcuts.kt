/**
 * Metrolist Project (C) 2026
 * Licensed under GPL-3.0 | See git history for contributors
 */

package com.metrolist.music.ui.component.home

import androidx.compose.foundation.background
import com.metrolist.music.utils.makeTimeString
import com.metrolist.innertube.models.SongItem
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.graphics.Color
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil3.compose.AsyncImage
import com.metrolist.innertube.models.ArtistItem
import com.metrolist.innertube.models.YTItem
import com.metrolist.music.R
import com.metrolist.music.ui.component.PlayingIndicatorBox
import com.metrolist.music.ui.theme.baajaInk
import com.metrolist.music.ui.theme.baajaOutline
import com.metrolist.music.ui.utils.resize

private val ShortcutShape = RoundedCornerShape(12.dp)

/** Compact Speed dial shortcut, like Spotify's top grid: artwork on the left, the name beside it. */
@Composable
fun BaajaShortcutTile(
    item: YTItem,
    modifier: Modifier = Modifier,
    isActive: Boolean = false,
    isPlaying: Boolean = false,
) {
    val scheme = MaterialTheme.colorScheme
    val placeholder = remember(item.id) { baajaPastelFor(item.id) }
    Row(
        modifier =
            modifier
                .clip(ShortcutShape)
                .background(if (isActive) scheme.primaryContainer else scheme.surface)
                .border(1.5.dp, baajaInk, ShortcutShape),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Box(
            Modifier
                .fillMaxHeight()
                .aspectRatio(1f)
                .background(placeholder),
            contentAlignment = Alignment.Center,
        ) {
            AsyncImage(
                model = remember(item.thumbnail) { item.thumbnail?.resize(160, 160) },
                contentDescription = null,
                contentScale = ContentScale.Crop,
                modifier =
                    if (item is ArtistItem) {
                        Modifier.padding(6.dp).clip(CircleShape).fillMaxHeight().aspectRatio(1f)
                    } else {
                        Modifier.fillMaxHeight().aspectRatio(1f)
                    },
            )
            if (isActive) PlayingIndicatorBox(isActive = true, playWhenReady = isPlaying, color = scheme.onSurface)
        }
        Text(
            text = item.title,
            color = scheme.onSurface,
            fontSize = 13.sp,
            lineHeight = 15.sp,
            fontWeight = FontWeight.Bold,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f).padding(end = 8.dp),
        )
    }
}

/** The "Surprise me" shortcut that plays something random. */
@Composable
fun BaajaShortcutSurprise(
    isLoading: Boolean,
    modifier: Modifier = Modifier,
) {
    val scheme = MaterialTheme.colorScheme
    Row(
        modifier =
            modifier
                .baajaOutline(baajaInk, ShortcutShape, borderWidth = 1.5.dp, shadowOffset = 2.dp)
                .clip(ShortcutShape)
                .background(scheme.primary),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Box(Modifier.fillMaxHeight().aspectRatio(1f), contentAlignment = Alignment.Center) {
            if (isLoading) {
                CircularProgressIndicator(color = scheme.onPrimary, strokeWidth = 2.5.dp, modifier = Modifier.size(22.dp))
            } else {
                Icon(painterResource(R.drawable.baaja_sd_dice), null, tint = scheme.onPrimary, modifier = Modifier.size(26.dp))
            }
        }
        Text(
            text = stringResource(R.string.baaja_sd_surprise),
            color = scheme.onPrimary,
            fontSize = 13.sp,
            fontWeight = FontWeight.Bold,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f).padding(end = 8.dp),
        )
    }
}

private val VideoShape = RoundedCornerShape(20.dp)

/** Wide 16:9 card for music videos, with the running time on the picture like YouTube Music. */
@OptIn(ExperimentalFoundationApi::class)
@Composable
fun BaajaVideoCard(
    video: SongItem,
    onClick: () -> Unit,
    onLongClick: () -> Unit,
    modifier: Modifier = Modifier,
    isActive: Boolean = false,
    isPlaying: Boolean = false,
    width: Dp = 240.dp,
) {
    val scheme = MaterialTheme.colorScheme
    Column(
        modifier =
            modifier
                .width(width + 12.dp)
                .clip(RoundedCornerShape(16.dp))
                .combinedClickable(onClick = onClick, onLongClick = onLongClick)
                .padding(6.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Box(
            Modifier
                .width(width)
                .aspectRatio(16f / 9f)
                .baajaOutline(baajaInk, VideoShape, borderWidth = 2.5.dp, shadowOffset = 3.dp)
                .clip(VideoShape)
                .background(baajaPastelFor(video.id)),
        ) {
            AsyncImage(
                model = video.thumbnail,
                contentDescription = null,
                contentScale = ContentScale.Crop,
                modifier = Modifier.matchParentSize(),
            )
            if (isActive) {
                Box(Modifier.matchParentSize().background(Color.Black.copy(alpha = 0.4f)))
                PlayingIndicatorBox(isActive = true, playWhenReady = isPlaying, color = Color.White, modifier = Modifier.align(Alignment.Center))
            }
            video.duration?.let {
                Text(
                    text = makeTimeString(it * 1000L),
                    color = Color.White,
                    fontSize = 11.sp,
                    fontWeight = FontWeight.Bold,
                    modifier =
                        Modifier
                            .align(Alignment.BottomEnd)
                            .padding(6.dp)
                            .clip(RoundedCornerShape(4.dp))
                            .background(Color.Black.copy(alpha = 0.7f))
                            .padding(horizontal = 5.dp, vertical = 1.dp),
                )
            }
        }
        Text(
            text = video.title,
            color = scheme.onSurface,
            fontSize = 16.sp,
            fontWeight = FontWeight.Bold,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.padding(top = 4.dp),
        )
        Text(
            text = video.artists.joinToString { it.name },
            color = scheme.onSurfaceVariant,
            fontSize = 14.sp,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}
