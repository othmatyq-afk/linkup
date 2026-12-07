package com.vibelink.app

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import kotlin.math.sin

fun fmtTime(ms: Long): String {
    val now = Calendar.getInstance()
    val then = Calendar.getInstance().apply { timeInMillis = ms }
    val sameDay = now.get(Calendar.YEAR) == then.get(Calendar.YEAR) &&
        now.get(Calendar.DAY_OF_YEAR) == then.get(Calendar.DAY_OF_YEAR)
    val f = if (sameDay) "HH:mm" else "d MMM HH:mm"
    return SimpleDateFormat(f, Locale.getDefault()).format(Date(ms))
}

// ---------------------------------------------------------------- basic buttons

@Composable
fun GradientButton(
    text: String,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    onClick: () -> Unit
) {
    // Name kept from v1, but it is a solid accent button now (no gradient).
    Box(
        modifier
            .fillMaxWidth()
            .height(56.dp)
            .graphicsLayer { alpha = if (enabled) 1f else 0.4f }
            .clip(RoundedCornerShape(28.dp))
            .background(C.Accent)
            .clickable(enabled = enabled, onClick = onClick),
        contentAlignment = Alignment.Center
    ) {
        Text(text, color = C.OnAccent, fontSize = 15.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.sp)
    }
}

@Composable
fun OutlineButton(
    text: String,
    modifier: Modifier = Modifier,
    color: Color = C.Muted,
    onClick: () -> Unit
) {
    Box(
        modifier
            .fillMaxWidth()
            .height(52.dp)
            .clip(RoundedCornerShape(26.dp))
            .border(1.dp, C.Stroke, RoundedCornerShape(26.dp))
            .clickable(onClick = onClick),
        contentAlignment = Alignment.Center
    ) {
        Text(text, color = color, fontSize = 14.sp, fontWeight = FontWeight.Medium)
    }
}

