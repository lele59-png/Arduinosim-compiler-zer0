package com.zer0.arduinosim.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AutoFixHigh
import androidx.compose.material.icons.filled.Build
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Code
import androidx.compose.material.icons.filled.DeveloperBoard
import androidx.compose.material.icons.filled.Extension
import androidx.compose.material.icons.filled.FolderOpen
import androidx.compose.material.icons.filled.Fullscreen
import androidx.compose.material.icons.filled.FullscreenExit
import androidx.compose.material.icons.filled.LibraryBooks
import androidx.compose.material.icons.filled.Memory
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Save
import androidx.compose.material.icons.filled.School
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Stop
import androidx.compose.material.icons.filled.Usb
import androidx.compose.material.icons.filled.ViewColumn
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.zer0.arduinosim.model.ActivePane
import com.zer0.arduinosim.model.LanguageCode
import com.zer0.arduinosim.ui.theme.Emerald500
import com.zer0.arduinosim.ui.theme.LocalIdeColors
import com.zer0.arduinosim.ui.theme.MonoFamily
import com.zer0.arduinosim.ui.theme.Sky500
import com.zer0.arduinosim.ui.theme.Teal500
import com.zer0.arduinosim.ui.theme.Teal600
import com.zer0.arduinosim.viewmodel.ActiveModalType
import com.zer0.arduinosim.viewmodel.IdeUiState

