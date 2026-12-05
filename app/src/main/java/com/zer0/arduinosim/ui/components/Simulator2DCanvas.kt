package com.zer0.arduinosim.ui.components

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.detectTransformGestures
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
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Android
import androidx.compose.material.icons.filled.CenterFocusStrong
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material.icons.filled.ContentCut
import androidx.compose.material.icons.filled.ContentPaste
import androidx.compose.material.icons.filled.ControlPointDuplicate
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.DeleteSweep
import androidx.compose.material.icons.filled.Folder
import androidx.compose.material.icons.filled.FolderOpen
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.RestartAlt
import androidx.compose.material.icons.filled.RotateRight
import androidx.compose.material.icons.filled.SkipNext
import androidx.compose.material.icons.filled.Stop
import androidx.compose.material.icons.filled.ViewInAr
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material.icons.filled.Widgets
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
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
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.zer0.arduinosim.model.BoardDefinition
import com.zer0.arduinosim.model.ComponentDefinition
import com.zer0.arduinosim.model.ComponentRuntimeState
import com.zer0.arduinosim.model.LanguageCode
import com.zer0.arduinosim.model.PlacedComponent
import com.zer0.arduinosim.model.SaveLocation
import com.zer0.arduinosim.model.SimViewMode
import com.zer0.arduinosim.model.TranslationDictionary
import com.zer0.arduinosim.model.WireConnection
import com.zer0.arduinosim.sim.BoardPinElectricalState
import com.zer0.arduinosim.sim.BreadboardLayout
import com.zer0.arduinosim.sim.NetlistResult
import com.zer0.arduinosim.ui.theme.LocalIdeColors
import com.zer0.arduinosim.ui.theme.MonoFamily
import java.util.Locale
import kotlin.math.abs
import kotlin.math.hypot
import kotlin.math.min
import kotlin.math.roundToInt

private val WIRE_PALETTE = listOf(
    "#EF4444", "#1E293B", "#3B82F6", "#22C55E",
    "#EAB308", "#A855F7", "#F97316"
)

