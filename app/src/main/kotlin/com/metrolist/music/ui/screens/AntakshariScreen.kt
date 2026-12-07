/**
 * Metrolist Project (C) 2026
 * Licensed under GPL-3.0 | See git history for contributors
 */

package com.metrolist.music.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.foundation.layout.Box
import com.metrolist.music.ui.theme.BaajaYellow
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavController
import coil3.compose.AsyncImage
import com.metrolist.music.LocalPlayerAwareWindowInsets
import com.metrolist.music.LocalPlayerConnection
import com.metrolist.music.R
import com.metrolist.music.antakshari.AntakshariGame
import com.metrolist.music.antakshari.AntakshariRules
import com.metrolist.music.models.MediaMetadata
import com.metrolist.music.extensions.toMediaItem
import com.metrolist.music.playback.queues.ListQueue
import com.metrolist.music.ui.component.IconButton
import com.metrolist.music.ui.component.home.BaajaSearchField
import com.metrolist.music.ui.screens.onboarding.BaajaSegmentedToggle
import com.metrolist.music.ui.screens.onboarding.baajaPastel
import com.metrolist.music.ui.theme.BaajaCard
import com.metrolist.music.ui.theme.BaajaInk
import com.metrolist.music.ui.theme.BaajaPillButton
import com.metrolist.music.ui.theme.baajaInk
import com.metrolist.music.ui.utils.backToMain
import com.metrolist.music.viewmodels.AntakshariViewModel
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

private val TurnTimes = listOf(30, 45, 60, 0)
private const val HOOK_MS = 25_000L

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AntakshariScreen(navController: NavController) {
    val viewModel: AntakshariViewModel = hiltViewModel()
    val stage by viewModel.stage.collectAsStateWithLifecycle()

    when (val current = stage) {
        AntakshariViewModel.Stage.Setup -> SetupContent(onStart = viewModel::start)
        is AntakshariViewModel.Stage.Playing -> GameContent(current.game, viewModel)
        is AntakshariViewModel.Stage.Finished ->
            ResultsContent(current.game, onPlayAgain = viewModel::playAgain, onNewTeams = viewModel::newTeams)
    }

    TopAppBar(
        title = { Text(stringResource(R.string.baaja_antakshari)) },
        navigationIcon = {
            IconButton(onClick = navController::navigateUp, onLongClick = navController::backToMain) {
                Icon(painterResource(R.drawable.arrow_back), contentDescription = stringResource(R.string.back_button_desc))
            }
        },
    )
}

@Composable
private fun screenPadding(): PaddingValues {
    val insets = LocalPlayerAwareWindowInsets.current.asPaddingValues()
    return PaddingValues(start = 16.dp, end = 16.dp, top = insets.calculateTopPadding() + 8.dp, bottom = insets.calculateBottomPadding() + 16.dp)
}

