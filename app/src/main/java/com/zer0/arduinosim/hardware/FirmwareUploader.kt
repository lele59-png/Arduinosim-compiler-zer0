package com.zer0.arduinosim.hardware

import android.content.Context
import android.util.Base64
import com.zer0.arduinosim.model.BoardDefinition
import com.zer0.arduinosim.model.SketchFileTab
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import java.io.BufferedReader
import java.io.InputStreamReader
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URL
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

data class HexPage(
    val address: Int,
    val data: ByteArray
)

data class ParsedHexFirmware(
    val totalBytes: Int,
    val pages128: List<HexPage>,
    val flatBinary: ByteArray,
    val baseAddress: Int
)

enum class UploadPhase {
    CONNECT,
    SYNC,
    FLASH,
    VERIFY,
    DONE,
    ERROR
}

data class UploadProgressEvent(
    val phase: UploadPhase,
    val pct: Int,
    val message: String
)

data class BoardMemoryReport(
    val chipName: String,
    val signatureHex: String,
    val protocol: String,
    val bootloaderInfo: String,
    val flashTotalBytes: Int,
    val flashUsedBytes: Int,
    val sramTotalBytes: Int,
    val sramDetail: String,
    val eepromTotalBytes: Int,
    val eepromUsedBytes: Int?,
    val flashHexPreview: String,
    val readAtMs: Long = System.currentTimeMillis()
)

@Serializable
data class RemoteCompileFilePayload(
    val name: String,
    val content: String
)

@Serializable
data class RemoteCompileRequest(
    val fqbn: String,
    val boardId: String,
    val files: List<RemoteCompileFilePayload>,
    val port: String? = null
)

@Serializable
data class RemoteCompileResponse(
    val success: Boolean = false,
    val hex: String? = null,
    val binBase64: String? = null,
    val binOffset: Int? = null,
    val fileName: String? = null,
    val stdout: String? = null,
    val stderr: String? = null,
    val flashBytes: Int? = null
)

object FirmwareUploader {
    private val json = Json {
        ignoreUnknownKeys = true
        encodeDefaults = false
    }

    fun parseIntelHex(hexText: String): ParsedHexFirmware {
        val lines = hexText
            .split(Regex("\\r?\\n"))
            .map { it.trim() }
            .filter { it.isNotEmpty() }

        val bytesMap = LinkedHashMap<Int, Int>()
        var upperBase = 0
        var minAddr = Int.MAX_VALUE
        var maxAddr = 0

        for (line in lines) {
            if (!line.startsWith(":")) continue
            val byteCount = line.substring(1, 3).toIntOrNull(16)
                ?: throw IllegalArgumentException("Format Intel HEX tidak sah.")
            val addr16 = line.substring(3, 7).toIntOrNull(16)
                ?: throw IllegalArgumentException("Format Intel HEX tidak sah.")
            val recType = line.substring(7, 9).toIntOrNull(16)
                ?: throw IllegalArgumentException("Format Intel HEX tidak sah.")

            var sum = 0
            var i = 1
            while (i + 1 < line.length) {
                sum += line.substring(i, i + 2).toIntOrNull(16) ?: 0
                i += 2
            }
            if ((sum and 0xFF) != 0) {
                throw IllegalArgumentException("Checksum Intel HEX gagal disahkan.")
            }

            when (recType) {
                0x00 -> {
                    for (idx in 0 until byteCount) {
                        val b = line.substring(9 + idx * 2, 11 + idx * 2).toInt(16)
                        val fullAddr = upperBase + addr16 + idx
                        bytesMap[fullAddr] = b
                        if (fullAddr < minAddr) minAddr = fullAddr
                        if (fullAddr > maxAddr) maxAddr = fullAddr
                    }
                }
                0x01 -> break
                0x02 -> upperBase = line.substring(9, 13).toInt(16) shl 4
                0x04 -> upperBase = line.substring(9, 13).toInt(16) shl 16
            }
        }

        if (bytesMap.isEmpty()) {
            throw IllegalArgumentException("Fail HEX kosong atau tiada rekod data.")
        }

        val baseAddress = if (minAddr == Int.MAX_VALUE) 0 else minAddr
        val alignedStart = floor(baseAddress / 128.0).toInt() * 128
        val totalBytes = maxAddr - alignedStart + 1
        val flatBinary = ByteArray(totalBytes) { 0xFF.toByte() }
        for ((addr, v) in bytesMap) {
            flatBinary[addr - alignedStart] = v.toByte()
        }

        val pages128 = mutableListOf<HexPage>()
        var offset = 0
        while (offset < totalBytes) {
            val page = ByteArray(128) { 0xFF.toByte() }
            val end = min(offset + 128, totalBytes)
            flatBinary.copyInto(page, destinationOffset = 0, startIndex = offset, endIndex = end)
            pages128.add(HexPage(alignedStart + offset, page))
            offset += 128
        }

        return ParsedHexFirmware(
            totalBytes = bytesMap.size,
            pages128 = pages128,
            flatBinary = flatBinary,
            baseAddress = alignedStart
        )
    }

