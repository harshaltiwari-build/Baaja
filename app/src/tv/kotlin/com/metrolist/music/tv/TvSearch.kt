/**
 * Metrolist Project (C) 2026
 * Licensed under GPL-3.0 | See git history for contributors
 */

package com.metrolist.music.tv

import android.app.Activity
import android.content.Intent
import android.speech.RecognizerIntent
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.metrolist.music.R
import com.metrolist.music.viewmodels.OnlineSearchSuggestionViewModel
import com.metrolist.music.viewmodels.OnlineSearchViewModel

@Composable
internal fun TvSearchScreen(
    actions: TvActions,
    onSearch: (String) -> Unit,
    viewModel: OnlineSearchSuggestionViewModel = hiltViewModel(),
) {
    val context = LocalContext.current
    var query by rememberSaveable { mutableStateOf("") }
    LaunchedEffect(query) { viewModel.query.value = query }
    val state by viewModel.viewState.collectAsStateWithLifecycle()
    val submit: (String) -> Unit = { text -> if (text.isNotBlank()) onSearch(text.trim()) }

    val voicePrompt = stringResource(R.string.baaja_tv_search_hint)
    val voiceIntent =
        remember {
            Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                .putExtra(RecognizerIntent.EXTRA_PROMPT, voicePrompt)
        }
    val hasVoice = remember { voiceIntent.resolveActivity(context.packageManager) != null }
    val voice =
        rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
            if (result.resultCode != Activity.RESULT_OK) return@rememberLauncherForActivityResult
            result.data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull()?.let {
                query = it
                submit(it)
            }
        }

    val history = state.history.map { it.query }
    TvSearchContent(
        query = query,
        onQuery = { query = it },
        onSubmit = submit,
        onVoice = if (hasVoice) ({ runCatching { voice.launch(voiceIntent) } }) else null,
        history = history,
        others = (if (query.isEmpty()) state.trending else state.suggestions).filter { it !in history },
        othersTitle = if (query.isEmpty()) stringResource(R.string.baaja_tv_trending) else null,
        items = remember(state.items) { state.items.mapNotNull { it.toTvItem() }.distinctBy { it.id } },
        actions = actions,
    )
}

@Composable
internal fun TvSearchContent(
    query: String,
    onQuery: (String) -> Unit,
    onSubmit: (String) -> Unit,
    onVoice: (() -> Unit)?,
    history: List<String>,
    others: List<String>,
    othersTitle: String?,
    items: List<TvItem>,
    actions: TvActions,
) {
    Column(Modifier.fillMaxSize().padding(start = TvEdge, top = TvTopEdge, end = TvEdge), verticalArrangement = Arrangement.spacedBy(16.dp)) {
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
            TvSearchBox(query, onQuery, onSubmit, Modifier.weight(1f))
            if (onVoice != null) TvRoundButton(R.drawable.mic, stringResource(R.string.baaja_tv_voice_search), onVoice, size = 52.dp)
        }
        Row(Modifier.fillMaxSize(), horizontalArrangement = Arrangement.spacedBy(24.dp)) {
            LazyColumn(Modifier.weight(1f), contentPadding = PaddingValues(bottom = TvTopEdge)) {
                if (history.isNotEmpty()) {
                    if (query.isEmpty()) item(key = "recent") { TvListTitle(stringResource(R.string.baaja_tv_recent_searches)) }
                    items(history, key = { "history/$it" }) { TvSuggestion(it, R.drawable.history, onSubmit) }
                }
                if (others.isNotEmpty()) {
                    if (othersTitle != null) item(key = "others") { TvListTitle(othersTitle) }
                    items(others.distinct(), key = { "other/$it" }) { TvSuggestion(it, R.drawable.search, onSubmit) }
                }
            }
            if (items.isNotEmpty()) {
                LazyColumn(Modifier.weight(1.2f), contentPadding = PaddingValues(bottom = TvTopEdge)) {
                    items(items, key = { it.id }) { item ->
                        TvSongLine(item, "item/${item.id}", { actions.open(item) }, onLongClick = { actions.menu(item) })
                    }
                }
            }
        }
    }
}

@Composable
private fun TvListTitle(text: String) =
    Text(
        text,
        style = MaterialTheme.typography.titleMedium,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        modifier = Modifier.padding(start = 14.dp, top = 8.dp, bottom = 4.dp),
    )

