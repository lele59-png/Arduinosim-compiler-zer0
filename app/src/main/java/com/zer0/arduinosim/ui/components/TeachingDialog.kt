package com.zer0.arduinosim.ui.components

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material.icons.filled.School
import androidx.compose.material.icons.filled.Usb
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Tab
import androidx.compose.material3.TabRow
import androidx.compose.material3.Text
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.zer0.arduinosim.model.BuiltInExample
import com.zer0.arduinosim.model.LanguageCode
import com.zer0.arduinosim.model.getBoardPinReference
import com.zer0.arduinosim.model.getBoardPinReferenceSummary
import com.zer0.arduinosim.ui.theme.LocalIdeColors
import com.zer0.arduinosim.ui.theme.MonoFamily
import com.zer0.arduinosim.viewmodel.IdeUiState

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun TeachingDialog(
    uiState: IdeUiState,
    onDismiss: () -> Unit,
    onSelectBoard: (String) -> Unit,
    onLoadExample: (BuiltInExample) -> Unit,
    onOpenHardwareUpload: () -> Unit
) {
    val ideColors = LocalIdeColors.current
    val isMs = uiState.lang == LanguageCode.MS
    val board = uiState.selectedBoard
    val clipboard = LocalClipboardManager.current
    var activeTab by remember { mutableIntStateOf(0) }
    var copiedMsg by remember { mutableStateOf<String?>(null) }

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
                    Icon(Icons.Filled.School, contentDescription = uiState.t.navTeaching, tint = MaterialTheme.colorScheme.primary)
                    Column(Modifier.weight(1f)) {
                        Text(
                            text = if (isMs) "Pusat Pembelajaran & Panduan Pin" else "Learning Center & Pin Reference",
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.Bold
                        )
                        Text(
                            text = "${board.name} · ${board.mcu} (${board.voltage}V)",
                            fontFamily = MonoFamily,
                            fontSize = 11.5.sp,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                    IconButton(
                        onClick = onDismiss,
                        modifier = Modifier.minimumInteractiveComponentSize().testTag("teaching_close_button")
                    ) {
                        Icon(Icons.Filled.Close, contentDescription = uiState.t.close)
                    }
                }

                // Quick Board Switcher
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState())
                        .padding(horizontal = 12.dp, vertical = 6.dp),
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    uiState.boards.take(10).forEach { b ->
                        FilterChip(
                            selected = b.id == board.id,
                            onClick = { onSelectBoard(b.id) },
                            label = { Text(b.name, fontSize = 11.sp) }
                        )
                    }
                }

                TabRow(selectedTabIndex = activeTab) {
                    Tab(
                        selected = activeTab == 0,
                        onClick = { activeTab = 0 },
                        text = { Text(if (isMs) "Rujukan Pin" else "Pin Reference", fontSize = 12.sp) }
                    )
                    Tab(
                        selected = activeTab == 1,
                        onClick = { activeTab = 1 },
                        text = { Text(if (isMs) "Panduan Library" else "Library Guides", fontSize = 12.sp) }
                    )
                    Tab(
                        selected = activeTab == 2,
                        onClick = { activeTab = 2 },
                        text = { Text(if (isMs) "Verify & Upload" else "Verify & Upload", fontSize = 12.sp) }
                    )
                }

                copiedMsg?.let {
                    Text(it, color = ideColors.positive, fontSize = 11.5.sp, modifier = Modifier.padding(horizontal = 12.dp, vertical = 4.dp))
                }

                when (activeTab) {
                    0 -> {
                        val summary = remember(board) { getBoardPinReferenceSummary(board) }
                        val pinList = remember(board) {
                            (board.digitalPins.take(14) + board.analogPins.take(6) + listOf("5V", "3.3V", "GND")).distinct()
                        }

                        LazyColumn(
                            modifier = Modifier.weight(1f).padding(12.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            item {
                                Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                                    Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                        Text(board.name, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                                        Text("Digital: ${summary.digitalList}", fontFamily = MonoFamily, fontSize = 11.5.sp)
                                        Text("PWM: ${summary.outputPwmList}", fontFamily = MonoFamily, fontSize = 11.5.sp)
                                        Text("Analog (${summary.adcResolutionLabel}): ${summary.analogInputList}", fontFamily = MonoFamily, fontSize = 11.5.sp)
                                        Text("I2C: ${summary.i2cLabel} · SPI: ${summary.spiLabel}", fontFamily = MonoFamily, fontSize = 11.5.sp)
                                        Text("LED_BUILTIN: ${summary.ledBuiltinLabel}", fontFamily = MonoFamily, fontSize = 11.5.sp)
                                    }
                                }
                            }

                            items(pinList, key = { it }) { pName ->
                                val info = getBoardPinReference(board, pName)
                                Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                                    Column(Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                            Text(info.refCode, fontFamily = MonoFamily, fontWeight = FontWeight.Bold, fontSize = 13.sp)
                                            Text(if (isMs) info.sectionLabelMs else info.sectionLabelEn, fontSize = 10.5.sp, color = MaterialTheme.colorScheme.primary)
                                        }
                                        FlowRow(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                            info.functions.forEach { fn ->
                                                Text(
                                                    text = fn,
                                                    fontFamily = MonoFamily,
                                                    fontSize = 10.sp,
                                                    modifier = Modifier
                                                        .clip(RoundedCornerShape(4.dp))
                                                        .background(MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.6f))
                                                        .padding(horizontal = 6.dp, vertical = 2.dp)
                                                )
                                            }
                                        }
                                        Text(if (isMs) info.noteMs else info.noteEn, fontSize = 11.5.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                    }
                                }
                            }
                        }
                    }

                    1 -> {
                        val installedLibs = uiState.libraries.filter { it.installed }
                        LazyColumn(
                            modifier = Modifier.weight(1f).padding(12.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            items(installedLibs, key = { it.id }) { lib ->
                                val snippet = lib.sampleSnippet.ifBlank { "#include <${lib.headers.firstOrNull() ?: "${lib.name}.h"}>" }
                                val matchingEx = uiState.examples.firstOrNull { ex ->
                                    ex.files.any { f -> lib.headers.any { h -> f.content.contains(h, true) } }
                                }
                                Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                                    Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                        Text("${lib.name} (${lib.headers.joinToString(", ")})", fontWeight = FontWeight.Bold, fontSize = 13.5.sp)
                                        Text(if (isMs) lib.descriptionMs else lib.descriptionEn, fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                        Text(
                                            text = "I2C: ${board.i2c.sda}/${board.i2c.scl} · PWM: ${board.pwmPins.take(4).joinToString(",")}",
                                            fontFamily = MonoFamily,
                                            fontSize = 11.sp,
                                            color = MaterialTheme.colorScheme.primary
                                        )
                                        Text(
                                            text = snippet,
                                            fontFamily = MonoFamily,
                                            fontSize = 11.sp,
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .clip(RoundedCornerShape(6.dp))
                                                .background(ideColors.editorBackground)
                                                .padding(8.dp)
                                        )
                                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                            OutlinedButton(onClick = {
                                                clipboard.setText(AnnotatedString(snippet))
                                                copiedMsg = if (isMs) "Kod disalin ke papan klip." else "Snippet copied to clipboard."
                                            }) {
                                                Icon(Icons.Filled.ContentCopy, contentDescription = "Copy", modifier = Modifier.size(14.dp))
                                                Spacer(Modifier.width(4.dp))
                                                Text(if (isMs) "Salin Kod" else "Copy Snippet", fontSize = 11.5.sp)
                                            }
                                            if (matchingEx != null) {
                                                Button(onClick = {
                                                    onLoadExample(matchingEx)
                                                    onDismiss()
                                                }) {
                                                    Text(uiState.t.loadExample, fontSize = 11.5.sp)
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }

                    else -> {
                        Column(
                            modifier = Modifier
                                .weight(1f)
                                .verticalScroll(rememberScrollState())
                                .padding(14.dp),
                            verticalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            StepGuideCard(
                                step = "1",
                                title = if (isMs) "Semak & Kompil (Verify)" else "Verify & Compile",
                                body = if (isMs)
                                    "Tekan butang Semak di bar atas untuk menganalisis sintaks C++, mengesan #include library, dan menyemak penggunaan Flash (${board.flashKB}KB) serta SRAM (${board.sramKB}KB)."
                                else
                                    "Tap Verify in the top toolbar to validate C++ syntax, check #include headers, and calculate Flash (${board.flashKB}KB) and SRAM (${board.sramKB}KB) budgets."
                            )
                            StepGuideCard(
                                step = "2",
                                title = if (isMs) "Uji di Simulator 2D & 3D" else "Test on 2D & 3D Breadboard",
                                body = if (isMs)
                                    "Jalankan VM Arduino secara masa nyata untuk menguji LED, Servo, Sensor Ultrasonik, DHT11, LCD I2C, dan Serial Monitor sebelum menyambung perkakasan sebenar."
                                else
                                    "Run the real-time Arduino VM to verify LEDs, Servos, Ultrasonic, DHT11, I2C LCD, and Serial Monitor waveforms before flashing physical hardware."
                            )
                            StepGuideCard(
                                step = "3",
                                title = if (isMs) "Muat Naik Board Sebenar (USB OTG / arduino-cli)" else "Flash Physical Hardware (USB OTG / arduino-cli)",
                                body = if (isMs)
                                    "Sambungkan board melalui kabel USB OTG Android (CH340, CP210x, FTDI, CDC ACM). Pilih sumber .hex/.bin atau gunakan jambatan Termux arduino-cli untuk kompilasi penuh."
                                else
                                    "Connect your board via Android USB OTG (CH340, CP210x, FTDI, CDC ACM). Flash via native STK500v1 / ESP SLIP / RP2040 UF2 or connect the Termux arduino-cli bridge."
                            )

                            Spacer(Modifier.height(4.dp))
                            Button(
                                onClick = {
                                    onDismiss()
                                    onOpenHardwareUpload()
                                },
                                modifier = Modifier.fillMaxWidth().testTag("teaching_open_upload_button")
                            ) {
                                Icon(Icons.Filled.Usb, contentDescription = uiState.t.uploadBoard, modifier = Modifier.size(18.dp))
                                Spacer(Modifier.width(6.dp))
                                Text(uiState.t.uploadBoard)
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun StepGuideCard(step: String, title: String, body: String) {
    Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
        Row(
            modifier = Modifier.padding(12.dp),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
            verticalAlignment = Alignment.Top
        ) {
            Text(
                text = step,
                fontFamily = MonoFamily,
                fontWeight = FontWeight.Bold,
                fontSize = 14.sp,
                color = MaterialTheme.colorScheme.onPrimary,
                modifier = Modifier
                    .clip(RoundedCornerShape(8.dp))
                    .background(MaterialTheme.colorScheme.primary)
                    .padding(horizontal = 9.dp, vertical = 4.dp)
            )
            Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                Text(title, fontWeight = FontWeight.Bold, fontSize = 13.5.sp)
                Text(body, fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
    }
}
