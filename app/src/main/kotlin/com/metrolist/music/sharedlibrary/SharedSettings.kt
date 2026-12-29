package com.metrolist.music.sharedlibrary

import androidx.datastore.preferences.core.MutablePreferences
import androidx.datastore.preferences.core.Preferences
import com.metrolist.music.constants.AutoRadioQueueKey
import com.metrolist.music.constants.AutoSkipNextOnErrorKey
import com.metrolist.music.constants.BaajaMusicLanguagesKey
import com.metrolist.music.constants.BaajaProfileNameKey
import com.metrolist.music.constants.DarkModeKey
import com.metrolist.music.constants.HideExplicitKey
import com.metrolist.music.constants.HideVideoSongsKey
import com.metrolist.music.constants.HideYoutubeShortsKey
import com.metrolist.music.constants.KeepPlayingSimilarKey
import com.metrolist.music.constants.LyricsClickKey
import com.metrolist.music.constants.LyricsScrollKey
import com.metrolist.music.constants.LyricsTextScaleKey
import com.metrolist.music.constants.PauseListenHistoryKey
import com.metrolist.music.constants.PauseSearchHistoryKey
import com.metrolist.music.constants.PersistentQueueKey
import com.metrolist.music.constants.PreventDuplicateTracksInQueueKey
import com.metrolist.music.constants.PureBlackKey
import com.metrolist.music.constants.SeekDurationSecondsKey
import com.metrolist.music.constants.SimilarContent
import com.metrolist.music.constants.SleepTimerFadeOutKey
import com.metrolist.music.constants.SponsorBlockEnabledKey
import com.metrolist.music.constants.keepPlayingSimilar
import com.metrolist.music.ui.screens.onboarding.BaajaLanguages
import com.metrolist.music.ui.screens.onboarding.decodeLanguages
import com.metrolist.music.ui.screens.onboarding.encodeLanguages
import com.metrolist.music.ui.screens.settings.DarkMode
import com.metrolist.music.ui.screens.settings.HiddenHomeSectionsKey
import com.metrolist.music.ui.screens.settings.HomeSectionToggle
import com.metrolist.music.utils.HidePodcastsKey
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.intOrNull
import kotlin.math.abs
import kotlin.math.roundToInt

/** A setting that both the app and the website have, under the website's name for it. */
internal class SharedSetting(
    val name: String,
    /** The value here. Null when nothing was ever chosen, which must not replace a choice made elsewhere. */
    val read: (Preferences) -> JsonElement?,
    /** What the website should get when it can't have every value the app can. [there]: what it has now. */
    val send: (value: JsonElement, there: JsonElement?) -> JsonElement = { value, _ -> value },
    /** Leaves everything as it is when the value makes no sense here. */
    val write: MutablePreferences.(JsonElement) -> Unit,
)

internal object SharedSettings {
    private val SEEK_STEPS = listOf(5, 10, 15, 30)
    private val LYRIC_SIZES = listOf(70, 85, 100, 115, 130, 145, 160, 175)

    /** The parts of Home that both have: the website's name to the app's. */
    private val HOME_PARTS =
        mapOf(
            "moods" to HomeSectionToggle.MOODS.id,
            "dial" to HomeSectionToggle.SPEED_DIAL.id,
            "again" to HomeSectionToggle.KEEP_LISTENING.id,
            "because" to HomeSectionToggle.SIMILAR.id,
            "shelves" to HomeSectionToggle.YOUTUBE_SHELVES.id,
        )

