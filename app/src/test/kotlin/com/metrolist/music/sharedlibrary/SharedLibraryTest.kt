package com.metrolist.music.sharedlibrary

import android.app.Application
import android.content.Context
import androidx.core.net.toUri
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.metrolist.music.db.InternalDatabase
import com.metrolist.music.db.MusicDatabase
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.File
import java.security.MessageDigest
import java.util.Base64

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [33], application = Application::class)
class SharedLibraryTest {
    private val context: Context = ApplicationProvider.getApplicationContext()
    private val room = Room.inMemoryDatabaseBuilder(context, InternalDatabase::class.java).build()
    private val library = SharedLibrary(context, MusicDatabase(room), CoroutineScope(Dispatchers.Unconfined))

    @After
    fun tearDown() = room.close()

    @Test
    fun `the sign-in page only gets the hash of a secret that is new each time`() {
        val page = library.signInPage()
        val secret = File(context.noBackupFilesDir, "shared_library_sign_in").readText()
        val hash = Base64.getUrlEncoder().withoutPadding().encodeToString(MessageDigest.getInstance("SHA-256").digest(secret.toByteArray()))
        assertEquals("baaja.harshaltiwari.xyz", page.host)
        assertEquals(context.packageName, page.getQueryParameter("app"))
        assertEquals(hash, page.getQueryParameter("challenge"))
        assertFalse(secret in page.toString())
        assertNotEquals(hash, library.signInPage().getQueryParameter("challenge"))
    }

    @Test
    fun `only its own links are taken`() {
        assertFalse(library.handle("https://music.youtube.com/watch?v=x".toUri()))
        assertFalse(library.handle("https://signin/?code=x".toUri()))
        assertFalse(library.handle("${context.packageName}://listen?code=x".toUri()))
        assertTrue(library.handle("${context.packageName}://signin?code=x".toUri()))
        assertFalse("a code nobody here asked for does nothing", library.status.value.connected)
    }

    @Test
    fun `emptying the library forgets what was synced first`() =
        runBlocking {
            val known = File(context.noBackupFilesDir, "shared_library_known").apply { writeText("{}") }
            SharedLibrary.withoutSharing(context) { assertFalse(known.exists()) }
        }
}
