package com.zer0.arduinosim.hardware

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.hardware.usb.UsbConstants
import android.hardware.usb.UsbDevice
import android.hardware.usb.UsbDeviceConnection
import android.hardware.usb.UsbEndpoint
import android.hardware.usb.UsbInterface
import android.hardware.usb.UsbManager
import android.os.Build
import androidx.core.content.ContextCompat
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread
import kotlin.coroutines.resume

enum class UsbChipDriver {
    CDC_ACM,
    CH340,
    CP210X,
    FTDI
}

data class UsbDeviceSummary(
    val deviceId: Int,
    val deviceName: String,
    val vendorId: Int,
    val productId: Int,
    val chip: UsbChipDriver
)

class UsbSerialDriver {
    companion object {
        private const val ACTION_USB_PERMISSION = "com.zer0.arduinosim.USB_PERMISSION"
        private const val VID_CH340 = 0x1A86
        private const val VID_CP210X = 0x10C4
        private const val VID_FTDI = 0x0403
    }

    @Volatile private var connection: UsbDeviceConnection? = null
    @Volatile private var dataInterface: UsbInterface? = null
    @Volatile private var controlInterface: UsbInterface? = null
    @Volatile private var inEndpoint: UsbEndpoint? = null
    @Volatile private var outEndpoint: UsbEndpoint? = null
    @Volatile private var activeDevice: UsbDevice? = null
    @Volatile private var activeDriver: UsbChipDriver = UsbChipDriver.CDC_ACM
    @Volatile private var reading = false

    private var readerThread: Thread? = null
    private var dtrState = false
    private var rtsState = false

    private val incomingBytes = LinkedBlockingQueue<Int>()
    private val _serialFlow = MutableSharedFlow<ByteArray>(extraBufferCapacity = 64)
    val serialFlow: SharedFlow<ByteArray> = _serialFlow.asSharedFlow()

    val isConnected: Boolean
        get() = connection != null && activeDevice != null

    fun isSupported(context: Context): Boolean {
        val manager = context.getSystemService(Context.USB_SERVICE) as? UsbManager
        return manager != null
    }

    fun listSupportedDevices(context: Context): List<UsbDeviceSummary> {
        val manager = context.getSystemService(Context.USB_SERVICE) as? UsbManager ?: return emptyList()
        return manager.deviceList.values.mapNotNull { dev ->
            if (findDataInterface(dev) == null) return@mapNotNull null
            UsbDeviceSummary(
                deviceId = dev.deviceId,
                deviceName = dev.productName ?: dev.deviceName,
                vendorId = dev.vendorId,
                productId = dev.productId,
                chip = driverForVendor(dev.vendorId)
            )
        }
    }

    suspend fun open(context: Context, baudRate: Int, targetDeviceId: Int? = null): UsbDeviceSummary =
        withContext(Dispatchers.IO) {
            val manager = context.getSystemService(Context.USB_SERVICE) as? UsbManager
                ?: throw IllegalStateException("Perkhidmatan USB Host tidak tersedia pada peranti ini.")

            val devices = manager.deviceList.values
            val targetDevice = (if (targetDeviceId != null) {
                devices.firstOrNull { it.deviceId == targetDeviceId && findDataInterface(it) != null }
            } else {
                null
            }) ?: devices.firstOrNull { findDataInterface(it) != null }
                ?: throw IllegalStateException("Tiada papan Arduino/ESP32 USB OTG ditemui. Sambungkan kabel OTG dahulu.")

            val permittedDevice = if (manager.hasPermission(targetDevice)) {
                targetDevice
            } else {
                requestPermission(context.applicationContext, manager, targetDevice)
            }

            openDeviceInternal(manager, permittedDevice, baudRate)
            UsbDeviceSummary(
                deviceId = permittedDevice.deviceId,
                deviceName = permittedDevice.productName ?: permittedDevice.deviceName,
                vendorId = permittedDevice.vendorId,
                productId = permittedDevice.productId,
                chip = activeDriver
            )
        }

