package com.zer0.arduinosim.ui.components

import android.graphics.Paint
import android.graphics.Typeface
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.nativeCanvas
import com.zer0.arduinosim.model.BoardDefinition
import com.zer0.arduinosim.model.ComponentDefinition
import com.zer0.arduinosim.model.PlacedComponent
import com.zer0.arduinosim.sim.BoardPinElectricalState
import com.zer0.arduinosim.sim.BreadboardLayout
import com.zer0.arduinosim.sim.NetlistResult
import kotlin.math.roundToInt

fun parseHexColor(raw: String?, fallback: Color = Color(0xFF0F766E)): Color {
    if (raw.isNullOrBlank()) return fallback
    val s = raw.trim()
    return try {
        if (s.startsWith("#")) {
            val hex = s.substring(1)
            val full = when (hex.length) {
                3 -> hex.map { "$it$it" }.joinToString("")
                6 -> hex
                8 -> hex
                else -> return fallback
            }
            Color(android.graphics.Color.parseColor("#$full"))
        } else {
            fallback
        }
    } catch (_: Exception) {
        fallback
    }
}

private fun makePaint(
    argb: Int,
    textSize: Float,
    align: Paint.Align = Paint.Align.CENTER,
    bold: Boolean = false
): Paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    color = argb
    this.textSize = textSize
    textAlign = align
    typeface = if (bold) Typeface.create(Typeface.MONOSPACE, Typeface.BOLD) else Typeface.MONOSPACE
}

fun DrawScope.drawBreadboardSurface(
    selectedWireStart: String?,
    netlist: NetlistResult,
    isDark: Boolean
) {
    val bx = BreadboardLayout.BB_ORIGIN_X
    val by = BreadboardLayout.BB_ORIGIN_Y
    val bw = BreadboardLayout.BB_WIDTH
    val bh = BreadboardLayout.BB_HEIGHT

    // Shadow & plastic body
    drawRoundRect(
        color = Color.Black.copy(alpha = 0.25f),
        topLeft = Offset(bx + 4f, by + 5f),
        size = Size(bw, bh),
        cornerRadius = CornerRadius(12f, 12f)
    )
    drawRoundRect(
        color = if (isDark) Color(0xFFF1F5F9) else Color(0xFFFFFFFF),
        topLeft = Offset(bx, by),
        size = Size(bw, bh),
        cornerRadius = CornerRadius(12f, 12f)
    )
    drawRoundRect(
        color = Color(0xFF94A3B8),
        topLeft = Offset(bx, by),
        size = Size(bw, bh),
        cornerRadius = CornerRadius(12f, 12f),
        style = Stroke(width = 1.6f)
    )

    // Power rail lines (+ red, - blue)
    drawLine(Color(0xFFEF4444), Offset(bx + 12f, by + 10f), Offset(bx + bw - 12f, by + 10f), 1.6f)
    drawLine(Color(0xFF2563EB), Offset(bx + 12f, by + 35f), Offset(bx + bw - 12f, by + 35f), 1.6f)
    drawLine(Color(0xFFEF4444), Offset(bx + 12f, by + 229f), Offset(bx + bw - 12f, by + 229f), 1.6f)
    drawLine(Color(0xFF2563EB), Offset(bx + 12f, by + 255f), Offset(bx + bw - 12f, by + 255f), 1.6f)

    // Center ravine
    drawRect(
        color = Color(0xFFE2E8F0),
        topLeft = Offset(bx + 8f, by + 126f),
        size = Size(bw - 16f, 12f)
    )

    // Column numbers & row labels
    val colPaint = makePaint(0xFF64748B.toInt(), 7f)
    val nc = drawContext.canvas.nativeCanvas
    for (c in 1..BreadboardLayout.BB_COLS) {
        if (c == 1 || c % 5 == 0) {
            val cx = bx + 16f + (c - 1) * BreadboardLayout.BB_PITCH
            nc.drawText(c.toString(), cx, by + 46f, colPaint)
        }
    }

    val activeNetId = selectedWireStart?.let { netlist.refToNetId[it] }

    for (hole in BreadboardLayout.BREADBOARD_HOLES) {
        val isSel = selectedWireStart == hole.ref
        val holeNet = netlist.refToNetId[hole.ref]
        val isSameNet = activeNetId != null && activeNetId == holeNet
        val netVoltage = holeNet?.let { netlist.nets[it]?.voltage }

        val fill = when {
            isSel -> Color(0xFFFACC15)
            isSameNet -> Color(0xFF2DD4BF)
            netVoltage != null && netVoltage > 3.0 -> Color(0xFFFCA5A5)
            else -> Color(0xFF1E293B)
        }
        val r = if (isSel || isSameNet) 4.2f else 3.1f
        drawCircle(color = fill, radius = r, center = Offset(hole.x, hole.y))
        if (isSel) {
            drawCircle(
                color = Color(0xFF0F172A),
                radius = 5.5f,
                center = Offset(hole.x, hole.y),
                style = Stroke(1.3f)
            )
        }
    }
}

