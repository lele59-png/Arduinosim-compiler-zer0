package com.zer0.arduinosim.ui.theme

import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp

@Immutable
data class IdeSemanticColors(
    val isDark: Boolean,
    val appBackground: Color,
    val panelSurface: Color,
    val headerSurface: Color,
    val editorBackground: Color,
    val gutterBackground: Color,
    val borderSubtle: Color,
    val syntaxKeyword: Color,
    val syntaxType: Color,
    val syntaxApi: Color,
    val syntaxFunction: Color,
    val syntaxPreproc: Color,
    val syntaxString: Color,
    val syntaxNumber: Color,
    val syntaxConstant: Color,
    val syntaxOperator: Color,
    val syntaxPunctuation: Color,
    val syntaxComment: Color,
    val canvasBench: Color,
    val positive: Color,
    val warning: Color,
    val danger: Color,
    val info: Color
)

private val DarkIdeSemantics = IdeSemanticColors(
    isDark = true,
    appBackground = Slate950,
    panelSurface = Slate900,
    headerSurface = Slate950,
    editorBackground = Slate900,
    gutterBackground = Color(0xFF090F1E),
    borderSubtle = Slate800,
    syntaxKeyword = Purple400,
    syntaxType = Sky400,
    syntaxApi = Teal300,
    syntaxFunction = Blue400,
    syntaxPreproc = Fuchsia400,
    syntaxString = Emerald400,
    syntaxNumber = Orange300,
    syntaxConstant = Amber300,
    syntaxOperator = Teal200,
    syntaxPunctuation = Slate400,
    syntaxComment = CommentSlateDark,
    canvasBench = Color(0xFF060B18),
    positive = Emerald400,
    warning = Amber500,
    danger = Rose400,
    info = Sky400
)

private val LightIdeSemantics = IdeSemanticColors(
    isDark = false,
    appBackground = Slate50,
    panelSurface = PureWhite,
    headerSurface = Slate100,
    editorBackground = PureWhite,
    gutterBackground = Slate50,
    borderSubtle = Slate200,
    syntaxKeyword = Purple600,
    syntaxType = Sky600,
    syntaxApi = Teal700,
    syntaxFunction = Blue600,
    syntaxPreproc = Fuchsia600,
    syntaxString = Emerald600,
    syntaxNumber = Orange600,
    syntaxConstant = Amber600,
    syntaxOperator = Teal600,
    syntaxPunctuation = Slate600,
    syntaxComment = Slate500,
    canvasBench = Color(0xFFEFF4F9),
    positive = Emerald600,
    warning = Amber600,
    danger = Rose600,
    info = Sky600
)

val LocalIdeColors = staticCompositionLocalOf { DarkIdeSemantics }

private val DarkColorScheme = darkColorScheme(
    primary = Teal500,
    onPrimary = PureWhite,
    primaryContainer = Color(0xFF134E4A),
    onPrimaryContainer = Teal200,
    secondary = Sky500,
    onSecondary = PureWhite,
    secondaryContainer = Color(0xFF0C4A6E),
    onSecondaryContainer = Color(0xFFBAE6FD),
    tertiary = Amber500,
    background = Slate950,
    onBackground = Slate100,
    surface = Slate900,
    onSurface = Slate100,
    surfaceVariant = Slate800,
    onSurfaceVariant = Slate300,
    outline = Slate700,
    outlineVariant = Slate800,
    error = Rose500,
    onError = PureWhite
)

private val LightColorScheme = lightColorScheme(
    primary = Teal600,
    onPrimary = PureWhite,
    primaryContainer = Color(0xFFCCFBF1),
    onPrimaryContainer = Color(0xFF134E4A),
    secondary = Sky600,
    onSecondary = PureWhite,
    secondaryContainer = Color(0xFFE0F2FE),
    onSecondaryContainer = Color(0xFF0C4A6E),
    tertiary = Amber600,
    background = Slate50,
    onBackground = Slate900,
    surface = PureWhite,
    onSurface = Slate900,
    surfaceVariant = Slate100,
    onSurfaceVariant = Slate600,
    outline = Slate200,
    outlineVariant = Slate200,
    error = Rose600,
    onError = PureWhite
)

private val IdeShapes = Shapes(
    extraSmall = RoundedCornerShape(4.dp),
    small = RoundedCornerShape(6.dp),
    medium = RoundedCornerShape(10.dp),
    large = RoundedCornerShape(14.dp),
    extraLarge = RoundedCornerShape(20.dp)
)

@Composable
fun ArduinoSimTheme(
    darkTheme: Boolean = true,
    content: @Composable () -> Unit
) {
    val colorScheme = if (darkTheme) DarkColorScheme else LightColorScheme
    val ideColors = if (darkTheme) DarkIdeSemantics else LightIdeSemantics

    CompositionLocalProvider(LocalIdeColors provides ideColors) {
        MaterialTheme(
            colorScheme = colorScheme,
            typography = ArduinoSimTypography,
            shapes = IdeShapes,
            content = content
        )
    }
}
