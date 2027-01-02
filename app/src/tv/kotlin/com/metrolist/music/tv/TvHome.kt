/**
 * Metrolist Project (C) 2026
 * Licensed under GPL-3.0 | See git history for contributors
 */

package com.metrolist.music.tv

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.focusGroup
import androidx.compose.foundation.gestures.BringIntoViewSpec
import androidx.compose.foundation.gestures.LocalBringIntoViewSpec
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
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.focusRestorer
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.metrolist.music.R
import com.metrolist.music.ui.component.home.baajaMoodIconFor
import com.metrolist.music.ui.theme.BaajaInk
import com.metrolist.music.viewmodels.HomeViewModel
import java.time.LocalTime
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.filter
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable

/** What Home shows. It is kept, so the next start has something to show before YouTube has answered. */
@Serializable
internal data class TvHomePage(
    val shortcuts: List<TvItem> = emptyList(),
    val moods: List<TvMood> = emptyList(),
    val rows: List<TvRow> = emptyList(),
) {
    val isEmpty get() = shortcuts.isEmpty() && rows.isEmpty()

    /** This page as it is, and below it what only [other] has. */
    fun with(other: TvHomePage): TvHomePage {
        val have = rows.mapTo(mutableSetOf()) { it.title }
        return copy(moods = moods.ifEmpty { other.moods }, rows = rows + other.rows.filter { it.title !in have }.map { it.copy(id = "new_${it.id}") })
    }
}

@Serializable
internal data class TvMood(
    val title: String,
    val route: String,
)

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
    val explore by viewModel.explorePage.collectAsStateWithLifecycle()
    val similar by viewModel.similarRecommendations.collectAsStateWithLifecycle()
    val charts by viewModel.chartSongs.collectAsStateWithLifecycle()
    val failed by viewModel.homeFailed.collectAsStateWithLifecycle()
    val finding by viewModel.isRandomizing.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()

    val quickPicksTitle = stringResource(R.string.quick_picks)
    val keepListeningTitle = stringResource(R.string.keep_listening)
    val playlistsTitle = stringResource(R.string.baaja_tv_your_playlists)
    val newReleasesTitle = stringResource(R.string.baaja_home_new_releases)
    val similarTo = stringResource(R.string.similar_to)
    val chartsTitle = stringResource(R.string.charts)
    val fresh =
        remember(speedDial, quickPicks, keepListening, accountPlaylists, newReleases, homePage, explore, similar, charts) {
            TvHomePage(
                shortcuts = speedDial.mapNotNull { it.toTvItem() }.distinctBy { it.id }.take(SHORTCUTS),
                moods = explore?.moodAndGenres.orEmpty().distinctBy { it.title }.take(MOODS).map { TvMood(it.title, "youtube_browse/${it.endpoint.browseId}?params=${it.endpoint.params}") },
                rows =
                    buildList {
                        add(tvRow("new_releases", newReleasesTitle, newReleases.map { it.item.toTvItem() }))
                        add(tvRow("quick_picks", quickPicksTitle, quickPicks.orEmpty().map { it.toTvItem() }))
                        add(tvRow("keep_listening", keepListeningTitle, keepListening.orEmpty().map { it.toTvItem() }))
                        add(tvRow("your_playlists", playlistsTitle, accountPlaylists.orEmpty().map { it.toTvItem() }))
                        homePage?.sections.orEmpty().forEachIndexed { index, section ->
                            add(tvRow("youtube_$index", section.title, section.items.map { it.toTvItem() }))
                        }
                        similar.orEmpty().forEach { add(tvRow("similar_${it.title.id}", "$similarTo ${it.title.title}", it.items.map { item -> item.toTvItem() })) }
                        add(tvRow("charts", chartsTitle, charts.orEmpty().map { it.toTvItem() }))
                    }.filterNotNull(),
            )
        }

    val ready = homePage?.sections?.isNotEmpty() == true
    val kept = rememberTvKeptHome(fresh, ready, complete = ready && fresh.moods.isNotEmpty() && newReleases.isNotEmpty())
    // A new start for the fresh page: rows hold on to what they showed, and would begin in the middle.
    key(kept.old) {
        TvHomeContent(
            page = kept.page,
            failed = failed,
            finding = finding,
            actions = actions,
            onMood = { actions.go(it.route) },
            onSurprise = { scope.launch { viewModel.getRandomSong()?.toTvItem()?.let(actions.open) } },
            onRetry = viewModel::refresh,
            onNearEnd = { viewModel.loadMoreYouTubeItems(homePage?.continuation) },
            modifier =
                Modifier.onPreviewKeyEvent {
                    kept.touched()
                    false
                },
        )
    }
}

