package com.zer0.arduinosim

import android.content.pm.ActivityInfo
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import com.zer0.arduinosim.model.ActivePane
import com.zer0.arduinosim.model.LanguageCode
import com.zer0.arduinosim.model.LayoutMode
import com.zer0.arduinosim.model.SaveLocation
import com.zer0.arduinosim.model.SimViewMode
import com.zer0.arduinosim.model.ThemeMode
import com.zer0.arduinosim.ui.components.CodeEditorPane
import com.zer0.arduinosim.ui.components.HardwareUploadDialog
import com.zer0.arduinosim.ui.components.IdeTopBar
import com.zer0.arduinosim.ui.components.ManagersSheet
import com.zer0.arduinosim.ui.components.SerialConsolePane
import com.zer0.arduinosim.ui.components.Simulator2DCanvas
import com.zer0.arduinosim.ui.components.Simulator3DCanvas
import com.zer0.arduinosim.ui.components.TeachingDialog
import com.zer0.arduinosim.ui.theme.ArduinoSimTheme
import com.zer0.arduinosim.ui.theme.LocalIdeColors
import com.zer0.arduinosim.viewmodel.ActiveModalType
import com.zer0.arduinosim.viewmodel.IdeUiState
import com.zer0.arduinosim.viewmodel.IdeViewModel
import kotlinx.coroutines.delay

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            val vm: IdeViewModel = viewModel()
            val uiState by vm.uiState.collectAsStateWithLifecycle()

            LaunchedEffect(uiState.isFullscreenLandscape) {
                requestedOrientation = if (uiState.isFullscreenLandscape) {
                    ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
                } else {
                    ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
                }
            }

            BackHandler(enabled = uiState.isFullscreenLandscape) {
                vm.toggleFullscreenLandscape()
            }

            ArduinoSimTheme(darkTheme = uiState.theme == ThemeMode.DARK) {
                ArduinoIdeWorkspace(uiState = uiState, vm = vm)
            }
        }
    }
}

