package com.zer0.arduinosim.data

import com.zer0.arduinosim.model.ComponentDefinition
import com.zer0.arduinosim.model.ComponentDimensionsMm
import com.zer0.arduinosim.model.ComponentParams
import com.zer0.arduinosim.model.ComponentPinDef
import com.zer0.arduinosim.model.PinFunctionType

object BuiltinComponents {
    val ALL: List<ComponentDefinition> = listOf(
        ComponentDefinition(
            id = "led_red",
            name = "LED 5mm (Red)",
            nameMs = "LED 5mm (Merah)",
            category = "output",
            model = "led",
            width = 44f,
            height = 54f,
            dimensionsMm = ComponentDimensionsMm(5.0, 5.0, 8.6),
            pins = listOf(
                ComponentPinDef("A", 14f, 50f, PinFunctionType.INPUT, listOf("Anode (+)")),
                ComponentPinDef("K", 30f, 50f, PinFunctionType.GROUND, listOf("Cathode (-)"))
            ),
            params = ComponentParams(color = "#ef4444", forwardVoltage = 2.0)
        ),
        ComponentDefinition(
            id = "led_green",
            name = "LED 5mm (Green)",
            nameMs = "LED 5mm (Hijau)",
            category = "output",
            model = "led",
            width = 44f,
            height = 54f,
            dimensionsMm = ComponentDimensionsMm(5.0, 5.0, 8.6),
            pins = listOf(
                ComponentPinDef("A", 14f, 50f, PinFunctionType.INPUT, listOf("Anode (+)")),
                ComponentPinDef("K", 30f, 50f, PinFunctionType.GROUND, listOf("Cathode (-)"))
            ),
            params = ComponentParams(color = "#22c55e", forwardVoltage = 2.1)
        ),
        ComponentDefinition(
            id = "led_blue",
            name = "LED 5mm (Blue)",
            nameMs = "LED 5mm (Biru)",
            category = "output",
            model = "led",
            width = 44f,
            height = 54f,
            dimensionsMm = ComponentDimensionsMm(5.0, 5.0, 8.6),
            pins = listOf(
                ComponentPinDef("A", 14f, 50f, PinFunctionType.INPUT, listOf("Anode (+)")),
                ComponentPinDef("K", 30f, 50f, PinFunctionType.GROUND, listOf("Cathode (-)"))
            ),
            params = ComponentParams(color = "#3b82f6", forwardVoltage = 3.0)
        ),
        ComponentDefinition(
            id = "led_rgb",
            name = "RGB LED (Common Cathode)",
            nameMs = "LED RGB",
            category = "output",
            model = "led_rgb",
            width = 64f,
            height = 56f,
            dimensionsMm = ComponentDimensionsMm(5.0, 5.0, 8.6),
            pins = listOf(
                ComponentPinDef("R", 8f, 52f, PinFunctionType.INPUT, listOf("Red Anode")),
                ComponentPinDef("GND", 24f, 52f, PinFunctionType.GROUND, listOf("Common Cathode")),
                ComponentPinDef("G", 40f, 52f, PinFunctionType.INPUT, listOf("Green Anode")),
                ComponentPinDef("B", 56f, 52f, PinFunctionType.INPUT, listOf("Blue Anode"))
            ),
            params = ComponentParams(commonCathode = true)
        ),
        ComponentDefinition(
            id = "resistor",
            name = "Resistor 1/4W",
            nameMs = "Perintang 1/4W",
            category = "passive",
            model = "resistor",
            width = 64f,
            height = 28f,
            dimensionsMm = ComponentDimensionsMm(6.5, 2.3, 2.3),
            pins = listOf(
                ComponentPinDef("P1", 8f, 14f, PinFunctionType.PASSIVE),
                ComponentPinDef("P2", 56f, 14f, PinFunctionType.PASSIVE)
            ),
            params = ComponentParams(resistanceOhm = 220.0)
        ),
        ComponentDefinition(
            id = "capacitor_electrolytic",
            name = "Electrolytic Capacitor 100µF",
            nameMs = "Kapasitor Elektrolit 100µF",
            category = "passive",
            model = "capacitor",
            width = 44f,
            height = 56f,
            dimensionsMm = ComponentDimensionsMm(6.3, 6.3, 11.0),
            pins = listOf(
                ComponentPinDef("+", 14f, 52f, PinFunctionType.INPUT, listOf("Anode (+)")),
                ComponentPinDef("-", 30f, 52f, PinFunctionType.GROUND, listOf("Cathode (-)"))
            ),
            params = ComponentParams(capacitanceUf = 100.0, voltageRating = 25.0, polarized = true)
        ),
        ComponentDefinition(
            id = "capacitor_ceramic",
            name = "Ceramic Capacitor 100nF (104)",
            nameMs = "Kapasitor Seramik 100nF",
            category = "passive",
            model = "capacitor",
            width = 44f,
            height = 48f,
            dimensionsMm = ComponentDimensionsMm(4.5, 2.5, 5.0),
            pins = listOf(
                ComponentPinDef("P1", 14f, 44f, PinFunctionType.PASSIVE),
                ComponentPinDef("P2", 30f, 44f, PinFunctionType.PASSIVE)
            ),
            params = ComponentParams(capacitanceUf = 0.1, voltageRating = 50.0, polarized = false)
        ),
        ComponentDefinition(
            id = "diode_1n4007",
            name = "1N4007 Rectifier Diode",
            nameMs = "Diod 1N4007",
            category = "passive",
            model = "diode",
            width = 64f,
            height = 28f,
            dimensionsMm = ComponentDimensionsMm(5.2, 2.7, 2.7),
            pins = listOf(
                ComponentPinDef("A", 8f, 14f, PinFunctionType.INPUT, listOf("Anode")),
                ComponentPinDef("K", 56f, 14f, PinFunctionType.OUTPUT, listOf("Cathode (Band)"))
            ),
            params = ComponentParams(forwardVoltage = 0.7)
        ),
        ComponentDefinition(
            id = "transistor_npn",
            name = "2N2222 NPN Transistor (TO-92)",
            nameMs = "Transistor NPN 2N2222",
            category = "passive",
            model = "transistor",
            width = 54f,
            height = 52f,
            dimensionsMm = ComponentDimensionsMm(4.8, 3.8, 4.8),
            pins = listOf(
                ComponentPinDef("E", 11f, 48f, PinFunctionType.GROUND, listOf("Emitter")),
                ComponentPinDef("B", 27f, 48f, PinFunctionType.INPUT, listOf("Base")),
                ComponentPinDef("C", 43f, 48f, PinFunctionType.OUTPUT, listOf("Collector"))
            ),
            params = ComponentParams(gainHfe = 100.0)
        ),
        ComponentDefinition(
            id = "mosfet_n",
            name = "IRLZ44N N-MOSFET (TO-220)",
            nameMs = "MOSFET Saluran-N IRLZ44N",
            category = "actuator",
            model = "mosfet",
            width = 60f,
            height = 62f,
            dimensionsMm = ComponentDimensionsMm(10.2, 4.5, 15.6),
            pins = listOf(
                ComponentPinDef("G", 14f, 58f, PinFunctionType.INPUT, listOf("Gate")),
                ComponentPinDef("D", 30f, 58f, PinFunctionType.OUTPUT, listOf("Drain")),
                ComponentPinDef("S", 46f, 58f, PinFunctionType.GROUND, listOf("Source"))
            ),
            params = ComponentParams(vgsThreshold = 1.8)
        ),
        ComponentDefinition(
            id = "potentiometer",
            name = "Potentiometer 10kΩ",
            nameMs = "Potensiometer 10kΩ",
            category = "input",
            model = "potentiometer",
            width = 60f,
            height = 66f,
            dimensionsMm = ComponentDimensionsMm(17.0, 17.0, 22.0),
            accuracy = "approximate",
            pins = listOf(
                ComponentPinDef("VCC", 14f, 62f, PinFunctionType.POWER),
                ComponentPinDef("SIG", 30f, 62f, PinFunctionType.ANALOG),
                ComponentPinDef("GND", 46f, 62f, PinFunctionType.GROUND)
            ),
            params = ComponentParams(maxOhm = 10000.0, knobPct = 50.0)
        ),
        ComponentDefinition(
            id = "ldr",
            name = "LDR Photoresistor (GL5528)",
            nameMs = "Sensor Cahaya (LDR)",
            category = "sensor",
            model = "ldr",
            width = 56f,
            height = 52f,
            dimensionsMm = ComponentDimensionsMm(5.0, 4.0, 2.0),
            pins = listOf(
                ComponentPinDef("VCC", 12f, 48f, PinFunctionType.POWER),
                ComponentPinDef("SIG", 44f, 48f, PinFunctionType.ANALOG)
            ),
            params = ComponentParams(lightPct = 60.0)
        ),
        ComponentDefinition(
            id = "pushbutton",
            name = "Tactile Pushbutton (6x6mm)",
            nameMs = "Butang Tekan Taktil",
            category = "input",
            model = "pushbutton",
            width = 52f,
            height = 52f,
            dimensionsMm = ComponentDimensionsMm(6.0, 6.0, 5.0),
            pins = listOf(
                ComponentPinDef("1A", 10f, 12f, PinFunctionType.PASSIVE),
                ComponentPinDef("2A", 42f, 12f, PinFunctionType.PASSIVE),
                ComponentPinDef("1B", 10f, 40f, PinFunctionType.PASSIVE),
                ComponentPinDef("2B", 42f, 40f, PinFunctionType.PASSIVE)
            ),
            params = ComponentParams(activeLow = true)
        ),
        ComponentDefinition(
            id = "toggleswitch",
            name = "SPDT Toggle Switch",
            nameMs = "Suis Togol SPDT",
            category = "input",
            model = "toggleswitch",
            width = 54f,
            height = 52f,
            dimensionsMm = ComponentDimensionsMm(13.0, 8.0, 18.0),
            accuracy = "approximate",
            pins = listOf(
                ComponentPinDef("L", 11f, 48f, PinFunctionType.PASSIVE),
                ComponentPinDef("COM", 27f, 48f, PinFunctionType.PASSIVE),
                ComponentPinDef("R", 43f, 48f, PinFunctionType.PASSIVE)
            ),
            params = ComponentParams(toggled = false)
        ),
        ComponentDefinition(
            id = "buzzer_active",
            name = "Buzzer (Active 5V)",
            nameMs = "Buzzer Aktif",
            category = "output",
            model = "buzzer",
            width = 52f,
            height = 54f,
            dimensionsMm = ComponentDimensionsMm(12.0, 12.0, 9.5),
            pins = listOf(
                ComponentPinDef("+", 10f, 50f, PinFunctionType.INPUT),
                ComponentPinDef("-", 42f, 50f, PinFunctionType.GROUND)
            ),
            params = ComponentParams(active = true, defaultFreqHz = 2400.0)
        ),
        ComponentDefinition(
            id = "buzzer_passive",
            name = "Piezo Buzzer (Passive)",
            nameMs = "Buzzer Pasif",
            category = "output",
            model = "buzzer",
            width = 52f,
            height = 54f,
            dimensionsMm = ComponentDimensionsMm(12.0, 12.0, 8.5),
            pins = listOf(
                ComponentPinDef("SIG", 10f, 50f, PinFunctionType.INPUT),
                ComponentPinDef("GND", 42f, 50f, PinFunctionType.GROUND)
            ),
            params = ComponentParams(active = false, defaultFreqHz = 1000.0)
        ),
        ComponentDefinition(
            id = "servo_sg90",
            name = "Servo TowerPro SG90",
            nameMs = "Motor Servo SG90",
            category = "actuator",
            model = "servo",
            width = 84f,
            height = 66f,
            dimensionsMm = ComponentDimensionsMm(22.2, 11.8, 31.0),
            pins = listOf(
                ComponentPinDef("GND", 26f, 62f, PinFunctionType.GROUND),
                ComponentPinDef("VCC", 42f, 62f, PinFunctionType.POWER),
                ComponentPinDef("SIG", 58f, 62f, PinFunctionType.INPUT)
            ),
            params = ComponentParams(minAngle = 0.0, maxAngle = 180.0)
        ),
        ComponentDefinition(
            id = "dc_motor_l298n",
            name = "DC Motor + L298N Driver",
            nameMs = "Motor DC + L298N",
            category = "actuator",
            model = "dc_motor",
            width = 96f,
            height = 72f,
            dimensionsMm = ComponentDimensionsMm(43.0, 43.0, 27.0),
            pins = listOf(
                ComponentPinDef("VCC", 16f, 68f, PinFunctionType.POWER),
                ComponentPinDef("GND", 32f, 68f, PinFunctionType.GROUND),
                ComponentPinDef("IN1", 48f, 68f, PinFunctionType.INPUT),
                ComponentPinDef("IN2", 64f, 68f, PinFunctionType.INPUT),
                ComponentPinDef("ENA", 80f, 68f, PinFunctionType.INPUT)
            ),
            params = ComponentParams(maxRpm = 240.0)
        ),
        ComponentDefinition(
            id = "stepper_28byj48",
            name = "28BYJ-48 Stepper + ULN2003",
            nameMs = "Motor Stepper 28BYJ-48 + ULN2003",
            category = "actuator",
            model = "stepper",
            width = 106f,
            height = 76f,
            dimensionsMm = ComponentDimensionsMm(35.0, 32.0, 29.0),
            accuracy = "approximate",
            pins = listOf(
                ComponentPinDef("VCC", 13f, 72f, PinFunctionType.POWER),
                ComponentPinDef("GND", 29f, 72f, PinFunctionType.GROUND),
                ComponentPinDef("IN1", 45f, 72f, PinFunctionType.INPUT),
                ComponentPinDef("IN2", 61f, 72f, PinFunctionType.INPUT),
                ComponentPinDef("IN3", 77f, 72f, PinFunctionType.INPUT),
                ComponentPinDef("IN4", 93f, 72f, PinFunctionType.INPUT)
            ),
            params = ComponentParams(stepsPerRev = 2048)
        ),
        ComponentDefinition(
            id = "relay",
            name = "5V Songle Relay Module",
            nameMs = "Modul Relay 5V",
            category = "actuator",
            model = "relay",
            width = 78f,
            height = 62f,
            dimensionsMm = ComponentDimensionsMm(50.5, 26.0, 18.5),
            pins = listOf(
                ComponentPinDef("VCC", 23f, 58f, PinFunctionType.POWER),
                ComponentPinDef("GND", 39f, 58f, PinFunctionType.GROUND),
                ComponentPinDef("IN", 55f, 58f, PinFunctionType.INPUT)
            ),
            params = ComponentParams(activeHigh = true)
        ),
        ComponentDefinition(
            id = "hcsr04",
            name = "HC-SR04 Ultrasonic Sensor",
            nameMs = "Sensor Ultrasonik HC-SR04",
            category = "sensor",
            model = "ultrasonic",
            width = 102f,
            height = 64f,
            dimensionsMm = ComponentDimensionsMm(45.0, 20.0, 15.0),
            pins = listOf(
                ComponentPinDef("VCC", 27f, 60f, PinFunctionType.POWER),
                ComponentPinDef("TRIG", 43f, 60f, PinFunctionType.INPUT),
                ComponentPinDef("ECHO", 59f, 60f, PinFunctionType.OUTPUT),
                ComponentPinDef("GND", 75f, 60f, PinFunctionType.GROUND)
            ),
            params = ComponentParams(maxDistanceCm = 400.0, noiseCm = 0.3, distanceCm = 42.0)
        ),
        ComponentDefinition(
            id = "dht11",
            name = "DHT11 Temp & Humidity",
            nameMs = "Sensor Suhu DHT11",
            category = "sensor",
            model = "dht11",
            width = 68f,
            height = 66f,
            dimensionsMm = ComponentDimensionsMm(15.5, 12.0, 5.5),
            pins = listOf(
                ComponentPinDef("VCC", 18f, 62f, PinFunctionType.POWER),
                ComponentPinDef("DATA", 34f, 62f, PinFunctionType.BIDIRECTIONAL),
                ComponentPinDef("GND", 50f, 62f, PinFunctionType.GROUND)
            ),
            params = ComponentParams(temperatureC = 28.0, humidityPct = 65.0)
        ),
        ComponentDefinition(
            id = "pir",
            name = "HC-SR501 PIR Motion Sensor",
            nameMs = "Sensor Gerakan PIR",
            category = "sensor",
            model = "pir",
            width = 72f,
            height = 66f,
            dimensionsMm = ComponentDimensionsMm(32.0, 24.0, 25.0),
            pins = listOf(
                ComponentPinDef("VCC", 20f, 62f, PinFunctionType.POWER),
                ComponentPinDef("OUT", 36f, 62f, PinFunctionType.OUTPUT),
                ComponentPinDef("GND", 52f, 62f, PinFunctionType.GROUND)
            ),
            params = ComponentParams(motionDetected = false)
        ),
        ComponentDefinition(
            id = "lcd_i2c",
            name = "LCD 16x2 (I2C PCF8574)",
            nameMs = "LCD 16x2 (I2C)",
            category = "display",
            model = "lcd_i2c",
            width = 152f,
            height = 76f,
            dimensionsMm = ComponentDimensionsMm(80.0, 36.0, 19.0),
            pins = listOf(
                ComponentPinDef("GND", 24f, 72f, PinFunctionType.GROUND),
                ComponentPinDef("VCC", 56f, 72f, PinFunctionType.POWER),
                ComponentPinDef("SDA", 88f, 72f, PinFunctionType.BIDIRECTIONAL),
                ComponentPinDef("SCL", 120f, 72f, PinFunctionType.INPUT)
            ),
            params = ComponentParams(address = "0x27", cols = 16, rows = 2)
        ),
        ComponentDefinition(
            id = "lcd_parallel",
            name = "LCD 16x2 (Parallel HD44780)",
            nameMs = "LCD 16x2 (Selari)",
            category = "display",
            model = "lcd_parallel",
            width = 156f,
            height = 82f,
            dimensionsMm = ComponentDimensionsMm(80.0, 36.0, 12.5),
            pins = listOf(
                ComponentPinDef("VSS", 22f, 78f, PinFunctionType.GROUND),
                ComponentPinDef("VDD", 38f, 78f, PinFunctionType.POWER),
                ComponentPinDef("RS", 54f, 78f, PinFunctionType.INPUT),
                ComponentPinDef("E", 70f, 78f, PinFunctionType.INPUT),
                ComponentPinDef("D4", 86f, 78f, PinFunctionType.INPUT),
                ComponentPinDef("D5", 102f, 78f, PinFunctionType.INPUT),
                ComponentPinDef("D6", 118f, 78f, PinFunctionType.INPUT),
                ComponentPinDef("D7", 134f, 78f, PinFunctionType.INPUT)
            ),
            params = ComponentParams(cols = 16, rows = 2)
        ),
        ComponentDefinition(
            id = "oled_ssd1306",
            name = "0.96\" OLED SSD1306 (I2C)",
            nameMs = "OLED SSD1306 (I2C)",
            category = "display",
            model = "oled_ssd1306",
            width = 118f,
            height = 84f,
            dimensionsMm = ComponentDimensionsMm(27.3, 27.8, 4.3),
            pins = listOf(
                ComponentPinDef("GND", 35f, 80f, PinFunctionType.GROUND),
                ComponentPinDef("VCC", 51f, 80f, PinFunctionType.POWER),
                ComponentPinDef("SCL", 67f, 80f, PinFunctionType.INPUT),
                ComponentPinDef("SDA", 83f, 80f, PinFunctionType.BIDIRECTIONAL)
            ),
            params = ComponentParams(address = "0x3C", widthPx = 128, heightPx = 64)
        ),
        ComponentDefinition(
            id = "tft_ili9341",
            name = "2.4\" TFT SPI Display (ILI9341)",
            nameMs = "Paparan TFT SPI 2.4\" (ILI9341)",
            category = "display",
            model = "tft_ili9341",
            width = 144f,
            height = 104f,
            dimensionsMm = ComponentDimensionsMm(77.18, 42.72, 6.5),
            pins = listOf(
                ComponentPinDef("VCC", 16f, 100f, PinFunctionType.POWER),
                ComponentPinDef("GND", 32f, 100f, PinFunctionType.GROUND),
                ComponentPinDef("CS", 48f, 100f, PinFunctionType.INPUT),
                ComponentPinDef("RST", 64f, 100f, PinFunctionType.INPUT),
                ComponentPinDef("DC", 80f, 100f, PinFunctionType.INPUT),
                ComponentPinDef("MOSI", 96f, 100f, PinFunctionType.INPUT),
                ComponentPinDef("SCK", 112f, 100f, PinFunctionType.INPUT),
                ComponentPinDef("LED", 128f, 100f, PinFunctionType.POWER)
            ),
            params = ComponentParams(widthPx = 320, heightPx = 240)
        ),
        ComponentDefinition(
            id = "seven_seg",
            name = "7-Segment Display (5161AS)",
            nameMs = "Paparan 7-Segmen",
            category = "display",
            model = "seven_seg",
            width = 88f,
            height = 88f,
            dimensionsMm = ComponentDimensionsMm(19.0, 12.6, 8.0),
            pins = listOf(
                ComponentPinDef("A", 12f, 6f, PinFunctionType.INPUT),
                ComponentPinDef("B", 28f, 6f, PinFunctionType.INPUT),
                ComponentPinDef("COM", 44f, 6f, PinFunctionType.GROUND),
                ComponentPinDef("F", 60f, 6f, PinFunctionType.INPUT),
                ComponentPinDef("G", 76f, 6f, PinFunctionType.INPUT),
                ComponentPinDef("E", 12f, 82f, PinFunctionType.INPUT),
                ComponentPinDef("D", 28f, 82f, PinFunctionType.INPUT),
                ComponentPinDef("C", 60f, 82f, PinFunctionType.INPUT),
                ComponentPinDef("DP", 76f, 82f, PinFunctionType.INPUT)
            ),
            params = ComponentParams(commonCathode = true)
        ),
        ComponentDefinition(
            id = "keypad_4x4",
            name = "4x4 Matrix Keypad",
            nameMs = "Keypad Matriks 4x4",
            category = "input",
            model = "keypad_4x4",
            width = 136f,
            height = 118f,
            dimensionsMm = ComponentDimensionsMm(76.0, 69.0, 2.0),
            accuracy = "approximate",
            pins = listOf(
                ComponentPinDef("R1", 12f, 114f, PinFunctionType.PASSIVE),
                ComponentPinDef("R2", 28f, 114f, PinFunctionType.PASSIVE),
                ComponentPinDef("R3", 44f, 114f, PinFunctionType.PASSIVE),
                ComponentPinDef("R4", 60f, 114f, PinFunctionType.PASSIVE),
                ComponentPinDef("C1", 76f, 114f, PinFunctionType.PASSIVE),
                ComponentPinDef("C2", 92f, 114f, PinFunctionType.PASSIVE),
                ComponentPinDef("C3", 108f, 114f, PinFunctionType.PASSIVE),
                ComponentPinDef("C4", 124f, 114f, PinFunctionType.PASSIVE)
            )
        ),
        ComponentDefinition(
            id = "rfid_rc522",
            name = "RFID RC522 (13.56MHz SPI)",
            nameMs = "Modul RFID RC522 (SPI)",
            category = "sensor",
            model = "rfid_rc522",
            width = 116f,
            height = 82f,
            dimensionsMm = ComponentDimensionsMm(60.0, 40.0, 4.5),
            pins = listOf(
                ComponentPinDef("SDA", 10f, 78f, PinFunctionType.INPUT),
                ComponentPinDef("SCK", 26f, 78f, PinFunctionType.INPUT),
                ComponentPinDef("MOSI", 42f, 78f, PinFunctionType.INPUT),
                ComponentPinDef("MISO", 58f, 78f, PinFunctionType.OUTPUT),
                ComponentPinDef("GND", 74f, 78f, PinFunctionType.GROUND),
                ComponentPinDef("RST", 90f, 78f, PinFunctionType.INPUT),
                ComponentPinDef("3.3V", 106f, 78f, PinFunctionType.POWER)
            ),
            params = ComponentParams(uid = "A3 B4 19 0F")
        ),
        ComponentDefinition(
            id = "ir_vs1838b",
            name = "IR Receiver VS1838B",
            nameMs = "Penerima IR VS1838B",
            category = "sensor",
            model = "ir_receiver",
            width = 62f,
            height = 60f,
            dimensionsMm = ComponentDimensionsMm(7.4, 6.1, 5.5),
            pins = listOf(
                ComponentPinDef("OUT", 15f, 56f, PinFunctionType.OUTPUT),
                ComponentPinDef("GND", 31f, 56f, PinFunctionType.GROUND),
                ComponentPinDef("VCC", 47f, 56f, PinFunctionType.POWER)
            ),
            params = ComponentParams(protocol = "NEC")
        ),
        ComponentDefinition(
            id = "battery_9v",
            name = "9V Alkaline Battery",
            nameMs = "Bateri 9V (6LR61)",
            category = "power",
            model = "battery",
            width = 82f,
            height = 64f,
            dimensionsMm = ComponentDimensionsMm(48.5, 26.5, 17.5),
            pins = listOf(
                ComponentPinDef("+", 25f, 60f, PinFunctionType.POWER, listOf("+9V")),
                ComponentPinDef("-", 57f, 60f, PinFunctionType.GROUND, listOf("GND"))
            ),
            params = ComponentParams(voltage = 9.0)
        ),
        ComponentDefinition(
            id = "power_mb102",
            name = "MB102 Breadboard Power Supply",
            nameMs = "Bekalan Kuasa Breadboard MB102",
            category = "power",
            model = "power_supply",
            width = 90f,
            height = 62f,
            dimensionsMm = ComponentDimensionsMm(53.0, 32.0, 15.0),
            accuracy = "approximate",
            pins = listOf(
                ComponentPinDef("5V", 29f, 58f, PinFunctionType.POWER, listOf("5.0V Regulated")),
                ComponentPinDef("3.3V", 45f, 58f, PinFunctionType.POWER, listOf("3.3V Regulated")),
                ComponentPinDef("GND", 61f, 58f, PinFunctionType.GROUND, listOf("GND"))
            ),
            params = ComponentParams(railVoltage = 5.0)
        ),
        ComponentDefinition(
            id = "bt_hc05",
            name = "HC-05 Bluetooth Module",
            nameMs = "Modul Bluetooth HC-05",
            category = "comms",
            model = "bluetooth_hc05",
            width = 88f,
            height = 64f,
            dimensionsMm = ComponentDimensionsMm(37.3, 15.5, 3.2),
            pins = listOf(
                ComponentPinDef("VCC", 12f, 60f, PinFunctionType.POWER, listOf("3.6–6V")),
                ComponentPinDef("GND", 28f, 60f, PinFunctionType.GROUND, listOf("GND")),
                ComponentPinDef("TXD", 44f, 60f, PinFunctionType.OUTPUT, listOf("UART TX")),
                ComponentPinDef("RXD", 60f, 60f, PinFunctionType.INPUT, listOf("UART RX")),
                ComponentPinDef("EN", 76f, 60f, PinFunctionType.INPUT, listOf("AT Mode"))
            ),
            params = ComponentParams(baudRate = 9600)
        ),
        ComponentDefinition(
            id = "wifi_esp01",
            name = "ESP-01S WiFi Module (ESP8266)",
            nameMs = "Modul WiFi ESP-01S",
            category = "comms",
            model = "wifi_esp01",
            width = 78f,
            height = 60f,
            dimensionsMm = ComponentDimensionsMm(24.8, 14.3, 11.2),
            pins = listOf(
                ComponentPinDef("VCC", 15f, 56f, PinFunctionType.POWER, listOf("3.3V")),
                ComponentPinDef("GND", 31f, 56f, PinFunctionType.GROUND, listOf("GND")),
                ComponentPinDef("TX", 47f, 56f, PinFunctionType.OUTPUT, listOf("UART TX")),
                ComponentPinDef("RX", 63f, 56f, PinFunctionType.INPUT, listOf("UART RX"))
            ),
            params = ComponentParams(baudRate = 115200)
        )
    )
}
