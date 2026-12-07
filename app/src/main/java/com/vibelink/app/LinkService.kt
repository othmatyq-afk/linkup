package com.vibelink.app

import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import org.json.JSONObject

/**
 * Foreground service. Keeps one SSE connection open to the private room topic and
 * vibrates the phone when the cousin's message arrives. No cooldown: every message buzzes.
 */
class LinkService : Service() {
    private var client: SseClient? = null
    private var clientSecret: String? = null
    private val handler = Handler(Looper.getMainLooper())
    private val holdTimeout = Runnable { stopHold() }
    @Volatile private var holdStartedAt = 0L

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        Notifs.ensureChannels(this)
        if (Build.VERSION.SDK_INT >= 34) {
            startForeground(
                Notifs.ID_FG, Notifs.foreground(this),
                ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
            )
        } else {
            startForeground(Notifs.ID_FG, Notifs.foreground(this))
        }

        val secret = Graph.store.secret
        val me = Graph.store.profile
        if (secret == null || me == null) {
            stopSelf()
            return START_NOT_STICKY
        }
        if (client == null || clientSecret != secret) {
            client?.stop()
            clientSecret = secret
            Bus.conn.value = ConnState.CONNECTING
            val c = SseClient(
                Pairing.roomTopic(secret),
                { up -> Bus.conn.value = if (up) ConnState.CONNECTED else ConnState.CONNECTING },
                { _, text -> handleMessage(text) }
            )
            client = c
            c.start("10s")
        }
        return START_STICKY
    }

    private fun handleMessage(text: String) {
        val j = Pairing.parse(text) ?: return
        val me = Graph.store.profile ?: return
        val from = Profile.from(j.optString("from")) ?: return
        if (from == me) return // our own message echoed back
        Bus.cousinSeen.value = System.currentTimeMillis()

        when (j.optString("t")) {
            "vibe" -> onVibe(j, me, from)
            "hold" -> onHold(j, from)
            "ack" -> {
                Graph.store.markDelivered(j.optString("id"))
                Bus.refresh()
            }
            "bye" -> {
                Actions.unpair(applicationContext, false)
                Notifs.info(applicationContext, "VibeLink disconnected", "${from.displayName} unpaired from you.")
            }
        }
    }

    private fun onVibe(j: JSONObject, me: Profile, from: Profile) {
        val store = Graph.store
        if (!store.receiveEnabled) return

        val id = j.optString("id")
        val pattern = j.optString("p", "buzz").let { if (it in Patterns.all) it else "buzz" }
        val duration = j.optInt("d", 500).coerceIn(100, 2000)

        Vibes.play(applicationContext, pattern, duration)
        Bus.fx.value = VibeFx(Side.ME, Patterns.timings(pattern, duration))
        store.addHistory(HistoryItem(id, false, pattern, duration, System.currentTimeMillis(), true))
        Bus.refresh()
        if (store.showNotification) {
            Notifs.incoming(applicationContext, from.displayName, Patterns.label(pattern))
        }

        val secret = store.secret ?: return
        Thread {
            val ack = JSONObject().put("t", "ack").put("id", id).put("from", me.id).toString()
            Ntfy.publishQuiet(Pairing.roomTopic(secret), ack)
        }.start()
    }

    /** Hold-to-buzz: "on" starts a non-stop buzz, "off" stops it. Auto-stops if "on" stops arriving. */
    private fun onHold(j: JSONObject, from: Profile) {
        val store = Graph.store
        if (!store.receiveEnabled) return
        if (j.optBoolean("on", false)) {
            if (!Bus.holdMe.value) {
                holdStartedAt = System.currentTimeMillis()
                if (store.showNotification) {
                    Notifs.incoming(applicationContext, from.displayName, "Buzzing you")
                }
            }
            Vibes.hold(applicationContext)
            Bus.holdMe.value = true
            handler.removeCallbacks(holdTimeout)
            handler.postDelayed(holdTimeout, 12_500)
        } else {
            stopHold()
        }
    }

    private fun stopHold() {
        handler.removeCallbacks(holdTimeout)
        if (Bus.holdMe.value) {
            val ms = (System.currentTimeMillis() - holdStartedAt).coerceIn(0L, 600_000L).toInt()
            Graph.store.addHistory(
                HistoryItem("h" + System.currentTimeMillis(), false, "hold", ms, System.currentTimeMillis(), true)
            )
            Bus.refresh()
        }
        Vibes.stop(applicationContext)
        Bus.holdMe.value = false
    }

    override fun onDestroy() {
        client?.stop()
        client = null
        stopHold()
        Bus.conn.value = ConnState.OFF
        super.onDestroy()
    }
}

class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (Graph.store.secret != null) Actions.startService(context)
    }
}
