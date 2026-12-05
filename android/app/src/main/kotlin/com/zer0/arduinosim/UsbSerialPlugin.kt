package com.zer0.arduinosim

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
import android.util.Base64
import androidx.core.content.ContextCompat
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.concurrent.thread

@CapacitorPlugin(name = "UsbSerial")
class UsbSerialPlugin : Plugin() {

    companion object {
        private const val ACTION_USB_PERMISSION = "com.zer0.arduinosim.USB_PERMISSION"
        private const val VID_CH340 = 0x1A86
        private const val VID_CP210X = 0x10C4
        private const val VID_FTDI = 0x0403
    }

    private enum class ChipDriver { CDC_ACM, CH340, CP210X, FTDI }

    @Volatile private var connection: UsbDeviceConnection? = null
    @Volatile private var dataInterface: UsbInterface? = null
    @Volatile private var controlInterface: UsbInterface? = null
    @Volatile private var inEndpoint: UsbEndpoint? = null
    @Volatile private var outEndpoint: UsbEndpoint? = null
    @Volatile private var activeDevice: UsbDevice? = null
    @Volatile private var activeDriver: ChipDriver = ChipDriver.CDC_ACM
    @Volatile private var reading = false

    private var readerThread: Thread? = null
    private var dtrState = false
    private var rtsState = false

    @PluginMethod
    fun isSupported(call: PluginCall) {
        val manager = context.getSystemService(Context.USB_SERVICE) as? UsbManager
        val ret = JSObject()
        ret.put("supported", manager != null)
        ret.put("deviceCount", manager?.deviceList?.size ?: 0)
        call.resolve(ret)
    }

    @PluginMethod
    fun open(call: PluginCall) {
        val baudRate = call.getInt("baudRate") ?: 115200
        val manager = context.getSystemService(Context.USB_SERVICE) as? UsbManager
        if (manager == null) {
            call.reject("Perkhidmatan USB Host tidak tersedia pada peranti ini.")
            return
        }

        val devices = manager.deviceList.values
        val targetDevice = devices.firstOrNull { findDataInterface(it) != null }
        if (targetDevice == null) {
            call.reject("Tiada papan Arduino/ESP32 USB OTG ditemui. Sambungkan kabel OTG dahulu.")
            return
        }

        if (!manager.hasPermission(targetDevice)) {
            requestPermissionAndOpen(manager, targetDevice, baudRate, call)
            return
        }

        try {
            openDeviceInternal(manager, targetDevice, baudRate)
            val ret = JSObject()
            ret.put("connected", true)
            ret.put("deviceName", targetDevice.productName ?: targetDevice.deviceName)
            ret.put("vendorId", targetDevice.vendorId)
            ret.put("productId", targetDevice.productId)
            ret.put("baudRate", baudRate)
            call.resolve(ret)
        } catch (e: Exception) {
            closeInternal()
            call.reject("Gagal membuka port USB: ${e.message}")
        }
    }

    @PluginMethod
    fun close(call: PluginCall) {
        closeInternal()
        call.resolve(JSObject().put("closed", true))
    }

    @PluginMethod
    fun setSignals(call: PluginCall) {
        val conn = connection
        if (conn == null) {
            call.reject("Port USB belum dibuka.")
            return
        }
        val dtr = call.getBoolean("dtr") ?: dtrState
        val rts = call.getBoolean("rts") ?: rtsState
        dtrState = dtr
        rtsState = rts
        applyControlLines(conn, activeDriver, dtr, rts)
        call.resolve(JSObject().put("ok", true))
    }

