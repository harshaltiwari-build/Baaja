package com.metrolist.music.tvsignin

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.io.OutputStream
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import java.util.concurrent.Callable
import java.util.concurrent.Executors

/** Passing a sign-in to a TV, over real sockets on this machine. */
class TvSignInTest {
    private val account =
        TvAccount(cookie = "SAPISID=secret-cookie; SID=x", visitorData = "visitor", dataSyncId = "sync", authUser = "1", name = "नाम", email = "a@example.com")

    @Test
    fun `the right code passes the whole account, however it is typed`() {
        val (received, sent, _) = pair(tvCode = "K7QM4XPT", phoneCode = "k7qm-4xpt")

        assertEquals(TvSignIn.Sent.DONE, sent)
        assertEquals(TvSignIn.Received.Account(account), received)
    }

    @Test
    fun `a wrong code passes nothing`() {
        val (received, sent, _) = pair(tvCode = "K7QM4XPT", phoneCode = "K7QM4XPA")

        assertEquals(TvSignIn.Sent.WRONG_CODE, sent)
        assertEquals(TvSignIn.Received.WrongCode, received)
    }

    @Test
    fun `nothing readable crosses the network`() {
        val (_, sent, traffic) = pair(tvCode = "K7QM4XPT", phoneCode = "K7QM4XPT")

        assertEquals(TvSignIn.Sent.DONE, sent)
        listOf("secret-cookie", "SAPISID", "example.com", "K7QM4XPT").forEach { assertFalse("$it was readable", traffic.contains(it)) }
    }

    @Test
    fun `a TV that doesn't know the code never gets the account`() {
        // Pretends to accept whatever the phone says, as a fake TV on the same Wi-Fi would.
        val sent =
            connected { tv, phone, run ->
                val fake =
                    run {
                        val reader = tv.getInputStream().bufferedReader()
                        val writer = tv.getOutputStream().bufferedWriter()
                        val keys = java.security.KeyPairGenerator.getInstance("EC").apply { initialize(256) }.generateKeyPair()
                        val b64 = java.util.Base64.getEncoder()
                        writer.write("""{"type":"tv","key":"${b64.encodeToString(keys.public.encoded)}","salt":"${b64.encodeToString(ByteArray(16))}"}""" + "\n")
                        writer.flush()
                        reader.readLine()
                        writer.write("""{"type":"ready","proof":"${b64.encodeToString(ByteArray(32))}"}""" + "\n")
                        writer.flush()
                        reader.readLine()
                    }
                val result = TvSignIn.send(phone, "K7QM4XPT", account)
                phone.close()
                assertEquals("the phone sent something after a false proof", null, fake.get())
                result
            }

        assertEquals(TvSignIn.Sent.FAILED, sent)
    }

    @Test
    fun `garbage and hang-ups fail quietly`() {
        val received =
            connected { tv, phone, _ ->
                phone.getOutputStream().write("not json\n".toByteArray())
                phone.close()
                TvSignIn.receive(tv, "K7QM4XPT")
            }

        assertEquals(TvSignIn.Received.Failed, received)
    }

    @Test
    fun `codes are long, clear to read and different each time`() {
        val codes = List(200) { TvSignIn.newCode() }

        assertTrue(codes.all { it.length == TvSignIn.CODE_LENGTH && it == TvSignIn.cleanCode(it) })
        assertTrue(codes.none { code -> code.any { it in "01OIL" } })
        assertEquals(codes.size, codes.toSet().size)
    }

    private fun pair(
        tvCode: String,
        phoneCode: String,
    ): Triple<TvSignIn.Received, TvSignIn.Sent, String> {
        val traffic = ByteArrayOutputStream()
        return connected { tv, phone, run ->
            val received = run { TvSignIn.receive(Recorded(tv, traffic), tvCode) }
            val sent = TvSignIn.send(phone, phoneCode, account)
            Triple(received.get() as TvSignIn.Received, sent, traffic.toString())
        }
    }

    private fun <T> connected(block: (tv: Socket, phone: Socket, run: (() -> Any?) -> java.util.concurrent.Future<Any?>) -> T): T {
        val threads = Executors.newSingleThreadExecutor()
        return ServerSocket(0, 1, InetAddress.getLoopbackAddress()).use { server ->
            Socket(server.inetAddress, server.localPort).use { phone ->
                server.accept().use { tv ->
                    try {
                        block(tv, phone) { threads.submit(Callable { it() }) }
                    } finally {
                        threads.shutdownNow()
                    }
                }
            }
        }
    }

    /** Keeps a copy of everything sent and received, like someone listening on the Wi-Fi. */
    private class Recorded(
        private val inner: Socket,
        private val copy: ByteArrayOutputStream,
    ) : Socket() {
        override fun setSoTimeout(timeout: Int) = inner.setSoTimeout(timeout)

        override fun getInputStream(): InputStream =
            object : InputStream() {
                override fun read() = inner.getInputStream().read().also { if (it >= 0) copy.write(it) }

                override fun read(b: ByteArray, off: Int, len: Int) =
                    inner.getInputStream().read(b, off, len).also { if (it > 0) copy.write(b, off, it) }
            }

        override fun getOutputStream(): OutputStream =
            object : OutputStream() {
                override fun write(b: Int) {
                    copy.write(b)
                    inner.getOutputStream().write(b)
                }

                override fun write(b: ByteArray, off: Int, len: Int) {
                    copy.write(b, off, len)
                    inner.getOutputStream().write(b, off, len)
                }
            }
    }
}
