package com.metrolist.music.sharedlibrary

import android.content.Context
import com.metrolist.innertube.YouTube
import com.metrolist.music.db.MusicDatabase
import com.metrolist.music.db.entities.ArtistEntity
import com.metrolist.music.db.entities.Event
import com.metrolist.music.db.entities.PlaylistEntity
import com.metrolist.music.db.entities.PlaylistSongMap
import com.metrolist.music.db.entities.PodcastEntity
import com.metrolist.music.db.entities.Song
import com.metrolist.music.db.entities.SpeedDialItem
import com.metrolist.music.models.MediaMetadata
import com.metrolist.music.models.toMediaMetadata
import com.metrolist.music.sharedlibrary.LibraryMerge.item
import com.metrolist.music.utils.blockArtist
import com.metrolist.music.utils.currentContentBlocklist
import com.metrolist.music.utils.dataStore
import com.metrolist.music.utils.hideFromHome
import com.metrolist.music.utils.restoreToHome
import com.metrolist.music.utils.safeDataStoreEdit
import com.metrolist.music.utils.unblockArtist
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.first
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.longOrNull
import kotlinx.serialization.json.put
import timber.log.Timber
import java.time.Instant
import java.time.LocalDateTime
import java.time.ZoneId
import java.time.ZoneOffset
import java.util.UUID
import kotlin.math.roundToInt

/**
 * This phone's library in the words of the shared one. Liked songs and the person's own YouTube playlists are missing
 * here on purpose: the app and the website both keep those the same as YouTube.
 *
 * [youTube]: whether changes that came in can also be made on YouTube. They have to be when signed in, or the next sync
 * with YouTube would take them out again.
 */
