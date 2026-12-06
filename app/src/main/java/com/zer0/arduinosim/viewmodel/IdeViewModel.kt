package com.zer0.arduinosim.viewmodel

import android.app.Application
import android.net.Uri
import android.provider.OpenableColumns
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.zer0.arduinosim.compiler.CompileResult
import com.zer0.arduinosim.compiler.compileArduinoSketch
import com.zer0.arduinosim.data.AppUpdateChecker
import com.zer0.arduinosim.data.BoardRepository
import com.zer0.arduinosim.data.BuiltinComponents
import com.zer0.arduinosim.data.BuiltinExamples
import com.zer0.arduinosim.data.DefaultLibraries
import com.zer0.arduinosim.data.PersistedSettings
import com.zer0.arduinosim.data.ReleaseUpdateInfo
import com.zer0.arduinosim.data.SketchStorage
import com.zer0.arduinosim.hardware.BoardMemoryReport
import com.zer0.arduinosim.hardware.FirmwareUploader
import com.zer0.arduinosim.hardware.UploadPhase
import com.zer0.arduinosim.hardware.UploadProgressEvent
import com.zer0.arduinosim.hardware.UsbDeviceSummary
import com.zer0.arduinosim.hardware.UsbSerialDriver
import com.zer0.arduinosim.model.ActivePane
import com.zer0.arduinosim.model.ArduinoLibrary
import com.zer0.arduinosim.model.BoardDefinition
import com.zer0.arduinosim.model.BuiltInExample
import com.zer0.arduinosim.model.CircuitState
import com.zer0.arduinosim.model.ComponentDefinition
import com.zer0.arduinosim.model.ComponentParams
import com.zer0.arduinosim.model.ComponentPinDef
import com.zer0.arduinosim.model.ComponentRuntimeState
import com.zer0.arduinosim.model.LanguageCode
import com.zer0.arduinosim.model.LayoutMode
import com.zer0.arduinosim.model.PinFunctionType
import com.zer0.arduinosim.model.PlacedComponent
import com.zer0.arduinosim.model.SaveLocation
import com.zer0.arduinosim.model.SavedSketch
import com.zer0.arduinosim.model.SimViewMode
import com.zer0.arduinosim.model.SketchFileTab
import com.zer0.arduinosim.model.ThemeMode
import com.zer0.arduinosim.model.TranslationDictionary
import com.zer0.arduinosim.model.WireConnection
import com.zer0.arduinosim.model.getTranslation
import com.zer0.arduinosim.sim.ArduinoVM
import com.zer0.arduinosim.sim.BoardPinElectricalState
import com.zer0.arduinosim.sim.BreadboardLayout
import com.zer0.arduinosim.sim.BuzzerAudioEngine
import com.zer0.arduinosim.sim.CodeCircuitSync
import com.zer0.arduinosim.sim.NetEvaluationContext
import com.zer0.arduinosim.sim.NetlistResult
import com.zer0.arduinosim.sim.SerialOutputLine
import com.zer0.arduinosim.sim.SimulatorHardwareBridge
import com.zer0.arduinosim.sim.evaluateComponentBehavior
import com.zer0.arduinosim.sim.solveCircuitNetlist
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.concurrent.ConcurrentLinkedQueue

enum class ActiveModalType {
    BOARDS,
    LIBRARIES,
    SKETCHES,
    PLUGINS,
    SETTINGS
}

enum class SerialTab {
    COMPILE,
    MONITOR,
    PLOTTER
}

enum class FirmwareSource {
    BRIDGE,
    BRIDGE_DIRECT,
    FILE
}

data class JumpToLineEvent(
    val line: Int,
    val token: Long
)

sealed interface PendingUnsavedAction {
    data class LoadExample(val example: BuiltInExample) : PendingUnsavedAction
    data class LoadRecent(val sketch: SavedSketch) : PendingUnsavedAction
    data class CreateNew(val rawName: String) : PendingUnsavedAction
}

data class HardwareUploadUiState(
    val bridgeUrl: String = "http://127.0.0.1:8765",
    val bridgePort: String = "/dev/ttyUSB0",
    val uploadBaud: Int = 115200,
    val espFlashOffset: Int = 0x10000,
    val firmwareSource: FirmwareSource = FirmwareSource.BRIDGE,
    val compiledHex: String? = null,
    val compiledBin: ByteArray? = null,
    val customFileName: String? = null,
    val verifySnapshot: CompileResult? = null,
    val isBusy: Boolean = false,
    val progress: UploadProgressEvent? = null,
    val logs: List<String> = emptyList(),
    val usbSupported: Boolean = true,
    val usbDevices: List<UsbDeviceSummary> = emptyList(),
    val memoryReport: BoardMemoryReport? = null
)

data class IdeUiState(
    val lang: LanguageCode = LanguageCode.MS,
    val theme: ThemeMode = ThemeMode.DARK,
    val fontSize: Int = 13,
    val layoutMode: LayoutMode = LayoutMode.TABLET,
    val simViewMode: SimViewMode = SimViewMode.VIEW_3D,
    val buzzerAudio: Boolean = false,
    val paneView: ActivePane = ActivePane.SPLIT,
    val boards: List<BoardDefinition> = emptyList(),
    val selectedBoardId: String = "uno",
    val sketchId: String = "sketch_blink",
    val sketchName: String = "Blink",
    val files: List<SketchFileTab> = emptyList(),
    val activeFileIndex: Int = 0,
    val definitions: List<ComponentDefinition> = BuiltinComponents.ALL,
    val components: List<PlacedComponent> = emptyList(),
    val wires: List<WireConnection> = emptyList(),
    val clipboardComponent: PlacedComponent? = null,
    val libraries: List<ArduinoLibrary> = DefaultLibraries.ALL,
    val recentSketches: List<SavedSketch> = emptyList(),
    val storageSketches: List<SavedSketch> = emptyList(),
    val discardedUnsavedSketches: List<SavedSketch> = emptyList(),
    val currentSaveLocation: SaveLocation = SaveLocation.APK,
    val currentStoragePath: String? = null,
    val pendingUnsavedAction: PendingUnsavedAction? = null,
    val autoSyncCircuit: Boolean = true,
    val lastSavedAt: Long? = null,
    val hasUnsaved: Boolean = false,
    val compileResult: CompileResult? = null,
    val jumpToLine: JumpToLineEvent? = null,
    val simRunning: Boolean = false,
    val simPaused: Boolean = false,
    val simSpeed: Float = 1f,
    val simTimeMs: Double = 0.0,
    val activeSimLine: Int? = null,
    val pinStates: Map<String, BoardPinElectricalState> = emptyMap(),
    val netlist: NetlistResult = NetlistResult(emptyMap(), emptyMap(), false),
    val serialLines: List<SerialOutputLine> = emptyList(),
    val baudRate: Int = 9600,
    val serialTab: SerialTab = SerialTab.MONITOR,
    val serialCollapsed: Boolean = false,
    val usbMonitorConnected: Boolean = false,
    val usbMonitorStatus: String? = null,
    val activeModal: ActiveModalType? = null,
    val showTeaching: Boolean = false,
    val showHardwareUpload: Boolean = false,
    val isFullscreenLandscape: Boolean = false,
    val statusMessage: String? = null,
    val installedVersionName: String = "1.0.0",
    val installedVersionCode: Long = 1L,
    val githubRepo: String = AppUpdateChecker.DEFAULT_GITHUB_REPO,
    val updateChecking: Boolean = false,
    val updateInfo: ReleaseUpdateInfo? = null,
    val updateError: String? = null,
    val hardware: HardwareUploadUiState = HardwareUploadUiState()
) {
    val selectedBoard: BoardDefinition
        get() = boards.find { it.id == selectedBoardId } ?: boards.first()

    val t: TranslationDictionary
        get() = getTranslation(lang)

    val examples: List<BuiltInExample>
        get() = BuiltinExamples.ALL
}

@Serializable
private data class CustomPluginPinDto(
    val name: String,
    val type: String = "input",
    val x: Float = 10f,
    val y: Float = 10f
)

@Serializable
private data class CustomPluginDto(
    val id: String,
    val name: String,
    val nameMs: String? = null,
    val category: String = "custom",
    val width: Float = 48f,
    val height: Float = 48f,
    val pins: List<CustomPluginPinDto> = emptyList(),
    val model: String = "custom_led",
    val params: ComponentParams = ComponentParams()
)

class IdeViewModel(application: Application) : AndroidViewModel(application) {
    private val storage = SketchStorage(application)
    private val boardRepo = BoardRepository(application)
    private val buzzerEngine = BuzzerAudioEngine()
    val usbDriver = UsbSerialDriver()

    private val jsonCodec = Json {
        ignoreUnknownKeys = true
        isLenient = true
        encodeDefaults = true
    }

    private val _uiState: MutableStateFlow<IdeUiState>
    val uiState: StateFlow<IdeUiState>

    private var vmInstance: ArduinoVM? = null
    private val serialRxQueue = ConcurrentLinkedQueue<Int>()
    private var serialCounter = 1L
    private var partialLineId: Long? = null
    private var usbMonitorJob: Job? = null
    private var codeSyncJob: Job? = null
    private var lastCodeCircuitFingerprint: String? = null