    @PluginMethod
    fun write(call: PluginCall) {
        val conn = connection
        val epOut = outEndpoint
        if (conn == null || epOut == null) {
            call.reject("Port USB belum bersedia untuk menulis.")
            return
        }
        val b64 = call.getString("base64") ?: ""
        if (b64.isEmpty()) {
            call.resolve(JSObject().put("written", 0))
            return
        }
        val bytes = Base64.decode(b64, Base64.DEFAULT)
        var offset = 0
        while (offset < bytes.size) {
            val chunkLen = minOf(bytes.size - offset, epOut.maxPacketSize.coerceAtLeast(64))
            val slice = bytes.copyOfRange(offset, offset + chunkLen)
            val sent = conn.bulkTransfer(epOut, slice, chunkLen, 2000)
            if (sent < 0) {
                call.reject("Ralat menulis paket USB pada offset $offset.")
                return
            }
            offset += sent
        }
        call.resolve(JSObject().put("written", offset))
    }

    private fun requestPermissionAndOpen(
        manager: UsbManager,
        device: UsbDevice,
        baudRate: Int,
        call: PluginCall
    ) {
        val receiver = object : BroadcastReceiver() {
            override fun onReceive(ctx: Context, intent: Intent) {
                if (intent.action != ACTION_USB_PERMISSION) return
                try {
                    context.unregisterReceiver(this)
                } catch (_: Exception) {}

                val granted = intent.getBooleanExtra(UsbManager.EXTRA_PERMISSION_GRANTED, false)
                val dev: UsbDevice? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    intent.getParcelableExtra(UsbManager.EXTRA_DEVICE, UsbDevice::class.java)
                } else {
                    @Suppress("DEPRECATION")
                    intent.getParcelableExtra(UsbManager.EXTRA_DEVICE)
                }

                if (!granted || dev == null) {
                    call.reject("Kebenaran USB OTG ditolak oleh pengguna.")
                    return
                }
                try {
                    openDeviceInternal(manager, dev, baudRate)
                    val ret = JSObject()
                    ret.put("connected", true)
                    ret.put("deviceName", dev.productName ?: dev.deviceName)
                    ret.put("vendorId", dev.vendorId)
                    ret.put("productId", dev.productId)
                    ret.put("baudRate", baudRate)
                    call.resolve(ret)
                } catch (e: Exception) {
                    closeInternal()
                    call.reject("Gagal membuka port USB: ${e.message}")
                }
            }
        }

        val filter = IntentFilter(ACTION_USB_PERMISSION)
        ContextCompat.registerReceiver(context, receiver, filter, ContextCompat.RECEIVER_NOT_EXPORTED)

