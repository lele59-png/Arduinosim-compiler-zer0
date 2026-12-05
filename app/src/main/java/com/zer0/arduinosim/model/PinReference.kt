package com.zer0.arduinosim.model

data class BoardPinReferenceInfo(
    val pinName: String,
    val refCode: String,
    val section: String,
    val sectionLabelMs: String,
    val sectionLabelEn: String,
    val functions: List<String>,
    val noteMs: String,
    val noteEn: String
)

data class BoardPinReferenceSummary(
    val digitalList: String,
    val outputPwmList: String,
    val analogInputList: String,
    val dacList: String,
    val i2cLabel: String,
    val spiLabel: String,
    val uartLabel: String,
    val powerLabel: String,
    val ledBuiltinLabel: String,
    val adcResolutionLabel: String
)

private fun formatPinRange(pins: List<String>): String {
    if (pins.isEmpty()) return "—"
    if (pins.size > 14) {
        val nums = pins.mapNotNull { it.toIntOrNull() }.sorted()
        if (nums.size == pins.size && nums.zipWithNext().all { (a, b) -> b == a + 1 }) {
            return "D${nums.first()}–D${nums.last()} (${pins.size} pin)"
        }
    }
    return pins.joinToString(", ") { "D$it" }
}

private fun formatAnalogPinRange(pins: List<String>): String {
    if (pins.isEmpty()) return "—"
    if (pins.size > 10) return "${pins.first()}–${pins.last()} (${pins.size} ch)"
    return pins.joinToString(", ")
}

fun getBoardPinReference(board: BoardDefinition, pinName: String): BoardPinReferenceInfo {
    val isGnd = pinName == "GND"
    val isPower = pinName in listOf("5V", "3.3V", "VIN", "VBUS")
    val isAnalog = board.analogPins.contains(pinName) || pinName.startsWith("A")
    val isDigital = board.digitalPins.contains(pinName)
    val isPwm = board.pwmPins.contains(pinName)
    val isDac = board.dacPins.contains(pinName)
    val isBuiltin = pinName == board.ledBuiltin

    val functions = mutableListOf<String>()
    val busNotesMs = mutableListOf<String>()
    val busNotesEn = mutableListOf<String>()

    if (isGnd) {
        functions.add("GND")
        return BoardPinReferenceInfo(
            pinName = pinName,
            refCode = "PWR-GND",
            section = "power",
            sectionLabelMs = "KUASA (GROUND / 0V)",
            sectionLabelEn = "POWER (GROUND / 0V)",
            functions = functions,
            noteMs = "Rujukan 0V untuk semua komponen dan sensor.",
            noteEn = "0V reference ground for all components and sensors."
        )
    }

    if (isPower) {
        functions.add("POWER")
        val voltage = when (pinName) {
            "3.3V" -> "3.3V"
            "5V", "VBUS" -> "5.0V"
            else -> "7–12V"
        }
        return BoardPinReferenceInfo(
            pinName = pinName,
            refCode = "PWR-$pinName",
            section = "power",
            sectionLabelMs = "KUASA ($voltage)",
            sectionLabelEn = "POWER ($voltage)",
            functions = functions,
            noteMs = "Bekalan kuasa terkawal $voltage daripada board.",
            noteEn = "Regulated $voltage power supply output from board."
        )
    }

    if (isDigital) functions.add("GPIO")
    if (isPwm) functions.add("~PWM")
    if (isAnalog) functions.add("ADC ${board.adcBits}-bit")
    if (isDac) functions.add("DAC")

    if (board.i2c.sda == pinName) {
        functions.add("I2C SDA")
        busNotesMs.add("Bas I2C (SDA)")
        busNotesEn.add("I2C bus (SDA)")
    }
    if (board.i2c.scl == pinName) {
        functions.add("I2C SCL")
        busNotesMs.add("Bas I2C (SCL)")
        busNotesEn.add("I2C bus (SCL)")
    }
    if (board.spi.mosi == pinName) {
        functions.add("SPI MOSI")
        busNotesMs.add("SPI MOSI")
        busNotesEn.add("SPI MOSI")
    }
    if (board.spi.miso == pinName) {
        functions.add("SPI MISO")
        busNotesMs.add("SPI MISO")
        busNotesEn.add("SPI MISO")
    }
    if (board.spi.sck == pinName) {
        functions.add("SPI SCK")
        busNotesMs.add("SPI SCK")
        busNotesEn.add("SPI SCK")
    }
    if (board.spi.ss == pinName) {
        functions.add("SPI SS")
        busNotesMs.add("SPI SS")
        busNotesEn.add("SPI SS")
    }
    board.uart.forEachIndexed { idx, u ->
        if (u.tx == pinName) {
            functions.add("UART$idx TX")
            busNotesMs.add("UART$idx TX")
            busNotesEn.add("UART$idx TX")
        }
        if (u.rx == pinName) {
            functions.add("UART$idx RX")
            busNotesMs.add("UART$idx RX")
            busNotesEn.add("UART$idx RX")
        }
    }

    if (isBuiltin) {
        functions.add("LED_BUILTIN")
        busNotesMs.add("LED terbina pada board")
        busNotesEn.add("Onboard built-in LED")
    }

    val numPin = pinName.toIntOrNull()
    if (board.family == "esp32" && numPin != null && numPin in listOf(34, 35, 36, 39)) {
        functions.add("INPUT_ONLY")
        busNotesMs.add("Input sahaja (tiada output/pullup dalaman)")
        busNotesEn.add("Input-only GPIO (no output driver or internal pull-up)")
    }

    val section = when {
        isDac -> "dac"
        isAnalog && !isDigital -> "analog"
        isPwm -> "pwm"
        else -> "digital"
    }

    val refCode = buildString {
        append(if (isAnalog && !isDigital) pinName else "D$pinName")
        if (isPwm) append(" (~PWM)")
        if (isAnalog && isDigital) append(" / ADC")
        if (isDac) append(" / DAC")
    }

    val sectionLabel = when {
        isAnalog && !isDigital -> "ANALOG INPUT (${board.adcBits}-bit ADC)"
        isPwm -> "OUTPUT (~PWM) / DIGITAL I/O"
        isDac -> "DAC ANALOG OUTPUT / DIGITAL I/O"
        else -> "DIGITAL INPUT / OUTPUT"
    }

    val baseMs = when {
        isAnalog && !isDigital -> "Bacaan voltan analog (0–${board.voltage}V) melalui analogRead($pinName)."
        isPwm -> "Sokong OUTPUT digital, INPUT, dan PWM analogWrite($pinName, 0..255)."
        isDac -> "Sokong DAC tulen dacWrite($pinName, 0..255) serta digital I/O."
        else -> "Pin digital am untuk pinMode(), digitalWrite(), digitalRead()."
    }

    val baseEn = when {
        isAnalog && !isDigital -> "Analog voltage input (0–${board.voltage}V) via analogRead($pinName)."
        isPwm -> "Supports digital OUTPUT, INPUT, and PWM analogWrite($pinName, 0..255)."
        isDac -> "Supports true analog DAC dacWrite($pinName, 0..255) plus digital I/O."
        else -> "General digital I/O pin for pinMode(), digitalWrite(), digitalRead()."
    }

    return BoardPinReferenceInfo(
        pinName = pinName,
        refCode = refCode,
        section = section,
        sectionLabelMs = sectionLabel,
        sectionLabelEn = sectionLabel,
        functions = functions.distinct(),
        noteMs = if (busNotesMs.isNotEmpty()) "$baseMs ${busNotesMs.joinToString(" · ")}." else baseMs,
        noteEn = if (busNotesEn.isNotEmpty()) "$baseEn ${busNotesEn.joinToString(" · ")}." else baseEn
    )
}

