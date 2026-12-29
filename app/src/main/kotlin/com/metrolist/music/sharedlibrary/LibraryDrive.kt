package com.metrolist.music.sharedlibrary

import io.ktor.client.HttpClient
import io.ktor.client.engine.okhttp.OkHttp
import io.ktor.client.plugins.HttpTimeout
import io.ktor.client.request.HttpRequestBuilder
import io.ktor.client.request.bearerAuth
import io.ktor.client.request.parameter
import io.ktor.client.request.request
import io.ktor.client.request.setBody
import io.ktor.client.request.url
import io.ktor.client.statement.HttpResponse
import io.ktor.client.statement.bodyAsBytes
import io.ktor.client.statement.bodyAsText
import io.ktor.http.ContentType
import io.ktor.http.HttpMethod
import io.ktor.http.contentType
import io.ktor.http.isSuccess
import kotlinx.coroutines.delay
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.put
import java.io.ByteArrayOutputStream
import java.util.UUID
import java.util.zip.GZIPInputStream
import java.util.zip.GZIPOutputStream

internal class DriveFile(
    val id: String,
    val sum: String?,
)

/** The shared library as it is in the file. Parts of it that this app knows nothing about are kept. */
internal class LibraryFile(
    val lists: Map<String, Map<String, JsonArray>> = emptyMap(),
    val songs: JsonObject = JsonObject(emptyMap()),
)

/** The person has to sign in again. */
internal class SignedOutException : Exception("Google ended this sign-in")

/** The library was saved by a newer version of Baaja. */
internal class NewerLibraryException : Exception("The shared library is from a newer Baaja")

/** Google Drive has no room, or the app may not use its own folder there. */
internal class DriveRefusedException : Exception("Google Drive didn't let Baaja save the library")

