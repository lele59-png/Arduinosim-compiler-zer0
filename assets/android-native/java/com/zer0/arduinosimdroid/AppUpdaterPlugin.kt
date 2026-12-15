package com.zer0.arduinosimdroid

import android.app.Activity
import android.content.ClipData
import android.content.ContentValues
import android.content.Intent
import android.media.MediaScannerConnection
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.DocumentsContract
import android.provider.MediaStore
import android.provider.OpenableColumns
import android.provider.Settings
import android.util.Base64
import androidx.activity.result.ActivityResult
import androidx.core.content.FileProvider
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import java.io.BufferedInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.InputStream
import java.io.RandomAccessFile
import java.net.HttpURLConnection
import java.net.Inet4Address
import java.net.NetworkInterface
import java.net.ServerSocket
import java.net.Socket
import java.net.SocketException
import java.net.URL
import java.net.URLEncoder
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.security.MessageDigest
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import java.util.zip.CRC32
import java.util.zip.GZIPInputStream
import java.util.zip.ZipFile
import kotlin.concurrent.thread
import org.json.JSONObject

@CapacitorPlugin(name = "AppUpdater")
class AppUpdaterPlugin : Plugin() {

    private val cancelRequested = AtomicBoolean(false)
    private val isDownloading = AtomicBoolean(false)

    @Volatile
    private var wifiShareServer: ServerSocket? = null
    @Volatile
    private var wifiShareExecutor: ExecutorService? = null
    private val wifiShareRunning = AtomicBoolean(false)

    override fun handleOnDestroy() {
        stopWifiShareInternal()
        super.handleOnDestroy()
    }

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
                val metaFile = File(cacheDir, "$fileName.part.meta")
                val finalFile = File(cacheDir, fileName)

                // Verify sidecar metadata so a leftover .part from a previous build/URL is never stitched onto a new file
                var savedEtag: String? = null
                var savedTotalBytes = -1L
                if (partFile.exists()) {
                    var metaValid = false
                    if (metaFile.exists()) {
                        try {
                            val meta = JSONObject(metaFile.readText(Charsets.UTF_8))
                            val metaUrl = meta.optString("sourceUrl", "")
                            val metaSha = meta.optString("expectedSha256", "")
                            val shaOk = targetSha == null || metaSha.isEmpty() || metaSha.equals(targetSha, ignoreCase = true)
                            if (metaUrl == sourceUrl && shaOk) {
                                metaValid = true
                                savedEtag = meta.optString("etag", "").ifBlank { null }
                                savedTotalBytes = meta.optLong("totalBytes", -1L)
                            }
                        } catch (_: Exception) {
                            metaValid = false
                        }
                    }
                    if (!metaValid) {
                        partFile.delete()
                        metaFile.delete()
                    }
                }

