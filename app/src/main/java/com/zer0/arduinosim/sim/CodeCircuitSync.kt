package com.zer0.arduinosim.sim

import com.zer0.arduinosim.model.BoardDefinition
import com.zer0.arduinosim.model.CircuitState
import com.zer0.arduinosim.model.ComponentDefinition
import com.zer0.arduinosim.model.ComponentParams
import com.zer0.arduinosim.model.ComponentRuntimeState
import com.zer0.arduinosim.model.PlacedComponent
import com.zer0.arduinosim.model.SketchFileTab
import com.zer0.arduinosim.model.WireConnection

/**
 * Analyzes Arduino C++ sketch code (#include, Servo, LiquidCrystal, OLED, DHT,
 * Ultrasonic pulseIn, tone, pinMode, digitalWrite, analogWrite, analogRead, digitalRead)
 * and synthesizes a synchronized breadboard circuit automatically.
 */
object CodeCircuitSync {

    private data class PlannedPart(
        val key: String,
        val defId: String,
        val pinBindings: List<Pair<String, String>>, // compPinName -> boardPinName
        val extraParams: ComponentParams? = null
    )

    fun computeFingerprint(files: List<SketchFileTab>, board: BoardDefinition): String {
        val stripped = stripComments(files.joinToString("\n") { it.content })
        val aliases = parseAliases(stripped, board)
        val plan = buildPlan(stripped, aliases, board)
        return plan.joinToString("|") { p ->
            "${p.defId}:${p.pinBindings.sortedBy { it.first }.joinToString(",") { "${it.first}=${it.second}" }}"
        }
    }

    fun synthesizeCircuit(
        files: List<SketchFileTab>,
        board: BoardDefinition,
        definitions: List<ComponentDefinition>
    ): CircuitState? {
        val raw = files.joinToString("\n") { it.content }
        if (raw.isBlank()) return null

        val stripped = stripComments(raw)
        val aliases = parseAliases(stripped, board)
        val plan = buildPlan(stripped, aliases, board)
        if (plan.isEmpty()) return null

        val placed = mutableListOf<PlacedComponent>()
        val wires = mutableListOf<WireConnection>()
        val boardPins = BreadboardLayout.getBoardPins(board)
        val hasBoardPin = { name: String ->
            boardPins.any { it.pinName.equals(name, ignoreCase = true) || it.ref == "board:$name" }
        }
        val powerPin = if (board.voltage <= 3.3 && hasBoardPin("3.3V")) "3.3V"
        else if (hasBoardPin("5V")) "5V" else "3.3V"

        var wireIdx = 1
        fun connect(fromRef: String, boardPinName: String, color: String) {
            val targetPin = when (boardPinName) {
                "GND" -> "GND"
                "5V", "VCC" -> powerPin
                else -> boardPins.find { it.pinName.equals(boardPinName, ignoreCase = true) }?.pinName ?: return
            }
            wires.add(
                WireConnection(
                    id = "autosync_w_${wireIdx++}",
                    fromRef = fromRef,
                    toRef = "board:$targetPin",
                    color = color
                )
            )
        }

        plan.forEachIndexed { idx, part ->
            val def = definitions.find { it.id == part.defId } ?: return@forEachIndexed
            val pos = BreadboardLayout.findFreeBreadboardPlacement(def, placed, definitions)
            val instanceId = "autosync_${part.defId}_${idx + 1}"
            val params = part.extraParams ?: def.params
            val comp = PlacedComponent(
                instanceId = instanceId,
                defId = def.id,
                x = pos.first,
                y = pos.second,
                rotation = 0,
                params = params,
                runtimeState = ComponentRuntimeState(
                    knobPct = params.knobPct ?: 50.0,
                    lightPct = params.lightPct ?: 60.0,
                    distanceCm = params.distanceCm ?: 42.0,
                    temperatureC = params.temperatureC ?: 28.0,
                    humidityPct = params.humidityPct ?: 65.0,
                    angleDeg = 90.0
                )
            )
            placed.add(comp)

            part.pinBindings.forEach { (compPin, bPin) ->
                val color = when {
                    bPin == "GND" -> "#1E293B"
                    bPin == "5V" || bPin == "3.3V" || bPin == "VCC" -> "#EF4444"
                    compPin in listOf("SDA", "MOSI") -> "#3B82F6"
                    compPin in listOf("SCL", "SCK") -> "#EAB308"
                    else -> "#22C55E"
                }
                connect("$instanceId:$compPin", bPin, color)
            }
        }

        return CircuitState(components = placed, wires = wires)
    }

