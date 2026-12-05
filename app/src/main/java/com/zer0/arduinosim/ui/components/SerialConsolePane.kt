package com.zer0.arduinosim.ui.components

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.Build
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.DeleteSweep
import androidx.compose.material.icons.filled.ErrorOutline
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material.icons.filled.KeyboardArrowUp
import androidx.compose.material.icons.filled.ShowChart
import androidx.compose.material.icons.filled.Terminal
import androidx.compose.material.icons.filled.Usb
import androidx.compose.material.icons.filled.WarningAmber
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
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
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.zer0.arduinosim.compiler.CompileResult
import com.zer0.arduinosim.model.TranslationDictionary
import com.zer0.arduinosim.sim.SerialOutputLine
import com.zer0.arduinosim.ui.theme.Amber400
import com.zer0.arduinosim.ui.theme.Emerald400
import com.zer0.arduinosim.ui.theme.LocalIdeColors
import com.zer0.arduinosim.ui.theme.MonoFamily
import com.zer0.arduinosim.ui.theme.Rose400
import com.zer0.arduinosim.ui.theme.Sky400
import com.zer0.arduinosim.ui.theme.Teal400
import com.zer0.arduinosim.viewmodel.SerialTab
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

private val BAUD_OPTIONS = listOf(9600, 19200, 38400, 57600, 115200)
private val LINE_ENDINGS = listOf(
    "NL" to "\n",
    "CR" to "\r",
    "NL+CR" to "\r\n",
    "None" to ""
)
private val NUMBER_PATTERN = Regex("""-?\d+(?:\.\d+)?""")
private val PLOTTER_COLORS = listOf(Teal400, Amber400, Sky400, Rose400)