fun DrawScope.drawMcuBoard(
    board: BoardDefinition,
    pinStates: Map<String, BoardPinElectricalState>,
    selectedWireStart: String?
) {
    val bx = BreadboardLayout.BOARD_X
    val by = BreadboardLayout.BOARD_Y
    val bw = BreadboardLayout.BOARD_W
    val bh = BreadboardLayout.BOARD_H
    val pcbColor = parseHexColor(board.pcbColor, Color(0xFF0F766E))

    // Board shadow & PCB body
    drawRoundRect(
        color = Color.Black.copy(alpha = 0.28f),
        topLeft = Offset(bx + 4f, by + 5f),
        size = Size(bw, bh),
        cornerRadius = CornerRadius(9f, 9f)
    )
    drawRoundRect(
        color = pcbColor,
        topLeft = Offset(bx, by),
        size = Size(bw, bh),
        cornerRadius = CornerRadius(9f, 9f)
    )
    drawRoundRect(
        color = Color(0xFF0F172A),
        topLeft = Offset(bx, by),
        size = Size(bw, bh),
        cornerRadius = CornerRadius(9f, 9f),
        style = Stroke(2f)
    )

    // USB connector
    drawRoundRect(
        color = Color(0xFFCBD5E1),
        topLeft = Offset(bx - 10f, by + 48f),
        size = Size(22f, 40f),
        cornerRadius = CornerRadius(3f, 3f)
    )
    drawRoundRect(
        color = Color(0xFF475569),
        topLeft = Offset(bx - 10f, by + 48f),
        size = Size(22f, 40f),
        cornerRadius = CornerRadius(3f, 3f),
        style = Stroke(1.4f)
    )

    // MCU / RF Shield chip
    drawRoundRect(
        color = if (board.hasRfShield) Color(0xFF94A3B8) else Color(0xFF0F172A),
        topLeft = Offset(bx + 56f, by + 48f),
        size = Size(86f, 48f),
        cornerRadius = CornerRadius(4f, 4f)
    )
    drawRoundRect(
        color = Color(0xFF334155),
        topLeft = Offset(bx + 56f, by + 48f),
        size = Size(86f, 48f),
        cornerRadius = CornerRadius(4f, 4f),
        style = Stroke(1.2f)
    )

    val nc = drawContext.canvas.nativeCanvas
    val titlePaint = makePaint(
        if (board.hasRfShield) 0xFF0F172A.toInt() else 0xFFE2E8F0.toInt(),
        8.5f,
        bold = true
    )
    val subPaint = makePaint(
        if (board.hasRfShield) 0xFF1E293B.toInt() else 0xFF94A3B8.toInt(),
        6.8f
    )
    nc.drawText(board.name.take(15), bx + 99f, by + 69f, titlePaint)
    nc.drawText("${board.mcu.take(10)} · ${board.voltage}V", bx + 99f, by + 83f, subPaint)

    // Power LED & Built-in LED
    drawCircle(Color(0xFF22C55E), radius = 4f, center = Offset(bx + 165f, by + 58f))
    val ledPaint = makePaint(0xFFE2E8F0.toInt(), 6.8f, Paint.Align.LEFT)
    nc.drawText("ON", bx + 173f, by + 60.5f, ledPaint)

    val builtinKey = board.ledBuiltin
    val builtinState = pinStates[builtinKey]
    val builtinLit = builtinState?.mode == com.zer0.arduinosim.sim.PinModeType.OUTPUT &&
        (builtinState.digitalOut == 1 || builtinState.pwmDuty > 0.1)

    if (builtinLit) {
        drawCircle(Color(0xFFFACC15).copy(alpha = 0.35f), radius = 10f, center = Offset(bx + 165f, by + 78f))
    }
    drawCircle(
        color = if (builtinLit) Color(0xFFFACC15) else Color(0xFF475569),
        radius = 4.5f,
        center = Offset(bx + 165f, by + 78f)
    )
    nc.drawText("L($builtinKey)", bx + 173f, by + 80.5f, ledPaint)

    // Section guides
    drawLine(Color(0xFF38BDF8).copy(alpha = 0.45f), Offset(bx + 18f, by + 33f), Offset(bx + bw - 10f, by + 33f), 0.9f)
    drawLine(Color(0xFFF87171).copy(alpha = 0.5f), Offset(bx + 14f, by + bh - 33f), Offset(bx + 76f, by + bh - 33f), 0.9f)
    drawLine(Color(0xFFFBBF24).copy(alpha = 0.55f), Offset(bx + 82f, by + bh - 33f), Offset(bx + bw - 10f, by + bh - 33f), 0.9f)

    // Interactive pin headers
    val pinLabelPaint = makePaint(0xFFF8FAFC.toInt(), 6.1f)
    val pins = BreadboardLayout.getBoardPins(board)
    for (p in pins) {
        val isSelected = selectedWireStart == p.ref
        val st = pinStates[p.pinName]
        val activeHigh = st?.mode == com.zer0.arduinosim.sim.PinModeType.OUTPUT && st.digitalOut == 1
        val isPwm = "PWM" in p.functions
        val isDac = "DAC" in p.functions
        val isAnalog = "ADC" in p.functions

        val padStroke = when {
            isSelected -> Color.White
            isDac -> Color(0xFFC084FC)
            isPwm -> Color(0xFF38BDF8)
            isAnalog -> Color(0xFFFBBF24)
            else -> Color(0xFFEAB308)
        }
        val padFill = when {
            isSelected -> Color(0xFFFACC15)
            activeHigh -> Color(0xFF2DD4BF)
            else -> Color(0xFF0F172A)
        }

        drawRoundRect(
            color = padFill,
            topLeft = Offset(p.x - 4.5f, p.y - 4.5f),
            size = Size(9f, 9f),
            cornerRadius = CornerRadius(1.5f, 1.5f)
        )
        drawRoundRect(
            color = padStroke,
            topLeft = Offset(p.x - 4.5f, p.y - 4.5f),
            size = Size(9f, 9f),
            cornerRadius = CornerRadius(1.5f, 1.5f),
            style = Stroke(1.3f)
        )

        val labelY = if (p.side == "top") p.y + 13f else p.y - 8f
        nc.drawText(p.pinName, p.x, labelY, pinLabelPaint)
    }
}

