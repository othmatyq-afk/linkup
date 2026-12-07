package com.vibelink.app

import android.content.Context
import kotlinx.coroutines.flow.MutableStateFlow
import java.util.concurrent.atomic.AtomicLong

/** The two fixed people. Picked once on first launch. */
enum class Profile(val id: String, val displayName: String, val model: String) {
    MEHDI("mehdi", "Mehdi", "Galaxy A16"),
    OTHMANE("othmane", "Othmane", "Galaxy A06");

    val other: Profile get() = if (this == MEHDI) OTHMANE else MEHDI

    companion object {
        fun from(id: String?): Profile? = entries.firstOrNull { it.id == id }
    }
}

data class HistoryItem(
    val id: String,
    val outgoing: Boolean,
    val pattern: String,
    val durationMs: Int,
    val time: Long,
    val delivered: Boolean
)

enum class ConnState { OFF, CONNECTING, CONNECTED }

/** Which phone picture on the main screen shakes. ME = this phone, COUSIN = the other one. */
enum class Side { ME, COUSIN }

/** One vibration animation event (pattern timings = Android waveform: delay, on, off, on...). */
class VibeFx(val side: Side, val timings: LongArray) {
    val nonce: Long = counter.incrementAndGet()
    val at: Long = System.currentTimeMillis()

    companion object {
        private val counter = AtomicLong()
    }
}

sealed class PairState {
    object Idle : PairState()
    data class Hosting(val code: String, val expiresAt: Long) : PairState()
    object Joining : PairState()
    data class Failed(val message: String) : PairState()
}

/** Shared UI state. Written by service / pairing threads, read by Compose. */
object Bus {
    val conn = MutableStateFlow(ConnState.OFF)
    val paired = MutableStateFlow(false)
    val pair = MutableStateFlow<PairState>(PairState.Idle)
    val history = MutableStateFlow<List<HistoryItem>>(emptyList())
    val cousinSeen = MutableStateFlow(0L)
    val fx = MutableStateFlow<VibeFx?>(null)
    val holdMe = MutableStateFlow(false)
    val holdCousin = MutableStateFlow(false)

    fun refresh() {
        history.value = Graph.store.history()
    }
}

object Graph {
    lateinit var app: Context
    lateinit var store: Store

    fun init(ctx: Context) {
        app = ctx.applicationContext
        store = Store(app)
        Bus.paired.value = store.secret != null
        Bus.history.value = store.history()
        C.setProfile(store.profile)
    }
}