@Composable
fun SerialConsolePane(
    serialTab: SerialTab,
    collapsed: Boolean,
    compileResult: CompileResult?,
    serialLines: List<SerialOutputLine>,
    baudRate: Int,
    usbMonitorConnected: Boolean,
    usbMonitorStatus: String?,
    t: TranslationDictionary,
    onSelectTab: (SerialTab) -> Unit,
    onToggleCollapsed: () -> Unit,
    onSelectBaud: (Int) -> Unit,
    onToggleUsbMonitor: () -> Unit,
    onOpenHardwareUpload: () -> Unit,
    onClearSerial: () -> Unit,
    onSendSerial: (String) -> Unit,
    onJumpToLine: (Int) -> Unit,
    onInstallMissingLib: (String) -> Unit,
    modifier: Modifier = Modifier
) {
    val ideColors = LocalIdeColors.current
    var showBaudMenu by remember { mutableStateOf(false) }
    var showLineEndingMenu by remember { mutableStateOf(false) }
    var lineEndingIndex by remember { mutableStateOf(0) }
    var autoScroll by remember { mutableStateOf(true) }
    var showTimestamp by remember { mutableStateOf(false) }
    var inputText by remember { mutableStateOf("") }

    Surface(
        modifier = modifier.fillMaxWidth(),
        color = ideColors.panelSurface
    ) {
        Column(modifier = Modifier.fillMaxWidth()) {
            HorizontalDivider(color = ideColors.borderSubtle)

            // Tab & Utility Header
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(ideColors.headerSurface)
                    .horizontalScroll(rememberScrollState())
                    .padding(horizontal = 8.dp, vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                val errCount = compileResult?.errors?.size ?: 0
                ConsoleTabButton(
                    selected = serialTab == SerialTab.COMPILE,
                    label = if (errCount > 0) "Compiler ($errCount)" else "Compiler",
                    icon = Icons.Filled.Build,
                    badgeColor = if (errCount > 0) ideColors.danger else null,
                    onClick = { onSelectTab(SerialTab.COMPILE) },
                    testTag = "console_tab_compiler"
                )
                ConsoleTabButton(
                    selected = serialTab == SerialTab.MONITOR,
                    label = t.serialMonitor,
                    icon = Icons.Filled.Terminal,
                    onClick = { onSelectTab(SerialTab.MONITOR) },
                    testTag = "console_tab_monitor"
                )
                ConsoleTabButton(
                    selected = serialTab == SerialTab.PLOTTER,
                    label = t.serialPlotter,
                    icon = Icons.Filled.ShowChart,
                    onClick = { onSelectTab(SerialTab.PLOTTER) },
                    testTag = "console_tab_plotter"
                )

                // Baud Selector
                Box {
                    TextButton(
                        onClick = { showBaudMenu = true },
                        modifier = Modifier.testTag("serial_baud_button")
                    ) {
                        Text("$baudRate baud", fontFamily = MonoFamily, fontSize = 11.5.sp)
                    }
                    DropdownMenu(
                        expanded = showBaudMenu,
                        onDismissRequest = { showBaudMenu = false }
                    ) {
                        BAUD_OPTIONS.forEach { b ->
                            DropdownMenuItem(
                                text = { Text("$b baud", fontFamily = MonoFamily) },
                                onClick = {
                                    onSelectBaud(b)
                                    showBaudMenu = false
                                }
                            )
                        }
                    }
                }

                // Live USB Serial Monitor Connect
                Row(
                    modifier = Modifier
                        .clip(RoundedCornerShape(7.dp))
                        .background(
                            if (usbMonitorConnected) ideColors.positive.copy(alpha = 0.2f)
                            else MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.65f)
                        )
                        .clickable(onClick = onToggleUsbMonitor)
                        .padding(horizontal = 8.dp, vertical = 6.dp)
                        .testTag("serial_usb_toggle_button"),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.dp)
                ) {
                    Icon(
                        imageVector = Icons.Filled.Usb,
                        contentDescription = t.usbPort,
                        tint = if (usbMonitorConnected) ideColors.positive else MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.size(15.dp)
                    )
                    Text(
                        text = t.usbPort,
                        fontSize = 11.sp,
                        fontFamily = MonoFamily,
                        color = if (usbMonitorConnected) ideColors.positive else MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }

                TextButton(
                    onClick = onOpenHardwareUpload,
                    modifier = Modifier.testTag("console_upload_shortcut")
                ) {
                    Text(t.uploadBoard, fontSize = 11.sp, fontFamily = MonoFamily)
                }

                IconButton(
                    onClick = onClearSerial,
                    modifier = Modifier
                        .minimumInteractiveComponentSize()
                        .testTag("serial_clear_button")
                ) {
                    Icon(
                        imageVector = Icons.Filled.DeleteSweep,
                        contentDescription = t.clear,
                        modifier = Modifier.size(18.dp)
                    )
                }

                IconButton(
                    onClick = onToggleCollapsed,
                    modifier = Modifier
                        .minimumInteractiveComponentSize()
                        .testTag("serial_collapse_button")
                ) {
                    Icon(
                        imageVector = if (collapsed) Icons.Filled.KeyboardArrowUp else Icons.Filled.KeyboardArrowDown,
                        contentDescription = t.close,
                        modifier = Modifier.size(20.dp)
                    )
                }
            }

            if (!usbMonitorStatus.isNullOrBlank()) {
                Text(
                    text = usbMonitorStatus,
                    fontSize = 11.sp,
                    fontFamily = MonoFamily,
                    color = if (usbMonitorConnected) ideColors.positive else ideColors.warning,
                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 2.dp)
                )
            }

            AnimatedVisibility(visible = !collapsed) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(210.dp)
                        .background(ideColors.editorBackground)
                ) {
                    when (serialTab) {
                        SerialTab.COMPILE -> CompilerOutputTab(
                            compileResult = compileResult,
                            t = t,
                            onJumpToLine = onJumpToLine,
                            onInstallMissingLib = onInstallMissingLib
                        )

                        SerialTab.MONITOR -> {
                            Column(modifier = Modifier.fillMaxSize()) {
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(horizontal = 8.dp, vertical = 2.dp),
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    FilterChip(
                                        selected = showTimestamp,
                                        onClick = { showTimestamp = !showTimestamp },
                                        label = { Text(t.timestamp, fontSize = 10.5.sp) }
                                    )
                                    FilterChip(
                                        selected = autoScroll,
                                        onClick = { autoScroll = !autoScroll },
                                        label = { Text(t.autoScroll, fontSize = 10.5.sp) }
                                    )
                                    Spacer(Modifier.weight(1f))
                                    Box {
                                        TextButton(onClick = { showLineEndingMenu = true }) {
                                            Text("${t.lineEnding}: ${LINE_ENDINGS[lineEndingIndex].first}", fontSize = 10.5.sp)
                                        }
                                        DropdownMenu(
                                            expanded = showLineEndingMenu,
                                            onDismissRequest = { showLineEndingMenu = false }
                                        ) {
                                            LINE_ENDINGS.forEachIndexed { idx, pair ->
                                                DropdownMenuItem(
                                                    text = { Text(pair.first) },
                                                    onClick = {
                                                        lineEndingIndex = idx
                                                        showLineEndingMenu = false
                                                    }
                                                )
                                            }
                                        }
                                    }
                                }

                                val listState = rememberLazyListState()
                                LaunchedEffect(serialLines.size, autoScroll) {
                                    if (autoScroll && serialLines.isNotEmpty()) {
                                        listState.animateScrollToItem(serialLines.lastIndex)
                                    }
                                }

                                if (serialLines.isEmpty()) {
                                    Box(
                                        modifier = Modifier
                                            .weight(1f)
                                            .fillMaxWidth()
                                            .padding(12.dp),
                                        contentAlignment = Alignment.Center
                                    ) {
                                        Text(
                                            text = t.emptyMonitor,
                                            fontSize = 12.sp,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                    }
                                } else {
                                    val fmt = remember { SimpleDateFormat("HH:mm:ss.SSS", Locale.getDefault()) }
                                    LazyColumn(
                                        state = listState,
                                        modifier = Modifier
                                            .weight(1f)
                                            .fillMaxWidth()
                                            .padding(horizontal = 10.dp, vertical = 4.dp),
                                        verticalArrangement = Arrangement.spacedBy(2.dp)
                                    ) {
                                        items(serialLines, key = { it.id }) { line ->
                                            val prefix = if (showTimestamp) "[${fmt.format(Date(line.timestampMs))}] " else ""
                                            Text(
                                                text = "$prefix${line.text}",
                                                fontFamily = MonoFamily,
                                                fontSize = 12.sp,
                                                color = Emerald400
                                            )
                                        }
                                    }
                                }

                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .background(ideColors.panelSurface)
                                        .padding(horizontal = 8.dp, vertical = 4.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                                ) {
                                    OutlinedTextField(
                                        value = inputText,
                                        onValueChange = { inputText = it },
                                        placeholder = { Text(t.inputPlaceholder, fontSize = 11.5.sp) },
                                        singleLine = true,
                                        textStyle = TextStyle(fontFamily = MonoFamily, fontSize = 12.sp),
                                        modifier = Modifier
                                            .weight(1f)
                                            .testTag("serial_tx_input")
                                    )
                                    Button(
                                        onClick = {
                                            if (inputText.isNotEmpty()) {
                                                val suffix = LINE_ENDINGS[lineEndingIndex].second
                                                onSendSerial(inputText + suffix)
                                                inputText = ""
                                            }
                                        },
                                        modifier = Modifier
                                            .minimumInteractiveComponentSize()
                                            .testTag("serial_send_button")
                                    ) {
                                        Icon(
                                            imageVector = Icons.AutoMirrored.Filled.Send,
                                            contentDescription = t.send,
                                            modifier = Modifier.size(16.dp)
                                        )
                                    }
                                }
                            }
                        }

                        SerialTab.PLOTTER -> SerialPlotterTab(
                            serialLines = serialLines,
                            t = t
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun ConsoleTabButton(
    selected: Boolean,
    label: String,
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    badgeColor: Color? = null,
    onClick: () -> Unit,
    testTag: String
) {
    Row(
        modifier = Modifier
            .height(32.dp)
            .clip(RoundedCornerShape(7.dp))
            .background(if (selected) MaterialTheme.colorScheme.primaryContainer else Color.Transparent)
            .clickable(onClick = onClick)
            .padding(horizontal = 9.dp)
            .testTag(testTag),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(5.dp)
    ) {
        Icon(
            imageVector = icon,
            contentDescription = label,
            tint = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.size(14.dp)
        )
        Text(
            text = label,
            fontSize = 11.5.sp,
            fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal,
            color = if (selected) MaterialTheme.colorScheme.onPrimaryContainer else MaterialTheme.colorScheme.onSurfaceVariant,
            maxLines = 1
        )
        if (badgeColor != null) {
            Box(
                modifier = Modifier
                    .size(7.dp)
                    .clip(CircleShape)
                    .background(badgeColor)
            )
        }
    }
}

@Composable
private fun CompilerOutputTab(
    compileResult: CompileResult?,
    t: TranslationDictionary,
    onJumpToLine: (Int) -> Unit,
    onInstallMissingLib: (String) -> Unit
) {
    val ideColors = LocalIdeColors.current
    if (compileResult == null) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(14.dp),
            contentAlignment = Alignment.Center
        ) {
            Text(
                text = t.noErrors,
                fontSize = 12.sp,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }
        return
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(10.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            Icon(
                imageVector = if (compileResult.success) Icons.Filled.CheckCircle else Icons.Filled.ErrorOutline,
                contentDescription = null,
                tint = if (compileResult.success) ideColors.positive else ideColors.danger,
                modifier = Modifier.size(18.dp)
            )
            Text(
                text = if (compileResult.success) t.compileSuccess else t.compileFailed,
                fontWeight = FontWeight.SemiBold,
                fontSize = 12.5.sp,
                color = if (compileResult.success) ideColors.positive else ideColors.danger
            )
        }

        // Flash & SRAM Usage Meters
        val flashPct = (compileResult.flashBytes.toFloat() / compileResult.flashMaxBytes.coerceAtLeast(1)).coerceIn(0f, 1f)
        val sramPct = (compileResult.sramBytes.toFloat() / compileResult.sramMaxBytes.coerceAtLeast(1)).coerceIn(0f, 1f)

        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Text(t.flashUsage, fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Text("${compileResult.flashBytes} / ${compileResult.flashMaxBytes} B (${(flashPct * 100).toInt()}%)", fontFamily = MonoFamily, fontSize = 11.sp)
            }
            LinearProgressIndicator(progress = { flashPct }, modifier = Modifier.fillMaxWidth().height(6.dp))

            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Text(t.sramUsage, fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Text("${compileResult.sramBytes} / ${compileResult.sramMaxBytes} B (${(sramPct * 100).toInt()}%)", fontFamily = MonoFamily, fontSize = 11.sp)
            }
            LinearProgressIndicator(
                progress = { sramPct },
                modifier = Modifier.fillMaxWidth().height(6.dp),
                color = MaterialTheme.colorScheme.secondary
            )
        }

        // Missing Library Quick Install Pills
        if (compileResult.missingLibraries.isNotEmpty()) {
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(t.missingLibraryHint, fontSize = 11.sp, color = ideColors.warning)
                Row(
                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    compileResult.missingLibraries.forEach { header ->
                        Button(
                            onClick = { onInstallMissingLib(header) },
                            colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.primary)
                        ) {
                            Text("${t.installSuggested} $header", fontSize = 11.5.sp, fontFamily = MonoFamily)
                        }
                    }
                }
            }
        }

        // Errors
        compileResult.errors.forEach { err ->
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(6.dp))
                    .background(ideColors.danger.copy(alpha = 0.12f))
                    .border(1.dp, ideColors.danger.copy(alpha = 0.3f), RoundedCornerShape(6.dp))
                    .clickable { onJumpToLine(err.line) }
                    .padding(8.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                Icon(Icons.Filled.ErrorOutline, contentDescription = null, tint = ideColors.danger, modifier = Modifier.size(16.dp))
                Text(
                    text = "${err.file}:${err.line}:${err.column} — ${err.message}",
                    fontFamily = MonoFamily,
                    fontSize = 11.5.sp,
                    color = ideColors.danger
                )
            }
        }

        // Warnings
        compileResult.warnings.forEach { w ->
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(6.dp))
                    .background(ideColors.warning.copy(alpha = 0.12f))
                    .clickable { onJumpToLine(w.line) }
                    .padding(8.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                Icon(Icons.Filled.WarningAmber, contentDescription = null, tint = ideColors.warning, modifier = Modifier.size(16.dp))
                Text(
                    text = "${w.file}:${w.line} — ${w.message}",
                    fontFamily = MonoFamily,
                    fontSize = 11.5.sp,
                    color = ideColors.warning
                )
            }
        }
    }
}

