package com.metrolist.music.ui.utils

import androidx.compose.ui.unit.dp
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class FitHeightTest {
    @Test
    fun `a page is drawn as designed when it fits`() {
        assertEquals(1f, fitScale(available = 730.dp, wanted = 600.dp))
        assertEquals(1f, fitScale(available = 600.dp, wanted = 600.dp))
    }

    @Test
    fun `a page shrinks on a short phone, but never until it can't be tapped`() {
        assertEquals(0.88f, fitScale(available = 528.dp, wanted = 600.dp), 0.001f)
        assertTrue(fitScale(available = 200.dp, wanted = 600.dp) * 44 > 30)
    }
}