    fun getDiagnosticBlinkHex(board: BoardDefinition): String {
        if (board.id == "mega2560") {
            return listOf(
                ":10000000279A089500000000000000000000000023",
                ":1000100080E890E0279A1F9A8FEF9FEF0197F1F748",
                ":060020000895F8CF0000B0",
                ":00000001FF"
            ).joinToString("\n")
        }
        return listOf(
            ":100000000C9420000C942A000C942A000C942A001E",
            ":1000400011241FBECFEFD8E0DEBFCDBF259A84E27F",
            ":1000500090E5A0E0B0E0189A8FEF9FEF0197F1F7DE",
            ":080060000197D9F7F0CF00004A",
            ":00000001FF"
        ).joinToString("\n")
    }

    fun buildRp2040Uf2(firmware: ByteArray, startAddress: Long = 0x10000000L): ByteArray {
        val payloadSize = 256
        val numBlocks = max(1, ceil(firmware.size.toDouble() / payloadSize).toInt())
        val out = ByteArray(numBlocks * 512)
        val view = ByteBuffer.wrap(out).order(ByteOrder.LITTLE_ENDIAN)

        for (i in 0 until numBlocks) {
            val off = i * 512
            view.putInt(off + 0, 0x0A324655)
            view.putInt(off + 4, 0x9E5D5157.toInt())
            view.putInt(off + 8, 0x00002000)
            view.putInt(off + 12, (startAddress + i * payloadSize).toInt())
            view.putInt(off + 16, payloadSize)
            view.putInt(off + 20, i)
            view.putInt(off + 24, numBlocks)
            view.putInt(off + 28, 0xE48BFF56.toInt())
            val start = i * payloadSize
            val end = min(start + payloadSize, firmware.size)
            if (start < firmware.size) {
                firmware.copyInto(out, destinationOffset = off + 32, startIndex = start, endIndex = end)
            }
            view.putInt(off + 508, 0x0AB16F30)
        }
        return out
    }

    private fun decodeAvrSignature(sig: ByteArray): String {
        if (sig.size < 3) return "Tidak diketahui"
        val hex = sig.take(3).joinToString(" ") { b ->
            "0x" + (b.toInt() and 0xFF).toString(16).uppercase().padStart(2, '0')
        }
        val b0 = sig[0].toInt() and 0xFF
        val b1 = sig[1].toInt() and 0xFF
        val b2 = sig[2].toInt() and 0xFF
        return when {
            b0 == 0x1E && b1 == 0x95 && b2 == 0x0F -> "ATmega328P ($hex)"
            b0 == 0x1E && b1 == 0x98 && b2 == 0x01 -> "ATmega2560 ($hex)"
            b0 == 0x1E && b1 == 0x95 && b2 == 0x87 -> "ATmega32U4 ($hex)"
            else -> "AVR ($hex)"
        }
    }

    suspend fun flashAvrStk500v1(
        driver: UsbSerialDriver,
        context: Context,
        firmware: ParsedHexFirmware,
        baudRate: Int,
        onProgress: (UploadProgressEvent) -> Unit
    ) = withContext(Dispatchers.IO) {
        onProgress(UploadProgressEvent(UploadPhase.CONNECT, 5, "Membuka port USB OTG pada $baudRate baud..."))
        driver.open(context, baudRate)
        try {
            onProgress(UploadProgressEvent(UploadPhase.SYNC, 12, "Menghantar isyarat reset DTR/RTS ke bootloader..."))
            driver.setSignals(dtr = false, rts = false)
            delay(160)
            driver.setSignals(dtr = true, rts = true)
            delay(220)
            driver.drainInputBuffer()

            var synced = false
            for (attempt in 1..6) {
                driver.write(byteArrayOf(0x30, 0x20))
                val resp = driver.readBytes(2, 240)
                if (resp.size >= 2 && resp[0] == 0x14.toByte() && resp[1] == 0x10.toByte()) {
                    synced = true
                    break
                }
                delay(120)
            }

            if (!synced) {
                throw IllegalStateException(
                    "Bootloader STK500v1 tidak bertindak balas. Pastikan board ialah Uno/Nano (Optiboot), baud betul (115200 atau 57600), dan tiada aplikasi lain menggunakan port."
                )
            }

            driver.write(byteArrayOf(0x75, 0x20))
            val sigResp = driver.readBytes(5, 300)
            var sigLabel = "Bootloader Disahkan"
            if (sigResp.size >= 5 && sigResp[0] == 0x14.toByte() && sigResp[4] == 0x10.toByte()) {
                sigLabel = decodeAvrSignature(sigResp.copyOfRange(1, 4))
            }
            onProgress(UploadProgressEvent(UploadPhase.SYNC, 22, "Disegerakkan dengan cip: $sigLabel"))

            driver.write(byteArrayOf(0x50, 0x20))
            val enterResp = driver.readBytes(2, 300)
            if (enterResp.size < 2 || enterResp[0] != 0x14.toByte() || enterResp[1] != 0x10.toByte()) {
                throw IllegalStateException("Gagal memasuki mod pengaturcaraan (STK_ENTER_PROGMODE).")
            }

            val totalPages = firmware.pages128.size
            for ((idx, page) in firmware.pages128.withIndex()) {
                val wordAddr = page.address shr 1
                val addrL = (wordAddr and 0xFF).toByte()
                val addrH = ((wordAddr shr 8) and 0xFF).toByte()

                driver.write(byteArrayOf(0x55, addrL, addrH, 0x20))
                val addrAck = driver.readBytes(2, 350)
                if (addrAck.size < 2 || addrAck[0] != 0x14.toByte() || addrAck[1] != 0x10.toByte()) {
                    throw IllegalStateException("Gagal menetapkan alamat flash pada halaman ${idx + 1}.")
                }

                val pkt = ByteArray(5 + page.data.size)
                pkt[0] = 0x64
                pkt[1] = ((page.data.size shr 8) and 0xFF).toByte()
                pkt[2] = (page.data.size and 0xFF).toByte()
                pkt[3] = 0x46 // 'F'
                page.data.copyInto(pkt, destinationOffset = 4)
                pkt[pkt.size - 1] = 0x20

                driver.write(pkt)
                val progAck = driver.readBytes(2, 600)
                if (progAck.size < 2 || progAck[0] != 0x14.toByte() || progAck[1] != 0x10.toByte()) {
                    throw IllegalStateException("Ralat menulis halaman flash ${idx + 1}/$totalPages.")
                }

                val pct = 25 + (((idx + 1).toFloat() / totalPages) * 70f).roundToInt()
                onProgress(
                    UploadProgressEvent(
                        UploadPhase.FLASH,
                        pct,
                        "Menulis Flash: halaman ${idx + 1}/$totalPages (${page.data.size * (idx + 1)} B)"
                    )
                )
            }

            driver.write(byteArrayOf(0x51, 0x20))
            driver.readBytes(2, 300)

            onProgress(
                UploadProgressEvent(
                    UploadPhase.DONE,
                    100,
                    "Muat naik selesai! ${firmware.totalBytes} bait ditulis ke $sigLabel."
                )
            )
        } finally {
            driver.close()
        }
    }

