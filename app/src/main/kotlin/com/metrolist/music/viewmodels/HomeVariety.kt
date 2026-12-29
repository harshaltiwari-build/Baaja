package com.metrolist.music.viewmodels

import com.metrolist.innertube.models.EpisodeItem
import com.metrolist.innertube.models.PodcastItem
import com.metrolist.innertube.models.YTItem
import kotlin.random.Random

/**
 * Another order for each [seed]. Every item has its own place in it, so the list doesn't jump around
 * when one song is added or removed while Home is open.
 */
internal fun <T> List<T>.mixed(
    seed: Int,
    id: (T) -> String,
): List<T> = sortedBy { Random(31 * seed + id(it).hashCode()).nextInt() }

/** YouTube sends the same shelves for days. Podcasts stay as they are, newest first. */
internal fun <T : YTItem> List<T>.shuffledShelf(): List<T> =
    if (any { it is PodcastItem || it is EpisodeItem }) this else shuffled()

/**
 * One item for "Surprise me", from [new] music half of the time. What is in [skip] only comes back
 * when there is nothing else.
 */
internal fun <T : YTItem> pickSurprise(
    own: List<T>,
    new: List<T>,
    skip: Set<String>,
    random: Random = Random,
): T? {
    val lists = listOf(own, new).map { list -> list.distinctBy { it.id } }
    return lists
        .map { list -> list.filterNot { it.id in skip } }
        .filter { it.isNotEmpty() }
        .ifEmpty { lists.filter { it.isNotEmpty() } }
        .randomOrNull(random)
        ?.random(random)
}
