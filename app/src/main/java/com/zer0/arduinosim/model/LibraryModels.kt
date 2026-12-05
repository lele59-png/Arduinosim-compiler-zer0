package com.zer0.arduinosim.model

import kotlinx.serialization.Serializable

enum class LibrarySimStatus {
    SIMULATED,
    STUB,
    UNSUPPORTED
}

@Serializable
data class ArduinoLibrary(
    val id: String,
    val name: String,
    val version: String,
    val author: String,
    val category: String,
    val headers: List<String>,
    val simStatus: LibrarySimStatus,
    val descriptionMs: String,
    val descriptionEn: String,
    val installed: Boolean,
    val availableVersion: String? = null,
    val isCustomZip: Boolean = false,
    val sampleSnippet: String = ""
)
