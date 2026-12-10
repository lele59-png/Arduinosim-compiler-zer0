package com.zer0.arduinosimdroid

import android.Manifest
import android.annotation.SuppressLint
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothGatt
import android.bluetooth.BluetoothGattCallback
import android.bluetooth.BluetoothGattCharacteristic
import android.bluetooth.BluetoothGattDescriptor
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothProfile
import android.bluetooth.BluetoothSocket
import android.bluetooth.le.ScanCallback
import android.bluetooth.le.ScanResult
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.os.Build
import androidx.core.content.ContextCompat
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.PermissionState
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback
import java.io.BufferedReader
import java.io.InputStreamReader
import java.io.OutputStream
import java.util.UUID
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.math.sqrt

@CapacitorPlugin(
    name = "BluetoothRemote",
    permissions = [
        Permission(
            alias = "bluetoothLegacy",
            strings = [
                Manifest.permission.BLUETOOTH,
                Manifest.permission.BLUETOOTH_ADMIN,
                Manifest.permission.ACCESS_FINE_LOCATION
            ]
        ),
        Permission(
            alias = "bluetoothModern",
            strings = [
                Manifest.permission.BLUETOOTH_CONNECT,
                Manifest.permission.BLUETOOTH_SCAN,
                Manifest.permission.ACCESS_FINE_LOCATION
            ]
        ),
        Permission(
            alias = "audio",
            strings = [Manifest.permission.RECORD_AUDIO]
        )
    ]
)
class BluetoothRemotePlugin : Plugin(), SensorEventListener {

    companion object {
        private val SPP_UUID: UUID = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB")
        private val BLE_NUS_SERVICE: UUID = UUID.fromString("6E400001-B5A3-F393-E0A9-E50E24DCCA9E")
        private val BLE_NUS_RX_CHAR: UUID = UUID.fromString("6E400002-B5A3-F393-E0A9-E50E24DCCA9E")
        private val BLE_NUS_TX_CHAR: UUID = UUID.fromString("6E400003-B5A3-F393-E0A9-E50E24DCCA9E")
        private val CCCD_UUID: UUID = UUID.fromString("00002902-0000-1000-8000-00805f9b34fb")
    }

    private var btAdapter: BluetoothAdapter? = null
    private var rfcommSocket: BluetoothSocket? = null
    private var rfcommOut: OutputStream? = null
    private var rfcommReaderThread: Thread? = null
    private val isConnectedFlag = AtomicBoolean(false)
    private var activeTransport: String = "NONE"
    private var activeAddress: String = ""
    private var activeName: String = ""

    private var bleGatt: BluetoothGatt? = null
    private var bleRxChar: BluetoothGattCharacteristic? = null
    private var bleScanCallback: ScanCallback? = null
    private var classicReceiverRegistered = false

    private var sensorManager: SensorManager? = null
    private var sensorsActive = false
    private var sensorEmitMinIntervalMs = 50L
    private var lastSensorEmitMs = 0L
    private var ax = 0f
    private var ay = 0f
    private var az = 9.81f
    private var gx = 0f
    private var gy = 0f
    private var gz = 0f

    @Volatile
    private var micPct = 0
    private var audioThread: Thread? = null
    private val audioRunning = AtomicBoolean(false)

    private fun ensureAdapter(): BluetoothAdapter? {
        if (btAdapter == null) {
            val mgr = context.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
            btAdapter = mgr?.adapter
        }
        return btAdapter
    }

