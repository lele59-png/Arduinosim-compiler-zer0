package com.zer0.arduinosim.data

import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.content.pm.PackageInfoCompat
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import java.net.HttpURLConnection
import java.net.URL

data class ReleaseUpdateInfo(
    val repoSlug: String,
    val installedVersionName: String,
    val installedVersionCode: Long,
    val latestTag: String,
    val latestVersionName: String,
    val hasUpdate: Boolean,
    val releaseUrl: String,
    val apkDownloadUrl: String?,
    val releaseNotes: String
)

@Serializable
private data class GitHubAssetDto(
    val name: String = "",
    @SerialName("browser_download_url") val browserDownloadUrl: String = ""
)

@Serializable
private data class GitHubReleaseDto(
    @SerialName("tag_name") val tagName: String = "",
    val name: String = "",
    @SerialName("html_url") val htmlUrl: String = "",
    val body: String = "",
    val draft: Boolean = false,
    val prerelease: Boolean = false,
    val assets: List<GitHubAssetDto> = emptyList()
)

object AppUpdateChecker {
    const val DEFAULT_GITHUB_REPO = "lele59-png/Arduinosim-compiler-zer0"

    private val json = Json {
        ignoreUnknownKeys = true
        isLenient = true
    }

    fun getInstalledVersion(context: Context): Pair<String, Long> {
        return try {
            val pm = context.packageManager
            val pInfo = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                pm.getPackageInfo(context.packageName, PackageManager.PackageInfoFlags.of(0L))
            } else {
                @Suppress("DEPRECATION")
                pm.getPackageInfo(context.packageName, 0)
            }
            val verName = pInfo.versionName?.ifBlank { "1.0.0" } ?: "1.0.0"
            val verCode = PackageInfoCompat.getLongVersionCode(pInfo)
            verName to verCode
        } catch (_: Exception) {
            "1.0.0" to 1L
        }
    }

    fun normalizeRepoSlug(raw: String): String {
        val trimmed = raw.trim()
            .removePrefix("https://github.com/")
            .removePrefix("http://github.com/")
            .removeSuffix(".git")
            .trim('/')
        val parts = trimmed.split('/').filter { it.isNotBlank() }
        return if (parts.size >= 2) "${parts[0]}/${parts[1]}" else DEFAULT_GITHUB_REPO
    }

    suspend fun checkLatestRelease(context: Context, repoInput: String): Result<ReleaseUpdateInfo> =
        withContext(Dispatchers.IO) {
            runCatching {
                val repoSlug = normalizeRepoSlug(repoInput)
                val (installedName, installedCode) = getInstalledVersion(context)
                val endpoint = URL("https://api.github.com/repos/$repoSlug/releases/latest")
                val conn = (endpoint.openConnection() as HttpURLConnection).apply {
                    requestMethod = "GET"
                    connectTimeout = 10_000
                    readTimeout = 10_000
                    setRequestProperty("Accept", "application/vnd.github+json")
                    setRequestProperty("User-Agent", "ArduinoSimDroid/$installedName")
                }

                try {
                    val code = conn.responseCode
                    if (code == 404) {
                        throw IllegalStateException("Tiada GitHub Release diterbitkan lagi untuk $repoSlug.")
                    }
                    if (code !in 200..299) {
                        val errBody = conn.errorStream?.bufferedReader()?.readText().orEmpty()
                        throw IllegalStateException("GitHub API HTTP $code ${errBody.take(120)}")
                    }
                    val body = conn.inputStream.bufferedReader().use { it.readText() }
                    val dto = json.decodeFromString<GitHubReleaseDto>(body)
                    val remoteTag = dto.tagName.ifBlank { dto.name }
                    val remoteVer = remoteTag.trim().removePrefix("v").removePrefix("V")
                    val apkAsset = dto.assets.firstOrNull {
                        it.name.endsWith(".apk", ignoreCase = true) && !it.name.contains("latest", ignoreCase = true)
                    } ?: dto.assets.firstOrNull { it.name.endsWith(".apk", ignoreCase = true) }

                    val newer = compareSemVer(remoteVer, installedName) > 0
                    val fallbackUrl = "https://github.com/$repoSlug/releases/latest"
                    ReleaseUpdateInfo(
                        repoSlug = repoSlug,
                        installedVersionName = installedName,
                        installedVersionCode = installedCode,
                        latestTag = remoteTag.ifBlank { "v$remoteVer" },
                        latestVersionName = remoteVer.ifBlank { installedName },
                        hasUpdate = newer,
                        releaseUrl = dto.htmlUrl.ifBlank { fallbackUrl },
                        apkDownloadUrl = apkAsset?.browserDownloadUrl?.takeIf { it.isNotBlank() },
                        releaseNotes = dto.body.trim()
                    )
                } finally {
                    conn.disconnect()
                }
            }
        }

    internal fun compareSemVer(remote: String, local: String): Int {
        val rNums = parseVersionSegments(remote)
        val lNums = parseVersionSegments(local)
        val maxLen = maxOf(rNums.size, lNums.size)
        for (i in 0 until maxLen) {
            val rv = rNums.getOrElse(i) { 0L }
            val lv = lNums.getOrElse(i) { 0L }
            if (rv != lv) return rv.compareTo(lv)
        }
        return 0
    }

    private fun parseVersionSegments(raw: String): List<Long> {
        val cleaned = raw.trim().removePrefix("v").removePrefix("V").substringBefore('-').substringBefore('+')
        return Regex("\\d+").findAll(cleaned).mapNotNull { it.value.toLongOrNull() }.toList()
    }
}
