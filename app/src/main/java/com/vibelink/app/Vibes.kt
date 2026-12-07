package com.vibelink.app

import android.content.Context
import android.media.AudioAttributes
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager

object Patterns {
    val all = listOf("buzz", "double", "triple", "heartbeat", "sos")

    fun label(id: String): String = when (id) {
        "buzz" -> "Buzz"
        "double" -> "Double"
        "triple" -> "Triple"
        "heartbeat" -> "Heartbeat"
        "sos" -> "SOS"
        "hold" -> "Hold buzz"
        else -> id
    }

    /** Android waveform timings: [delay, vibrate, pause, vibrate, ...]. Total capped at 6 s. */
    fun timings(id: String, durationMs: Int): LongArray {
        val x = durationMs.coerceIn(100, 2000).toLong()
        val raw: LongArray = when (id) {
            "double" -> longArrayOf(0, x / 2, 120, x / 2)
            "triple" -> longArrayOf(0, x / 3, 100, x / 3, 100, x / 3)
            "heartbeat" -> longArrayOf(0, x / 3, 120, x / 2, 700, x / 3, 120, x / 2)
            "sos" -> {
                val s = (x / 4).coerceAtLeast(60L)
                val l = s * 3
                longArrayOf(0, s, s, s, s, s, s * 3, l, s, l, s, l, s * 3, s, s, s, s, s)
            }
            else -> longArrayOf(0, x)
        }
        val total = raw.sum()
        if (total > 6000L) {
            val f = 6000.0 / total
            return LongArray(raw.size) { i ->
                if (i == 0) 0L else (raw[i] * f).toLong().coerceAtLeast(20L)
            }
        }
        return raw
    }
}

object Vibes {
    @Suppress("DEPRECATION")
    private fun vibrator(ctx: Context): Vibrator? = try {
        if (Build.VERSION.SDK_INT >= 31) {
            (ctx.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager).defaultVibrator
        } else {
            ctx.getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
        }
    } catch (e: Exception) {
        null
    }

    /**
     * Plays a pattern. Uses ALARM usage so Android keeps vibrating even when the app
     * runs as a foreground service with the screen off.
     */
    @Suppress("DEPRECATION")
    fun play(ctx: Context, pattern: String, durationMs: Int) {
        val v = vibrator(ctx) ?: return
        if (!v.hasVibrator()) return
        val effect = VibrationEffect.createWaveform(Patterns.timings(pattern, durationMs), -1)
        val attrs = AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_ALARM)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build()
        v.cancel()
        v.vibrate(effect, attrs)
    }

    /** Non-stop buzz (hold-to-buzz). Self-stops after 12 s if the sender goes silent. */
    @Suppress("DEPRECATION")
    fun hold(ctx: Context) {
        val v = vibrator(ctx) ?: return
        if (!v.hasVibrator()) return
        val effect = VibrationEffect.createOneShot(12_000, VibrationEffect.DEFAULT_AMPLITUDE)
        val attrs = AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_ALARM)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build()
        v.cancel()
        v.vibrate(effect, attrs)
    }

    fun stop(ctx: Context) {
        try {
            vibrator(ctx)?.cancel()
        } catch (e: Exception) {
        }
    }
}
