package com.metrolist.music.sharedlibrary

import com.metrolist.music.sharedlibrary.LibraryMerge.item
import com.metrolist.music.sharedlibrary.LibraryMerge.time
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull

/**
 * What this phone knew after its last sync. [sum]: the checksum of the file it was the same as. [unfinished]: something in
 * there could not be brought over yet. [facts]: a print of what was said about the liked songs. [owner]:
 * whose library it was.
 */
@Serializable
internal data class Known(
    val sum: String? = null,
    val lists: Map<String, Map<String, Mark>> = emptyMap(),
    val unfinished: Boolean = false,
    val facts: Int = 0,
    val owner: String = "",
)

/** One meeting of this phone's library and the shared file. [settingsFromHere]: whose settings win the first time. */
internal class LibrarySync(
    private val store: LibraryStore,
    private val now: Long = System.currentTimeMillis(),
    private val settingsFromHere: Boolean = true,
) {
    /** [file]: what the shared file should become, null when it is right as it is. */
    class Result(
        val known: Known,
        val file: LibraryFile?,
    )

    suspend fun changedHere(known: Known): Boolean =
        store.facts().hashCode() != known.facts || store.gather(emptyMap(), known.lists["plays"].orEmpty()).any { (list, held) ->
            val marks = marksOf(list, known, held, settle = false)
            held.any { (id, thing) -> marks[id]?.print != thing.print } || marks.any { (id, mark) -> mark.print != null && id !in held }
        }

    /** [known] null: this phone never synced with this library. */
    suspend fun run(
        known: Known?,
        cloud: LibraryFile,
    ): Result {
        val mine = store.gather(cloud.lists["settings"].orEmpty(), known?.lists?.get("plays").orEmpty())
        val lists = LinkedHashMap(cloud.lists)
        val marks = LinkedHashMap<String, Map<String, Mark>>()
        var unfinished = false
        for (list in ORDER) {
            val held = mine[list].orEmpty()
            val there = cloud.lists[list].orEmpty()
            val before = marksOf(list, known ?: Known(), held)
            val floor = floorOf(list, held)
            val (ours, others) = there.entries.partition { (id, entry) -> store.handles(list, id, entry.item) && !(list == "plays" && id.older(floor)) }
            val merged =
                LibraryMerge.merge(
                    mine = held,
                    marks = before,
                    cloud = ours.associate { it.toPair() },
                    now = now,
                    first = known == null,
                    phoneFirst = settingsFromHere && list == "settings",
                )
            val applied = if (merged.incoming.isEmpty()) emptyMap() else store.apply(list, merged.incoming, cloud.songs)
            if (!applied.keys.containsAll(merged.incoming.keys)) unfinished = true
            val after = LibraryMerge.marks(merged, held, applied, before, now)
            val file = prune(list, others.associate { it.toPair() } + merged.cloud)
            // What another device forgot must not be brought back by this one.
            marks[list] = after.filterKeys { it in file }
            if (file.isNotEmpty() || list in cloud.lists) lists[list] = file
        }
        // Only phones know these. One that has nothing new to say leaves the words of another phone alone.
        val facts = store.facts()
        val said = cloud.lists[FACTS].orEmpty()
        val same = facts.hashCode() == known?.facts
        val news = facts.filter { (id, fact) -> if (same) id !in said else (said[id]?.item as? JsonPrimitive)?.contentOrNull != fact }
        lists[FACTS] = said + news.mapValues { (id, fact) -> JsonArray(listOf(JsonPrimitive(maxOf(now, (said[id]?.time ?: 0) + 1)), JsonPrimitive(fact))) }

        val changed = lists.any { (list, entries) -> entries != cloud.lists[list].orEmpty() }
        return Result(Known(lists = marks, unfinished = unfinished, facts = facts.hashCode()), if (changed) LibraryFile(lists, songsOf(lists["plays"].orEmpty(), cloud.songs)) else null)
    }

    private fun marksOf(
        list: String,
        known: Known,
        held: Map<String, Held>,
        settle: Boolean = true,
    ): Map<String, Mark> {
        val marks = known.lists[list].orEmpty()
        return when (list) {
            // A setting that is no longer chosen here is not a wish to take it away everywhere.
            "settings" -> marks.filterKeys { it in held }
            "plays" -> floorOf(list, held).let { floor -> marks.filterKeys { !it.older(floor) } }
            // YouTube can take a moment to show what was just added there, and a sync with it then takes the thing out here.
            "artists", "saved", "episodes" -> marks.filterNot { (id, mark) -> settle && mark.print != null && id !in held && now - mark.came < SETTLE }
            else -> marks
        }
    }

    /** Only the newest plays are shared. Older ones are not gone, they just don't count. */
    private fun floorOf(
        list: String,
        held: Map<String, Held>,
    ) = if (list == "plays" && held.size >= LibraryStore.MOST_PLAYS) held.keys.minOf { it.toLongOrNull() ?: 0 } else 0

    private fun String.older(floor: Long) = floor > 0 && (toLongOrNull() ?: 0) < floor

    private fun prune(
        list: String,
        entries: Map<String, JsonArray>,
    ): Map<String, JsonArray> {
        val remembered = entries.filterValues { it.item != null || it.time > now - LibraryMerge.REMEMBER_REMOVAL }
        if (list != "plays") return remembered
        val live = remembered.filterValues { it.item != null }.keys.mapNotNull { it.toLongOrNull() }
        if (live.size <= LibraryStore.MOST_PLAYS) return remembered
        val floor = live.sortedDescending()[LibraryStore.MOST_PLAYS - 1]
        return remembered.filterKeys { !it.older(floor) }
    }

    private suspend fun songsOf(
        plays: Map<String, JsonArray>,
        there: JsonObject,
    ): JsonObject {
        val ids = plays.values.mapNotNullTo(LinkedHashSet()) { ((it.item as? JsonArray)?.firstOrNull() as? JsonPrimitive)?.contentOrNull }
        val songs = LinkedHashMap<String, JsonElement>()
        for (id in ids) (there[id] ?: store.song(id))?.let { songs[id] = it }
        return JsonObject(songs)
    }

    private companion object {
        /** Playlists come before pins, which can point to them. */
        val ORDER = listOf("settings", "blocked", "hidden", "artists", "saved", "playlists", "pins", "episodes", "plays", "offsets")
        const val FACTS = "facts"
        const val SETTLE = 120_000L
    }
}
