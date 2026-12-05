package com.zer0.arduinosim.ui.components

import android.graphics.Paint
import android.graphics.Typeface
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.gestures.detectTransformGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.GridOn
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Slider
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.zer0.arduinosim.model.BoardDefinition
import com.zer0.arduinosim.model.ComponentDefinition
import com.zer0.arduinosim.model.ComponentRuntimeState
import com.zer0.arduinosim.model.LanguageCode
import com.zer0.arduinosim.model.PlacedComponent
import com.zer0.arduinosim.model.SaveLocation
import com.zer0.arduinosim.model.TranslationDictionary
import com.zer0.arduinosim.model.WireConnection
import com.zer0.arduinosim.sim.BoardPinElectricalState
import com.zer0.arduinosim.sim.BreadboardLayout
import com.zer0.arduinosim.sim.NetlistResult
import com.zer0.arduinosim.sim.PinModeType
import com.zer0.arduinosim.ui.theme.LocalIdeColors
import com.zer0.arduinosim.ui.theme.MonoFamily
import kotlin.math.cos
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sin

private data class Vec3(val x: Float, val y: Float, val z: Float)

@Composable
fun Simulator3DCanvas(
    board: BoardDefinition,
    definitions: List<ComponentDefinition>,
    components: List<PlacedComponent>,
    wires: List<WireConnection>,
    pinStates: Map<String, BoardPinElectricalState>,
    netlist: NetlistResult,
    simRunning: Boolean,
    simPaused: Boolean,
    simSpeed: Float,
    simTimeMs: Double,
    lang: LanguageCode,
    currentSaveLocation: SaveLocation,
    t: TranslationDictionary,
    onSwitchTo2D: () -> Unit,
    onRunOrPause: () -> Unit,
    onStop: () -> Unit,
    onStep: () -> Unit,
    onReset: () -> Unit,
    onSetSpeed: (Float) -> Unit,
    onDuplicateSimulator: () -> Unit,
    onDeleteSimulator: () -> Unit,
    onSaveToApk: () -> Unit,
    onSaveToStorageFolder: () -> Unit,
    onOpenMainMenu: () -> Unit,
    onUpdateRuntime: (String, (ComponentRuntimeState) -> ComponentRuntimeState) -> Unit,
    modifier: Modifier = Modifier
) {
    val ideColors = LocalIdeColors.current
    var yawDeg by remember { mutableFloatStateOf(-26f) }
    var pitchDeg by remember { mutableFloatStateOf(42f) }
    var zoom by remember { mutableFloatStateOf(1f) }
    var focusMode by remember { androidx.compose.runtime.mutableStateOf("iso") }

    val boardPins = remember(board) { BreadboardLayout.getBoardPins(board) }

    fun resolveRefPos3D(ref: String): Offset? {
        return when {
            ref.startsWith("board:") -> boardPins.find { it.ref == ref }?.let { Offset(it.x, it.y) }
            ref.startsWith("bb:") -> BreadboardLayout.getHoleByRef(ref)?.let { Offset(it.x, it.y) }
            else -> {
                val parts = ref.split(":", limit = 2)
                if (parts.size != 2) return null
                val c = components.find { it.instanceId == parts[0] } ?: return null
                val def = definitions.find { it.id == c.defId } ?: return null
                val (px, py) = BreadboardLayout.getRotatedComponentPinPos(c, def, parts[1])
                Offset(px, py)
            }
        }
    }

    val interactiveInputs = remember(components, definitions) {
        components.filter { c ->
            val model = definitions.find { it.id == c.defId }?.model
            model in setOf("pushbutton", "toggleswitch", "potentiometer", "ldr", "ultrasonic", "pir", "rfid_rc522")
        }
    }

    Column(modifier = modifier.fillMaxSize().background(ideColors.canvasBench)) {
        // 3D Camera Preset Strip + 2D Toggle + Pinned Top-Right Three-Dots Menu
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(ideColors.headerSurface)
                .padding(start = 8.dp, end = 4.dp, top = 5.dp, bottom = 5.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Row(
                modifier = Modifier
                    .weight(1f)
                    .horizontalScroll(rememberScrollState()),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                listOf(
                    "iso" to Pair(-26f, 42f),
                    "top" to Pair(0f, 86f),
                    "side" to Pair(-58f, 22f),
                    "board" to Pair(-18f, 48f)
                ).forEach { (id, angles) ->
                    FilterChip(
                        selected = focusMode == id,
                        onClick = {
                            focusMode = id
                            yawDeg = angles.first
                            pitchDeg = angles.second
                            zoom = if (id == "board") 1.45f else 1f
                        },
                        label = { Text(id.uppercase(), fontFamily = MonoFamily, fontSize = 11.sp) }
                    )
                }

                Spacer(Modifier.width(4.dp))

                OutlinedButton(
                    onClick = onSwitchTo2D,
                    modifier = Modifier.testTag("sim_switch_2d_button")
                ) {
                    Icon(Icons.Filled.GridOn, contentDescription = "2D", modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(4.dp))
                    Text("2D Breadboard", fontSize = 11.5.sp, fontFamily = MonoFamily)
                }
            }

            SimulatorMoreMenuButton(
                lang = lang,
                currentSaveLocation = currentSaveLocation,
                onSaveToApk = onSaveToApk,
                onSaveToStorageFolder = onSaveToStorageFolder,
                onDuplicateSimulator = onDuplicateSimulator,
                onDeleteSimulator = onDeleteSimulator,
                onOpenMainMenu = onOpenMainMenu
            )
        }

        if (netlist.shortCircuitDetected) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(ideColors.danger.copy(alpha = 0.2f))
                    .padding(horizontal = 10.dp, vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                Icon(Icons.Filled.Warning, contentDescription = null, tint = ideColors.danger, modifier = Modifier.size(15.dp))
                Text(t.shortCircuitWarning, color = ideColors.danger, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
            }
        }

        // Interactive 3D Projected Workbench
        Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
            Canvas(
                modifier = Modifier
                    .fillMaxSize()
                    .pointerInput(Unit) {
                        detectTransformGestures { _, _, gZoom, _ ->
                            zoom = (zoom * gZoom).coerceIn(0.65f, 2.4f)
                        }
                    }
                    .pointerInput(Unit) {
                        detectDragGestures { change, drag ->
                            change.consume()
                            yawDeg = (yawDeg + drag.x * 0.35f).coerceIn(-85f, 85f)
                            pitchDeg = (pitchDeg + drag.y * 0.35f).coerceIn(14f, 88f)
                        }
                    }
                    .testTag("simulator_3d_canvas")
            ) {
                val centerX = size.width / 2f
                val centerY = size.height / 2f
                val baseScale = min(size.width / 820f, size.height / 580f) * zoom * 1.05f
                val worldPivotX = 400f
                val worldPivotY = 415f

                val yawRad = Math.toRadians(yawDeg.toDouble())
                val pitchRad = Math.toRadians(pitchDeg.toDouble())
                val cosY = cos(yawRad).toFloat()
                val sinY = sin(yawRad).toFloat()
                val cosP = cos(pitchRad).toFloat()
                val sinP = sin(pitchRad).toFloat()

                fun project(wx: Float, wy: Float, wz: Float): Offset {
                    val dx = wx - worldPivotX
                    val dy = wy - worldPivotY
                    // Rotate around vertical Z-axis (yaw) then tilt (pitch)
                    val rx = dx * cosY - dy * sinY
                    val ry = dx * sinY + dy * cosY
                    val screenY = ry * sinP - wz * cosP
                    val perspective = 1f / (1f + (ry * cosP) / 1400f)
                    return Offset(
                        centerX + rx * baseScale * perspective,
                        centerY + screenY * baseScale * perspective
                    )
                }

                fun drawBox3D(
                    x: Float,
                    y: Float,
                    w: Float,
                    h: Float,
                    zBottom: Float,
                    zTop: Float,
                    topColor: Color,
                    sideColor: Color,
                    strokeColor: Color = Color(0xFF0F172A)
                ) {
                    val t1 = project(x, y, zTop)
                    val t2 = project(x + w, y, zTop)
                    val t3 = project(x + w, y + h, zTop)
                    val t4 = project(x, y + h, zTop)

                    val b2 = project(x + w, y, zBottom)
                    val b3 = project(x + w, y + h, zBottom)
                    val b4 = project(x, y + h, zBottom)
                    val b1 = project(x, y, zBottom)

                    // Front edge face
                    val frontFace = Path().apply {
                        moveTo(t4.x, t4.y)
                        lineTo(t3.x, t3.y)
                        lineTo(b3.x, b3.y)
                        lineTo(b4.x, b4.y)
                        close()
                    }
                    drawPath(frontFace, sideColor)

                    // Right or Left side face depending on yaw
                    val sideFace = if (yawDeg >= 0f) {
                        Path().apply {
                            moveTo(t1.x, t1.y)
                            lineTo(t4.x, t4.y)
                            lineTo(b4.x, b4.y)
                            lineTo(b1.x, b1.y)
                            close()
                        }
                    } else {
                        Path().apply {
                            moveTo(t2.x, t2.y)
                            lineTo(t3.x, t3.y)
                            lineTo(b3.x, b3.y)
                            lineTo(b2.x, b2.y)
                            close()
                        }
                    }
                    drawPath(sideFace, sideColor.copy(alpha = 0.85f))

                    // Top face
                    val topFace = Path().apply {
                        moveTo(t1.x, t1.y)
                        lineTo(t2.x, t2.y)
                        lineTo(t3.x, t3.y)
                        lineTo(t4.x, t4.y)
                        close()
                    }
                    drawPath(topFace, topColor)
                    drawPath(topFace, strokeColor, style = Stroke(1.2f))
                }

                // Bench subtle floor grid
                for (gx in 0..800 step 80) {
                    drawLine(
                        Color.White.copy(alpha = 0.05f),
                        project(gx.toFloat(), 140f, 0f),
                        project(gx.toFloat(), 660f, 0f),
                        1f
                    )
                }
                for (gy in 140..660 step 80) {
                    drawLine(
                        Color.White.copy(alpha = 0.05f),
                        project(0f, gy.toFloat(), 0f),
                        project(800f, gy.toFloat(), 0f),
                        1f
                    )
                }

                // 3D Breadboard Slab
                drawBox3D(
                    x = BreadboardLayout.BB_ORIGIN_X,
                    y = BreadboardLayout.BB_ORIGIN_Y,
                    w = BreadboardLayout.BB_WIDTH,
                    h = BreadboardLayout.BB_HEIGHT,
                    zBottom = 0f,
                    zTop = 16f,
                    topColor = Color(0xFFF1F5F9),
                    sideColor = Color(0xFF94A3B8)
                )
                // Power rail indicators on top z=16
                drawLine(Color(0xFFEF4444), project(BreadboardLayout.BB_ORIGIN_X + 12f, BreadboardLayout.BB_ORIGIN_Y + 10f, 16.5f), project(BreadboardLayout.BB_ORIGIN_X + BreadboardLayout.BB_WIDTH - 12f, BreadboardLayout.BB_ORIGIN_Y + 10f, 16.5f), 2f)
                drawLine(Color(0xFF2563EB), project(BreadboardLayout.BB_ORIGIN_X + 12f, BreadboardLayout.BB_ORIGIN_Y + 35f, 16.5f), project(BreadboardLayout.BB_ORIGIN_X + BreadboardLayout.BB_WIDTH - 12f, BreadboardLayout.BB_ORIGIN_Y + 35f, 16.5f), 2f)
                drawLine(Color(0xFFEF4444), project(BreadboardLayout.BB_ORIGIN_X + 12f, BreadboardLayout.BB_ORIGIN_Y + 229f, 16.5f), project(BreadboardLayout.BB_ORIGIN_X + BreadboardLayout.BB_WIDTH - 12f, BreadboardLayout.BB_ORIGIN_Y + 229f, 16.5f), 2f)
                drawLine(Color(0xFF2563EB), project(BreadboardLayout.BB_ORIGIN_X + 12f, BreadboardLayout.BB_ORIGIN_Y + 255f, 16.5f), project(BreadboardLayout.BB_ORIGIN_X + BreadboardLayout.BB_WIDTH - 12f, BreadboardLayout.BB_ORIGIN_Y + 255f, 16.5f), 2f)

                // Draw Breadboard Holes (sample dots on z=16.2)
                for (hole in BreadboardLayout.BREADBOARD_HOLES) {
                    val hp = project(hole.x, hole.y, 16.2f)
                    drawCircle(Color(0xFF1E293B), radius = 1.8f * zoom, center = hp)
                }

                // 3D MCU Board
                val pcb = parseHexColor(board.pcbColor, Color(0xFF0F766E))
                drawBox3D(
                    x = BreadboardLayout.BOARD_X,
                    y = BreadboardLayout.BOARD_Y,
                    w = BreadboardLayout.BOARD_W,
                    h = BreadboardLayout.BOARD_H,
                    zBottom = 2f,
                    zTop = 9f,
                    topColor = pcb,
                    sideColor = pcb.copy(alpha = 0.7f)
                )
                // USB Metallic Block
                drawBox3D(
                    x = BreadboardLayout.BOARD_X - 10f,
                    y = BreadboardLayout.BOARD_Y + 48f,
                    w = 22f,
                    h = 40f,
                    zBottom = 9f,
                    zTop = 26f,
                    topColor = Color(0xFFE2E8F0),
                    sideColor = Color(0xFF64748B)
                )
                // MCU Package / RF Shield
                drawBox3D(
                    x = BreadboardLayout.BOARD_X + 58f,
                    y = BreadboardLayout.BOARD_Y + 48f,
                    w = 82f,
                    h = 48f,
                    zBottom = 9f,
                    zTop = if (board.hasRfShield) 19f else 15f,
                    topColor = if (board.hasRfShield) Color(0xFFCBD5E1) else Color(0xFF0F172A),
                    sideColor = Color(0xFF334155)
                )
                val boardTextPt = project(BreadboardLayout.BOARD_X + 99f, BreadboardLayout.BOARD_Y + 74f, if (board.hasRfShield) 20f else 16f)
                drawContext.canvas.nativeCanvas.drawText(
                    board.name.take(14),
                    boardTextPt.x,
                    boardTextPt.y,
                    Paint(Paint.ANTI_ALIAS_FLAG).apply {
                        color = if (board.hasRfShield) 0xFF0F172A.toInt() else 0xFFE2E8F0.toInt()
                        textSize = 10f * zoom
                        textAlign = Paint.Align.CENTER
                        typeface = Typeface.create(Typeface.MONOSPACE, Typeface.BOLD)
                    }
                )

                // Onboard ON & Built-in LEDs
                drawCircle(Color(0xFF22C55E), radius = 3.5f * zoom, center = project(BreadboardLayout.BOARD_X + 165f, BreadboardLayout.BOARD_Y + 58f, 11f))
                val bSt = pinStates[board.ledBuiltin]
                val bLit = bSt?.mode == PinModeType.OUTPUT && (bSt.digitalOut == 1 || bSt.pwmDuty > 0.1)
                val bLedCenter = project(BreadboardLayout.BOARD_X + 165f, BreadboardLayout.BOARD_Y + 78f, 11f)
                if (bLit) drawCircle(Color(0xFFFACC15).copy(alpha = 0.45f), radius = 11f * zoom, center = bLedCenter)
                drawCircle(if (bLit) Color(0xFFFACC15) else Color(0xFF475569), radius = 4.2f * zoom, center = bLedCenter)

                // Pin headers on board
                boardPins.forEach { p ->
                    val st = pinStates[p.pinName]
                    val high = st?.mode == PinModeType.OUTPUT && st.digitalOut == 1
                    drawCircle(
                        color = if (high) Color(0xFF2DD4BF) else Color(0xFF1E293B),
                        radius = 3f * zoom,
                        center = project(p.x, p.y, 13f)
                    )
                }

                // 3D Components
                for (comp in components) {
                    val def = definitions.find { it.id == comp.defId } ?: continue
                    val rt = comp.runtimeState
                    when (def.model) {
                        "led" -> {
                            val col = parseHexColor(comp.params.color ?: def.params.color, Color(0xFFEF4444))
                            val b = rt.brightness.toFloat().coerceIn(0f, 1f)
                            val cPt = project(comp.x + def.width / 2f, comp.y + def.height / 2f, 34f)
                            if (b > 0.05f) {
                                drawCircle(col.copy(alpha = b * 0.5f), 20f * zoom, cPt)
                            }
                            drawCircle(col.copy(alpha = 0.35f + b * 0.65f), 9f * zoom, cPt)
                            drawLine(Color(0xFF94A3B8), project(comp.x + 14f, comp.y + 42f, 16f), project(comp.x + 14f, comp.y + 42f, 28f), 2.5f)
                            drawLine(Color(0xFF94A3B8), project(comp.x + 30f, comp.y + 42f, 16f), project(comp.x + 30f, comp.y + 42f, 28f), 2.5f)
                        }
                        "servo" -> {
                            drawBox3D(comp.x + 6f, comp.y + 14f, 72f, 42f, 18f, 44f, Color(0xFF2563EB), Color(0xFF1D4ED8))
                            val pivot = project(comp.x + 26f, comp.y + 32f, 49f)
                            val ang = Math.toRadians((rt.angleDeg - 90.0))
                            val tip = project(comp.x + 26f + (cos(ang) * 24f).toFloat(), comp.y + 32f + (sin(ang) * 24f).toFloat(), 50f)
                            drawLine(Color.White, pivot, tip, 5.5f * zoom, cap = StrokeCap.Round)
                            drawCircle(Color(0xFF0F172A), 3.5f * zoom, pivot)
                        }
                        "lcd_i2c", "lcd_parallel" -> {
                            drawBox3D(comp.x + 4f, comp.y + 4f, def.width - 8f, def.height - 14f, 18f, 36f, Color(0xFF0F172A), Color(0xFF334155))
                            drawBox3D(
                                comp.x + 12f,
                                comp.y + 12f,
                                def.width - 24f,
                                def.height - 30f,
                                36f,
                                37f,
                                if (rt.lcdBacklight) Color(0xFF65A30D) else Color(0xFF1E293B),
                                Color(0xFF365314)
                            )
                            val pt = project(comp.x + 18f, comp.y + 26f, 38f)
                            val nc = drawContext.canvas.nativeCanvas
                            val p = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                                color = 0xFF0F172A.toInt()
                                textSize = 8f * zoom
                                typeface = Typeface.create(Typeface.MONOSPACE, Typeface.BOLD)
                            }
                            nc.drawText(rt.lcdLines.getOrElse(0) { "" }.take(16), pt.x, pt.y, p)
                            val pt2 = project(comp.x + 18f, comp.y + 42f, 38f)
                            nc.drawText(rt.lcdLines.getOrElse(1) { "" }.take(16), pt2.x, pt2.y, p)
                        }
                        else -> {
                            val topC = when (def.model) {
                                "resistor" -> Color(0xFFFDE68A)
                                "potentiometer", "ultrasonic", "rfid_rc522" -> Color(0xFF2563EB)
                                "dht11", "relay" -> Color(0xFF0EA5E9)
                                "buzzer", "oled_ssd1306", "keypad_4x4" -> Color(0xFF1E293B)
                                "dc_motor", "tft_ili9341" -> Color(0xFFB91C1C)
                                "pir" -> Color(0xFF047857)
                                else -> Color(0xFF475569)
                            }
                            drawBox3D(
                                x = comp.x + 4f,
                                y = comp.y + 4f,
                                w = (def.width - 8f).coerceAtLeast(16f),
                                h = (def.height - 10f).coerceAtLeast(16f),
                                zBottom = 16f,
                                zTop = 34f,
                                topColor = topC,
                                sideColor = topC.copy(alpha = 0.72f)
                            )
                        }
                    }
                }

                // Arched 3D Wires
                for (wire in wires) {
                    val a = resolveRefPos3D(wire.fromRef) ?: continue
                    val b = resolveRefPos3D(wire.toRef) ?: continue
                    val zBaseA = if (wire.fromRef.startsWith("board:")) 13f else 17f
                    val zBaseB = if (wire.toRef.startsWith("board:")) 13f else 17f
                    val archH = 44f
                    val path = Path()
                    val steps = 12
                    for (i in 0..steps) {
                        val u = i / steps.toFloat()
                        val wx = a.x + (b.x - a.x) * u
                        val wy = a.y + (b.y - a.y) * u
                        val wz = (zBaseA + (zBaseB - zBaseA) * u) + archH * (4f * u * (1f - u))
                        val sp = project(wx, wy, wz)
                        if (i == 0) path.moveTo(sp.x, sp.y) else path.lineTo(sp.x, sp.y)
                    }
                    drawPath(
                        path = path,
                        color = parseHexColor(wire.color, Color(0xFFEF4444)),
                        style = Stroke(width = 3.5f * zoom, cap = StrokeCap.Round)
                    )
                }
            }
        }

        // Quick Runtime Interactive Overlay for Inputs (Buttons / Switches / Pots / Sensors)
        if (interactiveInputs.isNotEmpty()) {
            Surface(
                modifier = Modifier.fillMaxWidth(),
                color = ideColors.panelSurface,
                tonalElevation = 2.dp
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState())
                        .padding(horizontal = 10.dp, vertical = 6.dp),
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    interactiveInputs.forEach { comp ->
                        val def = definitions.find { it.id == comp.defId } ?: return@forEach
                        val rt = comp.runtimeState
                        when (def.model) {
                            "pushbutton" -> {
                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                    Text(def.name, fontSize = 11.sp)
                                    Switch(checked = rt.pressed, onCheckedChange = { v -> onUpdateRuntime(comp.instanceId) { it.copy(pressed = v) } })
                                }
                            }
                            "toggleswitch" -> {
                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                    Text(def.name, fontSize = 11.sp)
                                    Switch(checked = rt.toggled, onCheckedChange = { v -> onUpdateRuntime(comp.instanceId) { it.copy(toggled = v) } })
                                }
                            }
                            "potentiometer" -> {
                                Column(Modifier.width(120.dp)) {
                                    Text("${def.name} ${rt.knobPct.roundToInt()}%", fontSize = 10.5.sp)
                                    Slider(value = rt.knobPct.toFloat(), onValueChange = { v -> onUpdateRuntime(comp.instanceId) { it.copy(knobPct = v.toDouble()) } }, valueRange = 0f..100f)
                                }
                            }
                            "ultrasonic" -> {
                                Column(Modifier.width(130.dp)) {
                                    Text("${rt.distanceCm.roundToInt()} cm", fontSize = 10.5.sp)
                                    Slider(value = rt.distanceCm.toFloat(), onValueChange = { v -> onUpdateRuntime(comp.instanceId) { it.copy(distanceCm = v.toDouble()) } }, valueRange = 2f..400f)
                                }
                            }
                            "pir" -> {
                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                    Text("PIR", fontSize = 11.sp)
                                    Switch(checked = rt.motionDetected, onCheckedChange = { v -> onUpdateRuntime(comp.instanceId) { it.copy(motionDetected = v) } })
                                }
                            }
                            "rfid_rc522" -> {
                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                    Text("RFID", fontSize = 11.sp)
                                    Switch(checked = rt.rfidPresent, onCheckedChange = { v -> onUpdateRuntime(comp.instanceId) { it.copy(rfidPresent = v) } })
                                }
                            }
                        }
                    }
                }
            }
        }

        SimulationTransportBar(
            simRunning = simRunning,
            simPaused = simPaused,
            simSpeed = simSpeed,
            simTimeMs = simTimeMs,
            t = t,
            onRunOrPause = onRunOrPause,
            onStop = onStop,
            onStep = onStep,
            onReset = onReset,
            onSetSpeed = onSetSpeed
        )
    }
}
