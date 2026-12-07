package com.metrolist.music.playback

import android.net.Uri
import androidx.core.net.toUri
import androidx.media3.common.C
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DataSource
import androidx.media3.datasource.DataSpec
import androidx.media3.datasource.TransferListener
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import java.io.ByteArrayOutputStream

@UnstableApi
@RunWith(RobolectricTestRunner::class)
class ChunkedRangeDataSourceTest {
    private val file = ByteArray(25) { it.toByte() }

    /** Serves the `&range=a-b` slice of [file] named in the URL, like googlevideo, and records each request. */
    private class FakeServer(private val file: ByteArray) : DataSource {
        val requests = mutableListOf<String>()
        private var body = ByteArray(0)
        private var offset = 0
        private var uri: Uri? = null

        override fun addTransferListener(transferListener: TransferListener) = Unit

        override fun open(dataSpec: DataSpec): Long {
            uri = dataSpec.uri
            val url = dataSpec.uri.toString()
            requests += url.substringAfter("?")
            val (start, end) = Regex("""range=(\d+)-(\d+)""").find(url)!!.destructured
            body = file.copyOfRange(start.toInt(), end.toInt() + 1).copyOfRange(dataSpec.position.toInt(), end.toInt() - start.toInt() + 1)
            offset = 0
            return body.size.toLong()
        }

        override fun read(buffer: ByteArray, offset: Int, length: Int): Int {
            if (this.offset >= body.size) return C.RESULT_END_OF_INPUT
            val n = minOf(length, body.size - this.offset)
            body.copyInto(buffer, offset, this.offset, this.offset + n)
            this.offset += n
            return n
        }

        override fun getUri(): Uri? = uri

        override fun close() = Unit
    }

    private fun readAll(source: DataSource, spec: DataSpec): ByteArray {
        val out = ByteArrayOutputStream()
        source.open(spec)
        val buffer = ByteArray(4)
        while (true) {
            val n = source.read(buffer, 0, buffer.size)
            if (n == C.RESULT_END_OF_INPUT) break
            out.write(buffer, 0, n)
        }
        source.close()
        return out.toByteArray()
    }

    @Test
    fun largeFileIsFetchedInRangePieces() {
        val server = FakeServer(file)
        val bytes = readAll(ChunkedRangeDataSource(server, chunkBytes = 10), DataSpec("https://x/v?id=1&range=0-24".toUri()))
        assertArrayEquals(file, bytes)
        assertEquals(listOf("id=1&range=0-9", "id=1&range=10-19", "id=1&range=20-24"), server.requests)
    }

    @Test
    fun resumingStartsAtThePositionAsked() {
        val server = FakeServer(file)
        val spec = DataSpec.Builder().setUri("https://x/v?id=1&range=0-24".toUri()).setPosition(13).build()
        val bytes = readAll(ChunkedRangeDataSource(server, chunkBytes = 10), spec)
        assertArrayEquals(file.copyOfRange(13, 25), bytes)
        assertEquals(listOf("id=1&range=13-22", "id=1&range=23-24"), server.requests)
    }

    @Test
    fun smallFileIsOneRequest() {
        val server = FakeServer(file)
        val bytes = readAll(ChunkedRangeDataSource(server, chunkBytes = 100), DataSpec("https://x/v?id=1&range=0-24".toUri()))
        assertArrayEquals(file, bytes)
        assertEquals(listOf("id=1&range=0-24"), server.requests)
    }
}