fun getBoardPinReferenceSummary(board: BoardDefinition): BoardPinReferenceSummary {
    val pwmText = if (board.pwmPins.isEmpty()) "—"
    else if (board.pwmPins.size > 10) "~D${board.pwmPins.first()}–D${board.pwmPins.last()} (${board.pwmPins.size} PWM)"
    else board.pwmPins.joinToString(", ") { "~D$it" }

    val adcMax = (1 shl board.adcBits) - 1
    val powerText = if (board.voltage <= 3.3) "3.3V · VBUS/5V · GND" else "5V · 3.3V · VIN · GND"

    return BoardPinReferenceSummary(
        digitalList = formatPinRange(board.digitalPins),
        outputPwmList = pwmText,
        analogInputList = formatAnalogPinRange(board.analogPins),
        dacList = if (board.dacPins.isEmpty()) "—" else board.dacPins.joinToString(", ") { if (it.startsWith("A") || it.startsWith("DAC")) it else "GPIO$it" },
        i2cLabel = "SDA ${board.i2c.sda} / SCL ${board.i2c.scl}",
        spiLabel = "MOSI ${board.spi.mosi} · MISO ${board.spi.miso} · SCK ${board.spi.sck} · SS ${board.spi.ss}",
        uartLabel = board.uart.mapIndexed { i, u -> "UART$i TX:${u.tx} RX:${u.rx}" }.joinToString(" / ").ifEmpty { "—" },
        powerLabel = powerText,
        ledBuiltinLabel = "Pin ${board.ledBuiltin}",
        adcResolutionLabel = "${board.adcBits}-bit (0–$adcMax)"
    )
}
