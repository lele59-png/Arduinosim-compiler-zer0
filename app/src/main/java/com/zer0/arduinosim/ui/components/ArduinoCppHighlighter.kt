package com.zer0.arduinosim.ui.components

import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import com.zer0.arduinosim.ui.theme.IdeSemanticColors

/**
 * Real-time C++ / Arduino syntax highlighter modeled on Prism.js's C, C++, and Arduino grammars.
 * Produces zero-offset-shift SpanStyles compatible with Jetpack Compose BasicTextField.
 */
object ArduinoCppHighlighter {

    private val CPP_KEYWORDS = setOf(
        "alignas", "alignof", "asm", "auto", "break", "case", "catch", "class",
        "concept", "const", "consteval", "constexpr", "constinit", "const_cast",
        "continue", "co_await", "co_return", "co_yield", "decltype", "default",
        "delete", "do", "dynamic_cast", "else", "enum", "explicit", "export",
        "extern", "final", "for", "friend", "goto", "if", "inline", "mutable",
        "namespace", "new", "noexcept", "operator", "override", "private",
        "protected", "public", "register", "reinterpret_cast", "requires",
        "return", "sizeof", "static", "static_assert", "static_cast", "struct",
        "switch", "template", "this", "thread_local", "throw", "try", "typedef",
        "typeid", "typename", "union", "using", "virtual", "volatile", "while",
        "and", "or", "not", "xor", "bitand", "bitor", "compl"
    )

    private val CPP_ARDUINO_TYPES = setOf(
        "void", "bool", "boolean", "byte", "char", "char8_t", "char16_t",
        "char32_t", "wchar_t", "short", "int", "long", "float", "double",
        "signed", "unsigned", "word", "String", "size_t", "ssize_t", "ptrdiff_t",
        "intptr_t", "uintptr_t", "int8_t", "uint8_t", "int16_t", "uint16_t",
        "int32_t", "uint32_t", "int64_t", "uint64_t", "PROGMEM", "PGM_P",
        "HardwareSerial", "SoftwareSerial", "TwoWire", "SPIClass", "SPISettings",
        "Servo", "LiquidCrystal", "LiquidCrystal_I2C", "Adafruit_SSD1306",
        "Adafruit_GFX", "DHT", "WiFiClient", "WiFiServer", "WebServer",
        "IPAddress", "File", "std", "string", "vector", "array"
    )

    private val ARDUINO_CONSTANTS = setOf(
        "true", "false", "nullptr", "NULL", "HIGH", "LOW", "INPUT", "OUTPUT",
        "INPUT_PULLUP", "INPUT_PULLDOWN", "LED_BUILTIN", "BUILTIN_LED",
        "RISING", "FALLING", "CHANGE", "MSBFIRST", "LSBFIRST", "DEFAULT",
        "EXTERNAL", "INTERNAL", "INTERNAL1V1", "INTERNAL2V56", "PI", "HALF_PI",
        "TWO_PI", "DEG_TO_RAD", "RAD_TO_DEG", "SERIAL_8N1", "HEX", "DEC", "OCT",
        "BIN", "WL_CONNECTED", "SSD1306_SWITCHCAPVCC", "WHITE", "BLACK", "INVERSE",
        "A0", "A1", "A2", "A3", "A4", "A5", "A6", "A7",
        "A8", "A9", "A10", "A11", "A12", "A13", "A14", "A15"
    )