@Composable
private fun SetupContent(onStart: (List<String>, Int) -> Unit) {
    var teamCount by rememberSaveable { mutableIntStateOf(2) }
    val names = remember { mutableStateListOf("", "", "", "") }
    var timeIndex by rememberSaveable { mutableIntStateOf(0) }
    val defaults = (1..4).map { stringResource(R.string.baaja_antakshari_team_default, it) }

    LazyColumn(
        contentPadding = screenPadding(),
        modifier = Modifier.fillMaxSize().imePadding(),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        item {
            BaajaCard(modifier = Modifier.fillMaxWidth(), color = MaterialTheme.colorScheme.secondaryContainer) {
                Row(Modifier.padding(18.dp), horizontalArrangement = Arrangement.spacedBy(14.dp), verticalAlignment = Alignment.CenterVertically) {
                    Icon(painterResource(R.drawable.mic), null, tint = MaterialTheme.colorScheme.onSecondaryContainer, modifier = Modifier.size(36.dp))
                    Text(
                        stringResource(R.string.baaja_antakshari_setup_intro),
                        color = MaterialTheme.colorScheme.onSecondaryContainer,
                        fontSize = 16.sp,
                    )
                }
            }
        }
        item {
            BaajaCard(modifier = Modifier.fillMaxWidth()) {
                Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    SectionTitle(stringResource(R.string.baaja_antakshari_teams))
                    BaajaSegmentedToggle(
                        options = listOf("2", "3", "4"),
                        selectedIndex = teamCount - 2,
                        onSelect = { teamCount = it + 2 },
                    )
                    for (i in 0 until teamCount) {
                        OutlinedTextField(
                            value = names[i],
                            onValueChange = { names[i] = it.take(20) },
                            label = { Text(stringResource(R.string.baaja_antakshari_team_name, i + 1)) },
                            placeholder = { Text(defaults[i]) },
                            singleLine = true,
                            shape = RoundedCornerShape(16.dp),
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                }
            }
        }
        item {
            BaajaCard(modifier = Modifier.fillMaxWidth()) {
                Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    SectionTitle(stringResource(R.string.baaja_antakshari_time))
                    BaajaSegmentedToggle(
                        options = TurnTimes.map { if (it == 0) stringResource(R.string.baaja_antakshari_no_timer) else stringResource(R.string.baaja_antakshari_seconds, it) },
                        selectedIndex = timeIndex,
                        onSelect = { timeIndex = it },
                    )
                }
            }
        }
        item {
            BaajaPillButton(
                text = stringResource(R.string.baaja_antakshari_start),
                icon = R.drawable.play,
                onClick = { onStart((0 until teamCount).map { names[it].trim().ifEmpty { defaults[it] } }, TurnTimes[timeIndex]) },
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }
}

@Composable
private fun GameContent(
    game: AntakshariGame,
    viewModel: AntakshariViewModel,
) {
    val context = LocalContext.current
    val playerConnection = LocalPlayerConnection.current
    val scope = rememberCoroutineScope()
    val suggestions by viewModel.suggestions.collectAsStateWithLifecycle()
    val searchResults by viewModel.searchResults.collectAsStateWithLifecycle()
    var query by remember { mutableStateOf(TextFieldValue()) }
    var message by remember { mutableStateOf<String?>(null) }
    var hookJob by remember { mutableStateOf<Job?>(null) }
    val letterText = game.letter.toString() + (AntakshariRules.devanagari(game.letter)?.let { " · $it" } ?: "")

    // Each turn gets its own countdown; running out hands the same letter to the next team.
    var remaining by remember(game.turn) { mutableIntStateOf(game.turnSeconds) }
    LaunchedEffect(game.turn) {
        if (game.turnSeconds == 0) return@LaunchedEffect
        while (remaining > 0) {
            delay(1_000)
            remaining--
        }
        val nextTeam = game.teams[(game.turn + 1) % game.teams.size].name
        message = context.getString(R.string.baaja_antakshari_times_up, nextTeam, game.letter.toString())
        viewModel.pass()
    }

    // Plays the chorus-ish middle of the song for a short while, then stops it.
    fun playHook(song: MediaMetadata) {
        val connection = playerConnection ?: return
        val durationMs = song.duration.takeIf { it > 0 }?.times(1000L)
        val start = durationMs?.let { (it * 0.3).toLong().coerceAtMost((it - HOOK_MS).coerceAtLeast(0)) } ?: 30_000L
        connection.playQueue(ListQueue(title = context.getString(R.string.baaja_antakshari), items = listOf(song.toMediaItem()), position = start))
        hookJob?.cancel()
        hookJob =
            scope.launch {
                delay(HOOK_MS + 2_000)
                if (connection.player.currentMediaItem?.mediaId == song.id) connection.player.pause()
            }
    }

    fun choose(song: MediaMetadata) {
        val team = game.currentTeam.name
        if (viewModel.sang(song)) {
            val next = AntakshariRules.nextLetter(song.title) ?: game.letter
            message = context.getString(R.string.baaja_antakshari_scored, team, next.toString())
            query = TextFieldValue()
            viewModel.search("")
            playHook(song)
        }
    }

    val showingSearch = query.text.isNotBlank()
    val songs = if (showingSearch) searchResults else suggestions.orEmpty()

    LazyColumn(
        contentPadding = screenPadding(),
        modifier = Modifier.fillMaxSize().imePadding(),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item(key = "scores") { Scoreboard(game) }
        item(key = "letter") { LetterCard(game, letterText, remaining) }
        message?.let { text ->
            item(key = "message") {
                Text(text, fontWeight = FontWeight.Bold, fontSize = 15.sp, color = MaterialTheme.colorScheme.primary, modifier = Modifier.padding(horizontal = 4.dp))
            }
        }
        item(key = "search") {
            BaajaSearchField(
                value = query,
                onValueChange = {
                    query = it
                    viewModel.search(it.text)
                },
                onSearch = { viewModel.search(it) },
                placeholder = stringResource(R.string.baaja_antakshari_search),
                modifier = Modifier.fillMaxWidth(),
            )
        }
        item(key = "list_title") {
            Text(
                if (showingSearch) stringResource(R.string.baaja_antakshari_pick_hint) else stringResource(R.string.baaja_antakshari_suggestions, game.letter.toString()),
                fontWeight = FontWeight.Bold,
                fontSize = 17.sp,
                modifier = Modifier.padding(start = 4.dp, top = 4.dp).semantics { heading() },
            )
        }
        if (!showingSearch && suggestions == null) {
            item(key = "loading") {
                CircularProgressIndicator(Modifier.padding(16.dp).size(32.dp))
            }
        } else if (songs.isEmpty() && !showingSearch) {
            item(key = "empty") {
                Text(stringResource(R.string.baaja_antakshari_no_suggestions), color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(horizontal = 4.dp))
            }
        }
        items(songs, key = { "song_${it.id}" }) { song ->
            val first = AntakshariRules.firstLetter(song.title)
            val reason =
                when {
                    song.id in game.usedSongs -> stringResource(R.string.baaja_antakshari_already_sung)
                    first != game.letter -> stringResource(R.string.baaja_antakshari_wrong_letter, (first ?: '?').toString())
                    else -> null
                }
            SongRow(song, reason, onClick = { choose(song) })
        }
        item(key = "actions") {
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp), modifier = Modifier.padding(top = 8.dp)) {
                BaajaPillButton(
                    text = stringResource(R.string.baaja_antakshari_pass),
                    icon = R.drawable.skip_next,
                    primary = false,
                    onClick = {
                        message = null
                        viewModel.pass()
                    },
                    modifier = Modifier.weight(1f),
                )
                BaajaPillButton(
                    text = stringResource(R.string.baaja_antakshari_end),
                    icon = R.drawable.trophy,
                    primary = false,
                    onClick = viewModel::end,
                    modifier = Modifier.weight(1f),
                )
            }
        }
    }
}

