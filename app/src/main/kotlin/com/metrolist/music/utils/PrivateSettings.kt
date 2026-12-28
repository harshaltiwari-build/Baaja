/**
 * Metrolist Project (C) 2026
 * Licensed under GPL-3.0 | See git history for contributors
 */

package com.metrolist.music.utils

import androidx.datastore.preferences.core.PreferenceDataStoreFactory
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.emptyPreferences
import com.metrolist.music.constants.AccountChannelHandleKey
import com.metrolist.music.constants.AccountEmailKey
import com.metrolist.music.constants.AccountNameKey
import com.metrolist.music.constants.BaajaAccountImageKey
import com.metrolist.music.constants.DataSyncIdKey
import com.metrolist.music.constants.InnerTubeAuthUserKey
import com.metrolist.music.constants.InnerTubeCookieKey
import com.metrolist.music.constants.ListenTogetherRoomCodeKey
import com.metrolist.music.constants.ListenTogetherSessionTimestampKey
import com.metrolist.music.constants.ListenTogetherSessionTokenKey
import com.metrolist.music.constants.ListenTogetherUserIdKey
import com.metrolist.music.constants.SpotifyClientIdKey
import com.metrolist.music.constants.SpotifyClientSecretKey
import com.metrolist.music.constants.VisitorDataKey
import com.metrolist.music.deviceconnect.DeviceConnectCodeKey
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancelAndJoin
import java.io.File

/** Settings that open an account or a session. They stay on this phone: a backup neither carries nor changes them. */
object PrivateSettings {
    private val ACCOUNT_KEYS =
        listOf(
            InnerTubeCookieKey,
            VisitorDataKey,
            DataSyncIdKey,
            InnerTubeAuthUserKey,
            AccountNameKey,
            AccountEmailKey,
            AccountChannelHandleKey,
            BaajaAccountImageKey,
            SpotifyClientIdKey,
            SpotifyClientSecretKey,
            DeviceConnectCodeKey,
        )

    // Dropped on restore too: a room session must not follow a server address that came from a backup.
    private val SESSION_KEYS =
        listOf(
            ListenTogetherSessionTokenKey,
            ListenTogetherRoomCodeKey,
            ListenTogetherUserIdKey,
            ListenTogetherSessionTimestampKey,
        )

    /** Copies the settings file [source] to [target] without its private values, putting in the account values of [current]. */
    suspend fun copyWithout(
        source: File,
        target: File,
        current: Preferences = emptyPreferences(),
    ) {
        source.copyTo(target, overwrite = true)
        val job = SupervisorJob()
        try {
            PreferenceDataStoreFactory.create(scope = CoroutineScope(job + Dispatchers.IO)) { target }.edit { prefs ->
                (ACCOUNT_KEYS + SESSION_KEYS).forEach { prefs.remove(it) }
                ACCOUNT_KEYS.forEach { key -> current[key]?.let { prefs[key] = it } }
            }
        } finally {
            job.cancelAndJoin()
        }
    }
}