    init {
        val loadedBoards = boardRepo.loadBoards()
        val initialEx = BuiltinExamples.ALL.first()
        val initialBoard = loadedBoards.find { it.id == initialEx.boardId } ?: loadedBoards.first()
        lastCodeCircuitFingerprint = CodeCircuitSync.computeFingerprint(initialEx.files, initialBoard)
        val initialNet = solveCircuitNetlist(
            board = initialBoard,
            components = initialEx.circuit.components,
            definitions = BuiltinComponents.ALL,
            wires = initialEx.circuit.wires,
            boardPinStates = emptyMap()
        )
        val (installedVerName, installedVerCode) = AppUpdateChecker.getInstalledVersion(application)
        _uiState = MutableStateFlow(
            IdeUiState(
                boards = loadedBoards,
                selectedBoardId = initialBoard.id,
                sketchId = "sketch_${initialEx.id}",
                sketchName = "Blink",
                files = initialEx.files,
                components = initialEx.circuit.components,
                wires = initialEx.circuit.wires,
                netlist = initialNet,
                installedVersionName = installedVerName,
                installedVersionCode = installedVerCode,
                hardware = HardwareUploadUiState(
                    usbSupported = usbDriver.isSupported(application),
                    usbDevices = usbDriver.listSupportedDevices(application)
                )
            )
        )
        uiState = _uiState.asStateFlow()

        loadPersistedData()
        startSimulationLoop()
        startAutoSaveLoop()
    }

    private fun loadPersistedData() {
        viewModelScope.launch {
            val settings = storage.loadSettings()
            val recent = storage.loadRecentSketches()
            val storageSaved = withContext(Dispatchers.IO) { storage.loadDeviceArduinosimSketches() }
            val savedLibs = storage.loadCustomLibraries()
            val customPlugins = storage.loadCustomPlugins()
            _uiState.update { st ->
                val mergedDefs = if (customPlugins.isNotEmpty()) {
                    customPlugins + BuiltinComponents.ALL.filter { b -> customPlugins.none { it.id == b.id } }
                } else st.definitions
                st.copy(
                    lang = settings.lang,
                    theme = settings.theme,
                    fontSize = settings.fontSize,
                    layoutMode = settings.layoutMode,
                    buzzerAudio = settings.buzzerAudio,
                    githubRepo = settings.githubRepo,
                    recentSketches = recent,
                    storageSketches = storageSaved,
                    libraries = savedLibs ?: st.libraries,
                    definitions = mergedDefs
                )
            }
        }
    }

    private fun persistSettings() {
        val st = _uiState.value
        viewModelScope.launch {
            storage.saveSettings(
                PersistedSettings(
                    lang = st.lang,
                    theme = st.theme,
                    fontSize = st.fontSize,
                    layoutMode = st.layoutMode,
                    buzzerAudio = st.buzzerAudio,
                    githubRepo = st.githubRepo
                )
            )
        }
    }

    private fun startAutoSaveLoop() {
        viewModelScope.launch {
            while (isActive) {
                delay(45_000L)
                val st = _uiState.value
                if (st.hasUnsaved && st.currentSaveLocation == SaveLocation.APK) {
                    saveSimulatorToApk()
                }
            }
        }
    }

    private fun startSimulationLoop() {
        viewModelScope.launch {
            var lastNs = System.nanoTime()
            var lastTimeSyncMs = 0L
            var lastLine = -1
            while (isActive) {
                delay(33L)
                val nowNs = System.nanoTime()
                val dtMs = ((nowNs - lastNs) / 1_000_000.0).coerceIn(1.0, 50.0)
                lastNs = nowNs

                val vm = vmInstance
                val st = _uiState.value
                if (vm != null && st.simRunning && !st.simPaused) {
                    vm.tick(dtMs * st.simSpeed)

                    val pinCopy = vm.pinStates.toMap()
                    val solved = solveCircuitNetlist(
                        board = st.selectedBoard,
                        components = st.components,
                        definitions = st.definitions,
                        wires = st.wires,
                        boardPinStates = pinCopy
                    )
                    val evalCtx = NetEvaluationContext(
                        netlist = solved,
                        boardVoltage = st.selectedBoard.voltage,
                        servoAnglesByPin = vm.servoAnglesByPin.toMap(),
                        lcdI2cState = vm.lcdI2cState,
                        lcdParallelState = vm.lcdParallelState,
                        oledLines = vm.oledLines,
                        buzzerStateByPin = vm.buzzerStateByPin.toMap()
                    )

                    var activeBuzzerFreq = 0.0
                    var compChanged = false
                    val nextComps = st.components.map { comp ->
                        val def = st.definitions.find { it.id == comp.defId } ?: return@map comp
                        val nextRt = evaluateComponentBehavior(comp, def, evalCtx)
                        if (nextRt.buzzerOn && nextRt.buzzerFreq > 0.0) {
                            activeBuzzerFreq = nextRt.buzzerFreq
                        }
                        if (nextRt != comp.runtimeState) {
                            compChanged = true
                            comp.copy(runtimeState = nextRt)
                        } else comp
                    }

                    buzzerEngine.setTone(st.buzzerAudio, activeBuzzerFreq)

                    val nowMs = System.currentTimeMillis()
                    val syncClock = nowMs - lastTimeSyncMs >= 100L
                    if (syncClock) lastTimeSyncMs = nowMs
                    val lineChanged = vm.currentLine != lastLine
                    if (lineChanged) lastLine = vm.currentLine

                    if (compChanged || syncClock || lineChanged || pinCopy != st.pinStates) {
                        _uiState.update { cur ->
                            cur.copy(
                                components = if (compChanged) nextComps else cur.components,
                                pinStates = pinCopy,
                                netlist = solved,
                                simTimeMs = vm.simTimeMs,
                                activeSimLine = vm.currentLine
                            )
                        }
                    }
                } else {
                    buzzerEngine.stop()
                }
            }
        }
    }

    // Settings & Top-level controls
    fun setLang(lang: LanguageCode) {
        _uiState.update { it.copy(lang = lang) }
        persistSettings()
    }

    fun setTheme(theme: ThemeMode) {
        _uiState.update { it.copy(theme = theme) }
        persistSettings()
    }

    fun setFontSize(size: Int) {
        _uiState.update { it.copy(fontSize = size.coerceIn(10, 22)) }
        persistSettings()
    }

    fun setLayoutMode(mode: LayoutMode) {
        _uiState.update { it.copy(layoutMode = mode) }
        persistSettings()
    }

    fun setBuzzerAudio(enabled: Boolean) {
        _uiState.update { it.copy(buzzerAudio = enabled) }
        if (!enabled) buzzerEngine.stop()
        persistSettings()
    }

    fun setGithubRepo(repo: String) {
        _uiState.update { it.copy(githubRepo = repo) }
        persistSettings()
    }

    fun checkForAppUpdates(repoOverride: String? = null) {
        val rawRepo = repoOverride ?: _uiState.value.githubRepo
        val normalized = AppUpdateChecker.normalizeRepoSlug(rawRepo)
        _uiState.update {
            it.copy(
                githubRepo = normalized,
                updateChecking = true,
                updateError = null
            )
        }
        persistSettings()
        viewModelScope.launch {
            val res = AppUpdateChecker.checkLatestRelease(getApplication(), normalized)
            res.fold(
                onSuccess = { info ->
                    _uiState.update {
                        it.copy(
                            updateChecking = false,
                            updateInfo = info,
                            updateError = null
                        )
                    }
                },
                onFailure = { err ->
                    _uiState.update {
                        it.copy(
                            updateChecking = false,
                            updateError = err.message ?: "Gagal menyemak kemaskini GitHub."
                        )
                    }
                }
            )
        }
    }

    fun setPaneView(pane: ActivePane) = _uiState.update { it.copy(paneView = pane) }
    fun setSimViewMode(mode: SimViewMode) = _uiState.update { it.copy(simViewMode = mode) }
    fun setActiveModal(modal: ActiveModalType?) = _uiState.update { it.copy(activeModal = modal) }
    fun setShowTeaching(show: Boolean) = _uiState.update { it.copy(showTeaching = show) }

    fun setShowHardwareUpload(show: Boolean) {
        if (show) refreshUsbDevices()
        _uiState.update { it.copy(showHardwareUpload = show) }
    }

    fun toggleFullscreenLandscape() = _uiState.update {
        it.copy(isFullscreenLandscape = !it.isFullscreenLandscape)
    }

    fun clearStatusMessage() = _uiState.update { it.copy(statusMessage = null) }

    fun selectBoard(boardId: String) {
        stopSimulation()
        _uiState.update { st ->
            val board = st.boards.find { it.id == boardId } ?: st.selectedBoard
            val net = solveCircuitNetlist(board, st.components, st.definitions, st.wires, emptyMap())
            st.copy(
                selectedBoardId = board.id,
                netlist = net,
                compileResult = null,
                hardware = st.hardware.copy(
                    verifySnapshot = null,
                    compiledHex = null,
                    compiledBin = null,
                    customFileName = null,
                    progress = null
                )
            )
        }
    }

    // Editor Actions
    fun selectFileTab(idx: Int) = _uiState.update {
        it.copy(activeFileIndex = idx.coerceIn(0, (it.files.size - 1).coerceAtLeast(0)))
    }

    fun toggleAutoSyncCircuit(enabled: Boolean) {
        _uiState.update { it.copy(autoSyncCircuit = enabled) }
        if (enabled) syncCircuitFromCode(force = true)
    }

