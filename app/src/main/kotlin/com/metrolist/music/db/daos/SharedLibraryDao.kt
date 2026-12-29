package com.metrolist.music.db.daos

import androidx.room.Dao
import androidx.room.Query
import kotlinx.coroutines.flow.Flow

/** A listen, with its time as the database keeps it. */
data class SharedPlay(
    val songId: String,
    val timestamp: Long,
    val playTime: Long,
)

data class SharedText(
    val id: String,
    val text: String?,
)

data class SharedNumber(
    val id: String,
    val number: Int,
)

data class SharedFact(
    val id: String,
    val explicit: Boolean,
    val isVideo: Boolean,
)

@Dao
interface SharedLibraryDao {
    /** The number means nothing: a new one arrives whenever one of these tables changes. */
    @Query(
        "SELECT (SELECT COUNT(*) FROM event) + (SELECT COUNT(*) FROM playlist_song_map) + (SELECT COUNT(*) FROM playlist) + " +
            "(SELECT COUNT(*) FROM album WHERE bookmarkedAt IS NOT NULL) + (SELECT COUNT(*) FROM artist WHERE bookmarkedAt IS NOT NULL) + " +
            "(SELECT COUNT(*) FROM podcast) + (SELECT COUNT(*) FROM speed_dial_item)",
    )
    fun changes(): Flow<Int>

    @Query("SELECT id, explicit, isVideo FROM song WHERE liked AND isLocal = 0 ORDER BY id")
    suspend fun likedFacts(): List<SharedFact>

    @Query("SELECT COUNT(*) FROM song")
    suspend fun songCount(): Int

    @Query(
        "SELECT songId, timestamp, playTime FROM event JOIN song ON song.id = event.songId " +
            "WHERE song.isLocal = 0 ORDER BY timestamp DESC LIMIT :limit",
    )
    suspend fun plays(limit: Int): List<SharedPlay>

    @Query("UPDATE event SET playTime = :playTime WHERE songId = :songId AND timestamp = :timestamp")
    suspend fun setPlayTime(
        songId: String,
        timestamp: Long,
        playTime: Long,
    ): Int

    @Query("DELETE FROM event WHERE timestamp = :timestamp")
    suspend fun deletePlay(timestamp: Long)

    @Query(
        "SELECT albumId AS id, GROUP_CONCAT(artist.name, ', ') AS text FROM album_artist_map " +
            "JOIN artist ON artist.id = artistId JOIN album ON album.id = albumId WHERE album.bookmarkedAt IS NOT NULL GROUP BY albumId",
    )
    suspend fun savedAlbumArtists(): List<SharedText>

    @Query("SELECT id, lyricsOffset AS number FROM song WHERE lyricsOffset != 0")
    suspend fun lyricOffsets(): List<SharedNumber>

    @Query("UPDATE song SET lyricsOffset = :offset WHERE id = :songId")
    suspend fun setLyricOffset(
        songId: String,
        offset: Int,
    ): Int
}
