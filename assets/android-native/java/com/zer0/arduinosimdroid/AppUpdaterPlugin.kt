package com.zer0.arduinosimdroid

import android.app.Activity
import android.content.ContentValues
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.provider.Settings
import android.util.Base64
import androidx.core.content.FileProvider
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.concurrent.atomic.AtomicBoolean
import java.util.zip.GZIPInputStream
import java.util.zip.ZipFile
import kotlin.concurrent.thread

@CapacitorPlugin(name = "AppUpdater")
class AppUpdaterPlugin : Plugin() {

    private val cancelRequested = AtomicBoolean(false)
    private val isDownloading = AtomicBoolean(false)

    @PluginMethod
    fun cancelDownload(call: PluginCall) {
        cancelRequested.set(true)
        call.resolve(JSObject().put("cancelled", true))
    }

    @PluginMethod
    fun downloadReleaseAsset(call: PluginCall) {
        val sourceUrl = call.getString("url")?.trim() ?: ""
        val fileName = (call.getString("fileName")?.trim() ?: "download.bin")
            .replace(Regex("[^a-zA-Z0-9._-]"), "_")
        val expectedSha256 = call.getString("expectedSha256")?.trim()?.lowercase()
        val sha256Url = call.getString("sha256Url")?.trim()

        if (sourceUrl.isEmpty()) {
            call.reject("URL muat turun kosong.")
            return
        }
        if (!isDownloading.compareAndSet(false, true)) {
            call.reject("Muat turun sedang berjalan.")
            return
        }

        cancelRequested.set(false)

        thread(name = "AppUpdaterDownload") {
            try {
                var targetSha = expectedSha256?.takeIf { it.length == 64 }
                if (targetSha == null && !sha256Url.isNullOrEmpty()) {
                    targetSha = fetchExpectedSha256(sha256Url)
                }

                val cacheDir = File(
                    context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS) ?: context.filesDir,
                    "updates"
                )
                cacheDir.mkdirs()

                val partFile = File(cacheDir, "$fileName.part")
                val finalFile = File(cacheDir, fileName)

                // If an existing partial file is corrupted or from a different build, start clean if size exceeds total
                var downloadedBytes = if (partFile.exists()) partFile.length() else 0L
                var totalBytes = -1L
                val maxAttempts = 25
                var attempt = 0
                var completed = false

                emitProgress(
                    fileName = fileName,
                    receivedBytes = downloadedBytes,
                    totalBytes = totalBytes,
                    percent = 0,
                    attempt = 1,
                    status = "Menyambung (sokongan VPN & resume aktif)..."
                )

                while (attempt < maxAttempts && !cancelRequested.get()) {
                    attempt++
                    var conn: HttpURLConnection? = null
                    try {
                        val resolvedUrl = resolveFinalUrl(sourceUrl)
                        conn = (URL(resolvedUrl).openConnection() as HttpURLConnection).apply {
                            connectTimeout = 25_000
                            readTimeout = 45_000
                            instanceFollowRedirects = true
                            setRequestProperty("User-Agent", "ArduinoSimDroid-Updater/1.0")
                            setRequestProperty("Accept-Encoding", "identity")
                            setRequestProperty("Connection", "close")
                            if (downloadedBytes > 0L) {
                                setRequestProperty("Range", "bytes=$downloadedBytes-")
                            }
                        }

                        val code = conn.responseCode
                        if (code == 416) {
                            // Requested range not satisfiable -> check if already complete
                            val cr = conn.getHeaderField("Content-Range")
                            val crTotal = cr?.substringAfter('/')?.toLongOrNull() ?: -1L
                            if (crTotal > 0 && downloadedBytes == crTotal) {
                                totalBytes = crTotal
                                completed = true
                                break
                            } else {
                                partFile.delete()
                                downloadedBytes = 0L
                                continue
                            }
                        }

                        if (code == 200) {
                            // Server ignored Range or starting fresh
                            if (downloadedBytes > 0L) {
                                partFile.delete()
                                downloadedBytes = 0L
                            }
                            val cl = conn.contentLengthLong
                            if (cl > 0) totalBytes = cl
                        } else if (code == 206) {
                            val cr = conn.getHeaderField("Content-Range")
                            val crTotal = cr?.substringAfter('/')?.toLongOrNull() ?: -1L
                            if (crTotal > 0) {
                                totalBytes = crTotal
                            } else if (conn.contentLengthLong > 0) {
                                totalBytes = downloadedBytes + conn.contentLengthLong
                            }
                        } else if (code == 403 || code == 410 || code == 429 || code >= 500) {
                            // Likely expired signed CDN token or transient VPN drop -> retry with fresh URL
                            emitProgress(
                                fileName = fileName,
                                receivedBytes = downloadedBytes,
                                totalBytes = totalBytes,
                                percent = calcPct(downloadedBytes, totalBytes),
                                attempt = attempt,
                                status = "Sambungan terputus (HTTP $code) — menyambung semula..."
                            )
                            Thread.sleep(minOf(12_000L, 1500L * attempt))
                            continue
                        } else {
                            throw IllegalStateException("Pelayan memulangkan HTTP $code")
                        }

                        val append = (code == 206 && downloadedBytes > 0L)
                        val buf = ByteArray(64 * 1024)
                        var lastEmitAt = 0L
                        var bytesSinceTick = 0L
                        var speedWindowStart = System.currentTimeMillis()
                        var currentSpeedBps = 0L

                        conn.inputStream.use { input ->
                            FileOutputStream(partFile, append).use { output ->
                                while (!cancelRequested.get()) {
                                    val read = input.read(buf)
                                    if (read == -1) break
                                    output.write(buf, 0, read)
                                    downloadedBytes += read
                                    bytesSinceTick += read

                                    val now = System.currentTimeMillis()
                                    val elapsed = now - speedWindowStart
                                    if (elapsed >= 1000L) {
                                        currentSpeedBps = (bytesSinceTick * 1000L) / elapsed
                                        bytesSinceTick = 0L
                                        speedWindowStart = now
                                    }
                                    if (now - lastEmitAt >= 350L) {
                                        lastEmitAt = now
                                        emitProgress(
                                            fileName = fileName,
                                            receivedBytes = downloadedBytes,
                                            totalBytes = totalBytes,
                                            percent = calcPct(downloadedBytes, totalBytes),
                                            speedBps = currentSpeedBps,
                                            attempt = attempt,
                                            status = "Memuat turun..."
                                        )
                                    }
                                }
                                output.flush()
                            }
                        }

                        if (cancelRequested.get()) {
                            call.reject("Muat turun dibatalkan.")
                            return@thread
                        }

                        if (totalBytes > 0 && downloadedBytes < totalBytes) {
                            emitProgress(
                                fileName = fileName,
                                receivedBytes = downloadedBytes,
                                totalBytes = totalBytes,
                                percent = calcPct(downloadedBytes, totalBytes),
                                attempt = attempt,
                                status = "Sambungan VPN terputus — menyambung dari ${(downloadedBytes / 1024 / 1024)} MB..."
                            )
                            Thread.sleep(minOf(10_000L, 1200L * attempt))
                            continue
                        }

                        completed = true
                        break
                    } catch (ex: Exception) {
                        if (cancelRequested.get()) {
                            call.reject("Muat turun dibatalkan.")
                            return@thread
                        }
                        if (attempt >= maxAttempts) {
                            throw ex
                        }
                        emitProgress(
                            fileName = fileName,
                            receivedBytes = downloadedBytes,
                            totalBytes = totalBytes,
                            percent = calcPct(downloadedBytes, totalBytes),
                            attempt = attempt,
                            status = "Cuba sambung semula (#$attempt): ${ex.localizedMessage ?: "Ralat rangkaian"}"
                        )
                        try {
                            Thread.sleep(minOf(12_000L, 1500L * attempt))
                        } catch (_: InterruptedException) {
                            // ignore
                        }
                    } finally {
                        conn?.disconnect()
                    }
                }

                if (!completed) {
                    call.reject("Muat turun gagal disiapkan selepas $maxAttempts cubaan.")
                    return@thread
                }

                emitProgress(
                    fileName = fileName,
                    receivedBytes = downloadedBytes,
                    totalBytes = if (totalBytes > 0) totalBytes else downloadedBytes,
                    percent = 99,
                    attempt = attempt,
                    status = "Mengesahkan integriti fail..."
                )

                val actualSha = computeSha256(partFile)
                if (targetSha != null && !actualSha.equals(targetSha, ignoreCase = true)) {
                    partFile.delete()
                    call.reject("Semakan SHA-256 tidak sepadan (dijangka ${targetSha.take(12)}..., dapat ${actualSha.take(12)}...). Sila cuba muat turun semula.")
                    return@thread
                }

                if (fileName.endsWith(".apk", ignoreCase = true)) {
                    verifyApkArchive(partFile)
                }

                if (finalFile.exists()) finalFile.delete()
                if (!partFile.renameTo(finalFile)) {
                    partFile.copyTo(finalFile, overwrite = true)
                    partFile.delete()
                }

                // Also export a copy to public Downloads so user can find .exe/.apk easily
                val publicSavedPath = copyToPublicDownloads(finalFile, fileName)

                emitProgress(
                    fileName = fileName,
                    receivedBytes = finalFile.length(),
                    totalBytes = finalFile.length(),
                    percent = 100,
                    attempt = attempt,
                    status = "Selesai & disahkan!"
                )

                val res = JSObject()
                    .put("ok", true)
                    .put("fileName", fileName)
                    .put("localPath", finalFile.absolutePath)
                    .put("publicPath", publicSavedPath ?: finalFile.absolutePath)
                    .put("sizeBytes", finalFile.length())
                    .put("sha256", actualSha)
                    .put("sha256Verified", targetSha != null)
                call.resolve(res)
            } catch (ex: Exception) {
                call.reject(ex.localizedMessage ?: "Ralat muat turun.")
            } finally {
                isDownloading.set(false)
            }
        }
    }

    @PluginMethod
    fun installApk(call: PluginCall) {
        val localPath = call.getString("localPath")?.trim() ?: ""
        if (localPath.isEmpty()) {
            call.reject("Laluan fail APK kosong.")
            return
        }
        val apkFile = File(localPath)
        if (!apkFile.exists()) {
            call.reject("Fail APK tidak ditemui: $localPath")
            return
        }

        val act: Activity? = activity
        if (act == null) {
            call.reject("Aktiviti Android tidak tersedia.")
            return
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !context.packageManager.canRequestPackageInstalls()) {
            val settingsIntent = Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES).apply {
                data = Uri.parse("package:${context.packageName}")
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            act.startActivity(settingsIntent)
            call.resolve(
                JSObject()
                    .put("launched", false)
                    .put("needsPermission", true)
                    .put("message", "Sila benarkan 'Install unknown apps' untuk ArduinoSim Droid kemudian tekan Pasang APK semula.")
            )
            return
        }

        val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", apkFile)
        val intent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, "application/vnd.android.package-archive")
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        act.startActivity(intent)
        call.resolve(JSObject().put("launched", true).put("needsPermission", false))
    }

    private fun resolveFinalUrl(initialUrl: String): String {
        var current = initialUrl
        for (i in 0 until 8) {
            val conn = (URL(current).openConnection() as HttpURLConnection).apply {
                instanceFollowRedirects = false
                requestMethod = "HEAD"
                connectTimeout = 20_000
                readTimeout = 20_000
                setRequestProperty("User-Agent", "ArduinoSimDroid-Updater/1.0")
            }
            try {
                val code = conn.responseCode
                if (code in 300..399) {
                    val loc = conn.getHeaderField("Location") ?: break
                    current = URL(URL(current), loc).toString()
                } else {
                    break
                }
            } finally {
                conn.disconnect()
            }
        }
        return current
    }

    private fun fetchExpectedSha256(shaUrl: String): String? {
        return try {
            val resolved = resolveFinalUrl(shaUrl)
            val conn = (URL(resolved).openConnection() as HttpURLConnection).apply {
                connectTimeout = 15_000
                readTimeout = 15_000
                setRequestProperty("User-Agent", "ArduinoSimDroid-Updater/1.0")
            }
            try {
                if (conn.responseCode !in 200..299) return null
                val text = conn.inputStream.bufferedReader().use { it.readText() }
                Regex("\\b([a-fA-F0-9]{64})\\b").find(text)?.groupValues?.get(1)?.lowercase()
            } finally {
                conn.disconnect()
            }
        } catch (_: Exception) {
            null
        }
    }

    private fun computeSha256(file: File): String {
        val md = MessageDigest.getInstance("SHA-256")
        val buf = ByteArray(64 * 1024)
        FileInputStream(file).use { fis ->
            while (true) {
                val n = fis.read(buf)
                if (n <= 0) break
                md.update(buf, 0, n)
            }
        }
        return md.digest().joinToString("") { "%02x".format(it) }
    }

    private fun verifyApkArchive(file: File) {
        ZipFile(file).use { zip ->
            if (zip.getEntry("AndroidManifest.xml") == null) {
                throw IllegalStateException("Arkib APK tidak sah (tiada AndroidManifest.xml).")
            }
        }
    }

    private fun copyToPublicDownloads(src: File, fileName: String): String? {
        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val mime = if (fileName.endsWith(".apk", ignoreCase = true)) {
                    "application/vnd.android.package-archive"
                } else {
                    "application/octet-stream"
                }
                val values = ContentValues().apply {
                    put(MediaStore.Downloads.DISPLAY_NAME, fileName)
                    put(MediaStore.Downloads.MIME_TYPE, mime)
                    put(MediaStore.Downloads.RELATIVE_PATH, "${Environment.DIRECTORY_DOWNLOADS}/ArduinoSim-Droid")
                    put(MediaStore.Downloads.IS_PENDING, 1)
                }
                val resolver = context.contentResolver
                val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values) ?: return null
                resolver.openOutputStream(uri)?.use { out ->
                    FileInputStream(src).use { inp -> inp.copyTo(out) }
                }
                values.clear()
                values.put(MediaStore.Downloads.IS_PENDING, 0)
                resolver.update(uri, values, null, null)
                "Download/ArduinoSim-Droid/$fileName"
            } else {
                @Suppress("DEPRECATION")
                val pubDir = File(
                    Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
                    "ArduinoSim-Droid"
                )
                pubDir.mkdirs()
                val dst = File(pubDir, fileName)
                src.copyTo(dst, overwrite = true)
                dst.absolutePath
            }
        } catch (_: Exception) {
            null
        }
    }

    private fun calcPct(received: Long, total: Long): Int {
        if (total <= 0L) return 0
        return ((received * 98L) / total).toInt().coerceIn(0, 98)
    }

    private fun emitProgress(
        fileName: String,
        receivedBytes: Long,
        totalBytes: Long,
        percent: Int,
        speedBps: Long = 0L,
        attempt: Int = 1,
        status: String
    ) {
        val payload = JSObject()
            .put("fileName", fileName)
            .put("receivedBytes", receivedBytes)
            .put("totalBytes", totalBytes)
            .put("percent", percent)
            .put("speedBps", speedBps)
            .put("attempt", attempt)
            .put("status", status)
        notifyListeners("downloadProgress", payload)
    }

    @PluginMethod
    fun fetchUrlText(call: PluginCall) {
        val sourceUrl = call.getString("url")?.trim() ?: ""
        val timeoutMs = call.getInt("timeoutMs") ?: 45000
        if (sourceUrl.isEmpty()) {
            call.reject("URL kosong.")
            return
        }
        thread(name = "AppUpdaterFetchText") {
            try {
                val resolved = resolveFinalUrl(sourceUrl)
                val conn = (URL(resolved).openConnection() as HttpURLConnection).apply {
                    instanceFollowRedirects = true
                    connectTimeout = timeoutMs
                    readTimeout = timeoutMs
                    setRequestProperty("User-Agent", "ArduinoSimDroid/1.0")
                    setRequestProperty("Accept-Encoding", "gzip")
                }
                try {
                    val code = conn.responseCode
                    if (code !in 200..299) {
                        call.reject("HTTP $code")
                        return@thread
                    }
                    val encoding = (conn.contentEncoding ?: "").lowercase()
                    val isGz = encoding.contains("gzip") || resolved.endsWith(".gz", ignoreCase = true)
                    val stream = if (isGz) GZIPInputStream(conn.inputStream) else conn.inputStream
                    val text = stream.bufferedReader(Charsets.UTF_8).use { it.readText() }
                    call.resolve(
                        JSObject()
                            .put("text", text)
                            .put("bytes", text.length)
                            .put("status", code)
                    )
                } finally {
                    conn.disconnect()
                }
            } catch (e: Exception) {
                call.reject("Gagal memuat turun URL: ${e.message}")
            }
        }
    }

    @PluginMethod
    fun downloadBinaryBase64(call: PluginCall) {
        val sourceUrl = call.getString("url")?.trim() ?: ""
        val timeoutMs = call.getInt("timeoutMs") ?: 45000
        if (sourceUrl.isEmpty()) {
            call.reject("URL kosong.")
            return
        }
        thread(name = "AppUpdaterDownloadBin") {
            try {
                val resolved = resolveFinalUrl(sourceUrl)
                val conn = (URL(resolved).openConnection() as HttpURLConnection).apply {
                    instanceFollowRedirects = true
                    connectTimeout = timeoutMs
                    readTimeout = timeoutMs
                    setRequestProperty("User-Agent", "ArduinoSimDroid/1.0")
                }
                try {
                    val code = conn.responseCode
                    if (code !in 200..299) {
                        call.reject("HTTP $code")
                        return@thread
                    }
                    val baos = ByteArrayOutputStream()
                    val buf = ByteArray(16 * 1024)
                    conn.inputStream.use { inp ->
                        while (true) {
                            val n = inp.read(buf)
                            if (n <= 0) break
                            baos.write(buf, 0, n)
                        }
                    }
                    val rawBytes = baos.toByteArray()
                    val b64 = Base64.encodeToString(rawBytes, Base64.NO_WRAP)
                    call.resolve(
                        JSObject()
                            .put("base64", b64)
                            .put("bytes", rawBytes.size)
                            .put("status", code)
                            .put("contentType", conn.contentType ?: "application/octet-stream")
                    )
                } finally {
                    conn.disconnect()
                }
            } catch (e: Exception) {
                call.reject("Gagal muat turun binari: ${e.message}")
            }
        }
    }
}
