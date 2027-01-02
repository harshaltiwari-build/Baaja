/**
 * Metrolist Project (C) 2026
 * Licensed under GPL-3.0 | See git history for contributors
 */

package com.metrolist.music.ui.screens

import android.content.Intent
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.graphics.layer.drawLayer
import androidx.compose.ui.graphics.rememberGraphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.navigation.NavController
import coil3.compose.AsyncImage
import com.metrolist.music.LocalDatabase
import com.metrolist.music.LocalPlayerAwareWindowInsets
import com.metrolist.music.R
import com.metrolist.music.constants.StatPeriod
import com.metrolist.music.ui.component.IconButton
import com.metrolist.music.ui.screens.onboarding.BaajaSegmentedToggle
import com.metrolist.music.ui.theme.BaajaInk
import com.metrolist.music.ui.theme.BaajaPillButton
import com.metrolist.music.ui.utils.backToMain
import com.metrolist.music.utils.ComposeToImage
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

private val RecapPeriods = listOf(StatPeriod.WEEK_1, StatPeriod.MONTH_1, StatPeriod.YEAR_1)
private val CardPurple = androidx.compose.ui.graphics.Color(0xFF7B4DFF)
private val CardYellow = androidx.compose.ui.graphics.Color(0xFFFFE066)
private val CardPaper = androidx.compose.ui.graphics.Color(0xFFFFFDF7)