@Composable
private fun TvSuggestion(
    text: String,
    icon: Int,
    onSubmit: (String) -> Unit,
) {
    TvFocusBox(
        onClick = { onSubmit(text) },
        modifier = Modifier.fillMaxWidth().tvRemembersFocus("suggestion/$icon/$text"),
        shape = RoundedCornerShape(14.dp),
        focusedScale = 1.01f,
        sticker = false,
        color = Color.Transparent,
        focusedColor = MaterialTheme.colorScheme.surfaceContainerHigh,
    ) {
        Row(Modifier.padding(horizontal = 14.dp, vertical = 11.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(painterResource(icon), null, tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(20.dp))
            Text(text, style = MaterialTheme.typography.titleMedium, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(start = 14.dp))
        }
    }
}

/**
 * The search field. The remote passes over it like any button; only choosing it opens the TV's keyboard,
 * which would otherwise cover the screen each time the focus went by.
 */
@Composable
private fun TvSearchBox(
    query: String,
    onQuery: (String) -> Unit,
    onSubmit: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    var typing by remember { mutableStateOf(false) }
    val box = remember { FocusRequester() }
    // Closing the field takes the focus with it; hand it back to the box unless the viewer moved on.
    var handBack by remember { mutableStateOf(false) }
    LaunchedEffect(handBack) {
        if (handBack) {
            runCatching { box.requestFocus() }
            handBack = false
        }
    }
    fun close() {
        typing = false
        handBack = true
    }
    val style = MaterialTheme.typography.titleMedium.copy(color = MaterialTheme.colorScheme.onSurface)

    TvFocusBox(
        onClick = { typing = true },
        modifier = modifier.focusRequester(box).tvRemembersFocus("search"),
        shape = CircleShape,
        outlined = typing,
        focusedScale = 1f,
        contentAlignment = Alignment.CenterStart,
        label = query.ifEmpty { stringResource(R.string.search) },
    ) {
        Row(Modifier.heightIn(min = 52.dp).padding(horizontal = 20.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(painterResource(R.drawable.search), null, modifier = Modifier.size(22.dp))
            if (typing) {
                val requester = remember { FocusRequester() }
                var hadFocus by remember { mutableStateOf(false) }
                var field by remember { mutableStateOf(TextFieldValue(query, TextRange(query.length))) }
                LaunchedEffect(Unit) { requester.requestFocus() }
                BackHandler { close() }
                BasicTextField(
                    value = field,
                    onValueChange = {
                        field = it
                        onQuery(it.text)
                    },
                    singleLine = true,
                    textStyle = style,
                    cursorBrush = SolidColor(MaterialTheme.colorScheme.primary),
                    keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                    keyboardActions =
                        KeyboardActions(onSearch = {
                            close()
                            onSubmit(field.text)
                        }),
                    modifier =
                        Modifier
                            .weight(1f)
                            .padding(start = 14.dp)
                            .focusRequester(requester)
                            .onFocusChanged {
                                if (it.isFocused) hadFocus = true else if (hadFocus) typing = false
                            },
                )
            } else {
                Text(
                    query.ifEmpty { stringResource(R.string.baaja_tv_search_hint) },
                    style = style,
                    color = if (query.isEmpty()) MaterialTheme.colorScheme.onSurfaceVariant else MaterialTheme.colorScheme.onSurface,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f).padding(start = 14.dp),
                )
            }
        }
    }
}

@Composable
internal fun TvSearchResultsScreen(
    actions: TvActions,
    viewModel: OnlineSearchViewModel = hiltViewModel(),
) {
    val page = viewModel.summaryPage
    val gaveUp = rememberTvGaveUp(page == null)
    if (page == null) {
        if (gaveUp) TvMessage(stringResource(R.string.baaja_tv_load_failed)) else TvLoading()
        return
    }
    val rows = remember(page) { page.summaries.mapIndexedNotNull { index, summary -> tvRow("results_$index", summary.title, summary.items.map { it.toTvItem() }) } }
    if (rows.isEmpty()) TvMessage(stringResource(R.string.no_results_found)) else TvRowsPage(viewModel.query, rows, actions)
}
