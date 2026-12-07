package com.vibelink.app

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.Color

/** Each cousin has a colour: Mehdi = cyan, Othmane = orange. The UI accent is YOUR colour. */
fun Profile.color(): Color =
    if (this == Profile.MEHDI) Color(0xFF2DD4FF) else Color(0xFFFF9F43)

object C {
    val Bg = Color(0xFF07080A)
    val Surface = Color(0xFF101216)
    val Card = Color(0xFF15171B)
    val Stroke = Color(0xFF24272E)
    val Text = Color(0xFFF4F5F7)
    val Muted = Color(0xFF8B909A)
    val OnAccent = Color(0xFF05060A)
    val Green = Color(0xFF34D399)
    val Amber = Color(0xFFFBBF24)
    val Red = Color(0xFFF87171)

    private var accentState by mutableStateOf(Color(0xFF2DD4FF))
    val Accent: Color get() = accentState

    fun setProfile(p: Profile?) {
        accentState = p?.color() ?: Color(0xFF2DD4FF)
    }
}

@Composable
fun VibeTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = darkColorScheme(
            primary = C.Accent,
            background = C.Bg,
            surface = C.Surface,
            onSurface = C.Text,
            onBackground = C.Text
        ),
        content = content
    )
}
