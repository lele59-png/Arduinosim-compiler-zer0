package com.zer0.arduinosim.sim

import com.zer0.arduinosim.model.BoardDefinition
import com.zer0.arduinosim.model.ComponentDefinition
import com.zer0.arduinosim.model.PlacedComponent
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sin

object BreadboardLayout {
    const val BB_ORIGIN_X = 280f
    const val BB_ORIGIN_Y = 330f
    const val BB_COLS = 30
    const val BB_PITCH = 16f
    const val BB_WIDTH = BB_COLS * BB_PITCH + 32f // 512f
    const val BB_HEIGHT = 266f

    const val BOARD_X = 36f
    const val BOARD_Y = 230f
    const val BOARD_W = 212f
    const val BOARD_H = 148f

    data class BreadboardHole(
        val ref: String,
        val stripId: String,
        val x: Float,
        val y: Float,
        val rowLabel: String,
        val col: Int
    )

    data class BoardPinPos(
        val pinName: String,
        val ref: String,
        val x: Float,
        val y: Float,
        val side: String, // "top" | "bottom"
        val functions: List<String>
    )

    private data class RowDef(val key: String, val y: Float, val isRail: Boolean = false)

    val BREADBOARD_HOLES: List<BreadboardHole> by lazy {
        val holes = mutableListOf<BreadboardHole>()
        val rowDefs = listOf(
            RowDef("TP", BB_ORIGIN_Y + 14f, true),
            RowDef("TN", BB_ORIGIN_Y + 30f, true),
            RowDef("A", BB_ORIGIN_Y + 54f),
            RowDef("B", BB_ORIGIN_Y + 70f),
            RowDef("C", BB_ORIGIN_Y + 86f),
            RowDef("D", BB_ORIGIN_Y + 102f),
            RowDef("E", BB_ORIGIN_Y + 118f),
            RowDef("F", BB_ORIGIN_Y + 146f),
            RowDef("G", BB_ORIGIN_Y + 162f),
            RowDef("H", BB_ORIGIN_Y + 178f),
            RowDef("I", BB_ORIGIN_Y + 194f),
            RowDef("J", BB_ORIGIN_Y + 210f),
            RowDef("BP", BB_ORIGIN_Y + 234f, true),
            RowDef("BN", BB_ORIGIN_Y + 250f, true)
        )
        for (c in 1..BB_COLS) {
            val x = BB_ORIGIN_X + 16f + (c - 1) * BB_PITCH
            for (r in rowDefs) {
                val stripId = when {
                    r.isRail -> "bb_rail_${r.key}"
                    r.key in listOf("A", "B", "C", "D", "E") -> "bb_top_$c"
                    else -> "bb_bot_$c"
                }
                holes.add(BreadboardHole("bb:${r.key}_$c", stripId, x, r.y, r.key, c))
            }
        }
        holes
    }

    private val holesByRef: Map<String, BreadboardHole> by lazy {
        BREADBOARD_HOLES.associateBy { it.ref }
    }

    fun getHoleByRef(ref: String): BreadboardHole? = holesByRef[ref]

    fun getBoardPinCapabilities(board: BoardDefinition, pinName: String): List<String> {
        if (pinName == "GND" || pinName == "GND2") return listOf("GND")
        if (pinName == "5V" || pinName == "3.3V" || pinName == "VIN") return listOf("POWER")
        val tags = mutableListOf<String>()
        if (board.digitalPins.contains(pinName)) tags.add("GPIO")
        if (board.pwmPins.contains(pinName)) tags.add("PWM")
        if (board.analogPins.contains(pinName)) tags.add("ADC")
        if (board.dacPins.contains(pinName)) tags.add("DAC")
        if (board.i2c.sda == pinName || board.i2c.scl == pinName) tags.add("I2C")
        if (board.spi.mosi == pinName || board.spi.miso == pinName ||
            board.spi.sck == pinName || board.spi.ss == pinName
        ) tags.add("SPI")
        if (board.uart.any { it.tx == pinName || it.rx == pinName }) tags.add("UART")
        return if (tags.isEmpty()) listOf("GPIO") else tags
    }

