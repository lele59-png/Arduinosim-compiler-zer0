package com.zer0.arduinosim.ui.components

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Redo
import androidx.compose.material.icons.automirrored.filled.Undo
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.ErrorOutline
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material.icons.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.OffsetMapping
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.text.input.TransformedText
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.zer0.arduinosim.compiler.CompileError
import com.zer0.arduinosim.model.SketchFileTab
import com.zer0.arduinosim.model.TranslationDictionary
import com.zer0.arduinosim.ui.theme.IdeSemanticColors
import com.zer0.arduinosim.ui.theme.LocalIdeColors
import com.zer0.arduinosim.ui.theme.MonoFamily
import com.zer0.arduinosim.viewmodel.JumpToLineEvent
import kotlin.math.roundToInt

private val ARDUINO_KEYWORDS = setOf(
    "void", "int", "long", "unsigned", "float", "double", "char", "byte", "boolean", "bool",
    "String", "const", "static", "if", "else", "for", "while", "do", "switch", "case",
    "default", "break", "continue", "return", "true", "false", "HIGH", "LOW", "INPUT",
    "OUTPUT", "INPUT_PULLUP", "LED_BUILTIN", "struct", "class", "sizeof"
)

private val ARDUINO_API = setOf(
    "setup", "loop", "pinMode", "digitalWrite", "digitalRead", "analogWrite", "analogRead",
    "dacWrite", "delay", "delayMicroseconds", "millis", "micros", "tone", "noTone", "map",
    "constrain", "min", "max", "abs", "Serial", "print", "println", "begin", "available",
    "read", "Wire", "Servo", "attach", "write", "LiquidCrystal_I2C", "LiquidCrystal",
    "Adafruit_SSD1306", "DHT", "readTemperature", "readHumidity", "pulseIn", "shiftOut"
)

private val AUTOCOMPLETE_WORDS = listOf(
    "setup()", "loop()", "pinMode(", "digitalWrite(", "digitalRead(",
    "analogRead(", "analogWrite(", "dacWrite(", "delay(", "millis()",
    "Serial.begin(9600);", "Serial.println(", "Serial.print(",
    "Wire.begin();", "Servo", "LiquidCrystal_I2C",
    "HIGH", "LOW", "OUTPUT", "INPUT", "INPUT_PULLUP", "LED_BUILTIN",
    "map(", "constrain(", "tone(", "noTone("
)

private val TOKEN_REGEX = Regex(
    """//[^\n]*|/\*[\s\S]*?\*/|^#[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b""",
    RegexOption.MULTILINE
)

