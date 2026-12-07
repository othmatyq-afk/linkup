package com.vibelink.app

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings as AndroidSettings
import android.view.HapticFeedbackConstants
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.List
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Phone
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLifecycleOwner
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

enum class Screen { MAIN, SETTINGS, HISTORY }

@Composable
fun App() {
    val ctx = LocalContext.current
    val store = Graph.store
    var profile by remember { mutableStateOf(store.profile) }
    val paired by Bus.paired.collectAsState()
    var screen by remember { mutableStateOf(Screen.MAIN) }

    LaunchedEffect(paired, profile) {
        if (paired && profile != null) Actions.startService(ctx)
    }
    LaunchedEffect(paired) {
        if (!paired) screen = Screen.MAIN
    }

    Box(
        Modifier
            .fillMaxSize()
            .background(C.Bg)
    ) {
        val p = profile
        if (p == null) {
            ProfileScreen { chosen ->
                store.profile = chosen
                profile = chosen
            }
        } else if (!paired) {
            PairScreen(p, onResetProfile = {
                Actions.resetAll(ctx)
                profile = null
            })
        } else {
            when (screen) {
                Screen.MAIN -> MainScreen(
                    me = p,
                    onSettings = { screen = Screen.SETTINGS },
                    onHistory = { screen = Screen.HISTORY }
                )
                Screen.SETTINGS -> SettingsScreen(
                    onBack = { screen = Screen.MAIN },
                    onReset = {
                        Actions.resetAll(ctx)
                        profile = null
                    }
                )
                Screen.HISTORY -> HistoryScreen(onBack = { screen = Screen.MAIN })
            }
        }
    }
}

// ---------------------------------------------------------------- first launch

