package com.metrolist.music.playback

/**
 * Keeps bulk downloads from tripping YouTube's bot check. Queueing a big playlist used to fire three
 * stream lookups at once, back to back; YouTube then answered every lookup with "confirm you're not a
 * bot" and hundreds of songs were marked failed within minutes.
 *
 * Lookups are spaced [minSpacingMs] apart, and after [tripAfter] refusals in a row the caller is told to
 * hold off for a while: [firstBackoffMs], doubling on each further trip up to [maxBackoffMs].
 */
internal class YouTubeBlockGuard(
    private val minSpacingMs: Long = 1_500,
    private val tripAfter: Int = 3,
    private val firstBackoffMs: Long = 15 * 60_000L,
    private val maxBackoffMs: Long = 2 * 60 * 60_000L,
    private val clock: () -> Long = System::currentTimeMillis,
) {
    class Trip(val backoffMs: Long, val songIds: Set<String>)

    private var nextLookupAt = 0L
    private val refused = linkedSetOf<String>()
    private var trips = 0

    /** Reserves the next lookup slot and returns how long to wait for it. */
    @Synchronized
    fun reserveLookup(): Long {
        val now = clock()
        val at = maxOf(now, nextLookupAt)
        nextLookupAt = at + minSpacingMs
        return at - now
    }

    /** Records a refused lookup; returns the hold-off to take once enough refusals line up, else null. */
    @Synchronized
    fun onRefused(songId: String): Trip? {
        refused += songId
        if (refused.size < tripAfter) return null
        val backoff = (firstBackoffMs shl trips.coerceAtMost(30)).coerceIn(firstBackoffMs, maxBackoffMs)
        trips++
        val songIds = refused.toSet()
        refused.clear()
        return Trip(backoff, songIds)
    }

    @Synchronized
    fun onSucceeded() {
        refused.clear()
        trips = 0
    }
}
