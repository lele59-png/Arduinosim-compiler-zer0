package com.zer0.arduinosim.data

import com.zer0.arduinosim.model.ArduinoLibrary
import com.zer0.arduinosim.model.LibrarySimStatus
import java.io.InputStream
import java.util.zip.ZipInputStream

object DefaultLibraries {
    val ALL: List<ArduinoLibrary> = listOf(
        ArduinoLibrary(
            id = "servo",
            name = "Servo",
            version = "1.2.1",
            author = "Arduino",
            category = "Actuators",
            headers = listOf("Servo.h"),
            simStatus = LibrarySimStatus.SIMULATED,
            descriptionMs = "Kawalan motor servo RC (SG90/MG996R) sehingga 180 darjah melalui PWM.",
            descriptionEn = "Control RC servo motors (SG90/MG996R) up to 180 degrees via PWM.",
            installed = true,
            availableVersion = "1.2.1",
            sampleSnippet = "#include <Servo.h>\nServo s; s.attach(9); s.write(90);"
        ),
        ArduinoLibrary(
            id = "liquidcrystal",
            name = "LiquidCrystal",
            version = "1.0.7",
            author = "Arduino",
            category = "Display",
            headers = listOf("LiquidCrystal.h"),
            simStatus = LibrarySimStatus.SIMULATED,
            descriptionMs = "Paparan aksara LCD 16x2 dalam mod selari 4-bit atau 8-bit.",
            descriptionEn = "Drive 16x2 character LCD displays in parallel 4-bit or 8-bit mode.",
            installed = true,
            availableVersion = "1.0.7",
            sampleSnippet = "#include <LiquidCrystal.h>\nLiquidCrystal lcd(12, 11, 5, 4, 3, 2);"
        ),
        ArduinoLibrary(
            id = "liquidcrystal_i2c",
            name = "LiquidCrystal_I2C",
            version = "1.1.2",
            author = "Frank de Brabander",
            category = "Display",
            headers = listOf("LiquidCrystal_I2C.h"),
            simStatus = LibrarySimStatus.SIMULATED,
            descriptionMs = "Paparan LCD 16x2 melalui bas I2C (PCF8574) dengan hanya 2 wayar SDA/SCL.",
            descriptionEn = "Drive 16x2 LCD displays over I2C (PCF8574) using only SDA/SCL.",
            installed = true,
            availableVersion = "1.1.4",
            sampleSnippet = "#include <LiquidCrystal_I2C.h>\nLiquidCrystal_I2C lcd(0x27, 16, 2);"
        ),
        ArduinoLibrary(
            id = "wire",
            name = "Wire",
            version = "1.0.0",
            author = "Arduino",
            category = "Communication",
            headers = listOf("Wire.h"),
            simStatus = LibrarySimStatus.SIMULATED,
            descriptionMs = "Protokol komunikasi bersiri I2C / TWI (Two-Wire Interface).",
            descriptionEn = "I2C / TWI (Two-Wire Interface) synchronous serial bus.",
            installed = true,
            availableVersion = "1.0.0",
            sampleSnippet = "#include <Wire.h>\nWire.begin();"
        ),
        ArduinoLibrary(
            id = "spi",
            name = "SPI",
            version = "1.0.0",
            author = "Arduino",
            category = "Communication",
            headers = listOf("SPI.h"),
            simStatus = LibrarySimStatus.SIMULATED,
            descriptionMs = "Komunikasi bas pantas Serial Peripheral Interface (MOSI, MISO, SCK, SS).",
            descriptionEn = "High-speed Serial Peripheral Interface (MOSI, MISO, SCK, SS).",
            installed = true,
            availableVersion = "1.0.0",
            sampleSnippet = "#include <SPI.h>\nSPI.begin();"
        ),
        ArduinoLibrary(
            id = "adafruit_gfx",
            name = "Adafruit_GFX",
            version = "1.11.9",
            author = "Adafruit",
            category = "Display",
            headers = listOf("Adafruit_GFX.h"),
            simStatus = LibrarySimStatus.SIMULATED,
            descriptionMs = "Teras grafik untuk melukis teks, piksel, garis, dan bentuk pada OLED/TFT.",
            descriptionEn = "Core graphics primitives for text, pixels, lines, and shapes on OLED/TFT.",
            installed = true,
            availableVersion = "1.11.11",
            sampleSnippet = "#include <Adafruit_GFX.h>"
        ),
        ArduinoLibrary(
            id = "adafruit_ssd1306",
            name = "Adafruit_SSD1306",
            version = "2.5.9",
            author = "Adafruit",
            category = "Display",
            headers = listOf("Adafruit_SSD1306.h"),
            simStatus = LibrarySimStatus.SIMULATED,
            descriptionMs = "Pemacu paparan OLED I2C/SPI 128x64 dengan penimbal piksel langsung.",
            descriptionEn = "Driver for 128x64 I2C/SPI OLED displays with live pixel framebuffer.",
            installed = true,
            availableVersion = "2.5.13",
            sampleSnippet = "#include <Adafruit_SSD1306.h>\nAdafruit_SSD1306 display(128, 64, &Wire, -1);"
        ),
        ArduinoLibrary(
            id = "dht_sensor",
            name = "DHT sensor library",
            version = "1.4.6",
            author = "Adafruit",
            category = "Sensors",
            headers = listOf("DHT.h", "DHT_U.h"),
            simStatus = LibrarySimStatus.SIMULATED,
            descriptionMs = "Bacaan suhu (°C/°F) dan kelembapan (%) daripada sensor DHT11/DHT22.",
            descriptionEn = "Read temperature (°C/°F) and humidity (%) from DHT11/DHT22 sensors.",
            installed = true,
            availableVersion = "1.4.6",
            sampleSnippet = "#include <DHT.h>\nDHT dht(2, DHT11); dht.begin();"
        ),
        ArduinoLibrary(
            id = "newping",
            name = "NewPing",
            version = "1.9.7",
            author = "Tim Eckel",
            category = "Sensors",
            headers = listOf("NewPing.h"),
            simStatus = LibrarySimStatus.SIMULATED,
            descriptionMs = "Pengukuran jarak ultrasonik HC-SR04 yang pantas (ping_cm()).",
            descriptionEn = "Fast HC-SR04 ultrasonic distance measurement (ping_cm()).",
            installed = true,
            availableVersion = "1.9.7",
            sampleSnippet = "#include <NewPing.h>\nNewPing sonar(9, 10, 400);"
        ),
        ArduinoLibrary(
            id = "mfrc522",
            name = "MFRC522",
            version = "1.4.11",
            author = "GithubCommunity",
            category = "Sensors",
            headers = listOf("MFRC522.h"),
            simStatus = LibrarySimStatus.SIMULATED,
            descriptionMs = "Pembaca kad RFID 13.56MHz RC522 melalui bas SPI.",
            descriptionEn = "13.56MHz RC522 RFID card reader over SPI bus.",
            installed = true,
            availableVersion = "1.4.11",
            sampleSnippet = "#include <MFRC522.h>\nMFRC522 rfid(10, 9);"
        ),
        ArduinoLibrary(
            id = "keypad",
            name = "Keypad",
            version = "3.1.1",
            author = "Mark Stanley",
            category = "Input",
            headers = listOf("Keypad.h"),
            simStatus = LibrarySimStatus.SIMULATED,
            descriptionMs = "Imbasan matriks kekunci 4x4 dan 4x3 untuk input PIN/menu.",
            descriptionEn = "4x4 and 4x3 matrix keypad scanning for PIN/menu entry.",
            installed = true,
            availableVersion = "3.1.1",
            sampleSnippet = "#include <Keypad.h>"
        ),
        ArduinoLibrary(
            id = "irremote",
            name = "IRremote",
            version = "4.3.1",
            author = "shirriff",
            category = "Sensors",
            headers = listOf("IRremote.h", "IRremote.hpp"),
            simStatus = LibrarySimStatus.SIMULATED,
            descriptionMs = "Penyahkodan isyarat inframerah NEC daripada penerima VS1838B.",
            descriptionEn = "NEC infrared signal decoding from VS1838B receiver.",
            installed = true,
            availableVersion = "4.4.0",
            sampleSnippet = "#include <IRremote.h>"
        ),
        ArduinoLibrary(
            id = "arduinojson",
            name = "ArduinoJson",
            version = "7.1.0",
            author = "Benoit Blanchon",
            category = "Data",
            headers = listOf("ArduinoJson.h"),
            simStatus = LibrarySimStatus.STUB,
            descriptionMs = "Penghuraian dan serialisasi JSON cekap memori untuk IoT (Stub API).",
            descriptionEn = "Memory-efficient JSON parsing and serialization for IoT (API Stub).",
            installed = false,
            availableVersion = "7.2.1",
            sampleSnippet = "#include <ArduinoJson.h>"
        ),
        ArduinoLibrary(
            id = "fastled",
            name = "FastLED",
            version = "3.7.0",
            author = "Daniel Garcia",
            category = "Display",
            headers = listOf("FastLED.h"),
            simStatus = LibrarySimStatus.STUB,
            descriptionMs = "Kawalan jalur LED beralamat WS2812B/NeoPixel (Stub API tanpa pemasaan masa nyata).",
            descriptionEn = "WS2812B/NeoPixel addressable LED control (API Stub without cycle-exact timing).",
            installed = false,
            availableVersion = "3.7.8",
            sampleSnippet = "#include <FastLED.h>"
        ),
        ArduinoLibrary(
            id = "wifi_esp",
            name = "WiFi (ESP32/ESP8266)",
            version = "2.0.0",
            author = "Espressif",
            category = "Communication",
            headers = listOf("WiFi.h", "ESP8266WiFi.h"),
            simStatus = LibrarySimStatus.UNSUPPORTED,
            descriptionMs = "Rangkaian WiFi perkakasan ESP32/ESP8266 memerlukan perkakasan sebenar atau pelayan jauh.",
            descriptionEn = "ESP32/ESP8266 hardware WiFi stack requires physical hardware or remote compile.",
            installed = false,
            availableVersion = "2.0.0",
            sampleSnippet = "#include <WiFi.h>"
        )
    )