private val IR_REMOTE_KEYS = listOf(
    "POWER" to "FFA25D",
    "VOL+" to "FF629D",
    "FUNC" to "FFE21D",
    "1" to "FF30CF",
    "2" to "FF18E7",
    "3" to "FF7A85",
    "4" to "FF10EF",
    "5" to "FF38C7",
    "6" to "FF5AA5"
)

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun Simulator2DCanvas(
    board: BoardDefinition,
    definitions: List<ComponentDefinition>,
    components: List<PlacedComponent>,
    wires: List<WireConnection>,
    clipboardComponent: PlacedComponent?,
    currentSaveLocation: SaveLocation,
    pinStates: Map<String, BoardPinElectricalState>,
    netlist: NetlistResult,
    simRunning: Boolean,
    simPaused: Boolean,
    simSpeed: Float,
    simTimeMs: Double,
    lang: LanguageCode,
    t: TranslationDictionary,
    onSwitchTo3D: () -> Unit,
    onRunOrPause: () -> Unit,
    onStop: () -> Unit,
    onStep: () -> Unit,
    onReset: () -> Unit,
    onSetSpeed: (Float) -> Unit,
    onAddComponent: (String) -> Unit,
    onMoveComponent: (String, Float, Float) -> Unit,
    onSnapComponent: (String) -> Unit,
    onRotateComponent: (String) -> Unit,
    onRemoveComponent: (String) -> Unit,
    onCopyComponent: (String) -> Unit,
    onCutComponent: (String) -> Unit,
    onPasteComponent: () -> String?,
    onDuplicateComponent: (String) -> String?,
    onDuplicateSimulator: () -> Unit,
    onDeleteSimulator: () -> Unit,
    onSaveToApk: () -> Unit,
    onSaveToStorageFolder: () -> Unit,
    onOpenMainMenu: () -> Unit,
    onUpdateRuntime: (String, (ComponentRuntimeState) -> ComponentRuntimeState) -> Unit,
    onUpdateResistor: (String, Double) -> Unit,
    onAddWire: (String, String, String) -> Unit,
    onRemoveWire: (String) -> Unit,
    onClearWires: () -> Unit,
    modifier: Modifier = Modifier
) {
    val ideColors = LocalIdeColors.current
    var zoom by remember { mutableFloatStateOf(1f) }
    var panOffset by remember { mutableStateOf(Offset.Zero) }
    var wireColor by remember { mutableStateOf(WIRE_PALETTE.first()) }
    var wiringStartRef by remember { mutableStateOf<String?>(null) }
    var wiringStartLabel by remember { mutableStateOf("") }
    var selectedCompId by remember { mutableStateOf<String?>(null) }
    var showWidgetMenu by remember(selectedCompId) { mutableStateOf(false) }
    var selectedWireId by remember { mutableStateOf<String?>(null) }
    var probeText by remember { mutableStateOf<String?>(null) }
    var showPalette by remember { mutableStateOf(false) }
    var paletteSearch by remember { mutableStateOf("") }
    var paletteCategory by remember { mutableStateOf("all") }

    val boardPins = remember(board) { BreadboardLayout.getBoardPins(board) }

    fun resolveRefPos(ref: String): Offset? {
        return when {
            ref.startsWith("board:") -> {
                val pin = boardPins.find { it.ref == ref } ?: return null
                Offset(pin.x, pin.y)
            }
            ref.startsWith("bb:") -> {
                val hole = BreadboardLayout.getHoleByRef(ref) ?: return null
                Offset(hole.x, hole.y)
            }
            else -> {
                val parts = ref.split(":", limit = 2)
                if (parts.size != 2) return null
                val comp = components.find { it.instanceId == parts[0] } ?: return null
                val def = definitions.find { it.id == comp.defId } ?: return null
                val (px, py) = BreadboardLayout.getRotatedComponentPinPos(comp, def, parts[1])
                Offset(px, py)
            }
        }
    }

    fun handlePinTap(ref: String, label: String) {
        val netId = netlist.refToNetId[ref]
        val node = netId?.let { netlist.nets[it] }
        if (node != null) {
            val vStr = node.voltage?.let { String.format(Locale.US, "%.2fV", it) } ?: "Floating"
            probeText = "$label · $netId · $vStr"
        } else {
            probeText = label
        }

        val start = wiringStartRef
        if (start == null) {
            wiringStartRef = ref
            wiringStartLabel = label
        } else if (start == ref) {
            wiringStartRef = null
        } else {
            onAddWire(start, ref, wireColor)
            wiringStartRef = null
        }
    }

    val selectedComp = components.find { it.instanceId == selectedCompId }
    val selectedDef = selectedComp?.let { c -> definitions.find { it.id == c.defId } }

    Column(modifier = modifier.fillMaxSize().background(ideColors.canvasBench)) {
        // Top Breadboard Controls + Pinned Top-Right Three-Dots Menu
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(ideColors.headerSurface)
                .padding(start = 8.dp, end = 4.dp, top = 5.dp, bottom = 5.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Row(
                modifier = Modifier
                    .weight(1f)
                    .horizontalScroll(rememberScrollState()),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                OutlinedButton(
                    onClick = { showPalette = !showPalette },
                    modifier = Modifier.testTag("sim2d_palette_button")
                ) {
                    Icon(Icons.Filled.Add, contentDescription = t.addComponent, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(4.dp))
                    Text(t.addComponent, fontSize = 12.sp)
                }

                // Wire Colors
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.dp)
                ) {
                    WIRE_PALETTE.forEach { hex ->
                        val c = parseHexColor(hex)
                        val active = wireColor == hex
                        Box(
                            modifier = Modifier
                                .size(22.dp)
                                .clip(CircleShape)
                                .background(c)
                                .border(if (active) 2.5.dp else 1.dp, if (active) Color.White else Color.Gray, CircleShape)
                                .clickable { wireColor = hex }
                        )
                    }
                }

                IconButton(
                    onClick = {
                        zoom = 1f
                        panOffset = Offset.Zero
                    },
                    modifier = Modifier.minimumInteractiveComponentSize().testTag("sim2d_fit_view_button")
                ) {
                    Icon(Icons.Filled.CenterFocusStrong, contentDescription = t.fitView, modifier = Modifier.size(18.dp))
                }

                if (wires.isNotEmpty()) {
                    IconButton(
                        onClick = onClearWires,
                        modifier = Modifier.minimumInteractiveComponentSize().testTag("sim2d_clear_wires_button")
                    ) {
                        Icon(Icons.Filled.DeleteSweep, contentDescription = t.clearWires, modifier = Modifier.size(18.dp), tint = ideColors.danger)
                    }
                }

                OutlinedButton(
                    onClick = onSwitchTo3D,
                    modifier = Modifier.testTag("sim_switch_3d_button")
                ) {
                    Icon(Icons.Filled.ViewInAr, contentDescription = "3D", modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(4.dp))
                    Text("3D", fontSize = 12.sp, fontFamily = MonoFamily)
                }
            }

            SimulatorMoreMenuButton(
                lang = lang,
                currentSaveLocation = currentSaveLocation,
                onSaveToApk = onSaveToApk,
                onSaveToStorageFolder = onSaveToStorageFolder,
                onDuplicateSimulator = onDuplicateSimulator,
                onDeleteSimulator = onDeleteSimulator,
                onOpenMainMenu = onOpenMainMenu
            )
        }

        // Banners: Short Circuit / Active Wiring / Probe
        if (netlist.shortCircuitDetected) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(ideColors.danger.copy(alpha = 0.2f))
                    .padding(horizontal = 10.dp, vertical = 5.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                Icon(Icons.Filled.Warning, contentDescription = null, tint = ideColors.danger, modifier = Modifier.size(16.dp))
                Text(t.shortCircuitWarning, color = ideColors.danger, fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold)
            }
        }

        if (wiringStartRef != null) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.7f))
                    .padding(horizontal = 10.dp, vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Text("${t.wiringActive} $wiringStartLabel", fontSize = 11.5.sp, color = MaterialTheme.colorScheme.onPrimaryContainer)
                TextButton(onClick = { wiringStartRef = null }) {
                    Text(t.cancelWire, fontSize = 11.5.sp)
                }
            }
        } else if (probeText != null) {
            Text(
                text = probeText!!,
                fontFamily = MonoFamily,
                fontSize = 11.sp,
                color = MaterialTheme.colorScheme.primary,
                modifier = Modifier.padding(horizontal = 10.dp, vertical = 2.dp)
            )
        }

        // Breadboard Interactive Viewport
        Box(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
        ) {
            var canvasSize by remember { mutableStateOf(androidx.compose.ui.unit.IntSize.Zero) }
            var draggingCompId by remember { mutableStateOf<String?>(null) }

            val baseScale = remember(canvasSize) {
                if (canvasSize.width == 0 || canvasSize.height == 0) 1f
                else min(canvasSize.width / 820f, canvasSize.height / 640f).coerceAtLeast(0.45f)
            }
            val effectiveScale = baseScale * zoom

            fun screenToWorld(pos: Offset): Offset {
                val cx = canvasSize.width / 2f + panOffset.x
                val cy = canvasSize.height / 2f + panOffset.y
                return Offset(
                    (pos.x - cx) / effectiveScale + 410f,
                    (pos.y - cy) / effectiveScale + 360f
                )
            }

            Canvas(
                modifier = Modifier
                    .fillMaxSize()
                    .pointerInput(zoom, panOffset, baseScale) {
                        detectTransformGestures { _, pan, gestureZoom, _ ->
                            if (draggingCompId == null) {
                                zoom = (zoom * gestureZoom).coerceIn(0.6f, 2.8f)
                                panOffset += pan
                            }
                        }
                    }
                    .pointerInput(components, definitions, wires, boardPins, wiringStartRef, effectiveScale, panOffset) {
                        detectTapGestures { tap ->
                            canvasSize = size
                            val world = screenToWorld(tap)

                            // 1. Check Board Pins (hit radius 12f)
                            val hitBoardPin = boardPins.minByOrNull { hypot(it.x - world.x, it.y - world.y) }
                                ?.takeIf { hypot(it.x - world.x, it.y - world.y) <= 13f }
                            if (hitBoardPin != null) {
                                handlePinTap(hitBoardPin.ref, "${board.name} · ${hitBoardPin.pinName}")
                                return@detectTapGestures
                            }

                            // 2. Check Component Pins (tight pad hit radius when wiring, otherwise allow selecting component cleanly)
                            val pinHitRadius = if (wiringStartRef != null) 12f else 7.5f
                            for (c in components.reversed()) {
                                val def = definitions.find { it.id == c.defId } ?: continue
                                for (p in def.pins) {
                                    val (px, py) = BreadboardLayout.getRotatedComponentPinPos(c, def, p.name)
                                    if (hypot(px - world.x, py - world.y) <= pinHitRadius) {
                                        handlePinTap("${c.instanceId}:${p.name}", "${def.name}:${p.name}")
                                        return@detectTapGestures
                                    }
                                }
                            }

                            // 3. Check Component Body & Attached Legs Tap
                            val hitComp = components.reversed().firstOrNull { c ->
                                val def = definitions.find { it.id == c.defId } ?: return@firstOrNull false
                                isPointInsideComponentOrLegs(world, c, def)
                            }
                            if (hitComp != null) {
                                if (selectedCompId != hitComp.instanceId) {
                                    showWidgetMenu = false
                                }
                                selectedCompId = hitComp.instanceId
                                selectedWireId = null
                                val def = definitions.find { it.id == hitComp.defId }
                                if (def?.model == "toggleswitch") {
                                    onUpdateRuntime(hitComp.instanceId) { it.copy(toggled = !it.toggled) }
                                } else if (def?.model == "pushbutton") {
                                    onUpdateRuntime(hitComp.instanceId) { it.copy(pressed = !it.pressed) }
                                } else if (def?.model == "rfid_rc522") {
                                    onUpdateRuntime(hitComp.instanceId) { it.copy(rfidPresent = !it.rfidPresent) }
                                }
                                return@detectTapGestures
                            }

                            // 4. Check Breadboard Hole
                            val hitHole = BreadboardLayout.findNearestBreadboardHole(world.x, world.y, 10f)
                            if (hitHole != null) {
                                handlePinTap(hitHole.ref, hitHole.ref.removePrefix("bb:"))
                                return@detectTapGestures
                            }

                            // 5. Check Wire Midpoint Proximity
                            val hitWire = wires.firstOrNull { w ->
                                val a = resolveRefPos(w.fromRef) ?: return@firstOrNull false
                                val b = resolveRefPos(w.toRef) ?: return@firstOrNull false
                                val mid = Offset((a.x + b.x) / 2f, minOf(a.y, b.y) - 22f)
                                hypot(mid.x - world.x, mid.y - world.y) <= 16f ||
                                    hypot((a.x + b.x) / 2f - world.x, (a.y + b.y) / 2f - world.y) <= 14f
                            }
                            if (hitWire != null) {
                                selectedWireId = hitWire.id
                                selectedCompId = null
                                return@detectTapGestures
                            }

                            selectedCompId = null
                            selectedWireId = null
                        }
                    }
                    .pointerInput(components, definitions, effectiveScale, panOffset) {
                        detectDragGestures(
                            onDragStart = { start ->
                                canvasSize = size
                                val w = screenToWorld(start)
                                val target = components.reversed().firstOrNull { c ->
                                    val def = definitions.find { it.id == c.defId } ?: return@firstOrNull false
                                    isPointInsideComponentOrLegs(w, c, def)
                                }
                                draggingCompId = target?.instanceId
                                if (target != null) {
                                    if (selectedCompId != target.instanceId) showWidgetMenu = false
                                    selectedCompId = target.instanceId
                                }
                            },
                            onDrag = { change, dragAmount ->
                                val id = draggingCompId
                                if (id != null) {
                                    change.consume()
                                    val c = components.find { it.instanceId == id } ?: return@detectDragGestures
                                    onMoveComponent(
                                        id,
                                        c.x + dragAmount.x / effectiveScale,
                                        c.y + dragAmount.y / effectiveScale
                                    )
                                } else {
                                    panOffset += dragAmount
                                }
                            },
                            onDragEnd = {
                                draggingCompId?.let { onSnapComponent(it) }
                                draggingCompId = null
                            },
                            onDragCancel = { draggingCompId = null }
                        )
                    }
                    .testTag("simulator_2d_canvas")
            ) {
                canvasSize = androidx.compose.ui.unit.IntSize(size.width.roundToInt(), size.height.roundToInt())
                val cx = size.width / 2f + panOffset.x
                val cy = size.height / 2f + panOffset.y

                withTransform({
                    translate(left = cx, top = cy)
                    scale(scaleX = effectiveScale, scaleY = effectiveScale, pivot = Offset.Zero)
                    translate(left = -410f, top = -360f)
                }) {
                    drawBreadboardSurface(wiringStartRef, netlist, ideColors.isDark)
                    drawMcuBoard(board, pinStates, wiringStartRef)

                    // Placed Components
                    for (comp in components) {
                        val def = definitions.find { it.id == comp.defId } ?: continue
                        drawPlacedComponent(
                            comp = comp,
                            def = def,
                            isSelected = comp.instanceId == selectedCompId,
                            selectedWireStart = wiringStartRef
                        )
                    }

                    // Bezier Wires
                    for (wire in wires) {
                        val p1 = resolveRefPos(wire.fromRef) ?: continue
                        val p2 = resolveRefPos(wire.toRef) ?: continue
                        val sel = wire.id == selectedWireId
                        val lift = 28f + abs(p1.x - p2.x) * 0.14f
                        val ctrl1 = Offset(p1.x, p1.y - lift)
                        val ctrl2 = Offset(p2.x, p2.y - lift)
                        val path = Path().apply {
                            moveTo(p1.x, p1.y)
                            cubicTo(ctrl1.x, ctrl1.y, ctrl2.x, ctrl2.y, p2.x, p2.y)
                        }
                        if (sel) {
                            drawPath(path, Color.White, style = Stroke(width = 6.5f, cap = StrokeCap.Round))
                        }
                        drawPath(
                            path = path,
                            color = parseHexColor(wire.color, Color(0xFFEF4444)),
                            style = Stroke(width = 3.6f, cap = StrokeCap.Round)
                        )
                        drawCircle(Color.Black, 3.2f, p1)
                        drawCircle(Color.Black, 3.2f, p2)
                    }
                }
            }

            // Selected Component Widget Handle & Gated Widget Menu
            if (selectedComp != null && selectedDef != null) {
                Column(
                    modifier = Modifier
                        .align(Alignment.TopStart)
                        .padding(8.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    // Widget Pill Handle: menu ONLY opens when user taps the "Menu" button after selecting the component!
                    Surface(
                        shape = RoundedCornerShape(14.dp),
                        color = ideColors.panelSurface.copy(alpha = 0.96f),
                        tonalElevation = 6.dp,
                        shadowElevation = 4.dp,
                        modifier = Modifier.border(1.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.45f), RoundedCornerShape(14.dp))
                    ) {
                        Row(
                            modifier = Modifier.padding(start = 10.dp, end = 6.dp, top = 4.dp, bottom = 4.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            Text(
                                text = if (lang == LanguageCode.MS) selectedDef.nameMs else selectedDef.name,
                                fontSize = 11.5.sp,
                                fontWeight = FontWeight.SemiBold,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.width(120.dp)
                            )
                            Button(
                                onClick = { showWidgetMenu = !showWidgetMenu },
                                modifier = Modifier
                                    .minimumInteractiveComponentSize()
                                    .testTag("component_widget_menu_button"),
                                shape = RoundedCornerShape(10.dp)
                            ) {
                                Icon(Icons.Filled.Widgets, contentDescription = "Menu Widget", modifier = Modifier.size(15.dp))
                                Spacer(Modifier.width(4.dp))
                                Text("Menu", fontSize = 11.5.sp)
                            }
                        }
                    }

                    androidx.compose.animation.AnimatedVisibility(visible = showWidgetMenu) {
                        Surface(
                            shape = RoundedCornerShape(14.dp),
                            color = ideColors.panelSurface.copy(alpha = 0.98f),
                            tonalElevation = 8.dp,
                            shadowElevation = 6.dp,
                            modifier = Modifier
                                .border(1.dp, ideColors.borderSubtle, RoundedCornerShape(14.dp))
                                .testTag("component_widget_menu_panel")
                        ) {
                            FlowRow(
                                modifier = Modifier.padding(8.dp),
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                                verticalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                OutlinedButton(
                                    onClick = {
                                        onCopyComponent(selectedComp.instanceId)
                                        showWidgetMenu = false
                                    },
                                    modifier = Modifier.minimumInteractiveComponentSize().testTag("widget_copy_button")
                                ) {
                                    Icon(Icons.Filled.ContentCopy, contentDescription = "Copy", modifier = Modifier.size(15.dp))
                                    Spacer(Modifier.width(4.dp))
                                    Text(if (lang == LanguageCode.MS) "Copy" else "Copy", fontSize = 11.5.sp)
                                }
                                OutlinedButton(
                                    onClick = {
                                        val cutId = selectedComp.instanceId
                                        showWidgetMenu = false
                                        selectedCompId = null
                                        onCutComponent(cutId)
                                    },
                                    modifier = Modifier.minimumInteractiveComponentSize().testTag("widget_cut_button")
                                ) {
                                    Icon(Icons.Filled.ContentCut, contentDescription = "Cut", modifier = Modifier.size(15.dp))
                                    Spacer(Modifier.width(4.dp))
                                    Text("Cut", fontSize = 11.5.sp)
                                }
                                OutlinedButton(
                                    onClick = {
                                        val pastedId = onPasteComponent()
                                        if (pastedId != null) selectedCompId = pastedId
                                        showWidgetMenu = false
                                    },
                                    enabled = clipboardComponent != null,
                                    modifier = Modifier.minimumInteractiveComponentSize().testTag("widget_paste_button")
                                ) {
                                    Icon(Icons.Filled.ContentPaste, contentDescription = "Paste", modifier = Modifier.size(15.dp))
                                    Spacer(Modifier.width(4.dp))
                                    Text("Paste", fontSize = 11.5.sp)
                                }
                                OutlinedButton(
                                    onClick = {
                                        val dupId = onDuplicateComponent(selectedComp.instanceId)
                                        if (dupId != null) selectedCompId = dupId
                                        showWidgetMenu = false
                                    },
                                    modifier = Modifier.minimumInteractiveComponentSize().testTag("widget_duplicate_button")
                                ) {
                                    Icon(Icons.Filled.ControlPointDuplicate, contentDescription = "Duplicate", modifier = Modifier.size(15.dp))
                                    Spacer(Modifier.width(4.dp))
                                    Text("Duplicate", fontSize = 11.5.sp)
                                }
                                OutlinedButton(
                                    onClick = { onRotateComponent(selectedComp.instanceId) },
                                    modifier = Modifier.minimumInteractiveComponentSize().testTag("widget_rotate_button")
                                ) {
                                    Icon(Icons.Filled.RotateRight, contentDescription = t.rotateComponent, modifier = Modifier.size(15.dp))
                                    Spacer(Modifier.width(4.dp))
                                    Text(if (lang == LanguageCode.MS) "Putar" else "Rotate", fontSize = 11.5.sp)
                                }
                                Button(
                                    onClick = {
                                        val remId = selectedComp.instanceId
                                        showWidgetMenu = false
                                        selectedCompId = null
                                        onRemoveComponent(remId)
                                    },
                                    colors = ButtonDefaults.buttonColors(containerColor = ideColors.danger),
                                    modifier = Modifier.minimumInteractiveComponentSize().testTag("widget_delete_button")
                                ) {
                                    Icon(Icons.Filled.Delete, contentDescription = t.removeComponent, modifier = Modifier.size(15.dp))
                                    Spacer(Modifier.width(4.dp))
                                    Text(if (lang == LanguageCode.MS) "Padam" else "Delete", fontSize = 11.5.sp)
                                }
                            }
                        }
                    }
                }
            } else if (clipboardComponent != null) {
                // Quick Paste pill when clipboard holds a copied/cut component
                Surface(
                    modifier = Modifier
                        .align(Alignment.TopStart)
                        .padding(8.dp),
                    shape = RoundedCornerShape(12.dp),
                    color = ideColors.panelSurface.copy(alpha = 0.95f),
                    tonalElevation = 5.dp
                ) {
                    OutlinedButton(
                        onClick = {
                            val pastedId = onPasteComponent()
                            if (pastedId != null) selectedCompId = pastedId
                        },
                        modifier = Modifier.padding(horizontal = 4.dp).testTag("component_paste_only_pill")
                    ) {
                        Icon(Icons.Filled.ContentPaste, contentDescription = "Paste", modifier = Modifier.size(15.dp))
                        Spacer(Modifier.width(5.dp))
                        Text(if (lang == LanguageCode.MS) "Paste Komponen" else "Paste Component", fontSize = 11.5.sp)
                    }
                }
            }

            // Selected Wire Quick Delete Bar
            if (selectedWireId != null) {
                Surface(
                    modifier = Modifier
                        .align(Alignment.TopEnd)
                        .padding(10.dp),
                    shape = RoundedCornerShape(10.dp),
                    tonalElevation = 4.dp
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Text("Wire", fontSize = 12.sp, fontFamily = MonoFamily)
                        Button(
                            onClick = {
                                onRemoveWire(selectedWireId!!)
                                selectedWireId = null
                            },
                            colors = ButtonDefaults.buttonColors(containerColor = ideColors.danger),
                            modifier = Modifier.testTag("sim2d_delete_wire_button")
                        ) {
                            Icon(Icons.Filled.Delete, contentDescription = t.deleteWire, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(4.dp))
                            Text(t.deleteWire, fontSize = 12.sp)
                        }
                    }
                }
            }

            // Component Palette Overlay Drawer
            Box(modifier = Modifier.align(Alignment.BottomCenter)) {
                androidx.compose.animation.AnimatedVisibility(visible = showPalette) {
                Surface(
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(max = 280.dp),
                    color = ideColors.panelSurface,
                    tonalElevation = 6.dp,
                    shape = RoundedCornerShape(topStart = 16.dp, topEnd = 16.dp)
                ) {
                    Column(modifier = Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Text(t.paletteTitle, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
                            IconButton(onClick = { showPalette = false }) {
                                Icon(Icons.Filled.Close, contentDescription = t.close)
                            }
                        }

                        OutlinedTextField(
                            value = paletteSearch,
                            onValueChange = { paletteSearch = it },
                            placeholder = { Text("LED, Servo, LCD, DHT11...", fontSize = 12.sp) },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth()
                        )

                        val categories = listOf("all", "output", "input", "sensor", "display", "actuator", "passive", "power", "comm")
                        Row(
                            modifier = Modifier.horizontalScroll(rememberScrollState()),
                            horizontalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            categories.forEach { cat ->
                                FilterChip(
                                    selected = paletteCategory == cat,
                                    onClick = { paletteCategory = cat },
                                    label = { Text(cat.uppercase(), fontSize = 10.5.sp) }
                                )
                            }
                        }

                        val filteredDefs = remember(definitions, paletteSearch, paletteCategory) {
                            definitions.filter { d ->
                                (paletteCategory == "all" || d.category == paletteCategory) &&
                                    (paletteSearch.isBlank() ||
                                        d.name.contains(paletteSearch, ignoreCase = true) ||
                                        d.nameMs.contains(paletteSearch, ignoreCase = true))
                            }
                        }

                        LazyColumn(
                            modifier = Modifier.fillMaxWidth(),
                            verticalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            items(filteredDefs, key = { it.id }) { def ->
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clip(RoundedCornerShape(8.dp))
                                        .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.55f))
                                        .clickable {
                                            onAddComponent(def.id)
                                            showPalette = false
                                        }
                                        .padding(horizontal = 10.dp, vertical = 8.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.SpaceBetween
                                ) {
                                    Column(Modifier.weight(1f)) {
                                        Text(
                                            text = if (lang == LanguageCode.MS) def.nameMs else def.name,
                                            fontSize = 13.sp,
                                            fontWeight = FontWeight.SemiBold,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis
                                        )
                                        Text(
                                            text = "${def.category} · ${def.pins.size} pin",
                                            fontSize = 11.sp,
                                            fontFamily = MonoFamily,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                    }
                                    Icon(Icons.Filled.Add, contentDescription = t.addComponent, tint = MaterialTheme.colorScheme.primary)
                                }
                            }
                        }
                    }
                }
            }
            }
        }

        // Component Inspector Drawer (when a component is selected)
        if (selectedComp != null && selectedDef != null) {
            Surface(
                modifier = Modifier.fillMaxWidth(),
                color = ideColors.panelSurface,
                tonalElevation = 4.dp
            ) {
                Column(
                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Column(Modifier.weight(1f)) {
                            Text(
                                text = if (lang == LanguageCode.MS) selectedDef.nameMs else selectedDef.name,
                                style = MaterialTheme.typography.labelLarge,
                                fontWeight = FontWeight.Bold
                            )
                            Text(
                                text = "${t.currentLabel}: ${String.format(Locale.US, "%.1f", selectedComp.runtimeState.currentMa)} mA",
                                fontFamily = MonoFamily,
                                fontSize = 11.sp,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                            IconButton(
                                onClick = { onRotateComponent(selectedComp.instanceId) },
                                modifier = Modifier.minimumInteractiveComponentSize().testTag("inspector_rotate_button")
                            ) {
                                Icon(Icons.Filled.RotateRight, contentDescription = t.rotateComponent)
                            }
                            IconButton(
                                onClick = {
                                    onRemoveComponent(selectedComp.instanceId)
                                    selectedCompId = null
                                },
                                modifier = Modifier.minimumInteractiveComponentSize().testTag("inspector_delete_button")
                            ) {
                                Icon(Icons.Filled.Delete, contentDescription = t.removeComponent, tint = ideColors.danger)
                            }
                            IconButton(onClick = { selectedCompId = null }) {
                                Icon(Icons.Filled.Close, contentDescription = t.close)
                            }
                        }
                    }

                    val rt = selectedComp.runtimeState
                    when (selectedDef.model) {
                        "potentiometer" -> {
                            Text("${t.potentiometerPct}: ${rt.knobPct.roundToInt()}%", fontSize = 12.sp)
                            Slider(
                                value = rt.knobPct.toFloat(),
                                onValueChange = { v -> onUpdateRuntime(selectedComp.instanceId) { it.copy(knobPct = v.toDouble()) } },
                                valueRange = 0f..100f
                            )
                        }
                        "ldr" -> {
                            Text("${t.lightLux}: ${rt.lightPct.roundToInt()}%", fontSize = 12.sp)
                            Slider(
                                value = rt.lightPct.toFloat(),
                                onValueChange = { v -> onUpdateRuntime(selectedComp.instanceId) { it.copy(lightPct = v.toDouble()) } },
                                valueRange = 0f..100f
                            )
                        }
                        "ultrasonic" -> {
                            Text("${t.distanceCm}: ${rt.distanceCm.roundToInt()} cm", fontSize = 12.sp)
                            Slider(
                                value = rt.distanceCm.toFloat(),
                                onValueChange = { v -> onUpdateRuntime(selectedComp.instanceId) { it.copy(distanceCm = v.toDouble()) } },
                                valueRange = 2f..400f
                            )
                        }
                        "dht11" -> {
                            Text("${t.temperatureC}: ${rt.temperatureC.roundToInt()}°C · ${t.humidityPct}: ${rt.humidityPct.roundToInt()}%", fontSize = 12.sp)
                            Slider(
                                value = rt.temperatureC.toFloat(),
                                onValueChange = { v -> onUpdateRuntime(selectedComp.instanceId) { it.copy(temperatureC = v.toDouble()) } },
                                valueRange = 0f..50f
                            )
                            Slider(
                                value = rt.humidityPct.toFloat(),
                                onValueChange = { v -> onUpdateRuntime(selectedComp.instanceId) { it.copy(humidityPct = v.toDouble()) } },
                                valueRange = 10f..95f
                            )
                        }
                        "pushbutton" -> {
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                Text(t.pressButton, fontSize = 12.sp)
                                Switch(
                                    checked = rt.pressed,
                                    onCheckedChange = { p -> onUpdateRuntime(selectedComp.instanceId) { it.copy(pressed = p) } }
                                )
                            }
                        }
                        "toggleswitch" -> {
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                Text(t.toggleSwitch, fontSize = 12.sp)
                                Switch(
                                    checked = rt.toggled,
                                    onCheckedChange = { tg -> onUpdateRuntime(selectedComp.instanceId) { it.copy(toggled = tg) } }
                                )
                            }
                        }
                        "pir" -> {
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                Text(t.triggerPir, fontSize = 12.sp)
                                Switch(
                                    checked = rt.motionDetected,
                                    onCheckedChange = { m -> onUpdateRuntime(selectedComp.instanceId) { it.copy(motionDetected = m) } }
                                )
                            }
                        }
                        "rfid_rc522" -> {
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                Text("${t.tapRfid} (${rt.rfidUid})", fontSize = 12.sp)
                                Switch(
                                    checked = rt.rfidPresent,
                                    onCheckedChange = { p -> onUpdateRuntime(selectedComp.instanceId) { it.copy(rfidPresent = p) } }
                                )
                            }
                        }
                        "resistor" -> {
                            FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                listOf(220.0, 330.0, 1000.0, 4700.0, 10000.0).forEach { ohm ->
                                    val label = if (ohm >= 1000) "${(ohm / 1000).roundToInt()}kΩ" else "${ohm.roundToInt()}Ω"
                                    FilterChip(
                                        selected = (selectedComp.params.resistanceOhm ?: 220.0) == ohm,
                                        onClick = { onUpdateResistor(selectedComp.instanceId, ohm) },
                                        label = { Text(label, fontSize = 11.sp, fontFamily = MonoFamily) }
                                    )
                                }
                            }
                        }
                        "ir_receiver" -> {
                            FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                IR_REMOTE_KEYS.forEach { (label, hex) ->
                                    FilterChip(
                                        selected = rt.irCode == hex,
                                        onClick = { onUpdateRuntime(selectedComp.instanceId) { it.copy(irCode = hex) } },
                                        label = { Text(label, fontSize = 11.sp, fontFamily = MonoFamily) }
                                    )
                                }
                            }
                        }
                        "keypad_4x4" -> {
                            val keys = listOf("1", "2", "3", "A", "4", "5", "6", "B", "7", "8", "9", "C", "*", "0", "#", "D")
                            FlowRow(horizontalArrangement = Arrangement.spacedBy(4.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                keys.forEach { k ->
                                    FilterChip(
                                        selected = rt.activeKey == k,
                                        onClick = {
                                            val next = if (rt.activeKey == k) null else k
                                            onUpdateRuntime(selectedComp.instanceId) { it.copy(activeKey = next) }
                                        },
                                        label = { Text(k, fontSize = 11.sp, fontFamily = MonoFamily) }
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }

        // Simulation Transport Bar
        SimulationTransportBar(
            simRunning = simRunning,
            simPaused = simPaused,
            simSpeed = simSpeed,
            simTimeMs = simTimeMs,
            t = t,
            onRunOrPause = onRunOrPause,
            onStop = onStop,
            onStep = onStep,
            onReset = onReset,
            onSetSpeed = onSetSpeed
        )
    }
}

@Composable
fun SimulationTransportBar(
    simRunning: Boolean,
    simPaused: Boolean,
    simSpeed: Float,
    simTimeMs: Double,
    t: TranslationDictionary,
    onRunOrPause: () -> Unit,
    onStop: () -> Unit,
    onStep: () -> Unit,
    onReset: () -> Unit,
    onSetSpeed: (Float) -> Unit
) {
    val ideColors = LocalIdeColors.current
    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .navigationBarsPadding(),
        color = ideColors.headerSurface,
        tonalElevation = 2.dp
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState())
                .padding(horizontal = 8.dp, vertical = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(4.dp)
        ) {
            val active = simRunning && !simPaused
            IconButton(
                onClick = onRunOrPause,
                modifier = Modifier.minimumInteractiveComponentSize().testTag("sim_transport_play_pause")
            ) {
                Icon(
                    imageVector = if (active) Icons.Filled.Pause else Icons.Filled.PlayArrow,
                    contentDescription = if (active) t.pauseSim else t.runSim,
                    tint = ideColors.positive
                )
            }
            IconButton(
                onClick = onStop,
                enabled = simRunning,
                modifier = Modifier.minimumInteractiveComponentSize().testTag("sim_transport_stop")
            ) {
                Icon(Icons.Filled.Stop, contentDescription = t.stopSim, tint = if (simRunning) ideColors.danger else MaterialTheme.colorScheme.onSurfaceVariant)
            }
            IconButton(
                onClick = onStep,
                modifier = Modifier.minimumInteractiveComponentSize().testTag("sim_transport_step")
            ) {
                Icon(Icons.Filled.SkipNext, contentDescription = t.stepSim)
            }
            IconButton(
                onClick = onReset,
                modifier = Modifier.minimumInteractiveComponentSize().testTag("sim_transport_reset")
            ) {
                Icon(Icons.Filled.RestartAlt, contentDescription = t.resetSim)
            }

            listOf(0.5f, 1f, 2f).forEach { spd ->
                FilterChip(
                    selected = simSpeed == spd,
                    onClick = { onSetSpeed(spd) },
                    label = { Text("${spd}x", fontFamily = MonoFamily, fontSize = 11.sp) }
                )
            }

            Spacer(Modifier.width(6.dp))
            Text(
                text = String.format(Locale.US, "%.2fs", simTimeMs / 1000.0),
                fontFamily = MonoFamily,
                fontSize = 12.sp,
                color = MaterialTheme.colorScheme.primary
            )
        }
    }
}