    private fun stripComments(src: String): String {
        return src
            .replace(Regex("""/\*[\s\S]*?\*/"""), " ")
            .replace(Regex("""//[^\n]*"""), " ")
    }

    private fun parseAliases(src: String, board: BoardDefinition): Map<String, Pair<String, String>> {
        val map = mutableMapOf<String, Pair<String, String>>() // varName -> (pinStr, hintName)
        map["LED_BUILTIN"] = board.ledBuiltin to "LED_BUILTIN"

        Regex("""#define\s+([A-Za-z_]\w*)\s+([A-Za-z0-9_]+)""").findAll(src).forEach { m ->
            val name = m.groupValues[1]
            val valStr = m.groupValues[2]
            if (isPinToken(valStr)) {
                map[name] = normalizePin(valStr, board) to name
            }
        }

        Regex("""(?:const\s+)?(?:int|byte|uint8_t|short|unsigned\s+int)\s+([A-Za-z_]\w*)\s*=\s*([A-Za-z0-9_]+)\s*;""")
            .findAll(src).forEach { m ->
                val name = m.groupValues[1]
                val valStr = m.groupValues[2]
                if (isPinToken(valStr)) {
                    map[name] = normalizePin(valStr, board) to name
                }
            }
        return map
    }

    private fun isPinToken(tok: String): Boolean {
        return tok == "LED_BUILTIN" ||
            tok.matches(Regex("""\d{1,2}""")) ||
            tok.matches(Regex("""[AD]\d{1,2}"""))
    }

    private fun resolveToken(tok: String, aliases: Map<String, Pair<String, String>>, board: BoardDefinition): Pair<String, String>? {
        val clean = tok.trim()
        aliases[clean]?.let { return it }
        if (isPinToken(clean)) return normalizePin(clean, board) to clean
        return null
    }

    private fun normalizePin(raw: String, board: BoardDefinition): String {
        if (raw == "LED_BUILTIN") return board.ledBuiltin
        return if (raw.startsWith("D") && raw.drop(1).all { it.isDigit() }) raw.drop(1) else raw
    }