@Composable
fun ProfileScreen(onPick: (Profile) -> Unit) {
    Column(
        Modifier
            .fillMaxSize()
            .padding(24.dp),
        verticalArrangement = Arrangement.Center
    ) {
        Text("VibeLink", color = C.Text, fontSize = 34.sp, fontWeight = FontWeight.Bold)
        Spacer(Modifier.height(6.dp))
        Text("Who is holding this phone?", color = C.Muted, fontSize = 16.sp)
        Spacer(Modifier.height(28.dp))
        Profile.entries.forEach { p ->
            val shape = RoundedCornerShape(24.dp)
            Row(
                Modifier
                    .fillMaxWidth()
                    .clip(shape)
                    .background(C.Card)
                    .border(1.dp, C.Stroke, shape)
                    .clickable { onPick(p) }
                    .padding(20.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Box(
                    Modifier
                        .size(52.dp)
                        .clip(RoundedCornerShape(18.dp))
                        .background(C.Surface),
                    contentAlignment = Alignment.Center
                ) {
                    Icon(Icons.Default.Phone, contentDescription = null, tint = C.Purple)
                }
                Spacer(Modifier.width(16.dp))
                Column {
                    Text(p.displayName, color = C.Text, fontSize = 20.sp, fontWeight = FontWeight.SemiBold)
                    Text(p.model, color = C.Muted, fontSize = 14.sp)
                }
            }
            Spacer(Modifier.height(14.dp))
        }
        Spacer(Modifier.height(8.dp))
        Text(
            "Pick once. Mehdi uses the Galaxy A16, Othmane uses the Galaxy A06.",
            color = C.Muted,
            fontSize = 13.sp
        )
    }
}

// ---------------------------------------------------------------- pairing

@Composable
fun PairScreen(me: Profile, onResetProfile: () -> Unit) {
    val state by Bus.pair.collectAsState()
    var mode by remember { mutableStateOf(0) } // 0 = create code, 1 = enter code
    var code by remember { mutableStateOf("") }
    var now by remember { mutableStateOf(System.currentTimeMillis()) }
    val other = me.other

    LaunchedEffect(Unit) {
        while (true) {
            now = System.currentTimeMillis()
            delay(1000)
        }
    }
    DisposableEffect(Unit) {
        onDispose { PairSession.cancel() }
    }

    Column(
        Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(24.dp)
    ) {
        Spacer(Modifier.height(16.dp))
        Text("Hi ${me.displayName}", color = C.Text, fontSize = 30.sp, fontWeight = FontWeight.Bold)
        Text("Pair with ${other.displayName} (${other.model})", color = C.Muted, fontSize = 15.sp)
        Spacer(Modifier.height(24.dp))

        // segmented switch
        Row(
            Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(18.dp))
                .background(C.Card)
                .border(1.dp, C.Stroke, RoundedCornerShape(18.dp))
                .padding(4.dp)
        ) {
            listOf("Create code", "Enter code").forEachIndexed { i, label ->
                val sel = mode == i
                Box(
                    Modifier
                        .weight(1f)
                        .clip(RoundedCornerShape(14.dp))
                        .background(if (sel) C.Surface else Color.Transparent)
                        .clickable {
                            if (mode != i) {
                                PairSession.cancel()
                                mode = i
                            }
                        }
                        .padding(vertical = 12.dp),
                    contentAlignment = Alignment.Center
                ) {
                    Text(
                        label,
                        color = if (sel) C.Text else C.Muted,
                        fontSize = 14.sp,
                        fontWeight = FontWeight.Medium
                    )
                }
            }
        }
        Spacer(Modifier.height(28.dp))

        if (mode == 0) {
            val st = state
            if (st is PairState.Hosting) {
                val left = ((st.expiresAt - now) / 1000).coerceAtLeast(0)
                Text("Type this code on ${other.displayName}'s phone", color = C.Muted, fontSize = 14.sp)
                Spacer(Modifier.height(14.dp))
                Text(
                    st.code.substring(0, 3) + " " + st.code.substring(3),
                    color = C.Text,
                    fontSize = 52.sp,
                    fontWeight = FontWeight.Bold,
                    fontFamily = FontFamily.Monospace,
                    letterSpacing = 4.sp,
                    modifier = Modifier.fillMaxWidth(),
                    textAlign = TextAlign.Center
                )
                Spacer(Modifier.height(8.dp))
                Text(
                    "Expires in %d:%02d".format(left / 60, left % 60),
                    color = C.Muted,
                    fontSize = 13.sp,
                    modifier = Modifier.fillMaxWidth(),
                    textAlign = TextAlign.Center
                )
                Spacer(Modifier.height(24.dp))
                Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth()) {
                    CircularProgressIndicator(Modifier.size(18.dp), color = C.Purple, strokeWidth = 2.dp)
                    Spacer(Modifier.width(12.dp))
                    Text("Waiting for ${other.displayName}...", color = C.Muted, fontSize = 14.sp)
                }
                Spacer(Modifier.height(28.dp))
                OutlineButton("Cancel") { PairSession.cancel() }
            } else {
                Text(
                    "Make a one-time code, then enter it on ${other.displayName}'s phone. Both phones need internet.",
                    color = C.Muted,
                    fontSize = 14.sp
                )
                Spacer(Modifier.height(20.dp))
                if (st is PairState.Failed) {
                    Text(st.message, color = C.Red, fontSize = 14.sp)
                    Spacer(Modifier.height(14.dp))
                }
                GradientButton("GENERATE CODE") { PairSession.host(me) }
            }
        } else {
            val st = state
            Text("Enter the 6-digit code shown on ${other.displayName}'s phone", color = C.Muted, fontSize = 14.sp)
            Spacer(Modifier.height(16.dp))
            CodeField(code) { code = it }
            Spacer(Modifier.height(24.dp))
            when (st) {
                is PairState.Joining -> Row(verticalAlignment = Alignment.CenterVertically) {
                    CircularProgressIndicator(Modifier.size(18.dp), color = C.Purple, strokeWidth = 2.dp)
                    Spacer(Modifier.width(12.dp))
                    Text("Connecting...", color = C.Muted, fontSize = 14.sp)
                }
                is PairState.Failed -> {
                    Text(st.message, color = C.Red, fontSize = 14.sp)
                    Spacer(Modifier.height(14.dp))
                    GradientButton("TRY AGAIN", enabled = code.length == 6) { PairSession.join(me, code) }
                }
                else -> GradientButton("CONNECT", enabled = code.length == 6) { PairSession.join(me, code) }
            }
        }

        Spacer(Modifier.height(36.dp))
        Text(
            "Not ${me.displayName}? Tap here to choose again.",
            color = C.Muted,
            fontSize = 12.sp,
            modifier = Modifier
                .clickable { onResetProfile() }
                .padding(vertical = 6.dp)
        )
    }
}