    fun syncCircuitFromCode(force: Boolean = false) {
        val st = _uiState.value
        val fp = CodeCircuitSync.computeFingerprint(st.files, st.selectedBoard)
        if (!force && (fp.isEmpty() || fp == lastCodeCircuitFingerprint)) return
        val synthesized = CodeCircuitSync.synthesizeCircuit(st.files, st.selectedBoard, st.definitions)
        if (synthesized == null) {
            if (force) {
                _uiState.update {
                    it.copy(
                        statusMessage = if (st.lang == LanguageCode.MS)
                            "Tiada pin/komponen baharu dikesan dalam kod."
                        else
                            "No hardware pins detected in code."
                    )
                }
            }
            return
        }
        lastCodeCircuitFingerprint = fp
        _uiState.update { cur ->
            val solved = solveCircuitNetlist(
                cur.selectedBoard,
                synthesized.components,
                cur.definitions,
                synthesized.wires,
                cur.pinStates
            )
            cur.copy(
                components = synthesized.components,
                wires = synthesized.wires,
                netlist = solved,
                hasUnsaved = true,
                statusMessage = if (cur.lang == LanguageCode.MS)
                    "Simulator diselaraskan mengikut kod (${synthesized.components.size} komponen)"
                else
                    "Simulator auto-adapted to code (${synthesized.components.size} components)"
            )
        }
    }

    fun updateCode(idx: Int, nextCode: String) {
        _uiState.update { st ->
            val nextFiles = st.files.mapIndexed { i, tab ->
                if (i == idx) tab.copy(content = nextCode) else tab
            }
            st.copy(files = nextFiles, hasUnsaved = true)
        }
        if (_uiState.value.autoSyncCircuit) {
            codeSyncJob?.cancel()
            codeSyncJob = viewModelScope.launch {
                delay(650L)
                syncCircuitFromCode(force = false)
            }
        }
    }

    fun addFileTab(rawName: String) {
        val clean = rawName.trim()
        if (clean.isEmpty()) return
        _uiState.update { st ->
            if (st.files.any { it.name.equals(clean, ignoreCase = true) }) return@update st
            val next = st.files + SketchFileTab(clean, "// $clean\n")
            st.copy(files = next, activeFileIndex = next.lastIndex, hasUnsaved = true)
        }
    }

    fun deleteFileTab(idx: Int) {
        _uiState.update { st ->
            val target = st.files.getOrNull(idx) ?: return@update st
            if (target.name.endsWith(".ino", ignoreCase = true) || st.files.size <= 1) return@update st
            val next = st.files.filterIndexed { i, _ -> i != idx }
            st.copy(
                files = next,
                activeFileIndex = (idx - 1).coerceIn(0, next.lastIndex),
                hasUnsaved = true
            )
        }
    }

    fun jumpToCodeLine(line: Int) {
        _uiState.update { st ->
            val nextPane = if (st.paneView == ActivePane.CIRCUIT) ActivePane.CODE else st.paneView
            st.copy(
                paneView = nextPane,
                jumpToLine = JumpToLineEvent(line, System.currentTimeMillis())
            )
        }
    }

    // Compiler & VM Simulation Actions
    fun verifyCode(openPanelIfSuccess: Boolean = false): CompileResult {
        if (_uiState.value.autoSyncCircuit) {
            syncCircuitFromCode(force = false)
        }
        val st = _uiState.value
        val res = compileArduinoSketch(st.files, st.selectedBoard, st.libraries)
        _uiState.update { cur ->
            val shouldExpand = !res.success || openPanelIfSuccess
            val nextPane = if (!res.success && cur.paneView == ActivePane.CIRCUIT) ActivePane.SPLIT else if (res.success && openPanelIfSuccess && cur.paneView == ActivePane.CIRCUIT) ActivePane.CODE else cur.paneView
            cur.copy(
                compileResult = res,
                serialTab = if (shouldExpand) SerialTab.COMPILE else cur.serialTab,
                serialCollapsed = if (shouldExpand) false else cur.serialCollapsed,
                paneView = nextPane
            )
        }
        return res
    }

    fun runSimulator() {
        val cur = _uiState.value
        if (cur.simRunning && cur.simPaused && vmInstance != null) {
            vmInstance?.paused = false
            _uiState.update { it.copy(simPaused = false) }
            return
        }

        val res = verifyCode(openPanelIfSuccess = false)
        val ast = res.ast
        if (!res.success || ast == null) return

        partialLineId = null
        serialRxQueue.clear()

        lateinit var vm: ArduinoVM
        vm = ArduinoVM(ast, res.defines, object : SimulatorHardwareBridge {
            override val board: BoardDefinition
                get() = _uiState.value.selectedBoard

            override fun getNetlist(): NetlistResult {
                val snap = _uiState.value
                return solveCircuitNetlist(
                    snap.selectedBoard,
                    snap.components,
                    snap.definitions,
                    snap.wires,
                    vm.pinStates
                )
            }

            override fun getComponents(): List<PlacedComponent> = _uiState.value.components

            override fun onSerialPrint(chunk: String, isNewline: Boolean) {
                appendSerialChunk(chunk, isNewline, vm.simTimeMs.toLong())
            }

            override fun serialAvailable(): Int = serialRxQueue.size

            override fun consumeSerialByte(): Int = serialRxQueue.poll() ?: -1
        })

        vm.running = true
        vm.paused = false
        vmInstance = vm

        _uiState.update { st ->
            st.copy(
                serialLines = emptyList(),
                simRunning = true,
                simPaused = false,
                simTimeMs = 0.0,
                pinStates = emptyMap(),
                serialTab = if (st.serialTab == SerialTab.COMPILE) SerialTab.MONITOR else st.serialTab
            )
        }
    }

    private fun appendSerialChunk(chunk: String, isNewline: Boolean, simTimeMs: Long) {
        _uiState.update { st ->
            val current = st.serialLines
            val nextLines = if (!isNewline) {
                val pId = partialLineId
                if (pId != null) {
                    current.map { if (it.id == pId) it.copy(text = it.text + chunk) else it }
                } else {
                    val id = serialCounter++
                    partialLineId = id
                    (current + SerialOutputLine(id, chunk, simTimeMs)).takeLast(200)
                }
            } else {
                val pId = partialLineId
                if (pId != null) {
                    partialLineId = null
                    current.map { if (it.id == pId) it.copy(text = chunk) else it }
                } else {
                    val id = serialCounter++
                    (current + SerialOutputLine(id, chunk, simTimeMs)).takeLast(200)
                }
            }
            st.copy(serialLines = nextLines)
        }
    }

    fun pauseSimulation() {
        vmInstance?.paused = true
        buzzerEngine.stop()
        _uiState.update { it.copy(simPaused = true) }
    }

    fun stopSimulation() {
        vmInstance?.apply {
            running = false
            paused = false
        }
        buzzerEngine.stop()
        _uiState.update { st ->
            val solved = solveCircuitNetlist(st.selectedBoard, st.components, st.definitions, st.wires, emptyMap())
            st.copy(
                simRunning = false,
                simPaused = false,
                activeSimLine = null,
                pinStates = emptyMap(),
                netlist = solved
            )
        }
    }

    fun stepSimulation() {
        val vm = vmInstance
        if (vm == null || !_uiState.value.simRunning) {
            runSimulator()
            vmInstance?.paused = true
            _uiState.update { it.copy(simPaused = true) }
            return
        }
        vm.paused = true
        vm.stepOnce()
        val pinCopy = vm.pinStates.toMap()
        val st = _uiState.value
        val solved = solveCircuitNetlist(st.selectedBoard, st.components, st.definitions, st.wires, pinCopy)
        val evalCtx = NetEvaluationContext(
            netlist = solved,
            boardVoltage = st.selectedBoard.voltage,
            servoAnglesByPin = vm.servoAnglesByPin.toMap(),
            lcdI2cState = vm.lcdI2cState,
            lcdParallelState = vm.lcdParallelState,
            oledLines = vm.oledLines,
            buzzerStateByPin = vm.buzzerStateByPin.toMap()
        )
        val nextComps = st.components.map { comp ->
            val def = st.definitions.find { it.id == comp.defId } ?: return@map comp
            comp.copy(runtimeState = evaluateComponentBehavior(comp, def, evalCtx))
        }
        _uiState.update {
            it.copy(
                simPaused = true,
                components = nextComps,
                pinStates = pinCopy,
                netlist = solved,
                simTimeMs = vm.simTimeMs,
                activeSimLine = vm.currentLine
            )
        }
    }

    fun resetSimulation() {
        stopSimulation()
        _uiState.update { st ->
            val resetComps = st.components.map { c ->
                c.copy(
                    runtimeState = c.runtimeState.copy(
                        brightness = 0.0,
                        rgb = listOf(0, 0, 0),
                        rpm = 0.0,
                        relayClosed = false,
                        buzzerOn = false,
                        lcdLines = listOf("", ""),
                        oledLines = emptyList(),
                        sevenSegBits = 0
                    )
                )
            }
            st.copy(
                simTimeMs = 0.0,
                serialLines = emptyList(),
                components = resetComps
            )
        }
    }

    fun setSimSpeed(speed: Float) = _uiState.update { it.copy(simSpeed = speed) }

    // Serial Console & Live USB Monitor
    fun setSerialTab(tab: SerialTab) = _uiState.update {
        it.copy(serialTab = tab, serialCollapsed = false)
    }

    fun toggleSerialCollapsed() = _uiState.update {
        it.copy(serialCollapsed = !it.serialCollapsed)
    }

    fun setBaudRate(baud: Int) = _uiState.update { it.copy(baudRate = baud) }

    fun clearSerial() {
        partialLineId = null
        _uiState.update { it.copy(serialLines = emptyList()) }
    }

