package com.metrolist.music.sharedlibrary

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.long

/** One thing in this phone's library. [print] changes whenever something that is shared about it changes. */
internal class Held(
    val print: String,
    build: () -> JsonElement,
) {
    val item by lazy(LazyThreadSafetyMode.NONE, build)
}

/** What this phone knew about a thing after its last sync. A null [print] means it was removed. [came]: when it arrived. */
@Serializable
internal data class Mark(
    val time: Long,
    val print: String? = null,
    val came: Long = 0,
)

/**
 * One list of the shared library after a merge. [cloud]: what the file should hold, as `id: [time, item]`, or `id: [time]`
 * for something removed. [incoming]: what has to change on this phone, null for something to remove.
 */
internal class MergedList(
    val cloud: Map<String, JsonArray>,
    val incoming: Map<String, JsonElement?>,
)

/** The same rules as the website's merge.js: the latest change wins, and "missing" never means "removed". */
internal object LibraryMerge {
    const val REMEMBER_REMOVAL = 90 * 86_400_000L

    /**
     * [first]: this phone never synced with this library before, so nothing missing here counts as removed. What both
     * sides have is then taken from the file, or from here when [phoneFirst].
     */
    fun merge(
        mine: Map<String, Held>,
        marks: Map<String, Mark>,
        cloud: Map<String, JsonArray>,
        now: Long,
        first: Boolean,
        phoneFirst: Boolean = false,
    ): MergedList {
        val out = LinkedHashMap(cloud)
        val incoming = LinkedHashMap<String, JsonElement?>()

        fun send(
            id: String,
            time: Long,
            item: JsonElement?,
        ) {
            out[id] = JsonArray(listOfNotNull(JsonPrimitive(time), item))
        }

        for (id in mine.keys + marks.keys + cloud.keys) {
            val held = mine[id]
            val mark = marks[id]
            val time = cloud[id]?.time ?: -1
            val item = cloud[id]?.item
            val known = mark?.time ?: 0
            when {
                held != null && mark?.print != held.print -> {
                    val at = maxOf(now, known + 1)
                    when {
                        first && item != null && !phoneFirst -> incoming[id] = item
                        first -> send(id, maxOf(at, time + 1), overlay(item, held.item))
                        item != null && time > known && songsOf(item) != null && songsOf(held.item) != null -> {
                            val both = combine(item.jsonObject, held.item.jsonObject)
                            incoming[id] = both
                            send(id, maxOf(at, time + 1), both)
                        }
                        time >= at -> incoming[id] = item
                        else -> send(id, at, overlay(item, held.item))
                    }
                }
                held == null && mark?.print != null -> {
                    val at = maxOf(now, known + 1)
                    if (time >= at) item?.let { incoming[id] = it } else send(id, at, null)
                }
                time > known || (mark == null && item != null) -> if (item != null || held != null) incoming[id] = item
                // Another device overwrote the file with an older copy.
                mark != null && time < known -> send(id, known, held?.item)
            }
        }
        return MergedList(out, incoming)
    }

    /**
     * [applied]: the prints of what came in, null for what was taken out. What is missing there could not be applied, so
     * it stays unknown and is tried again next time.
     */
    fun marks(
        merged: MergedList,
        mine: Map<String, Held>,
        applied: Map<String, String?>,
        old: Map<String, Mark>,
        now: Long,
    ): Map<String, Mark> =
        buildMap {
            for ((id, entry) in merged.cloud) {
                val came = id in merged.incoming
                if (came && id !in applied) {
                    old[id]?.let { put(id, it) }
                    continue
                }
                val print = if (came) applied[id] else mine[id]?.print
                when {
                    entry.item != null -> if (print != null) put(id, Mark(entry.time, print, if (came) now else old[id]?.came ?: 0))
                    id in old || came -> put(id, Mark(entry.time))
                }
            }
        }

    val JsonArray.time: Long get() = this[0].jsonPrimitive.long
    val JsonArray.item: JsonElement? get() = getOrNull(1)

    /** The website keeps more about some things than the app does, like the folder of a playlist. */
    private fun overlay(
        theirs: JsonElement?,
        ours: JsonElement,
    ): JsonElement {
        if (theirs !is JsonObject || ours !is JsonObject) return ours
        val known = songsOf(theirs)?.associateBy { it.songId } ?: return JsonObject(theirs + ours)
        val songs = songsOf(ours)?.map { known[it.songId] ?: it }
        return JsonObject(theirs + ours + listOfNotNull(songs?.let { "songs" to JsonArray(it) }))
    }

    private fun songsOf(item: JsonElement) = (item as? JsonObject)?.get("songs") as? JsonArray

    /** Both sides changed the same playlist, so it keeps the songs of both. */
    private fun combine(
        theirs: JsonObject,
        ours: JsonObject,
    ): JsonObject {
        val songs = songsOf(theirs)!!
        val have = songs.mapTo(HashSet()) { it.songId }
        return JsonObject(theirs + ("songs" to JsonArray(songs + songsOf(ours)!!.filter { have.add(it.songId) })))
    }

    private val JsonElement.songId get() = jsonObject["id"]?.jsonPrimitive?.contentOrNull
}
