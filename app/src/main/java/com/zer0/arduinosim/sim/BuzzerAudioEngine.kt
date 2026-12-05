package com.zer0.arduinosim.sim

import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import kotlin.concurrent.thread
import kotlin.math.PI
import kotlin.math.sin

class BuzzerAudioEngine {
    @Volatile
    private var activeFreq: Double = 0.0

    @Volatile
    private var playing = false

    private var audioTrack: AudioTrack? = null
    private var workerThread: Thread? = null

    fun setTone(enabled: Boolean, freqHz: Double) {
        if (!enabled || freqHz <= 20.0) {
            stop()
            return
        }
        activeFreq = freqHz.coerceIn(100.0, 6000.0)
        if (!playing) {
            start()
        }
    }

    @Synchronized
    private fun start() {
        if (playing) return
        val sampleRate = 22050
        val minBuf = AudioTrack.getMinBufferSize(
            sampleRate,
            AudioFormat.CHANNEL_OUT_MONO,
            AudioFormat.ENCODING_PCM_16BIT
        ).coerceAtLeast(1024)

        val track = AudioTrack.Builder()
            .setAudioAttributes(
                AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build()
            )
            .setAudioFormat(
                AudioFormat.Builder()
                    .setSampleRate(sampleRate)
                    .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                    .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                    .build()
            )
            .setBufferSizeInBytes(minBuf)
            .setTransferMode(AudioTrack.MODE_STREAM)
            .build()

        audioTrack = track
        playing = true
        track.play()

        workerThread = thread(start = true, isDaemon = true) {
            val chunk = ShortArray(512)
            var phase = 0.0
            while (playing) {
                val f = activeFreq
                if (f <= 20.0) {
                    chunk.fill(0)
                } else {
                    val inc = (2.0 * PI * f) / sampleRate
                    for (i in chunk.indices) {
                        // Gentle square-ish buzzer wave
                        val s = sin(phase)
                        chunk[i] = (if (s >= 0.0) 2800 else -2800).toShort()
                        phase += inc
                        if (phase >= 2.0 * PI) phase -= 2.0 * PI
                    }
                }
                try {
                    track.write(chunk, 0, chunk.size)
                } catch (_: Exception) {
                    break
                }
            }
        }
    }

    @Synchronized
    fun stop() {
        playing = false
        activeFreq = 0.0
        try {
            audioTrack?.pause()
            audioTrack?.flush()
            audioTrack?.release()
        } catch (_: Exception) {
        }
        audioTrack = null
        workerThread = null
    }
}