@Composable
fun IdeTopBar(
    uiState: IdeUiState,
    onOpenSketches: () -> Unit,
    onOpenBoards: () -> Unit,
    onSelectPane: (ActivePane) -> Unit,
    onVerify: () -> Unit,
    onToggleAutoSync: () -> Unit,
    onOpenHardwareUpload: () -> Unit,
    onRunOrPauseSim: () -> Unit,
    onStopSim: () -> Unit,
    onToggleFullscreenLandscape: () -> Unit,
    onSaveSketch: () -> Unit,
    onOpenTeaching: () -> Unit,
    onOpenLibraries: () -> Unit,
    onOpenPlugins: () -> Unit,
    onOpenSettings: () -> Unit,
    modifier: Modifier = Modifier
) {
    val ideColors = LocalIdeColors.current
    val t = uiState.t
    val scroll = rememberScrollState()

    Surface(
        modifier = modifier
            .fillMaxWidth()
            .background(ideColors.headerSurface)
            .statusBarsPadding(),
        color = ideColors.headerSurface,
        tonalElevation = 2.dp
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(scroll)
                .padding(horizontal = 10.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            // App Badge + Name
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Box(
                    modifier = Modifier
                        .size(34.dp)
                        .clip(RoundedCornerShape(9.dp))
                        .background(
                            Brush.linearGradient(listOf(Teal500, Sky500))
                        ),
                    contentAlignment = Alignment.Center
                ) {
                    Icon(
                        imageVector = Icons.Filled.Memory,
                        contentDescription = t.appName,
                        tint = Color.White,
                        modifier = Modifier.size(19.dp)
                    )
                }
                Text(
                    text = t.appName,
                    style = MaterialTheme.typography.titleSmall.copy(
                        fontWeight = FontWeight.Bold,
                        fontSize = 14.sp
                    ),
                    color = MaterialTheme.colorScheme.onSurface,
                    maxLines = 1
                )
            }

            // Sketch Picker Pill
            TopActionPill(
                label = "${uiState.sketchName}${if (uiState.hasUnsaved) "*" else ""}",
                icon = Icons.Filled.FolderOpen,
                contentDescription = t.navSketches,
                onClick = onOpenSketches,
                testTag = "top_sketches_button",
                accentColor = MaterialTheme.colorScheme.onSurfaceVariant,
                containerColor = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.7f)
            )

            // Active Board Pill
            TopActionPill(
                label = uiState.selectedBoard.name,
                icon = Icons.Filled.DeveloperBoard,
                contentDescription = t.navBoards,
                onClick = onOpenBoards,
                testTag = "top_boards_button",
                accentColor = MaterialTheme.colorScheme.primary,
                containerColor = MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.45f)
            )

            // Pane View Switcher (Code / Split / Circuit)
            Row(
                modifier = Modifier
                    .clip(RoundedCornerShape(10.dp))
                    .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.65f))
                    .border(1.dp, ideColors.borderSubtle, RoundedCornerShape(10.dp))
                    .padding(3.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(2.dp)
            ) {
                PaneChip(
                    selected = uiState.paneView == ActivePane.CODE,
                    label = t.navEditor,
                    icon = Icons.Filled.Code,
                    onClick = { onSelectPane(ActivePane.CODE) },
                    testTag = "pane_code_button"
                )
                PaneChip(
                    selected = uiState.paneView == ActivePane.SPLIT,
                    label = "Split",
                    icon = Icons.Filled.ViewColumn,
                    onClick = { onSelectPane(ActivePane.SPLIT) },
                    testTag = "pane_split_button"
                )
                PaneChip(
                    selected = uiState.paneView == ActivePane.CIRCUIT,
                    label = t.navSimulator,
                    icon = Icons.Filled.Memory,
                    onClick = { onSelectPane(ActivePane.CIRCUIT) },
                    testTag = "pane_circuit_button"
                )
            }

            // Verify Compile Button
            TopActionPill(
                label = t.verify,
                icon = Icons.Filled.Check,
                contentDescription = t.verify,
                onClick = onVerify,
                testTag = "top_verify_button",
                accentColor = if (uiState.compileResult?.success == true) Emerald500 else MaterialTheme.colorScheme.onSurface,
                containerColor = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.75f)
            )

            // Auto-Sync Circuit from Code Toggle
            TopActionPill(
                label = if (uiState.lang == LanguageCode.MS) {
                    if (uiState.autoSyncCircuit) "Auto-Litar ON" else "Auto-Litar OFF"
                } else {
                    if (uiState.autoSyncCircuit) "Auto-Circuit ON" else "Auto-Circuit OFF"
                },
                icon = Icons.Filled.AutoFixHigh,
                contentDescription = "Auto Circuit Sync",
                onClick = onToggleAutoSync,
                testTag = "top_auto_sync_button",
                accentColor = if (uiState.autoSyncCircuit) Color.White else MaterialTheme.colorScheme.onSurfaceVariant,
                containerColor = if (uiState.autoSyncCircuit) Teal600.copy(alpha = 0.9f) else MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.65f)
            )

            // Real Board Hardware Upload Button
            TopActionPill(
                label = t.uploadBoard,
                icon = Icons.Filled.Usb,
                contentDescription = t.uploadBoard,
                onClick = onOpenHardwareUpload,
                testTag = "top_upload_board_button",
                accentColor = Color.White,
                containerColor = Sky500.copy(alpha = 0.85f)
            )

            // Run / Pause Simulator
            val isActivelyRunning = uiState.simRunning && !uiState.simPaused
            TopActionPill(
                label = if (isActivelyRunning) t.pauseSim else t.runSim,
                icon = if (isActivelyRunning) Icons.Filled.Pause else Icons.Filled.PlayArrow,
                contentDescription = if (isActivelyRunning) t.pauseSim else t.runSim,
                onClick = onRunOrPauseSim,
                testTag = "top_run_sim_button",
                accentColor = Color.White,
                containerColor = if (isActivelyRunning) Emerald500 else Teal600
            )

            if (uiState.simRunning) {
                IconButton(
                    onClick = onStopSim,
                    modifier = Modifier
                        .minimumInteractiveComponentSize()
                        .testTag("top_stop_sim_button")
                ) {
                    Icon(
                        imageVector = Icons.Filled.Stop,
                        contentDescription = t.stopSim,
                        tint = ideColors.danger
                    )
                }
            }

            // Fullscreen Landscape Toggle
            TopActionPill(
                label = t.fullscreenLandscape,
                icon = if (uiState.isFullscreenLandscape) Icons.Filled.FullscreenExit else Icons.Filled.Fullscreen,
                contentDescription = t.fullscreenLandscape,
                onClick = onToggleFullscreenLandscape,
                testTag = "top_fullscreen_button",
                accentColor = if (uiState.isFullscreenLandscape) Color.White else MaterialTheme.colorScheme.onSurfaceVariant,
                containerColor = if (uiState.isFullscreenLandscape) Teal600 else MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.6f)
            )

            // Save Button
            IconButton(
                onClick = onSaveSketch,
                modifier = Modifier
                    .minimumInteractiveComponentSize()
                    .testTag("top_save_button")
            ) {
                Icon(
                    imageVector = Icons.Filled.Save,
                    contentDescription = t.save,
                    tint = if (uiState.hasUnsaved) ideColors.warning else MaterialTheme.colorScheme.onSurfaceVariant
                )
            }

            // Teaching Guide
            IconButton(
                onClick = onOpenTeaching,
                modifier = Modifier
                    .minimumInteractiveComponentSize()
                    .testTag("top_teaching_button")
            ) {
                Icon(
                    imageVector = Icons.Filled.School,
                    contentDescription = t.navTeaching,
                    tint = MaterialTheme.colorScheme.primary
                )
            }

            // Libraries Manager
            IconButton(
                onClick = onOpenLibraries,
                modifier = Modifier
                    .minimumInteractiveComponentSize()
                    .testTag("top_libraries_button")
            ) {
                Icon(
                    imageVector = Icons.Filled.LibraryBooks,
                    contentDescription = t.navLibraries,
                    tint = if (uiState.activeModal == ActiveModalType.LIBRARIES) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant
                )
            }

            // Plugins Studio
            IconButton(
                onClick = onOpenPlugins,
                modifier = Modifier
                    .minimumInteractiveComponentSize()
                    .testTag("top_plugins_button")
            ) {
                Icon(
                    imageVector = Icons.Filled.Extension,
                    contentDescription = t.navPlugins,
                    tint = if (uiState.activeModal == ActiveModalType.PLUGINS) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant
                )
            }

            // Settings
            IconButton(
                onClick = onOpenSettings,
                modifier = Modifier
                    .minimumInteractiveComponentSize()
                    .testTag("top_settings_button")
            ) {
                Icon(
                    imageVector = Icons.Filled.Settings,
                    contentDescription = t.navSettings,
                    tint = if (uiState.activeModal == ActiveModalType.SETTINGS) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
        }
    }
}