    private fun slipEncode(raw: ByteArray): ByteArray {
        val out = ArrayList<Byte>(raw.size + 8)
        out.add(0xC0.toByte())
        for (b in raw) {
            val ub = b.toInt() and 0xFF
            when (ub) {
                0xC0 -> {
                    out.add(0xDB.toByte())
                    out.add(0xDC.toByte())
                }
                0xDB -> {
                    out.add(0xDB.toByte())
                    out.add(0xDD.toByte())
                }
                else -> out.add(b)
            }
        }
        out.add(0xC0.toByte())
        return out.toByteArray()
    }

    private fun buildEspCommandPacket(op: Int, data: ByteArray, checksum: Int = 0): ByteArray {
        val pkt = ByteArray(8 + data.size)
        val dv = ByteBuffer.wrap(pkt).order(ByteOrder.LITTLE_ENDIAN)
        pkt[0] = 0x00
        pkt[1] = op.toByte()
        dv.putShort(2, data.size.toShort())
        dv.putInt(4, checksum)
        data.copyInto(pkt, destinationOffset = 8)
        return slipEncode(pkt)
    }

    private fun computeEspChecksum(data: ByteArray): Int {
        var cs = 0xEF
        for (b in data) {
            cs = cs xor (b.toInt() and 0xFF)
        }
        return cs and 0xFF
    }

    private data class SlipResponse(
        val ok: Boolean,
        val status: Int,
        val err: Int,
        val raw: ByteArray
    )

    private fun readSlipResponse(
        driver: UsbSerialDriver,
        expectedOp: Int,
        timeoutMs: Long
    ): SlipResponse {
        val buf = ArrayList<Byte>(64)
        var inFrame = false
        var escaping = false
        val deadline = System.currentTimeMillis() + timeoutMs

        while (System.currentTimeMillis() < deadline) {
            val remaining = deadline - System.currentTimeMillis()
            if (remaining <= 0) break
            val bInt = driver.readAvailableByte(min(40L, remaining)) ?: continue
            val b = bInt and 0xFF

            if (b == 0xC0) {
                if (inFrame && buf.size >= 8) {
                    val decoded = buf.toByteArray()
                    val dir = decoded[0].toInt() and 0xFF
                    val op = decoded[1].toInt() and 0xFF
                    if (dir == 0x01 && op == expectedOp) {
                        val payloadLen = (decoded[2].toInt() and 0xFF) or ((decoded[3].toInt() and 0xFF) shl 8)
                        val statusIdx = 8 + max(0, payloadLen - 2)
                        val status = decoded.getOrNull(statusIdx)?.let { it.toInt() and 0xFF } ?: 0
                        val err = decoded.getOrNull(statusIdx + 1)?.let { it.toInt() and 0xFF } ?: 0
                        return SlipResponse(status == 0, status, err, decoded)
                    }
                    buf.clear()
                }
                inFrame = true
                escaping = false
                buf.clear()
                continue
            }
            if (!inFrame) continue
            if (escaping) {
                val decodedByte = when (b) {
                    0xDC -> 0xC0.toByte()
                    0xDD -> 0xDB.toByte()
                    else -> b.toByte()
                }
                buf.add(decodedByte)
                escaping = false
            } else if (b == 0xDB) {
                escaping = true
            } else {
                buf.add(b.toByte())
            }
        }
        return SlipResponse(ok = false, status = -1, err = -1, raw = ByteArray(0))
    }

