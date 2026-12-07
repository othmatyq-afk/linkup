package com.vibelink.app

import android.content.Context
import android.content.SharedPreferences
import org.json.JSONArray
import org.json.JSONObject

class Store(ctx: Context) {
    private val sp: SharedPreferences =
        ctx.applicationContext.getSharedPreferences("vibelink", Context.MODE_PRIVATE)

    var profile: Profile?
        get() = Profile.from(sp.getString("profile", null))
        set(v) {
            sp.edit().putString("profile", v?.id).apply()
        }

    /** 128-bit room secret shared by both phones after pairing. null = not paired. */
    var secret: String?
        get() = sp.getString("secret", null)
        set(v) {
            sp.edit().putString("secret", v).apply()
        }

    var durationMs: Int
        get() = sp.getInt("durationMs", 500)
        set(v) {
            sp.edit().putInt("durationMs", v.coerceIn(100, 2000)).apply()
        }

    var receiveEnabled: Boolean
        get() = sp.getBoolean("receiveEnabled", true)
        set(v) {
            sp.edit().putBoolean("receiveEnabled", v).apply()
        }

    var showNotification: Boolean
        get() = sp.getBoolean("showNotification", true)
        set(v) {
            sp.edit().putBoolean("showNotification", v).apply()
        }

    var haptics: Boolean
        get() = sp.getBoolean("haptics", true)
        set(v) {
            sp.edit().putBoolean("haptics", v).apply()
        }

    var lastPattern: String
        get() = sp.getString("lastPattern", "buzz") ?: "buzz"
        set(v) {
            sp.edit().putString("lastPattern", v).apply()
        }

    @Synchronized
    fun history(): List<HistoryItem> {
        val raw = sp.getString("history", null) ?: return emptyList()
        return try {
            val arr = JSONArray(raw)
            (0 until arr.length()).map { i ->
                val o = arr.getJSONObject(i)
                HistoryItem(
                    id = o.getString("id"),
                    outgoing = o.getBoolean("out"),
                    pattern = o.getString("p"),
                    durationMs = o.getInt("d"),
                    time = o.getLong("t"),
                    delivered = o.optBoolean("ok", false)
                )
            }
        } catch (e: Exception) {
            emptyList()
        }
    }

    @Synchronized
    private fun saveHistory(items: List<HistoryItem>) {
        val arr = JSONArray()
        items.take(100).forEach {
            arr.put(
                JSONObject()
                    .put("id", it.id)
                    .put("out", it.outgoing)
                    .put("p", it.pattern)
                    .put("d", it.durationMs)
                    .put("t", it.time)
                    .put("ok", it.delivered)
            )
        }
        sp.edit().putString("history", arr.toString()).apply()
    }

    @Synchronized
    fun addHistory(item: HistoryItem) {
        saveHistory(listOf(item) + history())
    }

    @Synchronized
    fun markDelivered(id: String) {
        saveHistory(history().map { if (it.id == id && it.outgoing) it.copy(delivered = true) else it })
    }

    @Synchronized
    fun clearHistory() {
        sp.edit().remove("history").apply()
    }

    @Synchronized
    fun clearAll() {
        sp.edit().clear().apply()
    }
}
