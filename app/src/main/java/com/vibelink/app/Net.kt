package com.vibelink.app

import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

/**
 * Transport = ntfy.sh (free, open source pub/sub, no account needed).
 * A "topic" is a name. Whoever knows the name can publish / subscribe, so the
 * room topic contains a 128-bit random secret that only the two paired phones know.
 */
object Ntfy {
    const val BASE = "https://ntfy.sh"

    /** Blocking. Returns true when the server accepted the message. */
    fun publish(topic: String, message: String, cache: Boolean = true): Boolean {
        val c = URL("$BASE/$topic").openConnection() as HttpURLConnection
        try {
            c.requestMethod = "POST"
            c.connectTimeout = 10_000
            c.readTimeout = 10_000
            c.doOutput = true
            c.setRequestProperty("Content-Type", "text/plain; charset=utf-8")
            if (!cache) c.setRequestProperty("Cache", "no")
            c.outputStream.use { it.write(message.toByteArray(Charsets.UTF_8)) }
            return c.responseCode in 200..299
        } finally {
            c.disconnect()
        }
    }

    fun publishQuiet(topic: String, message: String, cache: Boolean = true) {
        try {
            publish(topic, message, cache)
        } catch (e: Exception) {
            // best effort
        }
    }
}

/**
 * Long-lived Server-Sent-Events subscription with automatic reconnect.
 * Runs on its own daemon thread. [onMessage] is called on that thread.
 */
class SseClient(
    private val topic: String,
    private val onState: (Boolean) -> Unit,
    private val onMessage: (String, String) -> Unit
) {
    @Volatile private var running = false
    @Volatile private var conn: HttpURLConnection? = null
    @Volatile private var lastId: String? = null
    private var thread: Thread? = null
    private val seen = ArrayDeque<String>()

    fun start(since: String) {
        if (running) return
        running = true
        thread = Thread { loop(since) }.apply {
            isDaemon = true
            name = "vibelink-sse"
            start()
        }
    }

    fun stop() {
        running = false
        val c = conn
        Thread {
            try {
                c?.disconnect()
            } catch (e: Exception) {
            }
        }.start()
        thread?.interrupt()
    }

    private fun loop(initialSince: String) {
        var since = initialSince
        var backoff = 1000L
        while (running) {
            try {
                val c = URL("${Ntfy.BASE}/$topic/sse?since=$since").openConnection() as HttpURLConnection
                conn = c
                c.connectTimeout = 15_000
                c.readTimeout = 100_000 // server keepalive every ~55 s
                c.setRequestProperty("Accept", "text/event-stream")
                if (c.responseCode != 200) throw IOException("HTTP ${c.responseCode}")
                if (running) onState(true)
                backoff = 1000L
                c.inputStream.bufferedReader().use { r ->
                    var line = r.readLine()
                    while (running && line != null) {
                        handle(line)
                        line = r.readLine()
                    }
                }
            } catch (e: Exception) {
                // network drop / timeout -> reconnect below
            }
            if (!running) break
            onState(false)
            since = lastId ?: "10s"
            try {
                Thread.sleep(backoff)
            } catch (e: InterruptedException) {
                break
            }
            backoff = (backoff * 2).coerceAtMost(30_000L)
        }
    }

    private fun handle(line: String) {
        if (!line.startsWith("data:")) return
        val j = try {
            JSONObject(line.substring(5).trim())
        } catch (e: Exception) {
            return
        }
        if (j.optString("event") != "message") return
        val id = j.optString("id")
        if (id.isNotEmpty()) {
            if (seen.contains(id)) return
            seen.addLast(id)
            if (seen.size > 100) seen.removeFirst()
            lastId = id
        }
        try {
            onMessage(id, j.optString("message"))
        } catch (e: Exception) {
            // never let a handler kill the stream
        }
    }
}
