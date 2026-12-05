package com.zer0.arduinosim.ui.components

import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Build
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material.icons.filled.Download
import androidx.compose.material.icons.filled.Memory
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.UploadFile
import androidx.compose.material.icons.filled.Usb
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.zer0.arduinosim.hardware.FirmwareUploader
import com.zer0.arduinosim.hardware.UploadPhase
import com.zer0.arduinosim.model.LanguageCode
import com.zer0.arduinosim.ui.theme.LocalIdeColors
import com.zer0.arduinosim.ui.theme.MonoFamily
import com.zer0.arduinosim.viewmodel.FirmwareSource
import com.zer0.arduinosim.viewmodel.IdeUiState

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun HardwareUploadDialog(
    uiState: IdeUiState,
    onDismiss: () -> Unit,
    onSelectBoard: (String) -> Unit,
    onRefreshUsb: () -> Unit,
    onSetBridgeUrl: (String) -> Unit,
    onSetBridgePort: (String) -> Unit,
    onSetUploadBaud: (Int) -> Unit,
    onSetEspFlashOffset: (Int) -> Unit,
    onSetFirmwareSource: (FirmwareSource) -> Unit,
    onVerifyOnly: () -> Unit,
    onCompileOnly: () -> Unit,
    onUpload: (String) -> Unit,
    onReadMemoryOtg: () -> Unit,
    onLoadFirmwareUri: (Uri) -> Unit,
    onExportFirmwareUri: (Uri) -> Unit
) {
    val ideColors = LocalIdeColors.current
    val isMs = uiState.lang == LanguageCode.MS
    val board = uiState.selectedBoard
    val hw = uiState.hardware
    val isEsp = board.family == "esp32" || board.id == "esp8266"
    val isPico = board.fqbn.startsWith("rp2040:")
    val clipboard = LocalClipboardManager.current
    var showTermuxGuide by remember { mutableStateOf(false) }

    val firmwarePicker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) onLoadFirmwareUri(uri)
    }

    val exportExt = when {
        isPico -> "uf2"
        isEsp -> "bin"
        else -> "hex"
    }
    val firmwareExporter = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("*/*")) { uri ->
        if (uri != null) onExportFirmwareUri(uri)
    }

    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(usePlatformDefaultWidth = false)
    ) {
        BackHandler(onBack = onDismiss)
        Surface(
            modifier = Modifier
                .fillMaxSize()
                .safeDrawingPadding()
                .padding(8.dp),
            shape = RoundedCornerShape(16.dp),
            color = ideColors.panelSurface,
            tonalElevation = 6.dp
        ) {
            Column(modifier = Modifier.fillMaxSize()) {
                // Header
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(ideColors.headerSurface)
                        .padding(horizontal = 14.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Icon(Icons.Filled.Usb, contentDescription = uiState.t.uploadBoard, tint = MaterialTheme.colorScheme.primary)
                    Column(Modifier.weight(1f)) {
                        Text(
                            text = if (isMs) "Verify, Kompil & Muat Naik Board" else "Verify, Compile & Upload to Board",
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.Bold
                        )
                        Text(
                            text = "${board.name} · ${board.fqbn}",
                            fontFamily = MonoFamily,
                            fontSize = 11.5.sp,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                    IconButton(
                        onClick = onDismiss,
                        modifier = Modifier.minimumInteractiveComponentSize().testTag("hw_upload_close_button")
                    ) {
                        Icon(Icons.Filled.Close, contentDescription = uiState.t.close)
                    }
                }
                HorizontalDivider(color = ideColors.borderSubtle)

                Column(
                    modifier = Modifier
                        .weight(1f)
                        .verticalScroll(rememberScrollState())
                        .padding(12.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    // Quick Board Selector
                    Row(
                        modifier = Modifier.horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        uiState.boards.take(8).forEach { b ->
                            FilterChip(
                                selected = b.id == board.id,
                                onClick = { onSelectBoard(b.id) },
                                label = { Text(b.name, fontSize = 11.sp) }
                            )
                        }
                    }

                    // USB OTG Status Card
                    Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                        Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                Text(
                                    text = if (isMs) "Peranti USB OTG Dikesan (${hw.usbDevices.size})" else "USB OTG Devices (${hw.usbDevices.size})",
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 13.sp
                                )
                                IconButton(
                                    onClick = onRefreshUsb,
                                    modifier = Modifier.minimumInteractiveComponentSize().testTag("hw_refresh_usb_button")
                                ) {
                                    Icon(Icons.Filled.Refresh, contentDescription = "Refresh USB")
                                }
                            }
                            if (hw.usbDevices.isEmpty()) {
                                Text(
                                    text = if (isMs)
                                        "Tiada kabel OTG / board disambung. Sambungkan Arduino (CH340/CP210x/FTDI/CDC ACM) dan ketik Segar Semula."
                                    else
                                        "No USB OTG board detected. Connect via OTG adapter and tap Refresh.",
                                    fontSize = 12.sp,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            } else {
                                hw.usbDevices.forEach { dev ->
                                    Text(
                                        text = "${dev.deviceName} · ${dev.chip.name} (VID:0x${dev.vendorId.toString(16)} PID:0x${dev.productId.toString(16)})",
                                        fontFamily = MonoFamily,
                                        fontSize = 11.5.sp,
                                        color = ideColors.positive
                                    )
                                }
                            }
                            OutlinedButton(
                                onClick = onReadMemoryOtg,
                                enabled = !hw.isBusy,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .testTag("hw_read_memory_button")
                            ) {
                                Icon(Icons.Filled.Memory, contentDescription = null, modifier = Modifier.size(16.dp))
                                Spacer(Modifier.width(6.dp))
                                Text(
                                    text = if (isMs) "Baca Flash, SRAM & Memori Board (OTG)" else "Read Board Flash & SRAM (OTG)",
                                    fontSize = 12.sp
                                )
                            }
                        }
                    }

                    // Physical Board OTG Memory Report Card
                    hw.memoryReport?.let { rep ->
                        Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                            Column(
                                modifier = Modifier
                                    .padding(12.dp)
                                    .testTag("hw_memory_report_card"),
                                verticalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Text(
                                        text = "${rep.chipName} · ${rep.protocol}",
                                        fontWeight = FontWeight.Bold,
                                        fontSize = 13.sp,
                                        color = ideColors.positive
                                    )
                                    Text(
                                        text = rep.signatureHex,
                                        fontFamily = MonoFamily,
                                        fontSize = 10.5.sp,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                }
                                Text(
                                    text = rep.bootloaderInfo,
                                    fontFamily = MonoFamily,
                                    fontSize = 11.sp,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                                val flashFrac = if (rep.flashTotalBytes > 0) {
                                    (rep.flashUsedBytes.toFloat() / rep.flashTotalBytes.toFloat()).coerceIn(0f, 1f)
                                } else 0f
                                Text(
                                    text = "Flash: ${rep.flashUsedBytes} / ${rep.flashTotalBytes} B (${(flashFrac * 100).toInt()}%)",
                                    fontFamily = MonoFamily,
                                    fontSize = 11.5.sp,
                                    fontWeight = FontWeight.SemiBold
                                )
                                LinearProgressIndicator(progress = { flashFrac }, modifier = Modifier.fillMaxWidth())
                                Text(
                                    text = "SRAM: ${rep.sramDetail}",
                                    fontFamily = MonoFamily,
                                    fontSize = 11.5.sp
                                )
                                Text(
                                    text = "EEPROM: ${rep.eepromUsedBytes?.let { "$it B digunakan / " } ?: ""}${rep.eepromTotalBytes} B jumlah",
                                    fontFamily = MonoFamily,
                                    fontSize = 11.sp,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                                Column(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clip(RoundedCornerShape(6.dp))
                                        .background(ideColors.editorBackground)
                                        .padding(8.dp)
                                ) {
                                    Text(
                                        text = if (isMs) "Previu Memori Flash OTG:" else "OTG Flash Memory Preview:",
                                        fontSize = 10.5.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        color = MaterialTheme.colorScheme.primary
                                    )
                                    Text(
                                        text = rep.flashHexPreview,
                                        fontFamily = MonoFamily,
                                        fontSize = 10.sp
                                    )
                                }
                            }
                        }
                    }

                    // Source Selection Card
                    Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                        Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text(if (isMs) "Sumber Firmware" else "Firmware Source", fontWeight = FontWeight.Bold, fontSize = 13.sp)

                            SourceRadioRow(
                                selected = hw.firmwareSource == FirmwareSource.BRIDGE,
                                label = if (isMs) "Jambatan arduino-cli -> USB OTG Android" else "arduino-cli Bridge -> Android USB OTG",
                                onClick = { onSetFirmwareSource(FirmwareSource.BRIDGE) }
                            )
                            SourceRadioRow(
                                selected = hw.firmwareSource == FirmwareSource.BRIDGE_DIRECT,
                                label = if (isMs) "Kompil & Upload Terus melalui arduino-cli" else "arduino-cli Direct Compile & Upload",
                                onClick = { onSetFirmwareSource(FirmwareSource.BRIDGE_DIRECT) }
                            )
                            SourceRadioRow(
                                selected = hw.firmwareSource == FirmwareSource.FILE,
                                label = hw.customFileName ?: (if (isMs) "Pilih Fail Tempatan (.hex / .bin)" else "Local Firmware File (.hex / .bin)"),
                                onClick = { onSetFirmwareSource(FirmwareSource.FILE) }
                            )

                            if (hw.firmwareSource != FirmwareSource.FILE) {
                                OutlinedTextField(
                                    value = hw.bridgeUrl,
                                    onValueChange = onSetBridgeUrl,
                                    label = { Text("arduino-cli Bridge URL") },
                                    singleLine = true,
                                    textStyle = TextStyle(fontFamily = MonoFamily, fontSize = 12.sp),
                                    modifier = Modifier.fillMaxWidth()
                                )
                                if (hw.firmwareSource == FirmwareSource.BRIDGE_DIRECT) {
                                    OutlinedTextField(
                                        value = hw.bridgePort,
                                        onValueChange = onSetBridgePort,
                                        label = { Text("Serial Port (/dev/ttyUSB0 / COM3)") },
                                        singleLine = true,
                                        textStyle = TextStyle(fontFamily = MonoFamily, fontSize = 12.sp),
                                        modifier = Modifier.fillMaxWidth()
                                    )
                                }
                            } else {
                                OutlinedButton(
                                    onClick = { firmwarePicker.launch(arrayOf("*/*")) },
                                    modifier = Modifier.testTag("hw_pick_firmware_button")
                                ) {
                                    Icon(Icons.Filled.UploadFile, contentDescription = null, modifier = Modifier.size(16.dp))
                                    Spacer(Modifier.width(5.dp))
                                    Text(if (isMs) "Pilih Fail .hex / .bin" else "Pick .hex / .bin File")
                                }
                            }

                            // Baud / Flash Offset Options
                            if (!isEsp) {
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                                    Text("Baud:", fontSize = 12.sp)
                                    listOf(115200, 57600).forEach { b ->
                                        FilterChip(
                                            selected = hw.uploadBaud == b,
                                            onClick = { onSetUploadBaud(b) },
                                            label = { Text("$b", fontFamily = MonoFamily, fontSize = 11.sp) }
                                        )
                                    }
                                }
                            } else {
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                                    Text("Offset:", fontSize = 12.sp)
                                    listOf(0x10000 to "0x10000 (App)", 0x0 to "0x0 (Merged)").forEach { (off, lbl) ->
                                        FilterChip(
                                            selected = hw.espFlashOffset == off,
                                            onClick = { onSetEspFlashOffset(off) },
                                            label = { Text(lbl, fontFamily = MonoFamily, fontSize = 11.sp) }
                                        )
                                    }
                                }
                            }
                        }
                    }

                    // Primary Actions
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        OutlinedButton(onClick = onVerifyOnly, enabled = !hw.isBusy, modifier = Modifier.testTag("hw_verify_button")) {
                            Icon(Icons.Filled.Check, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(4.dp))
                            Text(uiState.t.verify, fontSize = 12.sp)
                        }
                        OutlinedButton(onClick = onCompileOnly, enabled = !hw.isBusy, modifier = Modifier.testTag("hw_compile_button")) {
                            Icon(Icons.Filled.Build, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(4.dp))
                            Text(if (isMs) "Kompil Sahaja" else "Compile Only", fontSize = 12.sp)
                        }
                        Button(onClick = { onUpload("normal") }, enabled = !hw.isBusy, modifier = Modifier.testTag("hw_flash_button")) {
                            Icon(Icons.Filled.Usb, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(4.dp))
                            Text(if (isMs) "Muat Naik Board" else "Upload to Board", fontSize = 12.sp)
                        }
                        if (!isEsp && !isPico) {
                            OutlinedButton(onClick = { onUpload("avr_blink_test") }, enabled = !hw.isBusy) {
                                Text("AVR Blink Test", fontSize = 12.sp)
                            }
                        }
                        if (isEsp) {
                            OutlinedButton(onClick = { onUpload("esp_probe_only") }, enabled = !hw.isBusy) {
                                Text("ESP Sync Probe", fontSize = 12.sp)
                            }
                        }
                        OutlinedButton(
                            onClick = { firmwareExporter.launch("${uiState.sketchName}.$exportExt") },
                            enabled = !hw.isBusy
                        ) {
                            Icon(Icons.Filled.Download, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(4.dp))
                            Text(".$exportExt", fontFamily = MonoFamily, fontSize = 12.sp)
                        }
                    }

                    // Progress + Logs
                    if (hw.progress != null) {
                        val p = hw.progress
                        Card(colors = CardDefaults.cardColors(containerColor = ideColors.editorBackground)) {
                            Column(Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                Text(
                                    text = "${p.phase} · ${p.pct}%",
                                    fontFamily = MonoFamily,
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 12.sp,
                                    color = if (p.phase == UploadPhase.ERROR) ideColors.danger else MaterialTheme.colorScheme.primary
                                )
                                LinearProgressIndicator(progress = { (p.pct / 100f).coerceIn(0f, 1f) }, modifier = Modifier.fillMaxWidth())
                                Text(p.message, fontSize = 12.sp)
                            }
                        }
                    }

                    if (hw.logs.isNotEmpty()) {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(8.dp))
                                .background(ideColors.editorBackground)
                                .padding(10.dp),
                            verticalArrangement = Arrangement.spacedBy(3.dp)
                        ) {
                            hw.logs.forEach { ln ->
                                Text(ln, fontFamily = MonoFamily, fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                        }
                    }

                    // Collapsible Termux Bridge Script Guide
                    TextButton(onClick = { showTermuxGuide = !showTermuxGuide }) {
                        Text(
                            if (showTermuxGuide) "Sembunyikan Skrip Termux Bridge"
                            else "Panduan Skrip arduino-cli Bridge (Termux / PC)",
                            fontSize = 12.sp
                        )
                    }
                    AnimatedVisibility(visible = showTermuxGuide) {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(8.dp))
                                .background(ideColors.editorBackground)
                                .padding(10.dp),
                            verticalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            OutlinedButton(onClick = {
                                clipboard.setText(AnnotatedString(FirmwareUploader.TERMUX_ARDUINO_CLI_BRIDGE_SCRIPT))
                            }) {
                                Icon(Icons.Filled.ContentCopy, contentDescription = "Copy Script", modifier = Modifier.size(15.dp))
                                Spacer(Modifier.width(5.dp))
                                Text("Salin arduino_bridge.py", fontSize = 12.sp)
                            }
                            Text(
                                text = FirmwareUploader.TERMUX_ARDUINO_CLI_BRIDGE_SCRIPT,
                                fontFamily = MonoFamily,
                                fontSize = 10.sp
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun SourceRadioRow(selected: Boolean, label: String, onClick: () -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(6.dp))
            .background(if (selected) MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.25f) else androidx.compose.ui.graphics.Color.Transparent)
            .padding(vertical = 2.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        RadioButton(selected = selected, onClick = onClick)
        Text(label, fontSize = 12.sp)
    }
}