/** Your listening for a week, month or year, as one story card you can share. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun RecapScreen(navController: NavController) {
    val context = LocalContext.current
    val database = LocalDatabase.current
    val scope = rememberCoroutineScope()
    var periodIndex by rememberSaveable { mutableIntStateOf(1) }
    val period = RecapPeriods[periodIndex]
    val from = remember(period) { period.toLocalDateTime() }
    val songs by remember(from) { database.mostPlayedSongsStats(fromTimeStamp = from, limit = 50) }.collectAsState(initial = null)
    val artists by remember(from) { database.mostPlayedArtists(fromTimeStamp = from, limit = 3) }.collectAsState(initial = null)
    val card = rememberGraphicsLayer()
    val periodLabels =
        listOf(
            stringResource(R.string.baaja_recap_week),
            stringResource(R.string.baaja_recap_month),
            stringResource(R.string.baaja_recap_year),
        )
    val minutes = songs.orEmpty().sumOf { it.timeListened ?: 0L } / 60_000
    val insets = LocalPlayerAwareWindowInsets.current.asPaddingValues()

    LazyColumn(
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = insets.calculateTopPadding() + 8.dp, bottom = insets.calculateBottomPadding() + 16.dp),
        modifier = Modifier.fillMaxSize(),
        verticalArrangement = Arrangement.spacedBy(16.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        item {
            BaajaSegmentedToggle(options = periodLabels, selectedIndex = periodIndex, onSelect = { periodIndex = it })
        }
        item {
            // Drawn into a layer too, so the same pixels can be shared as an image.
            Box(
                Modifier.drawWithContent {
                    card.record { this@drawWithContent.drawContent() }
                    drawLayer(card)
                },
            ) {
                RecapCard(
                    title = stringResource(R.string.baaja_recap_title, periodLabels[periodIndex]),
                    minutes = minutes,
                    songs = songs.orEmpty().take(5).map { Triple(it.title, it.artistName.orEmpty(), it.thumbnailUrl) },
                    artists = artists.orEmpty().map { it.artist.name },
                    empty = songs?.isEmpty() == true,
                )
            }
        }
        item {
            BaajaPillButton(
                text = stringResource(R.string.baaja_recap_share),
                icon = R.drawable.share,
                enabled = songs?.isNotEmpty() == true,
                onClick = {
                    scope.launch {
                        val bitmap = card.toImageBitmap().asAndroidBitmap()
                        val uri = withContext(Dispatchers.IO) { ComposeToImage.saveBitmapAsFile(context, bitmap, "baaja_recap_${System.currentTimeMillis()}") }
                        val share =
                            Intent(Intent.ACTION_SEND)
                                .setType("image/png")
                                .putExtra(Intent.EXTRA_STREAM, uri)
                                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                        context.startActivity(Intent.createChooser(share, null))
                    }
                },
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }

    TopAppBar(
        title = { Text(stringResource(R.string.baaja_recap)) },
        navigationIcon = {
            IconButton(onClick = navController::navigateUp, onLongClick = navController::backToMain) {
                Icon(painterResource(R.drawable.arrow_back), contentDescription = stringResource(R.string.back_button_desc))
            }
        },
    )
}

/** The story card itself, in fixed brand colours so it looks the same whichever theme the app is in. */
@Composable
private fun RecapCard(
    title: String,
    minutes: Long,
    songs: List<Triple<String, String, String>>,
    artists: List<String>,
    empty: Boolean,
) {
    val shape = RoundedCornerShape(28.dp)
    Column(
        Modifier
            .widthIn(max = 340.dp)
            .fillMaxWidth()
            .clip(shape)
            .background(CardPurple)
            .border(3.dp, BaajaInk, shape)
            .padding(22.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Text(title, color = CardYellow, fontWeight = FontWeight.ExtraBold, fontSize = 24.sp, lineHeight = 28.sp)
        if (empty) {
            Text(stringResource(R.string.baaja_recap_empty), color = androidx.compose.ui.graphics.Color.White, fontSize = 16.sp)
            return@Column
        }
        Column(
            Modifier.fillMaxWidth().clip(RoundedCornerShape(20.dp)).background(CardYellow).border(2.dp, BaajaInk, RoundedCornerShape(20.dp)).padding(16.dp),
        ) {
            Text(minutes.toString(), color = BaajaInk, fontWeight = FontWeight.ExtraBold, fontSize = 44.sp, lineHeight = 46.sp)
            Text(stringResource(R.string.baaja_recap_minutes), color = BaajaInk, fontWeight = FontWeight.Bold, fontSize = 15.sp)
        }
        Column(
            Modifier.fillMaxWidth().clip(RoundedCornerShape(20.dp)).background(CardPaper).border(2.dp, BaajaInk, RoundedCornerShape(20.dp)).padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Text(stringResource(R.string.baaja_recap_top_songs), color = BaajaInk, fontWeight = FontWeight.ExtraBold, fontSize = 16.sp)
            songs.forEachIndexed { index, (songTitle, artist, art) ->
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text("${index + 1}", color = CardPurple, fontWeight = FontWeight.ExtraBold, fontSize = 18.sp, modifier = Modifier.width(18.dp))
                    AsyncImage(
                        model = art,
                        contentDescription = null,
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.size(if (index == 0) 52.dp else 40.dp).clip(RoundedCornerShape(10.dp)).border(1.5.dp, BaajaInk, RoundedCornerShape(10.dp)),
                    )
                    Column(Modifier.weight(1f)) {
                        Text(songTitle, color = BaajaInk, fontWeight = FontWeight.Bold, fontSize = if (index == 0) 16.sp else 14.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text(artist, color = BaajaInk.copy(alpha = 0.7f), fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                }
            }
        }
        if (artists.isNotEmpty()) {
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(stringResource(R.string.baaja_recap_top_artists), color = CardYellow, fontWeight = FontWeight.ExtraBold, fontSize = 16.sp)
                artists.forEach { name ->
                    Text(name, color = androidx.compose.ui.graphics.Color.White, fontWeight = FontWeight.Bold, fontSize = 15.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
        }
        Spacer(Modifier.height(2.dp))
        Text("baaja", color = androidx.compose.ui.graphics.Color.White.copy(alpha = 0.8f), fontWeight = FontWeight.ExtraBold, fontSize = 14.sp)
    }
}
