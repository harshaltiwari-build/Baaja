/**
 * Metrolist Project (C) 2026
 * Licensed under GPL-3.0 | See git history for contributors
 */

package com.metrolist.music.tv

import com.metrolist.innertube.models.AlbumItem
import com.metrolist.innertube.models.ArtistItem
import com.metrolist.innertube.models.EpisodeItem
import com.metrolist.innertube.models.PlaylistItem
import com.metrolist.innertube.models.PodcastItem
import com.metrolist.innertube.models.SongItem
import com.metrolist.innertube.models.WatchEndpoint
import com.metrolist.innertube.models.YTItem
import com.metrolist.music.db.entities.Album
import com.metrolist.music.db.entities.Artist
import com.metrolist.music.db.entities.LocalItem
import com.metrolist.music.db.entities.Playlist
import com.metrolist.music.db.entities.Song
import com.metrolist.music.models.MediaMetadata
import com.metrolist.music.models.toMediaMetadata
import kotlinx.serialization.KSerializer
import kotlinx.serialization.Serializable
import kotlinx.serialization.encoding.Decoder
import kotlinx.serialization.encoding.Encoder

/** What one card shows and does, whichever source it came from. */
@Serializable
internal data class TvItem(
    val id: String,
    val title: String,
    val subtitle: String,
    val image: String?,
    val round: Boolean = false,
    /** Set for songs, which play; everything else opens [route]. */
    @Serializable(TvSongSerializer::class) val song: MediaMetadata? = null,
    val endpoint: WatchEndpoint? = null,
    val route: String? = null,
)

@Serializable
internal data class TvRow(
    val id: String,
    val title: String,
    val items: List<TvItem>,
)

/** What of a song has to be kept to play it again; its likes and the like come from the database. */
@Serializable
private class TvKeptSong(
    val id: String,
    val title: String,
    val artists: List<Pair<String?, String>>,
    val duration: Int,
    val image: String?,
    val album: Pair<String, String>?,
    val videoType: String?,
    val explicit: Boolean,
)

internal object TvSongSerializer : KSerializer<MediaMetadata> {
    private val kept = TvKeptSong.serializer()
    override val descriptor = kept.descriptor

    override fun serialize(
        encoder: Encoder,
        value: MediaMetadata,
    ) = encoder.encodeSerializableValue(
        kept,
        value.run { TvKeptSong(id, title, artists.map { it.id to it.name }, duration, thumbnailUrl, album?.let { it.id to it.title }, musicVideoType, explicit) },
    )

    override fun deserialize(decoder: Decoder): MediaMetadata =
        decoder.decodeSerializableValue(kept).run {
            MediaMetadata(
                id = id,
                title = title,
                artists = artists.map { (id, name) -> MediaMetadata.Artist(id, name) },
                duration = duration,
                thumbnailUrl = image,
                album = album?.let { (id, title) -> MediaMetadata.Album(id, title) },
                musicVideoType = videoType,
                explicit = explicit,
            )
        }
}

internal fun YTItem.toTvItem(): TvItem? =
    when (this) {
        is SongItem -> toMediaMetadata().toTvItem(endpoint)
        is EpisodeItem -> toMediaMetadata().toTvItem(endpoint)
        is AlbumItem -> TvItem(id, title, artists?.joinToString { it.name }.orEmpty().ifEmpty { year?.toString().orEmpty() }, thumbnail, route = "album/$id")
        is ArtistItem -> TvItem(id, title, "", thumbnail, round = true, route = "artist/$id")
        is PlaylistItem -> TvItem(id, title, author?.name ?: songCountText.orEmpty(), thumbnail, route = "online_playlist/${id.removePrefix("VL")}")
        is PodcastItem -> null
    }

internal fun LocalItem.toTvItem(): TvItem =
    when (this) {
        is Song -> toMediaMetadata().toTvItem()
        is Album -> TvItem(id, title, artists.joinToString { it.name }, thumbnailUrl, route = "album/$id")
        is Artist -> TvItem(id, title, "", thumbnailUrl, round = true, route = "artist/$id")
        is Playlist -> TvItem(id, title, "", thumbnails.firstOrNull(), route = "local_playlist/$id")
    }

internal fun MediaMetadata.toTvItem(endpoint: WatchEndpoint? = null) =
    TvItem(id, title, artists.joinToString { it.name }, thumbnailUrl, song = this, endpoint = endpoint)

/** One row, without repeats (two cards with one key crash the list) and left out when empty. */
internal fun tvRow(
    id: String,
    title: String,
    items: List<TvItem?>,
): TvRow? = items.filterNotNull().distinctBy { it.id }.takeIf { it.isNotEmpty() }?.let { TvRow(id, title, it) }
