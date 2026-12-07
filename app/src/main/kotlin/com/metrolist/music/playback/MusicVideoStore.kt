/**
 * Metrolist Project (C) 2026
 * Licensed under GPL-3.0 | See git history for contributors
 */

package com.metrolist.music.playback

import android.content.Context
import androidx.core.content.edit
import java.util.Optional
import java.util.concurrent.TimeUnit

/**
 * Remembers between launches which songs have an official music video (and which don't), and where
 * each song starts inside its video, so replaying a song needs no searching or audio download.
 * A found video is kept for a month; "no video" only for a few days, since videos get uploaded later.
 */
internal class MusicVideoStore(
    context: Context,
    private val now: () -> Long = System::currentTimeMillis,
) {
    private val prefs = context.getSharedPreferences("music_videos", Context.MODE_PRIVATE)

    /** null when not known (or expired); empty when the song has no video; otherwise the video's id. */
    fun recall(mediaId: String): Optional<String>? {
        val raw = prefs.getString(VIDEO + mediaId, null) ?: return null
        val target = raw.substringBefore('|')
        val savedAt = raw.substringAfter('|').toLongOrNull() ?: return null
        val maxAge = if (target == NONE) NO_VIDEO_TTL else VIDEO_TTL
        if (now() - savedAt > maxAge) return null
        return if (target == NONE) Optional.empty() else Optional.of(target)
    }

    /** [videoId] is null when the song has no official video. */
    fun remember(
        mediaId: String,
        videoId: String?,
    ) {
        prefs.edit { putString(VIDEO + mediaId, "${videoId ?: NONE}|${now()}") }
    }

    fun offset(key: String): Long? = if (prefs.contains(OFFSET + key)) prefs.getLong(OFFSET + key, 0) else null

    fun rememberOffset(
        key: String,
        offsetMs: Long,
    ) {
        prefs.edit { putLong(OFFSET + key, offsetMs) }
    }

    private companion object {
        const val VIDEO = "v_"
        const val OFFSET = "o_"
        const val NONE = "-"
        val VIDEO_TTL = TimeUnit.DAYS.toMillis(30)
        val NO_VIDEO_TTL = TimeUnit.DAYS.toMillis(3)
    }
}