    fun sendSerialText(payload: String) {
        if (payload.isEmpty()) return
        if (_uiState.value.usbMonitorConnected && usbDriver.isConnected) {
            viewModelScope.launch(Dispatchers.IO) {
                try {
                    usbDriver.write(payload.toByteArray(Charsets.UTF_8))
                } catch (e: Exception) {
                    _uiState.update { it.copy(usbMonitorStatus = "Ralat USB: ${e.message}") }
                }
            }
        } else {
            for (ch in payload) {
                serialRxQueue.offer(ch.code and 0xFF)
            }
        }
    }

    fun toggleUsbSerialMonitor() {
        val st = _uiState.value
        if (st.usbMonitorConnected) {
            usbMonitorJob?.cancel()
            usbMonitorJob = null
            usbDriver.close()
            _uiState.update { it.copy(usbMonitorConnected = false, usbMonitorStatus = null) }
            return
        }

        viewModelScope.launch {
            try {
                val info = usbDriver.open(getApplication(), st.baudRate)
                _uiState.update {
                    it.copy(
                        usbMonitorConnected = true,
                        usbMonitorStatus = "${st.t.usbConnected}: ${info.deviceName} (${st.baudRate} baud)",
                        serialTab = SerialTab.MONITOR,
                        serialCollapsed = false
                    )
                }
                usbMonitorJob = launch {
                    val lineBuf = StringBuilder()
                    usbDriver.serialFlow.collect { bytes ->
                        val text = String(bytes, Charsets.UTF_8)
                        lineBuf.append(text)
                        var nlIdx = lineBuf.indexOf('\n')
                        while (nlIdx >= 0) {
                            val line = lineBuf.substring(0, nlIdx).trimEnd('\r')
                            lineBuf.delete(0, nlIdx + 1)
                            val id = serialCounter++
                            _uiState.update { cur ->
                                cur.copy(
                                    serialLines = (cur.serialLines + SerialOutputLine(id, line, System.currentTimeMillis())).takeLast(200)
                                )
                            }
                            nlIdx = lineBuf.indexOf('\n')
                        }
                    }
                }
            } catch (e: Exception) {
                _uiState.update {
                    it.copy(
                        usbMonitorConnected = false,
                        usbMonitorStatus = e.message ?: st.t.usbNotSupported
                    )
                }
            }
        }
    }

    // Sketch & Simulator Save/Duplicate/Delete Management
    fun saveCurrentSketch(customName: String? = null) {
        if (_uiState.value.currentSaveLocation == SaveLocation.STORAGE_ARDUINOSIM && customName == null) {
            saveSimulatorToStorageFolder()
        } else {
            saveSimulatorToApk(customName)
        }
    }

    fun saveSimulatorToApk(customName: String? = null) {
        viewModelScope.launch {
            saveSimulatorToApkSuspend(customName)
        }
    }

    private suspend fun saveSimulatorToApkSuspend(customName: String? = null) {
        val st = _uiState.value
        val targetName = customName?.trim()?.takeIf { it.isNotEmpty() } ?: st.sketchName
        val id = if (customName != null) "sketch_${System.currentTimeMillis()}" else st.sketchId
        val saved = SavedSketch(
            id = id,
            name = targetName,
            boardId = st.selectedBoardId,
            files = st.files,
            circuit = CircuitState(st.components, st.wires),
            updatedAt = System.currentTimeMillis(),
            saveLocation = SaveLocation.APK,
            storagePath = null
        )
        val updated = storage.saveSketchToRecent(saved)
        _uiState.update {
            it.copy(
                sketchId = id,
                sketchName = targetName,
                recentSketches = updated,
                currentSaveLocation = SaveLocation.APK,
                currentStoragePath = null,
                lastSavedAt = System.currentTimeMillis(),
                hasUnsaved = false,
                statusMessage = if (it.lang == LanguageCode.MS)
                    "Disimpan di APK: $targetName"
                else
                    "Saved in APK: $targetName"
            )
        }
    }

    fun saveSimulatorToStorageFolder(customName: String? = null) {
        viewModelScope.launch {
            saveSimulatorToStorageSuspend(customName)
        }
    }

    private suspend fun saveSimulatorToStorageSuspend(customName: String? = null) {
        val st = _uiState.value
        val targetName = customName?.trim()?.takeIf { it.isNotEmpty() } ?: st.sketchName
        val id = if (customName != null) "sketch_${System.currentTimeMillis()}" else st.sketchId
        val saved = SavedSketch(
            id = id,
            name = targetName,
            boardId = st.selectedBoardId,
            files = st.files,
            circuit = CircuitState(st.components, st.wires),
            updatedAt = System.currentTimeMillis(),
            saveLocation = SaveLocation.STORAGE_ARDUINOSIM
        )
        val result = withContext(Dispatchers.IO) {
            storage.saveSketchToDeviceArduinosimFolder(saved)
        }
        result.onSuccess { enriched ->
            val refreshedStorage = withContext(Dispatchers.IO) { storage.loadDeviceArduinosimSketches() }
            _uiState.update {
                it.copy(
                    sketchId = id,
                    sketchName = targetName,
                    storageSketches = refreshedStorage,
                    currentSaveLocation = SaveLocation.STORAGE_ARDUINOSIM,
                    currentStoragePath = enriched.storagePath,
                    lastSavedAt = System.currentTimeMillis(),
                    hasUnsaved = false,
                    statusMessage = if (it.lang == LanguageCode.MS)
                        "Disimpan ke storan ${enriched.storagePath ?: "arduinosim/"}"
                    else
                        "Saved to storage ${enriched.storagePath ?: "arduinosim/"}"
                )
            }
        }.onFailure { err ->
            _uiState.update {
                it.copy(statusMessage = "Gagal simpan storan: ${err.message}")
            }
        }
    }

    fun duplicateSimulator() {
        val st = _uiState.value
        val newName = "${st.sketchName} (Duplikat)"
        val newId = "sketch_${System.currentTimeMillis()}"
        val copySketch = SavedSketch(
            id = newId,
            name = newName,
            boardId = st.selectedBoardId,
            files = st.files.map { it.copy() },
            circuit = CircuitState(
                components = st.components.map { it.copy() },
                wires = st.wires.map { it.copy() }
            ),
            updatedAt = System.currentTimeMillis(),
            saveLocation = st.currentSaveLocation
        )
        viewModelScope.launch {
            if (st.currentSaveLocation == SaveLocation.STORAGE_ARDUINOSIM) {
                val res = withContext(Dispatchers.IO) { storage.saveSketchToDeviceArduinosimFolder(copySketch) }
                val refreshed = withContext(Dispatchers.IO) { storage.loadDeviceArduinosimSketches() }
                res.onSuccess { enriched ->
                    _uiState.update {
                        it.copy(
                            sketchId = newId,
                            sketchName = newName,
                            storageSketches = refreshed,
                            currentStoragePath = enriched.storagePath,
                            hasUnsaved = false,
                            lastSavedAt = System.currentTimeMillis(),
                            statusMessage = "Simulator diduplikat: $newName"
                        )
                    }
                }
            } else {
                val updated = storage.saveSketchToRecent(copySketch)
                _uiState.update {
                    it.copy(
                        sketchId = newId,
                        sketchName = newName,
                        recentSketches = updated,
                        hasUnsaved = false,
                        lastSavedAt = System.currentTimeMillis(),
                        statusMessage = "Simulator diduplikat di APK: $newName"
                    )
                }
            }
        }
    }

    fun deleteSimulator() {
        stopSimulation()
        val st = _uiState.value
        val deletedName = st.sketchName
        val idToDelete = st.sketchId
        val loc = st.currentSaveLocation
        viewModelScope.launch {
            val nextRecent = storage.deleteApkSketch(idToDelete)
            if (loc == SaveLocation.STORAGE_ARDUINOSIM) {
                withContext(Dispatchers.IO) {
                    val match = st.storageSketches.find { it.id == idToDelete }
                        ?: SavedSketch(idToDelete, deletedName, st.selectedBoardId, emptyList(), CircuitState(), System.currentTimeMillis(), SaveLocation.STORAGE_ARDUINOSIM, st.currentStoragePath)
                    storage.deleteDeviceArduinosimSketch(match)
                }
            }
            val nextStorage = withContext(Dispatchers.IO) { storage.loadDeviceArduinosimSketches() }
            val nextDiscarded = st.discardedUnsavedSketches.filterNot { it.id == idToDelete }
            val template = """
                void setup() {
                  pinMode(LED_BUILTIN, OUTPUT);
                  Serial.begin(9600);
                }

                void loop() {
                  digitalWrite(LED_BUILTIN, HIGH);
                  delay(500);
                  digitalWrite(LED_BUILTIN, LOW);
                  delay(500);
                }
            """.trimIndent() + "\n"
            val freshFiles = listOf(SketchFileTab("SimulatorBaharu.ino", template))
            val curBoard = st.selectedBoard
            lastCodeCircuitFingerprint = CodeCircuitSync.computeFingerprint(freshFiles, curBoard)
            val net = solveCircuitNetlist(curBoard, emptyList(), st.definitions, emptyList(), emptyMap())
            _uiState.update {
                it.copy(
                    sketchId = "sketch_${System.currentTimeMillis()}",
                    sketchName = "Simulator_Baharu",
                    files = freshFiles,
                    activeFileIndex = 0,
                    components = emptyList(),
                    wires = emptyList(),
                    netlist = net,
                    compileResult = null,
                    serialLines = emptyList(),
                    recentSketches = nextRecent,
                    storageSketches = nextStorage,
                    discardedUnsavedSketches = nextDiscarded,
                    currentSaveLocation = SaveLocation.APK,
                    currentStoragePath = null,
                    hasUnsaved = false,
                    statusMessage = "Simulator '$deletedName' dipadam."
                )
            }
        }
    }

