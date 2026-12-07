package com.metrolist.music.playback

import android.net.Uri
import androidx.core.net.toUri
import androidx.media3.common.C
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DataSource
import androidx.media3.datasource.DataSpec
import androidx.media3.datasource.TransferListener
import java.io.IOException

/**
 * googlevideo serves one request for a large file at roughly playback speed, so an hour-long track
 * took about an hour to download and held a download slot the whole time. When the link asks for
 * the whole file (`&range=0-<end>`) and the file is larger than [chunkBytes], this fetches it as a
 * series of `&range=` requests of [chunkBytes] each, which are served at full speed.
 */
@UnstableApi
internal class ChunkedRangeDataSource(
    private val upstream: DataSource,
    private val chunkBytes: Long = DEFAULT_CHUNK_BYTES,
) : DataSource {
    private var spec: DataSpec? = null
    private var baseUrl = ""
    private var position = 0L
    private var end = 0L
    private var chunked = false
    private var chunkOpen = false
    private var chunkBytesRead = 0L

    override fun addTransferListener(transferListener: TransferListener) = upstream.addTransferListener(transferListener)

    override fun open(dataSpec: DataSpec): Long {
        val url = dataSpec.uri.toString()
        val match = WHOLE_FILE_RANGE.find(url)
        val total = match?.groupValues?.get(1)?.toLongOrNull()?.plus(1)
        if (match == null || total == null || total <= chunkBytes) {
            chunked = false
            return upstream.open(dataSpec)
        }
        chunked = true
        spec = dataSpec
        baseUrl = url.removeRange(match.range)
        position = dataSpec.position
        end = if (dataSpec.length == C.LENGTH_UNSET.toLong()) total else minOf(total, dataSpec.position + dataSpec.length)
        if (position >= end) return 0
        openChunk()
        return end - dataSpec.position
    }

    private fun openChunk() {
        val chunkEnd = minOf(end, position + chunkBytes) - 1
        // The range lives in the URL, so the request itself carries no Range header.
        val chunkSpec =
            spec!!
                .buildUpon()
                .setUri("$baseUrl&range=$position-$chunkEnd".toUri())
                .setUriPositionOffset(0)
                .setPosition(0)
                .setLength(C.LENGTH_UNSET.toLong())
                .build()
        upstream.open(chunkSpec)
        chunkOpen = true
        chunkBytesRead = 0
    }

    override fun read(buffer: ByteArray, offset: Int, length: Int): Int {
        if (!chunked) return upstream.read(buffer, offset, length)
        if (length == 0) return 0
        while (true) {
            if (position >= end) return C.RESULT_END_OF_INPUT
            if (!chunkOpen) openChunk()
            val read = upstream.read(buffer, offset, minOf(length.toLong(), end - position).toInt())
            if (read == C.RESULT_END_OF_INPUT) {
                upstream.close()
                chunkOpen = false
                if (chunkBytesRead == 0L) throw IOException("Empty range response at $position of $end")
                continue
            }
            position += read
            chunkBytesRead += read
            return read
        }
    }

    override fun getUri(): Uri? = upstream.uri

    override fun getResponseHeaders(): Map<String, List<String>> = upstream.responseHeaders

    override fun close() {
        upstream.close()
        chunkOpen = false
        chunked = false
        spec = null
    }

    class Factory(
        private val upstream: DataSource.Factory,
    ) : DataSource.Factory {
        override fun createDataSource() = ChunkedRangeDataSource(upstream.createDataSource())
    }

    companion object {
        const val DEFAULT_CHUNK_BYTES = 10L * 1024 * 1024
        private val WHOLE_FILE_RANGE = Regex("""&range=0-(\d+)(?=&|$)""")
    }
}
