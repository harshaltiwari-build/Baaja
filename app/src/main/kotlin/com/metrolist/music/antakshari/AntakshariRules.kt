/**
 * Metrolist Project (C) 2026
 * Licensed under GPL-3.0 | See git history for contributors
 */

package com.metrolist.music.antakshari

/**
 * The letters of Antakshari. A song answers a letter when its name starts with it, and the next team
 * gets the last consonant of that name (Dil -> L, Kesariya -> Y). Song names come in Latin script or
 * Devanagari, so both are reduced to the same Latin letters; sounds that share a letter in Hindi are
 * folded together (W = V, Z = J, Q = K, X = S).
 */
object AntakshariRules {
    /** Letters a round can start on: common first letters of Hindi songs. */
    val startLetters = listOf('D', 'T', 'M', 'K', 'J', 'P', 'S', 'H', 'B', 'C', 'R', 'L', 'N', 'G', 'Y')

    private val vowels = setOf('A', 'E', 'I', 'O', 'U')

    private val folded = mapOf('W' to 'V', 'Z' to 'J', 'Q' to 'K', 'X' to 'S')

    private val devanagariToLatin =
        buildMap {
            fun put(chars: String, latin: Char) = chars.forEach { put(it, latin) }
            put("कख", 'K'); put("गघ", 'G'); put("चछ", 'C'); put("जझ", 'J')
            put("टठतथ", 'T'); put("डढदध", 'D'); put("णन", 'N'); put("प", 'P'); put("फ", 'F')
            put("बभ", 'B'); put("म", 'M'); put("य", 'Y'); put("र", 'R'); put("ल", 'L'); put("व", 'V')
            put("शषस", 'S'); put("ह", 'H')
            put("अआ", 'A'); put("इई", 'I'); put("उऊ", 'U'); put("एऐ", 'E'); put("ओऔ", 'O')
        }

    private val latinToDevanagari =
        mapOf(
            'K' to "क", 'G' to "ग", 'C' to "च", 'J' to "ज", 'T' to "त", 'D' to "द", 'N' to "न", 'P' to "प",
            'F' to "फ", 'B' to "ब", 'M' to "म", 'Y' to "य", 'R' to "र", 'L' to "ल", 'V' to "व", 'S' to "स",
            'H' to "ह", 'A' to "अ", 'E' to "ए", 'I' to "इ", 'O' to "ओ", 'U' to "उ",
        )

    /** The letter written in Devanagari, shown next to the Latin one; null for letters Hindi doesn't use. */
    fun devanagari(letter: Char): String? = latinToDevanagari[letter]

    /** The song's own name: without "(From …)", "[…]", "feat." and anything after " - " or " | ". */
    fun cleanTitle(title: String): String =
        title
            .replace(Regex("""\(.*?\)|\[.*?\]"""), " ")
            .split(" - ", " | ", " – ", " — ")
            .first()
            .replace(Regex("""\s(feat|ft)\.?\s.*$""", RegexOption.IGNORE_CASE), " ")
            .trim()

    /** The letters of the name in order, as folded Latin capitals; marks and punctuation are dropped. */
    private fun letters(title: String): List<Char> =
        cleanTitle(title).mapNotNull { char ->
            when {
                char in 'a'..'z' || char in 'A'..'Z' -> char.uppercaseChar().let { folded[it] ?: it }
                else -> devanagariToLatin[char]
            }
        }

    /** The letter a song answers. */
    fun firstLetter(title: String): Char? = letters(title).firstOrNull()

    /** The letter the next team must start with: the name's last consonant, or its last letter if it has none. */
    fun nextLetter(title: String): Char? {
        val all = letters(title)
        return all.lastOrNull { it !in vowels } ?: all.lastOrNull()
    }

    fun answers(
        title: String,
        letter: Char,
    ): Boolean = firstLetter(title) == letter