    fun deleteSavedSketch(sk: SavedSketch) {
        viewModelScope.launch {
            when (sk.saveLocation) {
                SaveLocation.STORAGE_ARDUINOSIM -> {
                    withContext(Dispatchers.IO) { storage.deleteDeviceArduinosimSketch(sk) }
                    val refreshed = withContext(Dispatchers.IO) { storage.loadDeviceArduinosimSketches() }
                    _uiState.update { it.copy(storageSketches = refreshed, statusMessage = "Dipadam daripada arduinosim/: ${sk.name}") }
                }
                SaveLocation.UNSAVED_DISCARDED -> {
                    _uiState.update {
                        it.copy(
                            discardedUnsavedSketches = it.discardedUnsavedSketches.filterNot { d -> d.id == sk.id },
                            statusMessage = "Sesi dibatalkan dipadam: ${sk.name}"
                        )
                    }
                }
                SaveLocation.APK -> {
                    val updated = storage.deleteApkSketch(sk.id)
                    _uiState.update { it.copy(recentSketches = updated, statusMessage = "Dipadam daripada APK: ${sk.name}") }
                }
            }
        }
    }

    fun requestLoadExample(ex: BuiltInExample) {
        if (_uiState.value.hasUnsaved) {
            _uiState.update { it.copy(pendingUnsavedAction = PendingUnsavedAction.LoadExample(ex)) }
        } else {
            loadExample(ex)
        }
    }

    fun requestLoadRecent(sk: SavedSketch) {
        if (_uiState.value.hasUnsaved) {
            _uiState.update { it.copy(pendingUnsavedAction = PendingUnsavedAction.LoadRecent(sk)) }
        } else {
            loadRecentSketch(sk)
        }
    }

    fun requestCreateNewSketch(rawName: String) {
        if (_uiState.value.hasUnsaved) {
            _uiState.update { it.copy(pendingUnsavedAction = PendingUnsavedAction.CreateNew(rawName)) }
        } else {
            createNewSketch(rawName)
        }
    }

    fun dismissPendingUnsavedAction() {
        _uiState.update { it.copy(pendingUnsavedAction = null) }
    }

    fun resolvePendingUnsaved(saveChanges: Boolean, targetLocation: SaveLocation = SaveLocation.APK) {
        val pending = _uiState.value.pendingUnsavedAction ?: return
        _uiState.update { it.copy(pendingUnsavedAction = null) }
        viewModelScope.launch {
            if (saveChanges) {
                if (targetLocation == SaveLocation.STORAGE_ARDUINOSIM) {
                    saveSimulatorToStorageSuspend()
                } else {
                    saveSimulatorToApkSuspend()
                }
            } else {
                val st = _uiState.value
                val discardedEntry = SavedSketch(
                    id = "unsaved_${System.currentTimeMillis()}",
                    name = "${st.sketchName} (Tidak Disimpan)",
                    boardId = st.selectedBoardId,
                    files = st.files.map { it.copy() },
                    circuit = CircuitState(st.components.map { it.copy() }, st.wires.map { it.copy() }),
                    updatedAt = System.currentTimeMillis(),
                    saveLocation = SaveLocation.UNSAVED_DISCARDED
                )
                _uiState.update {
                    it.copy(
                        discardedUnsavedSketches = (listOf(discardedEntry) + it.discardedUnsavedSketches).take(15),
                        hasUnsaved = false,
                        statusMessage = "Perubahan tidak disimpan disenaraikan dalam Main Menu."
                    )
                }
            }
            when (pending) {
                is PendingUnsavedAction.LoadExample -> loadExample(pending.example)
                is PendingUnsavedAction.LoadRecent -> loadRecentSketch(pending.sketch)
                is PendingUnsavedAction.CreateNew -> createNewSketch(pending.rawName)
            }
        }
    }

    fun loadExample(ex: BuiltInExample) {
        stopSimulation()
        _uiState.update { st ->
            val keepCurrent = ex.boardId == st.selectedBoardId || ex.boardIds.contains(st.selectedBoardId)
            val nextBoardId = if (keepCurrent) st.selectedBoardId else ex.boardId
            val board = st.boards.find { it.id == nextBoardId } ?: st.selectedBoard
            val clonedComps = ex.circuit.components.map { it.copy() }
            val clonedWires = ex.circuit.wires.map { it.copy() }
            val clonedFiles = ex.files.map { it.copy() }
            lastCodeCircuitFingerprint = CodeCircuitSync.computeFingerprint(clonedFiles, board)
            val net = solveCircuitNetlist(board, clonedComps, st.definitions, clonedWires, emptyMap())
            st.copy(
                sketchId = "ex_${ex.id}",
                sketchName = ex.id,
                selectedBoardId = board.id,
                files = clonedFiles,
                activeFileIndex = 0,
                components = clonedComps,
                wires = clonedWires,
                netlist = net,
                compileResult = null,
                serialLines = emptyList(),
                currentSaveLocation = SaveLocation.APK,
                currentStoragePath = null,
                hasUnsaved = false
            )
        }
    }

    fun loadRecentSketch(sk: SavedSketch) {
        stopSimulation()
        _uiState.update { st ->
            val board = st.boards.find { it.id == sk.boardId } ?: st.selectedBoard
            lastCodeCircuitFingerprint = CodeCircuitSync.computeFingerprint(sk.files, board)
            val net = solveCircuitNetlist(board, sk.circuit.components, st.definitions, sk.circuit.wires, emptyMap())
            st.copy(
                sketchId = sk.id,
                sketchName = sk.name,
                selectedBoardId = board.id,
                files = sk.files,
                activeFileIndex = 0,
                components = sk.circuit.components,
                wires = sk.circuit.wires,
                netlist = net,
                compileResult = null,
                serialLines = emptyList(),
                currentSaveLocation = sk.saveLocation,
                currentStoragePath = sk.storagePath,
                hasUnsaved = sk.saveLocation == SaveLocation.UNSAVED_DISCARDED
            )
        }
    }

    fun createNewSketch(rawName: String) {
        val name = rawName.trim().ifEmpty { "Projek_Baharu" }
        stopSimulation()
        val template = """
            void setup() {
              pinMode(LED_BUILTIN, OUTPUT);
              Serial.begin(9600);
            }

            void loop() {
              digitalWrite(LED_BUILTIN, HIGH);
              delay(500);
              digitalWrite(LED_BUILTIN, LOW);
              delay(500);
            }
        """.trimIndent() + "\n"
        _uiState.update { st ->
            val freshFiles = listOf(SketchFileTab("${name.replace(Regex("\\s+"), "")}.ino", template))
            lastCodeCircuitFingerprint = CodeCircuitSync.computeFingerprint(freshFiles, st.selectedBoard)
            val net = solveCircuitNetlist(st.selectedBoard, emptyList(), st.definitions, emptyList(), emptyMap())
            st.copy(
                sketchId = "sketch_${System.currentTimeMillis()}",
                sketchName = name,
                files = freshFiles,
                activeFileIndex = 0,
                components = emptyList(),
                wires = emptyList(),
                netlist = net,
                compileResult = null,
                serialLines = emptyList(),
                currentSaveLocation = SaveLocation.APK,
                currentStoragePath = null,
                hasUnsaved = true
            )
        }
    }

    fun exportSketchZipToUri(uri: Uri) {
        val st = _uiState.value
        viewModelScope.launch(Dispatchers.IO) {
            try {
                val circuitJson = jsonCodec.encodeToString(CircuitState(st.components, st.wires))
                getApplication<Application>().contentResolver.openOutputStream(uri)?.use { out ->
                    storage.writeSketchZip(st.sketchName, st.selectedBoardId, st.files, circuitJson, out)
                }
            } catch (_: Exception) {}
        }
    }

    // Libraries & Plugins
    fun installMissingLibByHeader(header: String) {
        _uiState.update { st ->
            val next = st.libraries.map { lib ->
                if (lib.headers.any { it.equals(header, ignoreCase = true) }) lib.copy(installed = true) else lib
            }
            viewModelScope.launch { storage.saveLibraries(next) }
            st.copy(libraries = next)
        }
    }

    fun toggleInstallLibrary(libId: String) {
        _uiState.update { st ->
            val next = st.libraries.map { lib ->
                if (lib.id == libId) lib.copy(installed = !lib.installed) else lib
            }
            viewModelScope.launch { storage.saveLibraries(next) }
            st.copy(libraries = next)
        }
    }

    fun updateLibrary(libId: String) {
        _uiState.update { st ->
            val next = st.libraries.map { lib ->
                if (lib.id == libId && lib.availableVersion != null) lib.copy(version = lib.availableVersion) else lib
            }
            viewModelScope.launch { storage.saveLibraries(next) }
            st.copy(libraries = next)
        }
    }

