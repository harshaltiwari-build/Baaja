/**
 * Metrolist Project (C) 2026
 * Licensed under GPL-3.0 | See git history for contributors
 */

package com.metrolist.music.ui.component.home

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.metrolist.music.R
import com.metrolist.music.models.MediaMetadata
import com.metrolist.music.ui.theme.BaajaCard
import com.metrolist.music.ui.theme.BaajaInk
import com.metrolist.music.ui.theme.BaajaYellow
import com.metrolist.music.ui.theme.baajaInk
import java.time.LocalTime

/** "Good morning / afternoon / evening" heading at the top of Home. */
@Composable
fun BaajaGreeting(modifier: Modifier = Modifier) {
    val hour = remember { LocalTime.now().hour }
    val text =
        stringResource(
            when (hour) {
                in 5..11 -> R.string.baaja_good_morning
                in 12..16 -> R.string.baaja_good_afternoon
                else -> R.string.baaja_good_evening
            },
        )
    Text(
        text = text,
        fontSize = 26.sp,
        fontWeight = FontWeight.Bold,
        letterSpacing = (-0.5).sp,
        color = MaterialTheme.colorScheme.onSurface,
        modifier = modifier.padding(start = BaajaHomeGutter, end = BaajaHomeGutter, top = 4.dp, bottom = 2.dp),
    )
}

/**
 * Yellow "Pick up where you left off" card for a paused song, with how far it got. Fixed brand colours,
 * so it reads the same in light and dark themes.
 */
@Composable
fun BaajaResumeCard(
    song: MediaMetadata,
    progress: Float,
    onResume: () -> Unit,
    modifier: Modifier = Modifier,
) {
    BaajaCard(
        modifier = modifier.fillMaxWidth().padding(horizontal = BaajaHomeGutter, vertical = 8.dp),
        color = BaajaYellow,
        shape = RoundedCornerShape(22.dp),
        onClick = onResume,
    ) {
        Row(
            Modifier.padding(10.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            BaajaArtworkBox(
                thumbnailUrl = song.thumbnailUrl,
                placeholderKey = song.id,
                shadowOffset = 0.dp,
                modifier = Modifier.size(64.dp),
            )
            Column(Modifier.weight(1f)) {
                Text(
                    stringResource(R.string.baaja_resume_label),
                    color = BaajaInk,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Bold,
                    maxLines = 1,
                )
                Text(
                    song.title,
                    color = BaajaInk,
                    fontSize = 16.sp,
                    fontWeight = FontWeight.Bold,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    song.artists.joinToString { it.name },
                    color = BaajaInk.copy(alpha = 0.7f),
                    fontSize = 13.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Spacer(Modifier.height(6.dp))
                Box(
                    Modifier
                        .fillMaxWidth()
                        .height(6.dp)
                        .clip(CircleShape)
                        .background(Color.White.copy(alpha = 0.6f)),
                ) {
                    Box(
                        Modifier
                            .fillMaxWidth(progress.coerceIn(0f, 1f))
                            .fillMaxHeight()
                            .clip(CircleShape)
                            .background(MaterialTheme.colorScheme.primary),
                    )
                }
            }
            Box(
                Modifier
                    .size(48.dp)
                    .clip(CircleShape)
                    .background(MaterialTheme.colorScheme.primary)
                    .border(2.dp, baajaInk, CircleShape),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    painterResource(R.drawable.play),
                    contentDescription = stringResource(R.string.baaja_resume_label),
                    tint = MaterialTheme.colorScheme.onPrimary,
                    modifier = Modifier.size(24.dp),
                )
            }
        }
    }
}