        val permIntent = Intent(ACTION_USB_PERMISSION).apply {
            setPackage(context.packageName)
        }
        val flags = PendingIntent.FLAG_UPDATE_CURRENT or
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0
        val pi = PendingIntent.getBroadcast(context, 0, permIntent, flags)
        manager.requestPermission(device, pi)
    }

    private fun openDeviceInternal(manager: UsbManager, device: UsbDevice, baudRate: Int) {
        closeInternal()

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

        val driver = when (device.vendorId) {
            VID_CH340 -> ChipDriver.CH340
            VID_CP210X -> ChipDriver.CP210X
            VID_FTDI -> ChipDriver.FTDI
            else -> ChipDriver.CDC_ACM
        }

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

    private fun configureSerial(conn: UsbDeviceConnection, driver: ChipDriver, baudRate: Int) {
        when (driver) {
            ChipDriver.CDC_ACM -> {
                val lineCoding = ByteBuffer.allocate(7).order(ByteOrder.LITTLE_ENDIAN)
                lineCoding.putInt(baudRate)
                lineCoding.put(0.toByte()) // 1 stop bit
                lineCoding.put(0.toByte()) // no parity
                lineCoding.put(8.toByte()) // 8 data bits
                val idx = controlInterface?.id ?: 0
                conn.controlTransfer(0x21, 0x20, 0, idx, lineCoding.array(), 7, 1000)
                applyControlLines(conn, driver, dtr = true, rts = true)
            }
            ChipDriver.CP210X -> {
                conn.controlTransfer(0x41, 0x00, 0x0001, 0, null, 0, 1000)
                val baudBytes = ByteBuffer.allocate(4).order(ByteOrder.LITTLE_ENDIAN).putInt(baudRate).array()
                conn.controlTransfer(0x41, 0x1E, 0, 0, baudBytes, 4, 1000)
                applyControlLines(conn, driver, dtr = true, rts = true)
            }
            ChipDriver.CH340 -> {
                conn.controlTransfer(0x40, 0xA1, 0, 0, null, 0, 1000)
                val factor = when {
                    baudRate >= 921600 -> 0xF303
                    baudRate >= 460800 -> 0xE603
                    baudRate >= 230400 -> 0xCC03
                    baudRate >= 115200 -> 0xCC03
                    baudRate >= 57600 -> 0x9803
                    baudRate >= 38400 -> 0x6403
                    baudRate >= 19200 -> 0xD902
                    else -> 0xB202 // 9600
                }
                conn.controlTransfer(0x40, 0x9A, 0x1312, factor, null, 0, 1000)
                conn.controlTransfer(0x40, 0x9A, 0x0F2C, 0x0008, null, 0, 1000)
                applyControlLines(conn, driver, dtr = true, rts = true)
            }
            ChipDriver.FTDI -> {
                conn.controlTransfer(0x40, 0x00, 0x0000, 0, null, 0, 1000)
                val divisor = (3_000_000 / baudRate.coerceAtLeast(300)).coerceIn(1, 0x3FFF)
                conn.controlTransfer(0x40, 0x03, divisor, 0, null, 0, 1000)
                applyControlLines(conn, driver, dtr = true, rts = true)
            }
        }
    }

    private fun applyControlLines(conn: UsbDeviceConnection, driver: ChipDriver, dtr: Boolean, rts: Boolean) {
        when (driver) {
            ChipDriver.CDC_ACM -> {
                val value = (if (dtr) 0x01 else 0) or (if (rts) 0x02 else 0)
                val idx = controlInterface?.id ?: 0
                conn.controlTransfer(0x21, 0x22, value, idx, null, 0, 1000)
            }
            ChipDriver.CP210X -> {
                val value = (if (dtr) 0x0101 else 0x0100) or (if (rts) 0x0202 else 0x0200)
                conn.controlTransfer(0x41, 0x07, value, 0, null, 0, 1000)
            }
            ChipDriver.CH340 -> {
                val bits = (if (dtr) 0x20 else 0) or (if (rts) 0x40 else 0)
                conn.controlTransfer(0x40, 0xA4, bits.inv() and 0xFF, 0, null, 0, 1000)
            }
            ChipDriver.FTDI -> {
                val value = (if (dtr) 0x0101 else 0x0100) or (if (rts) 0x0202 else 0x0200)
                conn.controlTransfer(0x40, 0x01, value, 0, null, 0, 1000)
            }
        }
    }

    private fun startReaderLoop(conn: UsbDeviceConnection, epIn: UsbEndpoint, driver: ChipDriver) {
        reading = true
        val bufSize = epIn.maxPacketSize.coerceAtLeast(64)
        readerThread = thread(start = true, name = "ArduinoSimUsbReader") {
            val buffer = ByteArray(bufSize)
            while (reading) {
                val n = conn.bulkTransfer(epIn, buffer, bufSize, 120)
                if (n > 0) {
                    val startOffset = if (driver == ChipDriver.FTDI && n >= 2) 2 else 0
                    val payloadLen = n - startOffset
                    if (payloadLen > 0) {
                        val b64 = Base64.encodeToString(buffer, startOffset, payloadLen, Base64.NO_WRAP)
                        notifyListeners("serialData", JSObject().put("base64", b64))
                    }
                }
            }
        }
    }

    private fun closeInternal() {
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
    }

    override fun handleOnDestroy() {
        closeInternal()
        super.handleOnDestroy()
    }
}
