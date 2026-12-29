package com.metrolist.music.sharedlibrary

import io.ktor.client.HttpClient
import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.MockRequestHandleScope
import io.ktor.client.engine.mock.respond
import io.ktor.client.engine.mock.toByteArray
import io.ktor.client.request.HttpRequestData
import io.ktor.client.request.HttpResponseData
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.http.headersOf
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

class LibraryDriveTest {
    private val asked = mutableListOf<String>()

    private fun drive(answer: suspend MockRequestHandleScope.(HttpRequestData) -> HttpResponseData?): LibraryDrive {
        val engine =
            MockEngine { request ->
                asked += "${request.method.value} ${request.url.host}${request.url.encodedPath}"
                answer(request)
                    ?: if (request.url.encodedPath == "/auth/app/token") respond("""{"token":"t${asked.size}","seconds":3599}""") else respond("{}", HttpStatusCode.NotFound)
            }
        return LibraryDrive(HttpClient(engine), "https://site.test", pause = 0) { 0 }
    }

    @Test
    fun `a sleeping website is asked again until it is awake`() =
        runBlocking {
            val drive =
                drive { request ->
                    when {
                        asked.size < 4 -> respond("<html>Bad Gateway</html>", HttpStatusCode.BadGateway, headersOf(HttpHeaders.ContentType, "text/html"))
                        request.url.encodedPath.endsWith("/files") -> respond("""{"files":[]}""")
                        else -> null
                    }
                }
            assertNull(drive.find("s"))
            assertEquals(4, asked.count { it == "POST site.test/auth/app/token" })
        }

    @Test
    fun `an error of the website itself is not asked again`() {
        val drive = drive { respond("""{"error":"Google is not answering right now"}""", HttpStatusCode.BadGateway, headersOf(HttpHeaders.ContentType, "application/json")) }
        assertThrows(IllegalStateException::class.java) { runBlocking { drive.find("s") } }
        assertEquals(1, asked.size)
    }

    @Test
    fun `a library survives the way to Drive and back`() =
        runBlocking {
            var stored = ByteArray(0)
            val drive =
                drive { request ->
                    when {
                        request.method.value == "PATCH" -> {
                            stored = request.body.toByteArray()
                            respond("""{"id":"f","md5Checksum":"m2"}""")
                        }
                        request.url.encodedPath.endsWith("/files/f") -> respond(stored)
                        request.url.encodedPath.endsWith("/files") -> respond("""{"files":[{"id":"f","md5Checksum":"m1"},{"id":"g"}]}""")
                        else -> null
                    }
                }
            assertEquals("m1", drive.find("s")!!.sum)
            val file = LibraryFile(mapOf("artists" to mapOf("a" to Json.parseToJsonElement("""[5,{"title":"Ünï ❤"}]""") as JsonArray), "folders" to emptyMap()), JsonObject(emptyMap()))
            assertEquals("m2", drive.upload("s", "f", file).sum)
            assertEquals("zipped, like the website does", 0x1f.toByte(), stored[0])
            assertEquals(file.lists, drive.download("s", "f").lists)
            assertEquals("one key is enough", 1, asked.count { it.endsWith("/token") })
        }

    @Test
    fun `the first upload makes the file in the private folder`() =
        runBlocking {
            var body = ""
            val drive =
                drive { request ->
                    if (request.url.host != "www.googleapis.com") return@drive null
                    body = request.body.toByteArray().decodeToString()
                    assertTrue(request.body.contentType.toString().startsWith("multipart/related; boundary=baaja"))
                    respond("""{"id":"new","md5Checksum":"m"}""")
                }
            assertEquals("new", drive.upload("s", null, LibraryFile()).id)
            assertTrue(body.contains(""""parents":["appDataFolder"]"""))
        }

    @Test
    fun `an old key is replaced once, and an ended sign-in is told apart from trouble`() {
        var ended = false
        val drive =
            drive { request ->
                when {
                    request.url.encodedPath == "/auth/app/token" -> if (ended) respond("{}", HttpStatusCode.Unauthorized) else null
                    request.headers["Authorization"] == "Bearer t1" -> respond("", HttpStatusCode.Unauthorized)
                    else -> respond("""{"files":[]}""")
                }
            }
        runBlocking { assertNull(drive.find("s")) }
        assertEquals(2, asked.count { it.endsWith("/token") })

        ended = true
        val gone = drive { request -> if (request.url.encodedPath == "/auth/app/token") respond("{}", HttpStatusCode.Unauthorized) else null }
        assertThrows(SignedOutException::class.java) { runBlocking { gone.find("s") } }
        val full = drive { request -> if (request.url.host == "www.googleapis.com") respond("{}", HttpStatusCode.Forbidden) else null }
        assertThrows(DriveRefusedException::class.java) { runBlocking { full.find("s") } }
        val down = drive { request -> if (request.url.encodedPath == "/auth/app/token") respond("", HttpStatusCode.BadGateway) else null }
        assertThrows(IllegalStateException::class.java) { runBlocking { down.find("s") } }
    }

    @Test
    fun `a library of a newer Baaja is left alone`() {
        val drive = drive { request -> if (request.url.host == "www.googleapis.com") respond("""{"app":"baaja","version":2}""") else null }
        assertThrows(NewerLibraryException::class.java) { runBlocking { drive.download("s", "f") } }
    }
}