private fun isPointInsideComponentOrLegs(
    world: Offset,
    comp: PlacedComponent,
    def: ComponentDefinition
): Boolean {
    var minX = comp.x - 4f
    var maxX = comp.x + def.width + 4f
    var minY = comp.y - 4f
    var maxY = comp.y + def.height + 4f
    for (p in def.pins) {
        val (px, py) = BreadboardLayout.getRotatedComponentPinPos(comp, def, p.name)
        if (px - 7f < minX) minX = px - 7f
        if (px + 7f > maxX) maxX = px + 7f
        if (py - 7f < minY) minY = py - 7f
        if (py + 7f > maxY) maxY = py + 7f
    }
    return world.x in minX..maxX && world.y in minY..maxY
}

@Composable
fun SimulatorMoreMenuButton(
    lang: LanguageCode,
    currentSaveLocation: SaveLocation,
    onSaveToApk: () -> Unit,
    onSaveToStorageFolder: () -> Unit,
    onDuplicateSimulator: () -> Unit,
    onDeleteSimulator: () -> Unit,
    onOpenMainMenu: () -> Unit
) {
    var expanded by remember { mutableStateOf(false) }
    val ideColors = LocalIdeColors.current
    val isMs = lang == LanguageCode.MS

    Box {
        IconButton(
            onClick = { expanded = true },
            modifier = Modifier
                .minimumInteractiveComponentSize()
                .testTag("simulator_more_menu_button")
        ) {
            Icon(
                imageVector = Icons.Filled.MoreVert,
                contentDescription = if (isMs) "Menu Simulator" else "Simulator Menu"
            )
        }

        DropdownMenu(
            expanded = expanded,
            onDismissRequest = { expanded = false },
            modifier = Modifier.testTag("simulator_more_dropdown")
        ) {
            DropdownMenuItem(
                text = {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text(if (isMs) "Simpan di APK" else "Save in APK", fontSize = 13.sp)
                        if (currentSaveLocation == SaveLocation.APK) {
                            Icon(Icons.Filled.Check, contentDescription = null, modifier = Modifier.size(15.dp), tint = MaterialTheme.colorScheme.primary)
                        }
                    }
                },
                leadingIcon = { Icon(Icons.Filled.Android, contentDescription = null, modifier = Modifier.size(18.dp)) },
                onClick = {
                    expanded = false
                    onSaveToApk()
                },
                modifier = Modifier.testTag("sim_menu_save_apk")
            )
            DropdownMenuItem(
                text = {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text(if (isMs) "Simpan di Storan (arduinosim/)" else "Save in Storage (arduinosim/)", fontSize = 13.sp)
                        if (currentSaveLocation == SaveLocation.STORAGE_ARDUINOSIM) {
                            Icon(Icons.Filled.Check, contentDescription = null, modifier = Modifier.size(15.dp), tint = MaterialTheme.colorScheme.primary)
                        }
                    }
                },
                leadingIcon = { Icon(Icons.Filled.Folder, contentDescription = null, modifier = Modifier.size(18.dp)) },
                onClick = {
                    expanded = false
                    onSaveToStorageFolder()
                },
                modifier = Modifier.testTag("sim_menu_save_storage")
            )
            HorizontalDivider()
            DropdownMenuItem(
                text = { Text(if (isMs) "Duplicate Simulator" else "Duplicate Simulator", fontSize = 13.sp) },
                leadingIcon = { Icon(Icons.Filled.ControlPointDuplicate, contentDescription = null, modifier = Modifier.size(18.dp)) },
                onClick = {
                    expanded = false
                    onDuplicateSimulator()
                },
                modifier = Modifier.testTag("sim_menu_duplicate")
            )
            DropdownMenuItem(
                text = { Text(if (isMs) "Main Menu (Senarai Simulator)" else "Main Menu (Simulators)", fontSize = 13.sp) },
                leadingIcon = { Icon(Icons.Filled.FolderOpen, contentDescription = null, modifier = Modifier.size(18.dp)) },
                onClick = {
                    expanded = false
                    onOpenMainMenu()
                },
                modifier = Modifier.testTag("sim_menu_main_menu")
            )
            HorizontalDivider()
            DropdownMenuItem(
                text = { Text(if (isMs) "Delete Simulator" else "Delete Simulator", fontSize = 13.sp, color = ideColors.danger) },
                leadingIcon = { Icon(Icons.Filled.Delete, contentDescription = null, modifier = Modifier.size(18.dp), tint = ideColors.danger) },
                onClick = {
                    expanded = false
                    onDeleteSimulator()
                },
                modifier = Modifier.testTag("sim_menu_delete")
            )
        }
    }
}

