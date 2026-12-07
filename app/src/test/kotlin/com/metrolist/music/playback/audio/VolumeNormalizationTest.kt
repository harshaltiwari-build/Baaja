/*
 * Metrolist Project (C) 2026
 * Licensed under GPL-3.0 | See git history for contributors
 */

package com.metrolist.music.playback.audio

import androidx.media3.common.C
import androidx.media3.common.audio.AudioProcessor
import java.nio.ByteBuffer
import java.nio.ByteOrder
import org.junit.Assert.assertArrayEquals
import org.junit.Test

/** Volume levelling scales every sample, clips at the limits, and leaves audio alone when it's off. */
@Suppress("DEPRECATION")
class VolumeNormalizationTest {
    private val samples = shortArrayOf(0, 100, -100, 1000, -1000, 20000, -20000, 32767, -32768, 7)

    private fun run(enabled: Boolean, gainMb: Int): ShortArray {
        val processor = VolumeNormalizationAudioProcessor()
        processor.enabled = enabled
        processor.setTargetGain(gainMb)
        processor.configure(AudioProcessor.AudioFormat(48_000, 2, C.ENCODING_PCM_16BIT))
        processor.flush()
        val input = ByteBuffer.allocateDirect(samples.size * 2).order(ByteOrder.LITTLE_ENDIAN)
        samples.forEach { input.putShort(it) }
        input.flip()
        processor.queueInput(input)
        val out = processor.output.order(ByteOrder.LITTLE_ENDIAN)
        return ShortArray(out.remaining() / 2) { out.getShort() }
    }

    @Test
    fun `off leaves samples untouched`() {
        assertArrayEquals(samples, run(enabled = false, gainMb = 600))
    }

    @Test
    fun `gain scales and clips like before`() {
        val linear = Math.pow(10.0, 600 / 2000.0)
        val expected = ShortArray(samples.size) { (samples[it] * linear).coerceIn(-32768.0, 32767.0).toInt().toShort() }
        val actual = run(enabled = true, gainMb = 600)
        for (i in samples.indices) {
            assert(kotlin.math.abs(expected[i] - actual[i]) <= 1) { "sample $i: expected ${expected[i]} got ${actual[i]}" }
        }
    }

    @Test
    fun `negative gain lowers the volume`() {
        val actual = run(enabled = true, gainMb = -600)
        assert(actual[5] in 10000..10100) { "20000 at -6 dB should be about 10023, got ${actual[5]}" }
    }
}