    private suspend fun enterEspBootloaderSync(
        driver: UsbSerialDriver,
        onProgress: (UploadProgressEvent) -> Unit
    ) {
        onProgress(UploadProgressEvent(UploadPhase.SYNC, 12, "Mengaktifkan mod muat turun IO0/EN..."))
        driver.setSignals(dtr = false, rts = true)
        delay(110)
        driver.setSignals(dtr = true, rts = false)
        delay(60)
        driver.setSignals(dtr = false, rts = false)
        delay(80)
        driver.drainInputBuffer()

        val syncPayload = ByteArray(36) { 0x55 }
        syncPayload[0] = 0x07
        syncPayload[1] = 0x07
        syncPayload[2] = 0x12
        syncPayload[3] = 0x20
        val syncFrame = buildEspCommandPacket(0x08, syncPayload)

        var ok = false
        for (i in 0 until 6) {
            driver.write(syncFrame)
            val resp = readSlipResponse(driver, 0x08, 300)
            if (resp.ok || resp.raw.isNotEmpty()) {
                ok = true
                break
            }
            delay(100)
        }

        if (!ok) {
            throw IllegalStateException(
                "Bootloader ESP tidak membalas. Tekan & tahan butang BOOT/FLASH semasa sambungan dimulakan."
            )
        }
        delay(80)
        driver.drainInputBuffer()
    }

    suspend fun probeEspBootloader(
        driver: UsbSerialDriver,
        context: Context,
        onProgress: (UploadProgressEvent) -> Unit
    ) = withContext(Dispatchers.IO) {
        onProgress(UploadProgressEvent(UploadPhase.CONNECT, 5, "Membuka port ESP pada 115200 baud..."))
        driver.open(context, 115200)
        try {
            enterEspBootloaderSync(driver, onProgress)
            onProgress(
                UploadProgressEvent(
                    UploadPhase.DONE,
                    100,
                    "Cip ESP32/ESP8266 ROM Bootloader berjaya dikesan dan disegerakkan!"
                )
            )
        } finally {
            driver.close()
        }
    }

    private data class AvrChipSpec(
        val name: String,
        val flashBytes: Int,
        val sramBytes: Int,
        val eepromBytes: Int
    )

    private fun lookupAvrSpec(b0: Int, b1: Int, b2: Int): AvrChipSpec = when {
        b0 == 0x1E && b1 == 0x95 && b2 == 0x0F -> AvrChipSpec("ATmega328P", 32768, 2048, 1024)
        b0 == 0x1E && b1 == 0x95 && b2 == 0x14 -> AvrChipSpec("ATmega328", 32768, 2048, 1024)
        b0 == 0x1E && b1 == 0x98 && b2 == 0x01 -> AvrChipSpec("ATmega2560", 262144, 8192, 4096)
        b0 == 0x1E && b1 == 0x95 && b2 == 0x87 -> AvrChipSpec("ATmega32U4", 32768, 2560, 1024)
        b0 == 0x1E && b1 == 0x94 && b2 == 0x06 -> AvrChipSpec("ATmega168", 16384, 1024, 512)
        b0 == 0x1E && b1 == 0x96 && b2 == 0x51 -> AvrChipSpec("ATmega4809", 49152, 6144, 256)
        else -> AvrChipSpec(
            "AVR (0x${b0.toString(16)} 0x${b1.toString(16)} 0x${b2.toString(16)})",
            32768,
            2048,
            1024
        )
    }

    private fun formatHexPreview(bytes: ByteArray): String {
        if (bytes.isEmpty()) return "(Tiada data dibaca)"
        val lines = mutableListOf<String>()
        val limit = min(bytes.size, 64)
        for (row in 0 until limit step 16) {
            val addr = row.toString(16).uppercase().padStart(4, '0')
            val hex = (row until min(row + 16, limit)).joinToString(" ") { idx ->
                (bytes[idx].toInt() and 0xFF).toString(16).uppercase().padStart(2, '0')
            }
            lines.add("0x$addr: $hex")
        }
        return lines.joinToString("\n")
    }

    private fun readStkParameter(driver: UsbSerialDriver, param: Int): Int? {
        driver.write(byteArrayOf(0x41, param.toByte(), 0x20))
        val resp = driver.readBytes(3, 220)
        return if (resp.size >= 3 && resp[0] == 0x14.toByte() && resp[2] == 0x10.toByte()) {
            resp[1].toInt() and 0xFF
        } else null
    }

