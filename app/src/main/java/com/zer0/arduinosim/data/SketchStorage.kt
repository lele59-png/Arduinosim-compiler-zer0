package com.zer0.arduinosim.data

import android.content.ContentUris
import android.content.ContentValues
import android.content.Context
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.intPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import com.zer0.arduinosim.model.ArduinoLibrary
import com.zer0.arduinosim.model.ComponentDefinition
import com.zer0.arduinosim.model.LanguageCode
import com.zer0.arduinosim.model.LayoutMode
import com.zer0.arduinosim.model.SaveLocation
import com.zer0.arduinosim.model.SavedSketch
import com.zer0.arduinosim.model.SketchFileTab
import com.zer0.arduinosim.model.ThemeMode
import kotlinx.coroutines.flow.first
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import java.io.File
import java.io.OutputStream
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream

private val Context.ideDataStore by preferencesDataStore(name = "arduinosim_prefs")

data class PersistedSettings(
    val lang: LanguageCode = LanguageCode.MS,
    val theme: ThemeMode = ThemeMode.DARK,
    val fontSize: Int = 13,
    val layoutMode: LayoutMode = LayoutMode.TABLET,
    val buzzerAudio: Boolean = false,
    val githubRepo: String = AppUpdateChecker.DEFAULT_GITHUB_REPO
)

class SketchStorage(private val context: Context) {
    private val json = Json {
        ignoreUnknownKeys = true
        encodeDefaults = true
        prettyPrint = true
    }

    private object Keys {
        val RECENT_SKETCHES = stringPreferencesKey("arduinosim_recent_sketches_v1")
        val LIBRARIES = stringPreferencesKey("arduinosim_libraries_v1")
        val PLUGINS = stringPreferencesKey("arduinosim_plugins_v1")
        val LANG = stringPreferencesKey("arduinosim_lang")
        val THEME = stringPreferencesKey("arduinosim_theme")
        val FONT_SIZE = intPreferencesKey("arduinosim_font_size")
        val LAYOUT_MODE = stringPreferencesKey("arduinosim_layout_mode")
        val BUZZER_AUDIO = booleanPreferencesKey("arduinosim_buzzer_audio")
        val GITHUB_REPO = stringPreferencesKey("arduinosim_github_repo")
    }

    suspend fun loadSettings(): PersistedSettings {
        val prefs = context.ideDataStore.data.first()
        return PersistedSettings(
            lang = if (prefs[Keys.LANG] == "en") LanguageCode.EN else LanguageCode.MS,
            theme = if (prefs[Keys.THEME] == "light") ThemeMode.LIGHT else ThemeMode.DARK,
            fontSize = prefs[Keys.FONT_SIZE] ?: 13,
            layoutMode = if (prefs[Keys.LAYOUT_MODE] == "phone") LayoutMode.PHONE else LayoutMode.TABLET,
            buzzerAudio = prefs[Keys.BUZZER_AUDIO] ?: false,
            githubRepo = prefs[Keys.GITHUB_REPO]?.takeIf { it.isNotBlank() } ?: AppUpdateChecker.DEFAULT_GITHUB_REPO
        )
    }

    suspend fun saveSettings(settings: PersistedSettings) {
        context.ideDataStore.edit { prefs ->
            prefs[Keys.LANG] = settings.lang.code
            prefs[Keys.THEME] = if (settings.theme == ThemeMode.LIGHT) "light" else "dark"
            prefs[Keys.FONT_SIZE] = settings.fontSize
            prefs[Keys.LAYOUT_MODE] = if (settings.layoutMode == LayoutMode.PHONE) "phone" else "tablet"
            prefs[Keys.BUZZER_AUDIO] = settings.buzzerAudio
            prefs[Keys.GITHUB_REPO] = settings.githubRepo
        }
    }

    suspend fun loadRecentSketches(): List<SavedSketch> {
        val raw = context.ideDataStore.data.first()[Keys.RECENT_SKETCHES] ?: return emptyList()
        return try {
            json.decodeFromString<List<SavedSketch>>(raw)
        } catch (_: Exception) {
            emptyList()
        }
    }

    suspend fun saveSketchToRecent(sketch: SavedSketch): List<SavedSketch> {
        val existing = loadRecentSketches().filterNot { it.id == sketch.id }
        val updated = (listOf(sketch) + existing).take(30)
        context.ideDataStore.edit { prefs ->
            prefs[Keys.RECENT_SKETCHES] = json.encodeToString(updated)
        }
        return updated
    }