    private suspend fun requestPermission(
        appContext: Context,
        manager: UsbManager,
        device: UsbDevice
    ): UsbDevice = suspendCancellableCoroutine { cont ->
        val receiver = object : BroadcastReceiver() {
            override fun onReceive(ctx: Context, intent: Intent) {
                if (intent.action != ACTION_USB_PERMISSION) return
                try {
                    appContext.unregisterReceiver(this)
                } catch (_: Exception) {}

                val granted = intent.getBooleanExtra(UsbManager.EXTRA_PERMISSION_GRANTED, false)
                val dev: UsbDevice? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    intent.getParcelableExtra(UsbManager.EXTRA_DEVICE, UsbDevice::class.java)
                } else {
                    @Suppress("DEPRECATION")
                    intent.getParcelableExtra(UsbManager.EXTRA_DEVICE)
                }

                if (!granted || dev == null) {
                    if (cont.isActive) {
                        cont.resumeWith(Result.failure(IllegalStateException("Kebenaran USB OTG ditolak oleh pengguna.")))
                    }
                } else {
                    if (cont.isActive) {
                        cont.resume(dev)
                    }
                }
            }
        }

        val filter = IntentFilter(ACTION_USB_PERMISSION)
        ContextCompat.registerReceiver(appContext, receiver, filter, ContextCompat.RECEIVER_NOT_EXPORTED)

        cont.invokeOnCancellation {
            try {
                appContext.unregisterReceiver(receiver)
            } catch (_: Exception) {}
        }

