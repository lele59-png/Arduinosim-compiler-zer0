package com.zer0.arduinosim.compiler

import com.zer0.arduinosim.model.ArduinoLibrary
import com.zer0.arduinosim.model.BoardDefinition
import com.zer0.arduinosim.model.LibrarySimStatus
import com.zer0.arduinosim.model.SketchFileTab
import kotlin.math.min
import kotlin.math.roundToInt

data class CompileError(
    val file: String,
    val line: Int,
    val column: Int,
    val message: String
)

data class FuncParam(val name: String, val dataType: String)

sealed class ASTNode {
    abstract val line: Int

    data class Program(val body: List<ASTNode>, override val line: Int = 1) : ASTNode()
    data class FuncDecl(
        val name: String,
        val returnType: String,
        val params: List<FuncParam>,
        val body: List<ASTNode>,
        override val line: Int = 1
    ) : ASTNode()

    data class Block(val statements: List<ASTNode>, override val line: Int = 1) : ASTNode()
    data class VarDecl(
        val dataType: String,
        val name: String,
        val init: ASTNode? = null,
        val isArray: Boolean = false,
        val arrayElements: List<ASTNode>? = null,
        val ctorArgs: List<ASTNode>? = null,
        override val line: Int = 1
    ) : ASTNode()

    data class ExprStmt(val expression: ASTNode, override val line: Int = 1) : ASTNode()
    data class If(
        val test: ASTNode,
        val consequent: ASTNode,
        val alternate: ASTNode? = null,
        override val line: Int = 1
    ) : ASTNode()

    data class For(
        val init: ASTNode? = null,
        val test: ASTNode? = null,
        val update: ASTNode? = null,
        val body: ASTNode,
        override val line: Int = 1
    ) : ASTNode()

    data class While(val test: ASTNode, val body: ASTNode, override val line: Int = 1) : ASTNode()
    data class Break(override val line: Int = 1) : ASTNode()
    data class Continue(override val line: Int = 1) : ASTNode()
    data class Return(val argument: ASTNode? = null, override val line: Int = 1) : ASTNode()
    data class Literal(val value: Any, override val line: Int = 1) : ASTNode()
    data class ArrayLiteral(val elements: List<ASTNode>, override val line: Int = 1) : ASTNode()
    data class Identifier(val name: String, override val line: Int = 1) : ASTNode()
    data class Index(val obj: ASTNode, val index: ASTNode, override val line: Int = 1) : ASTNode()
    data class Member(val obj: ASTNode, val property: String, override val line: Int = 1) : ASTNode()
    data class Unary(
        val operator: String,
        val argument: ASTNode,
        val prefix: Boolean,
        override val line: Int = 1
    ) : ASTNode()

    data class Binary(
        val operator: String,
        val left: ASTNode,
        val right: ASTNode,
        override val line: Int = 1
    ) : ASTNode()

    data class Ternary(
        val test: ASTNode,
        val consequent: ASTNode,
        val alternate: ASTNode,
        override val line: Int = 1
    ) : ASTNode()

    data class Assign(
        val operator: String,
        val left: ASTNode,
        val right: ASTNode,
        override val line: Int = 1
    ) : ASTNode()

    data class Call(
        val callee: ASTNode,
        val args: List<ASTNode>,
        override val line: Int = 1
    ) : ASTNode()
}

data class CompileResult(
    val success: Boolean,
    val errors: List<CompileError>,
    val warnings: List<CompileError>,
    val missingLibraries: List<String>,
    val includes: List<String>,
    val defines: Map<String, String>,
    val ast: ASTNode.Program? = null,
    val flashBytes: Int,
    val flashMaxBytes: Int,
    val sramBytes: Int,
    val sramMaxBytes: Int
)

private enum class TokKind { ID, NUM, STR, PUNC, EOF }

private data class Token(
    val kind: TokKind,
    val value: String,
    val line: Int,
    val col: Int
)

private data class IncludeDirective(val header: String, val line: Int)

private data class TokenizeOutput(
    val tokens: List<Token>,
    val includes: List<IncludeDirective>,
    val defines: Map<String, String>
)

private val TYPE_QUALIFIERS = setOf(
    "const", "static", "volatile", "unsigned", "signed", "extern", "inline"
)

private val BASE_TYPES = setOf(
    "void", "int", "long", "short", "float", "double", "bool", "boolean",
    "char", "byte", "word", "String", "size_t", "uint8_t", "uint16_t",
    "uint32_t", "int8_t", "int16_t", "int32_t", "Servo", "LiquidCrystal",
    "LiquidCrystal_I2C", "Adafruit_SSD1306", "DHT", "NewPing", "MFRC522",
    "Keypad", "IRrecv", "decode_results"
)