@Composable
private fun ArduinoIdeWorkspace(
    uiState: IdeUiState,
    vm: IdeViewModel
) {
    val ideColors = LocalIdeColors.current
    var splitFraction by remember { mutableFloatStateOf(0.5f) }

    LaunchedEffect(uiState.statusMessage) {
        if (uiState.statusMessage != null) {
            delay(3000L)
            vm.clearStatusMessage()
        }
    }

    Box(modifier = Modifier.fillMaxSize()) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(ideColors.appBackground)
            .imePadding()
    ) {
        IdeTopBar(
            uiState = uiState,
            onOpenSketches = { vm.setActiveModal(ActiveModalType.SKETCHES) },
            onOpenBoards = { vm.setActiveModal(ActiveModalType.BOARDS) },
            onSelectPane = vm::setPaneView,
            onVerify = { vm.verifyCode(openPanelIfSuccess = true) },
            onToggleAutoSync = { vm.toggleAutoSyncCircuit(!uiState.autoSyncCircuit) },
            onOpenHardwareUpload = { vm.setShowHardwareUpload(true) },
            onRunOrPauseSim = {
                if (uiState.simRunning && !uiState.simPaused) vm.pauseSimulation()
                else vm.runSimulator()
            },
            onStopSim = vm::stopSimulation,
            onToggleFullscreenLandscape = vm::toggleFullscreenLandscape,
            onSaveSketch = { vm.saveCurrentSketch() },
            onOpenTeaching = { vm.setShowTeaching(true) },
            onOpenLibraries = { vm.setActiveModal(ActiveModalType.LIBRARIES) },
            onOpenPlugins = { vm.setActiveModal(ActiveModalType.PLUGINS) },
            onOpenSettings = { vm.setActiveModal(ActiveModalType.SETTINGS) }
        )

        HorizontalDivider(color = ideColors.borderSubtle)

        BoxWithConstraints(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
        ) {
            val density = LocalDensity.current
            val widthPx = with(density) { maxWidth.toPx() }
            val heightPx = with(density) { maxHeight.toPx() }
            val useHorizontalSplit = maxWidth >= 680.dp ||
                (uiState.layoutMode == LayoutMode.TABLET && maxWidth >= 540.dp)

            when (uiState.paneView) {
                ActivePane.CODE -> {
                    EditorAndConsoleColumn(
                        uiState = uiState,
                        vm = vm,
                        modifier = Modifier
                            .fillMaxSize()
                            .navigationBarsPadding()
                    )
                }

                ActivePane.CIRCUIT -> {
                    CircuitSimulatorHost(
                        uiState = uiState,
                        vm = vm,
                        modifier = Modifier.fillMaxSize()
                    )
                }

                ActivePane.SPLIT -> {
                    if (useHorizontalSplit) {
                        Row(modifier = Modifier.fillMaxSize()) {
                            EditorAndConsoleColumn(
                                uiState = uiState,
                                vm = vm,
                                modifier = Modifier
                                    .weight(splitFraction.coerceIn(0.25f, 0.75f))
                                    .fillMaxHeight()
                                    .navigationBarsPadding()
                            )

                            Box(
                                modifier = Modifier
                                    .width(8.dp)
                                    .fillMaxHeight()
                                    .background(ideColors.borderSubtle)
                                    .pointerInput(widthPx) {
                                        detectDragGestures { change, drag ->
                                            change.consume()
                                            if (widthPx > 0f) {
                                                splitFraction = (splitFraction + drag.x / widthPx).coerceIn(0.25f, 0.75f)
                                            }
                                        }
                                    }
                            )

                            CircuitSimulatorHost(
                                uiState = uiState,
                                vm = vm,
                                modifier = Modifier
                                    .weight((1f - splitFraction).coerceIn(0.25f, 0.75f))
                                    .fillMaxHeight()
                            )
                        }
                    } else {
                        Column(modifier = Modifier.fillMaxSize()) {
                            EditorAndConsoleColumn(
                                uiState = uiState,
                                vm = vm,
                                modifier = Modifier
                                    .weight(splitFraction.coerceIn(0.28f, 0.72f))
                                    .fillMaxWidth()
                            )

                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(8.dp)
                                    .background(ideColors.borderSubtle)
                                    .pointerInput(heightPx) {
                                        detectDragGestures { change, drag ->
                                            change.consume()
                                            if (heightPx > 0f) {
                                                splitFraction = (splitFraction + drag.y / heightPx).coerceIn(0.28f, 0.72f)
                                            }
                                        }
                                    }
                            )

                            CircuitSimulatorHost(
                                uiState = uiState,
                                vm = vm,
                                modifier = Modifier
                                    .weight((1f - splitFraction).coerceIn(0.28f, 0.72f))
                                    .fillMaxWidth()
                            )
                        }
                    }
                }
            }
        }
    }

        uiState.statusMessage?.let { msg ->
            Surface(
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .navigationBarsPadding()
                    .padding(16.dp),
                shape = RoundedCornerShape(12.dp),
                color = MaterialTheme.colorScheme.inverseSurface,
                tonalElevation = 6.dp
            ) {
                Text(
                    text = msg,
                    color = MaterialTheme.colorScheme.inverseOnSurface,
                    fontSize = 12.sp,
                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp)
                )
            }
        }
    }

    uiState.activeModal?.let { modal ->
        ManagersSheet(
            modal = modal,
            uiState = uiState,
            onDismiss = { vm.setActiveModal(null) },
            onSelectBoard = vm::selectBoard,
            onToggleInstallLib = vm::toggleInstallLibrary,
            onUpdateLib = vm::updateLibrary,
            onImportLibZip = vm::importLibraryZip,
            onOpenTeaching = { vm.setShowTeaching(true) },
            onLoadExample = vm::requestLoadExample,
            onLoadRecent = vm::requestLoadRecent,
            onCreateSketch = vm::requestCreateNewSketch,
            onSaveSketchAs = { vm.saveCurrentSketch(it) },
            onSaveToApk = { vm.saveSimulatorToApk(it) },
            onSaveToStorage = { vm.saveSimulatorToStorageFolder(it) },
            onDuplicateSimulator = vm::duplicateSimulator,
            onDeleteSimulator = vm::deleteSimulator,
            onDeleteSavedSketch = vm::deleteSavedSketch,
            onExportSketchZip = vm::exportSketchZipToUri,
            onRegisterPlugin = vm::registerCustomPlugin,
            onSetLang = vm::setLang,
            onSetTheme = vm::setTheme,
            onSetFontSize = vm::setFontSize,
            onSetLayoutMode = vm::setLayoutMode,
            onSetBuzzerAudio = vm::setBuzzerAudio,
            onSetGithubRepo = vm::setGithubRepo,
            onCheckForUpdates = vm::checkForAppUpdates
        )
    }

    if (uiState.showTeaching) {
        TeachingDialog(
            uiState = uiState,
            onDismiss = { vm.setShowTeaching(false) },
            onSelectBoard = vm::selectBoard,
            onLoadExample = vm::requestLoadExample,
            onOpenHardwareUpload = { vm.setShowHardwareUpload(true) }
        )
    }

    if (uiState.showHardwareUpload) {
        HardwareUploadDialog(
            uiState = uiState,
            onDismiss = { vm.setShowHardwareUpload(false) },
            onSelectBoard = vm::selectBoard,
            onRefreshUsb = vm::refreshUsbDevices,
            onSetBridgeUrl = vm::setBridgeUrl,
            onSetBridgePort = vm::setBridgePort,
            onSetUploadBaud = vm::setUploadBaud,
            onSetEspFlashOffset = vm::setEspFlashOffset,
            onSetFirmwareSource = vm::setFirmwareSource,
            onVerifyOnly = vm::runHardwareVerifyOnly,
            onCompileOnly = vm::runHardwareCompileOnly,
            onUpload = vm::runHardwareUpload,
            onReadMemoryOtg = vm::readBoardMemoryOtg,
            onLoadFirmwareUri = vm::loadFirmwareFromUri,
            onExportFirmwareUri = vm::exportFirmwareToUri
        )
    }

    if (uiState.pendingUnsavedAction != null) {
        val isMs = uiState.lang == LanguageCode.MS
        AlertDialog(
            onDismissRequest = vm::dismissPendingUnsavedAction,
            modifier = Modifier.testTag("unsaved_changes_dialog"),
            title = {
                Text(
                    text = if (isMs) "Simpan Perubahan Simulator?" else "Save Simulator Changes?",
                    fontWeight = FontWeight.Bold
                )
            },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text(
                        text = if (isMs)
                            "Simulator '${uiState.sketchName}' mempunyai perubahan yang belum disimpan. Pilih sama ada mahu simpan di APK, di storan folder arduinosim/, atau tidak simpan perubahan."
                        else
                            "Simulator '${uiState.sketchName}' has unsaved changes. Choose whether to save in APK, in arduinosim/ storage folder, or don't save changes.",
                        fontSize = 13.sp
                    )
                    Button(
                        onClick = { vm.resolvePendingUnsaved(saveChanges = true, targetLocation = SaveLocation.APK) },
                        modifier = Modifier.fillMaxWidth().testTag("unsaved_save_apk_button")
                    ) {
                        Text(if (isMs) "Simpan Perubahan (APK)" else "Save Changes (APK)")
                    }
                    OutlinedButton(
                        onClick = { vm.resolvePendingUnsaved(saveChanges = true, targetLocation = SaveLocation.STORAGE_ARDUINOSIM) },
                        modifier = Modifier.fillMaxWidth().testTag("unsaved_save_storage_button")
                    ) {
                        Text(if (isMs) "Simpan Perubahan (Storan arduinosim/)" else "Save Changes (arduinosim/)")
                    }
                    OutlinedButton(
                        onClick = { vm.resolvePendingUnsaved(saveChanges = false) },
                        modifier = Modifier.fillMaxWidth().testTag("unsaved_discard_button")
                    ) {
                        Text(
                            text = if (isMs) "Tidak Simpan Perubahan" else "Don't Save Changes",
                            color = ideColors.warning
                        )
                    }
                }
            },
            confirmButton = {},
            dismissButton = {
                TextButton(onClick = vm::dismissPendingUnsavedAction) {
                    Text(if (isMs) "Batal" else "Cancel")
                }
            }
        )
    }
}