@Composable
fun TopBar(title: String, onBack: () -> Unit, trailing: @Composable () -> Unit = {}) {
    Row(
        Modifier
            .fillMaxWidth()
            .padding(horizontal = 12.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Box(
            Modifier
                .size(44.dp)
                .clip(CircleShape)
                .clickable(onClick = onBack),
            contentAlignment = Alignment.Center
        ) {
            Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back", tint = C.Text)
        }
        Text(
            title,
            color = C.Text,
            fontSize = 20.sp,
            fontWeight = FontWeight.SemiBold,
            modifier = Modifier
                .weight(1f)
                .padding(start = 6.dp)
        )
        trailing()
    }
}

// ---------------------------------------------------------------- alive background

/** Two soft colour glows (one per cousin) that slowly breathe. */
@Composable
fun AliveBackground(left: Color, right: Color) {
    val t = rememberInfiniteTransition(label = "bg")
    val a by t.animateFloat(
        0.10f, 0.24f,
        infiniteRepeatable(tween(3200, easing = FastOutSlowInEasing), RepeatMode.Reverse),
        label = "a"
    )
    val b by t.animateFloat(
        0.24f, 0.10f,
        infiniteRepeatable(tween(3800, easing = FastOutSlowInEasing), RepeatMode.Reverse),
        label = "b"
    )
    Canvas(Modifier.fillMaxSize()) {
        drawRect(
            Brush.radialGradient(
                listOf(left.copy(alpha = a), Color.Transparent),
                center = Offset(0f, size.height * 0.30f),
                radius = size.width * 0.95f
            )
        )
        drawRect(
            Brush.radialGradient(
                listOf(right.copy(alpha = b), Color.Transparent),
                center = Offset(size.width, size.height * 0.45f),
                radius = size.width * 0.95f
            )
        )
    }
}

// ---------------------------------------------------------------- phones

/** Animated equalizer bars shown on the phone screen. Dance while the phone is vibrating. */
@Composable
fun EqBars(color: Color, active: Boolean, modifier: Modifier = Modifier) {
    val inf = rememberInfiniteTransition(label = "eq")
    val durations = listOf(380, 520, 300, 460, 340)
    val hs = durations.mapIndexed { i, d ->
        inf.animateFloat(
            0.25f, 1f,
            infiniteRepeatable(tween(d, easing = FastOutSlowInEasing), RepeatMode.Reverse),
            label = "eq$i"
        )
    }
    val k by animateFloatAsState(if (active) 1f else 0f, tween(150), label = "eqk")
    Canvas(modifier.width(64.dp)) {
        val n = 5
        val gap = size.width / (n * 2 - 1)
        for (i in 0 until n) {
            val frac = (0.16f + (hs[i].value - 0.25f) * k).coerceIn(0.1f, 1f)
            val bh = size.height * frac
            drawRoundRect(
                color = color,
                topLeft = Offset(i * 2 * gap, size.height - bh),
                size = Size(gap, bh),
                cornerRadius = CornerRadius(gap / 2, gap / 2)
            )
        }
    }
}

/**
 * Hand-drawn phone. Mehdi = Galaxy A16 (thin bezels), Othmane = Galaxy A06 (thicker chin).
 * Stylised illustration, not a photo.
 */
@Composable
fun PhoneBody(profile: Profile, vibrating: Boolean, modifier: Modifier = Modifier) {
    val accent = profile.color()
    val a16 = profile == Profile.MEHDI
    BoxWithConstraints(modifier) {
        val w = maxWidth
        val bezel = w * (if (a16) 0.045f else 0.055f)
        val chin = w * (if (a16) 0.05f else 0.12f)
        Canvas(Modifier.fillMaxSize()) {
            val r = size.width * 0.17f
            val key = Color(0xFF2A2D34)
            drawRoundRect(key, Offset(size.width - 3f, size.height * 0.26f), Size(6f, size.height * 0.10f), CornerRadius(3f, 3f))
            drawRoundRect(key, Offset(size.width - 3f, size.height * 0.40f), Size(6f, size.height * 0.07f), CornerRadius(3f, 3f))
            drawRoundRect(Color(0xFF1A1C21), cornerRadius = CornerRadius(r, r))
            drawRoundRect(
                accent.copy(alpha = if (vibrating) 1f else 0.55f),
                cornerRadius = CornerRadius(r, r),
                style = Stroke(width = if (vibrating) 5f else 3.5f)
            )
            val b = bezel.toPx()
            val c = chin.toPx()
            drawRoundRect(
                brush = Brush.verticalGradient(
                    listOf(Color(0xFF0A0B0E), accent.copy(alpha = if (vibrating) 0.38f else 0.16f)),
                    startY = b,
                    endY = size.height
                ),
                topLeft = Offset(b, b),
                size = Size(size.width - 2 * b, size.height - b - c),
                cornerRadius = CornerRadius(r - b * 0.6f, r - b * 0.6f)
            )
            drawCircle(Color.Black, radius = size.width * 0.03f, center = Offset(size.width / 2, b + size.width * 0.075f))
        }
        Column(
            Modifier
                .fillMaxSize()
                .padding(top = bezel + w * 0.20f, bottom = chin + w * 0.06f, start = bezel + 6.dp, end = bezel + 6.dp),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            EqBars(accent, vibrating, Modifier.height(38.dp))
            Spacer(Modifier.weight(1f))
            Text(profile.displayName, color = C.Text, fontSize = 17.sp, fontWeight = FontWeight.Bold)
            Text(profile.model, color = accent, fontSize = 11.sp, fontWeight = FontWeight.Medium)
        }
    }
}

/** Phone picture + label. Floats gently, shakes with rings when [shaking]. */
@Composable
fun PhoneView(
    profile: Profile,
    caption: String,
    status: String,
    statusColor: Color,
    shaking: Boolean,
    modifier: Modifier = Modifier
) {
    val accent = profile.color()
    val inf = rememberInfiniteTransition(label = "phone")
    val wob by inf.animateFloat(0f, 1f, infiniteRepeatable(tween(90, easing = LinearEasing)), label = "wob")
    val ring by inf.animateFloat(0f, 1f, infiniteRepeatable(tween(900, easing = LinearEasing)), label = "ring")
    val bob by inf.animateFloat(
        -4f, 4f,
        infiniteRepeatable(tween(2400, easing = FastOutSlowInEasing), RepeatMode.Reverse),
        label = "bob"
    )
    val amp by animateFloatAsState(if (shaking) 1f else 0f, tween(60), label = "amp")

    Column(modifier, horizontalAlignment = Alignment.CenterHorizontally) {
        Box(
            Modifier
                .height(240.dp)
                .aspectRatio(0.5f)
        ) {
            Canvas(Modifier.fillMaxSize()) {
                if (amp > 0.02f) {
                    for (i in 0..2) {
                        val p = (ring + i / 3f) % 1f
                        val grow = p * size.width * 0.45f
                        drawRoundRect(
                            color = accent.copy(alpha = (1f - p) * 0.6f * amp),
                            topLeft = Offset(-grow, -grow),
                            size = Size(size.width + 2 * grow, size.height + 2 * grow),
                            cornerRadius = CornerRadius(size.width * 0.17f + grow, size.width * 0.17f + grow),
                            style = Stroke(width = 3f)
                        )
                    }
                }
            }
            PhoneBody(
                profile = profile,
                vibrating = shaking,
                modifier = Modifier
                    .fillMaxSize()
                    .graphicsLayer {
                        val ph = wob * 6.2831855f
                        translationX = sin(ph) * 7f * density * amp
                        translationY = bob * density + sin(ph * 1.7f + 1f) * 3f * density * amp
                        rotationZ = sin(ph + 1f) * 3.5f * amp
                    }
            )
        }
        Spacer(Modifier.height(10.dp))
        Text(caption, color = C.Text, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(
                Modifier
                    .size(7.dp)
                    .clip(CircleShape)
                    .background(statusColor)
            )
            Spacer(Modifier.width(6.dp))
            Text(status, color = statusColor, fontSize = 12.sp, fontWeight = FontWeight.Medium)
        }
    }
}

/** True while this side's phone picture should shake (pattern playback or hold-to-buzz). */
@Composable
fun rememberShaking(side: Side): Boolean {
    val fx by Bus.fx.collectAsState()
    val hold by (if (side == Side.ME) Bus.holdMe else Bus.holdCousin).collectAsState()
    var active by remember { mutableStateOf(false) }
    LaunchedEffect(fx?.nonce) {
        active = false
        val e = fx
        if (e != null && e.side == side && System.currentTimeMillis() - e.at < 1200) {
            try {
                val t = e.timings
                var i = 0
                while (i < t.size) {
                    delay(t[i])
                    if (i + 1 < t.size) {
                        active = true
                        delay(t[i + 1])
                        active = false
                    }
                    i += 2
                }
            } finally {
                active = false
            }
        }
    }
    return active || hold
}

/** Dashed link between the two phones. A dot flies from sender to receiver on every send. */
@Composable
fun LinkPulse(holdColor: Color?, modifier: Modifier = Modifier) {
    val fx by Bus.fx.collectAsState()
    val prog = remember { Animatable(1f) }
    var dir by remember { mutableStateOf(1) }
    LaunchedEffect(fx?.nonce) {
        val e = fx
        if (e != null && System.currentTimeMillis() - e.at < 1200) {
            dir = if (e.side == Side.COUSIN) 1 else -1
            prog.snapTo(0f)
            prog.animateTo(1f, tween(450, easing = FastOutSlowInEasing))
        }
    }
    val inf = rememberInfiniteTransition(label = "link")
    val phase by inf.animateFloat(0f, 20f, infiniteRepeatable(tween(700, easing = LinearEasing)), label = "phase")
    Canvas(
        modifier
            .width(30.dp)
            .height(24.dp)
    ) {
        val y = size.height / 2
        drawLine(
            color = holdColor ?: C.Stroke,
            start = Offset(0f, y),
            end = Offset(size.width, y),
            strokeWidth = 4f,
            cap = StrokeCap.Round,
            pathEffect = PathEffect.dashPathEffect(floatArrayOf(10f, 10f), if (holdColor != null) phase else 0f)
        )
        if (prog.value < 1f) {
            val x = if (dir == 1) prog.value * size.width else (1f - prog.value) * size.width
            drawCircle(C.Accent, radius = 8f, center = Offset(x, y))
        }
    }
}

// ---------------------------------------------------------------- main buttons

/** Tap = pattern. Never disabled: tap as fast as you like. */
@Composable
fun SendButton(color: Color, pulseKey: Int, onClick: () -> Unit) {
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    val scale by animateFloatAsState(
        targetValue = if (pressed) 0.94f else 1f,
        animationSpec = spring(dampingRatio = 0.5f, stiffness = 600f),
        label = "press"
    )
    val pulse = remember { Animatable(1f) }
    LaunchedEffect(pulseKey) {
        if (pulseKey > 0) {
            pulse.snapTo(0f)
            pulse.animateTo(1f, tween(520, easing = FastOutSlowInEasing))
        }
    }
    val shape = RoundedCornerShape(36.dp)
    Box(
        Modifier
            .fillMaxWidth()
            .height(84.dp),
        contentAlignment = Alignment.Center
    ) {
        Box(
            Modifier
                .fillMaxWidth()
                .height(68.dp)
                .graphicsLayer {
                    val p = pulse.value
                    scaleX = 1f + 0.10f * p
                    scaleY = 1f + 0.30f * p
                    alpha = (1f - p) * 0.8f
                }
                .border(3.dp, color, shape)
        )
        Box(
            Modifier
                .fillMaxWidth()
                .height(68.dp)
                .graphicsLayer {
                    scaleX = scale
                    scaleY = scale
                }
                .clip(shape)
                .background(color)
                .clickable(interactionSource = interaction, indication = null, onClick = onClick),
            contentAlignment = Alignment.Center
        ) {
            Text(
                "SEND VIBRATION",
                color = C.OnAccent,
                fontSize = 16.sp,
                fontWeight = FontWeight.ExtraBold,
                letterSpacing = 2.sp
            )
        }
    }
}

/** Press and hold = your cousin's phone buzzes non-stop until you let go. */
@Composable
fun HoldButton(color: Color, held: Boolean, onHold: (Boolean) -> Unit) {
    val inf = rememberInfiniteTransition(label = "hold")
    val pulse by inf.animateFloat(0f, 1f, infiniteRepeatable(tween(650, easing = LinearEasing)), label = "p")
    val fill by animateFloatAsState(if (held) 1f else 0f, tween(140), label = "fill")
    val shape = RoundedCornerShape(36.dp)
    Box(
        Modifier
            .fillMaxWidth()
            .height(92.dp),
        contentAlignment = Alignment.Center
    ) {
        Box(
            Modifier
                .fillMaxWidth()
                .height(72.dp)
                .graphicsLayer {
                    scaleX = 1f + 0.10f * pulse * fill
                    scaleY = 1f + 0.32f * pulse * fill
                    alpha = (1f - pulse) * 0.7f * fill
                }
                .border(3.dp, color, shape)
        )
        Box(
            Modifier
                .fillMaxWidth()
                .height(72.dp)
                .graphicsLayer {
                    val s = 1f - 0.04f * fill
                    scaleX = s
                    scaleY = s
                }
                .clip(shape)
                .background(color.copy(alpha = 0.10f + 0.90f * fill))
                .border(2.dp, color.copy(alpha = 0.85f), shape)
                .pointerInput(Unit) {
                    detectTapGestures(onPress = {
                        onHold(true)
                        try {
                            tryAwaitRelease()
                        } finally {
                            onHold(false)
                        }
                    })
                },
            contentAlignment = Alignment.Center
        ) {
            Text(
                if (held) "BUZZING..." else "HOLD TO BUZZ",
                color = if (held) C.OnAccent else color,
                fontSize = 16.sp,
                fontWeight = FontWeight.ExtraBold,
                letterSpacing = 2.sp
            )
        }
    }
}

@Composable
fun PatternChips(selected: String, onSelect: (String) -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .horizontalScroll(rememberScrollState()),
        horizontalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        Patterns.all.forEach { id ->
            val sel = id == selected
            val shape = RoundedCornerShape(14.dp)
            Box(
                Modifier
                    .clip(shape)
                    .background(if (sel) C.Accent.copy(alpha = 0.18f) else C.Card)
                    .border(1.dp, if (sel) C.Accent.copy(alpha = 0.8f) else C.Stroke, shape)
                    .clickable { onSelect(id) }
                    .padding(horizontal = 14.dp, vertical = 9.dp)
            ) {
                Text(
                    Patterns.label(id),
                    color = if (sel) C.Text else C.Muted,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.Medium
                )
            }
        }
    }
}