    private fun readEspRegister(driver: UsbSerialDriver, address: Int): Int? {
        val payload = ByteArray(4)
        ByteBuffer.wrap(payload).order(ByteOrder.LITTLE_ENDIAN).putInt(0, address)
        driver.write(buildEspCommandPacket(0x0A, payload)) // ESP_READ_REG
        val resp = readSlipResponse(driver, 0x0A, 350)
        if (!resp.ok || resp.raw.size < 8) return null
        return ((resp.raw[4].toInt() and 0xFF)) or
            ((resp.raw[5].toInt() and 0xFF) shl 8) or
            ((resp.raw[6].toInt() and 0xFF) shl 16) or
            ((resp.raw[7].toInt() and 0xFF) shl 24)
    }

    suspend fun readBoardMemoryOtg(
        driver: UsbSerialDriver,
        context: Context,
        board: BoardDefinition,
        baudHint: Int,
        onProgress: (UploadProgressEvent) -> Unit
    ): BoardMemoryReport = withContext(Dispatchers.IO) {
        val isEsp = board.family == "esp32" || board.id == "esp8266"
        if (isEsp) {
            onProgress(UploadProgressEvent(UploadPhase.CONNECT, 10, "Membuka USB OTG ESP pada 115200 baud..."))
            driver.open(context, 115200)
            try {
                enterEspBootloaderSync(driver, onProgress)
                onProgress(UploadProgressEvent(UploadPhase.SYNC, 35, "Membaca daftar cip & memori ROM ESP..."))

                val chipMagic = readEspRegister(driver, 0x40001000) ?: 0
                val efuse0 = readEspRegister(driver, 0x3FF5A004) ?: 0
                val efuse1 = readEspRegister(driver, 0x3FF5A008) ?: 0
                val esp8266ChipId = if (chipMagic == 0) readEspRegister(driver, 0x60000078) else null

                val (chipName, sramBytes, defaultFlashBytes) = when (chipMagic) {
                    0x00F01D83 -> Triple("ESP32 (Xtensa LX6)", 520 * 1024, 4 * 1024 * 1024)
                    0x000007C6 -> Triple("ESP32-S2 (Xtensa LX7)", 320 * 1024, 4 * 1024 * 1024)
                    0x09000000, 0x00000009 -> Triple("ESP32-S3 (Xtensa LX7)", 512 * 1024, 8 * 1024 * 1024)
                    0x6921506F, 0x1B31506F -> Triple("ESP32-C3 (RISC-V)", 400 * 1024, 4 * 1024 * 1024)
                    else -> if (board.id == "esp8266" || esp8266ChipId != null) {
                        Triple("ESP8266EX", 80 * 1024, 4 * 1024 * 1024)
                    } else {
                        Triple(board.mcu, board.sramKB * 1024, board.flashKB * 1024)
                    }
                }

                // Attach SPI flash & read Flash JEDEC ID register if accessible
                driver.write(buildEspCommandPacket(0x0D, ByteArray(8)))
                readSlipResponse(driver, 0x0D, 400)
                val spiRdStatus = readEspRegister(driver, 0x3FF42010)

                val sigHex = "Magic=0x${chipMagic.toUInt().toString(16).uppercase().padStart(8, '0')} · eFuse=0x${efuse0.toUInt().toString(16).uppercase()}"
                val previewBytes = ByteBuffer.allocate(16).order(ByteOrder.LITTLE_ENDIAN)
                    .putInt(chipMagic).putInt(efuse0).putInt(efuse1).putInt(spiRdStatus ?: 0).array()

                val report = BoardMemoryReport(
                    chipName = chipName,
                    signatureHex = sigHex,
                    protocol = "ESP SLIP ROM",
                    bootloaderInfo = "ROM Bootloader Synced (115200 baud)",
                    flashTotalBytes = defaultFlashBytes,
                    flashUsedBytes = (board.flashKB * 1024).coerceAtMost(defaultFlashBytes),
                    sramTotalBytes = sramBytes,
                    sramDetail = "IRAM + DRAM (${sramBytes / 1024} KB SRAM fizikal)",
                    eepromTotalBytes = 4096,
                    eepromUsedBytes = null,
                    flashHexPreview = formatHexPreview(previewBytes)
                )
                onProgress(UploadProgressEvent(UploadPhase.DONE, 100, "Memori $chipName berjaya dibaca melalui OTG!"))
                return@withContext report
            } finally {
                driver.close()
            }
        }

        // AVR STK500v1 Memory Reader (Signature, Bootloader, Flash Pages, EEPROM)
        val baudsToTry = listOf(baudHint, 115200, 57600).distinct()
        var activeBaud = baudHint
        var synced = false

        for (b in baudsToTry) {
            onProgress(UploadProgressEvent(UploadPhase.CONNECT, 10, "Menyambung ke bootloader AVR pada $b baud..."))
            driver.open(context, b)
            try {
                driver.setSignals(dtr = false, rts = false)
                delay(150)
                driver.setSignals(dtr = true, rts = true)
                delay(220)
                driver.drainInputBuffer()

                for (attempt in 1..4) {
                    driver.write(byteArrayOf(0x30, 0x20))
                    val resp = driver.readBytes(2, 200)
                    if (resp.size >= 2 && resp[0] == 0x14.toByte() && resp[1] == 0x10.toByte()) {
                        synced = true
                        activeBaud = b
                        break
                    }
                    delay(90)
                }
            } catch (e: Exception) {
                driver.close()
                if (b == baudsToTry.last()) throw e
                continue
            }
            if (synced) break
            driver.close()
        }

        if (!synced) {
            throw IllegalStateException("Bootloader board AVR tidak bertindak balas melalui OTG (cuba baud $baudsToTry).")
        }

        try {
            driver.write(byteArrayOf(0x75, 0x20))
            val sigResp = driver.readBytes(5, 300)
            val b0 = sigResp.getOrNull(1)?.toInt()?.and(0xFF) ?: 0x1E
            val b1 = sigResp.getOrNull(2)?.toInt()?.and(0xFF) ?: 0x95
            val b2 = sigResp.getOrNull(3)?.toInt()?.and(0xFF) ?: 0x0F
            val spec = lookupAvrSpec(b0, b1, b2)
            val sigHex = listOf(b0, b1, b2).joinToString(" ") {
                "0x" + it.toString(16).uppercase().padStart(2, '0')
            }

            val hwVer = readStkParameter(driver, 0x80) ?: 0
            val swMaj = readStkParameter(driver, 0x81) ?: 0
            val swMin = readStkParameter(driver, 0x82) ?: 0
            val bootInfo = "Optiboot / STK500v1 v$swMaj.$swMin (HW $hwVer · $activeBaud baud)"

            onProgress(UploadProgressEvent(UploadPhase.SYNC, 25, "Cip ${spec.name} ($sigHex) dikesan. Membaca halaman Flash..."))

            driver.write(byteArrayOf(0x50, 0x20)) // STK_ENTER_PROGMODE
            driver.readBytes(2, 300)

            val pageSize = 128
            val maxPagesToScan = min(spec.flashBytes / pageSize, 256)
            var usedFlashBytes = 0
            var consecutiveBlankPages = 0
            var firstPagePreview = ByteArray(0)

            for (p in 0 until maxPagesToScan) {
                val byteAddr = p * pageSize
                val wordAddr = byteAddr shr 1
                driver.write(byteArrayOf(0x55, (wordAddr and 0xFF).toByte(), ((wordAddr shr 8) and 0xFF).toByte(), 0x20))
                val addrAck = driver.readBytes(2, 220)
                if (addrAck.size < 2 || addrAck[0] != 0x14.toByte() || addrAck[1] != 0x10.toByte()) break

                driver.write(byteArrayOf(0x74, 0x00, pageSize.toByte(), 0x46, 0x20)) // STK_READ_PAGE 'F'
                val raw = driver.readBytes(pageSize + 2, 350)
                if (raw.size < pageSize + 2 || raw[0] != 0x14.toByte() || raw[pageSize + 1] != 0x10.toByte()) {
                    break
                }
                val pageData = raw.copyOfRange(1, 1 + pageSize)
                if (p == 0) firstPagePreview = pageData

                val nonBlank = pageData.count { (it.toInt() and 0xFF) != 0xFF }
                if (nonBlank > 0) {
                    usedFlashBytes += pageSize
                    consecutiveBlankPages = 0
                } else {
                    consecutiveBlankPages++
                    if (p >= 8 && consecutiveBlankPages >= 4) {
                        break // Rest of user application flash is erased (0xFF)
                    }
                }

                if (p % 8 == 0) {
                    val pct = 30 + ((p.toFloat() / maxPagesToScan) * 55f).roundToInt()
                    onProgress(UploadProgressEvent(UploadPhase.VERIFY, pct, "Membaca Flash OTG: ${byteAddr} B..."))
                }
            }

            // Probe EEPROM first 128 bytes cleanly (Optiboot may not implement 'E', so fallback gracefully)
            var eepromUsed: Int? = null
            driver.write(byteArrayOf(0x55, 0x00, 0x00, 0x20))
            val eAck = driver.readBytes(2, 200)
            if (eAck.size >= 2 && eAck[0] == 0x14.toByte() && eAck[1] == 0x10.toByte()) {
                driver.write(byteArrayOf(0x74, 0x00, 0x40, 0x45, 0x20)) // 64 bytes EEPROM 'E'
                val eRaw = driver.readBytes(66, 250)
                if (eRaw.size >= 66 && eRaw[0] == 0x14.toByte() && eRaw[65] == 0x10.toByte()) {
                    eepromUsed = eRaw.copyOfRange(1, 65).count { (it.toInt() and 0xFF) != 0xFF }
                }
            }

            driver.write(byteArrayOf(0x51, 0x20)) // STK_LEAVE_PROGMODE
            driver.readBytes(2, 220)

            val report = BoardMemoryReport(
                chipName = spec.name,
                signatureHex = sigHex,
                protocol = "AVR STK500v1",
                bootloaderInfo = bootInfo,
                flashTotalBytes = spec.flashBytes,
                flashUsedBytes = usedFlashBytes.coerceAtMost(spec.flashBytes),
                sramTotalBytes = spec.sramBytes,
                sramDetail = "${spec.sramBytes} B SRAM (${spec.sramBytes / 1024.0} KB) + ${spec.eepromBytes} B EEPROM",
                eepromTotalBytes = spec.eepromBytes,
                eepromUsedBytes = eepromUsed,
                flashHexPreview = formatHexPreview(firstPagePreview)
            )
            onProgress(UploadProgressEvent(UploadPhase.DONE, 100, "Bacaan Flash & SRAM ${spec.name} selesai (${usedFlashBytes}/${spec.flashBytes} B digunakan)!"))
            return@withContext report
        } finally {
            driver.close()
        }
    }