    fun getBoardPins(board: BoardDefinition): List<BoardPinPos> {
        val pins = mutableListOf<BoardPinPos>()
        val topList = board.digitalPins.take(14)
        val topPins = listOf("GND") + topList
        val topStep = if (topPins.size > 1) min(12.2f, (BOARD_W - 28f) / (topPins.size - 1)) else 12.2f

        topPins.forEachIndexed { idx, p ->
            val x = BOARD_X + 18f + idx * topStep
            pins.add(
                BoardPinPos(
                    pinName = p,
                    ref = "board:$p",
                    x = x,
                    y = BOARD_Y + 12f,
                    side = "top",
                    functions = getBoardPinCapabilities(board, p)
                )
            )
        }

        val analogList = board.analogPins.take(6)
        val extraDac = board.dacPins
            .filter { !topPins.contains(it) && !analogList.contains(it) }
            .take(2)
        val botPins = listOf("3.3V", "5V", "GND2", "VIN") + analogList + extraDac
        val botStep = if (botPins.size > 1) min(17f, (BOARD_W - 32f) / (botPins.size - 1)) else 17f

        botPins.forEachIndexed { idx, p ->
            val x = BOARD_X + 20f + idx * botStep
            val normalized = if (p == "GND2") "GND" else p
            pins.add(
                BoardPinPos(
                    pinName = normalized,
                    ref = "board:$p",
                    x = x,
                    y = BOARD_Y + BOARD_H - 12f,
                    side = "bottom",
                    functions = getBoardPinCapabilities(board, normalized)
                )
            )
        }
        return pins
    }

    fun getRotatedComponentPinPos(
        comp: PlacedComponent,
        def: ComponentDefinition,
        pinName: String
    ): Pair<Float, Float> {
        val pin = def.pins.find { it.name == pinName } ?: return comp.x to comp.y
        val cx = def.width / 2f
        val cy = def.height / 2f
        val dx = pin.x - cx
        val dy = pin.y - cy
        val rad = comp.rotation * PI / 180.0
        val rx = (dx * cos(rad) - dy * sin(rad)).toFloat()
        val ry = (dx * sin(rad) + dy * cos(rad)).toFloat()
        return (comp.x + cx + rx) to (comp.y + cy + ry)
    }

    fun findNearestBreadboardHole(x: Float, y: Float, maxDist: Float = 9f): BreadboardHole? {
        var best: BreadboardHole? = null
        var bestD = maxDist * maxDist
        for (h in BREADBOARD_HOLES) {
            val dx = h.x - x
            val dy = h.y - y
            val d2 = dx * dx + dy * dy
            if (d2 <= bestD) {
                bestD = d2
                best = h
            }
        }
        return best
    }

    fun findFreeBreadboardPlacement(
        def: ComponentDefinition,
        existing: List<PlacedComponent>,
        definitions: List<ComponentDefinition>
    ): Pair<Float, Float> {
        val pin0 = def.pins.firstOrNull() ?: return (BB_ORIGIN_X + 40f) to (BB_ORIGIN_Y + 60f)
        val occupiedTopCols = mutableSetOf<Int>()
        val occupiedBotCols = mutableSetOf<Int>()

        for (c in existing) {
            val cDef = definitions.find { it.id == c.defId } ?: continue
            for (p in cDef.pins) {
                val (px, py) = getRotatedComponentPinPos(c, cDef, p.name)
                val h = findNearestBreadboardHole(px, py, 10f)
                if (h != null) {
                    if (h.rowLabel in listOf("A", "B", "C", "D", "E")) occupiedTopCols.add(h.col)
                    else if (h.rowLabel in listOf("F", "G", "H", "I", "J")) occupiedBotCols.add(h.col)
                }
            }
        }

        val minPx = def.pins.minOfOrNull { it.x } ?: 0f
        val maxPx = def.pins.maxOfOrNull { it.x } ?: 0f
        val spanCols = max(1, ((maxPx - minPx) / BB_PITCH).roundToInt() + 1)

        val candidateRows = when (def.model) {
            "pushbutton" -> listOf("E")
            "seven_seg" -> listOf("C", "D", "B", "E")
            else -> listOf("D", "E", "C", "J", "I")
        }
        val straddlesRavine = def.model == "pushbutton" || def.model == "seven_seg"

        for (rowKey in candidateRows) {
            val isTopRow = rowKey in listOf("A", "B", "C", "D", "E")
            for (col in 4..(BB_COLS - spanCols)) {
                var clash = false
                for (dc in 0 until spanCols) {
                    val c = col + dc
                    if (straddlesRavine) {
                        if (c in occupiedTopCols || c in occupiedBotCols) {
                            clash = true
                            break
                        }
                    } else if (if (isTopRow) c in occupiedTopCols else c in occupiedBotCols) {
                        clash = true
                        break
                    }
                }
                if (!clash) {
                    val hole = getHoleByRef("bb:${rowKey}_$col")
                    if (hole != null) {
                        return (hole.x - pin0.x) to (hole.y - pin0.y)
                    }
                }
            }
        }

        val fallbackRow = if (def.model == "seven_seg") "C" else "E"
        val fallbackHole = getHoleByRef("bb:${fallbackRow}_10")!!
        return (fallbackHole.x - pin0.x) to (fallbackHole.y - pin0.y)
    }
}