private val CORE_BUILTIN_HEADERS = setOf(
    "arduino.h", "stdint.h", "stdbool.h", "stddef.h", "math.h",
    "string.h", "stdlib.h", "stdio.h", "avr/pgmspace.h", "avr/io.h",
    "avr/interrupt.h", "esp_wifi.h", "esp_system.h"
)

private val MULTI_CHAR_OPS = listOf(
    "<<=", ">>=", "++", "--", "<=", ">=", "==", "!=", "&&", "||",
    "<<", ">>", "+=", "-=", "*=", "/=", "%=", "&=", "|=", "^=", "->", "::"
)

private fun tokenizeCpp(
    source: String,
    fileName: String,
    errors: MutableList<CompileError>
): TokenizeOutput {
    val tokens = mutableListOf<Token>()
    val includes = mutableListOf<IncludeDirective>()
    val defines = mutableMapOf<String, String>()

    val lines = source.split(Regex("\\r?\\n"))
    val cleanedLines = mutableListOf<String>()
    var inBlockComment = false

    val incRegex = Regex("""^#\s*include\s*[<"]([^>"]+)[>"]""")
    val defRegex = Regex("""^#\s*define\s+([A-Za-z_][A-Za-z0-9_]*)\s*(.*)$""")

    for (raw in lines) {
        val out = StringBuilder()
        var i = 0
        while (i < raw.length) {
            if (inBlockComment) {
                if (raw[i] == '*' && i + 1 < raw.length && raw[i + 1] == '/') {
                    inBlockComment = false
                    out.append("  ")
                    i += 2
                } else {
                    out.append(' ')
                    i++
                }
                continue
            }
            if (raw[i] == '/' && i + 1 < raw.length && raw[i + 1] == '*') {
                inBlockComment = true
                out.append("  ")
                i += 2
                continue
            }
            if (raw[i] == '/' && i + 1 < raw.length && raw[i + 1] == '/') {
                break
            }
            if (raw[i] == '"' || raw[i] == '\'') {
                val q = raw[i]
                out.append(raw[i++])
                while (i < raw.length && raw[i] != q) {
                    if (raw[i] == '\\' && i + 1 < raw.length) {
                        out.append(raw[i++])
                    }
                    out.append(raw[i++])
                }
                if (i < raw.length) out.append(raw[i++])
                continue
            }
            out.append(raw[i++])
        }

        val outStr = out.toString()
        val trimmed = outStr.trim()
        val lineNum = cleanedLines.size + 1
        if (trimmed.startsWith("#")) {
            val incMatch = incRegex.find(trimmed)
            if (incMatch != null) {
                includes.add(IncludeDirective(incMatch.groupValues[1].trim(), lineNum))
            } else {
                val defMatch = defRegex.find(trimmed)
                if (defMatch != null) {
                    defines[defMatch.groupValues[1]] = defMatch.groupValues[2].trim().ifEmpty { "1" }
                }
            }
            cleanedLines.add("")
        } else {
            cleanedLines.add(outStr)
        }
    }

    for (li in cleanedLines.indices) {
        val lineNum = li + 1
        val text = cleanedLines[li]
        var i = 0
        while (i < text.length) {
            val ch = text[i]
            if (ch.isWhitespace()) {
                i++
                continue
            }
            val col = i + 1

            if (ch == '"' || ch == '\'') {
                val q = ch
                i++
                val strVal = StringBuilder()
                var closed = false
                while (i < text.length) {
                    if (text[i] == '\\' && i + 1 < text.length) {
                        when (val esc = text[i + 1]) {
                            'n' -> strVal.append('\n')
                            'r' -> strVal.append('\r')
                            't' -> strVal.append('\t')
                            else -> strVal.append(esc)
                        }
                        i += 2
                        continue
                    }
                    if (text[i] == q) {
                        closed = true
                        i++
                        break
                    }
                    strVal.append(text[i++])
                }
                if (!closed) {
                    errors.add(CompileError(fileName, lineNum, col, "Literal string/aksara tidak ditutup."))
                }
                val tokVal = if (q == '\'') (strVal.firstOrNull()?.code ?: 0).toString() else strVal.toString()
                tokens.add(Token(TokKind.STR, tokVal, lineNum, col))
                continue
            }

            if (ch.isDigit() || (ch == '.' && i + 1 < text.length && text[i + 1].isDigit())) {
                var j = i
                if (text[j] == '0' && j + 1 < text.length && (text[j + 1] == 'x' || text[j + 1] == 'X')) {
                    j += 2
                    while (j < text.length && text[j].lowercaseChar() in "0123456789abcdef") j++
                } else if (text[j] == '0' && j + 1 < text.length && (text[j + 1] == 'b' || text[j + 1] == 'B')) {
                    j += 2
                    while (j < text.length && (text[j] == '0' || text[j] == '1')) j++
                } else {
                    while (j < text.length && (text[j].isDigit() || text[j] == '.')) j++
                    if (j < text.length && (text[j] == 'e' || text[j] == 'E')) {
                        j++
                        if (j < text.length && (text[j] == '+' || text[j] == '-')) j++
                        while (j < text.length && text[j].isDigit()) j++
                    }
                }
                while (j < text.length && text[j] in "uUlLfF") j++
                tokens.add(Token(TokKind.NUM, text.substring(i, j), lineNum, col))
                i = j
                continue
            }

            if (ch.isLetter() || ch == '_') {
                var j = i
                while (j < text.length && (text[j].isLetterOrDigit() || text[j] == '_')) j++
                tokens.add(Token(TokKind.ID, text.substring(i, j), lineNum, col))
                i = j
                continue
            }

            val matchedOp = MULTI_CHAR_OPS.firstOrNull { text.startsWith(it, i) }
            if (matchedOp != null) {
                tokens.add(Token(TokKind.PUNC, matchedOp, lineNum, col))
                i += matchedOp.length
                continue
            }

            tokens.add(Token(TokKind.PUNC, ch.toString(), lineNum, col))
            i++
        }
    }

    tokens.add(Token(TokKind.EOF, "", maxOf(1, lines.size), 1))
    return TokenizeOutput(tokens, includes, defines)
}

