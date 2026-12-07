package com.metrolist.music.ui.screens

import com.metrolist.innertube.models.AlbumItem
import com.metrolist.innertube.models.BrowseEndpoint
import com.metrolist.innertube.models.PlaylistItem
import com.metrolist.innertube.pages.HomePage
import org.junit.Assert.assertEquals
import org.junit.Test

/** Signed-in Home ranks YouTube shelves by how personal they are, without reading their titles. */
class ShelfTierTest {
    private fun playlist(id: String) = PlaylistItem(id, id, null, null, null, null, null, null)

    private fun album(id: String) = AlbumItem(browseId = id, playlistId = id, title = id, artists = null, thumbnail = "")

    private fun shelf(browseId: String? = null, vararg items: com.metrolist.innertube.models.YTItem) =
        HomePage.Section("title", null, null, browseId?.let { BrowseEndpoint(browseId = it) }, items.toList())

    @Test
    fun `mixes youtube made for the account are personal`() {
        assertEquals(ShelfTier.PERSONAL, shelf(null, playlist("RDTMAK5uy_a"), playlist("RDTMAK5uy_b")).personalTier())
        assertEquals(ShelfTier.PERSONAL, shelf("FEmusic_library_landing", playlist("PLmine")).personalTier())
    }

    @Test
    fun `a new release mix does not make new releases personal`() {
        assertEquals(ShelfTier.NEUTRAL, shelf("FEmusic_new_releases_albums", playlist("RDTMAK5uy_n"), album("MPREb_1")).personalTier())
    }

    @Test
    fun `other people's playlists and editorial picks are generic`() {
        assertEquals(ShelfTier.GENERIC, shelf(null, playlist("PLabc"), playlist("PLdef")).personalTier())
        assertEquals(ShelfTier.GENERIC, shelf("FEmusic_moods_and_genres", playlist("RDCLAK5uy_x")).personalTier())
    }

    @Test
    fun `albums and songs with no signal stay neutral`() {
        assertEquals(ShelfTier.NEUTRAL, shelf(null, album("MPREb_1"), album("MPREb_2")).personalTier())
    }
}