    fun importLibraryZip(uri: Uri, onDone: (Result<ArduinoLibrary>) -> Unit) {
        viewModelScope.launch {
            val res = withContext(Dispatchers.IO) {
                runCatching {
                    val cr = getApplication<Application>().contentResolver
                    val name = queryFileName(uri) ?: "custom_library.zip"
                    cr.openInputStream(uri)?.use { stream ->
                        DefaultLibraries.parseLibraryZip(name, stream)
                    } ?: throw IllegalStateException("Cannot open archive")
                }
            }
            res.onSuccess { lib ->
                _uiState.update { st ->
                    val next = listOf(lib) + st.libraries
                    viewModelScope.launch { storage.saveLibraries(next) }
                    st.copy(libraries = next)
                }
            }
            onDone(res)
        }
    }

    fun registerCustomPlugin(rawJson: String, svgCode: String): Result<ComponentDefinition> {
        return runCatching {
            val dto = jsonCodec.decodeFromString<CustomPluginDto>(rawJson)
            require(dto.id.isNotBlank() && dto.name.isNotBlank() && dto.pins.isNotEmpty())
            val def = ComponentDefinition(
                id = dto.id.trim(),
                name = dto.name.trim(),
                nameMs = (dto.nameMs ?: dto.name).trim(),
                category = dto.category,
                model = dto.model,
                width = dto.width,
                height = dto.height,
                pins = dto.pins.map { p ->
                    val fn = when (p.type.lowercase()) {
                        "power", "vcc" -> PinFunctionType.POWER
                        "ground", "gnd" -> PinFunctionType.GROUND
                        "output" -> PinFunctionType.OUTPUT
                        "analog" -> PinFunctionType.ANALOG
                        "passive" -> PinFunctionType.PASSIVE
                        else -> PinFunctionType.INPUT
                    }
                    ComponentPinDef(p.name, p.x, p.y, fn)
                },
                params = dto.params,
                svg = svgCode,
                isCustomPlugin = true
            )
            _uiState.update { st ->
                val filtered = st.definitions.filterNot { it.id == def.id }
                val nextDefs = listOf(def) + filtered
                val customOnly = nextDefs.filter { it.isCustomPlugin }
                viewModelScope.launch { storage.saveCustomPlugins(customOnly) }
                st.copy(definitions = nextDefs)
            }
            def
        }
    }

    // Breadboard Circuit Actions
    fun addComponent(defId: String, x: Float? = null, y: Float? = null) {
        _uiState.update { st ->
            val def = st.definitions.find { it.id == defId } ?: return@update st
            val pos = if (x != null && y != null) {
                x to y
            } else {
                BreadboardLayout.findFreeBreadboardPlacement(def, st.components, st.definitions)
            }
            val nextComp = PlacedComponent(
                instanceId = "comp_${System.currentTimeMillis().toString(36)}_${st.components.size + 1}",
                defId = defId,
                x = pos.first,
                y = pos.second,
                rotation = 0,
                params = def.params,
                runtimeState = ComponentRuntimeState(
                    knobPct = def.params.knobPct ?: 50.0,
                    lightPct = def.params.lightPct ?: 60.0,
                    distanceCm = def.params.distanceCm ?: 42.0,
                    temperatureC = def.params.temperatureC ?: 28.0,
                    humidityPct = def.params.humidityPct ?: 65.0,
                    angleDeg = 90.0,
                    toggled = def.params.toggled ?: false,
                    motionDetected = def.params.motionDetected ?: false,
                    rfidUid = def.params.uid ?: "A3 B4 19 0F"
                )
            )
            val nextComps = st.components + nextComp
            val net = solveCircuitNetlist(st.selectedBoard, nextComps, st.definitions, st.wires, st.pinStates)
            st.copy(components = nextComps, netlist = net, hasUnsaved = true)
        }
    }

    fun copyComponent(instanceId: String) {
        _uiState.update { st ->
            val src = st.components.find { it.instanceId == instanceId } ?: return@update st
            st.copy(
                clipboardComponent = src.copy(),
                statusMessage = if (st.lang == LanguageCode.MS) "Komponen disalin ke papan klip" else "Component copied"
            )
        }
    }

    fun cutComponent(instanceId: String) {
        _uiState.update { st ->
            val src = st.components.find { it.instanceId == instanceId } ?: return@update st
            val nextComps = st.components.filterNot { it.instanceId == instanceId }
            val nextWires = st.wires.filterNot {
                it.fromRef.startsWith("$instanceId:") || it.toRef.startsWith("$instanceId:")
            }
            val net = solveCircuitNetlist(st.selectedBoard, nextComps, st.definitions, nextWires, st.pinStates)
            st.copy(
                clipboardComponent = src.copy(),
                components = nextComps,
                wires = nextWires,
                netlist = net,
                hasUnsaved = true,
                statusMessage = if (st.lang == LanguageCode.MS) "Komponen dipotong (Cut)" else "Component cut"
            )
        }
    }

    fun pasteComponent(targetX: Float? = null, targetY: Float? = null): String? {
        val st = _uiState.value
        val clip = st.clipboardComponent ?: return null
        val def = st.definitions.find { it.id == clip.defId } ?: return null
        val pos = if (targetX != null && targetY != null) {
            targetX to targetY
        } else {
            BreadboardLayout.findFreeBreadboardPlacement(def, st.components, st.definitions)
        }
        val newId = "comp_${System.currentTimeMillis().toString(36)}_${st.components.size + 1}"
        val pasted = clip.copy(
            instanceId = newId,
            x = pos.first,
            y = pos.second
        )
        _uiState.update { cur ->
            val nextComps = cur.components + pasted
            val net = solveCircuitNetlist(cur.selectedBoard, nextComps, cur.definitions, cur.wires, cur.pinStates)
            cur.copy(
                components = nextComps,
                netlist = net,
                hasUnsaved = true,
                statusMessage = if (cur.lang == LanguageCode.MS) "Komponen ditampal (Paste)" else "Component pasted"
            )
        }
        return newId
    }

    fun duplicateComponent(instanceId: String): String? {
        val st = _uiState.value
        val src = st.components.find { it.instanceId == instanceId } ?: return null
        val def = st.definitions.find { it.id == src.defId } ?: return null
        val pos = BreadboardLayout.findFreeBreadboardPlacement(def, st.components, st.definitions)
        val newId = "comp_${System.currentTimeMillis().toString(36)}_${st.components.size + 1}"
        val dup = src.copy(
            instanceId = newId,
            x = pos.first,
            y = pos.second
        )
        _uiState.update { cur ->
            val nextComps = cur.components + dup
            val net = solveCircuitNetlist(cur.selectedBoard, nextComps, cur.definitions, cur.wires, cur.pinStates)
            cur.copy(
                components = nextComps,
                netlist = net,
                hasUnsaved = true,
                statusMessage = if (cur.lang == LanguageCode.MS) "Komponen diduplikat" else "Component duplicated"
            )
        }
        return newId
    }

    fun moveComponent(instanceId: String, x: Float, y: Float) {
        _uiState.update { st ->
            // Body and all legs move rigidly as one unit without separating pins from the body.
            val nextComps = st.components.map { if (it.instanceId == instanceId) it.copy(x = x, y = y) else it }
            val net = solveCircuitNetlist(st.selectedBoard, nextComps, st.definitions, st.wires, st.pinStates)
            st.copy(components = nextComps, netlist = net, hasUnsaved = true)
        }
    }

    fun snapComponentToHole(instanceId: String) {
        _uiState.update { st ->
            val comp = st.components.find { it.instanceId == instanceId } ?: return@update st
            val def = st.definitions.find { it.id == comp.defId } ?: return@update st
            val firstPin = def.pins.firstOrNull() ?: return@update st
            val (px, py) = BreadboardLayout.getRotatedComponentPinPos(comp, def, firstPin.name)
            val hole = BreadboardLayout.findNearestBreadboardHole(px, py, 26f) ?: return@update st
            val dx = hole.x - px
            val dy = hole.y - py
            val nextComps = st.components.map {
                if (it.instanceId == instanceId) it.copy(x = it.x + dx, y = it.y + dy) else it
            }
            val net = solveCircuitNetlist(st.selectedBoard, nextComps, st.definitions, st.wires, st.pinStates)
            st.copy(components = nextComps, netlist = net, hasUnsaved = true)
        }
    }

    fun rotateComponent(instanceId: String) {
        _uiState.update { st ->
            val nextComps = st.components.map {
                if (it.instanceId == instanceId) it.copy(rotation = (it.rotation + 90) % 360) else it
            }
            val net = solveCircuitNetlist(st.selectedBoard, nextComps, st.definitions, st.wires, st.pinStates)
            st.copy(components = nextComps, netlist = net, hasUnsaved = true)
        }
    }

    fun removeComponent(instanceId: String) {
        _uiState.update { st ->
            val nextComps = st.components.filterNot { it.instanceId == instanceId }
            val nextWires = st.wires.filterNot {
                it.fromRef.startsWith("$instanceId:") || it.toRef.startsWith("$instanceId:")
            }
            val net = solveCircuitNetlist(st.selectedBoard, nextComps, st.definitions, nextWires, st.pinStates)
            st.copy(components = nextComps, wires = nextWires, netlist = net, hasUnsaved = true)
        }
    }

    fun updateComponentRuntime(
        instanceId: String,
        transform: (ComponentRuntimeState) -> ComponentRuntimeState
    ) {
        _uiState.update { st ->
            val nextComps = st.components.map {
                if (it.instanceId == instanceId) it.copy(runtimeState = transform(it.runtimeState)) else it
            }
            val net = solveCircuitNetlist(st.selectedBoard, nextComps, st.definitions, st.wires, st.pinStates)
            st.copy(components = nextComps, netlist = net)
        }
    }