    private val includeRegex = Regex("""^\s*#include\s*[<"]([^>"]+)[>"]""", RegexOption.MULTILINE)

    fun detectIncludesInCode(code: String): List<String> {
        return includeRegex.findAll(code)
            .map { it.groupValues[1].trim() }
            .distinct()
            .toList()
    }

    fun findLibraryForHeader(header: String, libraries: List<ArduinoLibrary>): ArduinoLibrary? {
        return libraries.find { lib ->
            lib.headers.any { it.equals(header, ignoreCase = true) }
        }
    }

    fun parseLibraryZip(fileName: String, inputStream: InputStream): ArduinoLibrary {
        val headerFiles = mutableListOf<String>()
        var propsText: String? = null

        ZipInputStream(inputStream).use { zis ->
            var entry = zis.nextEntry
            while (entry != null) {
                if (!entry.isDirectory) {
                    val name = entry.name
                    if (name.endsWith(".h", ignoreCase = true) || name.endsWith(".hpp", ignoreCase = true)) {
                        headerFiles.add(name.substringAfterLast('/'))
                    } else if (name.endsWith("library.properties", ignoreCase = true)) {
                        propsText = zis.readBytes().toString(Charsets.UTF_8)
                    }
                }
                zis.closeEntry()
                entry = zis.nextEntry
            }
        }

        val uniqueHeaders = headerFiles.filter { it.isNotBlank() }.distinct().take(6)
        require(uniqueHeaders.isNotEmpty()) { "NO_HEADERS" }

        var libName = fileName.replace(Regex("\\.zip$", RegexOption.IGNORE_CASE), "")
            .replace(Regex("-[\\d.]+$"), "")
        var version = "1.0.0"
        var author = "Custom (.zip)"
        var description = "Library dipasang daripada arkib .zip tempatan."

        propsText?.let { text ->
            fun prop(key: String): String? =
                Regex("""^$key\s*=\s*(.+)$""", RegexOption.MULTILINE)
                    .find(text)?.groupValues?.getOrNull(1)?.trim()

            libName = prop("name") ?: libName
            version = prop("version") ?: version
            author = prop("author") ?: author
            description = prop("sentence") ?: prop("paragraph") ?: description
        }

        val safeId = libName.lowercase().replace(Regex("[^a-z0-9]+"), "_")
        return ArduinoLibrary(
            id = "zip_${safeId}_${System.currentTimeMillis()}",
            name = libName,
            version = version,
            author = author,
            category = "Custom",
            headers = uniqueHeaders,
            simStatus = LibrarySimStatus.STUB,
            descriptionMs = description,
            descriptionEn = description,
            installed = true,
            availableVersion = version,
            isCustomZip = true
        )
    }
}