private class Parser(
    private val tokens: List<Token>,
    private val fileName: String,
    private val errors: MutableList<CompileError>,
    private val extraTypes: Set<String>
) {
    private var pos = 0

    private fun cur(): Token = tokens.getOrElse(pos) { tokens.last() }

    private fun next(): Token {
        val t = cur()
        if (t.kind != TokKind.EOF) pos++
        return t
    }

    private fun matchPunc(valStr: String): Boolean {
        if (cur().kind == TokKind.PUNC && cur().value == valStr) {
            next()
            return true
        }
        return false
    }

    private fun matchId(valStr: String): Boolean {
        if (cur().kind == TokKind.ID && cur().value == valStr) {
            next()
            return true
        }
        return false
    }

    private fun expectPunc(valStr: String, msg: String? = null): Boolean {
        if (matchPunc(valStr)) return true
        val t = cur()
        errors.add(
            CompileError(
                fileName, t.line, t.col,
                msg ?: "Dijangka '$valStr' sebelum '${t.value.ifEmpty { "EOF" }}'."
            )
        )
        return false
    }

    private fun isTypeStart(idx: Int = pos): Boolean {
        val t = tokens.getOrNull(idx) ?: return false
        if (t.kind != TokKind.ID) return false
        return t.value in TYPE_QUALIFIERS || t.value in BASE_TYPES || t.value in extraTypes
    }

    private fun parseTypeName(): String {
        val parts = mutableListOf<String>()
        while (cur().kind == TokKind.ID && cur().value in TYPE_QUALIFIERS) {
            parts.add(next().value)
        }
        if (cur().kind == TokKind.ID) {
            val base = next().value
            parts.add(base)
            if ((base == "unsigned" || base == "long" || base == "short") &&
                cur().kind == TokKind.ID && cur().value in BASE_TYPES
            ) {
                parts.add(next().value)
            }
        }
        while (matchPunc("*") || matchPunc("&")) {
            // pointer or reference suffix
        }
        return parts.joinToString(" ").ifEmpty { "int" }
    }

    fun parseProgram(): ASTNode.Program {
        val body = mutableListOf<ASTNode>()
        while (cur().kind != TokKind.EOF) {
            try {
                if (matchPunc(";")) continue
                if (matchId("struct") || matchId("class") || matchId("enum")) {
                    skipBraceOrSemi()
                    continue
                }
                if (matchId("typedef") || matchId("using")) {
                    skipToSemi()
                    continue
                }

                if (isTypeStart()) {
                    val savedPos = pos
                    val line = cur().line
                    val typeName = parseTypeName()
                    if (cur().kind != TokKind.ID) {
                        pos = savedPos
                        val t = next()
                        errors.add(
                            CompileError(
                                fileName, t.line, t.col,
                                "Pengisytiharan tidak sah berhampiran '${t.value}'."
                            )
                        )
                        continue
                    }
                    val nameTok = next()
                    if (cur().kind == TokKind.PUNC && cur().value == "(" && looksLikeFuncDecl()) {
                        body.add(parseFuncDecl(typeName, nameTok.value, line))
                        continue
                    }
                    body.addAll(parseVarDeclRest(typeName, nameTok.value, line, true))
                    continue
                }

                parseStatement()?.let { body.add(it) }
            } catch (_: Exception) {
                synchronize()
            }
        }
        return ASTNode.Program(body)
    }

    private fun looksLikeFuncDecl(): Boolean {
        if (cur().value != "(") return false
        var depth = 0
        var j = pos
        while (j < tokens.size && tokens[j].kind != TokKind.EOF) {
            val tok = tokens[j]
            if (tok.kind == TokKind.PUNC) {
                if (tok.value == "(") depth++
                else if (tok.value == ")") {
                    depth--
                    if (depth == 0) {
                        val after = tokens.getOrNull(j + 1)
                        return after != null && after.kind == TokKind.PUNC && after.value == "{"
                    }
                }
            }
            j++
        }
        return false
    }

    private fun parseFuncDecl(returnType: String, name: String, line: Int): ASTNode.FuncDecl {
        expectPunc("(")
        val params = mutableListOf<FuncParam>()
        while (cur().kind != TokKind.EOF && !(cur().kind == TokKind.PUNC && cur().value == ")")) {
            val pType = parseTypeName()
            val pName = if (cur().kind == TokKind.ID) next().value else "arg${params.size}"
            if (matchPunc("[")) {
                while (cur().kind != TokKind.EOF && !matchPunc("]")) next()
            }
            params.add(FuncParam(pName, pType))
            if (!matchPunc(",")) break
        }
        expectPunc(")")
        val block = parseBlock()
        return ASTNode.FuncDecl(name, returnType, params, block.statements, line)
    }

    private fun parseVarDeclRest(
        dataType: String,
        firstName: String,
        line: Int,
        expectSemi: Boolean
    ): List<ASTNode.VarDecl> {
        val out = mutableListOf<ASTNode.VarDecl>()
        var curName = firstName
        while (true) {
            var isArray = false
            var arrayElements: List<ASTNode>? = null
            var ctorArgs: List<ASTNode>? = null
            var init: ASTNode? = null

            if (matchPunc("(")) {
                val args = mutableListOf<ASTNode>()
                while (cur().kind != TokKind.EOF && !(cur().kind == TokKind.PUNC && cur().value == ")")) {
                    args.add(parseExpr())
                    if (!matchPunc(",")) break
                }
                expectPunc(")")
                ctorArgs = args
            } else {
                while (matchPunc("[")) {
                    isArray = true
                    if (!(cur().kind == TokKind.PUNC && cur().value == "]")) {
                        parseExpr()
                    }
                    expectPunc("]")
                }

                if (matchPunc("=")) {
                    if (matchPunc("{")) {
                        isArray = true
                        val elems = mutableListOf<ASTNode>()
                        while (cur().kind != TokKind.EOF && !(cur().kind == TokKind.PUNC && cur().value == "}")) {
                            elems.add(parseExpr())
                            if (!matchPunc(",")) break
                        }
                        expectPunc("}")
                        arrayElements = elems
                    } else {
                        init = parseExpr()
                    }
                }
            }

            out.add(ASTNode.VarDecl(dataType, curName, init, isArray, arrayElements, ctorArgs, line))
            if (matchPunc(",") && cur().kind == TokKind.ID) {
                curName = next().value
                continue
            }
            break
        }
        if (expectSemi) {
            expectPunc(";", "Dijangka ';' selepas pengisytiharan '$firstName'.")
        }
        return out
    }

    private fun parseBlock(): ASTNode.Block {
        val line = cur().line
        expectPunc("{")
        val stmts = mutableListOf<ASTNode>()
        while (cur().kind != TokKind.EOF && !(cur().kind == TokKind.PUNC && cur().value == "}")) {
            val beforePos = pos
            parseStatement()?.let { stmts.add(it) }
            if (pos == beforePos) next()
        }
        expectPunc("}", "Dijangka '}' untuk menutup blok kod.")
        return ASTNode.Block(stmts, line)
    }

    private fun parseStatement(): ASTNode? {
        if (cur().kind == TokKind.EOF) return null
        if (matchPunc(";")) return null
        val line = cur().line

        if (cur().kind == TokKind.PUNC && cur().value == "{") {
            return parseBlock()
        }
        if (matchId("if")) {
            expectPunc("(")
            val test = parseExpr()
            expectPunc(")")
            val consequent = parseStatement() ?: ASTNode.Block(emptyList(), line)
            val alternate = if (matchId("else")) parseStatement() ?: ASTNode.Block(emptyList(), line) else null
            return ASTNode.If(test, consequent, alternate, line)
        }
        if (matchId("for")) {
            expectPunc("(")
            val init: ASTNode? = if (!matchPunc(";")) {
                val res = if (isTypeStart()) {
                    val dt = parseTypeName()
                    val nm = if (cur().kind == TokKind.ID) next().value else "i"
                    parseVarDeclRest(dt, nm, line, false).firstOrNull()
                } else {
                    parseExpr()
                }
                expectPunc(";")
                res
            } else null

            val test: ASTNode? = if (!matchPunc(";")) {
                val res = parseExpr()
                expectPunc(";")
                res
            } else null

            val update: ASTNode? = if (!(cur().kind == TokKind.PUNC && cur().value == ")")) {
                parseExpr()
            } else null

            expectPunc(")")
            val body = parseStatement() ?: ASTNode.Block(emptyList(), line)
            return ASTNode.For(init, test, update, body, line)
        }
        if (matchId("while")) {
            expectPunc("(")
            val test = parseExpr()
            expectPunc(")")
            val body = parseStatement() ?: ASTNode.Block(emptyList(), line)
            return ASTNode.While(test, body, line)
        }
        if (matchId("do")) {
            val body = parseStatement() ?: ASTNode.Block(emptyList(), line)
            matchId("while")
            expectPunc("(")
            val test = parseExpr()
            expectPunc(")")
            expectPunc(";")
            return ASTNode.While(test, body, line)
        }
        if (matchId("switch")) {
            return parseSwitchAsIf(line)
        }
        if (matchId("break")) {
            expectPunc(";")
            return ASTNode.Break(line)
        }
        if (matchId("continue")) {
            expectPunc(";")
            return ASTNode.Continue(line)
        }
        if (matchId("return")) {
            val arg = if (!(cur().kind == TokKind.PUNC && cur().value == ";")) parseExpr() else null
            expectPunc(";")
            return ASTNode.Return(arg, line)
        }
        if (isTypeStart()) {
            val dt = parseTypeName()
            if (cur().kind == TokKind.ID) {
                val nm = next().value
                val decls = parseVarDeclRest(dt, nm, line, true)
                return if (decls.size == 1) decls.first() else ASTNode.Block(decls, line)
            }
        }
        val expr = parseExpr()
        expectPunc(";", "Dijangka ';' pada akhir penyataan.")
        return ASTNode.ExprStmt(expr, line)
    }

    private fun parseSwitchAsIf(line: Int): ASTNode {
        expectPunc("(")
        val disc = parseExpr()
        expectPunc(")")
        expectPunc("{")

        class Branch(val test: ASTNode?, val stmts: MutableList<ASTNode> = mutableListOf())
        val branches = mutableListOf<Branch>()
        var current: Branch? = null

        while (cur().kind != TokKind.EOF && !(cur().kind == TokKind.PUNC && cur().value == "}")) {
            if (matchId("case")) {
                val valExpr = parseExpr()
                expectPunc(":")
                current = Branch(ASTNode.Binary("==", disc, valExpr, line))
                branches.add(current)
            } else if (matchId("default")) {
                expectPunc(":")
                current = Branch(null)
                branches.add(current)
            } else {
                val st = parseStatement()
                if (st != null && current != null && st !is ASTNode.Break) {
                    current.stmts.add(st)
                }
            }
        }
        expectPunc("}")

        var chain: ASTNode = ASTNode.Block(emptyList(), line)
        for (i in branches.indices.reversed()) {
            val b = branches[i]
            val block = ASTNode.Block(b.stmts, line)
            chain = if (b.test == null) block else ASTNode.If(b.test, block, chain, line)
        }
        return chain
    }

    private fun parseExpr(): ASTNode = parseAssign()

    private fun parseAssign(): ASTNode {
        val left = parseTernary()
        val c = cur()
        if (c.kind == TokKind.PUNC && c.value in setOf("=", "+=", "-=", "*=", "/=", "%=")) {
            val op = next().value
            val right = parseAssign()
            return ASTNode.Assign(op, left, right, c.line)
        }
        return left
    }

    private fun parseTernary(): ASTNode {
        val test = parseLogicalOr()
        if (matchPunc("?")) {
            val line = cur().line
            val consequent = parseExpr()
            expectPunc(":")
            val alternate = parseTernary()
            return ASTNode.Ternary(test, consequent, alternate, line)
        }
        return test
    }

    private fun parseLogicalOr(): ASTNode {
        var left = parseLogicalAnd()
        while (cur().kind == TokKind.PUNC && cur().value == "||") {
            val op = next().value
            val right = parseLogicalAnd()
            left = ASTNode.Binary(op, left, right, left.line)
        }
        return left
    }

    private fun parseLogicalAnd(): ASTNode {
        var left = parseBitOr()
        while (cur().kind == TokKind.PUNC && cur().value == "&&") {
            val op = next().value
            val right = parseBitOr()
            left = ASTNode.Binary(op, left, right, left.line)
        }
        return left
    }

    private fun parseBitOr(): ASTNode {
        var left = parseBitXor()
        while (cur().kind == TokKind.PUNC && cur().value == "|") {
            val op = next().value
            val right = parseBitXor()
            left = ASTNode.Binary(op, left, right, left.line)
        }
        return left
    }

    private fun parseBitXor(): ASTNode {
        var left = parseBitAnd()
        while (cur().kind == TokKind.PUNC && cur().value == "^") {
            val op = next().value
            val right = parseBitAnd()
            left = ASTNode.Binary(op, left, right, left.line)
        }
        return left
    }

    private fun parseBitAnd(): ASTNode {
        var left = parseEquality()
        while (cur().kind == TokKind.PUNC && cur().value == "&") {
            val op = next().value
            val right = parseEquality()
            left = ASTNode.Binary(op, left, right, left.line)
        }
        return left
    }

    private fun parseEquality(): ASTNode {
        var left = parseRelational()
        while (cur().kind == TokKind.PUNC && (cur().value == "==" || cur().value == "!=")) {
            val op = next().value
            val right = parseRelational()
            left = ASTNode.Binary(op, left, right, left.line)
        }
        return left
    }

    private fun parseRelational(): ASTNode {
        var left = parseShift()
        while (cur().kind == TokKind.PUNC && cur().value in setOf("<", "<=", ">", ">=")) {
            val op = next().value
            val right = parseShift()
            left = ASTNode.Binary(op, left, right, left.line)
        }
        return left
    }

    private fun parseShift(): ASTNode {
        var left = parseAdditive()
        while (cur().kind == TokKind.PUNC && (cur().value == "<<" || cur().value == ">>")) {
            val op = next().value
            val right = parseAdditive()
            left = ASTNode.Binary(op, left, right, left.line)
        }
        return left
    }

    private fun parseAdditive(): ASTNode {
        var left = parseMultiplicative()
        while (cur().kind == TokKind.PUNC && (cur().value == "+" || cur().value == "-")) {
            val op = next().value
            val right = parseMultiplicative()
            left = ASTNode.Binary(op, left, right, left.line)
        }
        return left
    }

    private fun parseMultiplicative(): ASTNode {
        var left = parseUnary()
        while (cur().kind == TokKind.PUNC && (cur().value == "*" || cur().value == "/" || cur().value == "%")) {
            val op = next().value
            val right = parseUnary()
            left = ASTNode.Binary(op, left, right, left.line)
        }
        return left
    }

    private fun parseUnary(): ASTNode {
        val c = cur()
        if (c.kind == TokKind.PUNC && c.value == "(" && isTypeStart(pos + 1)) {
            val saved = pos
            next()
            parseTypeName()
            if (matchPunc(")")) {
                return parseUnary()
            }
            pos = saved
        }
        if (c.kind == TokKind.PUNC && c.value in setOf("!", "-", "+", "~", "++", "--", "&", "*")) {
            val op = next().value
            val arg = parseUnary()
            return ASTNode.Unary(op, arg, prefix = true, line = c.line)
        }
        return parsePostfix()
    }

    private fun parsePostfix(): ASTNode {
        var expr = parsePrimary()
        while (true) {
            val c = cur()
            if (matchPunc("(")) {
                val args = mutableListOf<ASTNode>()
                while (cur().kind != TokKind.EOF && !(cur().kind == TokKind.PUNC && cur().value == ")")) {
                    args.add(parseExpr())
                    if (!matchPunc(",")) break
                }
                expectPunc(")")
                expr = ASTNode.Call(expr, args, c.line)
                continue
            }
            if (matchPunc("[")) {
                val idx = parseExpr()
                expectPunc("]")
                expr = ASTNode.Index(expr, idx, c.line)
                continue
            }
            if (matchPunc(".") || matchPunc("->") || matchPunc("::")) {
                val prop = if (cur().kind == TokKind.ID) next().value else ""
                expr = ASTNode.Member(expr, prop, c.line)
                continue
            }
            if (c.kind == TokKind.PUNC && (c.value == "++" || c.value == "--")) {
                val op = next().value
                expr = ASTNode.Unary(op, expr, prefix = false, line = c.line)
                continue
            }
            break
        }
        return expr
    }

    private fun parsePrimary(): ASTNode {
        val c = cur()
        if (c.kind == TokKind.NUM) {
            next()
            val cleaned = c.value.replace(Regex("[uUlLfF]+$"), "")
            val numVal: Double = when {
                cleaned.startsWith("0b", ignoreCase = true) ->
                    cleaned.drop(2).toLongOrNull(2)?.toDouble() ?: 0.0
                cleaned.startsWith("0x", ignoreCase = true) ->
                    cleaned.drop(2).toLongOrNull(16)?.toDouble() ?: 0.0
                else -> cleaned.toDoubleOrNull() ?: 0.0
            }
            return ASTNode.Literal(numVal, c.line)
        }
        if (c.kind == TokKind.STR) {
            next()
            return ASTNode.Literal(c.value, c.line)
        }
        if (c.kind == TokKind.ID) {
            next()
            return when (c.value) {
                "true" -> ASTNode.Literal(true, c.line)
                "false" -> ASTNode.Literal(false, c.line)
                "NULL", "nullptr" -> ASTNode.Literal(0.0, c.line)
                else -> ASTNode.Identifier(c.value, c.line)
            }
        }
        if (matchPunc("(")) {
            val expr = parseExpr()
            expectPunc(")")
            return expr
        }
        if (matchPunc("{")) {
            val elems = mutableListOf<ASTNode>()
            while (cur().kind != TokKind.EOF && !(cur().kind == TokKind.PUNC && cur().value == "}")) {
                elems.add(parseExpr())
                if (!matchPunc(",")) break
            }
            expectPunc("}")
            return ASTNode.ArrayLiteral(elems, c.line)
        }

        errors.add(CompileError(fileName, c.line, c.col, "Token tidak dijangka '${c.value.ifEmpty { "EOF" }}'."))
        next()
        return ASTNode.Literal(0.0, c.line)
    }

    private fun skipToSemi() {
        while (cur().kind != TokKind.EOF && !matchPunc(";")) next()
    }

    private fun skipBraceOrSemi() {
        while (cur().kind != TokKind.EOF) {
            if (matchPunc(";")) return
            if (matchPunc("{")) {
                var depth = 1
                while (cur().kind != TokKind.EOF && depth > 0) {
                    if (matchPunc("{")) depth++
                    else if (matchPunc("}")) depth--
                    else next()
                }
                matchPunc(";")
                return
            }
            next()
        }
    }

    private fun synchronize() {
        while (cur().kind != TokKind.EOF) {
            if (matchPunc(";")) return
            if (cur().kind == TokKind.PUNC && cur().value == "}") return
            next()
        }
    }
}

