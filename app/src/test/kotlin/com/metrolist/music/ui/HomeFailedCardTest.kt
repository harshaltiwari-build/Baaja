package com.metrolist.music.ui

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import com.metrolist.music.ui.screens.HomeFailedCard
import com.metrolist.music.ui.theme.BaajaTheme
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [33], application = android.app.Application::class)
class HomeFailedCardTest {
    @get:Rule
    val compose = createComposeRule()

    @Test
    fun `an empty home says why and tries again when tapped`() {
        var retries = 0
        compose.setContent { BaajaTheme(darkTheme = false) { HomeFailedCard(onRetry = { retries++ }) } }
        compose.onNodeWithText("Home didn't load").assertIsDisplayed()
        compose.onNodeWithText("Try again").performClick()
        assertEquals(1, retries)
    }
}
