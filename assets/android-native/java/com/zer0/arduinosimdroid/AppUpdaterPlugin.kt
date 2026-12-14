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
import java.io.RandomAccessFile
import java.net.HttpURLConnection
import java.net.URL
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.security.MessageDigest
import java.util.concurrent.atomic.AtomicBoolean
import java.util.zip.GZIPInputStream
import java.util.zip.ZipFile
import kotlin.concurrent.thread
import org.json.JSONObject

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

                // Also export a clean copy to public Downloads so user can transfer .exe to PC safely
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

    private fun verifyNsisExeInstaller(file: File) {
        val len = file.length()
        if (len < 10L * 1024L * 1024L) {
            file.delete()
            throw IllegalStateException("Fail pemasang Windows (.exe) terlalu kecil atau terpotong (${len / (1024 * 1024)} MB). Sila muat turun semula.")
        }
        RandomAccessFile(file, "r").use { raf ->
            val dos = ByteArray(64)
            raf.readFully(dos)
            if (dos[0].toInt() != 'M'.code || dos[1].toInt() != 'Z'.code) {
                file.delete()
                throw IllegalStateException("Header MZ tidak sah pada fail .exe (muat turun rosak atau halaman ralat HTML). Sila muat turun semula.")
            }
            val peOffset = ByteBuffer.wrap(dos, 0x3C, 4).order(ByteOrder.LITTLE_ENDIAN).int.toLong()
            if (peOffset < 64L || peOffset + 24L > len) {
                file.delete()
                throw IllegalStateException("Ofset PE tidak sah pada fail .exe.")
            }
            val peHdr = ByteArray(24)
            raf.seek(peOffset)
            raf.readFully(peHdr)
            if (peHdr[0].toInt() != 'P'.code || peHdr[1].toInt() != 'E'.code || peHdr[2].toInt() != 0 || peHdr[3].toInt() != 0) {
                file.delete()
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
                file.delete()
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
                file.delete()
                throw IllegalStateException("Penanda NSIS tidak ditemui — fail .exe mungkin rosak atau terpotong.")
            }
            val firstHeaderOffset = searchStart + (foundAt - 4)
            val wb = ByteBuffer.wrap(window).order(ByteOrder.LITTLE_ENDIAN)
            val headerLen = wb.getInt(foundAt - 4 + 20).toLong() and 0xFFFFFFFFL
            val allFollowingLen = wb.getInt(foundAt - 4 + 24).toLong() and 0xFFFFFFFFL
            val expectedEnd = firstHeaderOffset + allFollowingLen
            if (headerLen <= 0L || allFollowingLen < 1024L * 1024L || len < expectedEnd || (len - expectedEnd) > 65536L) {
                file.delete()
                throw IllegalStateException("Semakan integriti saiz NSIS gagal (fail .exe tidak lengkap: ${len / (1024 * 1024)} MB). Sila muat turun semula.")
            }
        }
    }

    private fun copyToPublicDownloads(src: File, fileName: String): String? {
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

                val mime = if (fileName.endsWith(".apk", ignoreCase = true)) {
                    "application/vnd.android.package-archive"
                } else {
                    "application/octet-stream"
                }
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
                    values.clear()
                    values.put(MediaStore.Downloads.IS_PENDING, 0)
                    resolver.update(uri, values, null, null)
                } catch (writeEx: Exception) {
                    try {
                        resolver.delete(uri, null, null)
                    } catch (_: Exception) {}
                    throw writeEx
                }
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