    suspend fun flashEspSlip(
        driver: UsbSerialDriver,
        context: Context,
        binBytes: ByteArray,
        flashOffset: Int,
        onProgress: (UploadProgressEvent) -> Unit
    ) = withContext(Dispatchers.IO) {
        if (binBytes.isEmpty()) {
            throw IllegalArgumentException("Fail binari .bin ESP kosong.")
        }

        onProgress(UploadProgressEvent(UploadPhase.CONNECT, 5, "Membuka port USB OTG ESP pada 115200 baud..."))
        driver.open(context, 115200)
        try {
            enterEspBootloaderSync(driver, onProgress)
            onProgress(
                UploadProgressEvent(
                    UploadPhase.SYNC,
                    20,
                    "Disegerakkan dengan ESP ROM Bootloader (${binBytes.size} B @ 0x${flashOffset.toString(16)})"
                )
            )

            // ESP_SPI_ATTACH (0x0D)
            driver.write(buildEspCommandPacket(0x0D, ByteArray(8)))
            readSlipResponse(driver, 0x0D, 600)

            // ESP_FLASH_BEGIN (0x02)
            val blockSize = 1024
            val numBlocks = ceil(binBytes.size.toDouble() / blockSize).toInt()
            val eraseSize = numBlocks * blockSize
            val beginPayload = ByteArray(16)
            ByteBuffer.wrap(beginPayload).order(ByteOrder.LITTLE_ENDIAN).apply {
                putInt(0, eraseSize)
                putInt(4, numBlocks)
                putInt(8, blockSize)
                putInt(12, flashOffset)
            }

            onProgress(
                UploadProgressEvent(
                    UploadPhase.FLASH,
                    25,
                    "Memadam & menyediakan flash SPI ($numBlocks blok @ 0x${flashOffset.toString(16)})..."
                )
            )
            driver.write(buildEspCommandPacket(0x02, beginPayload))
            val beginAck = readSlipResponse(driver, 0x02, 12000)
            if (!beginAck.ok) {
                throw IllegalStateException("Gagal memulakan penulisan Flash ESP (status ${beginAck.status}, err ${beginAck.err}).")
            }

            // Stream 1024-byte packets via ESP_FLASH_DATA (0x03)
            for (seq in 0 until numBlocks) {
                val start = seq * blockSize
                val end = min(start + blockSize, binBytes.size)
                val chunk = ByteArray(blockSize) { 0xFF.toByte() }
                binBytes.copyInto(chunk, destinationOffset = 0, startIndex = start, endIndex = end)

                val pktData = ByteArray(16 + blockSize)
                ByteBuffer.wrap(pktData).order(ByteOrder.LITTLE_ENDIAN).apply {
                    putInt(0, blockSize)
                    putInt(4, seq)
                    putInt(8, 0)
                    putInt(12, 0)
                }
                chunk.copyInto(pktData, destinationOffset = 16)

                val cs = computeEspChecksum(chunk)
                driver.write(buildEspCommandPacket(0x03, pktData, cs))
                val dataAck = readSlipResponse(driver, 0x03, 2500)
                if (!dataAck.ok) {
                    throw IllegalStateException("Ralat menulis blok ESP ${seq + 1}/$numBlocks (err ${dataAck.err}).")
                }

                val pct = 28 + (((seq + 1).toFloat() / numBlocks) * 68f).roundToInt()
                onProgress(
                    UploadProgressEvent(
                        UploadPhase.FLASH,
                        pct,
                        "Menulis Flash ESP: blok ${seq + 1}/$numBlocks (${min(binBytes.size, (seq + 1) * blockSize)}/${binBytes.size} B)"
                    )
                )
            }

            // ESP_FLASH_END (0x04)
            val endPayload = ByteArray(4)
            driver.write(buildEspCommandPacket(0x04, endPayload))
            readSlipResponse(driver, 0x04, 800)

            // Reset pulse
            driver.setSignals(dtr = false, rts = true)
            delay(60)
            driver.setSignals(dtr = false, rts = false)

            onProgress(
                UploadProgressEvent(
                    UploadPhase.DONE,
                    100,
                    "Muat naik ESP selesai! ${binBytes.size} bait ditulis ke 0x${flashOffset.toString(16)} dan board dimulakan semula."
                )
            )
        } finally {
            driver.close()
        }
    }