    private val ARDUINO_CORE_API = setOf(
        "setup", "loop", "pinMode", "digitalWrite", "digitalRead",
        "analogWrite", "analogRead", "analogReference", "analogReadResolution",
        "analogWriteResolution", "dacWrite", "ledcSetup", "ledcAttachPin",
        "ledcAttach", "ledcWrite", "delay", "delayMicroseconds", "millis",
        "micros", "tone", "noTone", "pulseIn", "pulseInLong", "shiftIn",
        "shiftOut", "attachInterrupt", "detachInterrupt", "interrupts",
        "noInterrupts", "map", "constrain", "min", "max", "abs", "pow",
        "sqrt", "sq", "sin", "cos", "tan", "random", "randomSeed", "bit",
        "bitRead", "bitWrite", "bitSet", "bitClear", "lowByte", "highByte",
        "isAlpha", "isDigit", "isWhitespace", "Serial", "Serial1", "Serial2",
        "Wire", "SPI", "WiFi", "ESP", "EEPROM", "F", "yield",
        "print", "println", "printf", "begin", "end", "available", "read",
        "write", "flush", "peek", "parseInt", "parseFloat", "readString",
        "readStringUntil", "attach", "detach", "setCursor", "clear",
        "backlight", "display", "clearDisplay", "drawPixel", "setTextSize",
        "setTextColor", "readTemperature", "readHumidity"
    )

    private val MULTI_CHAR_OPERATORS = arrayOf(
        ">>=", "<<=", "->*", "...", "::", "->", "<<", ">>", "<=", ">=",
        "==", "!=", "&&", "||", "++", "--", "+=", "-=", "*=", "/=",
        "%=", "&=", "|=", "^="
    )

    private val NUMBER_REGEX = Regex(
        """(?:0[xX][0-9a-fA-F']+[uUlL]*|0[bB][01']+[uUlL]*|B[01]{1,8}|(?:\d[\d']*(?:\.[\d']*)?|\.\d[\d']*)(?:[eE][+-]?\d[\d']*)?[fFlL]?)"""
    )

    private val PREPROC_DIRECTIVE_REGEX = Regex(
        """#[ \t]*(include_next|include|define|ifndef|ifdef|elifdef|elifndef|undef|pragma|error|warning|elif|else|endif|if|line)\b"""
    )

