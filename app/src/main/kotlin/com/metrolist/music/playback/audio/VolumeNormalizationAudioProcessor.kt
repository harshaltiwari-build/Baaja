package com.metrolist.music.playback.audio

import androidx.media3.common.C
import androidx.media3.common.audio.AudioProcessor
import androidx.media3.common.audio.BaseAudioProcessor
import androidx.media3.common.util.UnstableApi
import timber.log.Timber
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.pow

@UnstableApi
class VolumeNormalizationAudioProcessor : BaseAudioProcessor() {
    private var encoding = C.ENCODING_INVALID
    private var bytesPerSample = 0

    @Volatile
    var enabled = false
        set(value) {
            if (field != value) {
                field = value
                Timber.tag(TAG).d("Normalization processor enabled: $value")
            }
        }

    private data class GainState(val targetGainMb: Int, val linearGain: Double)

    @Volatile
    private var currentGain = GainState(0, 1.0)

    @Synchronized
    fun setTargetGain(gainMb: Int) {
        if (currentGain.targetGainMb != gainMb) {
            val linearGain = 10.0.pow(gainMb / 2000.0)
            currentGain = GainState(gainMb, linearGain)
            Timber.tag(TAG).d("Target gain set to $gainMb mB (Linear multiplier: $linearGain)")
        }
    }

    override fun onConfigure(inputAudioFormat: AudioProcessor.AudioFormat): AudioProcessor.AudioFormat {
        encoding = inputAudioFormat.encoding
        bytesPerSample =
            when (encoding) {
                C.ENCODING_PCM_16BIT -> 2
                C.ENCODING_PCM_24BIT -> 3
                C.ENCODING_PCM_32BIT, C.ENCODING_PCM_FLOAT -> 4
                else -> throw AudioProcessor.UnhandledAudioFormatException(inputAudioFormat)
            }

        Timber.tag(TAG).d(
            "Configured: sampleRate=${inputAudioFormat.sampleRate}, channels=${inputAudioFormat.channelCount}, encoding=$encoding",
        )
        return inputAudioFormat
    }

    override fun queueInput(inputBuffer: ByteBuffer) {
        if (!inputBuffer.hasRemaining()) return

        val gain = currentGain
        val applyGain = enabled && gain.targetGainMb != 0
        // With nothing to change, hand the buffer over in one copy instead of sample by sample.
        if (!applyGain) {
            replaceOutputBuffer(inputBuffer.remaining()).put(inputBuffer).flip()
            return
        }
        val sampleCount = inputBuffer.remaining() / bytesPerSample
        val output = replaceOutputBuffer(sampleCount * bytesPerSample)

        inputBuffer.order(ByteOrder.LITTLE_ENDIAN)
        output.order(ByteOrder.LITTLE_ENDIAN)

        when (encoding) {
            C.ENCODING_PCM_16BIT -> {
                // Bulk read into a reused array, scale, bulk write: per-sample getShort/putShort on a
                // direct buffer costs a native call each and dominated the audio thread.
                val samples = shortScratch(sampleCount)
                inputBuffer.asShortBuffer().get(samples, 0, sampleCount)
                val g = gain.linearGain.toFloat()
                for (i in 0 until sampleCount) {
                    samples[i] = (samples[i] * g).toInt().coerceIn(-32768, 32767).toShort()
                }
                output.asShortBuffer().put(samples, 0, sampleCount)
                inputBuffer.position(inputBuffer.position() + sampleCount * 2)
                output.position(output.position() + sampleCount * 2)
            }

            C.ENCODING_PCM_24BIT ->
                repeat(sampleCount) {
                    val b0 = inputBuffer.get().toInt() and 0xFF
                    val b1 = inputBuffer.get().toInt() and 0xFF
                    val b2 = inputBuffer.get().toInt()
                    val sample = (b2 shl 16) or (b1 shl 8) or b0
                    val processed =
                        if (applyGain) {
                            (sample * gain.linearGain)
                                .coerceIn(-8388608.0, 8388607.0)
                                .toInt()
                        } else {
                            sample
                        }
                    output.put((processed and 0xFF).toByte())
                    output.put(((processed shr 8) and 0xFF).toByte())
                    output.put(((processed shr 16) and 0xFF).toByte())
                }

            C.ENCODING_PCM_32BIT ->
                repeat(sampleCount) {
                    val sample = inputBuffer.getInt()
                    output.putInt(
                        if (applyGain) {
                            (sample * gain.linearGain)
                                .coerceIn(-2147483648.0, 2147483647.0)
                                .toLong()
                                .toInt()
                        } else {
                            sample
                        },
                    )
                }

            C.ENCODING_PCM_FLOAT -> {
                val samples = floatScratch(sampleCount)
                inputBuffer.asFloatBuffer().get(samples, 0, sampleCount)
                val g = gain.linearGain.toFloat()
                for (i in 0 until sampleCount) samples[i] = (samples[i] * g).coerceIn(-1.0f, 1.0f)
                output.asFloatBuffer().put(samples, 0, sampleCount)
                inputBuffer.position(inputBuffer.position() + sampleCount * 4)
                output.position(output.position() + sampleCount * 4)
            }
        }

        output.flip()
    }

    private var shortBuffer = ShortArray(0)
    private var floatBuffer = FloatArray(0)

    private fun shortScratch(size: Int): ShortArray {
        if (shortBuffer.size < size) shortBuffer = ShortArray(size)
        return shortBuffer
    }

    private fun floatScratch(size: Int): FloatArray {
        if (floatBuffer.size < size) floatBuffer = FloatArray(size)
        return floatBuffer
    }

    override fun onReset() {
        encoding = C.ENCODING_INVALID
        bytesPerSample = 0
    }

    private companion object {
        const val TAG = "VolumeNormalizationProcessor"
    }
}
