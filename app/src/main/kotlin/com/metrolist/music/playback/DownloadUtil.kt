/**
 * Metrolist Project (C) 2026
 * Licensed under GPL-3.0 | See git history for contributors
 */

package com.metrolist.music.playback

import android.content.Context
import android.net.ConnectivityManager
import androidx.core.content.getSystemService
import androidx.core.net.toUri
import androidx.media3.database.DatabaseProvider
import androidx.media3.datasource.HttpDataSource
import androidx.media3.datasource.ResolvingDataSource
import androidx.media3.datasource.cache.Cache
import androidx.media3.datasource.cache.CacheDataSource
import androidx.media3.datasource.okhttp.OkHttpDataSource
import androidx.media3.exoplayer.offline.Download
import androidx.media3.exoplayer.offline.DownloadManager
import androidx.media3.exoplayer.offline.DownloadNotificationHelper
import androidx.media3.exoplayer.offline.DownloadRequest
import androidx.media3.exoplayer.offline.DownloadService
import coil3.imageLoader
import coil3.request.CachePolicy
import coil3.request.ImageRequest
import com.metrolist.innertube.YouTube
import com.metrolist.innertube.models.SongItem
import com.metrolist.innertubex.extraction.ContentHints
import com.metrolist.music.constants.AudioQuality
import com.metrolist.music.constants.DownloadAudioQualityKey
import com.metrolist.music.db.MusicDatabase
import com.metrolist.music.db.entities.AlbumEntity
import com.metrolist.music.db.entities.FormatEntity
import com.metrolist.music.db.entities.Song
import com.metrolist.music.db.entities.SongEntity
import com.metrolist.music.di.DownloadCache
import com.metrolist.music.di.PlayerCache
import com.metrolist.music.models.MediaMetadata
import com.metrolist.music.models.toMediaMetadata
import com.metrolist.music.utils.InnerTubeXPlayer
import com.metrolist.music.utils.enumPreference
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.DelicateCoroutinesApi
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Runnable
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withPermit
import okhttp3.OkHttpClient
import timber.log.Timber
import com.metrolist.innertubex.extraction.StreamResolveException
import java.io.IOException
import java.time.LocalDateTime
import java.util.concurrent.Executor
import androidx.media3.exoplayer.scheduler.Requirements
import com.metrolist.music.constants.DownloadWifiOnlyKey
import com.metrolist.music.utils.dataStore
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.withContext
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class DownloadUtil
@Inject
constructor(
    @ApplicationContext private val context: Context,
    val database: MusicDatabase,
    val databaseProvider: DatabaseProvider,
    @DownloadCache val downloadCache: Cache,
    @PlayerCache val playerCache: Cache,
) {
    private val TAG = "DownloadUtil"
    private val MAX_EXPIRED_LINK_RETRIES = 2
    private val connectivityManager = context.getSystemService<ConnectivityManager>()!!
    private val audioQuality by enumPreference(context, DownloadAudioQualityKey, AudioQuality.AUTO)
    private val songUrlCache = StreamUrlCache()
    private val streamHttpClient =
        OkHttpClient.Builder()
            .proxy(YouTube.proxy)
            .proxyAuthenticator { _, response ->
                YouTube.proxyAuth?.let { auth ->
                    response.request.newBuilder()
                        .header("Proxy-Authorization", auth)
                        .build()
                } ?: response.request
            }
            .build()

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val downloadPreparations = Semaphore(3)
    private val expiredLinkRetries = java.util.concurrent.ConcurrentHashMap<String, Int>()
    private val blockGuard = YouTubeBlockGuard()
    private val mainHandler = android.os.Handler(android.os.Looper.getMainLooper())
    private val autoResume = Runnable { resumeAll() }

    /** When YouTube refused lookups and the queue is held back: the time it picks up again, else null. */
    val heldBackUntil = MutableStateFlow<Long?>(null)

    val downloads = MutableStateFlow<Map<String, Download>>(emptyMap())

    private val dataSourceFactory =
        ResolvingDataSource.Factory(
            CacheDataSource
                .Factory()
                .setCache(playerCache)
                .setCacheWriteDataSinkFactory(null)
                .setUpstreamDataSourceFactory(
                    // Stream links expire after a few hours; drop the cached one on the first refusal so the
                    // downloader's own retries resolve a fresh link instead of reusing the dead one.
                    ExpiredLinkAwareDataSource.Factory(ChunkedRangeDataSource.Factory(OkHttpDataSource.Factory(streamHttpClient))) { key ->
                        songUrlCache.invalidate(key)
                    },
                ),
        ) { dataSpec ->
            val mediaId = dataSpec.key ?: error("No media id")
            val length = if (dataSpec.length >= 0) dataSpec.length else 1

            if (playerCache.isCached(mediaId, dataSpec.position, length)) {
                return@Factory dataSpec
            }

            songUrlCache[mediaId]?.let { cachedStream ->
                return@Factory dataSpec.withResolvedStream(cachedStream)
            }
            val cacheGeneration = songUrlCache.generation(mediaId)

            blockGuard.reserveLookup().takeIf { it > 0 }?.let(Thread::sleep)
            val playbackData = runBlocking(Dispatchers.IO) {
                val song = database.songEntity(mediaId)
                InnerTubeXPlayer.playerResponseForPlayback(
                    mediaId,
                    audioQuality = audioQuality,
                    connectivityManager = connectivityManager,
                    contentHints = ContentHints(
                        isExplicit = song?.explicit,
                        isUploaded = song?.isUploaded,
                    ),
                    allowBoundedRange = false,
                )
            }.onSuccess { blockGuard.onSucceeded() }.getOrThrow()
            val format = playbackData.format

            val actualContentLength =
                format.contentLength?.takeIf { it > 0L } ?: run {
                    val request = okhttp3.Request.Builder()
                        .get()
                        .url(playbackData.streamUrl)
                        .apply {
                            playbackData.streamHeaders.forEach { (name, value) ->
                                header(name, value)
                            }
                        }
                        .header("Range", "bytes=0-0")
                        .build()
                    try {
                        streamHttpClient.newCall(request).execute().use { response ->
                            downloadContentLength(
                                statusCode = response.code,
                                contentRange = response.header("Content-Range"),
                                contentLength = response.header("Content-Length"),
                            )
                        }
                    } catch (_: IOException) {
                        null
                    }
                }

            database.query {
                if (actualContentLength != null) {
                    upsert(
                        FormatEntity(
                            id = mediaId,
                            itag = format.itag,
                            mimeType = format.mimeType.substringBefore(";"),
                            codecs =
                                format.mimeType
                                    .substringAfter("codecs=", missingDelimiterValue = "")
                                    .substringBefore(";")
                                    .trim()
                                    .removeSurrounding("\""),
                            bitrate = format.bitrate,
                            sampleRate = format.audioSampleRate,
                            contentLength = actualContentLength,
                            loudnessDb = playbackData.audioConfig?.loudnessDb,
                            perceptualLoudnessDb = playbackData.audioConfig?.perceptualLoudnessDb,
                            playbackUrl = playbackData.playbackTracking?.videostatsPlaybackUrl?.baseUrl
                        ),
                    )
                } else {
                    deleteFormat(mediaId)
                }

                // Metadata registration only — dateDownload is intentionally NOT set here.
                // It belongs solely to onDownloadChanged()'s STATE_COMPLETED branch below,
                // which only fires once the download has actually finished. Setting it here
                // (at URL-resolve time, i.e. the moment the download merely *starts*) would
                // mark the song as "cached" before a single byte is written.
                val existing = getSongByIdBlocking(mediaId)?.song
                val updatedSong = existing ?: SongEntity(
                    id = mediaId,
                    title = playbackData.videoDetails?.title ?: "Unknown",
                    duration = playbackData.videoDetails?.lengthSeconds?.toIntOrNull() ?: 0,
                    thumbnailUrl = playbackData.videoDetails?.thumbnail?.thumbnails?.lastOrNull()?.url,
                    dateDownload = null,
                    isDownloaded = false
                )

                upsert(updatedSong)
            }

            // googlevideo throttles unbounded requests to roughly playback speed; a range param covering
            // the whole file lets the download run at full speed.
            val streamUrl =
                if (actualContentLength != null && "&range=" !in playbackData.streamUrl) {
                    "${playbackData.streamUrl}&range=0-${actualContentLength - 1}"
                } else {
                    playbackData.streamUrl
                }

            songUrlCache.put(
                mediaId = mediaId,
                url = streamUrl,
                requestHeaders = playbackData.streamHeaders,
                clientName = playbackData.streamClient,
                expiresInSeconds = playbackData.streamExpiresInSeconds,
                requireBoundedRange = playbackData.requireBoundedRange,
                rangeChunkSizeBytes = playbackData.rangeChunkSizeBytes,
                useRangeChunks = playbackData.useRangeChunks,
                expectedGeneration = cacheGeneration,
            )
            dataSpec.withResolvedStream(
                CachedStreamUrl(
                    url = streamUrl,
                    requestHeaders = playbackData.streamHeaders,
                    clientName = playbackData.streamClient,
                    requireBoundedRange = playbackData.requireBoundedRange,
                    rangeChunkSizeBytes = playbackData.rangeChunkSizeBytes,
                    useRangeChunks = playbackData.useRangeChunks,
                ),
            )
        }

    val downloadNotificationHelper =
        DownloadNotificationHelper(context, ExoDownloadService.CHANNEL_ID)

    @OptIn(DelicateCoroutinesApi::class)
    val downloadManager: DownloadManager =
        DownloadManager(
            context,
            databaseProvider,
            downloadCache,
            dataSourceFactory,
            Executor(Runnable::run)
        ).apply {
            maxParallelDownloads = 3
            addListener(
                object : DownloadManager.Listener {
                    override fun onDownloadChanged(
                        downloadManager: DownloadManager,
                        download: Download,
                        finalException: Exception?,
                    ) {
                        val id = download.request.id
                        if (download.state == Download.STATE_FAILED && finalException.isExpiredStreamError()) {
                            songUrlCache.invalidate(id)
                            // Failed only because its link expired: queue it again (a fresh link is fetched),
                            // a couple of times at most, instead of leaving it failed until the user retries.
                            val attempts = expiredLinkRetries.merge(id, 1, Int::plus) ?: 1
                            if (attempts <= MAX_EXPIRED_LINK_RETRIES) {
                                DownloadService.sendAddDownload(context, ExoDownloadService::class.java, download.request, false)
                            }
                        }
                        if (download.state == Download.STATE_COMPLETED) expiredLinkRetries.remove(id)
                        if (download.state == Download.STATE_FAILED && finalException.isRefusedLookup()) {
                            if (heldBackUntil.value != null) {
                                // Was already in flight when the queue paused: line it up again.
                                downloadManager.addDownload(download.request)
                            } else {
                                blockGuard.onRefused(id)?.let { trip -> holdBack(trip, download) }
                            }
                        }

                        downloads.update { map ->
                            map.toMutableMap().apply {
                                set(download.request.id, download)
                            }
                        }

                        scope.launch {
                            when (download.state) {
                                Download.STATE_COMPLETED -> {
                                    removeFromPlayerCache(download.request.id)
                                    database.updateDownloadedInfo(download.request.id, true, LocalDateTime.now())
                                }
                                Download.STATE_FAILED,
                                Download.STATE_STOPPED,
                                Download.STATE_REMOVING -> {
                                    database.updateDownloadedInfo(download.request.id, false, null)
                                }
                                else -> {
                                }
                            }
                        }
                    }

                    override fun onDownloadRemoved(
                        downloadManager: DownloadManager,
                        download: Download,
                    ) {
                        val downloadId = download.request.id
                        songUrlCache.invalidate(downloadId)

                        // This callback runs on the main thread, where Room refuses queries, so the database
                        // write has to go to the IO scope; the in-memory entry is dropped right away.
                        downloads.update { map -> map - downloadId }
                        scope.launch {
                            runCatching { database.updateDownloadedInfo(downloadId, false, null) }
                                .onFailure { Timber.tag(TAG).e(it, "Failed to update database for removed download $downloadId") }
                        }
                    }
                }
            )
        }

    /** True while downloads are held back because "Wi-Fi only" is on and the phone isn't on Wi-Fi. */
    val waitingForWifi = MutableStateFlow(false)

    init {
        downloadManager.addListener(
            object : DownloadManager.Listener {
                override fun onRequirementsStateChanged(
                    downloadManager: DownloadManager,
                    requirements: Requirements,
                    notMetRequirements: Int,
                ) {
                    waitingForWifi.value = notMetRequirements and Requirements.NETWORK_UNMETERED != 0
                }
            },
        )
        scope.launch {
            context.dataStore.data
                .map { it[DownloadWifiOnlyKey] ?: false }
                .distinctUntilChanged()
                .collect { wifiOnly ->
                    withContext(Dispatchers.Main) {
                        downloadManager.requirements =
                            Requirements(if (wifiOnly) Requirements.NETWORK_UNMETERED else Requirements.NETWORK)
                        waitingForWifi.value = downloadManager.notMetRequirements and Requirements.NETWORK_UNMETERED != 0
                    }
                }
        }
        val result = mutableMapOf<String, Download>()
        downloadManager.downloadIndex.getDownloads().use { cursor ->
            while (cursor.moveToNext()) {
                result[cursor.download.request.id] = cursor.download
            }
        }
        downloads.value = result
        scope.launch {
            result.values
                .filter { it.state == Download.STATE_COMPLETED }
                .forEach { removeFromPlayerCache(it.request.id) }
        }
    }

    // Only this song's changes: progress on other downloads must not recompose every row that shows a badge.
    fun getDownload(songId: String): Flow<Download?> = downloads.map { it[songId] }.distinctUntilChanged()

    fun download(song: Song) = download(song.toMediaMetadata())

    fun download(song: SongItem) = download(song.toMediaMetadata())

    fun download(mediaMetadata: MediaMetadata) {
        scope.launch {
            val queued = downloadPreparations.withPermit {
                if (!shouldPrepareDownload(downloads.value[mediaMetadata.id]?.state)) return@withPermit false

                mediaMetadata.album?.let { album ->
                    if (database.albumEntity(album.id) == null) {
                        database.insert(
                            AlbumEntity(
                                id = album.id,
                                title = album.title,
                                thumbnailUrl = mediaMetadata.thumbnailUrl,
                                songCount = 0,
                                duration = 0,
                            ),
                        )
                    }
                }

                val existing = database.getSongByIdBlocking(mediaMetadata.id)
                if (existing == null) {
                    database.insert(mediaMetadata)
                } else {
                    database.update(
                        existing,
                        mediaMetadata,
                        overwriteTitle = false,
                        overwriteArtists = false,
                    )
                }

                if (!shouldPrepareDownload(downloadManager.downloadIndex.getDownload(mediaMetadata.id)?.state)) {
                    return@withPermit false
                }

                val request =
                    DownloadRequest
                        .Builder(mediaMetadata.id, mediaMetadata.id.toUri())
                        .setCustomCacheKey(mediaMetadata.id)
                        .setData(mediaMetadata.title.toByteArray())
                        .build()
                DownloadService.sendAddDownload(
                    context,
                    ExoDownloadService::class.java,
                    request,
                    false,
                )
                // A new download is a request to download now, so a paused queue starts moving again.
                if (downloadsPaused.value) resumeAll()
                true
            }
            if (!queued) return@launch

            // Artwork is fetched after the song is queued so a large playlist isn't held back by images.
            val albumArtwork = database.getSongByIdBlocking(mediaMetadata.id)?.album?.thumbnailUrl
            downloadArtworkUrls(mediaMetadata.thumbnailUrl, albumArtwork).forEach { artworkUrl ->
                runCatching {
                    context.imageLoader.execute(
                        ImageRequest
                            .Builder(context)
                            .data(artworkUrl)
                            .memoryCachePolicy(CachePolicy.DISABLED)
                            .diskCachePolicy(CachePolicy.ENABLED)
                            .networkCachePolicy(CachePolicy.ENABLED)
                            .build(),
                    )
                }
            }
        }
    }

    fun download(songId: String) {
        scope.launch {
            database.getSongByIdBlocking(songId)?.let { song ->
                download(song)
            }
        }
    }

    /** Stops the songs that have not finished downloading. Songs already downloaded are kept. */
    fun cancelUnfinished(songIds: Iterable<String>) {
        val current = downloads.value
        removeAll(songIds.filter { id -> current[id]?.let { it.state != Download.STATE_COMPLETED } == true })
    }

    /**
     * Removes many downloads at once. Sending one service intent per song blocks the main thread
     * on a binder call each, which froze the app when removing hundreds of songs.
     */
    fun removeAll(songIds: Iterable<String>) = songIds.forEach(downloadManager::removeDownload)

    /** Whether the whole download queue is paused (Media3 pauses the queue, not single downloads). */
    val downloadsPaused by lazy { MutableStateFlow(downloadManager.downloadsPaused) }

    /** Pauses every download in progress; they pick up where they left off on [resumeAll]. */
    fun pauseAll() {
        cancelHoldBack()
        DownloadService.sendPauseDownloads(context, ExoDownloadService::class.java, false)
        downloadsPaused.value = true
    }

    fun resumeAll() {
        cancelHoldBack()
        // Starting the service is refused while the app is in the background; resuming directly still works.
        runCatching { DownloadService.sendResumeDownloads(context, ExoDownloadService::class.java, false) }
            .onFailure { downloadManager.resumeDownloads() }
        downloadsPaused.value = false
    }

    /** Pauses the queue after YouTube refused several lookups in a row and puts those songs back in line. */
    private fun holdBack(trip: YouTubeBlockGuard.Trip, current: Download) {
        Timber.tag(TAG).w("YouTube refused ${trip.songIds.size} lookups in a row; holding downloads for ${trip.backoffMs / 60_000} min")
        downloadManager.pauseDownloads()
        downloadsPaused.value = true
        trip.songIds.forEach { songId ->
            val request = if (songId == current.request.id) current.request else downloads.value[songId]?.request
            request?.let(downloadManager::addDownload)
        }
        heldBackUntil.value = System.currentTimeMillis() + trip.backoffMs
        mainHandler.removeCallbacks(autoResume)
        mainHandler.postDelayed(autoResume, trip.backoffMs)
    }

    private fun cancelHoldBack() {
        mainHandler.removeCallbacks(autoResume)
        heldBackUntil.value = null
    }

    /** Removes one download, finished or not. */
    fun remove(songId: String) = DownloadService.sendRemoveDownload(context, ExoDownloadService::class.java, songId, false)

    /** Starts a failed download again from the beginning. */
    fun retry(songId: String) {
        remove(songId)
        download(songId)
    }

    fun release() {
        scope.cancel()
    }

    private fun removeFromPlayerCache(songId: String) {
        runCatching { playerCache.removeResource(songId) }
            .onFailure { Timber.tag(TAG).w(it, "Failed to remove downloaded song $songId from player cache") }
    }

    private fun Throwable?.isRefusedLookup(): Boolean =
        generateSequence(this) { it.cause }.any {
            it is StreamResolveException && it.reason == StreamResolveException.Reason.NO_PLAYABLE_STREAM
        }

    private fun Throwable?.isExpiredStreamError(): Boolean {
        var current = this
        while (current != null) {
            if (current is HttpDataSource.InvalidResponseCodeException &&
                (current.responseCode == 403 || current.responseCode == 410 || current.responseCode == 416)
            ) {
                return true
            }
            current = current.cause
        }
        return false
    }
}