    fun highlight(
        code: String,
        colors: IdeSemanticColors,
        errorLines: Set<Int> = emptySet(),
        findQuery: String = "",
        cursorPos: Int = -1
    ): AnnotatedString {
        val builder = AnnotatedString.Builder(code)
        val n = code.length

        val commentStyle = SpanStyle(color = colors.syntaxComment, fontStyle = FontStyle.Italic)
        val preprocStyle = SpanStyle(color = colors.syntaxPreproc, fontWeight = FontWeight.SemiBold)
        val stringStyle = SpanStyle(color = colors.syntaxString)
        val escapeStyle = SpanStyle(color = colors.syntaxConstant, fontWeight = FontWeight.SemiBold)
        val numberStyle = SpanStyle(color = colors.syntaxNumber)
        val keywordStyle = SpanStyle(color = colors.syntaxKeyword, fontWeight = FontWeight.SemiBold)
        val typeStyle = SpanStyle(color = colors.syntaxType, fontWeight = FontWeight.Medium)
        val constantStyle = SpanStyle(color = colors.syntaxConstant, fontWeight = FontWeight.Medium)
        val apiStyle = SpanStyle(color = colors.syntaxApi, fontWeight = FontWeight.SemiBold)
        val functionStyle = SpanStyle(color = colors.syntaxFunction, fontWeight = FontWeight.Medium)
        val operatorStyle = SpanStyle(color = colors.syntaxOperator)
        val punctuationStyle = SpanStyle(color = colors.syntaxPunctuation)

        var i = 0
        var atLineStart = true

        while (i < n) {
            val ch = code[i]

            // Newline resets line-start state for preprocessor detection
            if (ch == '\n') {
                atLineStart = true
                i++
                continue
            }

            if (ch == ' ' || ch == '\t' || ch == '\r') {
                i++
                continue
            }

            // 1. Line comment: // ...
            if (ch == '/' && i + 1 < n && code[i + 1] == '/') {
                val start = i
                i += 2
                while (i < n && code[i] != '\n') i++
                builder.addStyle(commentStyle, start, i)
                atLineStart = false
                continue
            }

            // 2. Block comment: /* ... */
            if (ch == '/' && i + 1 < n && code[i + 1] == '*') {
                val start = i
                i += 2
                while (i + 1 < n && !(code[i] == '*' && code[i + 1] == '/')) {
                    i++
                }
                i = if (i + 1 < n) i + 2 else n
                builder.addStyle(commentStyle, start, i)
                atLineStart = false
                continue
            }

            // 3. Preprocessor directive at start of line: #include, #define, #ifdef, etc.
            if (atLineStart && ch == '#') {
                val dirMatch = PREPROC_DIRECTIVE_REGEX.matchAt(code, i)
                if (dirMatch != null) {
                    val dirEnd = dirMatch.range.last + 1
                    val directive = dirMatch.groupValues[1]
                    builder.addStyle(preprocStyle, i, dirEnd)
                    i = dirEnd

                    // Skip horizontal whitespace after directive
                    while (i < n && (code[i] == ' ' || code[i] == '\t')) i++

                    if (directive == "include" || directive == "include_next") {
                        // Highlight <header.h> or "header.h"
                        if (i < n && (code[i] == '<' || code[i] == '"')) {
                            val closeCh = if (code[i] == '<') '>' else '"'
                            val headerStart = i
                            i++
                            while (i < n && code[i] != closeCh && code[i] != '\n') i++
                            if (i < n && code[i] == closeCh) i++
                            builder.addStyle(stringStyle, headerStart, i)
                        }
                    } else if (directive == "define" && i < n && isIdentStart(code[i])) {
                        // Highlight macro identifier in #define NAME ...
                        val macroStart = i
                        while (i < n && isIdentPart(code[i])) i++
                        builder.addStyle(constantStyle, macroStart, i)
                    }
                    atLineStart = false
                    continue
                } else {
                    // Bare '#' at start of line
                    builder.addStyle(preprocStyle, i, i + 1)
                    i++
                    atLineStart = false
                    continue
                }
            }

            atLineStart = false

            // 4. C++11 Raw String Literal: R"delim(...)delim"
            if (ch == 'R' && i + 1 < n && code[i + 1] == '"') {
                val rawEnd = tryConsumeRawString(code, i)
                if (rawEnd > i) {
                    builder.addStyle(stringStyle, i, rawEnd)
                    i = rawEnd
                    continue
                }
            }

            // 5. Prefixed or standard string / char literals: "..." / '...' / L"..." / u8"..."
            val literalPrefixLen = stringPrefixLength(code, i)
            if (literalPrefixLen >= 0) {
                val quoteIdx = i + literalPrefixLen
                val quoteChar = code[quoteIdx]
                val litStart = i
                i = quoteIdx + 1
                builder.addStyle(stringStyle, litStart, i)

                while (i < n) {
                    val c = code[i]
                    if (c == '\n') break
                    if (c == '\\' && i + 1 < n) {
                        val escStart = i
                        i = consumeEscape(code, i)
                        builder.addStyle(escapeStyle, escStart, i)
                    } else if (quoteChar == '"' && c == '%' && i + 1 < n) {
                        val fmtEnd = tryConsumePrintfFormat(code, i)
                        if (fmtEnd > i) {
                            builder.addStyle(escapeStyle, i, fmtEnd)
                            i = fmtEnd
                        } else {
                            builder.addStyle(stringStyle, i, i + 1)
                            i++
                        }
                    } else if (c == quoteChar) {
                        builder.addStyle(stringStyle, i, i + 1)
                        i++
                        break
                    } else {
                        val segStart = i
                        while (i < n && code[i] != '\n' && code[i] != '\\' && code[i] != quoteChar && !(quoteChar == '"' && code[i] == '%')) {
                            i++
                        }
                        builder.addStyle(stringStyle, segStart, i)
                    }
                }
                continue
            }

            // 6. Numbers (hex, binary, B0101, float, scientific, integer with suffixes)
            if (ch.isDigit() || (ch == '.' && i + 1 < n && code[i + 1].isDigit())) {
                val numMatch = NUMBER_REGEX.matchAt(code, i)
                if (numMatch != null && numMatch.value.isNotEmpty()) {
                    val numEnd = numMatch.range.last + 1
                    builder.addStyle(numberStyle, i, numEnd)
                    i = numEnd
                    continue
                }
            }

            // 7. Identifiers, Keywords, Types, Constants, Arduino API, Function calls
            if (isIdentStart(ch)) {
                val start = i
                i++
                while (i < n && isIdentPart(code[i])) i++
                val word = code.substring(start, i)

                // Support Arduino binary literals like B10101010
                if (word.length in 2..9 && word[0] == 'B' && word.drop(1).all { it == '0' || it == '1' }) {
                    builder.addStyle(numberStyle, start, i)
                    continue
                }

                // Peek ahead (skipping spaces/tabs) for '(' or '::'
                var look = i
                while (look < n && (code[look] == ' ' || code[look] == '\t')) look++
                val isCall = look < n && code[look] == '('
                val isScopeQualifier = look + 1 < n && code[look] == ':' && code[look + 1] == ':'

                val style = when {
                    word in CPP_KEYWORDS -> keywordStyle
                    word in CPP_ARDUINO_TYPES || isScopeQualifier -> typeStyle
                    word in ARDUINO_CONSTANTS -> constantStyle
                    word in ARDUINO_CORE_API -> apiStyle
                    isCall -> functionStyle
                    else -> null
                }
                if (style != null) {
                    builder.addStyle(style, start, i)
                }
                continue
            }

            // 8. Multi-character operators
            val matchedMultiOp = MULTI_CHAR_OPERATORS.firstOrNull { op ->
                code.regionMatches(i, op, 0, op.length)
            }
            if (matchedMultiOp != null) {
                val end = i + matchedMultiOp.length
                val style = if (matchedMultiOp == "...") punctuationStyle else operatorStyle
                builder.addStyle(style, i, end)
                i = end
                continue
            }

            // 9. Single-character operators & punctuation
            when (ch) {
                '+', '-', '*', '/', '%', '=', '<', '>', '&', '|', '^', '~', '!', '?', ':' -> {
                    builder.addStyle(operatorStyle, i, i + 1)
                }
                '{', '}', '(', ')', '[', ']', ';', ',', '.' -> {
                    builder.addStyle(punctuationStyle, i, i + 1)
                }
            }
            i++
        }

        // 10. Compiler error line highlights
        if (errorLines.isNotEmpty()) {
            var lineStart = 0
            var lineNum = 1
            while (lineStart <= n) {
                val nlIdx = code.indexOf('\n', lineStart)
                val lineEnd = if (nlIdx >= 0) nlIdx else n
                if (lineNum in errorLines && lineEnd > lineStart) {
                    builder.addStyle(
                        SpanStyle(
                            textDecoration = TextDecoration.Underline,
                            background = colors.danger.copy(alpha = 0.16f)
                        ),
                        lineStart,
                        lineEnd
                    )
                }
                if (nlIdx < 0) break
                lineStart = nlIdx + 1
                lineNum++
            }
        }

        // 11. Find-in-editor match highlights
        if (findQuery.isNotEmpty()) {
            var searchIdx = 0
            val matchBg = colors.warning.copy(alpha = 0.28f)
            while (searchIdx < n) {
                val found = code.indexOf(findQuery, searchIdx, ignoreCase = false)
                if (found < 0) break
                builder.addStyle(
                    SpanStyle(
                        background = matchBg,
                        fontWeight = FontWeight.SemiBold
                    ),
                    found,
                    found + findQuery.length
                )
                searchIdx = found + findQuery.length.coerceAtLeast(1)
            }
        }

        // 12. Matching bracket pair highlight near cursor
        if (cursorPos in 0..n) {
            findMatchingBracketPair(code, cursorPos)?.let { (openIdx, closeIdx) ->
                val bracketBg = colors.syntaxApi.copy(alpha = 0.22f)
                val bracketStyle = SpanStyle(
                    color = colors.syntaxApi,
                    background = bracketBg,
                    fontWeight = FontWeight.Bold
                )
                builder.addStyle(bracketStyle, openIdx, openIdx + 1)
                builder.addStyle(bracketStyle, closeIdx, closeIdx + 1)
            }
        }

        return builder.toAnnotatedString()
    }