@Composable
private fun Scoreboard(game: AntakshariGame) {
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
        game.teams.forEachIndexed { index, team ->
            val current = index == game.turn % game.teams.size
            val shape = RoundedCornerShape(16.dp)
            // The team on turn gets the thick ink outline.
            Column(
                Modifier
                    .weight(1f)
                    .clip(shape)
                    .background(baajaPastel(index))
                    .border(if (current) 3.dp else 1.5.dp, baajaInk, shape)
                    .padding(horizontal = 10.dp, vertical = 8.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Text(
                    team.name,
                    color = BaajaInk,
                    fontSize = 13.sp,
                    fontWeight = if (current) FontWeight.ExtraBold else FontWeight.Medium,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(team.score.toString(), color = BaajaInk, fontSize = 22.sp, fontWeight = FontWeight.ExtraBold)
            }
        }
    }
}

@Composable
private fun LetterCard(
    game: AntakshariGame,
    letterText: String,
    remaining: Int,
) {
    BaajaCard(modifier = Modifier.fillMaxWidth(), color = MaterialTheme.colorScheme.primary) {
        Box(Modifier.fillMaxWidth()) {
            Column(
                Modifier.fillMaxWidth().padding(horizontal = 64.dp, vertical = 20.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Text(
                    stringResource(R.string.baaja_antakshari_turn, game.currentTeam.name),
                    color = MaterialTheme.colorScheme.onPrimary,
                    fontWeight = FontWeight.Bold,
                    fontSize = 18.sp,
                    textAlign = TextAlign.Center,
                )
                Text(
                    stringResource(R.string.baaja_antakshari_sing),
                    color = MaterialTheme.colorScheme.onPrimary,
                    fontSize = 15.sp,
                    textAlign = TextAlign.Center,
                )
                Text(letterText, color = MaterialTheme.colorScheme.onPrimary, fontWeight = FontWeight.ExtraBold, fontSize = 72.sp, lineHeight = 80.sp, maxLines = 1, softWrap = false)
            }
            if (game.turnSeconds > 0) {
                // Ring timer in the corner: it empties as the turn runs out.
                Box(Modifier.align(Alignment.TopEnd).padding(14.dp).size(52.dp), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(
                        progress = { remaining / game.turnSeconds.toFloat() },
                        color = BaajaYellow,
                        trackColor = MaterialTheme.colorScheme.onPrimary.copy(alpha = 0.3f),
                        strokeWidth = 5.dp,
                        modifier = Modifier.fillMaxSize(),
                    )
                    Text(remaining.toString(), color = MaterialTheme.colorScheme.onPrimary, fontWeight = FontWeight.ExtraBold, fontSize = 17.sp)
                }
            }
        }
    }
}

@Composable
private fun SongRow(
    song: MediaMetadata,
    reason: String?,
    onClick: () -> Unit,
) {
    val enabled = reason == null
    BaajaCard(
        modifier = Modifier.fillMaxWidth(),
        shadowOffset = if (enabled) 3.dp else 0.dp,
        onClick = if (enabled) onClick else null,
    ) {
        Row(
            Modifier.padding(10.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            AsyncImage(
                model = song.thumbnailUrl,
                contentDescription = null,
                modifier = Modifier.size(52.dp).clip(RoundedCornerShape(12.dp)),
            )
            Column(Modifier.weight(1f)) {
                Text(
                    song.title,
                    fontWeight = FontWeight.Bold,
                    fontSize = 16.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    color = MaterialTheme.colorScheme.onSurface.copy(alpha = if (enabled) 1f else 0.45f),
                )
                Text(
                    reason ?: song.artists.joinToString { it.name },
                    fontSize = 14.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    color = if (enabled) MaterialTheme.colorScheme.onSurfaceVariant else MaterialTheme.colorScheme.error,
                )
            }
            if (enabled) Icon(painterResource(R.drawable.play), null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(24.dp))
        }
    }
}

@Composable
private fun ResultsContent(
    game: AntakshariGame,
    onPlayAgain: () -> Unit,
    onNewTeams: () -> Unit,
) {
    val leaders = game.leaders()
    val ranked = game.teams.withIndex().sortedByDescending { it.value.score }
    LazyColumn(
        contentPadding = screenPadding(),
        modifier = Modifier.fillMaxSize(),
        verticalArrangement = Arrangement.spacedBy(14.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        item {
            BaajaCard(modifier = Modifier.fillMaxWidth(), color = MaterialTheme.colorScheme.secondaryContainer) {
                Column(
                    Modifier.fillMaxWidth().padding(24.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Icon(painterResource(R.drawable.trophy), null, tint = MaterialTheme.colorScheme.onSecondaryContainer, modifier = Modifier.size(64.dp))
                    Text(
                        if (leaders.size == 1) stringResource(R.string.baaja_antakshari_winner, leaders.first().name) else stringResource(R.string.baaja_antakshari_draw),
                        color = MaterialTheme.colorScheme.onSecondaryContainer,
                        fontWeight = FontWeight.ExtraBold,
                        fontSize = 28.sp,
                        textAlign = TextAlign.Center,
                    )
                    Text(
                        stringResource(R.string.baaja_antakshari_songs_sung, game.songsSung),
                        color = MaterialTheme.colorScheme.onSecondaryContainer,
                        fontSize = 15.sp,
                    )
                }
            }
        }
        items(ranked, key = { "team_${it.index}" }) { (index, team) ->
            BaajaCard(modifier = Modifier.fillMaxWidth(), color = baajaPastel(index)) {
                Row(Modifier.padding(horizontal = 18.dp, vertical = 14.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text(team.name, color = BaajaInk, fontWeight = FontWeight.Bold, fontSize = 18.sp, modifier = Modifier.weight(1f))
                    Text(pluralStringResource(R.plurals.baaja_antakshari_points, team.score, team.score), color = BaajaInk, fontWeight = FontWeight.ExtraBold, fontSize = 18.sp)
                }
            }
        }
        item {
            Spacer(Modifier.height(4.dp))
            BaajaPillButton(text = stringResource(R.string.baaja_antakshari_play_again), icon = R.drawable.play, onClick = onPlayAgain, modifier = Modifier.fillMaxWidth())
        }
        item {
            BaajaPillButton(text = stringResource(R.string.baaja_antakshari_new_teams), icon = R.drawable.group, primary = false, onClick = onNewTeams, modifier = Modifier.fillMaxWidth())
        }
    }
}

@Composable
private fun SectionTitle(text: String) {
    Text(text, fontWeight = FontWeight.Bold, fontSize = 18.sp, modifier = Modifier.semantics { heading() })
}