internal fun shouldPrepareDownload(downloadState: Int?): Boolean = downloadState != Download.STATE_COMPLETED

internal fun downloadArtworkUrls(
    songArtwork: String?,
    albumArtwork: String?,
): List<String> = listOfNotNull(songArtwork, albumArtwork).filter(String::isNotBlank).distinct()

internal fun downloadContentLength(
    statusCode: Int,
    contentRange: String?,
    contentLength: String?,
): Long? {
    val rangePattern =
        when (statusCode) {
            206 -> PARTIAL_CONTENT_RANGE
            416 -> UNSATISFIED_CONTENT_RANGE
            else -> null
        }
    if (rangePattern != null) {
        return contentRange
            ?.trim()
            ?.let(rangePattern::matchEntire)
            ?.groupValues
            ?.get(1)
            ?.toLongOrNull()
            ?.takeIf { it > 0L }
    }
    return if (statusCode == 200) contentLength?.toLongOrNull()?.takeIf { it > 0L } else null
}

private val PARTIAL_CONTENT_RANGE = Regex("""bytes\s+0-0/(\d+)""", RegexOption.IGNORE_CASE)
private val UNSATISFIED_CONTENT_RANGE = Regex("""bytes\s+\*/(\d+)""", RegexOption.IGNORE_CASE)