    private fun isIdentStart(c: Char): Boolean =
        (c in 'a'..'z') || (c in 'A'..'Z') || c == '_'

    private fun isIdentPart(c: Char): Boolean =
        isIdentStart(c) || (c in '0'..'9')

    private fun stringPrefixLength(code: String, idx: Int): Int {
        val n = code.length
        if (idx >= n) return -1
        if (code[idx] == '"' || code[idx] == '\'') return 0
        if (idx + 1 < n && code[idx] in charArrayOf('L', 'u', 'U') && (code[idx + 1] == '"' || code[idx + 1] == '\'')) {
            return 1
        }
        if (idx + 2 < n && code[idx] == 'u' && code[idx + 1] == '8' && (code[idx + 2] == '"' || code[idx + 2] == '\'')) {
            return 2
        }
        return -1
    }

    private fun tryConsumeRawString(code: String, start: Int): Int {
        val openParen = code.indexOf('(', start + 2)
        if (openParen < 0) return -1
        val delim = code.substring(start + 2, openParen)
        if (delim.length > 16 || delim.any { it == ' ' || it == '\t' || it == '\n' || it == ')' || it == '\\' }) {
            return -1
        }
        val closing = ")$delim\""
        val closeIdx = code.indexOf(closing, openParen + 1)
        return if (closeIdx >= 0) closeIdx + closing.length else code.length
    }

