package com.vibelink.app

import android.app.Application

class VibeApp : Application() {
    override fun onCreate() {
        super.onCreate()
        Graph.init(this)
        Notifs.ensureChannels(this)
    }
}