/**
 * Passes reads through, and reports the cache key when the server refuses the link as expired
 * (403, 410 or 416), so the next attempt can fetch a fresh one.
 */
private class ExpiredLinkAwareDataSource(
    private val upstream: androidx.media3.datasource.DataSource,
    private val onExpired: (String) -> Unit,
) : androidx.media3.datasource.DataSource by upstream {
    private var key: String? = null

    override fun open(dataSpec: androidx.media3.datasource.DataSpec): Long {
        key = dataSpec.key
        return reportExpired { upstream.open(dataSpec) }
    }

    // Long files are fetched in pieces, and a later piece can be the one the server refuses.
    override fun read(buffer: ByteArray, offset: Int, length: Int): Int = reportExpired { upstream.read(buffer, offset, length) }

    private inline fun <T> reportExpired(block: () -> T): T =
        try {
            block()
        } catch (e: HttpDataSource.InvalidResponseCodeException) {
            if (e.responseCode == 403 || e.responseCode == 410 || e.responseCode == 416) key?.let(onExpired)
            throw e
        }

    class Factory(
        private val upstream: androidx.media3.datasource.DataSource.Factory,
        private val onExpired: (String) -> Unit,
    ) : androidx.media3.datasource.DataSource.Factory {
        override fun createDataSource() = ExpiredLinkAwareDataSource(upstream.createDataSource(), onExpired)
    }
}
