package com.zer0.arduinosim.model

import kotlinx.serialization.Serializable

enum class PinFunctionType {
    POWER,
    GROUND,
    DIGITAL,
    ANALOG,
    INPUT,
    OUTPUT,
    BIDIRECTIONAL,
    PWM,
    I2C,
    SPI,
    UART,
    PASSIVE
}

@Serializable
data class ComponentPinDef(
    val name: String,
    val x: Float,
    val y: Float,
    val type: PinFunctionType,
    val functions: List<String> = emptyList()
)

@Serializable
data class ComponentDimensionsMm(
    val length: Double,
    val width: Double,
    val height: Double
)

@Serializable
data class ComponentParams(
    val color: String? = null,
    val forwardVoltage: Double? = null,
    val resistanceOhm: Double? = null,
    val maxOhm: Double? = null,
    val knobPct: Double? = null,
    val lightPct: Double? = null,
    val distanceCm: Double? = null,
    val maxDistanceCm: Double? = null,
    val noiseCm: Double? = null,
    val temperatureC: Double? = null,
    val humidityPct: Double? = null,
    val activeHigh: Boolean? = null,
    val activeLow: Boolean? = null,
    val active: Boolean? = null,
    val defaultFreqHz: Double? = null,
    val freqHz: Double? = null,
    val voltage: Double? = null,
    val railVoltage: Double? = null,
    val address: String? = null,
    val cols: Int? = null,
    val rows: Int? = null,
    val widthPx: Int? = null,
    val heightPx: Int? = null,
    val polarized: Boolean? = null,
    val commonCathode: Boolean? = null,
    val commonAnode: Boolean? = null,
    val capacitanceUf: Double? = null,
    val voltageRating: Double? = null,
    val gainHfe: Double? = null,
    val vgsThreshold: Double? = null,
    val toggled: Boolean? = null,
    val minAngle: Double? = null,
    val maxAngle: Double? = null,
    val maxRpm: Double? = null,
    val stepsPerRev: Int? = null,
    val uid: String? = null,
    val protocol: String? = null,
    val baudRate: Int? = null,
    val motionDetected: Boolean? = null
)

@Serializable
data class ComponentDefinition(
    val id: String,
    val name: String,
    val nameMs: String,
    val category: String,
    val model: String,
    val width: Float,
    val height: Float,
    val pins: List<ComponentPinDef>,
    val params: ComponentParams = ComponentParams(),
    val svg: String = "",
    val isCustomPlugin: Boolean = false,
    val dimensionsMm: ComponentDimensionsMm? = null,
    val accuracy: String = "verified",
    val accuracyNote: String? = null
)

@Serializable
data class ComponentRuntimeState(
    val brightness: Double = 0.0,
    val rgb: List<Int> = listOf(0, 0, 0),
    val pressed: Boolean = false,
    val toggled: Boolean = false,
    val knobPct: Double = 50.0,
    val lightPct: Double = 60.0,
    val distanceCm: Double = 42.0,
    val temperatureC: Double = 28.0,
    val humidityPct: Double = 65.0,
    val motionDetected: Boolean = false,
    val rfidPresent: Boolean = false,
    val rfidUid: String = "A3 B4 19 0F",
    val irCode: String? = null,
    val activeKey: String? = null,
    val angleDeg: Double = 90.0,
    val rpm: Double = 0.0,
    val relayClosed: Boolean = false,
    val buzzerOn: Boolean = false,
    val buzzerFreq: Double = 0.0,
    val lcdLines: List<String> = listOf("", ""),
    val lcdBacklight: Boolean = true,
    val oledLines: List<String> = emptyList(),
    val tftLines: List<String> = emptyList(),
    val sevenSegBits: Int = 0,
    val currentMa: Double = 0.0,
    val voltageDrop: Double = 0.0
)

@Serializable
data class PlacedComponent(
    val instanceId: String,
    val defId: String,
    val x: Float,
    val y: Float,
    val rotation: Int = 0,
    val params: ComponentParams = ComponentParams(),
    val runtimeState: ComponentRuntimeState = ComponentRuntimeState()
)

@Serializable
data class WireConnection(
    val id: String,
    val fromRef: String,
    val toRef: String,
    val color: String
)

@Serializable
data class CircuitState(
    val components: List<PlacedComponent> = emptyList(),
    val wires: List<WireConnection> = emptyList()
)