@Composable
fun CodeField(code: String, onChange: (String) -> Unit) {
    val focus = remember { FocusRequester() }
    LaunchedEffect(Unit) {
        try {
            focus.requestFocus()
        } catch (e: Exception) {
        }
    }
    BasicTextField(
        value = code,
        onValueChange = { v -> onChange(v.filter { it.isDigit() }.take(6)) },
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
        singleLine = true,
        cursorBrush = SolidColor(Color.Transparent),
        modifier = Modifier
            .fillMaxWidth()
            .focusRequester(focus),
        decorationBox = {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                for (i in 0 until 6) {
                    val filled = i < code.length
                    val active = i == code.length
                    val shape = RoundedCornerShape(14.dp)
                    Box(
                        Modifier
                            .weight(1f)
                            .height(60.dp)
                            .clip(shape)
                            .background(C.Card)
                            .border(1.dp, if (active) C.Purple else C.Stroke, shape)
                            .clickable {
                                try {
                                    focus.requestFocus()
                                } catch (e: Exception) {
                                }
                            },
                        contentAlignment = Alignment.Center
                    ) {
                        Text(
                            if (filled) code[i].toString() else "",
                            color = C.Text,
                            fontSize = 26.sp,
                            fontWeight = FontWeight.Bold,
                            fontFamily = FontFamily.Monospace
                        )
                    }
                }
            }
        }
    )
}

// ---------------------------------------------------------------- main