    fun updateResistorValue(instanceId: String, resistanceOhm: Double) {
        _uiState.update { st ->
            val nextComps = st.components.map {
                if (it.instanceId == instanceId) it.copy(params = it.params.copy(resistanceOhm = resistanceOhm)) else it
            }
            st.copy(components = nextComps, hasUnsaved = true)
        }
    }

    fun addWire(fromRef: String, toRef: String, color: String) {
        _uiState.update { st ->
            val nextWires = st.wires + WireConnection(
                id = "wire_${System.currentTimeMillis().toString(36)}_${st.wires.size}",
                fromRef = fromRef,
                toRef = toRef,
                color = color
            )
            val net = solveCircuitNetlist(st.selectedBoard, st.components, st.definitions, nextWires, st.pinStates)
            st.copy(wires = nextWires, netlist = net, hasUnsaved = true)
        }
    }

    fun removeWire(wireId: String) {
        _uiState.update { st ->
            val nextWires = st.wires.filterNot { it.id == wireId }
            val net = solveCircuitNetlist(st.selectedBoard, st.components, st.definitions, nextWires, st.pinStates)
            st.copy(wires = nextWires, netlist = net, hasUnsaved = true)
        }
    }

    fun clearWires() {
        _uiState.update { st ->
            val net = solveCircuitNetlist(st.selectedBoard, st.components, st.definitions, emptyList(), st.pinStates)
            st.copy(wires = emptyList(), netlist = net, hasUnsaved = true)
        }
    }

    // Hardware Flasher & Bridge Actions
    fun refreshUsbDevices() {
        val app = getApplication<Application>()
        _uiState.update { st ->
            st.copy(
                hardware = st.hardware.copy(
                    usbSupported = usbDriver.isSupported(app),
                    usbDevices = usbDriver.listSupportedDevices(app)
                )
            )
        }
    }

    fun setBridgeUrl(url: String) = _uiState.update { it.copy(hardware = it.hardware.copy(bridgeUrl = url)) }
    fun setBridgePort(port: String) = _uiState.update { it.copy(hardware = it.hardware.copy(bridgePort = port)) }
    fun setUploadBaud(baud: Int) = _uiState.update { it.copy(hardware = it.hardware.copy(uploadBaud = baud)) }
    fun setEspFlashOffset(offset: Int) = _uiState.update { it.copy(hardware = it.hardware.copy(espFlashOffset = offset)) }
    fun setFirmwareSource(src: FirmwareSource) = _uiState.update { it.copy(hardware = it.hardware.copy(firmwareSource = src)) }

    private fun appendHwLog(msg: String) {
        val ts = SimpleDateFormat("HH:mm:ss", Locale.getDefault()).format(Date())
        _uiState.update { st ->
            val nextLogs = (st.hardware.logs + "[$ts] $msg").takeLast(40)
            st.copy(hardware = st.hardware.copy(logs = nextLogs))
        }
    }

    fun readBoardMemoryOtg() {
        viewModelScope.launch {
            val st = _uiState.value
            val board = st.selectedBoard
            val app = getApplication<Application>()
            if (st.usbMonitorConnected) toggleUsbSerialMonitor()

            _uiState.update {
                it.copy(
                    hardware = it.hardware.copy(
                        isBusy = true,
                        memoryReport = null,
                        progress = UploadProgressEvent(UploadPhase.CONNECT, 5, "Menghubungi board OTG untuk bacaan Flash & SRAM...")
                    )
                )
            }
            try {
                val report = FirmwareUploader.readBoardMemoryOtg(
                    driver = usbDriver,
                    context = app,
                    board = board,
                    baudHint = st.hardware.uploadBaud
                ) { ev ->
                    _uiState.update { cur -> cur.copy(hardware = cur.hardware.copy(progress = ev)) }
                    if (ev.phase != UploadPhase.VERIFY || ev.pct % 25 == 0) {
                        appendHwLog(ev.message)
                    }
                }
                appendHwLog("OTG [${report.chipName}] Flash: ${report.flashUsedBytes}/${report.flashTotalBytes} B · SRAM: ${report.sramTotalBytes} B")
                _uiState.update {
                    it.copy(hardware = it.hardware.copy(memoryReport = report))
                }
            } catch (e: Exception) {
                val msg = e.message ?: "Gagal membaca memori board OTG."
                appendHwLog("RALAT OTG: $msg")
                _uiState.update {
                    it.copy(
                        hardware = it.hardware.copy(
                            progress = UploadProgressEvent(UploadPhase.ERROR, 0, msg)
                        )
                    )
                }
            } finally {
                _uiState.update { it.copy(hardware = it.hardware.copy(isBusy = false)) }
            }
        }
    }

    fun runHardwareVerifyOnly() {
        val board = _uiState.value.selectedBoard
        val res = verifyCode()
        val msg = if (res.success) {
            if (_uiState.value.lang == LanguageCode.MS)
                "Verify berjaya untuk ${board.name}: ${res.flashBytes}/${res.flashMaxBytes} B Flash · ${res.sramBytes} B SRAM (${res.warnings.size} amaran)."
            else
                "Verify passed for ${board.name}: ${res.flashBytes}/${res.flashMaxBytes} B Flash · ${res.sramBytes} B SRAM (${res.warnings.size} warnings)."
        } else {
            val first = res.errors.firstOrNull()
            if (first != null) "Ralat baris ${first.line}: ${first.message}" else "Verify kod gagal."
        }
        appendHwLog(msg)
        _uiState.update {
            it.copy(
                hardware = it.hardware.copy(
                    verifySnapshot = res,
                    progress = UploadProgressEvent(if (res.success) UploadPhase.VERIFY else UploadPhase.ERROR, if (res.success) 100 else 0, msg)
                )
            )
        }
    }

    fun loadFirmwareFromUri(uri: Uri) {
        viewModelScope.launch {
            try {
                val app = getApplication<Application>()
                val name = queryFileName(uri) ?: "firmware.hex"
                val bytes = withContext(Dispatchers.IO) {
                    app.contentResolver.openInputStream(uri)?.use { it.readBytes() }
                        ?: throw IllegalStateException("Gagal membaca fail firmware.")
                }
                val lower = name.lowercase()
                if (lower.endsWith(".bin")) {
                    val offset = if ("merged" in lower) 0x0 else _uiState.value.hardware.espFlashOffset
                    val msg = "$name (.bin) sedia untuk flash (${bytes.size} B)."
                    appendHwLog("Fail binari $name dimuatkan (${bytes.size} bait).")
                    _uiState.update {
                        it.copy(
                            hardware = it.hardware.copy(
                                compiledBin = bytes,
                                compiledHex = null,
                                customFileName = name,
                                firmwareSource = FirmwareSource.FILE,
                                espFlashOffset = offset,
                                progress = UploadProgressEvent(UploadPhase.VERIFY, 100, msg)
                            )
                        )
                    }
                } else {
                    val text = String(bytes, Charsets.UTF_8)
                    val parsed = FirmwareUploader.parseIntelHex(text)
                    val msg = "$name sedia untuk dimuat naik (${parsed.totalBytes} B)."
                    appendHwLog("Fail $name dimuatkan (${parsed.totalBytes} bait, ${parsed.pages128.size} halaman).")
                    _uiState.update {
                        it.copy(
                            hardware = it.hardware.copy(
                                compiledHex = text,
                                compiledBin = parsed.flatBinary,
                                customFileName = name,
                                firmwareSource = FirmwareSource.FILE,
                                progress = UploadProgressEvent(UploadPhase.VERIFY, 100, msg)
                            )
                        )
                    }
                }
            } catch (e: Exception) {
                val err = e.message ?: "Fail firmware tidak sah."
                appendHwLog("RALAT: $err")
                _uiState.update {
                    it.copy(hardware = it.hardware.copy(progress = UploadProgressEvent(UploadPhase.ERROR, 0, err)))
                }
            }
        }
    }