    fun decodeBase64Bytes(b64: String): ByteArray {
        val clean = b64.replace(Regex("\\s+"), "")
        return Base64.decode(clean, Base64.DEFAULT)
    }

    suspend fun compileViaArduinoCliBridge(
        bridgeUrl: String,
        board: BoardDefinition,
        files: List<SketchFileTab>
    ): RemoteCompileResponse = postBridgeRequest(
        endpoint = "${bridgeUrl.trimEnd('/')}/compile",
        payload = RemoteCompileRequest(
            fqbn = board.fqbn,
            boardId = board.id,
            files = files.map { RemoteCompileFilePayload(it.name, it.content) }
        ),
        label = "arduino-cli"
    )

    suspend fun uploadViaArduinoCliBridge(
        bridgeUrl: String,
        board: BoardDefinition,
        files: List<SketchFileTab>,
        portPath: String
    ): RemoteCompileResponse = postBridgeRequest(
        endpoint = "${bridgeUrl.trimEnd('/')}/upload",
        payload = RemoteCompileRequest(
            fqbn = board.fqbn,
            boardId = board.id,
            files = files.map { RemoteCompileFilePayload(it.name, it.content) },
            port = portPath
        ),
        label = "arduino-cli upload"
    )

    private suspend fun postBridgeRequest(
        endpoint: String,
        payload: RemoteCompileRequest,
        label: String
    ): RemoteCompileResponse = withContext(Dispatchers.IO) {
        val conn = (URL(endpoint).openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            connectTimeout = 8000
            readTimeout = 60000
            doOutput = true
            setRequestProperty("Content-Type", "application/json")
        }
        try {
            OutputStreamWriter(conn.outputStream, Charsets.UTF_8).use { writer ->
                writer.write(json.encodeToString(payload))
            }
            val code = conn.responseCode
            val stream = if (code in 200..299) conn.inputStream else conn.errorStream
            val body = stream?.let { BufferedReader(InputStreamReader(it, Charsets.UTF_8)).readText() } ?: ""
            if (code !in 200..299) {
                throw IllegalStateException("Pelayan $label memulangkan ralat HTTP $code: $body")
            }
            json.decodeFromString(RemoteCompileResponse.serializer(), body)
        } finally {
            conn.disconnect()
        }
    }