@Composable
private fun TopActionPill(
    label: String,
    icon: ImageVector,
    contentDescription: String,
    onClick: () -> Unit,
    testTag: String,
    accentColor: Color,
    containerColor: Color
) {
    Row(
        modifier = Modifier
            .minimumInteractiveComponentSize()
            .height(36.dp)
            .clip(RoundedCornerShape(8.dp))
            .background(containerColor)
            .clickable(onClick = onClick)
            .padding(horizontal = 10.dp)
            .testTag(testTag),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(5.dp)
    ) {
        Icon(
            imageVector = icon,
            contentDescription = contentDescription,
            tint = accentColor,
            modifier = Modifier.size(16.dp)
        )
        Text(
            text = label,
            color = accentColor,
            fontSize = 12.sp,
            fontWeight = FontWeight.SemiBold,
            fontFamily = MonoFamily,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis
        )
    }
}

@Composable
private fun PaneChip(
    selected: Boolean,
    label: String,
    icon: ImageVector,
    onClick: () -> Unit,
    testTag: String
) {
    val bg = if (selected) MaterialTheme.colorScheme.primary else Color.Transparent
    val fg = if (selected) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurfaceVariant
    Row(
        modifier = Modifier
            .height(34.dp)
            .clip(RoundedCornerShape(7.dp))
            .background(bg)
            .clickable(onClick = onClick)
            .padding(horizontal = 9.dp)
            .testTag(testTag),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(4.dp)
    ) {
        Icon(
            imageVector = icon,
            contentDescription = label,
            tint = fg,
            modifier = Modifier.size(15.dp)
        )
        Text(
            text = label,
            color = fg,
            fontSize = 11.5.sp,
            fontWeight = FontWeight.Medium,
            maxLines = 1
        )
    }
}