fun DrawScope.drawPlacedComponent(
    comp: PlacedComponent,
    def: ComponentDefinition,
    isSelected: Boolean,
    selectedWireStart: String?
) {
    val cx = comp.x + def.width / 2f
    val cy = comp.y + def.height / 2f

    translate(comp.x, comp.y) {
        rotate(degrees = comp.rotation.toFloat(), pivot = Offset(def.width / 2f, def.height / 2f)) {
            if (isSelected) {
                drawRoundRect(
                    color = Color(0xFF14B8A6).copy(alpha = 0.14f),
                    topLeft = Offset(-4f, -4f),
                    size = Size(def.width + 8f, def.height + 8f),
                    cornerRadius = CornerRadius(8f, 8f)
                )
                drawRoundRect(
                    color = Color(0xFF14B8A6),
                    topLeft = Offset(-4f, -4f),
                    size = Size(def.width + 8f, def.height + 8f),
                    cornerRadius = CornerRadius(8f, 8f),
                    style = Stroke(width = 1.6f, pathEffect = PathEffect.dashPathEffect(floatArrayOf(5f, 4f)))
                )
            }

            drawComponentBody(comp, def)
        }
    }

    // Draw interactive pin pads in rotated world coordinates
    for (p in def.pins) {
        val (px, py) = BreadboardLayout.getRotatedComponentPinPos(comp, def, p.name)
        val ref = "${comp.instanceId}:${p.name}"
        val isWiring = selectedWireStart == ref
        drawCircle(
            color = if (isWiring) Color(0xFFFACC15) else Color(0xFF94A3B8),
            radius = if (isWiring) 5f else 3.2f,
            center = Offset(px, py)
        )
        drawCircle(
            color = Color(0xFF0F172A),
            radius = if (isWiring) 5f else 3.2f,
            center = Offset(px, py),
            style = Stroke(1f)
        )
    }
}