    val TERMUX_ARDUINO_CLI_BRIDGE_SCRIPT: String = """
        #!/usr/bin/env python3
        # Simpan sebagai arduino_bridge.py & jalankan di Termux/PC:
        # pkg install arduino-cli python && python3 arduino_bridge.py
        import http.server, json, os, subprocess, tempfile, base64

        class Handler(http.server.BaseHTTPRequestHandler):
            def _cors(self):
                self.send_header("Access-Control-Allow-Origin", "*")
                self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")
                self.send_header("Access-Control-Allow-Headers", "Content-Type")
            def do_OPTIONS(self):
                self.send_response(204); self._cors(); self.end_headers()
            def do_POST(self):
                if self.path not in ("/compile", "/upload"):
                    self.send_response(404); self.end_headers(); return
                body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
                fqbn = body.get("fqbn", "arduino:avr:uno")
                port = body.get("port", "")
                with tempfile.TemporaryDirectory() as tmp:
                    sk = os.path.join(tmp, "sketch")
                    os.makedirs(sk, exist_ok=True)
                    for idx, f in enumerate(body.get("files", [])):
                        name = "sketch.ino" if idx == 0 else os.path.basename(f["name"])
                        with open(os.path.join(sk, name), "w") as out: out.write(f["content"])
                    build_dir = os.path.join(tmp, "build")
                    cmd = ["arduino-cli", "compile", "--fqbn", fqbn, "--output-dir", build_dir]
                    if self.path == "/upload" and port:
                        cmd += ["--upload", "-p", port]
                    cmd.append(sk)
                    p = subprocess.run(cmd, capture_output=True, text=True)
                    hex_data, bin_b64, bin_offset, out_name = None, None, 0x10000, None
                    files = sorted(os.listdir(build_dir)) if os.path.exists(build_dir) else []
                    for fn in files:
                        fp = os.path.join(build_dir, fn)
                        if fn.endswith(".ino.hex") or (fn.endswith(".hex") and not fn.endswith(".with_bootloader.hex")):
                            hex_data = open(fp).read(); out_name = fn
                        elif fn.endswith(".merged.bin"):
                            bin_b64 = base64.b64encode(open(fp, "rb").read()).decode(); bin_offset = 0x0; out_name = fn; break
                        elif fn.endswith(".ino.bin") and bin_b64 is None:
                            bin_b64 = base64.b64encode(open(fp, "rb").read()).decode(); bin_offset = 0x10000; out_name = fn
                    self.send_response(200); self._cors(); self.send_header("Content-Type", "application/json"); self.end_headers()
                    self.wfile.write(json.dumps({
                        "success": p.returncode == 0,
                        "hex": hex_data,
                        "binBase64": bin_b64,
                        "binOffset": bin_offset,
                        "fileName": out_name,
                        "stdout": p.stdout,
                        "stderr": p.stderr
                    }).encode())

        http.server.HTTPServer(("127.0.0.1", 8765), Handler).serve_forever()
    """.trimIndent()
}
