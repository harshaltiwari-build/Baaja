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
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.gestures.LocalBringIntoViewSpec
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
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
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

/** Asks the TV for spoken words; null where the TV can't listen. */
@Composable
internal fun rememberTvVoice(onWords: (String) -> Unit): (() -> Unit)? {
    val context = LocalContext.current
    val prompt = stringResource(R.string.baaja_tv_search_hint)
    val intent =
        remember {
            Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                .putExtra(RecognizerIntent.EXTRA_PROMPT, prompt)
        }
    val launcher =
        rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
            if (result.resultCode == Activity.RESULT_OK) result.data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull()?.let(onWords)
        }
    val available = remember { intent.resolveActivity(context.packageManager) != null }
    return if (available) ({ runCatching { launcher.launch(intent) } }) else null
}

/** What to search for, while the words are typed in the field above. */
@Composable
internal fun TvSearchScreen(
    query: String,
    actions: TvActions,
    onSearch: (String) -> Unit,
    viewModel: OnlineSearchSuggestionViewModel = hiltViewModel(),
) {
    LaunchedEffect(query) { viewModel.query.value = query }
    val state by viewModel.viewState.collectAsStateWithLifecycle()
    val history = state.history.map { it.query }
    TvSearchContent(
        searching = query.isNotEmpty(),
        history = history,
        others = (if (query.isEmpty()) state.trending else state.suggestions).filter { it !in history },
        items = remember(state.items) { state.items.mapNotNull { it.toTvItem() }.distinctBy { it.id } },
        onSearch = onSearch,
        actions = actions,
    )
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
internal fun TvSearchContent(
    searching: Boolean,
    history: List<String>,
    others: List<String>,
    items: List<TvItem>,
    onSearch: (String) -> Unit,
    actions: TvActions,
) {
    val spec = remember { TvScrollSpec(place = 0.3f) }
    CompositionLocalProvider(LocalBringIntoViewSpec provides spec) {
        LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(horizontal = TvEdge - 10.dp, vertical = TvTopEdge)) {
            // What was typed has songs too, so only the closest suggestions stay above them.
            val most = if (searching) 3 else 8
            if (history.isNotEmpty()) {
                if (!searching) item(key = "recent") { TvListTitle(stringResource(R.string.baaja_tv_recent_searches)) }
                items(history.distinct().take(most), key = { "history/$it" }) { TvSuggestion(it, R.drawable.history, onSearch) }
            }
            if (others.isNotEmpty()) {
                if (!searching) item(key = "others") { TvListTitle(stringResource(R.string.baaja_tv_trending)) }
                items(others.distinct().take(most), key = { "other/$it" }) { TvSuggestion(it, R.drawable.search, onSearch) }
            }
            items(items, key = { it.id }) { item ->
                TvSongLine(item, "item/${item.id}", { actions.open(item) }, onLongClick = { actions.menu(item) })
            }
        }
    }
}

@Composable
private fun TvListTitle(text: String) =
    Text(
        text,
        style = MaterialTheme.typography.titleLarge,
        modifier = Modifier.padding(start = 10.dp, top = 10.dp, bottom = 6.dp),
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
    ) { focused ->
        Row(Modifier.padding(horizontal = 10.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(painterResource(icon), null, tint = tvQuiet(focused), modifier = Modifier.size(20.dp))
            Text(text, style = MaterialTheme.typography.titleMedium, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(start = 12.dp))
        }
    }
}

/**
 * The search field. The remote passes over it like any button; only choosing it opens the TV's keyboard,
 * which would otherwise cover the screen each time the focus went by.
 */
@Composable
internal fun TvSearchBox(
    search: TvSearchBar,
    modifier: Modifier = Modifier,
) {
    val query = search.query
    val typing = search.typing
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
        search.onTyping(false)
        handBack = true
    }
    val style = MaterialTheme.typography.titleMedium.copy(color = MaterialTheme.colorScheme.onSurface)

    TvFocusBox(
        onClick = { search.onTyping(true) },
        modifier = modifier.focusRequester(box),
        shape = CircleShape,
        outlined = typing,
        focusedScale = 1f,
        shadow = 0.dp,
        fill = false,
        contentAlignment = Alignment.CenterStart,
        label = query.ifEmpty { stringResource(R.string.search) },
    ) {
        Row(Modifier.heightIn(min = 50.dp).padding(horizontal = 20.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(painterResource(R.drawable.search), null, modifier = Modifier.size(20.dp))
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
                        search.onQuery(it.text)
                    },
                    singleLine = true,
                    textStyle = style,
                    cursorBrush = SolidColor(MaterialTheme.colorScheme.primary),
                    keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                    keyboardActions =
                        KeyboardActions(onSearch = {
                            close()
                            if (field.text.isNotBlank()) search.onSubmit(field.text.trim())
                        }),
                    modifier =
                        Modifier
                            .weight(1f)
                            .padding(start = 12.dp)
                            .focusRequester(requester)
                            .onFocusChanged {
                                if (it.isFocused) hadFocus = true else if (hadFocus) search.onTyping(false)
                            },
                )
            } else {
                Text(
                    query.ifEmpty { stringResource(R.string.baaja_tv_search_hint) },
                    style = style,
                    color = if (query.isEmpty()) MaterialTheme.colorScheme.onSurfaceVariant else MaterialTheme.colorScheme.onSurface,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f).padding(start = 12.dp),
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
    if (rows.isEmpty()) TvMessage(stringResource(R.string.no_results_found)) else TvRowsPage(null, rows, actions)
}