@Composable
fun MainScreen(me: Profile, onSettings: () -> Unit, onHistory: () -> Unit) {
    val ctx = LocalContext.current
    val view = LocalView.current
    val store = Graph.store
    val conn by Bus.conn.collectAsState()
    val history by Bus.history.collectAsState()
    val seen by Bus.cousinSeen.collectAsState()
    var pattern by remember { mutableStateOf(store.lastPattern) }
    var ui by remember { mutableStateOf(SendUi.IDLE) }
    var message by remember { mutableStateOf<String?>(null) }
    var confirmDisconnect by remember { mutableStateOf(false) }
    var now by remember { mutableStateOf(System.currentTimeMillis()) }
    val scope = rememberCoroutineScope()
    val other = me.other

    val notifLauncher = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { }
    LaunchedEffect(Unit) {
        if (Build.VERSION.SDK_INT >= 33 &&
            ContextCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            notifLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
        }
    }
    LaunchedEffect(Unit) {
        while (true) {
            now = System.currentTimeMillis()
            delay(15_000)
        }
    }

    fun doSend() {
        if (ui == SendUi.SENDING) return
        if (store.haptics) view.performHapticFeedback(HapticFeedbackConstants.CONTEXT_CLICK)
        ui = SendUi.SENDING
        message = null
        scope.launch {
            val started = System.currentTimeMillis()
            val res = withContext(Dispatchers.IO) { Sender.send(pattern, store.durationMs) }
            val wait = 700 - (System.currentTimeMillis() - started)
            if (wait > 0) delay(wait)
            if (res.ok) {
                ui = SendUi.SUCCESS
                message = "Vibration sent to ${other.displayName}"
                if (store.haptics && Build.VERSION.SDK_INT >= 30) {
                    view.performHapticFeedback(HapticFeedbackConstants.CONFIRM)
                }
            } else {
                ui = SendUi.ERROR
                message = res.error
            }
            delay(2200)
            ui = SendUi.IDLE
        }
    }

    val myStatus: Pair<String, Color> = when (conn) {
        ConnState.CONNECTED -> "Connected" to C.Green
        ConnState.CONNECTING -> "Connecting..." to C.Amber
        ConnState.OFF -> "Disconnected" to C.Red
    }
    val cousinReachable = now - seen < 10 * 60_000L
    val cousinStatus: Pair<String, Color> =
        if (cousinReachable) "Connected" to C.Green else "Paired" to C.Muted
    val lastSent = history.firstOrNull { it.outgoing }

    Column(
        Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp, vertical = 16.dp)
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text("VibeLink", color = C.Text, fontSize = 30.sp, fontWeight = FontWeight.Bold)
                Text(
                    "Tap to send a vibration to your cousin's phone.",
                    color = C.Muted,
                    fontSize = 14.sp
                )
            }
            IconTap(onClick = onHistory) {
                Icon(Icons.AutoMirrored.Filled.List, contentDescription = "History", tint = C.Muted)
            }
            IconTap(onClick = onSettings) {
                Icon(Icons.Default.Settings, contentDescription = "Settings", tint = C.Muted)
            }
        }

        Spacer(Modifier.height(28.dp))

        Row(verticalAlignment = Alignment.CenterVertically) {
            DeviceCard("You", me.displayName, me.model, myStatus.first, myStatus.second, Modifier.weight(1f))
            Box(Modifier.padding(horizontal = 6.dp)) { LinkGlyph(active = conn == ConnState.CONNECTED) }
            DeviceCard(
                "Your Cousin", other.displayName, other.model,
                cousinStatus.first, cousinStatus.second, Modifier.weight(1f)
            )
        }

        Spacer(Modifier.height(18.dp))

        // connection status pill
        Row(
            Modifier
                .align(Alignment.CenterHorizontally)
                .clip(RoundedCornerShape(50))
                .background(C.Card)
                .border(1.dp, C.Stroke, RoundedCornerShape(50))
                .clickable(enabled = conn == ConnState.OFF) { Actions.startService(ctx) }
                .padding(horizontal = 14.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Box(
                Modifier
                    .size(8.dp)
                    .clip(CircleShape)
                    .background(myStatus.second)
            )
            Spacer(Modifier.width(8.dp))
            Text(
                when (conn) {
                    ConnState.CONNECTED -> "Connected"
                    ConnState.CONNECTING -> "Connecting"
                    ConnState.OFF -> "Disconnected - tap to reconnect"
                },
                color = C.Text,
                fontSize = 13.sp
            )
        }

        Spacer(Modifier.height(30.dp))
        Text("Pattern", color = C.Muted, fontSize = 12.sp, letterSpacing = 1.sp)
        Spacer(Modifier.height(10.dp))
        PatternChips(pattern) {
            pattern = it
            store.lastPattern = it
        }

        Spacer(Modifier.height(22.dp))
        SendButton(ui) { doSend() }

        Spacer(Modifier.height(10.dp))
        Text(
            message
                ?: if (lastSent == null) "No vibration sent yet"
                else "Last vibration sent: ${fmtTime(lastSent.time)} - ${Patterns.label(lastSent.pattern)}" +
                    if (lastSent.delivered) " - delivered" else "",
            color = if (ui == SendUi.ERROR) C.Red else C.Muted,
            fontSize = 13.sp,
            textAlign = TextAlign.Center,
            modifier = Modifier.fillMaxWidth()
        )

        Spacer(Modifier.height(32.dp))
        OutlineButton("Disconnect", color = C.Red) { confirmDisconnect = true }
    }

    if (confirmDisconnect) {
        AlertDialog(
            onDismissRequest = { confirmDisconnect = false },
            containerColor = C.Card,
            titleContentColor = C.Text,
            textContentColor = C.Muted,
            title = { Text("Disconnect?") },
            text = { Text("This unpairs both phones. You will need a new code to connect again.") },
            confirmButton = {
                TextButton(onClick = {
                    confirmDisconnect = false
                    Actions.unpair(ctx, true)
                }) { Text("Disconnect", color = C.Red) }
            },
            dismissButton = {
                TextButton(onClick = { confirmDisconnect = false }) { Text("Cancel", color = C.Muted) }
            }
        )
    }
}

@Composable
fun IconTap(onClick: () -> Unit, content: @Composable () -> Unit) {
    Box(
        Modifier
            .size(44.dp)
            .clip(CircleShape)
            .clickable(onClick = onClick),
        contentAlignment = Alignment.Center
    ) { content() }
}

// ---------------------------------------------------------------- settings

