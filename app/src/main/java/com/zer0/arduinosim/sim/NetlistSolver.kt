package com.zer0.arduinosim.sim

import com.zer0.arduinosim.model.BoardDefinition
import com.zer0.arduinosim.model.ComponentDefinition
import com.zer0.arduinosim.model.PlacedComponent
import com.zer0.arduinosim.model.WireConnection
import kotlin.math.max

enum class PinModeType {
    INPUT,
    OUTPUT,
    INPUT_PULLUP
}

data class BoardPinElectricalState(
    val mode: PinModeType = PinModeType.INPUT,
    val digitalOut: Int = 0,
    val pwmDuty: Double = 1.0,
    val toneFreq: Double = 0.0,
    val analogOutVoltage: Double? = null
)

data class NetNodeInfo(
    val netId: String,
    val voltage: Double?,
    val pwmDuty: Double,
    val isGnd: Boolean,
    val isVcc: Boolean,
    val shortCircuit: Boolean,
    val members: List<String>,
    val boardPins: List<String>
)

data class NetlistResult(
    val refToNetId: Map<String, String>,
    val nets: Map<String, NetNodeInfo>,
    val shortCircuitDetected: Boolean
) {
    fun getPinVoltage(compId: String, pinName: String): Double? {
        val nid = refToNetId["$compId:$pinName"] ?: return null
        return nets[nid]?.voltage
    }

    fun getPinPwm(compId: String, pinName: String): Double {
        val nid = refToNetId["$compId:$pinName"] ?: return 1.0
        return nets[nid]?.pwmDuty ?: 1.0
    }

    fun getBoardPinInputVoltage(pinName: String): Double? {
        val nid = refToNetId[normalizeBoardRef("board:$pinName")] ?: return null
        return nets[nid]?.voltage
    }

    fun getBoardPinForCompPin(compId: String, pinName: String): String? {
        val nid = refToNetId["$compId:$pinName"] ?: return null
        return nets[nid]?.boardPins?.firstOrNull { it !in listOf("GND", "5V", "3.3V", "VIN") }
    }

    fun isCompPinConnectedToGnd(compId: String, pinName: String): Boolean {
        val nid = refToNetId["$compId:$pinName"] ?: return false
        return nets[nid]?.isGnd ?: false
    }

    fun isCompPinConnectedToVcc(compId: String, pinName: String): Boolean {
        val nid = refToNetId["$compId:$pinName"] ?: return false
        return nets[nid]?.isVcc ?: false
    }
}

private fun normalizeBoardRef(ref: String): String =
    if (ref == "board:GND2") "board:GND" else ref

private class UnionFind {
    private val parent = HashMap<String, String>()

    fun add(x: String) {
        parent.putIfAbsent(x, x)
    }

    fun find(x: String): String {
        add(x)
        var p = parent[x]!!
        if (p != x) {
            p = find(p)
            parent[x] = p
        }
        return p
    }

    fun union(a: String, b: String) {
        val ra = find(a)
        val rb = find(b)
        if (ra != rb) parent[rb] = ra
    }

    fun groups(): Map<String, List<String>> {
        val map = LinkedHashMap<String, MutableList<String>>()
        for (k in parent.keys) {
            val r = find(k)
            map.getOrPut(r) { mutableListOf() }.add(k)
        }
        return map
    }
}

private data class NetDrive(
    val strongVoltages: MutableList<Double> = mutableListOf(),
    val weakPullups: MutableList<Double> = mutableListOf(),
    val pwms: MutableList<Double> = mutableListOf(),
    var hasGnd: Boolean = false,
    var hasVcc: Boolean = false,
    val boardPins: MutableList<String> = mutableListOf()
)

