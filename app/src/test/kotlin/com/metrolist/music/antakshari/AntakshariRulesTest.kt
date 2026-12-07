/**
 * Metrolist Project (C) 2026
 * Licensed under GPL-3.0 | See git history for contributors
 */

package com.metrolist.music.antakshari

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test

class AntakshariRulesTest {
    @Test
    fun nextLetterIsTheLastConsonant() {
        assertEquals('L', AntakshariRules.nextLetter("Dil"))
        assertEquals('Y', AntakshariRules.nextLetter("Kesariya"))
        assertEquals('H', AntakshariRules.nextLetter("Tum Hi Ho"))
        assertEquals('T', AntakshariRules.nextLetter("Raabta"))
    }

    @Test
    fun songDetailsAreIgnored() {
        assertEquals('Y', AntakshariRules.nextLetter("Kesariya (From \"Brahmastra\")"))
        assertEquals('L', AntakshariRules.nextLetter("Dil - Lofi Flip"))
        assertEquals('N', AntakshariRules.nextLetter("Saajan [Remastered]"))
        assertEquals('D', AntakshariRules.firstLetter("Dilbar feat. Neha Kakkar"))
    }

    @Test
    fun devanagariNamesUseTheSameLetters() {
        assertEquals('D', AntakshariRules.firstLetter("दिल"))
        assertEquals('L', AntakshariRules.nextLetter("दिल"))
        assertEquals('K', AntakshariRules.firstLetter("केसरिया"))
        assertEquals('Y', AntakshariRules.nextLetter("केसरिया"))
    }

    @Test
    fun soundsThatShareALetterAreFolded() {
        assertEquals('V', AntakshariRules.firstLetter("Wafa"))
        assertEquals('J', AntakshariRules.firstLetter("Zara Zara"))
        assertEquals('K', AntakshariRules.nextLetter("Ishq"))
    }

    @Test
    fun aNameWithoutConsonantsEndsOnItsLastLetter() {
        assertEquals('O', AntakshariRules.nextLetter("Oo"))
        assertNull(AntakshariRules.nextLetter("!!!"))
    }

    @Test
    fun aSongAnswersTheLetterItStartsWith() {
        assertTrue(AntakshariRules.answers("Lag Ja Gale", 'L'))
        assertFalse(AntakshariRules.answers("Tum Hi Ho", 'L'))
    }

    @Test
    fun singingScoresAndHandsTheNextLetterOn() {
        val game = AntakshariGame.start(listOf("Red", "Blue"), turnSeconds = 30, firstLetter = 'D')
        val after = game.sang("id1", "Dil")
        assertEquals(1, after.teams[0].score)
        assertEquals('L', after.letter)
        assertEquals("Blue", after.currentTeam.name)
    }

    @Test
    fun wrongLetterOrRepeatedSongDoesNotCount() {
        val game = AntakshariGame.start(listOf("Red", "Blue"), turnSeconds = 30, firstLetter = 'D')
        assertSame(game, game.sang("id1", "Tum Hi Ho"))
        val after = game.sang("id1", "Dil").sang("id2", "Lag Ja Gale").pass()
        assertSame(after, after.sang("id1", "Dil"))
    }

    @Test
    fun passKeepsTheLetterForTheNextTeam() {
        val game = AntakshariGame.start(listOf("Red", "Blue", "Green"), turnSeconds = 30, firstLetter = 'K')
        val after = game.pass()
        assertEquals('K', after.letter)
        assertEquals("Blue", after.currentTeam.name)
        assertEquals(0, after.teams.sumOf { it.score })
    }

    @Test
    fun leadersIncludeEveryTeamOnADraw() {
        val game =
            AntakshariGame.start(listOf("Red", "Blue"), turnSeconds = 30, firstLetter = 'D')
                .sang("a", "Dil")
                .sang("b", "Lag Ja Gale")
        assertEquals(listOf("Red", "Blue"), game.leaders().map { it.name })
    }
}