@Composable
fun CodeEditorPane(
    files: List<SketchFileTab>,
    activeFileIndex: Int,
    fontSize: Int,
    activeSimLine: Int?,
    errors: List<CompileError>,
    jumpToLine: JumpToLineEvent?,
    hasUnsaved: Boolean,
    lastSavedAt: Long?,
    t: TranslationDictionary,
    onSelectTab: (Int) -> Unit,
    onAddFile: (String) -> Unit,
    onDeleteFile: (Int) -> Unit,
    onCodeChange: (Int, String) -> Unit,
    onErrorLineClick: (Int) -> Unit,
    modifier: Modifier = Modifier
) {
    val ideColors = LocalIdeColors.current
    val activeFile = files.getOrNull(activeFileIndex) ?: files.firstOrNull()
    val code = activeFile?.content.orEmpty()

    var showAddFileBar by remember { mutableStateOf(false) }
    var newFileName by remember { mutableStateOf("") }
    var showFindBar by remember { mutableStateOf(false) }
    var findQuery by remember { mutableStateOf("") }
    var replaceQuery by remember { mutableStateOf("") }

    val undoStack = remember(activeFileIndex) { mutableStateListOf<String>() }
    val redoStack = remember(activeFileIndex) { mutableStateListOf<String>() }
    val foldedStartLines = remember(activeFileIndex) { mutableStateListOf<Int>() }

    var tfValue by remember(activeFileIndex) {
        mutableStateOf(TextFieldValue(text = code, selection = TextRange(0)))
    }

    // Sync external sketch/example updates cleanly
    LaunchedEffect(code, activeFileIndex) {
        if (tfValue.text != code) {
            tfValue = TextFieldValue(
                text = code,
                selection = TextRange(tfValue.selection.start.coerceIn(0, code.length))
            )
        }
    }

    val verticalScroll = rememberScrollState()
    val horizontalScroll = rememberScrollState()

    val lines = remember(code) { code.split("\n") }
    val lineHeightSp = (fontSize * 1.48f)
    val lineHeightDp = (lineHeightSp * 1.25f).dp

    // Jump to line on compiler diagnostic click
    LaunchedEffect(jumpToLine) {
        if (jumpToLine != null && jumpToLine.line > 0) {
            val targetIdx = (jumpToLine.line - 1).coerceIn(0, (lines.size - 1).coerceAtLeast(0))
            var offset = 0
            for (i in 0 until targetIdx) {
                offset += lines[i].length + 1
            }
            tfValue = tfValue.copy(selection = TextRange(offset.coerceIn(0, code.length)))
            val targetPx = (targetIdx * 24f).roundToInt()
            verticalScroll.animateScrollTo(targetPx)
        }
    }

    // Cursor Ln/Col & current prefix for autocomplete
    val (cursorLine, cursorCol, wordPrefix) = remember(tfValue.text, tfValue.selection) {
        val pos = tfValue.selection.start.coerceIn(0, tfValue.text.length)
        val before = tfValue.text.substring(0, pos)
        val ln = before.count { it == '\n' } + 1
        val lastNl = before.lastIndexOf('\n')
        val col = pos - lastNl
        val m = Regex("""[A-Za-z_][A-Za-z0-9_.]*$""").find(before)
        Triple(ln, col, m?.value.orEmpty())
    }

    val suggestions = remember(wordPrefix) {
        if (wordPrefix.length < 2) emptyList()
        else AUTOCOMPLETE_WORDS.filter {
            it.startsWith(wordPrefix, ignoreCase = true) && !it.equals(wordPrefix, ignoreCase = true)
        }.take(6)
    }

    val fileErrors = remember(errors, activeFile?.name) {
        val fname = activeFile?.name ?: ""
        errors.filter { it.file == fname || it.file == "sketch" }
    }
    val errorLines = remember(fileErrors) { fileErrors.map { it.line }.toSet() }

    val foldableEndByStart = remember(lines) {
        val map = mutableMapOf<Int, Int>()
        val stack = ArrayDeque<Int>()
        lines.forEachIndexed { idx, lineText ->
            val ln = idx + 1
            val opens = lineText.count { it == '{' }
            val closes = lineText.count { it == '}' }
            repeat(opens) { stack.addLast(ln) }
            repeat(closes) {
                val startLn = stack.removeLastOrNull()
                if (startLn != null && ln > startLn) {
                    map[startLn] = ln
                }
            }
        }
        map
    }

    val highlightTransformation = remember(ideColors, errorLines, code) {
        VisualTransformation { text ->
            val builder = AnnotatedString.Builder(text.text)
            TOKEN_REGEX.findAll(text.text).forEach { match ->
                val tok = match.value
                val style = when {
                    tok.startsWith("//") || tok.startsWith("/*") -> SpanStyle(color = ideColors.syntaxComment)
                    tok.startsWith("#") -> SpanStyle(color = ideColors.syntaxPreproc, fontWeight = FontWeight.Medium)
                    tok.startsWith("\"") || tok.startsWith("'") -> SpanStyle(color = ideColors.syntaxString)
                    tok.first().isDigit() -> SpanStyle(color = ideColors.syntaxNumber)
                    tok in ARDUINO_KEYWORDS -> SpanStyle(color = ideColors.syntaxKeyword, fontWeight = FontWeight.SemiBold)
                    tok in ARDUINO_API -> SpanStyle(color = ideColors.syntaxApi, fontWeight = FontWeight.Medium)
                    else -> null
                }
                if (style != null) {
                    builder.addStyle(style, match.range.first, match.range.last + 1)
                }
            }
            if (errorLines.isNotEmpty()) {
                var start = 0
                text.text.split('\n').forEachIndexed { idx, lineStr ->
                    val ln = idx + 1
                    val end = start + lineStr.length
                    if (ln in errorLines && end > start) {
                        builder.addStyle(
                            SpanStyle(
                                textDecoration = TextDecoration.Underline,
                                background = ideColors.danger.copy(alpha = 0.16f)
                            ),
                            start,
                            end
                        )
                    }
                    start = end + 1
                }
            }
            TransformedText(builder.toAnnotatedString(), OffsetMapping.Identity)
        }
    }

    fun applyCodeUpdate(nextText: String, nextCursor: Int = tfValue.selection.start) {
        if (nextText != code) {
            undoStack.add(code)
            if (undoStack.size > 50) undoStack.removeAt(0)
            redoStack.clear()
        }
        val clamped = nextCursor.coerceIn(0, nextText.length)
        tfValue = TextFieldValue(nextText, TextRange(clamped))
        onCodeChange(activeFileIndex, nextText)
    }

    Surface(
        modifier = modifier.fillMaxSize(),
        color = ideColors.editorBackground
    ) {
        Column(modifier = Modifier.fillMaxSize()) {
            // File Tabs + Undo/Redo/Find Bar
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(ideColors.headerSurface)
                    .padding(horizontal = 6.dp, vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(
                    modifier = Modifier
                        .weight(1f)
                        .horizontalScroll(rememberScrollState()),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.dp)
                ) {
                    files.forEachIndexed { idx, tab ->
                        val selected = idx == activeFileIndex
                        Row(
                            modifier = Modifier
                                .height(34.dp)
                                .clip(RoundedCornerShape(7.dp))
                                .background(
                                    if (selected) ideColors.editorBackground
                                    else Color.Transparent
                                )
                                .border(
                                    width = if (selected) 1.dp else 0.dp,
                                    color = if (selected) ideColors.borderSubtle else Color.Transparent,
                                    shape = RoundedCornerShape(7.dp)
                                )
                                .clickable { onSelectTab(idx) }
                                .padding(horizontal = 10.dp)
                                .testTag("editor_file_tab_$idx"),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(5.dp)
                        ) {
                            Text(
                                text = tab.name,
                                fontFamily = MonoFamily,
                                fontSize = 12.sp,
                                fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal,
                                color = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                                maxLines = 1
                            )
                            if (!tab.name.endsWith(".ino", ignoreCase = true) && files.size > 1) {
                                Icon(
                                    imageVector = Icons.Filled.Close,
                                    contentDescription = "${t.remove} ${tab.name}",
                                    tint = MaterialTheme.colorScheme.onSurfaceVariant,
                                    modifier = Modifier
                                        .size(14.dp)
                                        .clickable { onDeleteFile(idx) }
                                )
                            }
                        }
                    }

                    TextButton(
                        onClick = { showAddFileBar = !showAddFileBar },
                        modifier = Modifier.testTag("editor_add_file_button")
                    ) {
                        Icon(
                            imageVector = Icons.Filled.Add,
                            contentDescription = t.addFile,
                            modifier = Modifier.size(15.dp)
                        )
                        Spacer(Modifier.width(3.dp))
                        Text(t.addFile, fontSize = 11.5.sp)
                    }
                }

                IconButton(
                    onClick = {
                        if (undoStack.isNotEmpty()) {
                            val prev = undoStack.removeAt(undoStack.lastIndex)
                            redoStack.add(code)
                            tfValue = TextFieldValue(prev, TextRange(prev.length.coerceAtMost(tfValue.selection.start)))
                            onCodeChange(activeFileIndex, prev)
                        }
                    },
                    enabled = undoStack.isNotEmpty(),
                    modifier = Modifier
                        .minimumInteractiveComponentSize()
                        .testTag("editor_undo_button")
                ) {
                    Icon(
                        imageVector = Icons.AutoMirrored.Filled.Undo,
                        contentDescription = t.undo,
                        modifier = Modifier.size(18.dp)
                    )
                }

                IconButton(
                    onClick = {
                        if (redoStack.isNotEmpty()) {
                            val next = redoStack.removeAt(redoStack.lastIndex)
                            undoStack.add(code)
                            tfValue = TextFieldValue(next, TextRange(next.length.coerceAtMost(tfValue.selection.start)))
                            onCodeChange(activeFileIndex, next)
                        }
                    },
                    enabled = redoStack.isNotEmpty(),
                    modifier = Modifier
                        .minimumInteractiveComponentSize()
                        .testTag("editor_redo_button")
                ) {
                    Icon(
                        imageVector = Icons.AutoMirrored.Filled.Redo,
                        contentDescription = t.redo,
                        modifier = Modifier.size(18.dp)
                    )
                }

                IconButton(
                    onClick = { showFindBar = !showFindBar },
                    modifier = Modifier
                        .minimumInteractiveComponentSize()
                        .testTag("editor_find_button")
                ) {
                    Icon(
                        imageVector = Icons.Filled.Search,
                        contentDescription = t.findReplace,
                        tint = if (showFindBar) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.size(18.dp)
                    )
                }
            }

            // Inline Add File Bar
            AnimatedVisibility(visible = showAddFileBar) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(ideColors.panelSurface)
                        .padding(horizontal = 10.dp, vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    OutlinedTextField(
                        value = newFileName,
                        onValueChange = { newFileName = it },
                        placeholder = { Text(t.newFilePrompt, fontSize = 12.sp) },
                        singleLine = true,
                        modifier = Modifier
                            .weight(1f)
                            .testTag("new_file_name_input"),
                        textStyle = TextStyle(fontFamily = MonoFamily, fontSize = 12.sp)
                    )
                    TextButton(
                        onClick = {
                            if (newFileName.isNotBlank()) {
                                onAddFile(newFileName)
                                newFileName = ""
                                showAddFileBar = false
                            }
                        },
                        modifier = Modifier.testTag("confirm_add_file_button")
                    ) {
                        Text(t.create)
                    }
                }
            }

            // Find & Replace Bar
            AnimatedVisibility(visible = showFindBar) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(ideColors.panelSurface)
                        .padding(horizontal = 10.dp, vertical = 6.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        OutlinedTextField(
                            value = findQuery,
                            onValueChange = { findQuery = it },
                            placeholder = { Text(t.findPlaceholder, fontSize = 11.5.sp) },
                            singleLine = true,
                            modifier = Modifier
                                .weight(1f)
                                .testTag("editor_find_input"),
                            textStyle = TextStyle(fontFamily = MonoFamily, fontSize = 12.sp)
                        )
                        OutlinedTextField(
                            value = replaceQuery,
                            onValueChange = { replaceQuery = it },
                            placeholder = { Text(t.replacePlaceholder, fontSize = 11.5.sp) },
                            singleLine = true,
                            modifier = Modifier
                                .weight(1f)
                                .testTag("editor_replace_input"),
                            textStyle = TextStyle(fontFamily = MonoFamily, fontSize = 12.sp)
                        )
                    }
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        TextButton(
                            onClick = {
                                if (findQuery.isNotEmpty()) {
                                    val startAt = tfValue.selection.end.coerceIn(0, code.length)
                                    val idx = code.indexOf(findQuery, startAt).takeIf { it >= 0 }
                                        ?: code.indexOf(findQuery)
                                    if (idx >= 0) {
                                        val next = code.replaceRange(idx, idx + findQuery.length, replaceQuery)
                                        applyCodeUpdate(next, idx + replaceQuery.length)
                                    }
                                }
                            },
                            modifier = Modifier.testTag("editor_replace_one_button")
                        ) {
                            Text(t.replaceOne, fontSize = 12.sp)
                        }
                        TextButton(
                            onClick = {
                                if (findQuery.isNotEmpty() && code.contains(findQuery)) {
                                    applyCodeUpdate(code.replace(findQuery, replaceQuery))
                                }
                            },
                            modifier = Modifier.testTag("editor_replace_all_button")
                        ) {
                            Text(t.replaceAll, fontSize = 12.sp)
                        }
                        Spacer(Modifier.weight(1f))
                        TextButton(onClick = { showFindBar = false }) {
                            Text(t.close, fontSize = 12.sp)
                        }
                    }
                }
            }

            // First Error Banner (if any)
            if (fileErrors.isNotEmpty()) {
                val err = fileErrors.first()
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(ideColors.danger.copy(alpha = 0.14f))
                        .clickable { onErrorLineClick(err.line) }
                        .padding(horizontal = 10.dp, vertical = 5.dp)
                        .testTag("editor_error_banner"),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Icon(
                        imageVector = Icons.Filled.ErrorOutline,
                        contentDescription = t.errorAtLine,
                        tint = ideColors.danger,
                        modifier = Modifier.size(15.dp)
                    )
                    Text(
                        text = "${t.errorAtLine} ${err.line}: ${err.message}",
                        color = ideColors.danger,
                        fontSize = 11.5.sp,
                        fontFamily = MonoFamily,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
            }

            HorizontalDivider(color = ideColors.borderSubtle)

            // Main Line-Number Gutter + Highlighted Editable TextArea
            Box(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth()
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxSize()
                        .verticalScroll(verticalScroll)
                ) {
                    // Gutter Column
                    Column(
                        modifier = Modifier
                            .width(54.dp)
                            .fillMaxHeight()
                            .background(ideColors.gutterBackground)
                            .padding(vertical = 8.dp, horizontal = 4.dp)
                    ) {
                        lines.forEachIndexed { idx, _ ->
                            val ln = idx + 1
                            val isActiveSim = activeSimLine == ln
                            val isErr = ln in errorLines
                            val hasFold = ln in foldableEndByStart
                            val isFolded = ln in foldedStartLines

                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(lineHeightDp)
                                    .background(
                                        when {
                                            isActiveSim -> MaterialTheme.colorScheme.primary.copy(alpha = 0.28f)
                                            isErr -> ideColors.danger.copy(alpha = 0.22f)
                                            else -> Color.Transparent
                                        },
                                        RoundedCornerShape(3.dp)
                                    )
                                    .padding(horizontal = 2.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Text(
                                    text = "$ln",
                                    fontFamily = MonoFamily,
                                    fontSize = (fontSize - 1).coerceAtLeast(10).sp,
                                    color = when {
                                        isActiveSim -> MaterialTheme.colorScheme.primary
                                        isErr -> ideColors.danger
                                        else -> MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.7f)
                                    }
                                )
                                if (hasFold) {
                                    Icon(
                                        imageVector = if (isFolded) Icons.Filled.KeyboardArrowRight else Icons.Filled.KeyboardArrowDown,
                                        contentDescription = if (isFolded) t.unfoldBlock else t.foldBlock,
                                        tint = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.75f),
                                        modifier = Modifier
                                            .size(12.dp)
                                            .clickable {
                                                if (isFolded) foldedStartLines.remove(ln) else foldedStartLines.add(ln)
                                            }
                                    )
                                }
                            }
                        }
                    }

                    // Editable Monospace Code Canvas
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .horizontalScroll(horizontalScroll)
                            .padding(vertical = 8.dp, horizontal = 10.dp)
                    ) {
                        BasicTextField(
                            value = tfValue,
                            onValueChange = { next ->
                                applyCodeUpdate(next.text, next.selection.start)
                            },
                            textStyle = TextStyle(
                                fontFamily = MonoFamily,
                                fontSize = fontSize.sp,
                                lineHeight = lineHeightSp.sp,
                                color = MaterialTheme.colorScheme.onSurface
                            ),
                            cursorBrush = SolidColor(MaterialTheme.colorScheme.primary),
                            visualTransformation = highlightTransformation,
                            modifier = Modifier
                                .fillMaxWidth()
                                .testTag("code_editor_input")
                        )
                    }
                }
            }

            // Autocomplete Chips Strip
            AnimatedVisibility(visible = suggestions.isNotEmpty()) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(ideColors.panelSurface)
                        .border(1.dp, ideColors.borderSubtle)
                        .horizontalScroll(rememberScrollState())
                        .padding(horizontal = 8.dp, vertical = 5.dp),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        text = "${t.autocompleteHint}:",
                        fontSize = 10.5.sp,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    suggestions.forEach { sugg ->
                        Box(
                            modifier = Modifier
                                .clip(RoundedCornerShape(6.dp))
                                .background(MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.7f))
                                .clickable {
                                    val pos = tfValue.selection.start.coerceIn(0, code.length)
                                    val replaceStart = (pos - wordPrefix.length).coerceAtLeast(0)
                                    val updated = code.substring(0, replaceStart) + sugg + code.substring(pos)
                                    applyCodeUpdate(updated, replaceStart + sugg.length)
                                }
                                .padding(horizontal = 8.dp, vertical = 4.dp)
                        ) {
                            Text(
                                text = sugg,
                                fontFamily = MonoFamily,
                                fontSize = 11.5.sp,
                                color = MaterialTheme.colorScheme.onPrimaryContainer,
                                fontWeight = FontWeight.Medium
                            )
                        }
                    }
                }
            }

            // Footer Status Bar
            HorizontalDivider(color = ideColors.borderSubtle)
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(ideColors.headerSurface)
                    .padding(horizontal = 10.dp, vertical = 5.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Text(
                    text = "${t.lineLabel} $cursorLine, ${t.colLabel} $cursorCol · Arduino C++",
                    fontFamily = MonoFamily,
                    fontSize = 11.sp,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                Text(
                    text = when {
                        hasUnsaved -> t.unsaved
                        lastSavedAt != null -> t.autoSaved
                        else -> activeFile?.name.orEmpty()
                    },
                    fontFamily = MonoFamily,
                    fontSize = 11.sp,
                    color = if (hasUnsaved) ideColors.warning else ideColors.positive
                )
            }
        }
    }
}