    private fun consumeEscape(code: String, backslashIdx: Int): Int {
        val n = code.length
        if (backslashIdx + 1 >= n) return n
        val next = code[backslashIdx + 1]
        return when {
            next == 'x' -> {
                var k = backslashIdx + 2
                while (k < n && code[k].isHexDigit()) k++
                k
            }
            next == 'u' -> (backslashIdx + 6).coerceAtMost(n)
            next == 'U' -> (backslashIdx + 10).coerceAtMost(n)
            next in '0'..'7' -> {
                var k = backslashIdx + 1
                var count = 0
                while (k < n && count < 3 && code[k] in '0'..'7') {
                    k++
                    count++
                }
                k
            }
            else -> backslashIdx + 2
        }
    }

    private fun tryConsumePrintfFormat(code: String, percentIdx: Int): Int {
        val n = code.length
        var k = percentIdx + 1
        if (k < n && code[k] == '%') return k + 1
        while (k < n && code[k] in charArrayOf('-', '+', ' ', '#', '0')) k++
        while (k < n && (code[k].isDigit() || code[k] == '.')) k++
        while (k < n && code[k] in charArrayOf('l', 'h', 'z', 'j', 't')) k++
        return if (k < n && code[k] in "diuoxXfFeEgGaAcspn") k + 1 else -1
    }

    private fun Char.isHexDigit(): Boolean =
        this in '0'..'9' || this in 'a'..'f' || this in 'A'..'F'

    private fun findMatchingBracketPair(code: String, cursorPos: Int): Pair<Int, Int>? {
        val n = code.length
        val candidates = listOfNotNull(
            cursorPos.takeIf { it in 0 until n },
            (cursorPos - 1).takeIf { it in 0 until n }
        )
        for (idx in candidates) {
            val ch = code[idx]
            when (ch) {
                '(', '{', '[' -> {
                    val close = when (ch) {
                        '(' -> ')'
                        '{' -> '}'
                        else -> ']'
                    }
                    var depth = 0
                    for (j in idx until n) {
                        if (code[j] == ch) depth++
                        else if (code[j] == close) {
                            depth--
                            if (depth == 0) return idx to j
                        }
                    }
                }
                ')', '}', ']' -> {
                    val open = when (ch) {
                        ')' -> '('
                        '}' -> '{'
                        else -> '['
                    }
                    var depth = 0
                    for (j in idx downTo 0) {
                        if (code[j] == ch) depth++
                        else if (code[j] == open) {
                            depth--
                            if (depth == 0) return j to idx
                        }
                    }
                }
            }
        }
        return null
    }
}