        val permIntent = Intent(ACTION_USB_PERMISSION).apply {
            setPackage(appContext.packageName)
        }
        val flags = PendingIntent.FLAG_UPDATE_CURRENT or
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0
        val pi = PendingIntent.getBroadcast(appContext, 0, permIntent, flags)
        manager.requestPermission(device, pi)
    }

    private fun driverForVendor(vendorId: Int): UsbChipDriver = when (vendorId) {
        VID_CH340 -> UsbChipDriver.CH340
        VID_CP210X -> UsbChipDriver.CP210X
        VID_FTDI -> UsbChipDriver.FTDI
        else -> UsbChipDriver.CDC_ACM
    }

    private fun openDeviceInternal(manager: UsbManager, device: UsbDevice, baudRate: Int) {
        close()
        incomingBytes.clear()

        val conn = manager.openDevice(device)
            ?: throw IllegalStateException("Tidak dapat membuka sambungan UsbDeviceConnection.")

        val dataIf = findDataInterface(device)
            ?: throw IllegalStateException("Antara muka data bersiri USB tidak ditemui.")

        if (!conn.claimInterface(dataIf, true)) {
            conn.close()
            throw IllegalStateException("Gagal menuntut antara muka USB.")
        }

        var ctrlIf: UsbInterface? = null
        for (i in 0 until device.interfaceCount) {
            val iface = device.getInterface(i)
            if (iface != dataIf && iface.interfaceClass == UsbConstants.USB_CLASS_COMM) {
                if (conn.claimInterface(iface, true)) {
                    ctrlIf = iface
                }
                break
            }
        }

        var epIn: UsbEndpoint? = null
        var epOut: UsbEndpoint? = null
        for (i in 0 until dataIf.endpointCount) {
            val ep = dataIf.getEndpoint(i)
            if (ep.type == UsbConstants.USB_ENDPOINT_XFER_BULK) {
                if (ep.direction == UsbConstants.USB_DIR_IN && epIn == null) epIn = ep
                if (ep.direction == UsbConstants.USB_DIR_OUT && epOut == null) epOut = ep
            }
        }

        if (epIn == null || epOut == null) {
            conn.releaseInterface(dataIf)
            ctrlIf?.let { conn.releaseInterface(it) }
            conn.close()
            throw IllegalStateException("Endpoint Bulk IN/OUT USB bersiri tidak lengkap.")
        }

        val driver = driverForVendor(device.vendorId)

        connection = conn
        dataInterface = dataIf
        controlInterface = ctrlIf
        inEndpoint = epIn
        outEndpoint = epOut
        activeDevice = device
        activeDriver = driver

        configureSerial(conn, driver, baudRate)
        startReaderLoop(conn, epIn, driver)
    }

    private fun findDataInterface(device: UsbDevice): UsbInterface? {
        for (i in 0 until device.interfaceCount) {
            val iface = device.getInterface(i)
            var hasIn = false
            var hasOut = false
            for (e in 0 until iface.endpointCount) {
                val ep = iface.getEndpoint(e)
                if (ep.type == UsbConstants.USB_ENDPOINT_XFER_BULK) {
                    if (ep.direction == UsbConstants.USB_DIR_IN) hasIn = true
                    if (ep.direction == UsbConstants.USB_DIR_OUT) hasOut = true
                }
            }
            if (hasIn && hasOut) return iface
        }
        return null
    }

    fun setSignals(dtr: Boolean, rts: Boolean) {
        val conn = connection ?: return
        dtrState = dtr
        rtsState = rts
        applyControlLines(conn, activeDriver, dtr, rts)
    }

    fun write(bytes: ByteArray): Int {
        val conn = connection ?: throw IllegalStateException("Port USB belum bersedia untuk menulis.")
        val epOut = outEndpoint ?: throw IllegalStateException("Endpoint OUT USB tidak tersedia.")
        if (bytes.isEmpty()) return 0
        var offset = 0
        val maxPacket = epOut.maxPacketSize.coerceAtLeast(64)
        while (offset < bytes.size) {
            val chunkLen = minOf(bytes.size - offset, maxPacket)
            val slice = bytes.copyOfRange(offset, offset + chunkLen)
            val sent = conn.bulkTransfer(epOut, slice, chunkLen, 2000)
            if (sent < 0) {
                throw IllegalStateException("Ralat menulis paket USB pada offset $offset.")
            }
            offset += sent
        }
        return offset
    }

    fun drainInputBuffer() {
        incomingBytes.clear()
    }

    fun readBytes(expectedLen: Int, timeoutMs: Long): ByteArray {
        val out = ArrayList<Byte>(expectedLen)
        val deadline = System.currentTimeMillis() + timeoutMs
        while (out.size < expectedLen) {
            val remaining = deadline - System.currentTimeMillis()
            if (remaining <= 0) break
            val b = incomingBytes.poll(remaining, TimeUnit.MILLISECONDS) ?: break
            out.add((b and 0xFF).toByte())
        }
        return out.toByteArray()
    }

    fun readAvailableByte(timeoutMs: Long): Int? {
        return incomingBytes.poll(timeoutMs.coerceAtLeast(1L), TimeUnit.MILLISECONDS)
    }

    private fun configureSerial(conn: UsbDeviceConnection, driver: UsbChipDriver, baudRate: Int) {
        when (driver) {
            UsbChipDriver.CDC_ACM -> {
                val lineCoding = ByteBuffer.allocate(7).order(ByteOrder.LITTLE_ENDIAN)
                lineCoding.putInt(baudRate)
                lineCoding.put(0.toByte())
                lineCoding.put(0.toByte())
                lineCoding.put(8.toByte())
                val idx = controlInterface?.id ?: 0
                conn.controlTransfer(0x21, 0x20, 0, idx, lineCoding.array(), 7, 1000)
                applyControlLines(conn, driver, dtr = true, rts = true)
            }
            UsbChipDriver.CP210X -> {
                conn.controlTransfer(0x41, 0x00, 0x0001, 0, null, 0, 1000)
                val baudBytes = ByteBuffer.allocate(4).order(ByteOrder.LITTLE_ENDIAN).putInt(baudRate).array()
                conn.controlTransfer(0x41, 0x1E, 0, 0, baudBytes, 4, 1000)
                applyControlLines(conn, driver, dtr = true, rts = true)
            }
            UsbChipDriver.CH340 -> {
                conn.controlTransfer(0x40, 0xA1, 0, 0, null, 0, 1000)
                val factor = when {
                    baudRate >= 921600 -> 0xF303
                    baudRate >= 460800 -> 0xE603
                    baudRate >= 230400 -> 0xCC03
                    baudRate >= 115200 -> 0xCC03
                    baudRate >= 57600 -> 0x9803
                    baudRate >= 38400 -> 0x6403
                    baudRate >= 19200 -> 0xD902
                    else -> 0xB202
                }
                conn.controlTransfer(0x40, 0x9A, 0x1312, factor, null, 0, 1000)
                conn.controlTransfer(0x40, 0x9A, 0x0F2C, 0x0008, null, 0, 1000)
                applyControlLines(conn, driver, dtr = true, rts = true)
            }
            UsbChipDriver.FTDI -> {
                conn.controlTransfer(0x40, 0x00, 0x0000, 0, null, 0, 1000)
                val divisor = (3_000_000 / baudRate.coerceAtLeast(300)).coerceIn(1, 0x3FFF)
                conn.controlTransfer(0x40, 0x03, divisor, 0, null, 0, 1000)
                applyControlLines(conn, driver, dtr = true, rts = true)
            }
        }
    }

    private fun applyControlLines(conn: UsbDeviceConnection, driver: UsbChipDriver, dtr: Boolean, rts: Boolean) {
        when (driver) {
            UsbChipDriver.CDC_ACM -> {
                val value = (if (dtr) 0x01 else 0) or (if (rts) 0x02 else 0)
                val idx = controlInterface?.id ?: 0
                conn.controlTransfer(0x21, 0x22, value, idx, null, 0, 1000)
            }
            UsbChipDriver.CP210X -> {
                val value = (if (dtr) 0x0101 else 0x0100) or (if (rts) 0x0202 else 0x0200)
                conn.controlTransfer(0x41, 0x07, value, 0, null, 0, 1000)
            }
            UsbChipDriver.CH340 -> {
                val bits = (if (dtr) 0x20 else 0) or (if (rts) 0x40 else 0)
                conn.controlTransfer(0x40, 0xA4, bits.inv() and 0xFF, 0, null, 0, 1000)
            }
            UsbChipDriver.FTDI -> {
                val value = (if (dtr) 0x0101 else 0x0100) or (if (rts) 0x0202 else 0x0200)
                conn.controlTransfer(0x40, 0x01, value, 0, null, 0, 1000)
            }
        }
    }

    private fun startReaderLoop(conn: UsbDeviceConnection, epIn: UsbEndpoint, driver: UsbChipDriver) {
        reading = true
        val bufSize = epIn.maxPacketSize.coerceAtLeast(64)
        readerThread = thread(start = true, name = "ArduinoSimUsbReader") {
            val buffer = ByteArray(bufSize)
            while (reading) {
                val n = conn.bulkTransfer(epIn, buffer, bufSize, 120)
                if (n > 0) {
                    val startOffset = if (driver == UsbChipDriver.FTDI && n >= 2) 2 else 0
                    val payloadLen = n - startOffset
                    if (payloadLen > 0) {
                        val payload = buffer.copyOfRange(startOffset, startOffset + payloadLen)
                        for (b in payload) {
                            incomingBytes.offer(b.toInt() and 0xFF)
                        }
                        _serialFlow.tryEmit(payload)
                    }
                }
            }
        }
    }

    fun close() {
        reading = false
        try {
            readerThread?.join(250)
        } catch (_: Exception) {}
        readerThread = null

        val conn = connection
        connection = null
        if (conn != null) {
            try {
                dataInterface?.let { conn.releaseInterface(it) }
                controlInterface?.let { conn.releaseInterface(it) }
                conn.close()
            } catch (_: Exception) {}
        }
        dataInterface = null
        controlInterface = null
        inEndpoint = null
        outEndpoint = null
        activeDevice = null
        incomingBytes.clear()
    }
}