    val all: List<SharedSetting> =
        listOf(
            SharedSetting(
                "theme",
                read = {
                    when (it[DarkModeKey]) {
                        DarkMode.ON.name -> JsonPrimitive("dark")
                        DarkMode.OFF.name -> JsonPrimitive("light")
                        else -> JsonNull
                    }
                },
            ) {
                this[DarkModeKey] =
                    when ((it as? JsonPrimitive)?.contentOrNull) {
                        "dark" -> DarkMode.ON
                        "light" -> DarkMode.OFF
                        else -> DarkMode.AUTO
                    }.name
            },
            flag("black", PureBlackKey, false),
            flag("hideExplicit", HideExplicitKey, true),
            flag("hideVideos", HideVideoSongsKey, false),
            flag("hidePodcasts", HidePodcastsKey, false),
            flag("hideShort", HideYoutubeShortsKey, true),
            flag("noDuplicates", PreventDuplicateTracksInQueueKey, false),
            flag("keepQueue", PersistentQueueKey, true),
            flag("skipBroken", AutoSkipNextOnErrorKey, false),
            flag("sponsor", SponsorBlockEnabledKey, false),
            flag("fade", SleepTimerFadeOutKey, false),
            flag("lyricTap", LyricsClickKey, true),
            flag("lyricFollow", LyricsScrollKey, true),
            flag("history", PauseListenHistoryKey, false, opposite = true),
            flag("searchHistory", PauseSearchHistoryKey, false, opposite = true),
            SharedSetting("similar", read = { JsonPrimitive(it.keepPlayingSimilar()) }) {
                val on = (it as? JsonPrimitive)?.booleanOrNull ?: return@SharedSetting
                for (key in listOf(KeepPlayingSimilarKey, AutoRadioQueueKey, SimilarContent)) this[key] = on
            },
            SharedSetting(
                "seekStep",
                read = { JsonPrimitive(it[SeekDurationSecondsKey] ?: 5) },
                send = { value, _ -> nearest(value, SEEK_STEPS) },
            ) {
                val seconds = (it as? JsonPrimitive)?.intOrNull ?: return@SharedSetting
                this[SeekDurationSecondsKey] = seconds.coerceIn(5, 60)
            },
            SharedSetting(
                "lyricSize",
                read = { JsonPrimitive(((it[LyricsTextScaleKey] ?: 1f) * 100).roundToInt()) },
                send = { value, _ -> nearest(value, LYRIC_SIZES) },
            ) {
                val percent = (it as? JsonPrimitive)?.intOrNull ?: return@SharedSetting
                this[LyricsTextScaleKey] = (percent / 100f).coerceIn(0.7f, 1.5f)
            },
            SharedSetting("name", read = { it[BaajaProfileNameKey]?.ifBlank { null }?.let(::JsonPrimitive) }) {
                this[BaajaProfileNameKey] = (it as? JsonPrimitive)?.contentOrNull?.trim()?.take(40)?.ifBlank { null } ?: return@SharedSetting
            },
            SharedSetting(
                "languages",
                read = {
                    val codes = decodeLanguages(it[BaajaMusicLanguagesKey].orEmpty())
                    strings(BaajaLanguages.filter { language -> language.code in codes }.map { language -> language.name }).ifEmpty { null }
                },
            ) {
                val names = it.strings()
                val codes = BaajaLanguages.filter { language -> language.name in names }.mapTo(HashSet()) { language -> language.code }
                if (codes.isNotEmpty()) this[BaajaMusicLanguagesKey] = encodeLanguages(codes)
            },
            SharedSetting(
                "homeOff",
                read = {
                    val hidden = it[HiddenHomeSectionsKey].orEmpty()
                    strings(HOME_PARTS.filterValues { id -> id in hidden }.keys)
                },
                send = { value, there -> strings(there?.strings().orEmpty().filter { it !in HOME_PARTS } + value.strings()) },
            ) {
                val off = it.strings()
                val known = HOME_PARTS.values.toSet()
                this[HiddenHomeSectionsKey] = this[HiddenHomeSectionsKey].orEmpty() - known + HOME_PARTS.filterKeys { part -> part in off }.values
            },
        )

    private fun flag(
        name: String,
        key: Preferences.Key<Boolean>,
        default: Boolean,
        opposite: Boolean = false,
    ) = SharedSetting(name, read = { JsonPrimitive((it[key] ?: default) != opposite) }) {
        val on = (it as? JsonPrimitive)?.booleanOrNull ?: return@SharedSetting
        this[key] = on != opposite
    }

    private fun nearest(
        value: JsonElement,
        choices: List<Int>,
    ): JsonElement = (value as JsonPrimitive).intOrNull.let { wanted -> JsonPrimitive(choices.minBy { abs(it - (wanted ?: 0)) }) }

    private fun strings(values: Collection<String>) = JsonArray(values.map(::JsonPrimitive))

    private fun JsonElement.strings() = (this as? JsonArray).orEmpty().mapNotNull { (it as? JsonPrimitive)?.contentOrNull }

    private fun JsonArray.ifEmpty(other: () -> JsonArray?): JsonArray? = if (isEmpty()) other() else this
}