/**
 * What is chosen takes the upper half, with its picture and name readable from the sofa, and the rows move past
 * below it one at a time.
 */
@OptIn(ExperimentalFoundationApi::class)
@Composable
internal fun TvHomeContent(
    page: TvHomePage,
    failed: Boolean,
    finding: Boolean,
    actions: TvActions,
    onMood: (TvMood) -> Unit,
    onSurprise: () -> Unit,
    onRetry: () -> Unit,
    onNearEnd: () -> Unit,
    modifier: Modifier = Modifier,
) {
    if (page.isEmpty) {
        if (failed) TvMessage(stringResource(R.string.baaja_tv_load_failed), onRetry = onRetry) else TvHomePlaceholder()
        return
    }
    val list = rememberLazyListState()
    LaunchedEffect(list, page.rows.size) {
        snapshotFlow { list.layoutInfo.run { (visibleItemsInfo.lastOrNull()?.index ?: 0) >= totalItemsCount - 2 } }
            .distinctUntilChanged()
            .filter { it }
            .collect { onNearEnd() }
    }
    val speedDialTitle = stringResource(R.string.speed_dial)
    val first = remember(page) { tvRow("speed_dial", speedDialTitle, page.shortcuts) }
    var chosen by remember { mutableStateOf((first ?: page.rows.first()).items.first()) }
    var sticker by remember { mutableStateOf<TvSticker?>(null) }
    val show = { item: TvItem ->
        chosen = item
        sticker = null
    }
    val surprise = TvItem("surprise", stringResource(R.string.baaja_tv_surprise), stringResource(R.string.baaja_sd_surprise_hint), null)

    Box(modifier.fillMaxSize()) {
        val corner = Modifier.align(Alignment.TopEnd).fillMaxWidth(0.68f).fillMaxHeight(0.78f)
        TvBackdrop(chosen.image, corner)
        sticker?.let { TvStickerBackdrop(it, corner) }
        Column(Modifier.fillMaxSize()) {
            TvHero(chosen, Modifier.height(HeroHeight).fillMaxWidth(0.66f).padding(start = TvEdge, top = TvTopEdge))
            CompositionLocalProvider(LocalBringIntoViewSpec provides TvRowSpec) {
                LazyColumn(Modifier.weight(1f).focusGroup(), list, contentPadding = PaddingValues(bottom = RowHeight)) {
                    if (first != null) item(key = first.id) { TvCardRow(first, actions.open, actions.menu, subtitles = false, onFocus = show) }
                    item(key = "moods") {
                        TvMoodRow(
                            page.moods,
                            finding,
                            onMood,
                            onSurprise,
                            onFocus = { mood, picture ->
                                show(if (mood == null) surprise else TvItem("mood", mood.title, "", null))
                                sticker = picture
                            },
                        )
                    }
                    items(page.rows, key = { it.id }) { row -> TvCardRow(row, actions.open, actions.menu, subtitles = false, onFocus = show) }
                }
            }
        }
    }
}

/** Puts the row that has the focus right under the large picture, its title included. */
@OptIn(ExperimentalFoundationApi::class)
private object TvRowSpec : BringIntoViewSpec {
    override fun calculateScrollDistance(
        offset: Float,
        size: Float,
        containerSize: Float,
    ): Float = offset - containerSize * ROW_TITLE_SHARE
}

