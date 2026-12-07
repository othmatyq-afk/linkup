package com.vibelink.app

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

/** Palette: near-black base, charcoal cards, purple used sparingly. */
object C {
    val Bg = Color(0xFF0A0A0C)
    val Surface = Color(0xFF131316)
    val Card = Color(0xFF18181C)
    val Stroke = Color(0xFF27272E)
    val Text = Color(0xFFF2F2F5)
    val Muted = Color(0xFF8E8E98)
    val Purple = Color(0xFF8B5CF6)
    val PurpleDeep = Color(0xFF6D4AE0)
    val Green = Color(0xFF34D399)
    val Amber = Color(0xFFFBBF24)
    val Red = Color(0xFFF87171)
}

@Composable
fun VibeTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = darkColorScheme(
            primary = C.Purple,
            background = C.Bg,
            surface = C.Surface,
            onSurface = C.Text,
            onBackground = C.Text
        ),
        content = content
    )
}