                var downloadedBytes = if (partFile.exists()) partFile.length() else 0L
                var totalBytes = savedTotalBytes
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
                    // Always re-sync from actual disk size so interrupted writes never misalign HTTP Range offsets
                    downloadedBytes = if (partFile.exists()) partFile.length() else 0L
                    if (totalBytes > 0L && downloadedBytes > totalBytes) {
                        partFile.delete()
                        metaFile.delete()
                        savedEtag = null
                        totalBytes = -1L
                        downloadedBytes = 0L
                    }
                    var conn: HttpURLConnection? = null
                    try {
                        val resolvedUrl = resolveFinalUrl(sourceUrl)
                        conn = (URL(resolvedUrl).openConnection() as HttpURLConnection).apply {
                            connectTimeout = 25_000
                            readTimeout = 45_000
                            instanceFollowRedirects = true
                            setRequestProperty("User-Agent", "MicroControlSim-Updater/1.0")
                            setRequestProperty("Accept-Encoding", "identity")
                            setRequestProperty("Connection", "close")
                            if (downloadedBytes > 0L) {
                                setRequestProperty("Range", "bytes=$downloadedBytes-")
                                if (!savedEtag.isNullOrEmpty()) {
                                    setRequestProperty("If-Range", savedEtag)
                                }
                            }
                        }

                        val code = conn.responseCode
                        if (code == 416) {
                            val cr = conn.getHeaderField("Content-Range")
                            val crTotal = cr?.substringAfter('/')?.toLongOrNull() ?: -1L
                            if (crTotal > 0 && downloadedBytes == crTotal) {
                                totalBytes = crTotal
                                completed = true
                                break
                            } else {
                                partFile.delete()
                                metaFile.delete()
                                savedEtag = null
                                downloadedBytes = 0L
                                continue
                            }
                        }

                        val remoteEtag = conn.getHeaderField("ETag")?.trim()?.ifBlank { null }

                        if (code == 200) {
                            // Server ignored Range / If-Range mismatch -> restart cleanly from byte 0
                            if (downloadedBytes > 0L) {
                                partFile.delete()
                                downloadedBytes = 0L
                            }
                            val cl = conn.contentLengthLong
                            if (cl > 0) totalBytes = cl
                            savedEtag = remoteEtag
                        } else if (code == 206) {
                            val cr = conn.getHeaderField("Content-Range")
                            val crTotal = cr?.substringAfter('/')?.toLongOrNull() ?: -1L
                            val remoteTotal = if (crTotal > 0) {
                                crTotal
                            } else if (conn.contentLengthLong > 0) {
                                downloadedBytes + conn.contentLengthLong
                            } else {
                                -1L
                            }
                            val etagChanged = savedEtag != null && remoteEtag != null && savedEtag != remoteEtag
                            val sizeChanged = totalBytes > 0L && remoteTotal > 0L && totalBytes != remoteTotal
                            if (etagChanged || sizeChanged) {
                                partFile.delete()
                                metaFile.delete()
                                savedEtag = null
                                totalBytes = -1L
                                downloadedBytes = 0L
                                continue
                            }
                            if (remoteTotal > 0L) totalBytes = remoteTotal
                            if (savedEtag == null && remoteEtag != null) savedEtag = remoteEtag
                        } else if (code == 403 || code == 410 || code == 429 || code >= 500) {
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

                        try {
                            val metaObj = JSONObject()
                                .put("sourceUrl", sourceUrl)
                                .put("expectedSha256", targetSha ?: "")
                                .put("etag", savedEtag ?: "")
                                .put("totalBytes", totalBytes)
                            metaFile.writeText(metaObj.toString(), Charsets.UTF_8)
                        } catch (_: Exception) {
                            // non-fatal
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

                if (targetSha == null && !sha256Url.isNullOrEmpty()) {
                    targetSha = fetchExpectedSha256(sha256Url)
                }

                val actualSha = computeSha256(partFile)
                if (targetSha != null && !actualSha.equals(targetSha, ignoreCase = true)) {
                    partFile.delete()
                    metaFile.delete()
                    call.reject("Semakan SHA-256 tidak sepadan (dijangka ${targetSha.take(12)}..., dapat ${actualSha.take(12)}...). Sila cuba muat turun semula.")
                    return@thread
                }

                if (fileName.endsWith(".apk", ignoreCase = true)) {
                    verifyApkArchive(partFile)
                } else if (fileName.endsWith(".exe", ignoreCase = true)) {
                    verifyNsisExeInstaller(partFile)
                }

                if (finalFile.exists()) finalFile.delete()
                if (!partFile.renameTo(finalFile)) {
                    partFile.copyTo(finalFile, overwrite = true)
                    partFile.delete()
                }
                metaFile.delete()

                // Also export a clean, SHA-256 verified copy to public Downloads so user can transfer .exe to PC safely
                val publicSavedPath = copyToPublicDownloads(finalFile, fileName, actualSha)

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
                    .put("message", "Sila benarkan 'Install unknown apps' untuk MicroControlSim kemudian tekan Pasang APK semula.")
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

    @PluginMethod
    fun checkDownloadedAsset(call: PluginCall) {
        val rawName = (call.getString("fileName")?.trim() ?: "")
            .replace(Regex("[^a-zA-Z0-9._-]"), "_")
        val expectedSha = call.getString("expectedSha256")?.trim()?.lowercase()?.takeIf { it.length == 64 }
        if (rawName.isEmpty()) {
            call.resolve(JSObject().put("exists", false))
            return
        }

        thread(name = "AppUpdaterCheckAsset") {
            try {
                val cacheDir = File(
                    context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS) ?: context.filesDir,
                    "updates"
                )
                val targetFile = File(cacheDir, rawName)
                if (!targetFile.exists() || !targetFile.isFile || targetFile.length() <= 0L) {
                    call.resolve(JSObject().put("exists", false))
                    return@thread
                }

                if (rawName.endsWith(".apk", ignoreCase = true)) {
                    verifyApkArchive(targetFile)
                } else if (rawName.endsWith(".exe", ignoreCase = true)) {
                    verifyNsisExeInstaller(targetFile)
                }

                val actualSha = computeSha256(targetFile)
                if (expectedSha != null && !actualSha.equals(expectedSha, ignoreCase = true)) {
                    call.resolve(JSObject().put("exists", false))
                    return@thread
                }

                val publicPath = "Download/MicroControlSim/$rawName"
                call.resolve(
                    JSObject()
                        .put("exists", true)
                        .put("ok", true)
                        .put("fileName", rawName)
                        .put("localPath", targetFile.absolutePath)
                        .put("publicPath", publicPath)
                        .put("sizeBytes", targetFile.length())
                        .put("sha256", actualSha)
                        .put("sha256Verified", expectedSha != null)
                )
            } catch (_: Exception) {
                call.resolve(JSObject().put("exists", false))
            }
        }
    }

    @PluginMethod
    fun shareDownloadedFile(call: PluginCall) {
        val localPath = call.getString("localPath")?.trim() ?: ""
        val customName = call.getString("fileName")?.trim()
        if (localPath.isEmpty()) {
            call.reject("Laluan fail kosong.")
            return
        }
        val file = File(localPath)
        if (!file.exists() || !file.isFile) {
            call.reject("Fail tidak ditemui: $localPath")
            return
        }
        val act: Activity? = activity
        if (act == null) {
            call.reject("Aktiviti Android tidak tersedia.")
            return
        }
        try {
            val displayName = customName?.ifBlank { null } ?: file.name
            val mime = guessMimeForFile(displayName)
            shareFileInternal(act, file, displayName, mime)
            call.resolve(JSObject().put("shared", true).put("fileName", displayName))
        } catch (ex: Exception) {
            call.reject("Gagal membuka dialog kongsi Android: ${ex.localizedMessage ?: "ralat"}")
        }
    }

    @PluginMethod
    fun saveExportedBlobToDownloads(call: PluginCall) {
        val rawName = (call.getString("fileName")?.trim() ?: "export.bin")
            .replace(Regex("[^a-zA-Z0-9._-]"), "_")
        val b64 = call.getString("base64")?.trim() ?: ""
        val mimeType = call.getString("mimeType")?.trim()?.ifBlank { null } ?: guessMimeForFile(rawName)
        val alsoShare = call.getBoolean("alsoShare") ?: false

        if (b64.isEmpty()) {
            call.reject("Data fail kosong.")
            return
        }

        thread(name = "AppUpdaterSaveExport") {
            try {
                val bytes = Base64.decode(b64, Base64.DEFAULT)
                val exportDir = File(
                    context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS) ?: context.filesDir,
                    "updates/exports"
                )
                exportDir.mkdirs()
                val outFile = File(exportDir, rawName)
                FileOutputStream(outFile, false).use { fos ->
                    fos.write(bytes)
                    fos.flush()
                }
                val sha = computeSha256(outFile)
                val publicPath = copyToPublicDownloads(outFile, rawName, sha, writeChecksumCompanion = false)

                if (alsoShare) {
                    activity?.let { act ->
                        act.runOnUiThread {
                            try {
                                shareFileInternal(act, outFile, rawName, mimeType)
                            } catch (_: Exception) {}
                        }
                    }
                }

                call.resolve(
                    JSObject()
                        .put("ok", true)
                        .put("fileName", rawName)
                        .put("localPath", outFile.absolutePath)
                        .put("publicPath", publicPath ?: outFile.absolutePath)
                        .put("sizeBytes", outFile.length())
                        .put("sha256", sha)
                )
            } catch (ex: Exception) {
                call.reject("Gagal menyimpan fail ke Download: ${ex.localizedMessage ?: "ralat"}")
            }
        }
    }

    @PluginMethod
    fun startWifiFileShare(call: PluginCall) {
        val localPath = call.getString("localPath")?.trim() ?: ""
        val fileNameArg = call.getString("fileName")?.trim()
        val providedSha = call.getString("sha256")?.trim()?.lowercase()?.takeIf { it.length == 64 }

        if (localPath.isEmpty()) {
            call.reject("Laluan fail kosong.")
            return
        }
        val file = File(localPath)
        if (!file.exists() || !file.isFile || file.length() <= 0L) {
            call.reject("Fail tidak ditemui pada storan telefon: $localPath")
            return
        }

        thread(name = "AppUpdaterWifiShareStart") {
            try {
                stopWifiShareInternal()

                val displayName = fileNameArg?.ifBlank { null } ?: file.name
                val fileSha = providedSha ?: computeSha256(file)
                val fileSize = file.length()

                val server = try {
                    ServerSocket(8766)
                } catch (_: Exception) {
                    ServerSocket(0)
                }
                val port = server.localPort
                val executor = Executors.newCachedThreadPool()
                wifiShareServer = server
                wifiShareExecutor = executor
                wifiShareRunning.set(true)

                thread(name = "AppUpdaterWifiShareAccept", isDaemon = true) {
                    while (wifiShareRunning.get() && !server.isClosed) {
                        try {
                            val client = server.accept()
                            executor.execute {
                                handleWifiShareClient(client, file, displayName, fileSize, fileSha)
                            }
                        } catch (_: SocketException) {
                            break
                        } catch (_: Exception) {
                            if (!wifiShareRunning.get() || server.isClosed) break
                        }
                    }
                }

                val urls = collectLanHttpUrls(port)
                val urlsArr = JSArray()
                for (u in urls) urlsArr.put(u)

                call.resolve(
                    JSObject()
                        .put("ok", true)
                        .put("port", port)
                        .put("fileName", displayName)
                        .put("sizeBytes", fileSize)
                        .put("sha256", fileSha)
                        .put("urls", urlsArr)
                )
            } catch (ex: Exception) {
                stopWifiShareInternal()
                call.reject("Gagal memulakan pelayan pemindahan Wi-Fi: ${ex.localizedMessage ?: "ralat"}")
            }
        }
    }

    @PluginMethod
    fun stopWifiFileShare(call: PluginCall) {
        stopWifiShareInternal()
        call.resolve(JSObject().put("stopped", true))
    }

    @PluginMethod
    fun prepareUsbMtpCopy(call: PluginCall) {
        val localPathArg = call.getString("localPath")?.trim() ?: ""
        val rawFileName = (call.getString("fileName")?.trim() ?: "")
            .replace(Regex("[^a-zA-Z0-9._-]"), "_")
        val expectedSha = call.getString("expectedSha256")?.trim()?.lowercase()?.takeIf { it.length == 64 }

        thread(name = "AppUpdaterPrepareUsbMtp") {
            try {
                val cacheDir = File(
                    context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS) ?: context.filesDir,
                    "updates"
                )
                val targetFile = when {
                    localPathArg.isNotEmpty() -> File(localPathArg)
                    rawFileName.isNotEmpty() -> File(cacheDir, rawFileName)
                    else -> null
                }
                if (targetFile == null || !targetFile.exists() || !targetFile.isFile || targetFile.length() <= 0L) {
                    call.reject("Fail sumber tidak ditemui pada storan telefon.")
                    return@thread
                }

                val displayName = rawFileName.ifBlank { targetFile.name }
                if (displayName.endsWith(".apk", ignoreCase = true)) {
                    verifyApkArchive(targetFile)
                } else if (displayName.endsWith(".exe", ignoreCase = true)) {
                    verifyNsisExeInstaller(targetFile, deleteOnFail = false)
                }

                val actualSha = computeSha256(targetFile)
                if (expectedSha != null && !actualSha.equals(expectedSha, ignoreCase = true)) {
                    call.reject("Semakan SHA-256 tidak sepadan (dijangka ${expectedSha.take(12)}..., dapat ${actualSha.take(12)}...). Fail di telefon mungkin rosak.")
                    return@thread
                }

                val publicPath = copyToPublicDownloads(targetFile, displayName, actualSha, writeChecksumCompanion = true)
                    ?: throw IllegalStateException("Gagal menulis salinan bersih ke Download/MicroControlSim.")
                triggerUsbMtpMediaScan(displayName)
                triggerUsbMtpMediaScan("$displayName.sha256")

                call.resolve(
                    JSObject()
                        .put("ok", true)
                        .put("fileName", displayName)
                        .put("localPath", targetFile.absolutePath)
                        .put("publicPath", publicPath)
                        .put("sizeBytes", targetFile.length())
                        .put("sha256", actualSha)
                        .put("sha256Verified", expectedSha != null)
                )
            } catch (ex: Exception) {
                call.reject(ex.localizedMessage ?: "Gagal menyediakan fail untuk pemindahan USB.")
            }
        }
    }

