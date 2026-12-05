package com.zer0.arduinosim.data

import android.content.Context
import com.zer0.arduinosim.model.BoardDefinition
import com.zer0.arduinosim.model.BoardDimensionsMm
import com.zer0.arduinosim.model.BoardI2c
import com.zer0.arduinosim.model.BoardSpi
import com.zer0.arduinosim.model.BoardUart
import kotlinx.serialization.json.Json

class BoardRepository(private val context: Context) {
    private val json = Json {
        ignoreUnknownKeys = true
        isLenient = true
    }

    fun loadBoards(): List<BoardDefinition> {
        return try {
            val raw = context.assets.open("boards.json").bufferedReader().use { it.readText() }
            json.decodeFromString<List<BoardDefinition>>(raw)
        } catch (_: Exception) {
            listOf(
                BoardDefinition(
                    id = "uno",
                    name = "Arduino Uno R3",
                    family = "arduino",
                    fqbn = "arduino:avr:uno",
                    mcu = "ATmega328P",
                    clockHz = 16_000_000L,
                    flashKB = 32,
                    sramKB = 2,
                    voltage = 5.0,
                    adcBits = 10,
                    digitalPins = (0..13).map { it.toString() },
                    analogPins = listOf("A0", "A1", "A2", "A3", "A4", "A5"),
                    pwmPins = listOf("3", "5", "6", "9", "10", "11"),
                    i2c = BoardI2c("A4", "A5"),
                    spi = BoardSpi("11", "12", "13", "10"),
                    uart = listOf(BoardUart("1", "0")),
                    ledBuiltin = "13",
                    usbType = "usb-b",
                    dimensionsMm = BoardDimensionsMm(68.6, 53.4, 13.5, 1.6),
                    pcbColor = "#0b5d61"
                )
            )
        }
    }
}
