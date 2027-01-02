/**
 * Metrolist Project (C) 2026
 * Licensed under GPL-3.0 | See git history for contributors
 */

package com.metrolist.music.tv

import androidx.annotation.DrawableRes
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Icon
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.metrolist.music.ui.theme.baajaInk
import com.metrolist.music.ui.theme.baajaSurface

internal class TvChoice(
    val text: String,
    @param:DrawableRes val icon: Int? = null,
    val onClick: () -> Unit,
)

/** A question or a menu over the page. The first choice has the focus, so make it the harmless one. */
@Composable
internal fun TvDialog(
    title: String,
    choices: List<TvChoice>,
    onDismiss: () -> Unit,
) {
    // A dialog is a window of its own, which would go back to the TV's own idea of how big a dp is.
    val density = LocalDensity.current
    Dialog(onDismiss, DialogProperties(usePlatformDefaultWidth = false)) {
        CompositionLocalProvider(
            LocalDensity provides density,
            LocalTvFocus provides remember { TvFocusMemory() },
            LocalContentColor provides MaterialTheme.colorScheme.onSurface,
        ) {
            Box(Modifier.fillMaxSize().padding(vertical = TvTopEdge), contentAlignment = Alignment.Center) {
                Column(
                    Modifier
                        .width(420.dp)
                        .baajaSurface(baajaInk, MaterialTheme.colorScheme.surface, RoundedCornerShape(28.dp), 5.dp)
                        .verticalScroll(rememberScrollState())
                        .padding(24.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Text(
                        title,
                        style = MaterialTheme.typography.titleLarge,
                        maxLines = 4,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.padding(start = 14.dp, end = 14.dp, bottom = 10.dp),
                    )
                    choices.forEachIndexed { index, choice ->
                        TvFocusBox(
                            onClick = {
                                onDismiss()
                                choice.onClick()
                            },
                            modifier = Modifier.fillMaxWidth().tvRemembersFocus("choice/$index"),
                            shape = RoundedCornerShape(14.dp),
                            focusedScale = 1f,
                            sticker = false,
                            focusedColor = MaterialTheme.colorScheme.surfaceContainerHigh,
                            contentAlignment = Alignment.CenterStart,
                        ) {
                            Row(
                                Modifier.heightIn(min = 46.dp).padding(horizontal = 14.dp),
                                horizontalArrangement = Arrangement.spacedBy(14.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                if (choice.icon != null) Icon(painterResource(choice.icon), null, modifier = Modifier.size(20.dp))
                                Text(choice.text, style = MaterialTheme.typography.titleMedium)
                            }
                        }
                    }
                }
            }
        }
    }
}