@Composable
private fun EditorAndConsoleColumn(
    uiState: IdeUiState,
    vm: IdeViewModel,
    modifier: Modifier = Modifier
) {
    Column(modifier = modifier) {
        CodeEditorPane(
            files = uiState.files,
            activeFileIndex = uiState.activeFileIndex,
            fontSize = uiState.fontSize,
            activeSimLine = uiState.activeSimLine,
            errors = uiState.compileResult?.errors.orEmpty(),
            jumpToLine = uiState.jumpToLine,
            hasUnsaved = uiState.hasUnsaved,
            lastSavedAt = uiState.lastSavedAt,
            t = uiState.t,
            onSelectTab = vm::selectFileTab,
            onAddFile = vm::addFileTab,
            onDeleteFile = vm::deleteFileTab,
            onCodeChange = vm::updateCode,
            onErrorLineClick = vm::jumpToCodeLine,
            modifier = Modifier.weight(1f)
        )

        SerialConsolePane(
            serialTab = uiState.serialTab,
            collapsed = uiState.serialCollapsed,
            compileResult = uiState.compileResult,
            serialLines = uiState.serialLines,
            baudRate = uiState.baudRate,
            usbMonitorConnected = uiState.usbMonitorConnected,
            usbMonitorStatus = uiState.usbMonitorStatus,
            t = uiState.t,
            onSelectTab = vm::setSerialTab,
            onToggleCollapsed = vm::toggleSerialCollapsed,
            onSelectBaud = vm::setBaudRate,
            onToggleUsbMonitor = vm::toggleUsbSerialMonitor,
            onOpenHardwareUpload = { vm.setShowHardwareUpload(true) },
            onClearSerial = vm::clearSerial,
            onSendSerial = vm::sendSerialText,
            onJumpToLine = vm::jumpToCodeLine,
            onInstallMissingLib = vm::installMissingLibByHeader
        )
    }
}

