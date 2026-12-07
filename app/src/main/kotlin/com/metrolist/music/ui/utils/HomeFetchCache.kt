package com.metrolist.music.ui.utils

import android.os.SystemClock
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.util.concurrent.ConcurrentHashMap

/**
 * Network lookups made by Home's composables (account history, artist pages, like radios).
 * Their state is lost whenever Home leaves the screen, so without this every return to Home refetched
 * them and parsed the responses on the main thread, which stuttered the tab switch.
 * Entries last 30 minutes; pull to refresh clears them.
 */
object HomeFetchCache {
    private const val MAX_AGE_MILLIS = 30 * 60_000L
    private const val MAX_ENTRIES = 128

    private class Entry(val value: Any, val at: Long)

    private val entries = ConcurrentHashMap<String, Entry>()

    @Suppress("UNCHECKED_CAST")
    fun <T : Any> peek(key: String): T? =
        entries[key]?.takeIf { SystemClock.elapsedRealtime() - it.at < MAX_AGE_MILLIS }?.value as T?

    fun put(key: String, value: Any) {
        if (entries.size >= MAX_ENTRIES) entries.clear()
        entries[key] = Entry(value, SystemClock.elapsedRealtime())
    }

    /** The cached value, or [fetch] run on the IO dispatcher; a null result is not cached so it is retried next time. */
    suspend fun <T : Any> get(key: String, fetch: suspend () -> T?): T? =
        peek(key) ?: withContext(Dispatchers.IO) { fetch() }?.also { put(key, it) }

    fun clear() = entries.clear()
}