@Composable
fun SettingsScreen(onBack: () -> Unit, onReset: () -> Unit) {
    BackHandler(onBack = onBack)
    val ctx = LocalContext.current
    val store = Graph.store
    var duration by remember { mutableStateOf(store.durationMs.toFloat()) }
    var receive by remember { mutableStateOf(store.receiveEnabled) }
    var notif by remember { mutableStateOf(store.showNotification) }
    var haptics by remember { mutableStateOf(store.haptics) }
    var confirmReset by remember { mutableStateOf(false) }
    var resumeTick by remember { mutableStateOf(0) }

    val owner = LocalLifecycleOwner.current
    DisposableEffect(owner) {
        val obs = LifecycleEventObserver { _, e -> if (e == Lifecycle.Event.ON_RESUME) resumeTick++ }
        owner.lifecycle.addObserver(obs)
        onDispose { owner.lifecycle.removeObserver(obs) }
    }
    val pm = ctx.getSystemService(PowerManager::class.java)
    val unrestricted = remember(resumeTick) { pm.isIgnoringBatteryOptimizations(ctx.packageName) }
    val notifOk = remember(resumeTick) { NotificationManagerCompat.from(ctx).areNotificationsEnabled() }

    Column(Modifier.fillMaxSize()) {
        TopBar("Settings", onBack)
        Column(
            Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp)
        ) {
            SectionTitle("Vibration")
            SettingsCard {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("Duration", color = C.Text, fontSize = 15.sp, modifier = Modifier.weight(1f))
                    Text("${duration.toInt()} ms", color = C.Muted, fontSize = 14.sp)
                }
                Slider(
                    value = duration,
                    onValueChange = { duration = it },
                    onValueChangeFinished = { store.durationMs = duration.toInt() },
                    valueRange = 100f..2000f,
                    steps = 37,
                    colors = SliderDefaults.colors(
                        thumbColor = C.Purple,
                        activeTrackColor = C.Purple,
                        inactiveTrackColor = C.Stroke
                    )
                )
                Text(
                    "Used for vibrations you send. Pattern is chosen on the main screen.",
                    color = C.Muted,
                    fontSize = 12.sp
                )
                Spacer(Modifier.height(14.dp))
                OutlineButton("Test on this phone", color = C.Text) {
                    Vibes.play(ctx, store.lastPattern, duration.toInt())
                }
            }

            SectionTitle("Receiving")
            SettingsCard {
                SwitchRow("Receive vibrations", "Turn off to mute your cousin", receive) {
                    receive = it
                    store.receiveEnabled = it
                }
                SwitchRow("Show notification", "Banner when a vibration arrives", notif) {
                    notif = it
                    store.showNotification = it
                }
            }

            SectionTitle("Feel")
            SettingsCard {
                SwitchRow("Button haptics", "Subtle tick when you press send", haptics) {
                    haptics = it
                    store.haptics = it
                }
            }

            SectionTitle("Reliability")
            SettingsCard {
                StatusRow(
                    "Notifications",
                    if (notifOk) "Allowed" else "Blocked - the keep-alive notice and banners are hidden",
                    notifOk
                ) {
                    ctx.startActivity(
                        Intent(AndroidSettings.ACTION_APP_NOTIFICATION_SETTINGS)
                            .putExtra(AndroidSettings.EXTRA_APP_PACKAGE, ctx.packageName)
                            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    )
                }
                Spacer(Modifier.height(12.dp))
                StatusRow(
                    "Battery",
                    if (unrestricted) "Unrestricted" else "Optimized - may miss vibrations when the screen is off",
                    unrestricted
                ) {
                    val i = if (!unrestricted) {
                        Intent(
                            AndroidSettings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
                            Uri.parse("package:${ctx.packageName}")
                        )
                    } else {
                        Intent(AndroidSettings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)
                    }
                    try {
                        ctx.startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                    } catch (e: Exception) {
                    }
                }
                Spacer(Modifier.height(12.dp))
                Text(
                    "Samsung: Settings > Battery > Background usage limits > Never auto sleeping apps > add VibeLink. " +
                        "Also open Recent apps, tap the VibeLink icon and choose Keep open.",
                    color = C.Muted,
                    fontSize = 12.sp
                )
            }

            SectionTitle("Data")
            SettingsCard {
                OutlineButton("Clear history", color = C.Text) {
                    Graph.store.clearHistory()
                    Bus.refresh()
                }
                Spacer(Modifier.height(10.dp))
                OutlineButton("Reset app (profile + pairing)", color = C.Red) { confirmReset = true }
            }
            Spacer(Modifier.height(28.dp))
        }
    }

    if (confirmReset) {
        AlertDialog(
            onDismissRequest = { confirmReset = false },
            containerColor = C.Card,
            titleContentColor = C.Text,
            textContentColor = C.Muted,
            title = { Text("Reset VibeLink?") },
            text = { Text("Unpairs this phone and forgets who you are. You will pick your profile again.") },
            confirmButton = {
                TextButton(onClick = {
                    confirmReset = false
                    onReset()
                }) { Text("Reset", color = C.Red) }
            },
            dismissButton = {
                TextButton(onClick = { confirmReset = false }) { Text("Cancel", color = C.Muted) }
            }
        )
    }
}