@Composable
private fun CircuitSimulatorHost(
    uiState: IdeUiState,
    vm: IdeViewModel,
    modifier: Modifier = Modifier
) {
    val onRunOrPause: () -> Unit = {
        if (uiState.simRunning && !uiState.simPaused) vm.pauseSimulation()
        else vm.runSimulator()
    }

    if (uiState.simViewMode == SimViewMode.VIEW_3D) {
        Simulator3DCanvas(
            board = uiState.selectedBoard,
            definitions = uiState.definitions,
            components = uiState.components,
            wires = uiState.wires,
            pinStates = uiState.pinStates,
            netlist = uiState.netlist,
            simRunning = uiState.simRunning,
            simPaused = uiState.simPaused,
            simSpeed = uiState.simSpeed,
            simTimeMs = uiState.simTimeMs,
            lang = uiState.lang,
            currentSaveLocation = uiState.currentSaveLocation,
            t = uiState.t,
            onSwitchTo2D = { vm.setSimViewMode(SimViewMode.VIEW_2D) },
            onRunOrPause = onRunOrPause,
            onStop = vm::stopSimulation,
            onStep = vm::stepSimulation,
            onReset = vm::resetSimulation,
            onSetSpeed = vm::setSimSpeed,
            onDuplicateSimulator = vm::duplicateSimulator,
            onDeleteSimulator = vm::deleteSimulator,
            onSaveToApk = { vm.saveSimulatorToApk() },
            onSaveToStorageFolder = { vm.saveSimulatorToStorageFolder() },
            onOpenMainMenu = { vm.setActiveModal(ActiveModalType.SKETCHES) },
            onUpdateRuntime = vm::updateComponentRuntime,
            modifier = modifier
        )
    } else {
        Simulator2DCanvas(
            board = uiState.selectedBoard,
            definitions = uiState.definitions,
            components = uiState.components,
            wires = uiState.wires,
            clipboardComponent = uiState.clipboardComponent,
            currentSaveLocation = uiState.currentSaveLocation,
            pinStates = uiState.pinStates,
            netlist = uiState.netlist,
            simRunning = uiState.simRunning,
            simPaused = uiState.simPaused,
            simSpeed = uiState.simSpeed,
            simTimeMs = uiState.simTimeMs,
            lang = uiState.lang,
            t = uiState.t,
            onSwitchTo3D = { vm.setSimViewMode(SimViewMode.VIEW_3D) },
            onRunOrPause = onRunOrPause,
            onStop = vm::stopSimulation,
            onStep = vm::stepSimulation,
            onReset = vm::resetSimulation,
            onSetSpeed = vm::setSimSpeed,
            onAddComponent = { defId -> vm.addComponent(defId) },
            onMoveComponent = vm::moveComponent,
            onSnapComponent = vm::snapComponentToHole,
            onRotateComponent = vm::rotateComponent,
            onRemoveComponent = vm::removeComponent,
            onCopyComponent = vm::copyComponent,
            onCutComponent = vm::cutComponent,
            onPasteComponent = { vm.pasteComponent() },
            onDuplicateComponent = { vm.duplicateComponent(it) },
            onDuplicateSimulator = vm::duplicateSimulator,
            onDeleteSimulator = vm::deleteSimulator,
            onSaveToApk = { vm.saveSimulatorToApk() },
            onSaveToStorageFolder = { vm.saveSimulatorToStorageFolder() },
            onOpenMainMenu = { vm.setActiveModal(ActiveModalType.SKETCHES) },
            onUpdateRuntime = vm::updateComponentRuntime,
            onUpdateResistor = vm::updateResistorValue,
            onAddWire = vm::addWire,
            onRemoveWire = vm::removeWire,
            onClearWires = vm::clearWires,
            modifier = modifier
        )
    }
}