    suspend fun deleteApkSketch(sketchId: String): List<SavedSketch> {
        val updated = loadRecentSketches().filterNot { it.id == sketchId }
        context.ideDataStore.edit { prefs ->
            prefs[Keys.RECENT_SKETCHES] = json.encodeToString(updated)
        }
        return updated
    }

    fun saveSketchToDeviceArduinosimFolder(sketch: SavedSketch): Result<SavedSketch> = runCatching {
        val safeBase = sketch.name.replace(Regex("[^a-zA-Z0-9_-]"), "_").ifBlank { "simulator" }
        val fileName = "${safeBase}_${sketch.id.takeLast(6)}.arduinosim.json"
        val relativeFolder = "${Environment.DIRECTORY_DOCUMENTS}/arduinosim"
        val displayPath = "arduinosim/$fileName"
        val enriched = sketch.copy(
            saveLocation = SaveLocation.STORAGE_ARDUINOSIM,
            storagePath = displayPath
        )
        val payloadBytes = json.encodeToString(enriched).toByteArray(Charsets.UTF_8)

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val cr = context.contentResolver
            val collection = MediaStore.Files.getContentUri("external")

            // Remove existing match with same display name in arduinosim/ if present
            cr.query(
                collection,
                arrayOf(MediaStore.MediaColumns._ID),
                "${MediaStore.MediaColumns.DISPLAY_NAME}=? AND ${MediaStore.MediaColumns.RELATIVE_PATH} LIKE ?",
                arrayOf(fileName, "%arduinosim%"),
                null
            )?.use { cursor ->
                if (cursor.moveToFirst()) {
                    val existingId = cursor.getLong(0)
                    cr.delete(ContentUris.withAppendedId(collection, existingId), null, null)
                }
            }

            val values = ContentValues().apply {
                put(MediaStore.MediaColumns.DISPLAY_NAME, fileName)
                put(MediaStore.MediaColumns.MIME_TYPE, "application/json")
                put(MediaStore.MediaColumns.RELATIVE_PATH, relativeFolder)
                put(MediaStore.MediaColumns.IS_PENDING, 1)
            }
            val uri = cr.insert(collection, values)
                ?: throw IllegalStateException("Gagal mencipta fail di Documents/arduinosim/")
            cr.openOutputStream(uri)?.use { it.write(payloadBytes) }
                ?: throw IllegalStateException("Gagal menulis ke storan arduinosim/")
            values.clear()
            values.put(MediaStore.MediaColumns.IS_PENDING, 0)
            cr.update(uri, values, null, null)

            // Mirror also in app external arduinosim/ cache for instant enumeration
            val localMirrorDir = File(context.getExternalFilesDir(null), "arduinosim").apply { mkdirs() }
            File(localMirrorDir, fileName).writeBytes(payloadBytes)
            enriched.copy(storagePath = "Documents/arduinosim/$fileName")
        } else {
            val dir = File(context.getExternalFilesDir(null), "arduinosim").apply { mkdirs() }
            val outFile = File(dir, fileName)
            outFile.writeBytes(payloadBytes)
            enriched.copy(storagePath = "arduinosim/$fileName")
        }
    }

    fun loadDeviceArduinosimSketches(): List<SavedSketch> {
        val found = linkedMapOf<String, SavedSketch>()

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            try {
                val cr = context.contentResolver
                val collection = MediaStore.Files.getContentUri("external")
                cr.query(
                    collection,
                    arrayOf(MediaStore.MediaColumns._ID, MediaStore.MediaColumns.DISPLAY_NAME),
                    "${MediaStore.MediaColumns.DISPLAY_NAME} LIKE ? AND ${MediaStore.MediaColumns.RELATIVE_PATH} LIKE ?",
                    arrayOf("%.arduinosim.json", "%arduinosim%"),
                    "${MediaStore.MediaColumns.DATE_MODIFIED} DESC"
                )?.use { cursor ->
                    while (cursor.moveToNext()) {
                        val id = cursor.getLong(0)
                        val name = cursor.getString(1) ?: ""
                        val uri = ContentUris.withAppendedId(collection, id)
                        val raw = cr.openInputStream(uri)?.bufferedReader()?.use { it.readText() } ?: continue
                        runCatching {
                            val parsed = json.decodeFromString<SavedSketch>(raw)
                            found[parsed.id] = parsed.copy(
                                saveLocation = SaveLocation.STORAGE_ARDUINOSIM,
                                storagePath = parsed.storagePath ?: "Documents/arduinosim/$name"
                            )
                        }
                    }
                }
            } catch (_: Exception) {
            }
        }

        val appFolder = File(context.getExternalFilesDir(null), "arduinosim")
        if (appFolder.exists()) {
            appFolder.listFiles { f -> f.name.endsWith(".arduinosim.json") }?.forEach { file ->
                runCatching {
                    val parsed = json.decodeFromString<SavedSketch>(file.readText())
                    if (!found.containsKey(parsed.id)) {
                        found[parsed.id] = parsed.copy(
                            saveLocation = SaveLocation.STORAGE_ARDUINOSIM,
                            storagePath = parsed.storagePath ?: "arduinosim/${file.name}"
                        )
                    }
                }
            }
        }
        return found.values.sortedByDescending { it.updatedAt }
    }

    fun deleteDeviceArduinosimSketch(sketch: SavedSketch): Boolean {
        var deleted = false
        val targetFileName = sketch.storagePath?.substringAfterLast('/')
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            try {
                val cr = context.contentResolver
                val collection = MediaStore.Files.getContentUri("external")
                val selection = if (!targetFileName.isNullOrBlank()) {
                    "${MediaStore.MediaColumns.DISPLAY_NAME}=? AND ${MediaStore.MediaColumns.RELATIVE_PATH} LIKE ?"
                } else {
                    "${MediaStore.MediaColumns.DISPLAY_NAME} LIKE ? AND ${MediaStore.MediaColumns.RELATIVE_PATH} LIKE ?"
                }
                val args = if (!targetFileName.isNullOrBlank()) {
                    arrayOf(targetFileName, "%arduinosim%")
                } else {
                    arrayOf("%${sketch.id.takeLast(6)}.arduinosim.json", "%arduinosim%")
                }
                if (cr.delete(collection, selection, args) > 0) deleted = true
            } catch (_: Exception) {
            }
        }
        val appFolder = File(context.getExternalFilesDir(null), "arduinosim")
        if (appFolder.exists()) {
            appFolder.listFiles()?.forEach { f ->
                if ((targetFileName != null && f.name == targetFileName) || f.name.contains(sketch.id.takeLast(6))) {
                    if (f.delete()) deleted = true
                }
            }
        }
        return deleted
    }

    suspend fun loadCustomLibraries(): List<ArduinoLibrary>? {
        val raw = context.ideDataStore.data.first()[Keys.LIBRARIES] ?: return null
        return try {
            json.decodeFromString<List<ArduinoLibrary>>(raw)
        } catch (_: Exception) {
            null
        }
    }

    suspend fun saveLibraries(libraries: List<ArduinoLibrary>) {
        context.ideDataStore.edit { prefs ->
            prefs[Keys.LIBRARIES] = json.encodeToString(libraries)
        }
    }

    suspend fun loadCustomPlugins(): List<ComponentDefinition> {
        val raw = context.ideDataStore.data.first()[Keys.PLUGINS] ?: return emptyList()
        return try {
            json.decodeFromString<List<ComponentDefinition>>(raw)
        } catch (_: Exception) {
            emptyList()
        }
    }

    suspend fun saveCustomPlugins(plugins: List<ComponentDefinition>) {
        context.ideDataStore.edit { prefs ->
            prefs[Keys.PLUGINS] = json.encodeToString(plugins)
        }
    }

    fun writeSketchZip(
        sketchName: String,
        boardId: String,
        files: List<SketchFileTab>,
        circuitJson: String,
        outputStream: OutputStream
    ) {
        val folder = sketchName.replace(Regex("[^a-zA-Z0-9_-]"), "_")
        ZipOutputStream(outputStream).use { zos ->
            files.forEach { file ->
                zos.putNextEntry(ZipEntry("$folder/${file.name}"))
                zos.write(file.content.toByteArray(Charsets.UTF_8))
                zos.closeEntry()
            }
            zos.putNextEntry(ZipEntry("$folder/circuit.json"))
            zos.write(circuitJson.toByteArray(Charsets.UTF_8))
            zos.closeEntry()

            val metaJson = """{"sketchName":"$sketchName","boardId":"$boardId","exportedAt":${System.currentTimeMillis()}}"""
            zos.putNextEntry(ZipEntry("$folder/arduinosim.json"))
            zos.write(metaJson.toByteArray(Charsets.UTF_8))
            zos.closeEntry()
        }
    }
}