@Composable
fun SectionTitle(text: String) {
    Text(
        text.uppercase(),
        color = C.Muted,
        fontSize = 12.sp,
        letterSpacing = 1.2.sp,
        modifier = Modifier.padding(top = 22.dp, bottom = 10.dp, start = 4.dp)
    )
}

@Composable
fun SettingsCard(content: @Composable () -> Unit) {
    val shape = RoundedCornerShape(20.dp)
    Column(
        Modifier
            .fillMaxWidth()
            .clip(shape)
            .background(C.Card)
            .border(1.dp, C.Stroke, shape)
            .padding(16.dp)
    ) { content() }
}

@Composable
fun SwitchRow(title: String, subtitle: String, checked: Boolean, onChange: (Boolean) -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .padding(vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Column(Modifier.weight(1f)) {
            Text(title, color = C.Text, fontSize = 15.sp)
            Text(subtitle, color = C.Muted, fontSize = 12.sp)
        }
        Switch(
            checked = checked,
            onCheckedChange = onChange,
            colors = SwitchDefaults.colors(
                checkedThumbColor = Color.White,
                checkedTrackColor = C.Purple,
                uncheckedThumbColor = C.Muted,
                uncheckedTrackColor = C.Surface,
                uncheckedBorderColor = C.Stroke
            )
        )
    }
}

@Composable
fun StatusRow(title: String, status: String, ok: Boolean, onFix: () -> Unit) {
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            Text(title, color = C.Text, fontSize = 15.sp)
            Text(status, color = if (ok) C.Green else C.Amber, fontSize = 12.sp)
        }
        Box(
            Modifier
                .clip(RoundedCornerShape(12.dp))
                .border(1.dp, C.Stroke, RoundedCornerShape(12.dp))
                .clickable(onClick = onFix)
                .padding(horizontal = 14.dp, vertical = 8.dp)
        ) {
            Text(if (ok) "Open" else "Fix", color = C.Text, fontSize = 13.sp)
        }
    }
}

// ---------------------------------------------------------------- history

@Composable
fun HistoryScreen(onBack: () -> Unit) {
    BackHandler(onBack = onBack)
    val items by Bus.history.collectAsState()
    Column(Modifier.fillMaxSize()) {
        TopBar("History", onBack) {
            IconTap(onClick = {
                Graph.store.clearHistory()
                Bus.refresh()
            }) {
                Icon(Icons.Default.Delete, contentDescription = "Clear", tint = C.Muted)
            }
        }
        if (items.isEmpty()) {
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                Text("No vibrations yet", color = C.Muted, fontSize = 15.sp)
            }
        } else {
            LazyColumn(
                contentPadding = PaddingValues(horizontal = 20.dp, vertical = 8.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                items(items, key = { it.id + it.time }) { h -> HistoryRow(h) }
            }
        }
    }
}

@Composable
fun HistoryRow(h: HistoryItem) {
    val shape = RoundedCornerShape(18.dp)
    Row(
        Modifier
            .fillMaxWidth()
            .clip(shape)
            .background(C.Card)
            .border(1.dp, C.Stroke, shape)
            .padding(14.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Box(
            Modifier
                .size(40.dp)
                .clip(RoundedCornerShape(14.dp))
                .background(C.Surface),
            contentAlignment = Alignment.Center
        ) {
            Text(
                if (h.outgoing) "↑" else "↓",
                color = if (h.outgoing) C.Purple else C.Green,
                fontSize = 20.sp,
                fontWeight = FontWeight.Bold
            )
        }
        Spacer(Modifier.width(14.dp))
        Column(Modifier.weight(1f)) {
            Text(
                if (h.outgoing) "Sent" else "Received",
                color = C.Text,
                fontSize = 15.sp,
                fontWeight = FontWeight.Medium
            )
            Text(
                "${Patterns.label(h.pattern)} - ${h.durationMs} ms",
                color = C.Muted,
                fontSize = 12.sp
            )
        }
        Column(horizontalAlignment = Alignment.End) {
            Text(fmtTime(h.time), color = C.Muted, fontSize = 12.sp)
            if (h.outgoing) {
                Text(
                    if (h.delivered) "Delivered" else "Sent",
                    color = if (h.delivered) C.Green else C.Muted,
                    fontSize = 11.sp
                )
            }
        }
    }
}