@Composable
private fun TvHero(
    chosen: TvItem,
    modifier: Modifier,
) {
    Column(modifier) {
        Text(tvGreeting(), style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Spacer(Modifier.weight(1f))
        Text(
            chosen.title,
            style = MaterialTheme.typography.displaySmall,
            fontWeight = FontWeight.ExtraBold,
            lineHeight = 42.sp,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
        )
        Text(
            chosen.subtitle,
            style = MaterialTheme.typography.titleLarge,
            fontWeight = FontWeight.Normal,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.padding(top = 6.dp),
        )
        Spacer(Modifier.height(22.dp))
    }
}

@Composable
private fun tvGreeting(): String {
    val hour = remember { LocalTime.now().hour }
    return stringResource(
        when (hour) {
            in 5..11 -> R.string.baaja_good_morning
            in 12..16 -> R.string.baaja_good_afternoon
            else -> R.string.baaja_good_evening
        },
    )
}

/** "Surprise me" and the moods, as the stickers they are in the phone app. */
@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun TvMoodRow(
    moods: List<TvMood>,
    finding: Boolean,
    onMood: (TvMood) -> Unit,
    onSurprise: () -> Unit,
    onFocus: (TvMood?, TvSticker) -> Unit,
) {
    val colors = MaterialTheme.colorScheme
    Column(Modifier.padding(bottom = RowGap)) {
        Text(stringResource(R.string.mood_and_genres), style = MaterialTheme.typography.titleLarge, maxLines = 1, modifier = Modifier.padding(horizontal = TvEdge))
        val page = LocalBringIntoViewSpec.current
        val state = rememberLazyListState()
        CompositionLocalProvider(LocalBringIntoViewSpec provides rememberTvScrollSpec(state, place = 0.06f)) {
            LazyRow(
                Modifier.focusRestorer().focusGroup(),
                state,
                contentPadding = PaddingValues(horizontal = TvEdge, vertical = 12.dp),
                horizontalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                itemsIndexed(listOf<TvMood?>(null) + moods, key = { _, mood -> mood?.title ?: "surprise" }) { index, mood ->
                    val sticker =
                        if (mood == null) TvSticker(R.drawable.baaja_sd_dice, colors.primary, colors.onPrimary) else TvSticker(baajaMoodIconFor(mood.title), tvPastels[index % tvPastels.size])
                    CompositionLocalProvider(LocalBringIntoViewSpec provides page) {
                        TvMoodTile(
                            title = mood?.title ?: stringResource(R.string.baaja_tv_surprise),
                            sticker = sticker,
                            enabled = mood != null || !finding,
                            onClick = { if (mood == null) onSurprise() else onMood(mood) },
                            modifier = Modifier.tvRemembersFocus("mood/${mood?.title}", first = false).onFocusChanged { if (it.isFocused) onFocus(mood, sticker) },
                        )
                    }
                }
            }
        }
    }
}

private class TvSticker(
    val icon: Int,
    val color: Color,
    /** Null for the ones that have their own colors. */
    val tint: Color? = null,
)

@Composable
private fun TvStickerImage(
    sticker: TvSticker,
    modifier: Modifier,
) = Image(painterResource(sticker.icon), null, modifier, colorFilter = sticker.tint?.let(ColorFilter::tint))

/** What a mood has for a picture: its color and its sticker, large. */
@Composable
private fun TvStickerBackdrop(
    sticker: TvSticker,
    modifier: Modifier,
) {
    val page = MaterialTheme.colorScheme.background
    Box(modifier.background(Brush.horizontalGradient(0.15f to page, 1f to sticker.color)).background(Brush.verticalGradient(0.35f to page.copy(alpha = 0f), 0.97f to page))) {
        TvStickerImage(sticker, Modifier.align(Alignment.TopEnd).padding(top = 44.dp, end = 64.dp).size(150.dp))
    }
}

@Composable
private fun TvMoodTile(
    title: String,
    sticker: TvSticker,
    enabled: Boolean,
    onClick: () -> Unit,
    modifier: Modifier,
) {
    TvFocusBox(
        onClick,
        modifier.size(176.dp, 118.dp),
        RoundedCornerShape(20.dp),
        sticker.color,
        focusedScale = 1.07f,
        sticker = false,
        fill = false,
        enabled = enabled,
        label = title,
    ) {
        Column(Modifier.fillMaxSize().padding(14.dp), verticalArrangement = Arrangement.SpaceBetween) {
            TvStickerImage(sticker, Modifier.size(42.dp))
            Text(title, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, color = sticker.tint ?: BaajaInk, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}

/** The page's outline while there is nothing to fill it with yet. */
@Composable
private fun TvHomePlaceholder() {
    val color = MaterialTheme.colorScheme.surfaceVariant
    Column(Modifier.fillMaxSize().padding(start = TvEdge, top = TvTopEdge)) {
        Text(tvGreeting(), style = MaterialTheme.typography.displaySmall, fontWeight = FontWeight.ExtraBold)
        Spacer(Modifier.height(HeroHeight - 44.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(18.dp)) { repeat(5) { Box(Modifier.size(TvCardSize).background(color, RoundedCornerShape(16.dp))) } }
    }
}

private val HeroHeight = 226.dp
private val RowGap = 14.dp

/** Lets the last row come up to the picture too. */
private val RowHeight = 90.dp
private const val ROW_TITLE_SHARE = 0.11f
private const val SHORTCUTS = 15
private const val MOODS = 12