    private fun buildPlan(
        src: String,
        aliases: Map<String, Pair<String, String>>,
        board: BoardDefinition
    ): List<PlannedPart> {
        val parts = mutableListOf<PlannedPart>()
        val assignedPins = mutableSetOf<String>()

        // 1. I2C LCD
        if (src.contains("LiquidCrystal_I2C")) {
            parts.add(
                PlannedPart(
                    key = "lcd_i2c",
                    defId = "lcd_i2c",
                    pinBindings = listOf(
                        "GND" to "GND",
                        "VCC" to "5V",
                        "SDA" to board.i2c.sda,
                        "SCL" to board.i2c.scl
                    )
                )
            )
            assignedPins.add(board.i2c.sda)
            assignedPins.add(board.i2c.scl)
        }

        // 2. Parallel LCD: LiquidCrystal lcd(rs, en, d4, d5, d6, d7)
        Regex("""LiquidCrystal\s+\w+\s*\(\s*([^)]+)\)""").find(src)?.let { m ->
            val args = m.groupValues[1].split(",").mapNotNull { resolveToken(it, aliases, board)?.first }
            if (args.size >= 6) {
                val rs = args[0]
                val en = args[1]
                val d4 = args[2]
                val d5 = args[3]
                val d6 = args[4]
                val d7 = args[5]
                parts.add(
                    PlannedPart(
                        key = "lcd_parallel",
                        defId = "lcd_parallel",
                        pinBindings = listOf(
                            "VSS" to "GND", "VDD" to "5V",
                            "RS" to rs, "E" to en, "D4" to d4, "D5" to d5, "D6" to d6, "D7" to d7
                        )
                    )
                )
                assignedPins.addAll(listOf(rs, en, d4, d5, d6, d7))
            }
        }

        // 3. OLED SSD1306
        if (src.contains("Adafruit_SSD1306")) {
            parts.add(
                PlannedPart(
                    key = "oled_ssd1306",
                    defId = "oled_ssd1306",
                    pinBindings = listOf(
                        "GND" to "GND",
                        "VCC" to "5V",
                        "SCL" to board.i2c.scl,
                        "SDA" to board.i2c.sda
                    )
                )
            )
            assignedPins.add(board.i2c.sda)
            assignedPins.add(board.i2c.scl)
        }

        // 4. DHT sensor: DHT dht(pin, type)
        Regex("""DHT\w*\s+\w+\s*\(\s*([^,\s)]+)""").find(src)?.let { m ->
            val p = resolveToken(m.groupValues[1], aliases, board)?.first
            if (p != null) {
                parts.add(
                    PlannedPart(
                        key = "dht11_$p",
                        defId = "dht11",
                        pinBindings = listOf("VCC" to "5V", "DATA" to p, "GND" to "GND")
                    )
                )
                assignedPins.add(p)
            }
        }

        // 5. Servo: Servo obj; ... obj.attach(pin);
        val servoVars = Regex("""Servo\s+([A-Za-z_]\w*)""").findAll(src).map { it.groupValues[1] }.toSet()
        servoVars.forEach { v ->
            Regex("""$v\s*\.\s*attach\s*\(\s*([^,\s)]+)""").find(src)?.let { m ->
                val p = resolveToken(m.groupValues[1], aliases, board)?.first
                if (p != null) {
                    parts.add(
                        PlannedPart(
                            key = "servo_$p",
                            defId = "servo_sg90",
                            pinBindings = listOf("SIG" to p, "VCC" to "5V", "GND" to "GND")
                        )
                    )
                    assignedPins.add(p)
                }
            }
        }

        // 6. Ultrasonic HC-SR04: pulseIn(echo, HIGH) + trigger output
        Regex("""pulseIn\s*\(\s*([^,\s)]+)""").find(src)?.let { m ->
            val echo = resolveToken(m.groupValues[1], aliases, board)?.first
            val trig = aliases.entries.firstOrNull { (k, _) -> k.contains("trig", true) }?.value?.first
                ?: Regex("""digitalWrite\s*\(\s*([^,\s)]+)\s*,\s*HIGH""").findAll(src)
                    .mapNotNull { resolveToken(it.groupValues[1], aliases, board)?.first }
                    .firstOrNull { it != echo }
            if (echo != null && trig != null) {
                parts.add(
                    PlannedPart(
                        key = "hcsr04_${trig}_$echo",
                        defId = "hcsr04",
                        pinBindings = listOf("VCC" to "5V", "TRIG" to trig, "ECHO" to echo, "GND" to "GND")
                    )
                )
                assignedPins.add(trig)
                assignedPins.add(echo)
            }
        }

        // 7. Piezo Buzzer: tone(pin, ...)
        Regex("""\btone\s*\(\s*([^,\s)]+)""").findAll(src).forEach { m ->
            val p = resolveToken(m.groupValues[1], aliases, board)?.first
            if (p != null && assignedPins.add("buz_$p")) {
                assignedPins.add(p)
                parts.add(
                    PlannedPart(
                        key = "buzzer_$p",
                        defId = "buzzer_passive",
                        pinBindings = listOf("SIG" to p, "GND" to "GND")
                    )
                )
            }
        }

        // 8. Analog inputs: analogRead(pin)
        Regex("""\banalogRead\s*\(\s*([^)]+)\)""").findAll(src).forEach { m ->
            val resolved = resolveToken(m.groupValues[1], aliases, board) ?: return@forEach
            val (pin, hint) = resolved
            if (pin in assignedPins) return@forEach
            assignedPins.add(pin)
            val isLdr = hint.contains("ldr", true) || hint.contains("light", true) || hint.contains("cahaya", true)
            if (isLdr) {
                parts.add(
                    PlannedPart(
                        key = "ldr_$pin",
                        defId = "ldr",
                        pinBindings = listOf("VCC" to "5V", "SIG" to pin)
                    )
                )
            } else {
                parts.add(
                    PlannedPart(
                        key = "pot_$pin",
                        defId = "potentiometer",
                        pinBindings = listOf("VCC" to "5V", "SIG" to pin, "GND" to "GND")
                    )
                )
            }
        }

        // 9. Digital inputs: pinMode(pin, INPUT/INPUT_PULLUP) or digitalRead(pin)
        val inputPins = mutableListOf<Pair<String, String>>()
        Regex("""pinMode\s*\(\s*([^,\s)]+)\s*,\s*(INPUT|INPUT_PULLUP)\s*\)""").findAll(src).forEach { m ->
            resolveToken(m.groupValues[1], aliases, board)?.let { inputPins.add(it) }
        }
        Regex("""digitalRead\s*\(\s*([^)]+)\)""").findAll(src).forEach { m ->
            resolveToken(m.groupValues[1], aliases, board)?.let { inputPins.add(it) }
        }
        inputPins.distinctBy { it.first }.forEach { (pin, hint) ->
            if (pin in assignedPins) return@forEach
            assignedPins.add(pin)
            val isPir = hint.contains("pir", true) || hint.contains("motion", true) || hint.contains("gerak", true)
            if (isPir) {
                parts.add(
                    PlannedPart(
                        key = "pir_$pin",
                        defId = "pir",
                        pinBindings = listOf("VCC" to "5V", "OUT" to pin, "GND" to "GND")
                    )
                )
            } else {
                parts.add(
                    PlannedPart(
                        key = "btn_$pin",
                        defId = "pushbutton",
                        pinBindings = listOf("1A" to pin, "2A" to "GND")
                    )
                )
            }
        }

        // 10. Digital/PWM outputs: pinMode(pin, OUTPUT), digitalWrite(pin, ...), analogWrite(pin, ...)
        val outputPins = mutableListOf<Pair<String, String>>()
        Regex("""pinMode\s*\(\s*([^,\s)]+)\s*,\s*OUTPUT\s*\)""").findAll(src).forEach { m ->
            resolveToken(m.groupValues[1], aliases, board)?.let { outputPins.add(it) }
        }
        Regex("""(?:digitalWrite|analogWrite)\s*\(\s*([^,\s)]+)\s*,""").findAll(src).forEach { m ->
            resolveToken(m.groupValues[1], aliases, board)?.let { outputPins.add(it) }
        }

        val uniqueOutputs = outputPins.distinctBy { it.first }.filter { it.first !in assignedPins }
        val nonBuiltinOutputs = uniqueOutputs.filter { it.first != board.ledBuiltin || uniqueOutputs.size == 1 }

        nonBuiltinOutputs.take(6).forEach { (pin, hint) ->
            if (pin in assignedPins) return@forEach
            assignedPins.add(pin)
            val lowHint = hint.lowercase()
            when {
                "relay" in lowHint || "geganti" in lowHint -> {
                    parts.add(
                        PlannedPart(
                            key = "relay_$pin",
                            defId = "relay",
                            pinBindings = listOf("VCC" to "5V", "GND" to "GND", "IN" to pin)
                        )
                    )
                }
                "motor" in lowHint || "fan" in lowHint || "kipas" in lowHint -> {
                    parts.add(
                        PlannedPart(
                            key = "motor_$pin",
                            defId = "dc_motor_l298n",
                            pinBindings = listOf("VCC" to "5V", "GND" to "GND", "IN1" to pin, "ENA" to "5V")
                        )
                    )
                }
                else -> {
                    val ledDef = when {
                        "green" in lowHint || "hijau" in lowHint -> "led_green"
                        "blue" in lowHint || "biru" in lowHint -> "led_blue"
                        else -> "led_red"
                    }
                    parts.add(
                        PlannedPart(
                            key = "led_${ledDef}_$pin",
                            defId = ledDef,
                            pinBindings = listOf("A" to pin, "K" to "GND")
                        )
                    )
                }
            }
        }

        return parts
    }
}