    /**
     * Common first words of Hindi film songs for each letter, used to look up songs on YouTube Music
     * that start with it (searching for a bare letter finds nothing useful).
     */
    fun searchSeeds(letter: Char): List<String> =
        when (letter) {
            'A' -> listOf("Aaj", "Aankhon", "Ae Dil", "Ajeeb")
            'B' -> listOf("Bekhayali", "Baaton", "Barso", "Bole")
            'C' -> listOf("Channa", "Chaiyya", "Chal", "Chand")
            'D' -> listOf("Dil", "Dekha", "Duniya", "Dhoom")
            'E' -> listOf("Ek", "Ek Ladki", "Ehsaan")
            'F' -> listOf("Fitoor", "Phir", "Falak")
            'G' -> listOf("Gerua", "Galliyan", "Ghoomar", "Gulabi")
            'H' -> listOf("Hum", "Hawayein", "Humdard", "Hai")
            'I' -> listOf("Ishq", "Ik", "Ilahi", "Itni")
            'J' -> listOf("Jab", "Jaane", "Janam", "Zara")
            'K' -> listOf("Kabhi", "Kesariya", "Kya", "Khairiyat")
            'L' -> listOf("Lag Ja", "Lambiyaan", "Laila", "Lo")
            'M' -> listOf("Mere", "Main", "Mann", "Mast")
            'N' -> listOf("Naina", "Nashe", "Na", "Nadaan")
            'O' -> listOf("O Saathi", "Om", "O Re", "Oh")
            'P' -> listOf("Pehla", "Pyaar", "Pal", "Phir")
            'R' -> listOf("Raabta", "Rang", "Rab", "Roop")
            'S' -> listOf("Saiyaara", "Sajni", "Sun", "Saawan")
            'T' -> listOf("Tum", "Tere", "Tujhe", "Tu")
            'U' -> listOf("Udd", "Uff", "Ude")
            'V' -> listOf("Vaaste", "Vande", "Wafa")
            'Y' -> listOf("Yeh", "Yaad", "Yaariyan")
            else -> listOf(letter.toString())
        }
}

/** One team: a name and how many songs it has sung. */
data class AntakshariTeam(
    val name: String,
    val score: Int = 0,
)

/**
 * A game in progress. Teams take turns; a song that starts with [letter] scores a point and sets the
 * next letter, a pass or a timeout hands the same letter to the next team. A song can be sung once.
 */
data class AntakshariGame(
    val teams: List<AntakshariTeam>,
    val turnSeconds: Int,
    val letter: Char,
    val turn: Int = 0,
    val usedSongs: Set<String> = emptySet(),
    val songsSung: Int = 0,
) {
    init {
        require(teams.size >= 2) { "Antakshari needs at least two teams" }
    }

    val currentTeam: AntakshariTeam get() = teams[turn % teams.size]

    /** The team whose turn it is sang [title]; returns the game moved on, or this game if it doesn't count. */
    fun sang(
        songId: String,
        title: String,
    ): AntakshariGame {
        if (songId in usedSongs || !AntakshariRules.answers(title, letter)) return this
        val index = turn % teams.size
        return copy(
            teams = teams.mapIndexed { i, team -> if (i == index) team.copy(score = team.score + 1) else team },
            letter = AntakshariRules.nextLetter(title) ?: letter,
            turn = turn + 1,
            usedSongs = usedSongs + songId,
            songsSung = songsSung + 1,
        )
    }

    /** The team couldn't think of a song: the next team gets the same letter. */
    fun pass(): AntakshariGame = copy(turn = turn + 1)

    /** The teams with the most points; more than one on a draw. */
    fun leaders(): List<AntakshariTeam> {
        val best = teams.maxOf { it.score }
        return teams.filter { it.score == best }
    }

    companion object {
        fun start(
            teamNames: List<String>,
            turnSeconds: Int,
            firstLetter: Char = AntakshariRules.startLetters.random(),
        ) = AntakshariGame(
            teams = teamNames.map { AntakshariTeam(it) },
            turnSeconds = turnSeconds,
            letter = firstLetter,
        )
    }
}