fun compileArduinoSketch(
    files: List<SketchFileTab>,
    board: BoardDefinition,
    libraries: List<ArduinoLibrary>
): CompileResult {
    val errors = mutableListOf<CompileError>()
    val warnings = mutableListOf<CompileError>()
    val allIncludes = mutableListOf<String>()
    val missingLibraries = mutableListOf<String>()
    val defines = mutableMapOf<String, String>()

    val localHeaderNames = files.map { it.name.lowercase() }.toSet()
    val extraTypes = libraries.map { it.name.replace(Regex("\\s+"), "_") }.toSet()
    val programBodies = mutableListOf<ASTNode>()

    for (file in files) {
        val tokRes = tokenizeCpp(file.content, file.name, errors)
        defines.putAll(tokRes.defines)

        for (inc in tokRes.includes) {
            if (!allIncludes.contains(inc.header)) {
                allIncludes.add(inc.header)
            }
            val lower = inc.header.lowercase()
            if (lower in CORE_BUILTIN_HEADERS || lower in localHeaderNames) continue

            val matchedLib = libraries.find { lib ->
                lib.headers.any { it.equals(inc.header, ignoreCase = true) }
            }
            if (matchedLib != null) {
                if (!matchedLib.installed && !missingLibraries.contains(inc.header)) {
                    missingLibraries.add(inc.header)
                    warnings.add(
                        CompileError(
                            file.name, inc.line, 1,
                            "Library '${matchedLib.name}' (${inc.header}) belum dipasang."
                        )
                    )
                } else if (matchedLib.simStatus == LibrarySimStatus.UNSUPPORTED) {
                    warnings.add(
                        CompileError(
                            file.name, inc.line, 1,
                            "Library '${matchedLib.name}' disokong untuk papan asal sahaja (stub dalam simulator)."
                        )
                    )
                }
            } else if (!missingLibraries.contains(inc.header)) {
                missingLibraries.add(inc.header)
                warnings.add(
                    CompileError(
                        file.name, inc.line, 1,
                        "Header '${inc.header}' tiada dalam senarai library terpasang."
                    )
                )
            }
        }

        val parser = Parser(tokRes.tokens, file.name, errors, extraTypes)
        val parsed = parser.parseProgram()
        programBodies.addAll(parsed.body)
    }

    val combinedAst = ASTNode.Program(programBodies)
    val funcNames = programBodies.filterIsInstance<ASTNode.FuncDecl>().map { it.name }.toSet()
    val mainFile = files.firstOrNull()?.name ?: "sketch.ino"

    if (!funcNames.contains("setup")) {
        errors.add(CompileError(mainFile, 1, 1, "Fungsi wajib 'void setup()' tidak ditemui."))
    }
    if (!funcNames.contains("loop")) {
        errors.add(CompileError(mainFile, 1, 1, "Fungsi wajib 'void loop()' tidak ditemui."))
    }

    if (board.family == "esp32") {
        val inputOnly = setOf("34", "35", "36", "39")
        fun visit(node: ASTNode) {
            if (node is ASTNode.Call && node.callee is ASTNode.Identifier) {
                val fn = node.callee.name
                val arg0 = node.args.firstOrNull()
                if ((fn == "digitalWrite" || fn == "analogWrite") && arg0 is ASTNode.Literal) {
                    val pinNum = (arg0.value as? Double)?.toInt()?.toString() ?: arg0.value.toString()
                    if (pinNum in inputOnly) {
                        warnings.add(
                            CompileError(
                                mainFile, node.line, 1,
                                "ESP32 GPIO$pinNum ialah pin Input Sahaja (ADC) — tidak menyokong output."
                            )
                        )
                    }
                }
            }
            when (node) {
                is ASTNode.Program -> node.body.forEach(::visit)
                is ASTNode.FuncDecl -> node.body.forEach(::visit)
                is ASTNode.Block -> node.statements.forEach(::visit)
                is ASTNode.ExprStmt -> visit(node.expression)
                is ASTNode.If -> {
                    visit(node.test); visit(node.consequent); node.alternate?.let(::visit)
                }
                is ASTNode.For -> {
                    node.init?.let(::visit); node.test?.let(::visit); node.update?.let(::visit); visit(node.body)
                }
                is ASTNode.While -> {
                    visit(node.test); visit(node.body)
                }
                is ASTNode.Return -> node.argument?.let(::visit)
                is ASTNode.VarDecl -> {
                    node.init?.let(::visit)
                    node.arrayElements?.forEach(::visit)
                    node.ctorArgs?.forEach(::visit)
                }
                is ASTNode.Assign -> {
                    visit(node.left); visit(node.right)
                }
                is ASTNode.Binary -> {
                    visit(node.left); visit(node.right)
                }
                is ASTNode.Ternary -> {
                    visit(node.test); visit(node.consequent); visit(node.alternate)
                }
                is ASTNode.Unary -> visit(node.argument)
                is ASTNode.Call -> {
                    visit(node.callee); node.args.forEach(::visit)
                }
                is ASTNode.Index -> {
                    visit(node.obj); visit(node.index)
                }
                is ASTNode.Member -> visit(node.obj)
                is ASTNode.ArrayLiteral -> node.elements.forEach(::visit)
                else -> {}
            }
        }
        visit(combinedAst)
    }

    val totalChars = files.sumOf { it.content.length }
    val baseOverhead = when (board.family) {
        "esp32" -> 245760
        "other" -> 14200
        else -> 1080
    }
    val codeSize = (totalChars * 2.4 + programBodies.size * 44).roundToInt()
    val flashBytes = min(board.flashKB * 1024, baseOverhead + codeSize)

    val baseSram = if (board.family == "esp32") 28400 else 188
    val varCount = programBodies.count { it is ASTNode.VarDecl }
    val sramBytes = min(board.sramKB * 1024, baseSram + varCount * 18 + allIncludes.size * 24)

    return CompileResult(
        success = errors.isEmpty(),
        errors = errors,
        warnings = warnings,
        missingLibraries = missingLibraries,
        includes = allIncludes,
        defines = defines,
        ast = combinedAst,
        flashBytes = flashBytes,
        flashMaxBytes = board.flashKB * 1024,
        sramBytes = sramBytes,
        sramMaxBytes = board.sramKB * 1024
    )
}