/** The one file with the shared library, in Baaja's private folder in the person's own Google Drive. */
internal class LibraryDrive(
    private val http: HttpClient = defaultClient(),
    private val site: String = SITE,
    private val pause: Long = 3_000,
    private val now: () -> Long = System::currentTimeMillis,
) {
    private var token: Pair<String, Long>? = null

    /** Waits until the website answers. */
    suspend fun wake() {
        awake { http.request { url(site) } }
    }

    /** Trades what the sign-in page gave for a lasting session of this app. */
    suspend fun finishSignIn(
        code: String,
        verifier: String,
    ): String {
        val answer = askSite("finish", mapOf("code" to code, "verifier" to verifier))
        return checkNotNull(answer.text("session")) { "No session" }
    }

    /** Whose Drive it is: an id that never changes, and the address to show. */
    suspend fun owner(session: String): Pair<String, String?> {
        val user = json(ask(session, "drive/v3/about") { parameter("fields", "user(permissionId,emailAddress)") })["user"] as JsonObject
        return checkNotNull(user.text("permissionId")) to user.text("emailAddress")
    }

    suspend fun find(session: String): DriveFile? {
        val answer =
            ask(session, "drive/v3/files") {
                parameter("spaces", "appDataFolder")
                parameter("q", "name='$FILE'")
                parameter("orderBy", "createdTime")
                parameter("fields", "files(id,md5Checksum)")
            }
        return (json(answer)["files"] as? JsonArray)?.firstOrNull()?.let(::driveFile)
    }

    suspend fun download(
        session: String,
        id: String,
    ): LibraryFile {
        val bytes = ask(session, "drive/v3/files/$id") { parameter("alt", "media") }.bodyAsBytes()
        val zipped = bytes.size > 2 && bytes[0] == 0x1f.toByte() && bytes[1] == 0x8b.toByte()
        val text = if (zipped) GZIPInputStream(bytes.inputStream()).use { it.readBytes() } else bytes
        val file = Json.parseToJsonElement(text.decodeToString()) as JsonObject
        if (file.text("app") != "baaja" || (file["version"] as? JsonPrimitive)?.intOrNull != 1) throw NewerLibraryException()
        val lists =
            (file["lists"] as? JsonObject).orEmpty().mapValues { (_, list) ->
                (list as? JsonObject).orEmpty().mapNotNull { (id, entry) -> (entry as? JsonArray)?.takeIf { it.isNotEmpty() }?.let { id to it } }.toMap()
            }
        return LibraryFile(lists, file["songs"] as? JsonObject ?: JsonObject(emptyMap()))
    }

    /** Replaces the file [id], or makes the file when there is none. */
    suspend fun upload(
        session: String,
        id: String?,
        file: LibraryFile,
    ): DriveFile {
        val content =
            buildJsonObject {
                put("app", "baaja")
                put("version", 1)
                put("lists", JsonObject(file.lists.mapValues { JsonObject(it.value) }))
                put("songs", file.songs)
            }
        val body = ByteArrayOutputStream().also { out -> GZIPOutputStream(out).use { it.write(content.toString().toByteArray()) } }.toByteArray()
        val answer =
            if (id != null) {
                ask(session, "upload/drive/v3/files/$id", HttpMethod.Patch) {
                    parameter("uploadType", "media")
                    parameter("fields", "id,md5Checksum")
                    contentType(ContentType.Application.OctetStream)
                    setBody(body)
                }
            } else {
                val edge = "baaja${UUID.randomUUID()}"
                val about = """{"name":"$FILE","parents":["appDataFolder"]}"""
                val start =
                    "--$edge\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n$about\r\n" +
                        "--$edge\r\nContent-Type: application/octet-stream\r\n\r\n"
                ask(session, "upload/drive/v3/files", HttpMethod.Post) {
                    parameter("uploadType", "multipart")
                    parameter("fields", "id,md5Checksum")
                    contentType(ContentType("multipart", "related").withParameter("boundary", edge))
                    setBody(start.toByteArray() + body + "\r\n--$edge--".toByteArray())
                }
            }
        return driveFile(json(answer))
    }

    private suspend fun ask(
        session: String,
        path: String,
        method: HttpMethod = HttpMethod.Get,
        about: HttpRequestBuilder.() -> Unit,
    ): HttpResponse {
        repeat(2) {
            val key = token?.takeIf { (_, until) -> now() < until }?.first ?: newToken(session)
            val response =
                http.request {
                    url("$GOOGLE/$path")
                    this.method = method
                    bearerAuth(key)
                    about()
                }
            if (response.status.isSuccess()) return response
            token = null
            when (response.status.value) {
                401 -> Unit
                403 -> throw DriveRefusedException()
                else -> error("Google Drive answered ${response.status.value}")
            }
        }
        throw SignedOutException()
    }

    private suspend fun newToken(session: String): String {
        val answer = askSite("token", mapOf("session" to session))
        val key = checkNotNull(answer.text("token")) { "No token" }
        val seconds = (answer["seconds"] as? JsonPrimitive)?.intOrNull ?: 0
        token = key to now() + (seconds - 60) * 1000L
        return key
    }

    private suspend fun askSite(
        what: String,
        body: Map<String, String>,
    ): JsonObject {
        val response =
            awake {
                http.request {
                    url("$site/auth/app/$what")
                    method = HttpMethod.Post
                    contentType(ContentType.Application.Json)
                    setBody(JsonObject(body.mapValues { JsonPrimitive(it.value) }).toString())
                }
            }
        if (response.status.value == 401) throw SignedOutException()
        check(response.status.isSuccess()) { "The website answered ${response.status.value}" }
        return json(response)
    }

    /** The website sleeps when nobody uses it. Until it is awake its host answers with an error page, where the website itself would answer with JSON. */
    private suspend fun awake(ask: suspend () -> HttpResponse): HttpResponse {
        repeat(WAKE_TRIES) {
            val response = ask()
            if (response.status.value !in 502..504 || response.contentType()?.match(ContentType.Application.Json) == true) return response
            delay(pause)
        }
        return ask()
    }

    private suspend fun json(response: HttpResponse) = Json.parseToJsonElement(response.bodyAsText()) as JsonObject

    private fun driveFile(answer: JsonElement) = (answer as JsonObject).let { DriveFile(checkNotNull(it.text("id")), it.text("md5Checksum")) }

    private fun JsonObject.text(name: String) = (this[name] as? JsonPrimitive)?.contentOrNull

    companion object {
        const val SITE = "https://baaja.harshaltiwari.xyz"
        private const val GOOGLE = "https://www.googleapis.com"
        private const val FILE = "baaja-library"
        private const val WAKE_TRIES = 25

        private fun defaultClient() =
            HttpClient(OkHttp) {
                install(HttpTimeout) {
                    connectTimeoutMillis = 15_000
                    requestTimeoutMillis = 90_000
                }
            }
    }
}
