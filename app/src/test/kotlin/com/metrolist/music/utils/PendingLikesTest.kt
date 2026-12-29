package com.metrolist.music.utils

import com.metrolist.innertubex.InnerTubeHttpException
import io.ktor.http.HttpStatusCode
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.IOException

class PendingLikesTest {
    @get:Rule
    val folder = TemporaryFolder()

    private val file by lazy { folder.root.resolve("pending_likes") }
    private val likes by lazy { PendingLikes(file) }

    @Test
    fun `a like that could not be sent survives a restart and goes out later`() =
        runBlocking {
            likes.add("me", "song", true)
            likes.send("me") { _, _ -> IOException("offline") }

            val restarted = PendingLikes(file)
            assertEquals(mapOf("song" to true), restarted.of("me"))
            val sent = mutableListOf<Pair<String, Boolean>>()
            restarted.send("me") { id, liked -> null.also { sent += id to liked } }
            assertEquals(listOf("song" to true), sent)
            assertEquals(emptyMap<String, Boolean>(), restarted.of("me"))
        }

    @Test
    fun `likes never go to another account`() =
        runBlocking {
            likes.add("me", "mine", true)
            likes.add("other", "theirs", true)
            val sent = mutableListOf<String>()
            likes.send("other") { id, _ -> null.also { sent += id } }
            assertEquals(listOf("theirs"), sent)
            assertEquals(mapOf("mine" to true), likes.of("me"))
        }

    @Test
    fun `only the last change of a song is sent`() =
        runBlocking {
            likes.add("me", "song", true)
            likes.add("me", "song", false)
            assertEquals(mapOf("song" to false), likes.of("me"))
        }

    @Test
    fun `a change made while sending is sent too`() =
        runBlocking {
            likes.add("me", "song", true)
            val sent = mutableListOf<Boolean>()
            likes.send("me") { _, liked ->
                if (sent.isEmpty()) likes.add("me", "song", false)
                null.also { sent += liked }
            }
            assertEquals(listOf(true, false), sent)
            assertEquals(emptyMap<String, Boolean>(), likes.of("me"))
        }

    @Test
    fun `a song YouTube no longer has does not hold up the others`() =
        runBlocking {
            likes.add("me", "gone", true)
            likes.add("me", "song", true)
            likes.send("me") { id, _ -> if (id == "gone") InnerTubeHttpException("likeVideo", HttpStatusCode.NotFound) else null }
            assertEquals(emptyMap<String, Boolean>(), likes.of("me"))
        }

    @Test
    fun `an expired sign-in keeps every like`() =
        runBlocking {
            likes.add("me", "a", true)
            likes.add("me", "b", true)
            var tries = 0
            likes.send("me") { _, _ -> InnerTubeHttpException("likeVideo", HttpStatusCode.Unauthorized).also { tries++ } }
            assertEquals(1, tries)
            assertEquals(setOf("a", "b"), likes.of("me").keys)
        }

    @Test
    fun `a damaged file is ignored`() {
        file.writeText("nonsense\nme\tsong\ttrue")
        assertEquals(mapOf("song" to true), likes.of("me"))
    }
}
