package com.zer0.arduinosim.ui.components

import android.content.Intent
import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Android
import androidx.compose.material.icons.filled.Archive
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Code
import androidx.compose.material.icons.filled.ControlPointDuplicate
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.DeveloperBoard
import androidx.compose.material.icons.filled.Download
import androidx.compose.material.icons.filled.Extension
import androidx.compose.material.icons.filled.Folder
import androidx.compose.material.icons.filled.FolderOpen
import androidx.compose.material.icons.filled.LibraryBooks
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.SystemUpdate
import androidx.compose.material.icons.filled.UploadFile
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Slider
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Tab
import androidx.compose.material3.TabRow
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.zer0.arduinosim.data.DefaultLibraries
import com.zer0.arduinosim.model.ArduinoLibrary
import com.zer0.arduinosim.model.BoardDefinition
import com.zer0.arduinosim.model.BuiltInExample
import com.zer0.arduinosim.model.LanguageCode
import com.zer0.arduinosim.model.LayoutMode
import com.zer0.arduinosim.model.LibrarySimStatus
import com.zer0.arduinosim.model.SaveLocation
import com.zer0.arduinosim.model.SavedSketch
import com.zer0.arduinosim.model.ThemeMode
import com.zer0.arduinosim.ui.theme.LocalIdeColors
import com.zer0.arduinosim.ui.theme.MonoFamily
import com.zer0.arduinosim.viewmodel.ActiveModalType
import com.zer0.arduinosim.viewmodel.IdeUiState
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

private val SAMPLE_PLUGIN_JSON = """
{
  "id": "custom_relay_mod",
  "name": "Custom LED Module",
  "nameMs": "Modul LED Tersuai",
  "category": "output",
  "width": 52,
  "height": 48,
  "model": "led",
  "params": { "color": "#22c55e" },
  "pins": [
    { "name": "VCC", "type": "power", "x": 16, "y": 44 },
    { "name": "GND", "type": "ground", "x": 36, "y": 44 }
  ]
}
""".trimIndent()

private val SAMPLE_PLUGIN_SVG = """<rect x="6" y="6" width="40" height="32" rx="6" fill="#0d9488"/>"""

