import React, { useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FolderOpen,
  Play,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { ReleaseUpdateInfo } from '../types/models';
import {
  cancelResilientDownload,
  downloadReleaseAssetResilient,
  extractFileNameFromUrl,
  formatDownloadBytes,
  getReleaseDownloaderRuntime,
  installAndroidApkFile,
  launchWindowsInstallerFile,
  revealDownloadedFileInFolder,
  type ReleaseDownloadProgress,
  type ReleaseDownloadResult,
} from '../hardware/releaseDownloader';

interface ReleaseDownloadControlsProps {
  updateInfo: ReleaseUpdateInfo;
  isMs: boolean;
  compact?: boolean;
}

export const ReleaseDownloadControls: React.FC<ReleaseDownloadControlsProps> = ({
  updateInfo,
  isMs,
  compact = false,
}) => {
  const runtime = getReleaseDownloaderRuntime();
  const isNativeResilient = runtime === 'ANDROID_NATIVE' || runtime === 'WINDOWS_ELECTRON';

  const [downloadingKind, setDownloadingKind] = useState<'apk' | 'exe' | null>(null);
  const [progress, setProgress] = useState<ReleaseDownloadProgress | null>(null);
  const [completedResult, setCompletedResult] = useState<{
    kind: 'apk' | 'exe';
    result: ReleaseDownloadResult;
  } | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [copiedKind, setCopiedKind] = useState<'apk' | 'exe' | null>(null);
  const [installFeedback, setInstallFeedback] = useState<string | null>(null);

  const startResilientDownload = async (kind: 'apk' | 'exe') => {
    const url = kind === 'apk' ? updateInfo.apkDownloadUrl : updateInfo.exeDownloadUrl;
    if (!url) return;

    const fallbackName =
      kind === 'apk'
        ? 'MicroControlSim.apk'
        : 'MicroControlSim-Setup.exe';
    const fileName = extractFileNameFromUrl(url, fallbackName);
    const expectedSha256 = kind === 'apk' ? updateInfo.apkSha256 : updateInfo.exeSha256;
    const sha256Url = kind === 'apk' ? updateInfo.apkSha256Url : updateInfo.exeSha256Url;

    setDownloadingKind(kind);
    setCompletedResult(null);
    setErrorText(null);
    setInstallFeedback(null);
    setProgress({
      fileName,
      receivedBytes: 0,
      totalBytes: -1,
      percent: 0,
      attempt: 1,
      status: isMs ? 'Menyambung (sokongan VPN & resume aktif)...' : 'Connecting (VPN-resilient resume)...',
    });

    const result = await downloadReleaseAssetResilient(
      {
        url,
        fileName,
        expectedSha256,
        sha256Url,
      },
      (ev) => setProgress(ev)
    );

    setDownloadingKind(null);
    if (result.ok) {
      setCompletedResult({ kind, result });
    } else {
      setErrorText(result.error || (isMs ? 'Muat turun gagal.' : 'Download failed.'));
    }
  };

  const handleCopyUrl = async (kind: 'apk' | 'exe') => {
    const url = kind === 'apk' ? updateInfo.apkDownloadUrl : updateInfo.exeDownloadUrl;
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedKind(kind);
      window.setTimeout(() => setCopiedKind(null), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleInstallApk = async () => {
    if (!completedResult?.result.localPath) return;
    setInstallFeedback(null);
    try {
      const res = await installAndroidApkFile(completedResult.result.localPath);
      if (res.needsPermission && res.message) {
        setInstallFeedback(res.message);
      }
    } catch (err) {
      setInstallFeedback(err instanceof Error ? err.message : String(err));
    }
  };

  const handleLaunchExe = async () => {
    if (!completedResult?.result.localPath) return;
    setInstallFeedback(null);
    const res = await launchWindowsInstallerFile(completedResult.result.localPath);
    if (!res.ok && res.error) setInstallFeedback(res.error);
  };

  const handleRevealFolder = async () => {
    if (!completedResult?.result.localPath) return;
    await revealDownloadedFileInFolder(completedResult.result.localPath);
  };

  const btnBase = compact
    ? 'inline-flex items-center gap-1 px-2.5 py-1 rounded text-white font-semibold text-xs'
    : 'h-8 px-3 rounded-lg text-white text-xs font-semibold inline-flex items-center gap-1.5';

  const speedLabel =
    progress?.speedBps && progress.speedBps > 0
      ? progress.speedBps >= 1024 * 1024
        ? `${(progress.speedBps / (1024 * 1024)).toFixed(1)} MB/s`
        : `${Math.round(progress.speedBps / 1024)} KB/s`
      : null;

  return (
    <div className="space-y-2 pt-1">
      <div className="flex flex-wrap items-center gap-2">
        <a
          href={updateInfo.releaseUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={`${btnBase} bg-sky-600 hover:bg-sky-500`}
        >
          <ExternalLink className="w-3.5 h-3.5" />
          <span>GitHub Releases</span>
        </a>

        {updateInfo.apkDownloadUrl &&
          (isNativeResilient ? (
            <button
              type="button"
              disabled={downloadingKind !== null}
              onClick={() => void startResilientDownload('apk')}
              className={`${btnBase} bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50`}
            >
              <Download className="w-3.5 h-3.5" />
              <span>
                {downloadingKind === 'apk'
                  ? isMs
                    ? 'Memuat Turun APK...'
                    : 'Downloading APK...'
                  : compact
                  ? 'APK (Auto-Resume)'
                  : isMs
                  ? 'Muat Turun APK (Auto-Resume)'
                  : 'Download APK (Auto-Resume)'}
              </span>
            </button>
          ) : (
            <a
              href={updateInfo.apkDownloadUrl}
              download
              target="_blank"
              rel="noopener noreferrer"
              className={`${btnBase} bg-emerald-600 hover:bg-emerald-500`}
            >
              <Download className="w-3.5 h-3.5" />
              <span>{compact ? 'APK' : isMs ? 'Muat Turun APK' : 'Download APK'}</span>
            </a>
          ))}

        {updateInfo.exeDownloadUrl &&
          (isNativeResilient ? (
            <button
              type="button"
              disabled={downloadingKind !== null}
              onClick={() => void startResilientDownload('exe')}
              className={`${btnBase} bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50`}
            >
              <Download className="w-3.5 h-3.5" />
              <span>
                {downloadingKind === 'exe'
                  ? isMs
                    ? 'Memuat Turun EXE...'
                    : 'Downloading EXE...'
                  : compact
                  ? 'EXE (Auto-Resume)'
                  : isMs
                  ? 'Muat Turun Windows EXE (Auto-Resume)'
                  : 'Download Windows EXE (Auto-Resume)'}
              </span>
            </button>
          ) : (
            <a
              href={updateInfo.exeDownloadUrl}
              download
              target="_blank"
              rel="noopener noreferrer"
              className={`${btnBase} bg-indigo-600 hover:bg-indigo-500`}
            >
              <Download className="w-3.5 h-3.5" />
              <span>{compact ? 'EXE' : isMs ? 'Muat Turun Windows EXE' : 'Download EXE'}</span>
            </a>
          ))}

        {updateInfo.apkDownloadUrl && (
          <button
            type="button"
            onClick={() => void handleCopyUrl('apk')}
            className="h-7 px-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] text-[11px] font-medium inline-flex items-center gap-1 hover:border-teal-500/60"
            title={isMs ? 'Salin pautan muat turun APK' : 'Copy APK download URL'}
          >
            <Copy className="w-3 h-3" />
            <span>{copiedKind === 'apk' ? (isMs ? 'APK Disalin' : 'APK Copied') : 'URL APK'}</span>
          </button>
        )}

        {updateInfo.exeDownloadUrl && (
          <button
            type="button"
            onClick={() => void handleCopyUrl('exe')}
            className="h-7 px-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] text-[11px] font-medium inline-flex items-center gap-1 hover:border-teal-500/60"
            title={isMs ? 'Salin pautan muat turun EXE' : 'Copy EXE download URL'}
          >
            <Copy className="w-3 h-3" />
            <span>{copiedKind === 'exe' ? (isMs ? 'EXE Disalin' : 'EXE Copied') : 'URL EXE'}</span>
          </button>
        )}

        {updateInfo.exeSha256Url && (
          <a
            href={updateInfo.exeSha256Url}
            target="_blank"
            rel="noopener noreferrer"
            className="h-7 px-2 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] text-[11px] font-medium inline-flex items-center gap-1 hover:border-teal-500/60"
            title={isMs ? 'Semak nilai SHA-256 rasmi pemasang Windows (.exe)' : 'View official Windows (.exe) SHA-256 checksum'}
          >
            <ShieldCheck className="w-3 h-3" />
            <span>EXE SHA-256</span>
          </a>
        )}
      </div>

      {downloadingKind && progress && (
        <div className="rounded-lg border border-teal-500/35 bg-teal-500/10 p-2.5 space-y-1.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-teal-300 truncate">{progress.fileName}</span>
            <button
              type="button"
              onClick={() => void cancelResilientDownload()}
              className="px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 hover:bg-rose-500/30 text-[11px] font-semibold inline-flex items-center gap-1"
            >
              <X className="w-3 h-3" />
              <span>{isMs ? 'Batal' : 'Cancel'}</span>
            </button>
          </div>
          <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-teal-500 transition-all duration-200"
              style={{ width: `${Math.max(2, Math.min(100, progress.percent || 0))}%` }}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300">
            <span>{progress.status}</span>
            <span className="font-mono">
              {formatDownloadBytes(progress.receivedBytes)}
              {progress.totalBytes > 0 ? ` / ${formatDownloadBytes(progress.totalBytes)}` : ''}
              {` (${progress.percent}%)`}
              {speedLabel ? ` • ${speedLabel}` : ''}
              {progress.attempt && progress.attempt > 1 ? ` • #${progress.attempt}` : ''}
            </span>
          </div>
        </div>
      )}

      {errorText && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-2.5 text-xs text-rose-300 space-y-1">
          <div className="font-semibold">{errorText}</div>
          <div className="text-[11px] text-rose-200/80">
            {isMs
              ? 'Fail separa masih disimpan — tekan butang muat turun sekali lagi untuk sambung dari bait terakhir.'
              : 'Partial progress is preserved — click download again to resume from the last byte.'}
          </div>
        </div>
      )}

      {completedResult && completedResult.result.ok && (
        <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-2.5 space-y-2 text-xs">
          <div className="flex items-center gap-1.5 font-semibold text-emerald-300">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>
              {isMs
                ? `Muat turun selesai (${formatDownloadBytes(completedResult.result.sizeBytes || 0)})`
                : `Download complete (${formatDownloadBytes(completedResult.result.sizeBytes || 0)})`}
            </span>
            {completedResult.result.sha256Verified && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/20 text-[10px] text-emerald-200">
                <ShieldCheck className="w-3 h-3" />
                SHA-256 OK
              </span>
            )}
          </div>
          {completedResult.result.publicPath && (
            <div className="text-[11px] text-slate-300 font-mono break-all">
              {completedResult.result.publicPath}
            </div>
          )}
          {completedResult.result.sha256 && (
            <div className="text-[10px] text-slate-400 font-mono break-all">
              SHA-256: {completedResult.result.sha256}
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            {completedResult.kind === 'apk' && runtime === 'ANDROID_NATIVE' && (
              <button
                type="button"
                onClick={() => void handleInstallApk()}
                className="h-7 px-3 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Play className="w-3.5 h-3.5" />
                <span>{isMs ? 'Pasang APK Sekarang' : 'Install APK Now'}</span>
              </button>
            )}
            {completedResult.kind === 'exe' && runtime === 'WINDOWS_ELECTRON' && (
              <button
                type="button"
                onClick={() => void handleLaunchExe()}
                className="h-7 px-3 rounded bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Play className="w-3.5 h-3.5" />
                <span>{isMs ? 'Jalankan Installer (.exe)' : 'Run Installer (.exe)'}</span>
              </button>
            )}
            {runtime === 'WINDOWS_ELECTRON' && (
              <button
                type="button"
                onClick={() => void handleRevealFolder()}
                className="h-7 px-2.5 rounded border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] text-xs font-medium inline-flex items-center gap-1.5"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                <span>{isMs ? 'Buka Folder' : 'Open Folder'}</span>
              </button>
            )}
          </div>
          {completedResult.kind === 'exe' && runtime === 'ANDROID_NATIVE' && (
            <div className="text-[11px] text-amber-200/90 leading-relaxed">
              {isMs
                ? 'Nota PC: Salin fail .exe ke folder Desktop/Downloads PC terlebih dahulu sebelum dibuka — jangan buka terus dari telefon (USB MTP) bagi mengelak ralat NSIS.'
                : 'PC Note: Copy the .exe onto a local PC folder before running — do not double-click directly inside USB MTP phone storage, which triggers NSIS Error.'}
            </div>
          )}
          {installFeedback && (
            <div className="text-[11px] text-amber-300">{installFeedback}</div>
          )}
        </div>
      )}

      <p className="text-[11px] text-slate-400 leading-relaxed">
        {isNativeResilient
          ? isMs
            ? 'Sokongan VPN aktif: muat turun dalam aplikasi menyambung semula automatik (HTTP Range) jika sambungan terputus dan mengesahkan SHA-256 sebelum dipasang.'
            : 'VPN supported: in-app downloads automatically resume via HTTP Range on network drops and verify SHA-256 integrity.'
          : isMs
          ? 'Sokongan VPN aktif: anda boleh muat turun terus dengan VPN atau salin pautan URL untuk pengurus muat turun. Untuk Windows (.exe), pastikan fail disalin ke folder PC sebelum dijalankan.'
          : 'VPN supported: download directly with VPN or copy the URL for a download manager. On Windows (.exe), copy the file to a local PC folder before running.'}
      </p>
    </div>
  );
};
