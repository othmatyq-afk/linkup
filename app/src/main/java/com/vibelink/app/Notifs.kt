package com.vibelink.app

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat

object Notifs {
    const val CH_STATUS = "status"
    const val CH_VIBE = "vibe_in"
    const val ID_FG = 1
    private var counter = 100

    fun ensureChannels(ctx: Context) {
        val nm = ctx.getSystemService(NotificationManager::class.java)
        val status = NotificationChannel(CH_STATUS, "Connection", NotificationManager.IMPORTANCE_LOW).apply {
            description = "Keeps VibeLink listening for your cousin"
            setShowBadge(false)
        }
        // Vibration itself is played directly by the service, so the banner stays silent.
        val vibe = NotificationChannel(CH_VIBE, "Incoming vibration", NotificationManager.IMPORTANCE_HIGH).apply {
            description = "Shown when your cousin sends you a vibration"
            enableVibration(false)
            setSound(null, null)
        }
        nm.createNotificationChannel(status)
        nm.createNotificationChannel(vibe)
    }

    private fun openApp(ctx: Context): PendingIntent = PendingIntent.getActivity(
        ctx, 0, Intent(ctx, MainActivity::class.java),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
    )

    fun foreground(ctx: Context): Notification =
        NotificationCompat.Builder(ctx, CH_STATUS)
            .setSmallIcon(R.drawable.ic_stat_vibe)
            .setContentTitle("VibeLink")
            .setContentText("Listening for vibrations")
            .setOngoing(true)
            .setSilent(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setContentIntent(openApp(ctx))
            .build()

    fun incoming(ctx: Context, fromName: String, patternLabel: String) {
        val n = NotificationCompat.Builder(ctx, CH_VIBE)
            .setSmallIcon(R.drawable.ic_stat_vibe)
            .setContentTitle("$fromName sent you a vibration")
            .setContentText(patternLabel)
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .setContentIntent(openApp(ctx))
            .build()
        try {
            NotificationManagerCompat.from(ctx).notify(counter++, n)
            if (counter > 200) counter = 100
        } catch (e: SecurityException) {
            // notification permission not granted
        }
    }

    fun info(ctx: Context, title: String, text: String) {
        val n = NotificationCompat.Builder(ctx, CH_VIBE)
            .setSmallIcon(R.drawable.ic_stat_vibe)
            .setContentTitle(title)
            .setContentText(text)
            .setAutoCancel(true)
            .setContentIntent(openApp(ctx))
            .build()
        try {
            NotificationManagerCompat.from(ctx).notify(99, n)
        } catch (e: SecurityException) {
        }
    }
}
