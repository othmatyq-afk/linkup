package com.vibelink.app

import android.content.Context
import kotlinx.coroutines.flow.MutableStateFlow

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
    }
}
