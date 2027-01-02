/**
 * Metrolist Project (C) 2026
 * Licensed under GPL-3.0 | See git history for contributors
 */

package com.metrolist.music.tv

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.gestures.LocalBringIntoViewSpec
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.metrolist.music.R
import com.metrolist.music.ui.theme.BaajaInk
import com.metrolist.music.ui.theme.BaajaYellow
import com.metrolist.music.viewmodels.HomeViewModel
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.filter
import kotlinx.coroutines.launch

@Composable
internal fun TvHomeScreen(
    actions: TvActions,
    viewModel: HomeViewModel = hiltViewModel(),
) {
    LaunchedEffect(Unit) { viewModel.loadHomeData() }
    LifecycleResumeEffect(Unit) {
        viewModel.refreshIfStale()
        onPauseOrDispose {}
    }
    val speedDial by viewModel.speedDialItems.collectAsStateWithLifecycle()
    val quickPicks by viewModel.quickPicks.collectAsStateWithLifecycle()
    val keepListening by viewModel.keepListening.collectAsStateWithLifecycle()
    val accountPlaylists by viewModel.accountPlaylists.collectAsStateWithLifecycle()
    val newReleases by viewModel.newReleases.collectAsStateWithLifecycle()
    val homePage by viewModel.homePage.collectAsStateWithLifecycle()
    val similar by viewModel.similarRecommendations.collectAsStateWithLifecycle()
    val charts by viewModel.chartSongs.collectAsStateWithLifecycle()
    val failed by viewModel.homeFailed.collectAsStateWithLifecycle()
    val finding by viewModel.isRandomizing.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()

    val speedDialTitle = stringResource(R.string.speed_dial)
    val quickPicksTitle = stringResource(R.string.quick_picks)
    val keepListeningTitle = stringResource(R.string.keep_listening)
    val playlistsTitle = stringResource(R.string.baaja_tv_your_playlists)
    val newReleasesTitle = stringResource(R.string.new_release_albums)
    val similarTo = stringResource(R.string.similar_to)
    val chartsTitle = stringResource(R.string.charts)
    val rows =
        remember(speedDial, quickPicks, keepListening, accountPlaylists, newReleases, homePage, similar, charts) {
            buildList {
                add(tvRow("speed_dial", speedDialTitle, speedDial.map { it.toTvItem() }))
                add(tvRow("quick_picks", quickPicksTitle, quickPicks.orEmpty().map { it.toTvItem() }))
                add(tvRow("keep_listening", keepListeningTitle, keepListening.orEmpty().map { it.toTvItem() }))
                add(tvRow("your_playlists", playlistsTitle, accountPlaylists.orEmpty().map { it.toTvItem() }))
                add(tvRow("new_releases", newReleasesTitle, newReleases.map { it.item.toTvItem() }))
                homePage?.sections.orEmpty().forEachIndexed { index, section ->
                    add(tvRow("youtube_$index", section.title, section.items.map { it.toTvItem() }))
                }
                similar.orEmpty().forEach { add(tvRow("similar_${it.title.id}", "$similarTo ${it.title.title}", it.items.map { item -> item.toTvItem() })) }
                add(tvRow("charts", chartsTitle, charts.orEmpty().map { it.toTvItem() }))
            }.filterNotNull()
        }

    TvHomeContent(
        rows = rows,
        failed = failed,
        finding = finding,
        actions = actions,
        onSurprise = { scope.launch { viewModel.getRandomSong()?.toTvItem()?.let(actions.open) } },
        onRetry = viewModel::refresh,
        onNearEnd = { viewModel.loadMoreYouTubeItems(homePage?.continuation) },
    )
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
internal fun TvHomeContent(
    rows: List<TvRow>,
    failed: Boolean,
    finding: Boolean,
    actions: TvActions,
    onSurprise: () -> Unit,
    onRetry: () -> Unit,
    onNearEnd: () -> Unit,
) {
    if (rows.isEmpty()) {
        if (failed) TvMessage(stringResource(R.string.baaja_tv_load_failed), onRetry = onRetry) else TvLoading()
        return
    }
    val list = rememberLazyListState()
    LaunchedEffect(list, rows.size) {
        snapshotFlow { (list.layoutInfo.visibleItemsInfo.lastOrNull()?.index ?: 0) >= rows.size - 1 }
            .distinctUntilChanged()
            .filter { it }
            .collect { onNearEnd() }
    }
    val down = remember { TvScrollSpec(place = 0.2f) }
    CompositionLocalProvider(LocalBringIntoViewSpec provides down) {
        LazyColumn(
            state = list,
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(top = TvTopEdge, bottom = 48.dp),
            verticalArrangement = Arrangement.spacedBy(18.dp),
        ) {
            item(key = "header") {
                Row(
                    Modifier.fillMaxWidth().padding(horizontal = TvEdge),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(stringResource(R.string.home), style = MaterialTheme.typography.headlineMedium)
                    TvButton(
                        stringResource(R.string.baaja_tv_surprise),
                        onSurprise,
                        Modifier.tvRemembersFocus("surprise"),
                        icon = R.drawable.baaja_sd_dice,
                        color = BaajaYellow,
                        ink = BaajaInk,
                        enabled = !finding,
                    )
                }
            }
            items(rows, key = { it.id }) { row -> TvCardRow(row, actions.open, actions.menu) }
        }
    }
}