@Composable
private fun SerialPlotterTab(
    serialLines: List<SerialOutputLine>,
    t: TranslationDictionary
) {
    val ideColors = LocalIdeColors.current
    val parsedSamples = remember(serialLines) {
        serialLines.takeLast(80).mapNotNull { line ->
            val nums = NUMBER_PATTERN.findAll(line.text)
                .mapNotNull { it.value.toFloatOrNull() }
                .take(4)
                .toList()
            if (nums.isEmpty()) null else nums
        }
    }

    if (parsedSamples.isEmpty()) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(14.dp),
            contentAlignment = Alignment.Center
        ) {
            Text(
                text = t.emptyPlotter,
                fontSize = 12.sp,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }
        return
    }

    val channelCount = parsedSamples.maxOf { it.size }.coerceIn(1, 4)
    val latest = parsedSamples.last()
    val allVals = parsedSamples.flatten()
    val minVal = allVals.minOrNull() ?: 0f
    val maxVal = (allVals.maxOrNull() ?: 1f).let { if (it <= minVal) minVal + 1f else it }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(8.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp)
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            for (ch in 0 until channelCount) {
                val col = PLOTTER_COLORS[ch % PLOTTER_COLORS.size]
                val curVal = latest.getOrNull(ch)
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.dp)
                ) {
                    Box(Modifier.size(8.dp).clip(CircleShape).background(col))
                    Text(
                        text = "CH${ch + 1}: ${curVal?.let { String.format(Locale.US, "%.2f", it) } ?: "—"}",
                        fontFamily = MonoFamily,
                        fontSize = 11.sp,
                        color = MaterialTheme.colorScheme.onSurface
                    )
                }
            }
            Spacer(Modifier.weight(1f))
            Text(
                text = "${String.format(Locale.US, "%.1f", minVal)}..${String.format(Locale.US, "%.1f", maxVal)}",
                fontFamily = MonoFamily,
                fontSize = 10.5.sp,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }

        Canvas(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
                .clip(RoundedCornerShape(6.dp))
                .background(ideColors.canvasBench)
                .border(1.dp, ideColors.borderSubtle, RoundedCornerShape(6.dp))
                .padding(6.dp)
        ) {
            val w = size.width
            val h = size.height
            // Grid lines
            for (g in 1..3) {
                val gy = h * g / 4f
                drawLine(
                    color = Color.White.copy(alpha = 0.08f),
                    start = Offset(0f, gy),
                    end = Offset(w, gy),
                    strokeWidth = 1f
                )
            }
            val span = (maxVal - minVal).coerceAtLeast(0.001f)
            val stepX = if (parsedSamples.size > 1) w / (parsedSamples.size - 1) else w

            for (ch in 0 until channelCount) {
                val path = Path()
                var started = false
                parsedSamples.forEachIndexed { idx, row ->
                    val v = row.getOrNull(ch) ?: return@forEachIndexed
                    val x = idx * stepX
                    val y = h - ((v - minVal) / span) * h
                    if (!started) {
                        path.moveTo(x, y)
                        started = true
                    } else {
                        path.lineTo(x, y)
                    }
                }
                if (started) {
                    drawPath(
                        path = path,
                        color = PLOTTER_COLORS[ch % PLOTTER_COLORS.size],
                        style = Stroke(width = 2.5f, cap = StrokeCap.Round, join = StrokeJoin.Round)
                    )
                }
            }
        }
    }
}
