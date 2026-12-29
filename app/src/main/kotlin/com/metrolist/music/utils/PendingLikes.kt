package com.metrolist.music.utils

import com.metrolist.innertubex.InnerTubeHttpException
import io.ktor.http.HttpStatusCode
import timber.log.Timber
import java.io.File

/** Likes and unlikes YouTube has not confirmed yet. Each belongs to the account that made it. */
internal class PendingLikes(
    private val file: File,
) {
    @Synchronized
    fun add(
        account: String,
        songId: String,
        liked: Boolean,
    ) = write(read().apply { remove(account to songId) } + ((account to songId) to liked))

    /** Forgets a sent change, unless the song was changed again in the meantime. */
    @Synchronized
    fun confirm(
        account: String,
        songId: String,
        liked: Boolean,
    ) {
        val all = read()
        if (all.remove(account to songId, liked)) write(all)
    }

    @Synchronized
    fun of(account: String): Map<String, Boolean> = read().filterKeys { it.first == account }.mapKeys { it.key.second }

    @Synchronized
    fun clear() {
        file.delete()
    }

    /** Sends what is waiting, oldest first, and stops at the first failure worth trying again later. */
    suspend fun send(
        account: String,
        send: suspend (songId: String, liked: Boolean) -> Throwable?,
    ) {
        val handled = mutableSetOf<Pair<String, Boolean>>()
        while (true) {
            // Read again each time, because a song can be changed while another is being sent.
            val change = of(account).toList().firstOrNull { it !in handled } ?: return
            handled.add(change)
            val failure = send(change.first, change.second)
            if (failure != null && !isRefusedForGood(failure)) return
            confirm(account, change.first, change.second)
        }
    }

    private fun isRefusedForGood(failure: Throwable) =
        failure is InnerTubeHttpException && (failure.status == HttpStatusCode.BadRequest || failure.status == HttpStatusCode.NotFound)

    private fun read(): MutableMap<Pair<String, String>, Boolean> =
        runCatching {
            (if (file.exists()) file.readLines() else emptyList()).map { it.split(SEPARATOR) }.filter { it.size == 3 }
                .associateTo(mutableMapOf()) { (account, songId, liked) -> (account to songId) to liked.toBoolean() }
        }.onFailure { Timber.w(it, "Failed to read pending likes") }.getOrDefault(mutableMapOf())

    private fun write(all: Map<Pair<String, String>, Boolean>) {
        runCatching {
            val copy = File(file.path + ".new")
            copy.writeText(all.entries.joinToString("\n") { (key, liked) -> listOf(key.first, key.second, liked).joinToString(SEPARATOR) })
            check(copy.renameTo(file))
        }.onFailure { Timber.w(it, "Failed to save pending likes") }
    }

    private companion object {
        const val SEPARATOR = "\t"
    }
}