    fun runHardwareCompileOnly() {
        viewModelScope.launch {
            val st = _uiState.value
            val board = st.selectedBoard
            _uiState.update { it.copy(hardware = it.hardware.copy(isBusy = true, logs = emptyList())) }
            try {
                val localRes = verifyCode()
                if (!localRes.success) {
                    val first = localRes.errors.firstOrNull()
                    val msg = if (first != null) "Ralat baris ${first.line}: ${first.message}" else "Verify gagal."
                    appendHwLog(msg)
                    _uiState.update {
                        it.copy(hardware = it.hardware.copy(verifySnapshot = localRes, progress = UploadProgressEvent(UploadPhase.ERROR, 0, msg)))
                    }
                    return@launch
                }
                _uiState.update {
                    it.copy(hardware = it.hardware.copy(verifySnapshot = localRes, progress = UploadProgressEvent(UploadPhase.CONNECT, 25, "Mengkompil kod penuh ${board.name} (${board.fqbn}) melalui arduino-cli...")))
                }
                val remote = FirmwareUploader.compileViaArduinoCliBridge(st.hardware.bridgeUrl, board, st.files)
                if (!remote.success) {
                    throw IllegalStateException(remote.stderr ?: remote.stdout ?: "Kompilasi arduino-cli gagal.")
                }
                when {
                    remote.binBase64 != null -> {
                        val binBytes = FirmwareUploader.decodeBase64Bytes(remote.binBase64)
                        appendHwLog("Binari .bin berjaya dikompil (${binBytes.size} B · ${remote.fileName ?: "sketch.ino.bin"}).")
                        _uiState.update {
                            it.copy(
                                hardware = it.hardware.copy(
                                    compiledBin = binBytes,
                                    compiledHex = null,
                                    espFlashOffset = remote.binOffset ?: it.hardware.espFlashOffset,
                                    firmwareSource = FirmwareSource.BRIDGE,
                                    progress = UploadProgressEvent(UploadPhase.DONE, 100, "Kompilasi penuh ${board.name} berjaya! Sedia untuk muat naik USB.")
                                )
                            )
                        }
                    }
                    remote.hex != null -> {
                        val parsed = FirmwareUploader.parseIntelHex(remote.hex)
                        appendHwLog("Binari .hex berjaya dikompil (${parsed.totalBytes} B · ${remote.fileName ?: "sketch.ino.hex"}).")
                        _uiState.update {
                            it.copy(
                                hardware = it.hardware.copy(
                                    compiledHex = remote.hex,
                                    compiledBin = parsed.flatBinary,
                                    firmwareSource = FirmwareSource.BRIDGE,
                                    progress = UploadProgressEvent(UploadPhase.DONE, 100, "Kompilasi penuh ${board.name} berjaya! Sedia untuk muat naik USB.")
                                )
                            )
                        }
                    }
                    else -> throw IllegalStateException("arduino-cli selesai tetapi tiada fail .hex atau .bin ditemui.")
                }
            } catch (e: Exception) {
                val msg = e.message ?: e.toString()
                appendHwLog("RALAT: $msg")
                _uiState.update { it.copy(hardware = it.hardware.copy(progress = UploadProgressEvent(UploadPhase.ERROR, 0, msg))) }
            } finally {
                _uiState.update { it.copy(hardware = it.hardware.copy(isBusy = false)) }
            }
        }
    }

    fun runHardwareUpload(mode: String = "normal") {
        viewModelScope.launch {
            val st = _uiState.value
            val board = st.selectedBoard
            val hw = st.hardware
            val app = getApplication<Application>()
            val isEsp = board.family == "esp32" || board.id == "esp8266"

            if (st.usbMonitorConnected) toggleUsbSerialMonitor()

            _uiState.update { it.copy(hardware = it.hardware.copy(isBusy = true, logs = emptyList())) }
            try {
                val localRes = verifyCode()
                _uiState.update { it.copy(hardware = it.hardware.copy(verifySnapshot = localRes)) }
                if (!localRes.success && mode == "normal") {
                    val first = localRes.errors.firstOrNull()
                    val msg = if (first != null) "Ralat baris ${first.line}: ${first.message}" else "Kompilasi kod gagal."
                    appendHwLog(msg)
                    _uiState.update { it.copy(hardware = it.hardware.copy(progress = UploadProgressEvent(UploadPhase.ERROR, 0, msg))) }
                    return@launch
                }
                appendHwLog("Verify board ${board.name} (${board.fqbn}) lulus — anggaran ${localRes.flashBytes} B Flash.")

                if (mode == "normal" && hw.firmwareSource == FirmwareSource.BRIDGE_DIRECT) {
                    _uiState.update {
                        it.copy(hardware = it.hardware.copy(progress = UploadProgressEvent(UploadPhase.FLASH, 40, "Menjalankan arduino-cli compile --upload -p ${hw.bridgePort} (${board.fqbn})...")))
                    }
                    val remote = FirmwareUploader.uploadViaArduinoCliBridge(hw.bridgeUrl, board, st.files, hw.bridgePort)
                    if (!remote.success) {
                        throw IllegalStateException(remote.stderr ?: remote.stdout ?: "Muat naik arduino-cli gagal.")
                    }
                    appendHwLog(remote.stdout ?: "arduino-cli upload selesai.")
                    _uiState.update {
                        it.copy(hardware = it.hardware.copy(progress = UploadProgressEvent(UploadPhase.DONE, 100, "Muat naik terus arduino-cli ke ${board.name} (${hw.bridgePort}) selesai!")))
                    }
                    return@launch
                }

                if (mode == "esp_probe_only") {
                    FirmwareUploader.probeEspBootloader(usbDriver, app) { ev ->
                        _uiState.update { it.copy(hardware = it.hardware.copy(progress = ev)) }
                        appendHwLog(ev.message)
                    }
                    return@launch
                }

                var targetHex = hw.compiledHex
                var targetBin = hw.compiledBin
                var targetOffset = hw.espFlashOffset

                if (mode == "avr_blink_test") {
                    targetHex = FirmwareUploader.getDiagnosticBlinkHex(board)
                    appendHwLog("Menggunakan firmware diagnostik Blink AVR (.hex) terbina dalam.")
                } else if (hw.firmwareSource == FirmwareSource.BRIDGE) {
                    _uiState.update {
                        it.copy(hardware = it.hardware.copy(progress = UploadProgressEvent(UploadPhase.CONNECT, 15, "Menghubungi arduino-cli di ${hw.bridgeUrl} (${board.fqbn})...")))
                    }
                    appendHwLog("Menghantar ${st.files.size} fail ke arduino-cli (${board.fqbn})...")
                    val remote = FirmwareUploader.compileViaArduinoCliBridge(hw.bridgeUrl, board, st.files)
                    if (!remote.success) {
                        throw IllegalStateException(remote.stderr ?: remote.stdout ?: "Kompilasi arduino-cli gagal.")
                    }
                    if (remote.binBase64 != null) {
                        targetBin = FirmwareUploader.decodeBase64Bytes(remote.binBase64)
                        targetOffset = remote.binOffset ?: targetOffset
                        appendHwLog("arduino-cli menghasilkan ${remote.fileName ?: "firmware.bin"} (${targetBin.size} B).")
                    }
                    if (remote.hex != null) {
                        targetHex = remote.hex
                        appendHwLog("arduino-cli menghasilkan ${remote.fileName ?: "firmware.hex"}.")
                    }
                    _uiState.update {
                        it.copy(hardware = it.hardware.copy(compiledBin = targetBin, compiledHex = targetHex, espFlashOffset = targetOffset))
                    }
                    if (targetHex == null && targetBin == null) {
                        throw IllegalStateException("arduino-cli selesai tetapi tiada output .hex atau .bin dihasilkan.")
                    }
                }

                if (isEsp) {
                    val bin = targetBin ?: throw IllegalStateException("Tiada fail .bin ESP32 dipilih. Muat fail .bin daripada peranti atau jalankan jambatan arduino-cli.")
                    FirmwareUploader.flashEspSlip(usbDriver, app, bin, targetOffset) { ev ->
                        _uiState.update { it.copy(hardware = it.hardware.copy(progress = ev)) }
                        if (ev.phase != UploadPhase.FLASH || ev.pct % 10 == 0 || ev.pct == 100) {
                            appendHwLog(ev.message)
                        }
                    }
                    return@launch
                }

                val hex = targetHex ?: throw IllegalStateException("Tiada fail .hex dipilih. Muat fail .hex atau jalankan jambatan arduino-cli.")
                val parsed = FirmwareUploader.parseIntelHex(hex)
                FirmwareUploader.flashAvrStk500v1(usbDriver, app, parsed, hw.uploadBaud) { ev ->
                    _uiState.update { it.copy(hardware = it.hardware.copy(progress = ev)) }
                    if (ev.phase != UploadPhase.FLASH || ev.pct % 20 == 0 || ev.pct == 100) {
                        appendHwLog(ev.message)
                    }
                }
            } catch (e: Exception) {
                val msg = e.message ?: e.toString()
                appendHwLog("RALAT: $msg")
                _uiState.update { it.copy(hardware = it.hardware.copy(progress = UploadProgressEvent(UploadPhase.ERROR, 0, msg))) }
            } finally {
                _uiState.update { it.copy(hardware = it.hardware.copy(isBusy = false)) }
            }
        }
    }

    fun exportFirmwareToUri(uri: Uri) {
        val st = _uiState.value
        val board = st.selectedBoard
        val hw = st.hardware
        val isEsp = board.family == "esp32" || board.id == "esp8266"
        val isPico = board.fqbn.startsWith("rp2040:")
        viewModelScope.launch(Dispatchers.IO) {
            try {
                val bytes: ByteArray = when {
                    isPico -> {
                        val flat = hw.compiledBin ?: FirmwareUploader.parseIntelHex(hw.compiledHex ?: FirmwareUploader.getDiagnosticBlinkHex(board)).flatBinary
                        FirmwareUploader.buildRp2040Uf2(flat)
                    }
                    isEsp && hw.compiledBin != null -> hw.compiledBin
                    else -> (hw.compiledHex ?: FirmwareUploader.getDiagnosticBlinkHex(board)).toByteArray(Charsets.UTF_8)
                }
                getApplication<Application>().contentResolver.openOutputStream(uri)?.use { out ->
                    out.write(bytes)
                }
                appendHwLog("Fail firmware dieksport ke storan (${bytes.size} B).")
            } catch (e: Exception) {
                appendHwLog("Gagal eksport firmware: ${e.message}")
            }
        }
    }

    private fun queryFileName(uri: Uri): String? {
        val cr = getApplication<Application>().contentResolver
        cr.query(uri, null, null, null, null)?.use { cursor ->
            val idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
            if (idx >= 0 && cursor.moveToFirst()) return cursor.getString(idx)
        }
        return uri.lastPathSegment
    }

    override fun onCleared() {
        buzzerEngine.stop()
        usbMonitorJob?.cancel()
        usbDriver.close()
        super.onCleared()
    }
}