internal class LibraryStore(
    private val context: Context,
    private val database: MusicDatabase,
    private val youTube: Boolean,
) {
    private val dao = database.sharedLibraryDao

    /** Playlists pinned here, by their id in the shared library. */
    private val pinnedAs = HashMap<String, String>()

    /** When a shared play was, on the clock of the database. */
    private var clocks = emptyMap<String, Long>()

    /** False for what the website keeps and the app doesn't, which then stays in the file as it is. */
    fun handles(
        list: String,
        id: String,
        item: JsonElement?,
    ): Boolean =
        when (list) {
            "artists", "blocked", "hidden", "episodes", "offsets", "plays" -> true
            "saved" -> item == null || item.text("type") in setOf("album", "playlist", "podcast")
            "pins" -> item == null || item.text("type") in setOf("song", "album", "artist", "playlist")
            "playlists" -> !id.startsWith("yt:")
            "settings" -> SharedSettings.all.any { it.name == id }
            else -> false
        }

    suspend fun gather(
        cloudSettings: Map<String, JsonArray>,
        plays: Map<String, Mark>,
    ): Map<String, Map<String, Held>> =
        mapOf(
            "artists" to artists(),
            "saved" to saved(),
            "playlists" to playlists(),
            "pins" to pins(),
            "episodes" to episodes(),
            "blocked" to blocked(),
            "hidden" to hidden(),
            "offsets" to dao.lyricOffsets().associate { (id, offset) -> id to Held("$offset") { JsonPrimitive(offset / 1000.0) } },
            "settings" to settings(cloudSettings),
            "plays" to plays(plays),
        )

    private suspend fun artists() =
        database.bookmarkedArtistEntitiesByNameAsc()
            .filter { it.isYouTubeArtist && !it.isPrivatelyOwnedArtist && !it.isLocal && !it.isPodcastChannel }
            .associate { it.id to Held(THERE) { brief("artist", it.id, it.name, null, it.thumbnailUrl, it.bookmarkedAt) } }

    private suspend fun saved(): Map<String, Held> {
        val names = dao.savedAlbumArtists().associate { it.id to it.text }
        val albums =
            database.likedAlbumEntitiesByNameAsc()
                .filter { it.id.startsWith("MPRE") && !it.isLocal && !it.isUploaded }
                .associate {
                    val about = listOfNotNull("Album", names[it.id], it.year?.toString()).joinToString(" • ")
                    it.id to Held(THERE) { brief("album", it.id, it.title, about, it.thumbnailUrl, it.bookmarkedAt) }
                }
        val playlists =
            database.playlistEntitiesByNameAsc()
                .filter { it.isSavedFromYouTube && it.bookmarkedAt != null }
                .associate { "VL${it.browseId}" to Held(THERE) { brief("playlist", "VL${it.browseId}", it.name, "Playlist", it.thumbnailUrl, it.bookmarkedAt) } }
        val podcasts =
            database.subscribedPodcasts().first()
                .associate { it.id to Held(THERE) { brief("podcast", it.id, it.title, it.author, it.thumbnailUrl, it.bookmarkedAt) } }
        return albums + playlists + podcasts
    }

    private suspend fun playlists() =
        database.playlistEntitiesByNameAsc()
            .filter { it.isOnlyInBaaja }
            .associate { playlist ->
                val songs = database.playlistSongs(playlist.id).first().map { it.song }.filterNot { it.song.isLocal }
                playlist.id to
                    Held(printOf(playlist.name, songs.map { it.id })) {
                        val at = (playlist.createdAt ?: playlist.bookmarkedAt).millis()
                        buildJsonObject {
                            put("id", playlist.id)
                            put("name", playlist.name)
                            put("songs", JsonArray(songs.map { JsonObject(slim(it) + ("at" to JsonPrimitive(at))) }))
                            put("at", at)
                        }
                    }
            }

    private suspend fun pins(): Map<String, Held> {
        pinnedAs.clear()
        return database.speedDialDao.getAll().first()
            .mapNotNull { pin ->
                val (type, id) =
                    when (pin.type) {
                        "SONG" -> "song" to pin.id
                        "ALBUM" -> "album" to pin.id
                        "ARTIST" -> "artist" to pin.id
                        "PLAYLIST" -> "playlist" to sharedId(pin.id)
                        "LOCAL_PLAYLIST" -> {
                            val playlist = database.playlist(pin.id).first()?.playlist
                            when {
                                playlist == null -> null
                                playlist.isOnlyInBaaja -> "playlist" to playlist.id
                                playlist.isSavedFromYouTube -> "playlist" to "VL${playlist.browseId}"
                                else -> null // the website knows it under a name of its own
                            }
                        }
                        else -> null
                    } ?: return@mapNotNull null
                if (id.startsWith("MPSP")) return@mapNotNull null
                pinnedAs[id] = pin.id
                id to
                    Held(THERE) {
                        val item = brief(type, id, pin.title, pin.subtitle, pin.thumbnailUrl, null)
                        if (type == "song") {
                            val ids = pin.subtitleIds?.split(", ").orEmpty()
                            JsonObject(
                                item +
                                    buildJsonObject {
                                        put(
                                            "artists",
                                            buildJsonArray {
                                                pin.subtitle?.split(", ")?.forEachIndexed { index, name -> add(artist(name, ids.getOrNull(index))) }
                                            },
                                        )
                                        put("explicit", pin.explicit)
                                        put("at", pin.createDate)
                                    },
                            )
                        } else {
                            JsonObject(item + ("at" to JsonPrimitive(pin.createDate)))
                        }
                    }
            }.toMap()
    }

    private suspend fun episodes() =
        database.savedPodcastEpisodesByCreateDateAsc().first()
            .filterNot { it.song.isLocal }
            .associate { it.id to Held(THERE) { JsonObject(slim(it) + ("at" to JsonPrimitive(it.song.inLibrary.millis()))) } }

    private suspend fun blocked() =
        context.currentContentBlocklist().blockedArtists
            .associate { it.id to Held(THERE) { brief("artist", it.id, it.name, null, null, null) } }

    private suspend fun hidden() =
        context.currentContentBlocklist().hiddenHomeItems.associate {
            val id = sharedId(it.id)
            val type =
                when {
                    id.startsWith("MPRE") -> "album"
                    id.startsWith("MPSP") -> "podcast"
                    id.startsWith("UC") -> "artist"
                    id.startsWith("VL") -> "playlist"
                    else -> "song"
                }
            id to Held(THERE) { brief(type, id, it.name, null, null, null) }
        }

    private suspend fun settings(cloud: Map<String, JsonArray>): Map<String, Held> {
        val prefs = context.dataStore.data.first()
        return SharedSettings.all
            .mapNotNull { setting ->
                val value = setting.read(prefs) ?: return@mapNotNull null
                setting.name to Held(value.toString()) { setting.send(value, cloud[setting.name]?.item) }
            }.toMap()
    }

    /**
     * The database keeps the time on the clock of the place where a song was played. A play that is already shared keeps
     * the name it has, or travelling to another time zone would turn the whole history into new plays.
     */
    private suspend fun plays(marks: Map<String, Mark>): Map<String, Held> {
        clocks = marks.mapNotNull { (id, mark) -> mark.print?.toLongOrNull()?.let { id to it } }.toMap()
        val names = clocks.entries.associate { (id, clock) -> clock to id }
        val zone = ZoneId.systemDefault()
        return dao.plays(MOST_PLAYS).associate { play ->
            val at = names[play.timestamp]?.toLongOrNull() ?: play.timestamp.fromClock(zone)
            "$at" to
                Held("${play.timestamp}") {
                    JsonArray(listOf(JsonPrimitive(play.songId), JsonPrimitive(at), JsonPrimitive((play.playTime / 1000.0).roundToInt())))
                }
        }
    }

    /** What YouTube doesn't tell the website about a liked song, so that both hide the same ones: 'e' explicit, 'v' a music video. */
    suspend fun facts(): Map<String, String> =
        dao.likedFacts().associate { it.id to (if (it.explicit) "e" else "") + (if (it.isVideo) "v" else "") }

    suspend fun song(id: String): JsonObject? = database.song(id).first()?.takeUnless { it.song.isLocal }?.let(::slim)

    /** Makes the changes here. What isn't in the answer didn't work, and is tried again at the next sync. */
    suspend fun apply(
        list: String,
        changes: Map<String, JsonElement?>,
        songs: JsonObject,
    ): Map<String, String?> {
        if (list == "settings") return applySettings(changes)
        val done = HashMap<String, String?>()
        for ((id, item) in changes) {
            try {
                val print =
                    when (list) {
                        "artists" -> artist(id, item)
                        "saved" -> saved(id, item)
                        "playlists" -> playlist(id, item)
                        "pins" -> pin(id, item)
                        "episodes" -> episode(id, item)
                        "blocked" -> if (item == null) context.unblockArtist(id) else context.blockArtist(id, item.text("title").orEmpty())
                        "hidden" -> if (item == null) context.restoreToHome(phoneId(id)) else context.hideFromHome(phoneId(id), item.text("title").orEmpty())
                        "offsets" -> offset(id, item)
                        "plays" -> play(id, item, songs)
                        else -> continue
                    }
                done[id] = if (item == null) null else print as? String ?: THERE
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                Timber.w(e, "Shared library: a change to %s didn't work", list)
            }
        }
        return done
    }

    private suspend fun applySettings(changes: Map<String, JsonElement?>): Map<String, String?> {
        val kept =
            context.safeDataStoreEdit { prefs ->
                for (setting in SharedSettings.all) changes[setting.name]?.let { setting.write(prefs, it) }
            }
        if (!kept) return emptyMap()
        val prefs = context.dataStore.data.first()
        // A setting is never taken away, only changed. One this phone can't have is left as it is here.
        return SharedSettings.all
            .filter { it.name in changes }
            .associate { it.name to it.read(prefs)?.toString() }
    }

    private suspend fun artist(
        id: String,
        item: JsonElement?,
    ) {
        val kept = database.artistEntity(id)
        if ((kept?.bookmarkedAt != null) == (item != null)) return
        if (youTube) {
            val channel = kept?.channelId ?: id.takeIf { it.startsWith("UC") } ?: YouTube.getChannelId(id)
            check(channel.isNotEmpty()) { "No channel" }
            YouTube.subscribeChannel(channel, item != null).getOrThrow()
        }
        val at = item?.let { it.time() }
        when {
            kept != null -> database.update(kept.copy(bookmarkedAt = at))
            item != null -> database.insert(ArtistEntity(id, item.need("title"), item.text("thumb"), id.takeIf { it.startsWith("UC") }, bookmarkedAt = at))
        }
    }

    private suspend fun saved(
        id: String,
        item: JsonElement?,
    ) = when {
        id.startsWith("MPRE") -> album(id, item)
        id.startsWith("MPSP") -> podcast(id, item)
        id.startsWith("VL") -> savedPlaylist(id.removePrefix("VL"), item)
        else -> error("Not something the app can save")
    }

    private suspend fun album(
        id: String,
        item: JsonElement?,
    ) {
        if (item != null && database.albumEntity(id) == null) database.insert(YouTube.album(id).getOrThrow().also { check(it.album.browseId == id) })
        val kept = database.albumEntity(id)
        if (kept == null && item == null) return
        checkNotNull(kept)
        if ((kept.bookmarkedAt != null) == (item != null)) return
        if (youTube) kept.playlistId?.let { YouTube.likePlaylist(it, item != null).getOrThrow() }
        database.update(kept.copy(bookmarkedAt = item?.time()))
    }

    private suspend fun podcast(
        id: String,
        item: JsonElement?,
    ) {
        val kept = database.podcast(id).first()
        if ((kept?.bookmarkedAt != null) == (item != null)) return
        if (youTube) YouTube.savePodcast(id, item != null).getOrThrow()
        when {
            kept != null -> database.update(kept.copy(bookmarkedAt = item?.time()))
            item != null -> database.insert(PodcastEntity(id, item.need("title"), item.text("subtitle"), item.text("thumb"), bookmarkedAt = item.time()))
        }
    }

    private suspend fun savedPlaylist(
        id: String,
        item: JsonElement?,
    ) {
        val kept = database.playlistByBrowseId(id).first()?.playlist
        if ((kept?.bookmarkedAt != null) == (item != null)) return
        if (youTube) YouTube.likePlaylist(id, item != null).getOrThrow()
        when {
            kept != null -> database.update(kept.copy(bookmarkedAt = item?.time()))
            item != null ->
                database.insert(
                    PlaylistEntity(name = item.need("title"), browseId = id, isEditable = false, bookmarkedAt = item.time(), thumbnailUrl = item.text("thumb")),
                )
        }
    }

    private suspend fun playlist(
        id: String,
        item: JsonElement?,
    ): String? {
        val kept = database.playlist(id).first()?.playlist
        check(kept == null || kept.isOnlyInBaaja) { "It is on YouTube now" }
        if (item == null) {
            kept?.let { database.withTransaction { delete(it) } }
            return null
        }
        val name = item.need("name")
        val songs = ((item as JsonObject)["songs"] as? JsonArray).orEmpty().mapNotNull { (it as? JsonObject)?.metadata() }
        database.withTransaction {
            if (kept == null) {
                insert(PlaylistEntity(id = id, name = name, createdAt = item.time(), bookmarkedAt = item.time()))
            } else if (kept.name != name) {
                update(kept.copy(name = name))
            }
            clearPlaylist(id)
            songs.forEachIndexed { position, song ->
                insert(song)
                insert(PlaylistSongMap(playlistId = id, songId = song.id, position = position))
            }
        }
        return printOf(name, songs.map { it.id })
    }

    private suspend fun pin(
        id: String,
        item: JsonElement?,
    ) {
        if (item == null) return database.speedDialDao.delete(pinnedAs[id] ?: phoneId(id))
        if (id in pinnedAs) return
        val pin = SpeedDialItem(id = id, title = item.need("title"), subtitle = item.text("subtitle"), thumbnailUrl = item.text("thumb"), type = "")
        database.speedDialDao.insert(
            when (item.text("type")) {
                "song" -> {
                    val artists = checkNotNull((item as JsonObject).metadata()).artists
                    pin.copy(
                        type = "SONG",
                        subtitle = artists.joinToString(", ") { it.name },
                        subtitleIds = artists.joinToString(", ") { it.id.orEmpty() },
                        explicit = (item["explicit"] as? JsonPrimitive)?.booleanOrNull == true,
                    )
                }
                "album" -> pin.copy(type = "ALBUM", secondaryId = database.albumEntity(id)?.playlistId)
                "artist" -> pin.copy(type = "ARTIST", subtitle = null)
                else ->
                    if (id.startsWith("VL")) {
                        pin.copy(type = "PLAYLIST", id = phoneId(id))
                    } else {
                        checkNotNull(database.playlist(id).first()) { "No such playlist here" }
                        pin.copy(type = "LOCAL_PLAYLIST", subtitle = null)
                    }
            },
        )
    }

    private suspend fun episode(
        id: String,
        item: JsonElement?,
    ) {
        val kept = database.songEntity(id)
        if ((kept?.isEpisode == true && kept.inLibrary != null) == (item != null)) return
        if (youTube) {
            if (item != null) {
                YouTube.addEpisodeToSavedEpisodes(id).getOrThrow()
            } else {
                database.getSetVideoId(id)?.setVideoId?.let { YouTube.removeEpisodeFromSavedEpisodes(id, it).getOrThrow() }
            }
        }
        when {
            kept != null -> database.withTransaction { update(kept.copy(isEpisode = true, inLibrary = item?.time())) }
            item != null -> {
                val episode = checkNotNull((item as JsonObject).metadata())
                database.withTransaction { insert(episode) { it.copy(isEpisode = true, inLibrary = item.time()) } }
            }
        }
    }

    private suspend fun offset(
        id: String,
        item: JsonElement?,
    ): String {
        val offset = ((item as? JsonPrimitive)?.doubleOrNull ?: 0.0).times(1000).roundToInt()
        check(dao.setLyricOffset(id, offset) > 0 || item == null) { "The song isn't here" }
        return "$offset"
    }

    private suspend fun play(
        id: String,
        item: JsonElement?,
        songs: JsonObject,
    ): String? {
        val timestamp = clocks[id] ?: Instant.ofEpochMilli(id.toLong()).atZone(ZoneId.systemDefault()).toLocalDateTime().toInstant(ZoneOffset.UTC).toEpochMilli()
        if (item == null) {
            dao.deletePlay(timestamp)
            return null
        }
        val (song, _, seconds) = (item as JsonArray).map { it as JsonPrimitive }
        val playTime = (seconds.longOrNull ?: 0) * 1000
        if (dao.setPlayTime(song.content, timestamp, playTime) == 0) {
            if (database.songEntity(song.content) == null) {
                val about = checkNotNull((songs[song.content] as? JsonObject)?.metadata()) { "Nothing is known about the song" }
                database.withTransaction { insert(about) }
            }
            database.withTransaction {
                insert(Event(songId = song.content, timestamp = LocalDateTime.ofInstant(Instant.ofEpochMilli(timestamp), ZoneOffset.UTC), playTime = playTime))
                incrementTotalPlayTime(song.content, playTime)
            }
        }
        return "$timestamp"
    }

    companion object {
        /** As many as the website keeps. */
        const val MOST_PLAYS = 6000

        /** The print of a thing that is just there: what a list says about it differs between the app and the website. */
        private const val THERE = "1"

        private val PLAYLIST_ID = Regex("(PL|RD|OLAK|UU).{10,}")

        /** The website uses YouTube Music's page ids, which for a playlist start with VL. */
        fun sharedId(id: String) = if (PLAYLIST_ID.matches(id)) "VL$id" else id

        fun phoneId(id: String) = if (id.startsWith("VL")) id.drop(2) else id

        private val PlaylistEntity.isSavedFromYouTube get() = browseId != null && browseId != "LM" && browseId != "SE" && !isEditable && !isLocal
        private val PlaylistEntity.isOnlyInBaaja get() = browseId == null && !id.startsWith("LP_") && !isLocal

        private fun printOf(
            name: String,
            songs: List<String>,
        ) = UUID.nameUUIDFromBytes("$name\n${songs.joinToString()}".toByteArray()).toString()

        private fun Long.fromClock(zone: ZoneId) =
            LocalDateTime.ofInstant(Instant.ofEpochMilli(this), ZoneOffset.UTC).atZone(zone).toInstant().toEpochMilli()

        private fun LocalDateTime?.millis() = this?.atZone(ZoneId.systemDefault())?.toInstant()?.toEpochMilli() ?: System.currentTimeMillis()

        private fun JsonElement.text(name: String) = ((this as? JsonObject)?.get(name) as? JsonPrimitive)?.contentOrNull

        private fun JsonElement.need(name: String) = checkNotNull(text(name)?.ifBlank { null }) { "It has no $name" }

        private fun JsonElement.time(): LocalDateTime =
            ((this as? JsonObject)?.get("at") as? JsonPrimitive)?.longOrNull?.takeIf { it > 0 }
                ?.let { LocalDateTime.ofInstant(Instant.ofEpochMilli(it), ZoneId.systemDefault()) } ?: LocalDateTime.now()

        private fun brief(
            type: String,
            id: String,
            title: String,
            subtitle: String?,
            thumb: String?,
            at: LocalDateTime?,
        ) = buildJsonObject {
            put("type", type)
            put("id", id)
            put("title", title)
            subtitle?.let { put("subtitle", it) }
            thumb?.let { put("thumb", it) }
            put("at", at.millis())
        }

        private fun artist(
            name: String,
            id: String?,
        ) = buildJsonObject {
            put("name", name)
            if (id != null && id.startsWith("UC")) put("id", id)
        }

        /** A song the way the website keeps it. */
        fun slim(song: Song): JsonObject {
            val about = song.toMediaMetadata()
            return buildJsonObject {
                put("type", if (about.isEpisode) "episode" else "song")
                put("id", about.id)
                put("title", about.title)
                put("artists", JsonArray(about.artists.map { artist(it.name, it.id) }))
                about.album?.let { album ->
                    put(
                        "album",
                        buildJsonObject {
                            put("name", album.title)
                            put("id", album.id)
                        },
                    )
                }
                if (about.duration > 0) put("duration", about.duration)
                about.thumbnailUrl?.let { put("thumb", it) }
                put("explicit", about.explicit)
                put("video", song.song.isVideo)
            }
        }

        fun JsonObject.metadata(): MediaMetadata? {
            val id = text("id")?.ifBlank { null } ?: return null
            val title = text("title")?.ifBlank { null } ?: return null
            val album = get("album")
            return MediaMetadata(
                id = id,
                title = title,
                artists =
                    (get("artists") as? JsonArray).orEmpty().mapNotNull { artist ->
                        artist.text("name")?.let { MediaMetadata.Artist(id = artist.text("id")?.ifBlank { null }, name = it) }
                    },
                duration = (get("duration") as? JsonPrimitive)?.doubleOrNull?.roundToInt() ?: -1,
                thumbnailUrl = text("thumb"),
                album = album?.text("id")?.let { MediaMetadata.Album(id = it, title = album.text("name").orEmpty()) },
                explicit = (get("explicit") as? JsonPrimitive)?.booleanOrNull == true,
                musicVideoType = if ((get("video") as? JsonPrimitive)?.booleanOrNull == true) "MUSIC_VIDEO_TYPE_OMV" else null,
                isEpisode = text("type") == "episode",
            )
        }
    }
}