@Composable
fun ManagersSheet(
    modal: ActiveModalType,
    uiState: IdeUiState,
    onDismiss: () -> Unit,
    onSelectBoard: (String) -> Unit,
    onToggleInstallLib: (String) -> Unit,
    onUpdateLib: (String) -> Unit,
    onImportLibZip: (Uri, (Result<ArduinoLibrary>) -> Unit) -> Unit,
    onOpenTeaching: () -> Unit,
    onLoadExample: (BuiltInExample) -> Unit,
    onLoadRecent: (SavedSketch) -> Unit,
    onCreateSketch: (String) -> Unit,
    onSaveSketchAs: (String) -> Unit,
    onSaveToApk: (String?) -> Unit,
    onSaveToStorage: (String?) -> Unit,
    onDuplicateSimulator: () -> Unit,
    onDeleteSimulator: () -> Unit,
    onDeleteSavedSketch: (SavedSketch) -> Unit,
    onExportSketchZip: (Uri) -> Unit,
    onRegisterPlugin: (String, String) -> Result<*>,
    onSetLang: (LanguageCode) -> Unit,
    onSetTheme: (ThemeMode) -> Unit,
    onSetFontSize: (Int) -> Unit,
    onSetLayoutMode: (LayoutMode) -> Unit,
    onSetBuzzerAudio: (Boolean) -> Unit,
    onSetGithubRepo: (String) -> Unit,
    onCheckForUpdates: (String?) -> Unit
) {
    val ideColors = LocalIdeColors.current
    val t = uiState.t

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
                // Modal Header
                val (title, subtitle, icon) = when (modal) {
                    ActiveModalType.BOARDS -> Triple(t.boardsTitle, t.boardsSubtitle, Icons.Filled.DeveloperBoard)
                    ActiveModalType.LIBRARIES -> Triple(t.libsTitle, t.libsSubtitle, Icons.Filled.LibraryBooks)
                    ActiveModalType.SKETCHES -> Triple(t.sketchesTitle, t.sketchesSubtitle, Icons.Filled.FolderOpen)
                    ActiveModalType.PLUGINS -> Triple(t.pluginsTitle, t.pluginsSubtitle, Icons.Filled.Extension)
                    ActiveModalType.SETTINGS -> Triple(t.settingsTitle, t.archTitle, Icons.Filled.Settings)
                }

                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(ideColors.headerSurface)
                        .padding(horizontal = 14.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Icon(icon, contentDescription = title, tint = MaterialTheme.colorScheme.primary)
                    Column(Modifier.weight(1f)) {
                        Text(title, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                        Text(subtitle, fontSize = 11.5.sp, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 2)
                    }
                    IconButton(
                        onClick = onDismiss,
                        modifier = Modifier.minimumInteractiveComponentSize().testTag("managers_close_button")
                    ) {
                        Icon(Icons.Filled.Close, contentDescription = t.close)
                    }
                }
                HorizontalDivider(color = ideColors.borderSubtle)

                Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
                    when (modal) {
                        ActiveModalType.BOARDS -> BoardsManagerContent(
                            uiState = uiState,
                            onSelectBoard = {
                                onSelectBoard(it)
                                onDismiss()
                            },
                            onLoadExample = {
                                onLoadExample(it)
                                onDismiss()
                            }
                        )

                        ActiveModalType.LIBRARIES -> LibrariesManagerContent(
                            uiState = uiState,
                            onToggleInstall = onToggleInstallLib,
                            onUpdate = onUpdateLib,
                            onImportZip = onImportLibZip,
                            onOpenTeaching = {
                                onDismiss()
                                onOpenTeaching()
                            }
                        )

                        ActiveModalType.SKETCHES -> SketchesManagerContent(
                            uiState = uiState,
                            onLoadExample = {
                                onLoadExample(it)
                                onDismiss()
                            },
                            onLoadRecent = {
                                onLoadRecent(it)
                                onDismiss()
                            },
                            onCreateSketch = {
                                onCreateSketch(it)
                                onDismiss()
                            },
                            onSaveToApk = onSaveToApk,
                            onSaveToStorage = onSaveToStorage,
                            onDuplicateSimulator = onDuplicateSimulator,
                            onDeleteSimulator = onDeleteSimulator,
                            onDeleteSavedSketch = onDeleteSavedSketch,
                            onExportZip = onExportSketchZip
                        )

                        ActiveModalType.PLUGINS -> PluginsStudioContent(
                            uiState = uiState,
                            onRegisterPlugin = onRegisterPlugin
                        )

                        ActiveModalType.SETTINGS -> SettingsContent(
                            uiState = uiState,
                            onSelectBoard = onSelectBoard,
                            onSetLang = onSetLang,
                            onSetTheme = onSetTheme,
                            onSetFontSize = onSetFontSize,
                            onSetLayoutMode = onSetLayoutMode,
                            onSetBuzzerAudio = onSetBuzzerAudio,
                            onSetGithubRepo = onSetGithubRepo,
                            onCheckForUpdates = onCheckForUpdates
                        )
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun BoardsManagerContent(
    uiState: IdeUiState,
    onSelectBoard: (String) -> Unit,
    onLoadExample: (BuiltInExample) -> Unit
) {
    val t = uiState.t
    var query by remember { mutableStateOf("") }
    var familyFilter by remember { mutableStateOf("all") }
    var inspectJsonBoard by remember { mutableStateOf<BoardDefinition?>(null) }

    val jsonPretty = remember { Json { prettyPrint = true } }

    Column(modifier = Modifier.fillMaxSize().padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        OutlinedTextField(
            value = query,
            onValueChange = { query = it },
            placeholder = { Text("Uno, ESP32, Nano, Mega, Pico...", fontSize = 12.sp) },
            singleLine = true,
            modifier = Modifier.fillMaxWidth().testTag("boards_search_input")
        )

        Row(
            modifier = Modifier.horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            listOf("all" to t.filterAll, "avr" to "AVR / Arduino", "esp32" to "ESP32", "other" to "ARM / RP2040").forEach { (id, lbl) ->
                FilterChip(
                    selected = familyFilter == id,
                    onClick = { familyFilter = id },
                    label = { Text(lbl, fontSize = 11.5.sp) }
                )
            }
        }

        if (inspectJsonBoard != null) {
            val jb = inspectJsonBoard!!
            Card(
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant)
            ) {
                Column(Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                        Text("${jb.name} JSON", fontWeight = FontWeight.Bold, fontSize = 13.sp)
                        TextButton(onClick = { inspectJsonBoard = null }) { Text(t.close) }
                    }
                    Text(
                        text = jsonPretty.encodeToString(jb).take(900),
                        fontFamily = MonoFamily,
                        fontSize = 10.5.sp
                    )
                }
            }
        }

        val filtered = remember(uiState.boards, query, familyFilter) {
            uiState.boards.filter { b ->
                val famOk = when (familyFilter) {
                    "avr" -> b.family == "avr" || b.name.contains("Arduino", ignoreCase = true)
                    "esp32" -> b.family == "esp32" || b.id.contains("esp", ignoreCase = true)
                    "other" -> b.family !in listOf("avr", "esp32")
                    else -> true
                }
                val qOk = query.isBlank() || b.name.contains(query, true) || b.mcu.contains(query, true) || b.fqbn.contains(query, true)
                famOk && qOk
            }
        }

        LazyColumn(
            modifier = Modifier.weight(1f),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            items(filtered, key = { it.id }) { b ->
                val isSelected = b.id == uiState.selectedBoardId
                val matchingExamples = remember(b.id) {
                    uiState.examples.filter { it.boardId == b.id || b.id in it.boardIds }.take(3)
                }
                Card(
                    modifier = Modifier
                        .fillMaxWidth()
                        .border(
                            width = if (isSelected) 1.5.dp else 1.dp,
                            color = if (isSelected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outlineVariant,
                            shape = RoundedCornerShape(12.dp)
                        ),
                    colors = CardDefaults.cardColors(
                        containerColor = if (isSelected) MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.28f)
                        else MaterialTheme.colorScheme.surface
                    )
                ) {
                    Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween) {
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Box(Modifier.size(14.dp).clip(CircleShape).background(parseHexColor(b.pcbColor)))
                                Column {
                                    Text(b.name, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                                    Text(b.fqbn, fontFamily = MonoFamily, fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                }
                            }
                            if (isSelected) {
                                Text(t.boardSelected, color = MaterialTheme.colorScheme.primary, fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold)
                            }
                        }

                        Text(
                            text = "${t.mcu}: ${b.mcu} · ${b.clockHz / 1_000_000} MHz · ${b.flashKB}KB Flash · ${b.sramKB}KB SRAM · ${b.voltage}V",
                            fontFamily = MonoFamily,
                            fontSize = 11.sp,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )

                        if (matchingExamples.isNotEmpty()) {
                            FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                matchingExamples.forEach { ex ->
                                    FilterChip(
                                        selected = false,
                                        onClick = { onLoadExample(ex) },
                                        label = {
                                            Text(
                                                if (uiState.lang == LanguageCode.MS) ex.titleMs else ex.titleEn,
                                                fontSize = 10.5.sp
                                            )
                                        }
                                    )
                                }
                            }
                        }

                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Button(
                                onClick = { onSelectBoard(b.id) },
                                enabled = !isSelected,
                                modifier = Modifier.testTag("select_board_${b.id}")
                            ) {
                                Text(if (isSelected) t.boardSelected else t.selectBoard, fontSize = 12.sp)
                            }
                            OutlinedButton(onClick = { inspectJsonBoard = b }) {
                                Icon(Icons.Filled.Code, contentDescription = t.jsonSpec, modifier = Modifier.size(15.dp))
                                Spacer(Modifier.width(4.dp))
                                Text("JSON", fontSize = 12.sp)
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun LibrariesManagerContent(
    uiState: IdeUiState,
    onToggleInstall: (String) -> Unit,
    onUpdate: (String) -> Unit,
    onImportZip: (Uri, (Result<ArduinoLibrary>) -> Unit) -> Unit,
    onOpenTeaching: () -> Unit
) {
    val t = uiState.t
    var query by remember { mutableStateOf("") }
    var filter by remember { mutableStateOf("all") }
    var zipStatus by remember { mutableStateOf<String?>(null) }

    val detectedHeaders = remember(uiState.files) {
        DefaultLibraries.detectIncludesInCode(uiState.files.joinToString("\n") { it.content })
    }

    val zipPicker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) {
            onImportZip(uri) { res ->
                zipStatus = res.fold(
                    onSuccess = { "${t.zipInstalled} (${it.name})" },
                    onFailure = { "${t.zipInvalid} ${it.message.orEmpty()}" }
                )
            }
        }
    }

    Column(modifier = Modifier.fillMaxSize().padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
            Button(
                onClick = { zipPicker.launch(arrayOf("application/zip", "application/x-zip-compressed", "*/*")) },
                modifier = Modifier.testTag("libraries_import_zip_button")
            ) {
                Icon(Icons.Filled.UploadFile, contentDescription = t.uploadZip, modifier = Modifier.size(16.dp))
                Spacer(Modifier.width(5.dp))
                Text(t.uploadZip, fontSize = 12.sp)
            }
            OutlinedButton(onClick = onOpenTeaching) {
                Text(t.navTeaching, fontSize = 12.sp)
            }
        }

        if (zipStatus != null) {
            Text(zipStatus!!, fontSize = 11.5.sp, color = MaterialTheme.colorScheme.primary)
        }

        if (detectedHeaders.isNotEmpty()) {
            Text(
                text = "${t.detectedIncludes}: ${detectedHeaders.joinToString(", ")}",
                fontFamily = MonoFamily,
                fontSize = 11.5.sp,
                color = MaterialTheme.colorScheme.primary
            )
        }

        OutlinedTextField(
            value = query,
            onValueChange = { query = it },
            placeholder = { Text(t.libsSearchPlaceholder, fontSize = 12.sp) },
            singleLine = true,
            modifier = Modifier.fillMaxWidth().testTag("libraries_search_input")
        )

        Row(
            modifier = Modifier.horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            listOf(
                "all" to t.filterAll,
                "simulated" to t.filterSimulated,
                "stub" to t.filterStub,
                "unsupported" to t.filterUnsupported
            ).forEach { (id, lbl) ->
                FilterChip(
                    selected = filter == id,
                    onClick = { filter = id },
                    label = { Text(lbl, fontSize = 11.sp) }
                )
            }
        }

        val filtered = remember(uiState.libraries, query, filter) {
            uiState.libraries.filter { lib ->
                val fOk = when (filter) {
                    "simulated" -> lib.simStatus == LibrarySimStatus.SIMULATED
                    "stub" -> lib.simStatus == LibrarySimStatus.STUB
                    "unsupported" -> lib.simStatus == LibrarySimStatus.UNSUPPORTED
                    else -> true
                }
                val qOk = query.isBlank() ||
                    lib.name.contains(query, true) ||
                    lib.headers.any { it.contains(query, true) }
                fOk && qOk
            }
        }

        LazyColumn(
            modifier = Modifier.weight(1f),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            items(filtered, key = { it.id }) { lib ->
                val isUsed = lib.headers.any { h -> detectedHeaders.any { it.equals(h, true) } }
                val hasUpdate = lib.availableVersion != null && lib.availableVersion != lib.version
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
                ) {
                    Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(5.dp)) {
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                            Column(Modifier.weight(1f)) {
                                Text("${lib.name} v${lib.version}", fontWeight = FontWeight.Bold, fontSize = 13.5.sp)
                                Text("${lib.author} · ${lib.headers.joinToString(", ")}", fontFamily = MonoFamily, fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                            if (isUsed) {
                                Text("IN USE", fontFamily = MonoFamily, fontSize = 10.sp, color = MaterialTheme.colorScheme.primary, fontWeight = FontWeight.Bold)
                            }
                        }

                        Text(
                            text = if (uiState.lang == LanguageCode.MS) lib.descriptionMs else lib.descriptionEn,
                            fontSize = 12.sp,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )

                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                            Button(
                                onClick = { onToggleInstall(lib.id) },
                                modifier = Modifier.testTag("lib_toggle_${lib.id}")
                            ) {
                                Text(if (lib.installed) t.remove else t.install, fontSize = 12.sp)
                            }
                            if (hasUpdate && lib.installed) {
                                OutlinedButton(onClick = { onUpdate(lib.id) }) {
                                    Text("${t.update} (${lib.availableVersion})", fontSize = 12.sp)
                                }
                            }
                            Text(
                                text = when (lib.simStatus) {
                                    LibrarySimStatus.SIMULATED -> t.statusSimulated
                                    LibrarySimStatus.STUB -> t.statusStub
                                    LibrarySimStatus.UNSUPPORTED -> t.statusUnsupported
                                },
                                fontSize = 11.sp,
                                color = MaterialTheme.colorScheme.primary
                            )
                        }
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun SketchesManagerContent(
    uiState: IdeUiState,
    onLoadExample: (BuiltInExample) -> Unit,
    onLoadRecent: (SavedSketch) -> Unit,
    onCreateSketch: (String) -> Unit,
    onSaveToApk: (String?) -> Unit,
    onSaveToStorage: (String?) -> Unit,
    onDuplicateSimulator: () -> Unit,
    onDeleteSimulator: () -> Unit,
    onDeleteSavedSketch: (SavedSketch) -> Unit,
    onExportZip: (Uri) -> Unit
) {
    val t = uiState.t
    val ideColors = LocalIdeColors.current
    val isMs = uiState.lang == LanguageCode.MS
    var newName by remember { mutableStateOf(t.newSketchName) }
    var saveAsName by remember { mutableStateOf(uiState.sketchName) }
    var exampleFilter by remember { mutableStateOf("all") }

    val zipExporter = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/zip")) { uri ->
        if (uri != null) onExportZip(uri)
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize().padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        item {
            Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    // Current Simulator Status & Storage Choice
                    val statusLabel = when {
                        uiState.hasUnsaved -> if (isMs) "Perubahan Belum Disimpan" else "Unsaved Changes"
                        uiState.currentSaveLocation == SaveLocation.STORAGE_ARDUINOSIM ->
                            if (isMs) "Disimpan di Storan (${uiState.currentStoragePath ?: "arduinosim/"})"
                            else "Saved in Storage (${uiState.currentStoragePath ?: "arduinosim/"})"
                        else -> if (isMs) "Disimpan di APK" else "Saved in APK"
                    }
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(Modifier.weight(1f)) {
                            Text(
                                text = if (isMs) "Simulator Semasa: ${uiState.sketchName}" else "Current Simulator: ${uiState.sketchName}",
                                fontWeight = FontWeight.Bold,
                                fontSize = 13.5.sp
                            )
                            Text(
                                text = statusLabel,
                                fontFamily = MonoFamily,
                                fontSize = 11.sp,
                                color = if (uiState.hasUnsaved) ideColors.warning else ideColors.positive
                            )
                        }
                    }

                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                        OutlinedTextField(
                            value = saveAsName,
                            onValueChange = { saveAsName = it },
                            label = { Text(if (isMs) "Nama Simulator" else "Simulator Name", fontSize = 11.sp) },
                            singleLine = true,
                            modifier = Modifier.weight(1f)
                        )
                    }

                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        Button(
                            onClick = { onSaveToApk(saveAsName) },
                            modifier = Modifier.testTag("main_menu_save_apk_button")
                        ) {
                            Icon(Icons.Filled.Android, contentDescription = null, modifier = Modifier.size(15.dp))
                            Spacer(Modifier.width(4.dp))
                            Text(if (isMs) "Simpan di APK" else "Save in APK", fontSize = 11.5.sp)
                        }
                        OutlinedButton(
                            onClick = { onSaveToStorage(saveAsName) },
                            modifier = Modifier.testTag("main_menu_save_storage_button")
                        ) {
                            Icon(Icons.Filled.Folder, contentDescription = null, modifier = Modifier.size(15.dp))
                            Spacer(Modifier.width(4.dp))
                            Text(if (isMs) "Simpan arduinosim/" else "Save arduinosim/", fontSize = 11.5.sp)
                        }
                        OutlinedButton(
                            onClick = onDuplicateSimulator,
                            modifier = Modifier.testTag("main_menu_duplicate_sim_button")
                        ) {
                            Icon(Icons.Filled.ControlPointDuplicate, contentDescription = null, modifier = Modifier.size(15.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("Duplicate", fontSize = 11.5.sp)
                        }
                        OutlinedButton(
                            onClick = onDeleteSimulator,
                            modifier = Modifier.testTag("main_menu_delete_sim_button")
                        ) {
                            Icon(Icons.Filled.Delete, contentDescription = null, modifier = Modifier.size(15.dp), tint = ideColors.danger)
                            Spacer(Modifier.width(4.dp))
                            Text("Delete", fontSize = 11.5.sp, color = ideColors.danger)
                        }
                        OutlinedButton(onClick = { zipExporter.launch("${uiState.sketchName}.zip") }) {
                            Icon(Icons.Filled.Archive, contentDescription = t.exportZip, modifier = Modifier.size(15.dp))
                            Spacer(Modifier.width(4.dp))
                            Text(".ZIP", fontSize = 11.5.sp)
                        }
                    }

                    HorizontalDivider()
                    Text(t.newSketch, fontWeight = FontWeight.Bold, fontSize = 13.sp)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                        OutlinedTextField(
                            value = newName,
                            onValueChange = { newName = it },
                            singleLine = true,
                            modifier = Modifier.weight(1f)
                        )
                        Button(onClick = { onCreateSketch(newName) }, modifier = Modifier.testTag("create_sketch_button")) {
                            Text(t.create)
                        }
                    }
                }
            }
        }

        // Section 1: Unsaved / Don't Save Changes Simulator Sessions in Main Menu
        if (uiState.hasUnsaved || uiState.discardedUnsavedSketches.isNotEmpty()) {
            item {
                Text(
                    text = if (isMs) "Sesi Perubahan & Tidak Simpan (${uiState.discardedUnsavedSketches.size + if (uiState.hasUnsaved) 1 else 0})"
                    else "Unsaved / Discarded Sessions (${uiState.discardedUnsavedSketches.size + if (uiState.hasUnsaved) 1 else 0})",
                    fontWeight = FontWeight.Bold,
                    fontSize = 13.5.sp,
                    color = ideColors.warning
                )
            }
            if (uiState.hasUnsaved) {
                item(key = "active_unsaved_row") {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(10.dp))
                            .background(ideColors.warning.copy(alpha = 0.12f))
                            .padding(12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Icon(Icons.Filled.Warning, contentDescription = null, tint = ideColors.warning, modifier = Modifier.size(18.dp))
                        Column(Modifier.weight(1f)) {
                            Text("${uiState.sketchName} (Aktif · Belum Disimpan)", fontWeight = FontWeight.SemiBold, fontSize = 13.sp)
                            Text("${uiState.selectedBoardId} · ${uiState.components.size} komps", fontFamily = MonoFamily, fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                }
            }
            items(uiState.discardedUnsavedSketches, key = { it.id }) { sk ->
                SavedSketchMenuRow(
                    sketch = sk,
                    badge = if (isMs) "Tidak Disimpan" else "Not Saved",
                    badgeColor = ideColors.warning,
                    openLabel = t.openRecent,
                    onOpen = { onLoadRecent(sk) },
                    onDelete = { onDeleteSavedSketch(sk) }
                )
            }
        }

        // Section 2: Saved in Device Storage (arduinosim/ folder)
        item {
            Text(
                text = if (isMs) "Disimpan di Storan arduinosim/ (${uiState.storageSketches.size})"
                else "Saved in Storage arduinosim/ (${uiState.storageSketches.size})",
                fontWeight = FontWeight.Bold,
                fontSize = 13.5.sp
            )
            if (uiState.storageSketches.isEmpty()) {
                Text(
                    text = if (isMs) "Belum ada simulator disimpan di folder arduinosim/." else "No simulators saved in arduinosim/ yet.",
                    fontSize = 12.sp,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
        }
        items(uiState.storageSketches, key = { "st_${it.id}" }) { sk ->
            SavedSketchMenuRow(
                sketch = sk,
                badge = sk.storagePath ?: "arduinosim/",
                badgeColor = MaterialTheme.colorScheme.primary,
                openLabel = t.openRecent,
                onOpen = { onLoadRecent(sk) },
                onDelete = { onDeleteSavedSketch(sk) }
            )
        }

        // Section 3: Saved in APK
        item {
            Text(
                text = if (isMs) "Disimpan di APK (${uiState.recentSketches.size})" else "Saved in APK (${uiState.recentSketches.size})",
                fontWeight = FontWeight.Bold,
                fontSize = 13.5.sp
            )
            if (uiState.recentSketches.isEmpty()) {
                Text(t.emptyRecent, fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }

        items(uiState.recentSketches, key = { "apk_${it.id}" }) { sk ->
            SavedSketchMenuRow(
                sketch = sk,
                badge = "APK",
                badgeColor = ideColors.positive,
                openLabel = t.openRecent,
                onOpen = { onLoadRecent(sk) },
                onDelete = { onDeleteSavedSketch(sk) }
            )
        }

        item {
            Spacer(Modifier.height(4.dp))
            Text("${t.examples} (${uiState.examples.size})", fontWeight = FontWeight.Bold, fontSize = 13.5.sp)
            Row(
                modifier = Modifier.horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                listOf("all" to t.filterAll, "matched" to uiState.selectedBoard.name, "esp32" to "ESP32", "uno" to "Arduino AVR").forEach { (id, lbl) ->
                    FilterChip(
                        selected = exampleFilter == id,
                        onClick = { exampleFilter = id },
                        label = { Text(lbl, fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis) }
                    )
                }
            }
        }

        val filteredEx = uiState.examples.filter { ex ->
            when (exampleFilter) {
                "matched" -> ex.boardId == uiState.selectedBoardId || uiState.selectedBoardId in ex.boardIds
                "esp32" -> ex.boardId.contains("esp", true) || ex.boardIds.any { it.contains("esp", true) }
                "uno" -> ex.boardId in listOf("uno", "nano", "mega")
                else -> true
            }
        }

        items(filteredEx, key = { it.id }) { ex ->
            Card(
                modifier = Modifier.fillMaxWidth(),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                        Text(
                            text = if (uiState.lang == LanguageCode.MS) ex.titleMs else ex.titleEn,
                            fontWeight = FontWeight.Bold,
                            fontSize = 13.5.sp
                        )
                        Text(
                            text = if (uiState.lang == LanguageCode.MS) ex.descriptionMs else ex.descriptionEn,
                            fontSize = 11.5.sp,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                        Text(
                            text = "${ex.boardId} · ${ex.circuit.components.size} komps",
                            fontFamily = MonoFamily,
                            fontSize = 10.5.sp,
                            color = MaterialTheme.colorScheme.primary
                        )
                    }
                    Spacer(Modifier.width(8.dp))
                    Button(
                        onClick = { onLoadExample(ex) },
                        modifier = Modifier.testTag("load_example_${ex.id}")
                    ) {
                        Text(t.loadExample, fontSize = 11.5.sp)
                    }
                }
            }
        }
    }
}

@Composable
private fun SavedSketchMenuRow(
    sketch: SavedSketch,
    badge: String,
    badgeColor: Color,
    openLabel: String,
    onOpen: () -> Unit,
    onDelete: () -> Unit
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(10.dp))
            .background(MaterialTheme.colorScheme.surface)
            .clickable(onClick = onOpen)
            .padding(horizontal = 12.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(sketch.name, fontWeight = FontWeight.SemiBold, fontSize = 13.sp)
            Text(
                text = "${sketch.boardId} · ${sketch.circuit.components.size} komps · $badge",
                fontFamily = MonoFamily,
                fontSize = 11.sp,
                color = badgeColor
            )
        }
        TextButton(onClick = onOpen) {
            Text(openLabel, fontSize = 12.sp)
        }
        IconButton(
            onClick = onDelete,
            modifier = Modifier.minimumInteractiveComponentSize()
        ) {
            Icon(Icons.Filled.Delete, contentDescription = "Delete", tint = LocalIdeColors.current.danger, modifier = Modifier.size(18.dp))
        }
    }
}

@Composable
private fun PluginsStudioContent(
    uiState: IdeUiState,
    onRegisterPlugin: (String, String) -> Result<*>
) {
    val t = uiState.t
    var rawJson by remember { mutableStateOf(SAMPLE_PLUGIN_JSON) }
    var rawSvg by remember { mutableStateOf(SAMPLE_PLUGIN_SVG) }
    var feedback by remember { mutableStateOf<Pair<Boolean, String>?>(null) }

    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        Text(t.jsonLabel, fontWeight = FontWeight.SemiBold, fontSize = 12.5.sp)
        OutlinedTextField(
            value = rawJson,
            onValueChange = { rawJson = it },
            minLines = 7,
            textStyle = TextStyle(fontFamily = MonoFamily, fontSize = 11.5.sp),
            modifier = Modifier.fillMaxWidth().testTag("plugin_json_input")
        )

        Text(t.svgLabel, fontWeight = FontWeight.SemiBold, fontSize = 12.5.sp)
        OutlinedTextField(
            value = rawSvg,
            onValueChange = { rawSvg = it },
            minLines = 3,
            textStyle = TextStyle(fontFamily = MonoFamily, fontSize = 11.5.sp),
            modifier = Modifier.fillMaxWidth().testTag("plugin_svg_input")
        )

        Button(
            onClick = {
                val res = onRegisterPlugin(rawJson, rawSvg)
                feedback = res.fold(
                    onSuccess = { true to t.pluginAdded },
                    onFailure = { false to "${t.pluginError} ${it.message.orEmpty()}" }
                )
            },
            modifier = Modifier.fillMaxWidth().testTag("register_plugin_button")
        ) {
            Text(t.registerPlugin)
        }

        if (feedback != null) {
            val (ok, msg) = feedback!!
            Text(
                text = msg,
                fontSize = 12.sp,
                color = if (ok) LocalIdeColors.current.positive else LocalIdeColors.current.danger
            )
        }
    }
}

@Composable
private fun SettingsContent(
    uiState: IdeUiState,
    onSelectBoard: (String) -> Unit,
    onSetLang: (LanguageCode) -> Unit,
    onSetTheme: (ThemeMode) -> Unit,
    onSetFontSize: (Int) -> Unit,
    onSetLayoutMode: (LayoutMode) -> Unit,
    onSetBuzzerAudio: (Boolean) -> Unit,
    onSetGithubRepo: (String) -> Unit,
    onCheckForUpdates: (String?) -> Unit
) {
    val t = uiState.t
    val isMs = uiState.lang == LanguageCode.MS
    val ideColors = LocalIdeColors.current
    val context = LocalContext.current
    var tab by remember { mutableIntStateOf(0) }
    var repoDraft by remember(uiState.githubRepo) { mutableStateOf(uiState.githubRepo) }

    Column(modifier = Modifier.fillMaxSize()) {
        TabRow(selectedTabIndex = tab) {
            Tab(selected = tab == 0, onClick = { tab = 0 }, text = { Text(t.navSettings) })
            Tab(selected = tab == 1, onClick = { tab = 1 }, text = { Text(t.boardsTitle) })
        }

        if (tab == 1) {
            BoardsManagerContent(
                uiState = uiState,
                onSelectBoard = onSelectBoard,
                onLoadExample = {}
            )
            return
        }

        Column(
            modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Text(t.language, fontWeight = FontWeight.Bold, fontSize = 13.sp)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                FilterChip(
                    selected = uiState.lang == LanguageCode.MS,
                    onClick = { onSetLang(LanguageCode.MS) },
                    label = { Text("Bahasa Melayu (MS)") }
                )
                FilterChip(
                    selected = uiState.lang == LanguageCode.EN,
                    onClick = { onSetLang(LanguageCode.EN) },
                    label = { Text("English (EN)") }
                )
            }

            Text(t.theme, fontWeight = FontWeight.Bold, fontSize = 13.sp)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                FilterChip(
                    selected = uiState.theme == ThemeMode.DARK,
                    onClick = { onSetTheme(ThemeMode.DARK) },
                    label = { Text(t.dark) }
                )
                FilterChip(
                    selected = uiState.theme == ThemeMode.LIGHT,
                    onClick = { onSetTheme(ThemeMode.LIGHT) },
                    label = { Text(t.light) }
                )
            }

            Text("${t.fontSize}: ${uiState.fontSize} sp", fontWeight = FontWeight.Bold, fontSize = 13.sp)
            Slider(
                value = uiState.fontSize.toFloat(),
                onValueChange = { onSetFontSize(it.toInt()) },
                valueRange = 10f..22f
            )

            Text(t.layoutMode, fontWeight = FontWeight.Bold, fontSize = 13.sp)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                FilterChip(
                    selected = uiState.layoutMode == LayoutMode.TABLET,
                    onClick = { onSetLayoutMode(LayoutMode.TABLET) },
                    label = { Text(t.tabletMode) }
                )
                FilterChip(
                    selected = uiState.layoutMode == LayoutMode.PHONE,
                    onClick = { onSetLayoutMode(LayoutMode.PHONE) },
                    label = { Text(t.phoneMode) }
                )
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Text(t.buzzerSound, fontWeight = FontWeight.SemiBold, fontSize = 13.sp)
                Switch(
                    checked = uiState.buzzerAudio,
                    onCheckedChange = onSetBuzzerAudio
                )
            }

            HorizontalDivider()
            Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Icon(
                            Icons.Filled.SystemUpdate,
                            contentDescription = null,
                            tint = MaterialTheme.colorScheme.primary,
                            modifier = Modifier.size(18.dp)
                        )
                        Column(Modifier.weight(1f)) {
                            Text(
                                text = if (isMs) "Kemaskini APK (GitHub Releases)" else "APK Updates (GitHub Releases)",
                                fontWeight = FontWeight.Bold,
                                fontSize = 13.sp
                            )
                            Text(
                                text = "Versi dipasang: v${uiState.installedVersionName} (code ${uiState.installedVersionCode})",
                                fontFamily = MonoFamily,
                                fontSize = 11.sp,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                    }

                    OutlinedTextField(
                        value = repoDraft,
                        onValueChange = {
                            repoDraft = it
                            onSetGithubRepo(it)
                        },
                        label = { Text(if (isMs) "Repositori GitHub (owner/repo)" else "GitHub Repository (owner/repo)", fontSize = 11.sp) },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth().testTag("settings_github_repo_input")
                    )

                    Row(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Button(
                            onClick = { onCheckForUpdates(repoDraft) },
                            enabled = !uiState.updateChecking,
                            modifier = Modifier.testTag("settings_check_update_button")
                        ) {
                            if (uiState.updateChecking) {
                                CircularProgressIndicator(
                                    modifier = Modifier.size(14.dp),
                                    strokeWidth = 2.dp,
                                    color = MaterialTheme.colorScheme.onPrimary
                                )
                            } else {
                                Icon(Icons.Filled.Refresh, contentDescription = null, modifier = Modifier.size(16.dp))
                            }
                            Spacer(Modifier.width(6.dp))
                            Text(
                                text = if (uiState.updateChecking) {
                                    if (isMs) "Menyemak..." else "Checking..."
                                } else {
                                    if (isMs) "Semak Kemaskini" else "Check Updates"
                                },
                                fontSize = 12.sp
                            )
                        }

                        OutlinedButton(
                            onClick = {
                                val slug = com.zer0.arduinosim.data.AppUpdateChecker.normalizeRepoSlug(
                                    repoDraft.ifBlank { uiState.githubRepo }
                                )
                                val url = "https://github.com/$slug/releases"
                                runCatching {
                                    context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
                                }
                            },
                            modifier = Modifier.testTag("settings_open_releases_button")
                        ) {
                            Text("Releases", fontSize = 12.sp)
                        }
                    }

                    uiState.updateError?.let { err ->
                        Text(
                            text = err,
                            fontSize = 11.5.sp,
                            color = ideColors.danger
                        )
                    }

                    uiState.updateInfo?.let { info ->
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(8.dp))
                                .background(
                                    if (info.hasUpdate) MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.35f)
                                    else ideColors.positive.copy(alpha = 0.12f)
                                )
                                .padding(10.dp),
                            verticalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                Icon(
                                    imageVector = if (info.hasUpdate) Icons.Filled.SystemUpdate else Icons.Filled.CheckCircle,
                                    contentDescription = null,
                                    tint = if (info.hasUpdate) MaterialTheme.colorScheme.primary else ideColors.positive,
                                    modifier = Modifier.size(16.dp)
                                )
                                Text(
                                    text = if (info.hasUpdate) {
                                        if (isMs) "Kemaskini baharu tersedia: ${info.latestTag}"
                                        else "New update available: ${info.latestTag}"
                                    } else {
                                        if (isMs) "Anda sudah guna versi terkini (${info.latestTag})"
                                        else "You are on the latest version (${info.latestTag})"
                                    },
                                    fontWeight = FontWeight.SemiBold,
                                    fontSize = 12.sp
                                )
                            }
                            if (info.releaseNotes.isNotBlank()) {
                                Text(
                                    text = info.releaseNotes.take(240),
                                    fontSize = 11.sp,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    maxLines = 4,
                                    overflow = TextOverflow.Ellipsis
                                )
                            }
                            if (info.hasUpdate || info.apkDownloadUrl != null) {
                                Button(
                                    onClick = {
                                        val target = info.apkDownloadUrl ?: info.releaseUrl
                                        runCatching {
                                            context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(target)))
                                        }
                                    },
                                    modifier = Modifier.fillMaxWidth().testTag("settings_download_update_button")
                                ) {
                                    Icon(Icons.Filled.Download, contentDescription = null, modifier = Modifier.size(16.dp))
                                    Spacer(Modifier.width(6.dp))
                                    Text(
                                        text = if (isMs) "Muat Turun & Kemaskini APK (${info.latestTag})"
                                        else "Download & Update APK (${info.latestTag})",
                                        fontSize = 12.sp
                                    )
                                }
                            }
                        }
                    }
                }
            }

            HorizontalDivider()
            Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(t.archTitle, fontWeight = FontWeight.Bold, fontSize = 13.sp)
                    Text(t.archSummary, fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
        }
    }
}
