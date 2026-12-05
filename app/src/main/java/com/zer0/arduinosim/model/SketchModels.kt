package com.zer0.arduinosim.model

import kotlinx.serialization.Serializable

enum class LanguageCode(val code: String) {
    MS("ms"),
    EN("en")
}

enum class ThemeMode {
    DARK,
    LIGHT
}

enum class LayoutMode {
    TABLET,
    PHONE
}

enum class SimViewMode {
    VIEW_3D,
    VIEW_2D
}

enum class ActivePane {
    CODE,
    SPLIT,
    CIRCUIT
}

@Serializable
enum class SaveLocation {
    APK,
    STORAGE_ARDUINOSIM,
    UNSAVED_DISCARDED
}

@Serializable
data class SketchFileTab(
    val name: String,
    val content: String
)

@Serializable
data class SavedSketch(
    val id: String,
    val name: String,
    val boardId: String,
    val files: List<SketchFileTab>,
    val circuit: CircuitState,
    val updatedAt: Long,
    val saveLocation: SaveLocation = SaveLocation.APK,
    val storagePath: String? = null
)

data class BuiltInExample(
    val id: String,
    val titleMs: String,
    val titleEn: String,
    val descriptionMs: String,
    val descriptionEn: String,
    val boardId: String,
    val boardIds: List<String>,
    val family: String,
    val files: List<SketchFileTab>,
    val circuit: CircuitState
)
