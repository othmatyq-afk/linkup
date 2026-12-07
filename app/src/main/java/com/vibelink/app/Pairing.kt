package com.vibelink.app

import android.content.Context
import android.content.Intent
import androidx.core.content.ContextCompat
import org.json.JSONObject
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.UUID
import java.util.concurrent.atomic.AtomicBoolean

object Pairing {
    fun newCode(): String = "%06d".format(SecureRandom().nextInt(1_000_000))

    fun newSecret(): String {
        val b = ByteArray(16)
        SecureRandom().nextBytes(b)
        return b.joinToString("") { "%02x".format(it) }
    }

    fun validSecret(s: String): Boolean = s.length == 32 && s.all { it in '0'..'9' || it in 'a'..'f' }

    private fun sha256Hex(s: String): String =
        MessageDigest.getInstance("SHA-256").digest(s.toByteArray()).joinToString("") { "%02x".format(it) }

    /** Short-lived topic derived from the 6-digit code. Only used for the handshake. */
    fun pairTopic(code: String): String = "vlp" + sha256Hex("vibelink/pair/v1/$code").take(24)

    /** Permanent private room. The 128-bit secret is the only "password". */
    fun roomTopic(secret: String): String = "vl$secret"

    fun parse(text: String): JSONObject? = try {
        JSONObject(text)
    } catch (e: Exception) {
        null
    }
}

/**
 * Pairing handshake (both phones online):
 *  1. Host makes a random 6-digit code + 128-bit secret and listens on topic H(code).
 *  2. Joiner types the code, listens on H(code) and publishes {join, profile}.
 *  3. Host answers {key, secret} (not cached on the server).
 *  4. Joiner saves secret, answers {done}. Host saves secret. Both now use room topic "vl"+secret.
 * Code expires after 10 minutes and works for one pairing only.
 */
object PairSession {
    private const val CODE_TTL_MS = 10 * 60 * 1000L

    @Volatile private var token = 0
    private var client: SseClient? = null

    private fun begin(): Int {
        token++
        client?.stop()
        client = null
        return token
    }

    fun cancel() {
        begin()
        Bus.pair.value = PairState.Idle
    }

    private fun fail(my: Int, msg: String) {
        if (my != token) return
        client?.stop()
        client = null
        Bus.pair.value = PairState.Failed(msg)
    }

    private fun success(my: Int, secret: String) {
        if (my != token) return
        token++
        client?.stop()
        client = null
        Graph.store.secret = secret
        Bus.pair.value = PairState.Idle
        Bus.paired.value = true
        Actions.startService(Graph.app)
    }

    fun host(me: Profile) {
        val my = begin()
        val code = Pairing.newCode()
        val secret = Pairing.newSecret()
        val topic = Pairing.pairTopic(code)
        val expires = System.currentTimeMillis() + CODE_TTL_MS
        Bus.pair.value = PairState.Hosting(code, expires)

        val c = SseClient(topic, { }, { _, text ->
            if (my == token) {
                val j = Pairing.parse(text)
                if (j != null) {
                    when (j.optString("t")) {
                        "join" -> {
                            val who = Profile.from(j.optString("profile"))
                            if (who == null || who == me) {
                                fail(my, "Both phones picked the same person. One must be Mehdi, the other Othmane.")
                            } else {
                                val key = JSONObject()
                                    .put("t", "key")
                                    .put("secret", secret)
                                    .put("profile", me.id)
                                    .toString()
                                Ntfy.publishQuiet(topic, key, cache = false)
                            }
                        }
                        "done" -> success(my, secret)
                    }
                }
            }
        })
        client = c
        c.start("10s")

        Thread {
            while (my == token && System.currentTimeMillis() < expires) {
                try {
                    Thread.sleep(1000)
                } catch (e: InterruptedException) {
                    return@Thread
                }
            }
            fail(my, "Code expired. Generate a new one.")
        }.start()
    }

