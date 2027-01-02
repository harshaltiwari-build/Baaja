/**
 * Metrolist Project (C) 2026
 * Licensed under GPL-3.0 | See git history for contributors
 */

package com.metrolist.music.ui.utils

import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp

private const val SMALLEST_FIT = 0.72f

/** How much smaller a page made for [wanted] has to be drawn to fit in [available]. Never larger than designed. */
internal fun fitScale(
    available: Dp,
    wanted: Dp,
): Float = (available / wanted).coerceIn(SMALLEST_FIT, 1f)

/** Draws a page that can't scroll a little smaller on a short screen, so nothing in it is cut off or squeezed away. */
@Composable
internal fun FitHeight(
    available: Dp,
    wanted: Dp,
    content: @Composable () -> Unit,
) {
    val density = LocalDensity.current
    val scale = fitScale(available, wanted)
    CompositionLocalProvider(LocalDensity provides Density(density.density * scale, density.fontScale), content = content)
}