    private fun hasBtPermissions(): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            ContextCompat.checkSelfPermission(context, Manifest.permission.BLUETOOTH_CONNECT) == PackageManager.PERMISSION_GRANTED &&
                ContextCompat.checkSelfPermission(context, Manifest.permission.BLUETOOTH_SCAN) == PackageManager.PERMISSION_GRANTED
        } else {
            ContextCompat.checkSelfPermission(context, Manifest.permission.BLUETOOTH) == PackageManager.PERMISSION_GRANTED &&
                ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
        }
    }

    private val classicDiscoveryReceiver = object : BroadcastReceiver() {
        @SuppressLint("MissingPermission")
        override fun onReceive(ctx: Context?, intent: Intent?) {
            val action = intent?.action ?: return
            if (BluetoothDevice.ACTION_FOUND == action) {
                val dev: BluetoothDevice? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    intent.getParcelableExtra(BluetoothDevice.EXTRA_DEVICE, BluetoothDevice::class.java)
                } else {
                    @Suppress("DEPRECATION")
                    intent.getParcelableExtra(BluetoothDevice.EXTRA_DEVICE)
                }
                if (dev != null && hasBtPermissions()) {
                    val obj = JSObject()
                    obj.put("address", dev.address ?: "")
                    obj.put("name", dev.name ?: dev.address ?: "Bluetooth Device")
                    obj.put("bonded", dev.bondState == BluetoothDevice.BOND_BONDED)
                    obj.put("transport", "RFCOMM")
                    obj.put("rssi", intent.getShortExtra(BluetoothDevice.EXTRA_RSSI, Short.MIN_VALUE).toInt())
                    notifyListeners("deviceFound", obj)
                }
            }
        }
    }

    @PluginMethod
    fun requestBtPermissions(call: PluginCall) {
        val alias = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) "bluetoothModern" else "bluetoothLegacy"
        if (getPermissionState(alias) == PermissionState.GRANTED && hasBtPermissions()) {
            val ret = JSObject()
            ret.put("granted", true)
            call.resolve(ret)
            return
        }
        requestPermissionForAlias(alias, call, "btPermCallback")
    }

    @PermissionCallback
    private fun btPermCallback(call: PluginCall) {
        val ret = JSObject()
        ret.put("granted", hasBtPermissions())
        call.resolve(ret)
    }

    @PluginMethod
    fun requestMicPermission(call: PluginCall) {
        if (ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
            val ret = JSObject()
            ret.put("granted", true)
            call.resolve(ret)
            return
        }
        requestPermissionForAlias("audio", call, "micPermCallback")
    }

    @PermissionCallback
    private fun micPermCallback(call: PluginCall) {
        val ok = ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
        val ret = JSObject()
        ret.put("granted", ok)
        call.resolve(ret)
    }

    @PluginMethod
    fun getState(call: PluginCall) {
        val adapter = ensureAdapter()
        val ret = JSObject()
        ret.put("available", adapter != null)
        ret.put("enabled", adapter?.isEnabled == true)
        ret.put("hasPermissions", hasBtPermissions())
        ret.put("connected", isConnectedFlag.get())
        ret.put("transport", activeTransport)
        ret.put("address", activeAddress)
        ret.put("name", activeName)
        call.resolve(ret)
    }

    @SuppressLint("MissingPermission")
    @PluginMethod
    fun getPairedDevices(call: PluginCall) {
        val adapter = ensureAdapter()
        if (adapter == null || !hasBtPermissions()) {
            call.reject("Bluetooth tidak tersedia atau kebenaran belum diberikan.")
            return
        }
        val arr = JSArray()
        for (dev in adapter.bondedDevices.orEmpty()) {
            val obj = JSObject()
            obj.put("address", dev.address ?: "")
            obj.put("name", dev.name ?: dev.address ?: "Paired Device")
            obj.put("bonded", true)
            obj.put("transport", if (dev.type == BluetoothDevice.DEVICE_TYPE_LE) "BLE" else "RFCOMM")
            arr.put(obj)
        }
        val ret = JSObject()
        ret.put("devices", arr)
        call.resolve(ret)
    }

    @SuppressLint("MissingPermission")
    @PluginMethod
    fun startScan(call: PluginCall) {
        val adapter = ensureAdapter()
        if (adapter == null || !adapter.isEnabled || !hasBtPermissions()) {
            call.reject("Aktifkan Bluetooth & benarkan akses Bluetooth terlebih dahulu.")
            return
        }
        stopScanInternal()

        val includeBle = call.getBoolean("includeBle", true) == true
        if (!classicReceiverRegistered) {
            val filter = IntentFilter(BluetoothDevice.ACTION_FOUND)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                context.registerReceiver(classicDiscoveryReceiver, filter, Context.RECEIVER_EXPORTED)
            } else {
                context.registerReceiver(classicDiscoveryReceiver, filter)
            }
            classicReceiverRegistered = true
        }
        adapter.startDiscovery()

        if (includeBle) {
            val scanner = adapter.bluetoothLeScanner
            if (scanner != null) {
                val cb = object : ScanCallback() {
                    override fun onScanResult(callbackType: Int, result: ScanResult?) {
                        val dev = result?.device ?: return
                        if (!hasBtPermissions()) return
                        val obj = JSObject()
                        obj.put("address", dev.address ?: "")
                        obj.put("name", dev.name ?: result.scanRecord?.deviceName ?: dev.address ?: "BLE Device")
                        obj.put("bonded", dev.bondState == BluetoothDevice.BOND_BONDED)
                        obj.put("transport", "BLE")
                        obj.put("rssi", result.rssi)
                        notifyListeners("deviceFound", obj)
                    }
                }
                bleScanCallback = cb
                try {
                    scanner.startScan(cb)
                } catch (_: Exception) {
                    // Classic scan remains active
                }
            }
        }
        val ret = JSObject()
        ret.put("scanning", true)
        call.resolve(ret)
    }

    @SuppressLint("MissingPermission")
    private fun stopScanInternal() {
        val adapter = ensureAdapter()
        if (hasBtPermissions()) {
            try {
                if (adapter?.isDiscovering == true) {
                    adapter.cancelDiscovery()
                }
            } catch (_: Exception) {
            }
            try {
                val cb = bleScanCallback
                if (cb != null) {
                    adapter?.bluetoothLeScanner?.stopScan(cb)
                }
            } catch (_: Exception) {
            }
        }
        bleScanCallback = null
    }

    @PluginMethod
    fun stopScan(call: PluginCall) {
        stopScanInternal()
        val ret = JSObject()
        ret.put("scanning", false)
        call.resolve(ret)
    }

    @SuppressLint("MissingPermission")
    @PluginMethod
    fun connect(call: PluginCall) {
        val address = call.getString("address") ?: ""
        val transport = (call.getString("transport") ?: "RFCOMM").uppercase()
        if (address.isBlank()) {
            call.reject("Alamat MAC Bluetooth diperlukan.")
            return
        }
        val adapter = ensureAdapter()
        if (adapter == null || !adapter.isEnabled || !hasBtPermissions()) {
            call.reject("Bluetooth tidak aktif atau kebenaran ditolak.")
            return
        }

        stopScanInternal()
        disconnectInternal(notify = false)

        val device = try {
            adapter.getRemoteDevice(address)
        } catch (e: Exception) {
            call.reject("Alamat Bluetooth tidak sah: ${e.message}")
            return
        }

        if (transport == "BLE") {
            connectBle(device, call)
        } else {
            connectRfcomm(device, call)
        }
    }

    @SuppressLint("MissingPermission")
    private fun connectRfcomm(device: BluetoothDevice, call: PluginCall) {
        Thread {
            var socket: BluetoothSocket? = null
            try {
                try {
                    socket = device.createRfcommSocketToServiceRecord(SPP_UUID)
                    socket.connect()
                } catch (_: Exception) {
                    try {
                        socket?.close()
                    } catch (_: Exception) {
                    }
                    // Fallback reflection channel 1 for Windows SPP servers with strict SDP
                    val method = device.javaClass.getMethod("createRfcommSocket", Int::class.javaPrimitiveType)
                    socket = method.invoke(device, 1) as BluetoothSocket
                    socket.connect()
                }

                rfcommSocket = socket
                rfcommOut = socket.outputStream
                activeTransport = "RFCOMM"
                activeAddress = device.address ?: ""
                activeName = device.name ?: activeAddress
                isConnectedFlag.set(true)

                emitConnectionState(true, "RFCOMM", activeAddress, activeName)

                val ret = JSObject()
                ret.put("connected", true)
                ret.put("transport", "RFCOMM")
                ret.put("address", activeAddress)
                ret.put("name", activeName)
                call.resolve(ret)

                startRfcommReader(socket)
            } catch (e: Exception) {
                try {
                    socket?.close()
                } catch (_: Exception) {
                }
                isConnectedFlag.set(false)
                emitConnectionState(false, "RFCOMM", device.address ?: "", device.name ?: "", e.message ?: "RFCOMM connect failed")
                call.reject("Gagal sambung RFCOMM SPP: ${e.message}")
            }
        }.start()
    }

    private fun startRfcommReader(socket: BluetoothSocket) {
        rfcommReaderThread = Thread {
            try {
                val reader = BufferedReader(InputStreamReader(socket.inputStream, Charsets.UTF_8))
                while (isConnectedFlag.get() && socket.isConnected) {
                    val line = reader.readLine() ?: break
                    val obj = JSObject()
                    obj.put("line", line + "\n")
                    obj.put("transport", "RFCOMM")
                    notifyListeners("packetReceived", obj)
                }
            } catch (_: Exception) {
            } finally {
                val wasConnected = isConnectedFlag.getAndSet(false)
                if (wasConnected) {
                    emitConnectionState(false, activeTransport, activeAddress, activeName, "Sambungan terputus")
                }
            }
        }
        rfcommReaderThread?.isDaemon = true
        rfcommReaderThread?.start()
    }

    @SuppressLint("MissingPermission")
    private fun connectBle(device: BluetoothDevice, call: PluginCall) {
        var resolved = false
        bleGatt = device.connectGatt(context, false, object : BluetoothGattCallback() {
            override fun onConnectionStateChange(gatt: BluetoothGatt, status: Int, newState: Int) {
                if (newState == BluetoothProfile.STATE_CONNECTED) {
                    gatt.requestMtu(247)
                    gatt.discoverServices()
                } else if (newState == BluetoothProfile.STATE_DISCONNECTED) {
                    val was = isConnectedFlag.getAndSet(false)
                    if (!resolved) {
                        resolved = true
                        call.reject("BLE terputus semasa sambungan (status=$status).")
                    } else if (was) {
                        emitConnectionState(false, "BLE", activeAddress, activeName, "BLE terputus")
                    }
                }
            }

            override fun onServicesDiscovered(gatt: BluetoothGatt, status: Int) {
                val svc = gatt.getService(BLE_NUS_SERVICE)
                val rx = svc?.getCharacteristic(BLE_NUS_RX_CHAR)
                val tx = svc?.getCharacteristic(BLE_NUS_TX_CHAR)
                if (rx == null) {
                    if (!resolved) {
                        resolved = true
                        call.reject("Perkhidmatan BLE UART (NUS) tidak ditemui pada hos Windows.")
                    }
                    return
                }
                bleRxChar = rx
                if (tx != null) {
                    gatt.setCharacteristicNotification(tx, true)
                    val cccd = tx.getDescriptor(CCCD_UUID)
                    if (cccd != null) {
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                            gatt.writeDescriptor(cccd, BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE)
                        } else {
                            @Suppress("DEPRECATION")
                            cccd.value = BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE
                            @Suppress("DEPRECATION")
                            gatt.writeDescriptor(cccd)
                        }
                    }
                }
                activeTransport = "BLE"
                activeAddress = device.address ?: ""
                activeName = device.name ?: activeAddress
                isConnectedFlag.set(true)
                emitConnectionState(true, "BLE", activeAddress, activeName)
                if (!resolved) {
                    resolved = true
                    val ret = JSObject()
                    ret.put("connected", true)
                    ret.put("transport", "BLE")
                    ret.put("address", activeAddress)
                    ret.put("name", activeName)
                    call.resolve(ret)
                }
            }

            override fun onCharacteristicChanged(
                gatt: BluetoothGatt,
                characteristic: BluetoothGattCharacteristic,
                value: ByteArray
            ) {
                val text = String(value, Charsets.UTF_8)
                val obj = JSObject()
                obj.put("line", text)
                obj.put("transport", "BLE")
                notifyListeners("packetReceived", obj)
            }

            @Deprecated("Deprecated in API 33")
            override fun onCharacteristicChanged(
                gatt: BluetoothGatt,
                characteristic: BluetoothGattCharacteristic
            ) {
                if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
                    @Suppress("DEPRECATION")
                    val bytes = characteristic.value ?: return
                    val obj = JSObject()
                    obj.put("line", String(bytes, Charsets.UTF_8))
                    obj.put("transport", "BLE")
                    notifyListeners("packetReceived", obj)
                }
            }
        })
    }

    @PluginMethod
    fun sendPacket(call: PluginCall) {
        val data = call.getString("data") ?: ""
        if (!isConnectedFlag.get() || data.isEmpty()) {
            call.reject("Tidak bersambung ke hos Windows.")
            return
        }
        try {
            val bytes = data.toByteArray(Charsets.UTF_8)
            if (activeTransport == "RFCOMM") {
                val out = rfcommOut ?: throw IllegalStateException("Stream RFCOMM tiada")
                synchronized(out) {
                    out.write(bytes)
                    out.flush()
                }
            } else if (activeTransport == "BLE") {
                val gatt = bleGatt ?: throw IllegalStateException("GATT tiada")
                val char = bleRxChar ?: throw IllegalStateException("NUS RX tiada")
                @SuppressLint("MissingPermission")
                run {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                        gatt.writeCharacteristic(char, bytes, BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT)
                    } else {
                        @Suppress("DEPRECATION")
                        char.value = bytes
                        @Suppress("DEPRECATION")
                        gatt.writeCharacteristic(char)
                    }
                }
            }
            val ret = JSObject()
            ret.put("ok", true)
            call.resolve(ret)
        } catch (e: Exception) {
            call.reject("Gagal hantar paket BT: ${e.message}")
        }
    }

    @PluginMethod
    fun disconnect(call: PluginCall) {
        disconnectInternal(notify = true)
        val ret = JSObject()
        ret.put("disconnected", true)
        call.resolve(ret)
    }

    @SuppressLint("MissingPermission")
    private fun disconnectInternal(notify: Boolean) {
        val was = isConnectedFlag.getAndSet(false)
        try {
            rfcommOut?.close()
        } catch (_: Exception) {
        }
        try {
            rfcommSocket?.close()
        } catch (_: Exception) {
        }
        rfcommOut = null
        rfcommSocket = null
        try {
            bleGatt?.disconnect()
            bleGatt?.close()
        } catch (_: Exception) {
        }
        bleGatt = null
        bleRxChar = null
        if (notify && was) {
            emitConnectionState(false, activeTransport, activeAddress, activeName, "Diputuskan pengguna")
        }
        activeTransport = "NONE"
    }

    private fun emitConnectionState(
        connected: Boolean,
        transport: String,
        address: String,
        name: String,
        reason: String = ""
    ) {
        val obj = JSObject()
        obj.put("connected", connected)
        obj.put("transport", transport)
        obj.put("address", address)
        obj.put("name", name)
        if (reason.isNotEmpty()) obj.put("reason", reason)
        notifyListeners("connectionState", obj)
    }

    @PluginMethod
    fun startPhoneSensors(call: PluginCall) {
        val rateHz = (call.getInt("rateHz") ?: 18).coerceIn(5, 50)
        val enableMic = call.getBoolean("enableMic", false) == true
        sensorEmitMinIntervalMs = (1000L / rateHz)

        val sm = context.getSystemService(Context.SENSOR_SERVICE) as? SensorManager
        sensorManager = sm
        if (sm != null && !sensorsActive) {
            sm.getDefaultSensor(Sensor.TYPE_ACCELEROMETER)?.let {
                sm.registerListener(this, it, SensorManager.SENSOR_DELAY_GAME)
            }
            sm.getDefaultSensor(Sensor.TYPE_GYROSCOPE)?.let {
                sm.registerListener(this, it, SensorManager.SENSOR_DELAY_GAME)
            }
            sensorsActive = true
        }

        if (enableMic && ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
            startMicLoop()
        } else {
            stopMicLoop()
        }

        val ret = JSObject()
        ret.put("active", true)
        call.resolve(ret)
    }

    @PluginMethod
    fun stopPhoneSensors(call: PluginCall) {
        stopSensorsInternal()
        val ret = JSObject()
        ret.put("active", false)
        call.resolve(ret)
    }

    private fun stopSensorsInternal() {
        if (sensorsActive) {
            sensorManager?.unregisterListener(this)
            sensorsActive = false
        }
        stopMicLoop()
    }

    @SuppressLint("MissingPermission")
    private fun startMicLoop() {
        if (audioRunning.get()) return
        val minBuf = AudioRecord.getMinBufferSize(8000, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
        if (minBuf <= 0) return
        try {
            val rec = AudioRecord(MediaRecorder.AudioSource.MIC, 8000, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, minBuf * 2)
            if (rec.state != AudioRecord.STATE_INITIALIZED) {
                rec.release()
                return
            }
            audioRunning.set(true)
            rec.startRecording()
            audioThread = Thread {
                val buf = ShortArray(512)
                try {
                    while (audioRunning.get()) {
                        val read = rec.read(buf, 0, buf.size)
                        if (read > 0) {
                            var sum = 0.0
                            for (i in 0 until read) {
                                val s = buf[i].toDouble()
                                sum += s * s
                            }
                            val rms = sqrt(sum / read)
                            micPct = ((rms / 14000.0) * 100.0).toInt().coerceIn(0, 100)
                        }
                    }
                } catch (_: Exception) {
                } finally {
                    try {
                        rec.stop()
                        rec.release()
                    } catch (_: Exception) {
                    }
                    micPct = 0
                }
            }
            audioThread?.isDaemon = true
            audioThread?.start()
        } catch (_: Exception) {
            audioRunning.set(false)
        }
    }

    private fun stopMicLoop() {
        audioRunning.set(false)
        audioThread = null
        micPct = 0
    }

    override fun onSensorChanged(event: SensorEvent?) {
        if (event == null) return
        when (event.sensor.type) {
            Sensor.TYPE_ACCELEROMETER -> {
                ax = event.values[0]
                ay = event.values[1]
                az = event.values[2]
            }
            Sensor.TYPE_GYROSCOPE -> {
                gx = event.values[0]
                gy = event.values[1]
                gz = event.values[2]
            }
        }
        val now = System.currentTimeMillis()
        if (now - lastSensorEmitMs >= sensorEmitMinIntervalMs) {
            lastSensorEmitMs = now
            val obj = JSObject()
            obj.put("ax", Math.round(ax * 100.0) / 100.0)
            obj.put("ay", Math.round(ay * 100.0) / 100.0)
            obj.put("az", Math.round(az * 100.0) / 100.0)
            obj.put("gx", Math.round(gx * 100.0) / 100.0)
            obj.put("gy", Math.round(gy * 100.0) / 100.0)
            obj.put("gz", Math.round(gz * 100.0) / 100.0)
            obj.put("micPct", micPct)
            notifyListeners("sensorData", obj)
        }
    }

    override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) {
        // No-op
    }

    override fun handleOnDestroy() {
        stopSensorsInternal()
        stopScanInternal()
        disconnectInternal(notify = false)
        if (classicReceiverRegistered) {
            try {
                context.unregisterReceiver(classicDiscoveryReceiver)
            } catch (_: Exception) {
            }
            classicReceiverRegistered = false
        }
        super.handleOnDestroy()
    }
}