fun solveCircuitNetlist(
    board: BoardDefinition,
    components: List<PlacedComponent>,
    definitions: List<ComponentDefinition>,
    wires: List<WireConnection>,
    boardPinStates: Map<String, BoardPinElectricalState>
): NetlistResult {
    val uf = UnionFind()
    val defById = definitions.associateBy { it.id }

    for (bp in BreadboardLayout.getBoardPins(board)) {
        uf.add(normalizeBoardRef(bp.ref))
    }

    for (h in BreadboardLayout.BREADBOARD_HOLES) {
        uf.union(h.ref, h.stripId)
    }

    for (comp in components) {
        val def = defById[comp.defId] ?: continue
        for (p in def.pins) {
            val ref = "${comp.instanceId}:${p.name}"
            uf.add(ref)
            val (px, py) = BreadboardLayout.getRotatedComponentPinPos(comp, def, p.name)
            val hole = BreadboardLayout.findNearestBreadboardHole(px, py)
            if (hole != null) {
                uf.union(ref, hole.ref)
            }
        }
        when (def.model) {
            "pushbutton" -> {
                uf.union("${comp.instanceId}:1A", "${comp.instanceId}:2A")
                uf.union("${comp.instanceId}:1B", "${comp.instanceId}:2B")
                if (comp.runtimeState.pressed) {
                    uf.union("${comp.instanceId}:1A", "${comp.instanceId}:1B")
                }
            }
            "toggleswitch" -> {
                if (comp.runtimeState.toggled) {
                    uf.union("${comp.instanceId}:COM", "${comp.instanceId}:R")
                } else {
                    uf.union("${comp.instanceId}:COM", "${comp.instanceId}:L")
                }
            }
        }
    }

    for (w in wires) {
        uf.union(normalizeBoardRef(w.fromRef), normalizeBoardRef(w.toRef))
    }

    val rawGroups = uf.groups()
    val refToRawNet = HashMap<String, String>()
    for ((root, members) in rawGroups) {
        for (m in members) refToRawNet[m] = root
    }

    fun getNetDrive(members: List<String>): NetDrive {
        val drive = NetDrive()
        for (m in members) {
            if (!m.startsWith("board:")) continue
            val pinName = m.removePrefix("board:")
            drive.boardPins.add(pinName)
            when (pinName) {
                "GND" -> {
                    drive.strongVoltages.add(0.0)
                    drive.hasGnd = true
                }
                "5V", "VIN" -> {
                    drive.strongVoltages.add(board.voltage)
                    drive.hasVcc = true
                }
                "3.3V" -> {
                    drive.strongVoltages.add(3.3)
                    drive.hasVcc = true
                }
                else -> {
                    val st = boardPinStates[pinName] ?: continue
                    if (st.mode == PinModeType.OUTPUT) {
                        when {
                            st.analogOutVoltage != null -> {
                                drive.strongVoltages.add(st.analogOutVoltage)
                                drive.pwms.add(st.analogOutVoltage / max(0.1, board.voltage))
                            }
                            st.pwmDuty > 0.0 && st.pwmDuty < 1.0 -> {
                                drive.strongVoltages.add(board.voltage * st.pwmDuty)
                                drive.pwms.add(st.pwmDuty)
                            }
                            else -> {
                                drive.strongVoltages.add(if (st.digitalOut != 0) board.voltage else 0.0)
                                drive.pwms.add(if (st.digitalOut != 0) 1.0 else 0.0)
                            }
                        }
                    } else if (st.mode == PinModeType.INPUT_PULLUP) {
                        drive.weakPullups.add(board.voltage)
                    }
                }
            }
        }
        return drive
    }

    val rawVoltage = HashMap<String, Double?>()
    val rawPwm = HashMap<String, Double>()
    val rawGnd = HashMap<String, Boolean>()
    val rawVcc = HashMap<String, Boolean>()

    for ((root, members) in rawGroups) {
        val d = getNetDrive(members)
        rawGnd[root] = d.hasGnd
        rawVcc[root] = d.hasVcc
        rawPwm[root] = d.pwms.firstOrNull() ?: 1.0
        rawVoltage[root] = when {
            d.strongVoltages.isNotEmpty() -> d.strongVoltages.average()
            d.weakPullups.isNotEmpty() -> d.weakPullups.first()
            else -> null
        }
    }

    // Active voltage sources & analog sensors
    for (comp in components) {
        val def = defById[comp.defId] ?: continue
        when (def.model) {
            "battery" -> {
                val vPlusNet = refToRawNet["${comp.instanceId}:+"]
                val vMinusNet = refToRawNet["${comp.instanceId}:-"]
                val vNom = comp.params.voltage ?: def.params.voltage ?: 9.0
                if (vPlusNet != null) {
                    rawVoltage[vPlusNet] = vNom
                    rawVcc[vPlusNet] = true
                }
                if (vMinusNet != null) {
                    rawVoltage[vMinusNet] = 0.0
                    rawGnd[vMinusNet] = true
                }
            }
            "power_supply" -> {
                refToRawNet["${comp.instanceId}:5V"]?.let {
                    rawVoltage[it] = 5.0; rawVcc[it] = true
                }
                refToRawNet["${comp.instanceId}:3.3V"]?.let {
                    rawVoltage[it] = 3.3; rawVcc[it] = true
                }
                refToRawNet["${comp.instanceId}:GND"]?.let {
                    rawVoltage[it] = 0.0; rawGnd[it] = true
                }
            }
            "potentiometer" -> {
                val vccNet = refToRawNet["${comp.instanceId}:VCC"]
                val gndNet = refToRawNet["${comp.instanceId}:GND"]
                val sigNet = refToRawNet["${comp.instanceId}:SIG"]
                val vcc = vccNet?.let { rawVoltage[it] }
                val gnd = gndNet?.let { rawVoltage[it] }
                if (sigNet != null && vcc != null && gnd != null) {
                    val pct = comp.runtimeState.knobPct / 100.0
                    rawVoltage[sigNet] = gnd + pct * (vcc - gnd)
                }
            }
            "ldr" -> {
                val vccNet = refToRawNet["${comp.instanceId}:VCC"]
                val sigNet = refToRawNet["${comp.instanceId}:SIG"]
                val vcc = vccNet?.let { rawVoltage[it] }
                if (sigNet != null && vcc != null) {
                    val pct = comp.runtimeState.lightPct / 100.0
                    rawVoltage[sigNet] = pct * vcc
                }
            }
            "pir" -> {
                val vccNet = refToRawNet["${comp.instanceId}:VCC"]
                val gndNet = refToRawNet["${comp.instanceId}:GND"]
                val outNet = refToRawNet["${comp.instanceId}:OUT"]
                val vcc = vccNet?.let { rawVoltage[it] }
                val gnd = gndNet?.let { rawVoltage[it] }
                if (outNet != null && vcc != null && vcc >= 3.0 && gnd != null && gnd < 1.0) {
                    rawVoltage[outNet] = if (comp.runtimeState.motionDetected) 3.3 else 0.0
                }
            }
        }
    }

    // Passive propagation through resistors, diodes, NPN transistors, MOSFETs
    repeat(2) {
        for (comp in components) {
            val def = defById[comp.defId] ?: continue
            when (def.model) {
                "resistor" -> {
                    val n1 = refToRawNet["${comp.instanceId}:P1"] ?: continue
                    val n2 = refToRawNet["${comp.instanceId}:P2"] ?: continue
                    if (n1 == n2) continue
                    val v1 = rawVoltage[n1]
                    val v2 = rawVoltage[n2]
                    if (v1 != null && v2 == null) {
                        rawVoltage[n2] = v1
                        rawPwm[n2] = rawPwm[n1] ?: 1.0
                        if (rawGnd[n1] == true) rawGnd[n2] = true
                        if (rawVcc[n1] == true) rawVcc[n2] = true
                    } else if (v2 != null && v1 == null) {
                        rawVoltage[n1] = v2
                        rawPwm[n1] = rawPwm[n2] ?: 1.0
                        if (rawGnd[n2] == true) rawGnd[n1] = true
                        if (rawVcc[n2] == true) rawVcc[n1] = true
                    }
                }
                "diode" -> {
                    val nA = refToRawNet["${comp.instanceId}:A"] ?: continue
                    val nK = refToRawNet["${comp.instanceId}:K"] ?: continue
                    if (nA == nK) continue
                    val vA = rawVoltage[nA]
                    val vK = rawVoltage[nK]
                    if (vA != null && vA > 0.7 && vK == null) {
                        rawVoltage[nK] = max(0.0, vA - 0.7)
                        if (rawVcc[nA] == true) rawVcc[nK] = true
                    }
                }
                "transistor" -> {
                    val nB = refToRawNet["${comp.instanceId}:B"] ?: continue
                    val nC = refToRawNet["${comp.instanceId}:C"] ?: continue
                    val nE = refToRawNet["${comp.instanceId}:E"] ?: continue
                    if (nC == nE) continue
                    val vB = rawVoltage[nB]
                    val vE = rawVoltage[nE]
                    val vC = rawVoltage[nC]
                    if (vB != null && (vE == null || vB - vE >= 0.7)) {
                        if (vE != null && vC == null) {
                            rawVoltage[nC] = vE
                            if (rawGnd[nE] == true) rawGnd[nC] = true
                        } else if (vC != null && vE == null) {
                            rawVoltage[nE] = max(0.0, vC - 0.2)
                            if (rawVcc[nC] == true) rawVcc[nE] = true
                        }
                    }
                }
                "mosfet" -> {
                    val nG = refToRawNet["${comp.instanceId}:G"] ?: continue
                    val nD = refToRawNet["${comp.instanceId}:D"] ?: continue
                    val nS = refToRawNet["${comp.instanceId}:S"] ?: continue
                    if (nD == nS) continue
                    val vG = rawVoltage[nG]
                    val vS = rawVoltage[nS]
                    val vD = rawVoltage[nD]
                    if (vG != null && (vS == null || vG - vS >= 1.8)) {
                        if (vS != null && vD == null) {
                            rawVoltage[nD] = vS
                            if (rawGnd[nS] == true) rawGnd[nD] = true
                        } else if (vD != null && vS == null) {
                            rawVoltage[nS] = vD
                            if (rawVcc[nD] == true) rawVcc[nS] = true
                        }
                    }
                }
            }
        }
    }

    val nets = LinkedHashMap<String, NetNodeInfo>()
    val refToNetId = HashMap<String, String>()
    var shortCircuitDetected = false
    var netCounter = 1

    for ((root, members) in rawGroups) {
        val hasBoardOrComp = members.any {
            it.startsWith("board:") || it.startsWith("comp_") || it.contains(":")
        }
        if (!hasBoardOrComp && members.size < 2) continue

        val netId = "N${netCounter++}"
        val d = getNetDrive(members)
        val shortCircuit = d.strongVoltages.any { it >= 2.5 } && d.strongVoltages.any { it <= 0.4 }
        if (shortCircuit) shortCircuitDetected = true

        nets[netId] = NetNodeInfo(
            netId = netId,
            voltage = rawVoltage[root],
            pwmDuty = rawPwm[root] ?: 1.0,
            isGnd = rawGnd[root] ?: false,
            isVcc = rawVcc[root] ?: false,
            shortCircuit = shortCircuit,
            members = members,
            boardPins = d.boardPins
        )
        for (m in members) {
            refToNetId[m] = netId
        }
    }

    return NetlistResult(refToNetId, nets, shortCircuitDetected)
}
