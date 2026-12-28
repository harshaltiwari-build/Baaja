/**
 * Baaja Project (C) 2026
 * Licensed under GPL-3.0 | See git history for contributors
 */

package com.metrolist.music.ui.screens.playlist

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import com.metrolist.innertube.models.SongItem
import com.metrolist.music.R
import com.metrolist.music.ui.component.BaajaGroupTitle
import com.metrolist.music.ui.component.BaajaPill
import com.metrolist.music.ui.component.YouTubeListItem

/** Songs that fit the playlist, under its own songs. They are only looked up once the listener scrolls this far. */
@OptIn(ExperimentalFoundationApi::class)
internal fun LazyListScope.playlistSuggestions(
    suggestions: List<SongItem>,
    isLoading: Boolean,
    addedIds: Set<String>,
    playingId: String?,
    isPlaying: Boolean,
    onLoad: () -> Unit,
    onShowOthers: () -> Unit,
    onAdd: (SongItem) -> Unit,
    onPlay: (SongItem) -> Unit,
    onShowMenu: (SongItem) -> Unit,
) {
    item(key = "suggestions_header", contentType = "suggestions_header") {
        LaunchedEffect(Unit) {
            if (suggestions.isEmpty()) onLoad()
        }
        if (suggestions.isEmpty()) {
            Spacer(Modifier.height(1.dp))
        } else {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier.fillMaxWidth().padding(top = 20.dp, bottom = 6.dp, end = 16.dp),
            ) {
                BaajaGroupTitle(stringResource(R.string.baaja_playlist_suggestions_title), Modifier.weight(1f))
                BaajaPill(
                    text = stringResource(R.string.baaja_playlist_suggestions_others),
                    onClick = onShowOthers,
                    primary = false,
                    enabled = !isLoading,
                    height = 40.dp,
                )
            }
        }
    }
    items(
        items = suggestions,
        key = { "suggestion_${it.id}" },
        contentType = { "suggestion" },
    ) { song ->
        YouTubeListItem(
            item = song,
            isActive = song.id == playingId,
            isPlaying = isPlaying,
            trailingContent = {
                val added = song.id in addedIds
                IconButton(
                    onClick = { onAdd(song) },
                    enabled = !added,
                ) {
                    Icon(
                        painter = painterResource(if (added) R.drawable.check else R.drawable.add),
                        contentDescription =
                            stringResource(
                                if (added) R.string.baaja_playlist_suggestions_added else R.string.baaja_playlist_suggestions_add,
                                song.title,
                            ),
                        tint = if (added) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurface,
                    )
                }
            },
            modifier =
                Modifier
                    .combinedClickable(
                        onClick = { onPlay(song) },
                        onLongClick = { onShowMenu(song) },
                    ).animateItem(),
        )
    }
}
