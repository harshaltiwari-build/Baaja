package com.metrolist.music.tv

import android.app.Application
import android.content.Context
import androidx.test.core.app.ApplicationProvider
import com.metrolist.music.tvsignin.TvAccount
import com.metrolist.music.tvsignin.TvSignIn
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.net.Socket

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [33], application = Application::class)
class TvSignInReceiverTest {
    private val context: Context = ApplicationProvider.getApplicationContext()
    private val account = TvAccount("SAPISID=x", "visitor", "sync", "0", name = "Asha", library = "{}")
    private val saved = mutableListOf<TvAccount>()
    private var accepted = true
    private val receiver =
        TvSignInReceiver(context) {
            saved += it
            accepted
        }

    @After
    fun tearDown() = receiver.stop()

    private val code get() = (receiver.state.value as TvSignInState.Waiting).code

    private suspend fun phoneSends(
        port: Int,
        typed: String,
    ) = withContext(Dispatchers.IO) { Socket("127.0.0.1", port).use { TvSignIn.send(it, typed, account) } }

    @Test
    fun `the right code signs the TV in, library and all`() =
        runBlocking {
            val port = receiver.start()!!
            assertEquals(TvSignIn.Sent.DONE, phoneSends(port, code))
            withTimeout(10_000) { receiver.state.first { it == TvSignInState.Done } }
            assertEquals(listOf(account), saved)
        }

    @Test
    fun `an account YouTube Music refuses is said to be refused, and the next try has a new code`() =
        runBlocking {
            accepted = false
            val port = receiver.start()!!
            val first = code
            phoneSends(port, first)
            withTimeout(10_000) { receiver.state.first { it == TvSignInState.Rejected } }
            receiver.newCode()
            assertNotEquals(first, code)
        }

    @Test
    fun `guessing five times brings a new code`() =
        runBlocking {
            val port = receiver.start()!!
            val first = code
            val wrong = if (first == "22222222") "33333333" else "22222222"
            repeat(5) { assertEquals(TvSignIn.Sent.WRONG_CODE, phoneSends(port, wrong)) }
            withTimeout(10_000) { receiver.state.first { it is TvSignInState.Waiting && it.code != first } }
            assertTrue(saved.isEmpty())
        }
}