    @PluginMethod
    fun verifyPickedExeForUsb(call: PluginCall) {
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = "*/*"
            putExtra(
                Intent.EXTRA_MIME_TYPES,
                arrayOf(
                    "application/x-msdownload",
                    "application/vnd.microsoft.portable-executable",
                    "application/octet-stream",
                    "*/*"
                )
            )
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                try {
                    val downloadHintUri = Uri.parse("content://com.android.externalstorage.documents/document/primary%3ADownload")
                    putExtra(DocumentsContract.EXTRA_INITIAL_URI, downloadHintUri)
                } catch (_: Exception) {
                    // ignore if ROM does not support initial URI hint
                }
            }
        }
        startActivityForResult(call, intent, "handleVerifyExeResult")
    }

    @ActivityCallback
    private fun handleVerifyExeResult(call: PluginCall?, result: ActivityResult) {
        if (call == null) return
        if (result.resultCode != Activity.RESULT_OK) {
            call.resolve(JSObject().put("ok", false).put("cancelled", true))
            return
        }
        val uri = result.data?.data
        if (uri == null) {
            call.resolve(JSObject().put("ok", false).put("cancelled", true))
            return
        }

        val expectedShaArg = call.getString("expectedSha256")?.trim()?.lowercase()?.takeIf { it.length == 64 }
        val sha256Url = call.getString("sha256Url")?.trim()
        val fallbackName = (call.getString("targetFileName")?.trim() ?: "MicroControlSim-Setup.exe")
            .replace(Regex("[^a-zA-Z0-9._-]"), "_")

        thread(name = "AppUpdaterVerifyPickedExe") {
            var tmpFile: File? = null
            try {
                val pickedName = resolveDisplayNameFromUri(uri, fallbackName)
                val sanitizedName = pickedName.replace(Regex("[^a-zA-Z0-9._-]"), "_")
                if (!sanitizedName.endsWith(".exe", ignoreCase = true)) {
                    call.reject("Fail yang dipilih bukan pemasang .exe ($sanitizedName).")
                    return@thread
                }

                val cacheDir = File(
                    context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS) ?: context.filesDir,
                    "updates"
                )
                cacheDir.mkdirs()
                tmpFile = File(cacheDir, "$sanitizedName.usbverify.tmp")
                if (tmpFile.exists()) tmpFile.delete()

                context.contentResolver.openInputStream(uri)?.use { inp ->
                    FileOutputStream(tmpFile, false).use { out ->
                        val buf = ByteArray(64 * 1024)
                        while (true) {
                            val n = inp.read(buf)
                            if (n <= 0) break
                            out.write(buf, 0, n)
                        }
                        out.flush()
                    }
                } ?: throw IllegalStateException("Gagal membaca fail .exe yang dipilih.")

                verifyNsisExeInstaller(tmpFile, deleteOnFail = false)

                var targetSha = expectedShaArg
                if (targetSha == null && !sha256Url.isNullOrEmpty()) {
                    targetSha = fetchExpectedSha256(sha256Url)
                }
                val actualSha = computeSha256(tmpFile)
                if (targetSha != null && !actualSha.equals(targetSha, ignoreCase = true)) {
                    call.reject("Fail .exe Chrome gagal semakan SHA-256 (dijangka ${targetSha.take(12)}..., dapat ${actualSha.take(12)}...). Muat turun Chrome/VPN tersebut telah rosak — sila guna butang Auto-Resume dalam aplikasi.")
                    return@thread
                }

                val finalName = fallbackName.ifBlank { sanitizedName }
                val finalFile = File(cacheDir, finalName)
                if (finalFile.exists()) finalFile.delete()
                if (!tmpFile.renameTo(finalFile)) {
                    tmpFile.copyTo(finalFile, overwrite = true)
                    tmpFile.delete()
                }
                tmpFile = null

                val publicPath = copyToPublicDownloads(finalFile, finalName, actualSha, writeChecksumCompanion = true)
                    ?: throw IllegalStateException("Gagal menyalin fail disahkan ke Download/MicroControlSim.")
                triggerUsbMtpMediaScan(finalName)
                triggerUsbMtpMediaScan("$finalName.sha256")

                call.resolve(
                    JSObject()
                        .put("ok", true)
                        .put("fileName", finalName)
                        .put("sourceName", sanitizedName)
                        .put("localPath", finalFile.absolutePath)
                        .put("publicPath", publicPath)
                        .put("sizeBytes", finalFile.length())
                        .put("sha256", actualSha)
                        .put("sha256Verified", targetSha != null)
                )
            } catch (ex: Exception) {
                call.reject(ex.localizedMessage ?: "Gagal mengesahkan fail .exe untuk USB.")
            } finally {
                try {
                    if (tmpFile != null && tmpFile.exists()) tmpFile.delete()
                } catch (_: Exception) {}
            }
        }
    }

    private fun resolveDisplayNameFromUri(uri: Uri, fallback: String): String {
        try {
            context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { cursor ->
                if (cursor.moveToFirst()) {
                    val idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                    if (idx >= 0) {
                        val name = cursor.getString(idx)?.trim()
                        if (!name.isNullOrEmpty()) return name
                    }
                }
            }
        } catch (_: Exception) {}
        return uri.lastPathSegment?.substringAfterLast('/')?.ifBlank { null } ?: fallback
    }

    private fun triggerUsbMtpMediaScan(fileName: String) {
        try {
            @Suppress("DEPRECATION")
            val pubDir = File(
                Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
                "MicroControlSim"
            )
            val target = File(pubDir, fileName)
            if (target.exists()) {
                MediaScannerConnection.scanFile(context, arrayOf(target.absolutePath), null, null)
            }
        } catch (_: Exception) {
            // ignore on scoped storage ROMs
        }
    }

    private fun stopWifiShareInternal() {
        wifiShareRunning.set(false)
        try {
            wifiShareServer?.close()
        } catch (_: Exception) {}
        wifiShareServer = null
        try {
            wifiShareExecutor?.shutdownNow()
        } catch (_: Exception) {}
        wifiShareExecutor = null
    }

    private fun shareFileInternal(act: Activity, file: File, displayName: String, mimeType: String) {
        val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
        val sendIntent = Intent(Intent.ACTION_SEND).apply {
            type = mimeType
            putExtra(Intent.EXTRA_STREAM, uri)
            putExtra(Intent.EXTRA_SUBJECT, displayName)
            putExtra(Intent.EXTRA_TEXT, "MicroControlSim: $displayName (${file.length() / (1024 * 1024)} MB)")
            clipData = ClipData.newUri(context.contentResolver, displayName, uri)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        val chooser = Intent.createChooser(sendIntent, "Hantar $displayName ke Laptop").apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        act.startActivity(chooser)
    }

    private fun guessMimeForFile(name: String): String {
        val lower = name.lowercase()
        return when {
            lower.endsWith(".apk") -> "application/vnd.android.package-archive"
            lower.endsWith(".zip") -> "application/zip"
            lower.endsWith(".json") -> "application/json"
            lower.endsWith(".txt") || lower.endsWith(".ino") || lower.endsWith(".hex") || lower.endsWith(".sha256") -> "text/plain"
            else -> "application/octet-stream"
        }
    }

    private fun collectLanHttpUrls(port: Int): List<String> {
        val prioritized = mutableListOf<Pair<Int, String>>()
        try {
            val ifaces = NetworkInterface.getNetworkInterfaces()
            while (ifaces != null && ifaces.hasMoreElements()) {
                val nif = ifaces.nextElement()
                if (!nif.isUp || nif.isLoopback) continue
                val nName = (nif.name ?: "").lowercase()
                val rank = when {
                    nName.startsWith("ap") || nName.startsWith("swlan") -> 0
                    nName.startsWith("wlan") -> 1
                    nName.startsWith("rndis") || nName.startsWith("usb") -> 2
                    else -> 3
                }
                val addrs = nif.inetAddresses
                while (addrs != null && addrs.hasMoreElements()) {
                    val addr = addrs.nextElement()
                    if (addr is Inet4Address && !addr.isLoopbackAddress) {
                        val ip = addr.hostAddress ?: continue
                        if (!ip.startsWith("127.")) {
                            prioritized.add(rank to "http://$ip:$port")
                        }
                    }
                }
            }
        } catch (_: Exception) {
            // ignore enumeration errors
        }
        val sorted = prioritized.sortedBy { it.first }.map { it.second }.distinct()
        return if (sorted.isNotEmpty()) sorted else listOf("http://192.168.43.1:$port")
    }

    private fun handleWifiShareClient(
        socket: Socket,
        file: File,
        fileName: String,
        fileSize: Long,
        sha256: String
    ) {
        try {
            socket.soTimeout = 30_000
            val inp = BufferedInputStream(socket.getInputStream())
            val out = socket.getOutputStream()

            val headerBytes = ByteArrayOutputStream()
            var prev3 = 0
            var prev2 = 0
            var prev1 = 0
            while (headerBytes.size() < 16_384) {
                val b = inp.read()
                if (b == -1) break
                headerBytes.write(b)
                if (prev3 == '\r'.code && prev2 == '\n'.code && prev1 == '\r'.code && b == '\n'.code) break
                prev3 = prev2
                prev2 = prev1
                prev1 = b
            }
            val rawHeader = headerBytes.toString(Charsets.ISO_8859_1.name())
            val lines = rawHeader.split("\r\n")
            val reqLine = lines.firstOrNull() ?: return
            val parts = reqLine.split(" ")
            if (parts.size < 2) return
            val method = parts[0].uppercase()
            val rawPath = parts[1].substringBefore('?')

            var rangeHeader: String? = null
            for (ln in lines.drop(1)) {
                val idx = ln.indexOf(':')
                if (idx > 0 && ln.substring(0, idx).trim().equals("Range", ignoreCase = true)) {
                    rangeHeader = ln.substring(idx + 1).trim()
                }
            }

            if (rawPath == "/" || rawPath == "/index.html") {
                val mb = String.format(java.util.Locale.US, "%.1f MB", fileSize / (1024.0 * 1024.0))
                val safeUrlName = URLEncoder.encode(fileName, "UTF-8").replace("+", "%20")
                val html = """<!DOCTYPE html>
<html lang="ms">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>MicroControlSim Transfer — $fileName</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #0f172a; color: #e2e8f0; margin: 0; padding: 24px; display: flex; justify-content: center; }
    .card { max-width: 560px; width: 100%; background: #1e293b; border: 1px solid #334155; border-radius: 16px; padding: 24px; box-shadow: 0 20px 50px rgba(0,0,0,0.4); }
    h1 { margin: 0 0 8px; font-size: 20px; color: #2dd4bf; }
    .meta { font-size: 13px; color: #94a3b8; margin-bottom: 18px; line-height: 1.5; }
    .sha { font-family: ui-monospace, monospace; font-size: 11px; background: #0f172a; padding: 10px 12px; border-radius: 8px; border: 1px solid #334155; word-break: break-all; color: #a7f3d0; margin-bottom: 18px; }
    .btn { display: inline-block; width: 100%; box-sizing: border-box; text-align: center; background: #14b8a6; color: #042f2e; font-weight: 700; font-size: 15px; padding: 14px 18px; border-radius: 10px; text-decoration: none; margin-bottom: 10px; }
    .btn:hover { background: #2dd4bf; }
    .btn2 { display: inline-block; width: 100%; box-sizing: border-box; text-align: center; background: #0f172a; color: #cbd5e1; border: 1px solid #475569; font-weight: 600; font-size: 13px; padding: 10px 14px; border-radius: 10px; text-decoration: none; }
    .cmd { font-family: ui-monospace, monospace; font-size: 11px; color: #cbd5e1; margin-top: 14px; }
  </style>
</head>
<body>
  <div class="card">
    <h1>Pemindahan Wi-Fi MicroControlSim</h1>
    <div class="meta">Fail disahkan dari telefon anda dan sedia dimuat turun ke laptop:<br/><strong>$fileName</strong> ($mb · $fileSize bytes)</div>
    <div class="sha">SHA-256: $sha256</div>
    <a class="btn" href="/download/$safeUrlName">Muat Turun ke Laptop ($mb)</a>
    <a class="btn2" href="/sha256">Muat Turun Fail Semakan (.sha256)</a>
    <div class="cmd">Semak di Windows CMD: <code>certutil -hashfile $fileName SHA256</code></div>
  </div>
</body>
</html>"""
                val body = html.toByteArray(Charsets.UTF_8)
                val hdr = (
                    "HTTP/1.1 200 OK\r\n" +
                    "Content-Type: text/html; charset=utf-8\r\n" +
                    "Content-Length: ${body.size}\r\n" +
                    "Cache-Control: no-store\r\n" +
                    "Connection: close\r\n\r\n"
                ).toByteArray(Charsets.ISO_8859_1)
                out.write(hdr)
                if (method != "HEAD") out.write(body)
                out.flush()
                return
            }

            if (rawPath == "/sha256") {
                val body = "$sha256  $fileName\n".toByteArray(Charsets.UTF_8)
                val hdr = (
                    "HTTP/1.1 200 OK\r\n" +
                    "Content-Type: text/plain; charset=utf-8\r\n" +
                    "Content-Disposition: attachment; filename=\"$fileName.sha256\"\r\n" +
                    "Content-Length: ${body.size}\r\n" +
                    "Cache-Control: no-store\r\n" +
                    "Connection: close\r\n\r\n"
                ).toByteArray(Charsets.ISO_8859_1)
                out.write(hdr)
                if (method != "HEAD") out.write(body)
                out.flush()
                return
            }

            if (rawPath == "/download" || rawPath.startsWith("/download/")) {
                var start = 0L
                var end = fileSize - 1L
                var isRange = false

                if (!rangeHeader.isNullOrEmpty() && rangeHeader.startsWith("bytes=", ignoreCase = true)) {
                    val spec = rangeHeader.substring(6).trim().substringBefore(',')
                    val dash = spec.indexOf('-')
                    if (dash >= 0) {
                        val sStr = spec.substring(0, dash).trim()
                        val eStr = spec.substring(dash + 1).trim()
                        val parsedStart = sStr.toLongOrNull()
                        val parsedEnd = eStr.toLongOrNull()
                        if (parsedStart != null) {
                            start = parsedStart
                            end = parsedEnd ?: (fileSize - 1L)
                            isRange = true
                        } else if (parsedEnd != null && parsedEnd > 0L) {
                            start = maxOf(0L, fileSize - parsedEnd)
                            end = fileSize - 1L
                            isRange = true
                        }
                    }
                }

                if (isRange && (start < 0L || start >= fileSize || end < start)) {
                    val hdr = (
                        "HTTP/1.1 416 Range Not Satisfiable\r\n" +
                        "Content-Range: bytes */$fileSize\r\n" +
                        "Connection: close\r\n\r\n"
                    ).toByteArray(Charsets.ISO_8859_1)
                    out.write(hdr)
                    out.flush()
                    return
                }
                if (end >= fileSize) end = fileSize - 1L
                val contentLen = (end - start) + 1L

                val statusLine = if (isRange) "HTTP/1.1 206 Partial Content\r\n" else "HTTP/1.1 200 OK\r\n"
                val rangeLine = if (isRange) "Content-Range: bytes $start-$end/$fileSize\r\n" else ""
                val hdr = (
                    statusLine +
                    "Content-Type: ${guessMimeForFile(fileName)}\r\n" +
                    "Content-Disposition: attachment; filename=\"$fileName\"\r\n" +
                    "Accept-Ranges: bytes\r\n" +
                    rangeLine +
                    "Content-Length: $contentLen\r\n" +
                    "Cache-Control: no-store\r\n" +
                    "Connection: close\r\n\r\n"
                ).toByteArray(Charsets.ISO_8859_1)
                out.write(hdr)
                out.flush()

                if (method != "HEAD") {
                    RandomAccessFile(file, "r").use { raf ->
                        raf.seek(start)
                        val buf = ByteArray(128 * 1024)
                        var remaining = contentLen
                        while (remaining > 0L && wifiShareRunning.get()) {
                            val toRead = minOf(buf.size.toLong(), remaining).toInt()
                            val n = raf.read(buf, 0, toRead)
                            if (n <= 0) break
                            out.write(buf, 0, n)
                            remaining -= n
                        }
                    }
                    out.flush()
                }
                return
            }

            val notFound = "Not Found".toByteArray(Charsets.UTF_8)
            val hdr = (
                "HTTP/1.1 404 Not Found\r\n" +
                "Content-Length: ${notFound.size}\r\n" +
                "Connection: close\r\n\r\n"
            ).toByteArray(Charsets.ISO_8859_1)
            out.write(hdr)
            out.write(notFound)
            out.flush()
        } catch (_: Exception) {
            // ignore client disconnect
        } finally {
            try {
                socket.close()
            } catch (_: Exception) {}
        }
    }

    private fun resolveFinalUrl(initialUrl: String): String {
        var current = initialUrl
        for (i in 0 until 8) {
            val conn = (URL(current).openConnection() as HttpURLConnection).apply {
                instanceFollowRedirects = false
                requestMethod = "HEAD"
                connectTimeout = 20_000
                readTimeout = 20_000
                setRequestProperty("User-Agent", "MicroControlSim-Updater/1.0")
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
        for (attempt in 1..3) {
            try {
                val resolved = resolveFinalUrl(shaUrl)
                val conn = (URL(resolved).openConnection() as HttpURLConnection).apply {
                    connectTimeout = 15_000
                    readTimeout = 15_000
                    setRequestProperty("User-Agent", "MicroControlSim-Updater/1.0")
                }
                try {
                    if (conn.responseCode in 200..299) {
                        val text = conn.inputStream.bufferedReader().use { it.readText() }
                        val found = Regex("\\b([a-fA-F0-9]{64})\\b").find(text)?.groupValues?.get(1)?.lowercase()
                        if (found != null) return found
                    }
                } finally {
                    conn.disconnect()
                }
            } catch (_: Exception) {
                // retry on transient VPN/network error
            }
            if (attempt < 3) {
                try { Thread.sleep(1000L * attempt) } catch (_: InterruptedException) {}
            }
        }
        return null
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

    private fun verifyNsisExeInstaller(file: File, deleteOnFail: Boolean = true) {
        val len = file.length()
        if (len < 10L * 1024L * 1024L) {
            if (deleteOnFail) file.delete()
            throw IllegalStateException("Fail pemasang Windows (.exe) terlalu kecil atau terpotong (${len / (1024 * 1024)} MB). Sila muat turun semula.")
        }
        RandomAccessFile(file, "r").use { raf ->
            val dos = ByteArray(64)
            raf.readFully(dos)
            if (dos[0].toInt() != 'M'.code || dos[1].toInt() != 'Z'.code) {
                if (deleteOnFail) file.delete()
                throw IllegalStateException("Header MZ tidak sah pada fail .exe (muat turun rosak atau halaman ralat HTML). Sila muat turun semula.")
            }
            val peOffset = ByteBuffer.wrap(dos, 0x3C, 4).order(ByteOrder.LITTLE_ENDIAN).int.toLong()
            if (peOffset < 64L || peOffset + 24L > len) {
                if (deleteOnFail) file.delete()
                throw IllegalStateException("Ofset PE tidak sah pada fail .exe.")
            }
            val peHdr = ByteArray(24)
            raf.seek(peOffset)
            raf.readFully(peHdr)
            if (peHdr[0].toInt() != 'P'.code || peHdr[1].toInt() != 'E'.code || peHdr[2].toInt() != 0 || peHdr[3].toInt() != 0) {
                if (deleteOnFail) file.delete()
                throw IllegalStateException("Header PE tidak sah pada fail .exe.")
            }
            val peBuf = ByteBuffer.wrap(peHdr).order(ByteOrder.LITTLE_ENDIAN)
            val numSections = peBuf.getShort(6).toInt() and 0xFFFF
            val optHeaderSize = peBuf.getShort(20).toInt() and 0xFFFF
            val secStart = peOffset + 24L + optHeaderSize
            var peEnd = secStart + numSections * 40L
            val secBuf = ByteArray(40)
            for (i in 0 until numSections) {
                raf.seek(secStart + i * 40L)
                raf.readFully(secBuf)
                val sb = ByteBuffer.wrap(secBuf).order(ByteOrder.LITTLE_ENDIAN)
                val rawSize = sb.getInt(16).toLong() and 0xFFFFFFFFL
                val rawPtr = sb.getInt(20).toLong() and 0xFFFFFFFFL
                if (rawPtr + rawSize > peEnd) peEnd = rawPtr + rawSize
            }
            val searchStart = maxOf(0L, peEnd - 4096L)
            val searchLen = minOf(65536L, len - searchStart).toInt()
            if (searchLen < 28) {
                if (deleteOnFail) file.delete()
                throw IllegalStateException("Data arkib NSIS hilang pada fail .exe.")
            }
            val window = ByteArray(searchLen)
            raf.seek(searchStart)
            raf.readFully(window)
            val sig = byteArrayOf(
                0xEF.toByte(), 0xBE.toByte(), 0xAD.toByte(), 0xDE.toByte(),
                'N'.code.toByte(), 'u'.code.toByte(), 'l'.code.toByte(), 'l'.code.toByte(),
                's'.code.toByte(), 'o'.code.toByte(), 'f'.code.toByte(), 't'.code.toByte(),
                'I'.code.toByte(), 'n'.code.toByte(), 's'.code.toByte(), 't'.code.toByte()
            )
            var foundAt = -1
            for (idx in 4..(searchLen - 24)) {
                var ok = true
                for (k in sig.indices) {
                    if (window[idx + k] != sig[k]) {
                        ok = false
                        break
                    }
                }
                if (ok) {
                    foundAt = idx
                    break
                }
            }
            if (foundAt < 4) {
                if (deleteOnFail) file.delete()
                throw IllegalStateException("Penanda NSIS tidak ditemui — fail .exe mungkin rosak atau terpotong.")
            }
            val firstHeaderOffset = searchStart + (foundAt - 4)
            val wb = ByteBuffer.wrap(window).order(ByteOrder.LITTLE_ENDIAN)
            val flags = wb.getInt(foundAt - 4).toLong() and 0xFFFFFFFFL
            val headerLen = wb.getInt(foundAt - 4 + 20).toLong() and 0xFFFFFFFFL
            val allFollowingLen = wb.getInt(foundAt - 4 + 24).toLong() and 0xFFFFFFFFL
            val expectedEnd = firstHeaderOffset + allFollowingLen
            if (headerLen <= 0L || allFollowingLen < 1024L * 1024L || len < expectedEnd || (len - expectedEnd) > 65536L) {
                if (deleteOnFail) file.delete()
                throw IllegalStateException("Semakan integriti saiz NSIS gagal (fail .exe tidak lengkap: ${len / (1024 * 1024)} MB). Sila muat turun semula.")
            }

            // Verify exact NSIS CRC32 (bytes [512 .. expectedEnd - 4] vs uint32_le at expectedEnd - 4) when FH_FLAGS_NO_CRC (bit 4) is clear
            if ((flags and 4L) == 0L && expectedEnd > 520L) {
                val dataEnd = expectedEnd - 4L
                val crc = CRC32()
                val buf = ByteArray(256 * 1024)
                var pos = 512L
                raf.seek(pos)
                while (pos < dataEnd) {
                    val toRead = minOf(buf.size.toLong(), dataEnd - pos).toInt()
                    val n = raf.read(buf, 0, toRead)
                    if (n <= 0) break
                    crc.update(buf, 0, n)
                    pos += n
                }
                if (pos != dataEnd) {
                    if (deleteOnFail) file.delete()
                    throw IllegalStateException("Fail .exe terpotong sebelum tamat aliran CRC32 NSIS.")
                }
                val crcTail = ByteArray(4)
                raf.seek(dataEnd)
                raf.readFully(crcTail)
                val storedCrc = ByteBuffer.wrap(crcTail).order(ByteOrder.LITTLE_ENDIAN).int.toLong() and 0xFFFFFFFFL
                val computedCrc = crc.value and 0xFFFFFFFFL
                if (computedCrc != storedCrc) {
                    if (deleteOnFail) file.delete()
                    throw IllegalStateException("Semakan CRC32 NSIS gagal pada fail .exe (muat turun rosak). Sila muat turun semula.")
                }
            }
        }
    }

    private fun copyToPublicDownloads(
        src: File,
        fileName: String,
        expectedSha256: String,
        writeChecksumCompanion: Boolean = true
    ): String? {
        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val resolver = context.contentResolver
                val relPath = "${Environment.DIRECTORY_DOWNLOADS}/MicroControlSim"
                // Delete stale/duplicate files with the same name so MTP always shows a single verified file
                try {
                    resolver.delete(
                        MediaStore.Downloads.EXTERNAL_CONTENT_URI,
                        "${MediaStore.Downloads.DISPLAY_NAME}=? AND ${MediaStore.Downloads.RELATIVE_PATH} LIKE ?",
                        arrayOf(fileName, "$relPath%")
                    )
                } catch (_: Exception) {
                    // ignore cleanup failure
                }

                val mime = guessMimeForFile(fileName)
                val values = ContentValues().apply {
                    put(MediaStore.Downloads.DISPLAY_NAME, fileName)
                    put(MediaStore.Downloads.MIME_TYPE, mime)
                    put(MediaStore.Downloads.RELATIVE_PATH, relPath)
                    put(MediaStore.Downloads.IS_PENDING, 1)
                }
                val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values) ?: return null
                try {
                    val expectedLen = src.length()
                    var copiedBytes = 0L
                    resolver.openOutputStream(uri)?.use { out ->
                        FileInputStream(src).use { inp ->
                            val buf = ByteArray(64 * 1024)
                            while (true) {
                                val n = inp.read(buf)
                                if (n <= 0) break
                                out.write(buf, 0, n)
                                copiedBytes += n
                            }
                        }
                        out.flush()
                    } ?: throw IllegalStateException("Gagal membuka strim output Downloads")
                    if (copiedBytes != expectedLen) {
                        throw IllegalStateException("Salinan ke Download tidak lengkap ($copiedBytes/$expectedLen bait)")
                    }
                    // Read back from MediaStore URI to confirm stored bytes match expected SHA-256 before publishing
                    val md = MessageDigest.getInstance("SHA-256")
                    var readBackBytes = 0L
                    resolver.openInputStream(uri)?.use { verifyIn ->
                        val vBuf = ByteArray(64 * 1024)
                        while (true) {
                            val n = verifyIn.read(vBuf)
                            if (n <= 0) break
                            md.update(vBuf, 0, n)
                            readBackBytes += n
                        }
                    } ?: throw IllegalStateException("Gagal mengesahkan semula fail dalam Downloads")
                    val writtenSha = md.digest().joinToString("") { "%02x".format(it) }
                    if (readBackBytes != expectedLen || !writtenSha.equals(expectedSha256, ignoreCase = true)) {
                        throw IllegalStateException("Salinan Downloads gagal pengesahan SHA-256")
                    }
                    values.clear()
                    values.put(MediaStore.Downloads.IS_PENDING, 0)
                    resolver.update(uri, values, null, null)
                } catch (writeEx: Exception) {
                    try {
                        resolver.delete(uri, null, null)
                    } catch (_: Exception) {}
                    throw writeEx
                }

                if (writeChecksumCompanion && (fileName.endsWith(".exe", ignoreCase = true) || fileName.endsWith(".apk", ignoreCase = true))) {
                    try {
                        val shaName = "$fileName.sha256"
                        resolver.delete(
                            MediaStore.Downloads.EXTERNAL_CONTENT_URI,
                            "${MediaStore.Downloads.DISPLAY_NAME}=? AND ${MediaStore.Downloads.RELATIVE_PATH} LIKE ?",
                            arrayOf(shaName, "$relPath%")
                        )
                        val shaVals = ContentValues().apply {
                            put(MediaStore.Downloads.DISPLAY_NAME, shaName)
                            put(MediaStore.Downloads.MIME_TYPE, "text/plain")
                            put(MediaStore.Downloads.RELATIVE_PATH, relPath)
                            put(MediaStore.Downloads.IS_PENDING, 1)
                        }
                        resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, shaVals)?.let { shaUri ->
                            resolver.openOutputStream(shaUri)?.use { out ->
                                out.write("$expectedSha256  $fileName\n".toByteArray(Charsets.UTF_8))
                                out.flush()
                            }
                            shaVals.clear()
                            shaVals.put(MediaStore.Downloads.IS_PENDING, 0)
                            resolver.update(shaUri, shaVals, null, null)
                        }
                    } catch (_: Exception) {
                        // non-fatal companion checksum write
                    }
                }
                triggerUsbMtpMediaScan(fileName)
                triggerUsbMtpMediaScan("$fileName.sha256")
                "Download/MicroControlSim/$fileName"
            } else {
                @Suppress("DEPRECATION")
                val pubDir = File(
                    Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
                    "MicroControlSim"
                )
                pubDir.mkdirs()
                val dst = File(pubDir, fileName)
                if (dst.exists()) dst.delete()
                src.copyTo(dst, overwrite = true)
                if (dst.length() != src.length() || !computeSha256(dst).equals(expectedSha256, ignoreCase = true)) {
                    dst.delete()
                    return null
                }
                val scanPaths = mutableListOf(dst.absolutePath)
                if (writeChecksumCompanion && (fileName.endsWith(".exe", ignoreCase = true) || fileName.endsWith(".apk", ignoreCase = true))) {
                    try {
                        val shaFile = File(pubDir, "$fileName.sha256")
                        shaFile.writeText("$expectedSha256  $fileName\n", Charsets.UTF_8)
                        scanPaths.add(shaFile.absolutePath)
                    } catch (_: Exception) {}
                }
                try {
                    MediaScannerConnection.scanFile(context, scanPaths.toTypedArray(), null, null)
                } catch (_: Exception) {}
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
                    setRequestProperty("User-Agent", "MicroControlSim/1.0")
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
                    setRequestProperty("User-Agent", "MicroControlSim/1.0")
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