    fun join(me: Profile, rawCode: String) {
        val code = rawCode.filter { it.isDigit() }
        val my = begin()
        if (code.length != 6) {
            Bus.pair.value = PairState.Failed("Code must be 6 digits.")
            return
        }
        val topic = Pairing.pairTopic(code)
        Bus.pair.value = PairState.Joining
        val connected = AtomicBoolean(false)

        val c = SseClient(topic, { up -> if (up) connected.set(true) }, { _, text ->
            if (my == token) {
                val j = Pairing.parse(text)
                if (j != null && j.optString("t") == "key") {
                    val host = Profile.from(j.optString("profile"))
                    val secret = j.optString("secret")
                    if (host == null || host == me || !Pairing.validSecret(secret)) {
                        fail(my, "Pairing answer was invalid. Try again.")
                    } else {
                        val done = JSONObject().put("t", "done").toString()
                        Ntfy.publishQuiet(topic, done, cache = false)
                        Ntfy.publishQuiet(topic, done, cache = false)
                        success(my, secret)
                    }
                }
            }
        })
        client = c
        c.start("10s")

        Thread {
            try {
                var waited = 0
                while (my == token && !connected.get() && waited < 10_000) {
                    Thread.sleep(250)
                    waited += 250
                }
                val joinMsg = JSONObject().put("t", "join").put("profile", me.id).toString()
                var tries = 0
                while (my == token && tries < 8) {
                    Ntfy.publishQuiet(topic, joinMsg, cache = false)
                    tries++
                    Thread.sleep(2000)
                }
            } catch (e: InterruptedException) {
                return@Thread
            }
            fail(my, "No answer. Check the code and keep the other phone on its code screen.")
        }.start()
    }
}

object Sender {
    data class Result(val ok: Boolean, val error: String? = null)

    // Single thread so "hold on" and "hold off" reach the server in the order they were pressed.
    private val holdExec = java.util.concurrent.Executors.newSingleThreadExecutor()

    fun hold(on: Boolean) {
        val store = Graph.store
        val me = store.profile ?: return
        val secret = store.secret ?: return
        val body = JSONObject()
            .put("t", "hold")
            .put("from", me.id)
            .put("on", on)
            .put("id", UUID.randomUUID().toString().replace("-", "").take(8))
            .toString()
        holdExec.execute { Ntfy.publishQuiet(Pairing.roomTopic(secret), body) }
    }

    fun logHold(durationMs: Long) {
        if (durationMs < 150) return
        val ms = durationMs.coerceAtMost(600_000L).toInt()
        Graph.store.addHistory(
            HistoryItem("h" + System.currentTimeMillis(), true, "hold", ms, System.currentTimeMillis(), false)
        )
        Bus.refresh()
    }

    /** Blocking – call from a background thread. */
    fun send(pattern: String, durationMs: Int): Result {
        val store = Graph.store
        val me = store.profile ?: return Result(false, "No profile selected")
        val secret = store.secret ?: return Result(false, "Not paired")
        val id = UUID.randomUUID().toString().replace("-", "").take(10)
        val body = JSONObject()
            .put("t", "vibe")
            .put("id", id)
            .put("from", me.id)
            .put("p", pattern)
            .put("d", durationMs)
            .toString()
        return try {
            if (Ntfy.publish(Pairing.roomTopic(secret), body)) {
                store.lastPattern = pattern
                store.addHistory(HistoryItem(id, true, pattern, durationMs, System.currentTimeMillis(), false))
                Bus.refresh()
                Result(true)
            } else {
                Result(false, "Server refused the message. Try again in a minute.")
            }
        } catch (e: Exception) {
            Result(false, "No internet connection")
        }
    }
}

object Actions {
    fun startService(ctx: Context) {
        try {
            ContextCompat.startForegroundService(ctx, Intent(ctx, LinkService::class.java))
        } catch (e: Exception) {
            // Android may refuse a start from background; app start will retry.
        }
    }

    fun stopService(ctx: Context) {
        ctx.stopService(Intent(ctx, LinkService::class.java))
    }

    /** Forget the pairing. Tells the other phone to forget it too (best effort). */
    fun unpair(ctx: Context, notifyPeer: Boolean) {
        val store = Graph.store
        val secret = store.secret
        val me = store.profile
        if (notifyPeer && secret != null && me != null) {
            Thread {
                val bye = JSONObject().put("t", "bye").put("from", me.id).toString()
                Ntfy.publishQuiet(Pairing.roomTopic(secret), bye)
            }.start()
        }
        store.secret = null
        Bus.paired.value = false
        Bus.conn.value = ConnState.OFF
        stopService(ctx)
    }

    fun resetAll(ctx: Context) {
        unpair(ctx, true)
        PairSession.cancel()
        Graph.store.clearAll()
        Bus.history.value = emptyList()
    }
}
