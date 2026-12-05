package com.zer0.arduinosim.sim

import com.zer0.arduinosim.compiler.ASTNode
import com.zer0.arduinosim.model.BoardDefinition
import com.zer0.arduinosim.model.PlacedComponent
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToInt
import kotlin.math.roundToLong
import kotlin.math.sin
import kotlin.math.sqrt
import kotlin.random.Random

data class SerialOutputLine(
    val id: Long,
    val text: String,
    val timestampMs: Long,
    val isPlotNumeric: Boolean = false
)

interface SimulatorHardwareBridge {
    val board: BoardDefinition
    fun getNetlist(): NetlistResult
    fun getComponents(): List<PlacedComponent>
    fun onSerialPrint(chunk: String, isNewline: Boolean)
    fun consumeSerialByte(): Int
    fun serialAvailable(): Int
}

private class BreakSignal : Throwable()
private class ContinueSignal : Throwable()
private class ReturnSignal(val value: Any?) : Throwable()

data class ArduinoObjectInstance(
    val className: String,
    var pin: String? = null,
    val pins: List<String> = emptyList(),
    var cols: Int = 16,
    var rows: Int = 2,
    var cursorCol: Int = 0,
    var cursorRow: Int = 0
)

class ArduinoVM(
    private val ast: ASTNode,
    private val defines: Map<String, String>,
    private val bridge: SimulatorHardwareBridge
) {
    var running: Boolean = false
    var paused: Boolean = false
    var simTimeMs: Double = 0.0
    var currentLine: Int = 1
    var setupDone: Boolean = false

    val pinStates = LinkedHashMap<String, BoardPinElectricalState>()
    val servoAnglesByPin = LinkedHashMap<String, Double>()
    val buzzerStateByPin = LinkedHashMap<String, BuzzerState>()
    var lcdI2cState = LcdDisplayState()
    var lcdParallelState = LcdDisplayState()
    var oledLines: List<String> = emptyList()

    private var globalEnv = HashMap<String, Any?>()
    private val functions = HashMap<String, ASTNode.FuncDecl>()
    private var activeIter: Iterator<Unit>? = null
    private var waitUntilMs: Double = 0.0
    private var serialLineBuffer: String = ""
    private var oledCursorRow: Int = 0
    private var rfidConsumeLatch: Boolean = false

    init {
        reset()
    }

    fun reset() {
        simTimeMs = 0.0
        waitUntilMs = 0.0
        setupDone = false
        currentLine = 1
        serialLineBuffer = ""
        oledCursorRow = 0
        rfidConsumeLatch = false
        pinStates.clear()
        servoAnglesByPin.clear()
        buzzerStateByPin.clear()
        lcdI2cState = LcdDisplayState()
        lcdParallelState = LcdDisplayState()
        oledLines = emptyList()
        globalEnv.clear()
        functions.clear()

        // Seed standard Arduino constants
        globalEnv["HIGH"] = 1.0
        globalEnv["LOW"] = 0.0
        globalEnv["INPUT"] = 0.0
        globalEnv["OUTPUT"] = 1.0
        globalEnv["INPUT_PULLUP"] = 2.0
        globalEnv["LED_BUILTIN"] = bridge.board.ledBuiltin.toDoubleOrNull() ?: bridge.board.ledBuiltin
        globalEnv["DHT11"] = 11.0
        globalEnv["DHT22"] = 22.0
        globalEnv["SSD1306_SWITCHCAPVCC"] = 2.0
        globalEnv["WHITE"] = 1.0

        for (aPin in bridge.board.analogPins) {
            globalEnv[aPin] = aPin
        }

        for (dPin in bridge.board.dacPins) {
            if (dPin.isNotEmpty() && (dPin[0].isLetter() || dPin[0] == '_')) {
                globalEnv[dPin] = dPin
            }
        }

        for ((k, v) in defines) {
            val num = v.toDoubleOrNull()
            globalEnv[k] = num ?: v.trim().removeSurrounding("\"")
        }

        if (ast is ASTNode.Program) {
            for (node in ast.body) {
                if (node is ASTNode.FuncDecl) {
                    functions[node.name] = node
                }
            }
        }

        activeIter = sequence { mainCoroutine() }.iterator()
    }

    fun tick(deltaMs: Double) {
        val iter = activeIter ?: return
        if (!running || paused) return
        simTimeMs += deltaMs
        if (simTimeMs < waitUntilMs) return

        var budget = 2500
        while (budget-- > 0) {
            if (simTimeMs < waitUntilMs) break
            if (!iter.hasNext()) {
                running = false
                break
            }
            iter.next()
        }
    }

    fun stepOnce() {
        val iter = activeIter ?: return
        if (waitUntilMs > simTimeMs) {
            simTimeMs = waitUntilMs
        }
        for (i in 0 until 40) {
            if (!iter.hasNext()) break
            iter.next()
            if (waitUntilMs > simTimeMs) break
        }
    }

    private suspend fun SequenceScope<Unit>.mainCoroutine() {
        val baseScopes = listOf(globalEnv)
        if (ast is ASTNode.Program) {
            for (node in ast.body) {
                if (node is ASTNode.VarDecl) {
                    execVarDecl(node, baseScopes)
                }
            }
        }

        val setupFn = functions["setup"]
        if (setupFn != null) {
            execBlock(setupFn.body, baseScopes)
        }
        setupDone = true

        val loopFn = functions["loop"]
        while (loopFn != null) {
            execBlock(loopFn.body, baseScopes)
            if (waitUntilMs <= simTimeMs) {
                waitUntilMs = simTimeMs + 16.0
            }
            yield(Unit)
        }
    }

    private fun lookup(name: String, scopes: List<MutableMap<String, Any?>>): Any? {
        for (i in scopes.indices.reversed()) {
            if (scopes[i].containsKey(name)) return scopes[i][name]
        }
        return null
    }

    private fun assignVar(name: String, value: Any?, scopes: List<MutableMap<String, Any?>>) {
        for (i in scopes.indices.reversed()) {
            if (scopes[i].containsKey(name)) {
                scopes[i][name] = value
                return
            }
        }
        scopes.last()[name] = value
    }

    private suspend fun SequenceScope<Unit>.execBlock(
        statements: List<ASTNode>,
        scopes: List<MutableMap<String, Any?>>
    ) {
        val local = HashMap<String, Any?>()
        val nextScopes = scopes + local
        for (stmt in statements) {
            execStmt(stmt, nextScopes)
        }
    }

    private suspend fun SequenceScope<Unit>.execVarDecl(
        node: ASTNode.VarDecl,
        scopes: List<MutableMap<String, Any?>>
    ) {
        val target = scopes.last()
        if (node.ctorArgs != null) {
            val evaluatedArgs = ArrayList<Any?>(node.ctorArgs.size)
            for (a in node.ctorArgs) {
                evaluatedArgs.add(evalExpr(a, scopes))
            }
            val pins = evaluatedArgs.map { asPinString(it) }
            val cols = asNumber(evaluatedArgs.getOrNull(1)).toInt().let { if (it > 0) it else 16 }
            val rows = asNumber(evaluatedArgs.getOrNull(2)).toInt().let { if (it > 0) it else 2 }
            val obj = ArduinoObjectInstance(
                className = node.dataType,
                pins = pins,
                pin = evaluatedArgs.firstOrNull()?.let { asPinString(it) },
                cols = cols,
                rows = rows,
                cursorCol = 0,
                cursorRow = 0
            )
            target[node.name] = obj
            return
        }

        if (node.isArray) {
            val arr = ArrayList<Any?>()
            if (node.arrayElements != null) {
                for (el in node.arrayElements) {
                    arr.add(evalExpr(el, scopes))
                }
            }
            target[node.name] = arr
            return
        }

        var value: Any? = if (node.dataType == "String") "" else 0.0
        if (node.init != null) {
            value = evalExpr(node.init, scopes)
        }
        target[node.name] = value
    }

    private suspend fun SequenceScope<Unit>.execStmt(
        node: ASTNode,
        scopes: List<MutableMap<String, Any?>>
    ) {
        if (node.line > 0) {
            currentLine = node.line
        }
        yield(Unit)

        when (node) {
            is ASTNode.Block -> execBlock(node.statements, scopes)
            is ASTNode.VarDecl -> execVarDecl(node, scopes)
            is ASTNode.ExprStmt -> evalExpr(node.expression, scopes)
            is ASTNode.If -> {
                val cond = evalExpr(node.test, scopes)
                if (isTruthy(cond)) {
                    execStmt(node.consequent, scopes)
                } else if (node.alternate != null) {
                    execStmt(node.alternate, scopes)
                }
            }
            is ASTNode.For -> {
                val forScope = HashMap<String, Any?>()
                val nextScopes = scopes + forScope
                val init = node.init
                if (init != null) {
                    if (init is ASTNode.VarDecl) {
                        execVarDecl(init, nextScopes)
                    } else {
                        evalExpr(init, nextScopes)
                    }
                }
                var guard = 0
                while (guard++ < 5000) {
                    if (node.test != null) {
                        val ok = evalExpr(node.test, nextScopes)
                        if (!isTruthy(ok)) break
                    }
                    try {
                        execStmt(node.body, nextScopes)
                    } catch (_: BreakSignal) {
                        break
                    } catch (_: ContinueSignal) {
                        // continue to update
                    }
                    if (node.update != null) {
                        evalExpr(node.update, nextScopes)
                    }
                }
            }
            is ASTNode.While -> {
                var guard = 0
                while (guard++ < 5000) {
                    val ok = evalExpr(node.test, scopes)
                    if (!isTruthy(ok)) break
                    try {
                        execStmt(node.body, scopes)
                    } catch (_: BreakSignal) {
                        break
                    } catch (_: ContinueSignal) {
                        continue
                    }
                }
            }
            is ASTNode.Break -> throw BreakSignal()
            is ASTNode.Continue -> throw ContinueSignal()
            is ASTNode.Return -> {
                val valOut = if (node.argument != null) evalExpr(node.argument, scopes) else null
                throw ReturnSignal(valOut)
            }
            else -> {}
        }
    }

    @Suppress("UNCHECKED_CAST")
    private suspend fun SequenceScope<Unit>.evalExpr(
        node: ASTNode,
        scopes: List<MutableMap<String, Any?>>
    ): Any? {
        return when (node) {
            is ASTNode.Literal -> node.value
            is ASTNode.ArrayLiteral -> {
                val out = ArrayList<Any?>(node.elements.size)
                for (el in node.elements) {
                    out.add(evalExpr(el, scopes))
                }
                out
            }
            is ASTNode.Identifier -> lookup(node.name, scopes)
            is ASTNode.Index -> {
                val obj = evalExpr(node.obj, scopes)
                val idx = asNumber(evalExpr(node.index, scopes)).toInt()
                when (obj) {
                    is List<*> -> obj.getOrNull(idx)
                    is String -> obj.getOrNull(idx)?.toString() ?: ""
                    else -> 0.0
                }
            }
            is ASTNode.Member -> {
                val obj = evalExpr(node.obj, scopes)
                if (obj is ArduinoObjectInstance) {
                    when (node.property) {
                        "pin" -> obj.pin
                        "cols" -> obj.cols
                        "rows" -> obj.rows
                        else -> null
                    }
                } else {
                    null
                }
            }
            is ASTNode.Unary -> {
                when (node.operator) {
                    "!", "-", "+" -> {
                        val v = evalExpr(node.argument, scopes)
                        when (node.operator) {
                            "!" -> !isTruthy(v)
                            "-" -> -asNumber(v)
                            else -> asNumber(v)
                        }
                    }
                    "~", "&", "*" -> {
                        val v = evalExpr(node.argument, scopes)
                        if (node.operator == "~") asNumber(v).toInt().inv().toDouble() else v
                    }
                    "++", "--" -> {
                        if (node.argument is ASTNode.Identifier) {
                            val cur = asNumber(lookup(node.argument.name, scopes))
                            val next = if (node.operator == "++") cur + 1.0 else cur - 1.0
                            assignVar(node.argument.name, next, scopes)
                            if (node.prefix) next else cur
                        } else 0.0
                    }
                    else -> 0.0
                }
            }
            is ASTNode.Binary -> {
                if (node.operator == "&&") {
                    val l = evalExpr(node.left, scopes)
                    if (!isTruthy(l)) return false
                    return isTruthy(evalExpr(node.right, scopes))
                }
                if (node.operator == "||") {
                    val l = evalExpr(node.left, scopes)
                    if (isTruthy(l)) return true
                    return isTruthy(evalExpr(node.right, scopes))
                }
                val l = evalExpr(node.left, scopes)
                val r = evalExpr(node.right, scopes)
                when (node.operator) {
                    "+" -> if (l is String || r is String) "${asArduinoString(l)}${asArduinoString(r)}" else asNumber(l) + asNumber(r)
                    "-" -> asNumber(l) - asNumber(r)
                    "*" -> asNumber(l) * asNumber(r)
                    "/" -> {
                        val rv = asNumber(r)
                        if (rv == 0.0) 0.0 else asNumber(l) / rv
                    }
                    "%" -> {
                        val rv = asNumber(r)
                        if (rv == 0.0) 0.0 else asNumber(l) % rv
                    }
                    "==" -> valuesEqual(l, r)
                    "!=" -> !valuesEqual(l, r)
                    "<" -> asNumber(l) < asNumber(r)
                    "<=" -> asNumber(l) <= asNumber(r)
                    ">" -> asNumber(l) > asNumber(r)
                    ">=" -> asNumber(l) >= asNumber(r)
                    "&" -> (asNumber(l).toInt() and asNumber(r).toInt()).toDouble()
                    "|" -> (asNumber(l).toInt() or asNumber(r).toInt()).toDouble()
                    "^" -> (asNumber(l).toInt() xor asNumber(r).toInt()).toDouble()
                    "<<" -> (asNumber(l).toInt() shl asNumber(r).toInt()).toDouble()
                    ">>" -> (asNumber(l).toInt() shr asNumber(r).toInt()).toDouble()
                    else -> 0.0
                }
            }
            is ASTNode.Ternary -> {
                val t = evalExpr(node.test, scopes)
                if (isTruthy(t)) evalExpr(node.consequent, scopes) else evalExpr(node.alternate, scopes)
            }
            is ASTNode.Assign -> {
                val rhs = evalExpr(node.right, scopes)
                when (val target = node.left) {
                    is ASTNode.Identifier -> {
                        val cur = lookup(target.name, scopes)
                        val newVal: Any? = when (node.operator) {
                            "+=" -> if (cur is String) cur + asArduinoString(rhs) else asNumber(cur) + asNumber(rhs)
                            "-=" -> asNumber(cur) - asNumber(rhs)
                            "*=" -> asNumber(cur) * asNumber(rhs)
                            "/=" -> {
                                val rv = asNumber(rhs)
                                if (rv == 0.0) 0.0 else asNumber(cur) / rv
                            }
                            "%=" -> {
                                val rv = asNumber(rhs)
                                if (rv == 0.0) 0.0 else asNumber(cur) % rv
                            }
                            else -> rhs
                        }
                        assignVar(target.name, newVal, scopes)
                        newVal
                    }
                    is ASTNode.Index -> {
                        val arr = evalExpr(target.obj, scopes)
                        val idx = asNumber(evalExpr(target.index, scopes)).toInt()
                        if (arr is MutableList<*> && idx in arr.indices) {
                            (arr as MutableList<Any?>)[idx] = rhs
                        }
                        rhs
                    }
                    else -> rhs
                }
            }
            is ASTNode.Call -> evalCall(node, scopes)
            else -> 0.0
        }
    }

    private suspend fun SequenceScope<Unit>.evalCall(
        node: ASTNode.Call,
        scopes: List<MutableMap<String, Any?>>
    ): Any? {
        val args = ArrayList<Any?>(node.args.size)
        for (a in node.args) {
            args.add(evalExpr(a, scopes))
        }

        if (node.callee is ASTNode.Member) {
            val method = node.callee.property
            if (node.callee.obj is ASTNode.Identifier) {
                val objName = node.callee.obj.name
                if (objName == "Serial" || objName == "Serial1" || objName == "Serial2") {
                    return handleSerialCall(method, args)
                }
                if (objName == "Wire" || objName == "SPI") {
                    return 0.0
                }
                val rawObj = lookup(objName, scopes)
                if (rawObj is String) {
                    return when (method) {
                        "length" -> rawObj.length.toDouble()
                        "toInt" -> (rawObj.trim().toIntOrNull() ?: 0).toDouble()
                        "toFloat" -> (rawObj.trim().toDoubleOrNull() ?: 0.0)
                        "trim" -> rawObj.trim()
                        else -> 0.0
                    }
                }
                if (rawObj is ArduinoObjectInstance) {
                    return handleLibraryMethod(rawObj, method, args)
                }
            }
            return 0.0
        }

        if (node.callee is ASTNode.Identifier) {
            val fnName = node.callee.name
            when (fnName) {
                "pinMode" -> {
                    val pin = asPinString(args.getOrNull(0))
                    val modeNum = asNumber(args.getOrNull(1)).toInt()
                    val mode = when (modeNum) {
                        1 -> PinModeType.OUTPUT
                        2 -> PinModeType.INPUT_PULLUP
                        else -> PinModeType.INPUT
                    }
                    val prev = pinStates[pin] ?: BoardPinElectricalState(mode = PinModeType.INPUT, digitalOut = 0, pwmDuty = 1.0)
                    pinStates[pin] = prev.copy(mode = mode)
                    return 0.0
                }
                "digitalWrite" -> {
                    val pin = asPinString(args.getOrNull(0))
                    val valInt = if (isTruthy(args.getOrNull(1))) 1 else 0
                    val prev = pinStates[pin] ?: BoardPinElectricalState(mode = PinModeType.OUTPUT, digitalOut = 0, pwmDuty = 1.0)
                    pinStates[pin] = prev.copy(
                        digitalOut = valInt,
                        pwmDuty = if (valInt != 0) 1.0 else 0.0
                    )
                    return 0.0
                }
                "digitalRead" -> {
                    val pin = asPinString(args.getOrNull(0))
                    val net = bridge.getNetlist()
                    val v = net.getBoardPinInputVoltage(pin)
                    val st = pinStates[pin]
                    if (v != null) return if (v >= 1.8) 1.0 else 0.0
                    if (st?.mode == PinModeType.INPUT_PULLUP) return 1.0
                    return 0.0
                }
                "analogRead" -> {
                    val pin = asPinString(args.getOrNull(0))
                    val net = bridge.getNetlist()
                    val v = net.getBoardPinInputVoltage(pin) ?: return 0.0
                    val boardV = max(0.1, bridge.board.voltage)
                    val clamped = v.coerceIn(0.0, boardV)
                    return ((clamped / boardV) * 1023.0).roundToInt().toDouble()
                }
                "analogWrite" -> {
                    val pin = asPinString(args.getOrNull(0))
                    val raw = asNumber(args.getOrNull(1)).coerceIn(0.0, 255.0)
                    val duty = raw / 255.0
                    val isDacPin = bridge.board.dacPins.any { it == pin }
                    val prev = pinStates[pin] ?: BoardPinElectricalState(mode = PinModeType.OUTPUT)
                    pinStates[pin] = prev.copy(
                        mode = PinModeType.OUTPUT,
                        digitalOut = if (raw > 127.0) 1 else 0,
                        pwmDuty = duty,
                        analogOutVoltage = if (isDacPin) ((duty * bridge.board.voltage) * 1000.0).roundToInt() / 1000.0 else null
                    )
                    return 0.0
                }
                "dacWrite" -> {
                    val pin = asPinString(args.getOrNull(0))
                    val raw = asNumber(args.getOrNull(1)).coerceIn(0.0, 255.0)
                    val duty = raw / 255.0
                    val prev = pinStates[pin] ?: BoardPinElectricalState(mode = PinModeType.OUTPUT)
                    pinStates[pin] = prev.copy(
                        mode = PinModeType.OUTPUT,
                        digitalOut = if (raw > 127.0) 1 else 0,
                        pwmDuty = duty,
                        analogOutVoltage = ((duty * bridge.board.voltage) * 1000.0).roundToInt() / 1000.0
                    )
                    return 0.0
                }
                "tone" -> {
                    val pin = asPinString(args.getOrNull(0))
                    val freq = asNumber(args.getOrNull(1)).let { if (it > 0.0) it else 1000.0 }
                    buzzerStateByPin[pin] = BuzzerState(on = true, freq = freq)
                    val prev = pinStates[pin] ?: BoardPinElectricalState(mode = PinModeType.OUTPUT)
                    pinStates[pin] = prev.copy(
                        mode = PinModeType.OUTPUT,
                        digitalOut = 1,
                        pwmDuty = 0.5,
                        toneFreq = freq
                    )
                    return 0.0
                }
                "noTone" -> {
                    val pin = asPinString(args.getOrNull(0))
                    buzzerStateByPin[pin] = BuzzerState(on = false, freq = 0.0)
                    pinStates[pin]?.let { prev ->
                        pinStates[pin] = prev.copy(digitalOut = 0, pwmDuty = 0.0, toneFreq = 0.0)
                    }
                    return 0.0
                }
                "pulseIn" -> {
                    val echoPin = asPinString(args.getOrNull(0))
                    val net = bridge.getNetlist()
                    val us = bridge.getComponents().firstOrNull { c ->
                        c.defId == "hcsr04" && net.getBoardPinForCompPin(c.instanceId, "ECHO") == echoPin
                    }
                    if (us != null) {
                        val distCm = us.runtimeState.distanceCm
                        return ((distCm * 2.0) / 0.034).roundToInt().toDouble()
                    }
                    return 0.0
                }
                "delay" -> {
                    val ms = max(0.0, asNumber(args.getOrNull(0)))
                    waitUntilMs = simTimeMs + ms
                    yield(Unit)
                    return 0.0
                }
                "delayMicroseconds" -> {
                    val us = max(0.0, asNumber(args.getOrNull(0)))
                    if (us >= 500.0) {
                        waitUntilMs = simTimeMs + us / 1000.0
                        yield(Unit)
                    }
                    return 0.0
                }
                "millis" -> return simTimeMs.roundToLong().toDouble()
                "micros" -> return (simTimeMs * 1000.0).roundToLong().toDouble()
                "map" -> {
                    val x = asNumber(args.getOrNull(0))
                    val inMin = asNumber(args.getOrNull(1))
                    val inMax = asNumber(args.getOrNull(2))
                    val outMin = asNumber(args.getOrNull(3))
                    val outMax = asNumber(args.getOrNull(4))
                    if (inMax == inMin) return outMin
                    return (((x - inMin) * (outMax - outMin)) / (inMax - inMin) + outMin).roundToLong().toDouble()
                }
                "constrain" -> {
                    val x = asNumber(args.getOrNull(0))
                    val a = asNumber(args.getOrNull(1))
                    val b = asNumber(args.getOrNull(2))
                    return max(a, min(b, x))
                }
                "min" -> return min(asNumber(args.getOrNull(0)), asNumber(args.getOrNull(1)))
                "max" -> return max(asNumber(args.getOrNull(0)), asNumber(args.getOrNull(1)))
                "abs" -> return abs(asNumber(args.getOrNull(0)))
                "sqrt" -> return sqrt(max(0.0, asNumber(args.getOrNull(0))))
                "pow" -> return asNumber(args.getOrNull(0)).pow(asNumber(args.getOrNull(1)))
                "sin" -> return sin(asNumber(args.getOrNull(0)))
                "cos" -> return cos(asNumber(args.getOrNull(0)))
                "random" -> {
                    return if (args.size <= 1) {
                        val bound = max(1, asNumber(args.getOrNull(0)).toInt())
                        Random.nextInt(bound).toDouble()
                    } else {
                        val mn = asNumber(args.getOrNull(0)).toInt()
                        val mx = asNumber(args.getOrNull(1)).toInt()
                        if (mx <= mn) mn.toDouble() else Random.nextInt(mn, mx).toDouble()
                    }
                }
                "String" -> return asArduinoString(args.getOrNull(0))
                "int" -> return asNumber(args.getOrNull(0)).toLong().toDouble()
                "float" -> return asNumber(args.getOrNull(0))
                else -> {
                    val userFn = functions[fnName]
                    if (userFn != null) {
                        val fnScope = HashMap<String, Any?>()
                        for (idx in userFn.params.indices) {
                            fnScope[userFn.params[idx].name] = args.getOrNull(idx) ?: 0.0
                        }
                        try {
                            execBlock(userFn.body, listOf(globalEnv, fnScope))
                        } catch (sig: ReturnSignal) {
                            return sig.value
                        }
                        return 0.0
                    }
                    return 0.0
                }
            }
        }

        return 0.0
    }

    private fun handleSerialCall(method: String, args: List<Any?>): Any {
        return when (method) {
            "begin" -> 0.0
            "print" -> {
                val text = if (args.isNotEmpty()) asArduinoString(args[0]) else ""
                serialLineBuffer += text
                bridge.onSerialPrint(text, false)
                text.length.toDouble()
            }
            "println" -> {
                val text = if (args.isNotEmpty()) asArduinoString(args[0]) else ""
                val full = serialLineBuffer + text
                serialLineBuffer = ""
                bridge.onSerialPrint(full, true)
                (text.length + 2).toDouble()
            }
            "available" -> bridge.serialAvailable().toDouble()
            "read" -> bridge.consumeSerialByte().toDouble()
            "readStringUntil", "readString" -> {
                val out = StringBuilder()
                while (bridge.serialAvailable() > 0) {
                    val ch = bridge.consumeSerialByte()
                    if (ch >= 0) out.append(ch.toChar())
                }
                out.toString()
            }
            else -> 0.0
        }
    }

    private fun handleLibraryMethod(
        inst: ArduinoObjectInstance,
        method: String,
        args: List<Any?>
    ): Any? {
        return when (inst.className) {
            "Servo" -> {
                when (method) {
                    "attach" -> {
                        inst.pin = asPinString(args.getOrNull(0))
                        1.0
                    }
                    "write" -> {
                        val angle = asNumber(args.getOrNull(0)).coerceIn(0.0, 180.0)
                        inst.pin?.let { servoAnglesByPin[it] = angle }
                        0.0
                    }
                    "read" -> inst.pin?.let { servoAnglesByPin[it] } ?: 90.0
                    else -> 0.0
                }
            }
            "LiquidCrystal_I2C", "LiquidCrystal" -> {
                val isI2c = inst.className == "LiquidCrystal_I2C"
                var current = if (isI2c) lcdI2cState else lcdParallelState
                when (method) {
                    "init", "begin" -> {
                        current = LcdDisplayState(lines = listOf("", ""), backlight = true)
                        if (isI2c) lcdI2cState = current else lcdParallelState = current
                        0.0
                    }
                    "backlight" -> {
                        current = current.copy(backlight = true)
                        if (isI2c) lcdI2cState = current else lcdParallelState = current
                        0.0
                    }
                    "noBacklight" -> {
                        current = current.copy(backlight = false)
                        if (isI2c) lcdI2cState = current else lcdParallelState = current
                        0.0
                    }
                    "clear" -> {
                        current = current.copy(lines = listOf("", ""))
                        if (isI2c) lcdI2cState = current else lcdParallelState = current
                        inst.cursorCol = 0
                        inst.cursorRow = 0
                        0.0
                    }
                    "setCursor" -> {
                        inst.cursorCol = asNumber(args.getOrNull(0)).toInt().coerceIn(0, 15)
                        inst.cursorRow = asNumber(args.getOrNull(1)).toInt().coerceIn(0, 1)
                        0.0
                    }
                    "print" -> {
                        val txt = if (args.isNotEmpty()) asArduinoString(args[0]) else ""
                        val row = inst.cursorRow.coerceIn(0, 1)
                        val col = inst.cursorCol.coerceIn(0, 15)
                        val line0 = current.lines.getOrElse(0) { "" }
                        val line1 = current.lines.getOrElse(1) { "" }
                        val existing = (if (row == 0) line0 else line1).padEnd(16, ' ')
                        val before = existing.substring(0, col)
                        val afterStart = min(16, col + txt.length)
                        val after = existing.substring(afterStart)
                        val newLine = (before + txt + after).take(16)
                        val updatedLines = if (row == 0) listOf(newLine, line1) else listOf(line0, newLine)
                        current = current.copy(lines = updatedLines)
                        if (isI2c) lcdI2cState = current else lcdParallelState = current
                        inst.cursorCol = min(15, col + txt.length)
                        txt.length.toDouble()
                    }
                    else -> 0.0
                }
            }
            "Adafruit_SSD1306" -> {
                when (method) {
                    "begin" -> {
                        oledLines = emptyList()
                        1.0
                    }
                    "clearDisplay" -> {
                        oledLines = emptyList()
                        oledCursorRow = 0
                        0.0
                    }
                    "setCursor" -> {
                        val y = asNumber(args.getOrNull(1)).toInt()
                        oledCursorRow = floor(y / 10.0).toInt().coerceIn(0, 5)
                        0.0
                    }
                    "println", "print" -> {
                        val txt = if (args.isNotEmpty()) asArduinoString(args[0]) else ""
                        val mutable = oledLines.toMutableList()
                        while (mutable.size <= oledCursorRow) mutable.add("")
                        mutable[oledCursorRow] = mutable[oledCursorRow] + txt
                        oledLines = mutable
                        if (method == "println") {
                            oledCursorRow = min(5, oledCursorRow + 1)
                        }
                        txt.length.toDouble()
                    }
                    else -> 0.0
                }
            }
            "DHT" -> {
                val dht = bridge.getComponents().firstOrNull { it.defId == "dht11" }
                when (method) {
                    "readTemperature" -> dht?.runtimeState?.temperatureC ?: dht?.params?.temperatureC ?: 28.0
                    "readHumidity" -> dht?.runtimeState?.humidityPct ?: dht?.params?.humidityPct ?: 65.0
                    else -> 0.0
                }
            }
            "NewPing" -> {
                val us = bridge.getComponents().firstOrNull { it.defId == "hcsr04" }
                if (method == "ping_cm") {
                    us?.runtimeState?.distanceCm ?: us?.params?.distanceCm ?: 42.0
                } else 0.0
            }
            "MFRC522" -> {
                val rfid = bridge.getComponents().firstOrNull { it.defId == "rfid_rc522" }
                val present = rfid?.runtimeState?.rfidPresent == true
                when (method) {
                    "PICC_IsNewCardPresent" -> present && !rfidConsumeLatch
                    "PICC_ReadCardSerial" -> {
                        if (present) {
                            rfidConsumeLatch = true
                            true
                        } else {
                            rfidConsumeLatch = false
                            false
                        }
                    }
                    "getUidString" -> rfid?.runtimeState?.rfidUid ?: rfid?.params?.uid ?: "A3 B4 19 0F"
                    else -> 0.0
                }
            }
            "Keypad" -> {
                val kp = bridge.getComponents().firstOrNull { it.defId == "keypad_4x4" }
                if (method == "getKey") {
                    kp?.runtimeState?.activeKey ?: 0.0
                } else 0.0
            }
            "IRrecv" -> {
                val ir = bridge.getComponents().firstOrNull { it.defId == "ir_vs1838b" }
                if (method == "decode") {
                    !ir?.runtimeState?.irCode.isNullOrEmpty()
                } else 0.0
            }
            else -> 0.0
        }
    }

    private fun isTruthy(v: Any?): Boolean = when (v) {
        null -> false
        is Boolean -> v
        is Number -> v.toDouble() != 0.0
        is String -> v.isNotEmpty()
        else -> true
    }

    private fun asNumber(v: Any?): Double = when (v) {
        null -> 0.0
        is Boolean -> if (v) 1.0 else 0.0
        is Number -> v.toDouble()
        is String -> v.toDoubleOrNull() ?: 0.0
        else -> 0.0
    }

    private fun asArduinoString(v: Any?): String = when (v) {
        null -> ""
        is String -> v
        is Boolean -> if (v) "1" else "0"
        is Double -> if (v % 1.0 == 0.0) v.toLong().toString() else v.toString()
        is Number -> v.toString()
        else -> v.toString()
    }

    private fun asPinString(v: Any?): String = when (v) {
        null -> "0"
        is Double -> if (v % 1.0 == 0.0) v.toLong().toString() else v.toString()
        is Number -> v.toLong().toString()
        else -> v.toString()
    }

    private fun valuesEqual(a: Any?, b: Any?): Boolean {
        if (a == b) return true
        if (a is Number && b is Number) return a.toDouble() == b.toDouble()
        if (a is Boolean && b is Number) return (if (a) 1.0 else 0.0) == b.toDouble()
        if (a is Number && b is Boolean) return a.toDouble() == (if (b) 1.0 else 0.0)
        return false
    }
}