private fun DrawScope.drawComponentBody(comp: PlacedComponent, def: ComponentDefinition) {
    val st = comp.runtimeState
    val nc = drawContext.canvas.nativeCanvas

    when (def.model) {
        "led" -> {
            val color = parseHexColor(comp.params.color ?: def.params.color, Color(0xFFEF4444))
            val b = st.brightness.toFloat().coerceIn(0f, 1f)
            if (b > 0.05f) {
                drawCircle(color.copy(alpha = b * 0.45f), radius = 22f, center = Offset(22f, 20f))
            }
            drawArc(
                color = color.copy(alpha = 0.28f + b * 0.72f),
                startAngle = 180f,
                sweepAngle = 180f,
                useCenter = true,
                topLeft = Offset(12f, 8f),
                size = Size(20f, 20f)
            )
            drawRect(color.copy(alpha = 0.35f + b * 0.65f), Offset(12f, 18f), Size(20f, 14f))
            drawRoundRect(color, Offset(10f, 32f), Size(24f, 5f), CornerRadius(1f, 1f))
            drawLine(Color(0xFF94A3B8), Offset(14f, 37f), Offset(14f, 50f), 2f)
            drawLine(Color(0xFF94A3B8), Offset(30f, 37f), Offset(30f, 50f), 2f)
        }

        "led_rgb" -> {
            val r = st.rgb.getOrElse(0) { 0 }.coerceIn(0, 255)
            val g = st.rgb.getOrElse(1) { 0 }.coerceIn(0, 255)
            val b = st.rgb.getOrElse(2) { 0 }.coerceIn(0, 255)
            val lit = r + g + b > 0
            val fill = if (lit) Color(r, g, b) else Color(0xFFCBD5E1)
            if (lit) drawCircle(fill.copy(alpha = 0.45f), 22f, Offset(32f, 22f))
            drawCircle(fill, 14f, Offset(32f, 22f))
            drawRect(Color(0xFF64748B), Offset(15f, 34f), Size(34f, 5f))
            listOf(8f, 24f, 40f, 56f).forEach { px ->
                drawLine(Color(0xFF94A3B8), Offset(px, 39f), Offset(px, 52f), 2f)
            }
        }

        "resistor" -> {
            val ohm = comp.params.resistanceOhm ?: def.params.resistanceOhm ?: 220.0
            drawLine(Color(0xFF94A3B8), Offset(8f, 14f), Offset(56f, 14f), 2.5f)
            drawRoundRect(Color(0xFFFDE68A), Offset(15f, 6f), Size(34f, 16f), CornerRadius(5f, 5f))
            drawRect(Color(0xFFDC2626), Offset(21f, 6f), Size(4f, 16f))
            drawRect(Color(0xFFDC2626), Offset(28f, 6f), Size(4f, 16f))
            drawRect(Color(0xFF78350F), Offset(35f, 6f), Size(4f, 16f))
            val label = if (ohm >= 1000) "${(ohm / 100.0).roundToInt() / 10.0}kΩ" else "${ohm.roundToInt()}Ω"
            nc.drawText(label, 32f, 27f, makePaint(0xFF64748B.toInt(), 7f))
        }

        "potentiometer" -> {
            val pct = st.knobPct.toFloat().coerceIn(0f, 100f)
            val angle = -135f + (pct / 100f) * 270f
            drawRoundRect(Color(0xFF1D4ED8), Offset(6f, 6f), Size(48f, 46f), CornerRadius(6f, 6f))
            drawCircle(Color(0xFFE2E8F0), 16f, Offset(30f, 28f))
            rotate(angle, Offset(30f, 28f)) {
                drawLine(Color(0xFF0F172A), Offset(30f, 28f), Offset(30f, 14f), 3f, cap = StrokeCap.Round)
            }
            listOf(14f, 30f, 46f).forEach { px ->
                drawLine(Color(0xFF94A3B8), Offset(px, 52f), Offset(px, 62f), 2f)
            }
        }

        "ldr" -> {
            drawCircle(Color(0xFFFEF3C7), 16f, Offset(28f, 22f))
            drawCircle(Color(0xFFB45309), 16f, Offset(28f, 22f), style = Stroke(1.5f))
            val path = Path().apply {
                moveTo(18f, 22f)
                quadraticTo(23f, 14f, 28f, 22f)
                quadraticTo(33f, 30f, 38f, 22f)
            }
            drawPath(path, Color(0xFFDC2626), style = Stroke(2f))
            nc.drawText("${st.lightPct.roundToInt()}%", 28f, 40f, makePaint(0xFF92400E.toInt(), 7f))
            drawLine(Color(0xFF94A3B8), Offset(12f, 36f), Offset(12f, 48f), 2f)
            drawLine(Color(0xFF94A3B8), Offset(44f, 36f), Offset(44f, 48f), 2f)
        }

        "pushbutton" -> {
            def.pins.forEach { p ->
                drawLine(Color(0xFF94A3B8), Offset(26f, 26f), Offset(p.x, p.y), 2.5f)
            }
            drawRoundRect(Color(0xFFCBD5E1), Offset(8f, 8f), Size(36f, 36f), CornerRadius(4f, 4f))
            drawCircle(
                color = if (st.pressed) Color(0xFF0D9488) else Color(0xFF0F172A),
                radius = 11f,
                center = Offset(26f, 26f)
            )
            nc.drawText(if (st.pressed) "ON" else "BTN", 26f, 28.5f, makePaint(0xFFF8FAFC.toInt(), 6.5f))
        }

        "toggleswitch" -> {
            drawRoundRect(Color(0xFF334155), Offset(6f, 8f), Size(42f, 34f), CornerRadius(5f, 5f))
            drawRoundRect(Color(0xFF0F172A), Offset(12f, 18f), Size(30f, 14f), CornerRadius(7f, 7f))
            drawCircle(
                color = if (st.toggled) Color(0xFF2DD4BF) else Color(0xFF94A3B8),
                radius = 5.5f,
                center = Offset(if (st.toggled) 34f else 20f, 25f)
            )
            listOf(11f, 27f, 43f).forEach { px ->
                drawLine(Color(0xFF94A3B8), Offset(px, 42f), Offset(px, 48f), 2f)
            }
        }

        "buzzer" -> {
            drawCircle(Color(0xFF0F172A), 20f, Offset(26f, 24f))
            drawCircle(if (st.buzzerOn) Color(0xFFFACC15) else Color(0xFF475569), 20f, Offset(26f, 24f), style = Stroke(2f))
            drawCircle(Color(0xFF334155), 7f, Offset(26f, 24f))
            if (st.buzzerOn) {
                drawCircle(
                    Color(0xFFFACC15),
                    24f,
                    Offset(26f, 24f),
                    style = Stroke(1.5f, pathEffect = PathEffect.dashPathEffect(floatArrayOf(3f, 3f)))
                )
            }
            drawLine(Color(0xFF94A3B8), Offset(10f, 42f), Offset(10f, 50f), 2f)
            drawLine(Color(0xFF94A3B8), Offset(42f, 42f), Offset(42f, 50f), 2f)
        }

        "servo" -> {
            val angle = st.angleDeg.toFloat()
            drawRoundRect(Color(0xFF2563EB), Offset(6f, 14f), Size(72f, 42f), CornerRadius(4f, 4f))
            drawCircle(Color(0xFF1D4ED8), 12f, Offset(26f, 32f))
            rotate(angle - 90f, Offset(26f, 32f)) {
                drawRoundRect(Color(0xFFF8FAFC), Offset(22f, 8f), Size(8f, 28f), CornerRadius(4f, 4f))
            }
            drawCircle(Color(0xFF0F172A), 3.5f, Offset(26f, 32f))
            nc.drawText("${angle.roundToInt()}°", 58f, 36f, makePaint(0xFFFFFFFF.toInt(), 9.5f, bold = true))
            listOf(26f, 42f, 58f).forEach { px ->
                drawLine(Color(0xFF94A3B8), Offset(px, 56f), Offset(px, 62f), 2f)
            }
        }

        "dc_motor" -> {
            drawRoundRect(Color(0xFFB91C1C), Offset(6f, 10f), Size(84f, 52f), CornerRadius(5f, 5f))
            drawCircle(Color(0xFFCBD5E1), 16f, Offset(48f, 33f))
            drawLine(
                color = if (st.rpm != 0.0) Color(0xFF0D9488) else Color(0xFF475569),
                start = Offset(35f, 33f),
                end = Offset(61f, 33f),
                strokeWidth = 3f
            )
            nc.drawText("${st.rpm.roundToInt()} RPM", 48f, 56f, makePaint(0xFFFEF2F2.toInt(), 8f))
            def.pins.forEach { p ->
                drawLine(Color(0xFF94A3B8), Offset(p.x, 62f), Offset(p.x, p.y), 2f)
            }
        }

        "relay" -> {
            drawRoundRect(Color(0xFF0284C7), Offset(6f, 8f), Size(66f, 44f), CornerRadius(4f, 4f))
            drawRoundRect(Color(0xFF0F172A), Offset(14f, 16f), Size(50f, 24f), CornerRadius(2f, 2f))
            nc.drawText(
                if (st.relayClosed) "CLOSED" else "OPEN",
                39f,
                31f,
                makePaint(if (st.relayClosed) 0xFF4ADE80.toInt() else 0xFF94A3B8.toInt(), 8.5f, bold = true)
            )
            def.pins.forEach { p ->
                drawLine(Color(0xFF94A3B8), Offset(p.x, 52f), Offset(p.x, p.y), 2f)
            }
        }

        "ultrasonic" -> {
            drawRoundRect(Color(0xFF1D4ED8), Offset(4f, 8f), Size(94f, 46f), CornerRadius(5f, 5f))
            drawCircle(Color(0xFFE2E8F0), 14f, Offset(28f, 30f))
            drawCircle(Color(0xFF334155), 8f, Offset(28f, 30f))
            drawCircle(Color(0xFFE2E8F0), 14f, Offset(74f, 30f))
            drawCircle(Color(0xFF334155), 8f, Offset(74f, 30f))
            nc.drawText("${st.distanceCm.roundToInt()}cm", 51f, 19f, makePaint(0xFFDBEAFE.toInt(), 7.5f))
            listOf(27f, 43f, 59f, 75f).forEach { px ->
                drawLine(Color(0xFF94A3B8), Offset(px, 54f), Offset(px, 60f), 2f)
            }
        }

        "dht11" -> {
            drawRoundRect(Color(0xFF0EA5E9), Offset(8f, 6f), Size(52f, 48f), CornerRadius(4f, 4f))
            drawRoundRect(Color(0xFF0284C7), Offset(14f, 12f), Size(40f, 24f), CornerRadius(2f, 2f))
            nc.drawText("${st.temperatureC.roundToInt()}°C", 34f, 23f, makePaint(0xFFFFFFFF.toInt(), 8f))
            nc.drawText("${st.humidityPct.roundToInt()}%", 34f, 33f, makePaint(0xFFE0F2FE.toInt(), 7.5f))
            listOf(18f, 34f, 50f).forEach { px ->
                drawLine(Color(0xFF94A3B8), Offset(px, 54f), Offset(px, 62f), 2f)
            }
        }

        "pir" -> {
            drawRoundRect(Color(0xFF047857), Offset(8f, 8f), Size(56f, 48f), CornerRadius(5f, 5f))
            drawCircle(if (st.motionDetected) Color(0xFFFDE047) else Color(0xFFF1F5F9), 16f, Offset(36f, 30f))
            nc.drawText(if (st.motionDetected) "MOVE" else "PIR", 36f, 33f, makePaint(0xFF0F172A.toInt(), 7.5f, bold = true))
            def.pins.forEach { p ->
                drawLine(Color(0xFF94A3B8), Offset(p.x, 56f), Offset(p.x, p.y), 2f)
            }
        }

        "lcd_i2c", "lcd_parallel" -> {
            val lit = st.lcdBacklight
            drawRoundRect(Color(0xFF0F172A), Offset(4f, 4f), Size(def.width - 8f, def.height - 14f), CornerRadius(5f, 5f))
            drawRoundRect(
                color = if (lit) Color(0xFF65A30D) else Color(0xFF1E293B),
                topLeft = Offset(12f, 12f),
                size = Size(def.width - 24f, def.height - 30f),
                cornerRadius = CornerRadius(3f, 3f)
            )
            val txtPaint = makePaint(if (lit) 0xFF0F172A.toInt() else 0xFF64748B.toInt(), 9.5f, Paint.Align.LEFT, bold = true)
            nc.drawText(st.lcdLines.getOrElse(0) { "" }.take(16), 16f, 27f, txtPaint)
            nc.drawText(st.lcdLines.getOrElse(1) { "" }.take(16), 16f, 43f, txtPaint)
            def.pins.forEach { p ->
                drawLine(Color(0xFF94A3B8), Offset(p.x, def.height - 10f), Offset(p.x, p.y), 2f)
            }
        }

        "oled_ssd1306" -> {
            drawRoundRect(Color(0xFF1E40AF), Offset(4f, 4f), Size(110f, 70f), CornerRadius(4f, 4f))
            drawRoundRect(Color(0xFF020617), Offset(10f, 12f), Size(98f, 54f), CornerRadius(2f, 2f))
            val txtPaint = makePaint(0xFF38BDF8.toInt(), 7.5f, Paint.Align.LEFT)
            st.oledLines.take(5).forEachIndexed { idx, ln ->
                nc.drawText(ln.take(18), 14f, 23f + idx * 9f, txtPaint)
            }
            def.pins.forEach { p ->
                drawLine(Color(0xFF94A3B8), Offset(p.x, 74f), Offset(p.x, p.y), 2f)
            }
        }

        "seven_seg" -> {
            val bits = st.sevenSegBits
            fun segColor(idx: Int) = if ((bits and (1 shl idx)) != 0) Color(0xFFEF4444) else Color(0xFF334155)
            def.pins.forEach { p ->
                val edgeY = if (p.y < 44f) 10f else 78f
                drawLine(Color(0xFF94A3B8), Offset(p.x, edgeY), Offset(p.x, p.y), 2f)
            }
            drawRoundRect(Color(0xFF0F172A), Offset(10f, 10f), Size(68f, 68f), CornerRadius(4f, 4f))
            drawRoundRect(segColor(0), Offset(30f, 16f), Size(28f, 4f), CornerRadius(2f, 2f))
            drawRoundRect(segColor(1), Offset(56f, 20f), Size(4f, 20f), CornerRadius(2f, 2f))
            drawRoundRect(segColor(2), Offset(56f, 45f), Size(4f, 20f), CornerRadius(2f, 2f))
            drawRoundRect(segColor(3), Offset(30f, 66f), Size(28f, 4f), CornerRadius(2f, 2f))
            drawRoundRect(segColor(4), Offset(28f, 45f), Size(4f, 20f), CornerRadius(2f, 2f))
            drawRoundRect(segColor(5), Offset(28f, 20f), Size(4f, 20f), CornerRadius(2f, 2f))
            drawRoundRect(segColor(6), Offset(30f, 41f), Size(28f, 4f), CornerRadius(2f, 2f))
            drawCircle(segColor(7), 2.5f, Offset(66f, 67f))
        }

        "keypad_4x4" -> {
            val keys = listOf("1", "2", "3", "A", "4", "5", "6", "B", "7", "8", "9", "C", "*", "0", "#", "D")
            drawRoundRect(Color(0xFF1E293B), Offset(4f, 4f), Size(128f, 104f), CornerRadius(5f, 5f))
            val kPaint = makePaint(0xFFF8FAFC.toInt(), 8.5f, bold = true)
            keys.forEachIndexed { idx, k ->
                val r = idx / 4
                val c = idx % 4
                val kx = 22f + c * 24f
                val ky = 12f + r * 23f
                drawRoundRect(
                    color = if (st.activeKey == k) Color(0xFF0D9488) else Color(0xFF475569),
                    topLeft = Offset(kx, ky),
                    size = Size(20f, 19f),
                    cornerRadius = CornerRadius(3f, 3f)
                )
                nc.drawText(k, kx + 10f, ky + 13f, kPaint)
            }
            def.pins.forEach { p ->
                drawLine(Color(0xFF94A3B8), Offset(p.x, 108f), Offset(p.x, p.y), 2f)
            }
        }

        "rfid_rc522" -> {
            drawRoundRect(Color(0xFF1D4ED8), Offset(4f, 6f), Size(104f, 66f), CornerRadius(5f, 5f))
            drawRoundRect(Color(0xFF93C5FD), Offset(22f, 14f), Size(68f, 38f), CornerRadius(3f, 3f), style = Stroke(1.2f))
            nc.drawText("RC522", 56f, 32f, makePaint(0xFFFFFFFF.toInt(), 9f, bold = true))
            nc.drawText(
                if (st.rfidPresent) "CARD ON" else "TAP CARD",
                56f,
                45f,
                makePaint(if (st.rfidPresent) 0xFFFDE047.toInt() else 0xFFBFDBFE.toInt(), 7.5f)
            )
            def.pins.forEach { p ->
                drawLine(Color(0xFF94A3B8), Offset(p.x, 72f), Offset(p.x, p.y), 2f)
            }
        }

        "ir_receiver" -> {
            drawRoundRect(Color(0xFF0F172A), Offset(14f, 10f), Size(34f, 36f), CornerRadius(5f, 5f))
            drawCircle(Color(0xFF334155), 10f, Offset(31f, 26f))
            nc.drawText("VS1838", 31f, 43f, makePaint(0xFF94A3B8.toInt(), 6.5f))
            def.pins.forEach { p ->
                drawLine(Color(0xFF94A3B8), Offset(p.x, 46f), Offset(p.x, p.y), 2f)
            }
        }

        "capacitor" -> {
            val pol = comp.params.polarized ?: def.params.polarized ?: false
            drawCircle(if (pol) Color(0xFF1E293B) else Color(0xFFD97706), 14f, Offset(22f, 22f))
            nc.drawText(if (pol) "100µF" else "104", 22f, 25f, makePaint(0xFFF8FAFC.toInt(), 7f))
            drawLine(Color(0xFF94A3B8), Offset(14f, 35f), Offset(14f, 48f), 2f)
            drawLine(Color(0xFF94A3B8), Offset(30f, 35f), Offset(30f, 48f), 2f)
        }

        "diode" -> {
            drawLine(Color(0xFF94A3B8), Offset(8f, 14f), Offset(56f, 14f), 2.5f)
            drawRoundRect(Color(0xFF0F172A), Offset(17f, 7f), Size(30f, 14f), CornerRadius(3f, 3f))
            drawRect(Color(0xFFCBD5E1), Offset(40f, 7f), Size(5f, 14f))
        }

        "transistor", "mosfet" -> {
            val isMos = def.model == "mosfet"
            drawRoundRect(Color(0xFF0F172A), Offset(10f, 8f), Size(34f, 28f), CornerRadius(if (isMos) 2f else 12f, if (isMos) 2f else 12f))
            if (isMos) drawRect(Color(0xFFCBD5E1), Offset(12f, 4f), Size(30f, 8f))
            nc.drawText(if (isMos) "MOS" else "NPN", 27f, 25f, makePaint(0xFFE2E8F0.toInt(), 7f))
            def.pins.forEach { p ->
                drawLine(Color(0xFF94A3B8), Offset(p.x, 36f), Offset(p.x, p.y), 2f)
            }
        }

        "stepper" -> {
            drawRoundRect(Color(0xFF0284C7), Offset(6f, 8f), Size(94f, 54f), CornerRadius(5f, 5f))
            drawCircle(Color(0xFFCBD5E1), 17f, Offset(34f, 35f))
            drawRoundRect(Color(0xFF0F172A), Offset(62f, 18f), Size(28f, 32f), CornerRadius(3f, 3f))
            def.pins.forEach { p ->
                drawLine(Color(0xFF94A3B8), Offset(p.x, 62f), Offset(p.x, p.y), 2f)
            }
        }

        "tft_ili9341" -> {
            drawRoundRect(Color(0xFFB91C1C), Offset(4f, 4f), Size(136f, 88f), CornerRadius(4f, 4f))
            drawRoundRect(Color(0xFF020617), Offset(12f, 12f), Size(120f, 72f), CornerRadius(2f, 2f))
            nc.drawText("TFT 2.4\" ILI9341", 72f, 50f, makePaint(0xFF38BDF8.toInt(), 8.5f))
            def.pins.forEach { p ->
                drawLine(Color(0xFF94A3B8), Offset(p.x, 92f), Offset(p.x, p.y), 2f)
            }
        }

        "battery" -> {
            drawRoundRect(Color(0xFF1E293B), Offset(8f, 6f), Size(66f, 44f), CornerRadius(4f, 4f))
            drawRect(Color(0xFFD97706), Offset(8f, 6f), Size(20f, 44f))
            nc.drawText("9V", 46f, 32f, makePaint(0xFFFEF3C7.toInt(), 10f, bold = true))
            def.pins.forEach { p ->
                drawLine(Color(0xFF94A3B8), Offset(p.x, 50f), Offset(p.x, p.y), 2.5f)
            }
        }

        "power_supply" -> {
            drawRoundRect(Color(0xFF0F172A), Offset(6f, 6f), Size(78f, 44f), CornerRadius(4f, 4f))
            nc.drawText("MB102 PSU", 45f, 31f, makePaint(0xFF2DD4BF.toInt(), 8.5f, bold = true))
            def.pins.forEach { p ->
                drawLine(Color(0xFF94A3B8), Offset(p.x, 50f), Offset(p.x, p.y), 2f)
            }
        }

        "bluetooth_hc05", "wifi_esp01" -> {
            val isBt = def.model == "bluetooth_hc05"
            drawRoundRect(
                color = if (isBt) Color(0xFF1D4ED8) else Color(0xFF0F172A),
                topLeft = Offset(6f, 6f),
                size = Size(def.width - 12f, 42f),
                cornerRadius = CornerRadius(4f, 4f)
            )
            nc.drawText(
                if (isBt) "HC-05 BT" else "ESP-01 WiFi",
                def.width / 2f,
                30f,
                makePaint(0xFFF8FAFC.toInt(), 8.5f)
            )
            def.pins.forEach { p ->
                drawLine(Color(0xFF94A3B8), Offset(p.x, 48f), Offset(p.x, p.y), 2f)
            }
        }

        else -> {
            drawRoundRect(Color(0xFF334155), Offset(4f, 4f), Size(def.width - 8f, def.height - 12f), CornerRadius(6f, 6f))
            nc.drawText(def.name.take(10), def.width / 2f, def.height / 2f, makePaint(0xFFF8FAFC.toInt(), 8f))
        }
    }
}
