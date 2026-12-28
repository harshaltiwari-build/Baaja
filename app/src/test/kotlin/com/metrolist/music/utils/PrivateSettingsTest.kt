/**
 * Metrolist Project (C) 2026
 * Licensed under GPL-3.0 | See git history for contributors
 */

package com.metrolist.music.utils

import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.PreferenceDataStoreFactory
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.preferencesOf
import com.metrolist.music.constants.AccountEmailKey
import com.metrolist.music.constants.AccountNameKey
import com.metrolist.music.constants.DarkModeKey
import com.metrolist.music.constants.InnerTubeCookieKey
import com.metrolist.music.constants.ListenTogetherSessionTokenKey
import com.metrolist.music.constants.SpotifyClientSecretKey
import com.metrolist.music.deviceconnect.DeviceConnectCodeKey
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File

class PrivateSettingsTest {
    @get:Rule
    val folder = TemporaryFolder()

    private val private =
        listOf(
            InnerTubeCookieKey,
            AccountNameKey,
            AccountEmailKey,
            SpotifyClientSecretKey,
            DeviceConnectCodeKey,
            ListenTogetherSessionTokenKey,
        )

    @Test
    fun `a backup keeps settings but none of the private values`() = runBlocking {
        val live = settings("live") { prefs ->
            private.forEach { prefs[it] = "SECRET-${it.name}" }
            prefs[DarkModeKey] = "ON"
        }
        val before = live.readBytes()
        val copy = File(folder.root, "copy.preferences_pb")

        repeat(2) { PrivateSettings.copyWithout(live, copy) }

        assertFalse(copy.readBytes().decodeToString().contains("SECRET-"))
        assertEquals("ON", read(copy)[DarkModeKey])
        assertTrue(before.contentEquals(live.readBytes()))
    }

    @Test
    fun `restoring an old backup keeps the account of this phone and drops the room session`() = runBlocking {
        val backup = settings("backup") { prefs ->
            private.forEach { prefs[it] = "BACKUP-${it.name}" }
            prefs[DarkModeKey] = "OFF"
        }
        val current = preferencesOf(InnerTubeCookieKey to "mine", DarkModeKey to "ON", ListenTogetherSessionTokenKey to "room")
        val restored = File(folder.root, "restored.preferences_pb")

        PrivateSettings.copyWithout(backup, restored, current)

        assertFalse(restored.readBytes().decodeToString().contains("BACKUP-"))
        val prefs = read(restored)
        assertEquals("mine", prefs[InnerTubeCookieKey])
        assertEquals("OFF", prefs[DarkModeKey])
        assertNull(prefs[ListenTogetherSessionTokenKey])
        assertNull(prefs[AccountNameKey])
    }

    @Test
    fun `a damaged settings file fails instead of being copied`() {
        val damaged = folder.newFile("damaged.preferences_pb").apply { writeText("not a settings file") }
        assertThrows(Exception::class.java) {
            runBlocking { PrivateSettings.copyWithout(damaged, File(folder.root, "out.preferences_pb")) }
        }
    }

    private suspend fun settings(
        name: String,
        fill: (androidx.datastore.preferences.core.MutablePreferences) -> Unit,
    ) = File(folder.root, "$name.preferences_pb").also { file -> withStore(file) { it.edit { prefs -> fill(prefs) } } }

    private suspend fun read(file: File): Preferences = withStore(file) { it.data.first() }

    private suspend fun <T> withStore(
        file: File,
        block: suspend (androidx.datastore.core.DataStore<Preferences>) -> T,
    ): T {
        val job = Job()
        return try {
            block(PreferenceDataStoreFactory.create(scope = CoroutineScope(job + Dispatchers.IO)) { file })
        } finally {
            job.cancelAndJoin()
        }
    }
}
