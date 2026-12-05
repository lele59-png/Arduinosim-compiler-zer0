package com.zer0.arduinosim.sim

import com.zer0.arduinosim.model.ComponentDefinition
import com.zer0.arduinosim.model.ComponentRuntimeState
import com.zer0.arduinosim.model.PlacedComponent
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

data class BuzzerState(val on: Boolean = false, val freq: Double = 0.0)
data class LcdDisplayState(val lines: List<String> = listOf("", ""), val backlight: Boolean = false)

data class NetEvaluationContext(
    val netlist: NetlistResult,
    val boardVoltage: Double,
    val servoAnglesByPin: Map<String, Double>,
    val lcdI2cState: LcdDisplayState,
    val lcdParallelState: LcdDisplayState,
    val oledLines: List<String>,
    val buzzerStateByPin: Map<String, BuzzerState>
)

private fun round1(v: Double): Double = (v * 10.0).roundToInt() / 10.0
private fun round2(v: Double): Double = (v * 100.0).roundToInt() / 100.0

fun evaluateComponentBehavior(
    comp: PlacedComponent,
    def: ComponentDefinition,
    ctx: NetEvaluationContext
): ComponentRuntimeState {
    val prev = comp.runtimeState
    val nl = ctx.netlist

    return when (def.model) {
        "led", "custom_led" -> {
            val vA = nl.getPinVoltage(comp.instanceId, "A")
            val vK = nl.getPinVoltage(comp.instanceId, "K")
            val pwmA = nl.getPinPwm(comp.instanceId, "A")
            val vf = comp.params.forwardVoltage ?: def.params.forwardVoltage ?: 2.0
            if (vA != null && vK != null) {
                val diff = vA - vK
                if (diff >= vf - 0.2) {
                    val factor = min(1.0, max(0.15, (diff - vf + 0.5) / 2.5))
                    val duty = if (pwmA > 0.0 && pwmA < 1.0) pwmA else 1.0
                    val brightness = min(1.0, factor * duty)
                    var ma = round1(((diff - vf) / 0.22) * duty)
                    if (ma < 1.0) ma = round1(12.0 * duty)
                    prev.copy(brightness = brightness, voltageDrop = min(diff, vf), currentMa = ma)
                } else {
                    prev.copy(brightness = 0.0, voltageDrop = max(0.0, diff), currentMa = 0.0)
                }
            } else {
                prev.copy(brightness = 0.0, currentMa = 0.0)
            }
        }

        "led_rgb" -> {
            val vGnd = nl.getPinVoltage(comp.instanceId, "GND")
            fun evalChan(pin: String): Int {
                val v = nl.getPinVoltage(comp.instanceId, pin)
                val pwm = nl.getPinPwm(comp.instanceId, pin)
                return if (v != null && vGnd != null && v - vGnd >= 1.6) {
                    val duty = if (pwm > 0.0 && pwm < 1.0) pwm else 1.0
                    (255.0 * duty).roundToInt()
                } else 0
            }
            val r = evalChan("R")
            val g = evalChan("G")
            val b = evalChan("B")
            prev.copy(
                rgb = listOf(r, g, b),
                brightness = maxOf(r, g, b) / 255.0,
                currentMa = round1(((r + g + b) / 255.0) * 15.0)
            )
        }

        "resistor" -> {
            val v1 = nl.getPinVoltage(comp.instanceId, "P1")
            val v2 = nl.getPinVoltage(comp.instanceId, "P2")
            val r = max(1.0, comp.params.resistanceOhm ?: def.params.resistanceOhm ?: 220.0)
            if (v1 != null && v2 != null) {
                val dv = abs(v1 - v2)
                prev.copy(voltageDrop = round2(dv), currentMa = round2((dv / r) * 1000.0))
            } else {
                prev.copy(voltageDrop = 0.0, currentMa = 0.0)
            }
        }

        "potentiometer" -> {
            val pct = prev.knobPct
            prev.copy(voltageDrop = round2((pct / 100.0) * ctx.boardVoltage))
        }

        "ldr" -> {
            val pct = prev.lightPct
            prev.copy(voltageDrop = round2((pct / 100.0) * ctx.boardVoltage))
        }

        "buzzer" -> {
            val posPin = def.pins.getOrNull(0)?.name ?: "+"
            val negPin = def.pins.getOrNull(1)?.name ?: "-"
            val vPos = nl.getPinVoltage(comp.instanceId, posPin)
            val vNeg = nl.getPinVoltage(comp.instanceId, negPin)
            val boardPin = nl.getBoardPinForCompPin(comp.instanceId, posPin)
            val toneState = boardPin?.let { ctx.buzzerStateByPin[it] }
            if (toneState != null && toneState.on && vNeg != null && vNeg < 1.0) {
                prev.copy(buzzerOn = true, buzzerFreq = toneState.freq, currentMa = 18.0)
            } else if (vPos != null && vNeg != null && vPos - vNeg >= 2.2) {
                val freq = comp.params.defaultFreqHz ?: def.params.defaultFreqHz ?: 2000.0
                prev.copy(buzzerOn = true, buzzerFreq = freq, currentMa = 22.0)
            } else {
                prev.copy(buzzerOn = false, buzzerFreq = 0.0, currentMa = 0.0)
            }
        }

        "servo" -> {
            val vcc = nl.getPinVoltage(comp.instanceId, "VCC")
            val gnd = nl.getPinVoltage(comp.instanceId, "GND")
            val sigBoardPin = nl.getBoardPinForCompPin(comp.instanceId, "SIG")
            if (vcc != null && vcc >= 3.0 && gnd != null && gnd < 1.0 && sigBoardPin != null) {
                val targetAngle = ctx.servoAnglesByPin[sigBoardPin]
                if (targetAngle != null) prev.copy(angleDeg = targetAngle, currentMa = 45.0) else prev
            } else {
                prev.copy(currentMa = 0.0)
            }
        }

        "dc_motor" -> {
            val vcc = nl.getPinVoltage(comp.instanceId, "VCC")
            val gnd = nl.getPinVoltage(comp.instanceId, "GND")
            val in1 = nl.getPinVoltage(comp.instanceId, "IN1") ?: 0.0
            val in2 = nl.getPinVoltage(comp.instanceId, "IN2") ?: 0.0
            val enaPwm = nl.getPinPwm(comp.instanceId, "ENA")
            val enaV = nl.getPinVoltage(comp.instanceId, "ENA")
            val speedScale = if (enaV != null) {
                if (enaV > 1.5) (if (enaPwm > 0.0 && enaPwm < 1.0) enaPwm else 1.0) else 0.0
            } else 1.0
            val maxRpm = comp.params.maxRpm ?: 240.0
            if (vcc != null && vcc >= 3.0 && gnd != null && gnd < 1.0) {
                when {
                    in1 > 2.0 && in2 < 1.0 -> prev.copy(
                        rpm = (maxRpm * speedScale).roundToInt().toDouble(),
                        currentMa = (110.0 * speedScale).roundToInt().toDouble()
                    )
                    in2 > 2.0 && in1 < 1.0 -> prev.copy(
                        rpm = -(maxRpm * speedScale).roundToInt().toDouble(),
                        currentMa = (110.0 * speedScale).roundToInt().toDouble()
                    )
                    else -> prev.copy(rpm = 0.0, currentMa = 5.0)
                }
            } else {
                prev.copy(rpm = 0.0, currentMa = 0.0)
            }
        }

        "relay" -> {
            val vcc = nl.getPinVoltage(comp.instanceId, "VCC")
            val gnd = nl.getPinVoltage(comp.instanceId, "GND")
            val inV = nl.getPinVoltage(comp.instanceId, "IN")
            val powered = vcc != null && vcc >= 3.0 && gnd != null && gnd < 1.0
            val closed = powered && inV != null && inV >= 2.2
            prev.copy(relayClosed = closed, currentMa = if (closed) 65.0 else if (powered) 2.0 else 0.0)
        }

        "ultrasonic" -> {
            val vcc = nl.getPinVoltage(comp.instanceId, "VCC")
            val gnd = nl.getPinVoltage(comp.instanceId, "GND")
            val powered = vcc != null && vcc >= 3.0 && gnd != null && gnd < 1.0
            prev.copy(currentMa = if (powered) 15.0 else 0.0)
        }

        "dht11" -> {
            val vcc = nl.getPinVoltage(comp.instanceId, "VCC")
            val gnd = nl.getPinVoltage(comp.instanceId, "GND")
            val powered = vcc != null && vcc >= 3.0 && gnd != null && gnd < 1.0
            prev.copy(currentMa = if (powered) 2.5 else 0.0)
        }

        "pir" -> {
            val vcc = nl.getPinVoltage(comp.instanceId, "VCC")
            val gnd = nl.getPinVoltage(comp.instanceId, "GND")
            val powered = vcc != null && vcc >= 3.0 && gnd != null && gnd < 1.0
            prev.copy(currentMa = if (powered) (if (prev.motionDetected) 8.0 else 0.8) else 0.0)
        }

        "lcd_i2c" -> {
            val vcc = nl.getPinVoltage(comp.instanceId, "VCC")
            val gnd = nl.getPinVoltage(comp.instanceId, "GND")
            val powered = vcc != null && vcc >= 3.0 && gnd != null && gnd < 1.0
            if (powered) {
                prev.copy(
                    lcdLines = ctx.lcdI2cState.lines,
                    lcdBacklight = ctx.lcdI2cState.backlight,
                    currentMa = if (ctx.lcdI2cState.backlight) 24.0 else 4.0
                )
            } else {
                prev.copy(lcdLines = listOf("", ""), lcdBacklight = false, currentMa = 0.0)
            }
        }

        "lcd_parallel" -> {
            val vdd = nl.getPinVoltage(comp.instanceId, "VDD")
            val vss = nl.getPinVoltage(comp.instanceId, "VSS")
            val powered = vdd != null && vdd >= 3.0 && vss != null && vss < 1.0
            if (powered) {
                prev.copy(lcdLines = ctx.lcdParallelState.lines, lcdBacklight = true, currentMa = 20.0)
            } else {
                prev.copy(lcdLines = listOf("", ""), lcdBacklight = false, currentMa = 0.0)
            }
        }

        "oled_ssd1306" -> {
            val vcc = nl.getPinVoltage(comp.instanceId, "VCC")
            val gnd = nl.getPinVoltage(comp.instanceId, "GND")
            val powered = vcc != null && vcc >= 2.8 && gnd != null && gnd < 1.0
            if (powered) {
                prev.copy(oledLines = ctx.oledLines, currentMa = 14.0)
            } else {
                prev.copy(oledLines = emptyList(), currentMa = 0.0)
            }
        }

        "seven_seg" -> {
            val comV = nl.getPinVoltage(comp.instanceId, "COM")
            val segNames = listOf("A", "B", "C", "D", "E", "F", "G", "DP")
            var mask = 0
            var litCount = 0
            segNames.forEachIndexed { idx, seg ->
                val v = nl.getPinVoltage(comp.instanceId, seg)
                if (v != null && comV != null && v - comV >= 1.6) {
                    mask = mask or (1 shl idx)
                    litCount++
                }
            }
            prev.copy(sevenSegBits = mask, currentMa = litCount * 8.0)
        }

        "capacitor" -> {
            val p1 = def.pins.getOrNull(0)?.name ?: "P1"
            val p2 = def.pins.getOrNull(1)?.name ?: "P2"
            val v1 = nl.getPinVoltage(comp.instanceId, p1)
            val v2 = nl.getPinVoltage(comp.instanceId, p2)
            prev.copy(
                voltageDrop = if (v1 != null && v2 != null) round2(abs(v1 - v2)) else 0.0,
                currentMa = 0.0
            )
        }

        "diode" -> {
            val vA = nl.getPinVoltage(comp.instanceId, "A")
            val vK = nl.getPinVoltage(comp.instanceId, "K")
            val conducting = vA != null && vK != null && vA - vK >= 0.65
            prev.copy(
                voltageDrop = if (conducting) round2(vA - vK) else 0.0,
                currentMa = if (conducting) 15.0 else 0.0
            )
        }

        "transistor" -> {
            val vB = nl.getPinVoltage(comp.instanceId, "B")
            val vE = nl.getPinVoltage(comp.instanceId, "E")
            val conducting = vB != null && (vE == null || vB - vE >= 0.7)
            prev.copy(currentMa = if (conducting) 25.0 else 0.0)
        }

        "mosfet" -> {
            val vG = nl.getPinVoltage(comp.instanceId, "G")
            val vS = nl.getPinVoltage(comp.instanceId, "S")
            val conducting = vG != null && (vS == null || vG - vS >= 1.8)
            prev.copy(currentMa = if (conducting) 180.0 else 0.0)
        }

        "stepper" -> {
            val vcc = nl.getPinVoltage(comp.instanceId, "VCC")
            val gnd = nl.getPinVoltage(comp.instanceId, "GND")
            val in1 = if ((nl.getPinVoltage(comp.instanceId, "IN1") ?: 0.0) > 2.0) 1 else 0
            val in2 = if ((nl.getPinVoltage(comp.instanceId, "IN2") ?: 0.0) > 2.0) 1 else 0
            val in3 = if ((nl.getPinVoltage(comp.instanceId, "IN3") ?: 0.0) > 2.0) 1 else 0
            val in4 = if ((nl.getPinVoltage(comp.instanceId, "IN4") ?: 0.0) > 2.0) 1 else 0
            val activeCoils = in1 + in2 + in3 + in4
            if (vcc != null && vcc >= 3.0 && gnd != null && gnd < 1.0 && activeCoils > 0) {
                val phase = in1 + in2 * 2 + in3 * 4 + in4 * 8
                val stepDelta = if (phase % 2 == 0) 4.0 else 6.0
                prev.copy(angleDeg = (prev.angleDeg + stepDelta) % 360.0, currentMa = activeCoils * 45.0)
            } else {
                prev.copy(currentMa = 0.0)
            }
        }

        "tft_ili9341" -> {
            val vcc = nl.getPinVoltage(comp.instanceId, "VCC")
            val gnd = nl.getPinVoltage(comp.instanceId, "GND")
            val powered = vcc != null && vcc >= 2.8 && gnd != null && gnd < 1.0
            if (powered) {
                prev.copy(
                    tftLines = ctx.oledLines.ifEmpty { listOf("ILI9341 320x240", "SPI READY") },
                    lcdBacklight = true,
                    currentMa = 42.0
                )
            } else {
                prev.copy(tftLines = emptyList(), lcdBacklight = false, currentMa = 0.0)
            }
        }

        "battery" -> prev.copy(voltageDrop = comp.params.voltage ?: def.params.voltage ?: 9.0, currentMa = 0.0)
        "power_supply" -> prev.copy(voltageDrop = comp.params.railVoltage ?: def.params.railVoltage ?: 5.0, currentMa = 12.0)

        "bluetooth_hc05", "wifi_esp01" -> {
            val vcc = nl.getPinVoltage(comp.instanceId, "VCC")
            val gnd = nl.getPinVoltage(comp.instanceId, "GND")
            val powered = vcc != null && vcc >= 2.8 && gnd != null && gnd < 1.0
            prev.copy(currentMa = if (powered) (if (def.model == "wifi_esp01") 75.0 else 35.0) else 0.0)
        }

        "rfid_rc522" -> {
            val vcc = nl.getPinVoltage(comp.instanceId, "3.3V")
            val gnd = nl.getPinVoltage(comp.instanceId, "GND")
            val powered = vcc != null && vcc >= 2.5 && gnd != null && gnd < 1.0
            prev.copy(currentMa = if (powered) 18.0 else 0.0)
        }

        "ir_receiver" -> {
            val vcc = nl.getPinVoltage(comp.instanceId, "VCC")
            val gnd = nl.getPinVoltage(comp.instanceId, "GND")
            val powered = vcc != null && vcc >= 2.8 && gnd != null && gnd < 1.0
            prev.copy(currentMa = if (powered) 1.5 else 0.0)
        }

        else -> prev
    }
}
