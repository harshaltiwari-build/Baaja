package com.metrolist.music.sharedlibrary

import com.metrolist.music.sharedlibrary.LibraryMerge.item
import com.metrolist.music.sharedlibrary.LibraryMerge.time
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class LibraryMergeTest {
    private fun json(text: String): JsonElement = Json.parseToJsonElement(text)

    private fun cloud(vararg entries: Pair<String, String>) = entries.associate { (id, entry) -> id to json(entry) as JsonArray }

    private fun held(
        print: String,
        item: String = "\"$print\"",
    ) = Held(print) { json(item) }

    private fun marksAfter(
        merged: MergedList,
        mine: Map<String, Held>,
        old: Map<String, Mark> = emptyMap(),
        applied: Map<String, String?> = merged.incoming.mapValues { (_, item) -> item?.toString()?.trim('"') },
    ) = LibraryMerge.marks(merged, mine, applied, old, 100)

    @Test
    fun `the first time nothing is lost on either side`() {
        val mine = mapOf("here" to held("a"), "both" to held("mine"))
        val merged = LibraryMerge.merge(mine, emptyMap(), cloud("there" to "[5,\"b\"]", "both" to "[5,\"theirs\"]", "gone" to "[5]"), 100, first = true)
        assertEquals(mapOf("there" to json("\"b\""), "both" to json("\"theirs\"")), merged.incoming)
        assertEquals(json("[100,\"a\"]"), merged.cloud["here"])
        assertEquals(json("[5,\"theirs\"]"), merged.cloud["both"])
        assertEquals(json("[5]"), merged.cloud["gone"])
    }

    @Test
    fun `the first time a removal elsewhere does not take away what is here`() {
        val merged = LibraryMerge.merge(mapOf("a" to held("a")), emptyMap(), cloud("a" to "[500]"), 100, first = true)
        assertTrue(merged.incoming.isEmpty())
        assertEquals(json("[501,\"a\"]"), merged.cloud["a"])
    }

    @Test
    fun `the first time the settings of the phone win`() {
        val merged = LibraryMerge.merge(mapOf("theme" to held("dark")), emptyMap(), cloud("theme" to "[500,\"light\"]"), 100, first = true, phoneFirst = true)
        assertTrue(merged.incoming.isEmpty())
        assertEquals(json("[501,\"dark\"]"), merged.cloud["theme"])
    }

    @Test
    fun `after that the latest change wins on both sides`() {
        val marks = mapOf("a" to Mark(10, "old"), "b" to Mark(10, "old"), "c" to Mark(10, "old"), "d" to Mark(10, "old"))
        val mine = mapOf("a" to held("new"), "b" to held("old"), "d" to held("old"))
        val merged = LibraryMerge.merge(mine, marks, cloud("a" to "[10,\"old\"]", "b" to "[20,\"theirs\"]", "c" to "[10,\"old\"]", "d" to "[30]"), 100, first = false)
        assertEquals(mapOf("b" to json("\"theirs\""), "d" to null), merged.incoming)
        assertEquals(json("[100,\"new\"]"), merged.cloud["a"])
        assertEquals("a removal is sent", json("[100]"), merged.cloud["c"])
        val after = marksAfter(merged, mine, marks)
        assertEquals(Mark(100, "new"), after["a"])
        assertEquals(Mark(20, "theirs", came = 100), after["b"])
        assertNull(after.getValue("c").print)
        assertNull(after.getValue("d").print)
    }

    @Test
    fun `nothing is sent when nothing changed`() {
        val there = cloud("a" to "[10,\"x\"]", "b" to "[10]")
        val merged = LibraryMerge.merge(mapOf("a" to held("x")), mapOf("a" to Mark(10, "x"), "b" to Mark(10)), there, 100, first = false)
        assertTrue(merged.incoming.isEmpty())
        assertEquals(there, merged.cloud)
    }

    @Test
    fun `a file that another device put back is brought up to date again`() {
        val marks = mapOf("a" to Mark(50, "new"), "b" to Mark(50), "c" to Mark(50, "c"))
        val merged = LibraryMerge.merge(mapOf("a" to held("new"), "c" to held("c")), marks, cloud("a" to "[10,\"old\"]", "b" to "[10,\"b\"]"), 100, first = false)
        assertTrue(merged.incoming.isEmpty())
        assertEquals(cloud("a" to "[50,\"new\"]", "b" to "[50]", "c" to "[50,\"c\"]"), merged.cloud)
    }

    @Test
    fun `a playlist changed on both sides keeps the songs of both`() {
        val merged =
            LibraryMerge.merge(
                mapOf("p" to held("new", """{"name":"P","songs":[{"id":"1"},{"id":"3"}]}""")),
                mapOf("p" to Mark(10, "old")),
                cloud("p" to """[20,{"name":"P","folder":"f","songs":[{"id":"1"},{"id":"2"}]}]"""),
                100,
                first = false,
            )
        val expected = json("""{"name":"P","folder":"f","songs":[{"id":"1"},{"id":"2"},{"id":"3"}]}""")
        assertEquals(expected, merged.incoming["p"])
        assertEquals(expected, merged.cloud.getValue("p").item)
        assertEquals(100, merged.cloud.getValue("p").time)
    }

    @Test
    fun `what only the website keeps about a playlist stays`() {
        val merged =
            LibraryMerge.merge(
                mapOf("p" to held("new", """{"name":"New","songs":[{"id":"1","title":"x"},{"id":"2"}]}""")),
                mapOf("p" to Mark(10, "old")),
                cloud("p" to """[10,{"name":"Old","folder":"f","songs":[{"id":"1","title":"x","playId":"9"}]}]"""),
                100,
                first = false,
            )
        assertEquals(json("""{"name":"New","folder":"f","songs":[{"id":"1","title":"x","playId":"9"},{"id":"2"}]}"""), merged.cloud.getValue("p").item)
    }

    @Test
    fun `what could not be brought over is tried again and never counts as removed`() {
        val there = cloud("add" to "[20,\"x\"]", "take" to "[20]")
        val mine = mapOf("take" to held("t"))
        val marks = mapOf("take" to Mark(10, "t"))
        val merged = LibraryMerge.merge(mine, marks, there, 100, first = false)
        val after = marksAfter(merged, mine, marks, applied = emptyMap())
        assertFalse("add" in after)
        val again = LibraryMerge.merge(mine, after, there, 200, first = false)
        assertEquals(merged.incoming, again.incoming)
        assertEquals(there, again.cloud)
    }

    @Test
    fun `a clock that is behind does not lose a change`() {
        val merged = LibraryMerge.merge(mapOf("a" to held("new")), mapOf("a" to Mark(500, "old")), cloud("a" to "[500,\"old\"]"), 100, first = false)
        assertEquals(json("[501,\"new\"]"), merged.cloud["a"])
    }

    @Test
    fun `an empty item does not stop anything`() {
        val merged = LibraryMerge.merge(emptyMap(), emptyMap(), cloud("a" to "[5,{}]"), 100, first = false)
        assertEquals(JsonObject(emptyMap()), merged.incoming["a"])
    }
}
