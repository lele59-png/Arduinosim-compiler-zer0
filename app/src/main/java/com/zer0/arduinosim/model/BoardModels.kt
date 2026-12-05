package com.zer0.arduinosim.model

import kotlinx.serialization.KSerializer
import kotlinx.serialization.Serializable
import kotlinx.serialization.descriptors.PrimitiveKind
import kotlinx.serialization.descriptors.PrimitiveSerialDescriptor
import kotlinx.serialization.descriptors.SerialDescriptor
import kotlinx.serialization.encoding.Decoder
import kotlinx.serialization.encoding.Encoder
import kotlinx.serialization.json.JsonDecoder
import kotlinx.serialization.json.jsonPrimitive

object FlexStringSerializer : KSerializer<String> {
    override val descriptor: SerialDescriptor =
        PrimitiveSerialDescriptor("FlexString", PrimitiveKind.STRING)

    override fun deserialize(decoder: Decoder): String {
        return if (decoder is JsonDecoder) {
            decoder.decodeJsonElement().jsonPrimitive.content
        } else {
            decoder.decodeString()
        }
    }

    override fun serialize(encoder: Encoder, value: String) {
        encoder.encodeString(value)
    }
}

@Serializable
data class BoardUart(
    @Serializable(with = FlexStringSerializer::class)
    val tx: String,
    @Serializable(with = FlexStringSerializer::class)
    val rx: String
)

@Serializable
data class BoardI2c(
    @Serializable(with = FlexStringSerializer::class)
    val sda: String,
    @Serializable(with = FlexStringSerializer::class)
    val scl: String
)

@Serializable
data class BoardSpi(
    @Serializable(with = FlexStringSerializer::class)
    val mosi: String,
    @Serializable(with = FlexStringSerializer::class)
    val miso: String,
    @Serializable(with = FlexStringSerializer::class)
    val sck: String,
    @Serializable(with = FlexStringSerializer::class)
    val ss: String
)

@Serializable
data class BoardDimensionsMm(
    val length: Double,
    val width: Double,
    val height: Double,
    val pcbThickness: Double = 1.6
)

@Serializable
data class BoardDefinition(
    val id: String,
    val name: String,
    val family: String,
    val formFactor: String = "uno",
    val pcbColor: String = "#0B5D61",
    val usbType: String = "usb-b",
    val hasBarrelJack: Boolean = false,
    val antennaType: String = "none",
    val hasRfShield: Boolean = false,
    val rfShieldLabel: String? = null,
    val hasLedMatrix: Boolean = false,
    val hasCameraModule: Boolean = false,
    val hasMicroSd: Boolean = false,
    val accuracy: String = "verified",
    val accuracyNote: String? = null,
    val dimensionsMm: BoardDimensionsMm = BoardDimensionsMm(68.6, 53.4, 13.5),
    val fqbn: String,
    val mcu: String,
    val clockHz: Long,
    val flashKB: Int,
    val sramKB: Int,
    val voltage: Double,
    val adcBits: Int = 10,
    @Serializable(with = FlexStringSerializer::class)
    val ledBuiltin: String = "13",
    val digitalPins: List<@Serializable(with = FlexStringSerializer::class) String> = emptyList(),
    val analogPins: List<String> = emptyList(),
    val pwmPins: List<@Serializable(with = FlexStringSerializer::class) String> = emptyList(),
    val dacPins: List<@Serializable(with = FlexStringSerializer::class) String> = emptyList(),
    val i2c: BoardI2c = BoardI2c("A4", "A5"),
    val spi: BoardSpi = BoardSpi("11", "12", "13", "10"),
    val uart: List<BoardUart> = emptyList(),
    val connectivity: List<String> = emptyList()
) {
    val i2cPins: List<String> get() = listOf("SDA ${i2c.sda}", "SCL ${i2c.scl}")
    val spiPins: List<String> get() = listOf("SS ${spi.ss}", "MOSI ${spi.mosi}", "MISO ${spi.miso}", "SCK ${spi.sck}")
    val uartPins: List<String> get() = uart.mapIndexed { idx, u -> "UART$idx TX:${u.tx} RX:${u.rx}" }
    val defaultBaud: Int get() = if (family == "esp32") 115200 else 9600
}
