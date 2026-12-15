import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FolderOpen,
  Play,
  Share2,
  ShieldCheck,
  Usb,
  Wifi,
  X,
} from 'lucide-react';
import type { ReleaseUpdateInfo } from '../types/models';
import {
  canWebShare,
  cancelResilientDownload,
  checkDownloadedReleaseAsset,
  downloadReleaseAssetResilient,
  extractFileNameFromUrl,
  formatDownloadBytes,
  getReleaseDownloaderRuntime,
  importWindowsExeFromUsbPhone,
  installAndroidApkFile,
  launchWindowsInstallerFile,
  prepareAndroidUsbMtpCopy,
  revealDownloadedFileInFolder,
  shareDownloadedReleaseFile,
  startAndroidWifiFileShare,
  stopAndroidWifiFileShare,
  verifyAndroidChromeExeForUsb,
  type ReleaseDownloadProgress,
  type ReleaseDownloadResult,
  type WifiFileShareInfo,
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
  const [errorCanBrowseLocal, setErrorCanBrowseLocal] = useState(false);
  const [copiedKind, setCopiedKind] = useState<'apk' | 'exe' | 'wifi' | null>(null);
  const [installFeedback, setInstallFeedback] = useState<string | null>(null);
  const [wifiShare, setWifiShare] = useState<WifiFileShareInfo | null>(null);
  const [wifiBusy, setWifiBusy] = useState(false);
  const [usbBusy, setUsbBusy] = useState(false);

  useEffect(() => {
    if (runtime !== 'ANDROID_NATIVE') return;
    let active = true;
    void (async () => {
      if (updateInfo.exeDownloadUrl) {
        const exeName = extractFileNameFromUrl(updateInfo.exeDownloadUrl, 'MicroControlSim-Setup.exe');
        const foundExe = await checkDownloadedReleaseAsset(exeName, updateInfo.exeSha256);
        if (active && foundExe?.exists) {
          setCompletedResult((prev) => prev ?? { kind: 'exe', result: foundExe });
          return;
        }
      }
      if (updateInfo.apkDownloadUrl) {
        const apkName = extractFileNameFromUrl(updateInfo.apkDownloadUrl, 'MicroControlSim.apk');
        const foundApk = await checkDownloadedReleaseAsset(apkName, updateInfo.apkSha256);
        if (active && foundApk?.exists) {
          setCompletedResult((prev) => prev ?? { kind: 'apk', result: foundApk });
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [
    runtime,
    updateInfo.exeDownloadUrl,
    updateInfo.apkDownloadUrl,
    updateInfo.exeSha256,
    updateInfo.apkSha256,
  ]);

  useEffect(() => {
    return () => {
      if (runtime === 'ANDROID_NATIVE') {
        void stopAndroidWifiFileShare();
      }
    };
  }, [runtime]);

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

    if (wifiShare?.ok) {
      setWifiShare(null);
      void stopAndroidWifiFileShare();
    }
    setDownloadingKind(kind);
    setCompletedResult(null);
    setErrorText(null);
    setErrorCanBrowseLocal(false);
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

  const handleShareNativeFile = async () => {
    if (!completedResult?.result.localPath) return;
    setInstallFeedback(null);
    const res = await shareDownloadedReleaseFile(
      completedResult.result.localPath,
      completedResult.result.fileName
    );
    if (!res.shared && res.error) {
      setInstallFeedback(res.error);
    }
  };

  const handleToggleWifiTransfer = async () => {
    if (wifiShare?.ok) {
      await stopAndroidWifiFileShare();
      setWifiShare(null);
      return;
    }
    if (!completedResult?.result.localPath) return;
    setInstallFeedback(null);
    setWifiBusy(true);
    try {
      const res = await startAndroidWifiFileShare(
        completedResult.result.localPath,
        completedResult.result.fileName,
        completedResult.result.sha256
      );
      if (res.ok) {
        setWifiShare(res);
      } else {
        setInstallFeedback(res.error || (isMs ? 'Gagal memulakan pemindahan Wi-Fi.' : 'Failed to start Wi-Fi transfer.'));
      }
    } finally {
      setWifiBusy(false);
    }
  };

  const handleCopyText = async (text: string, kind: 'apk' | 'exe' | 'wifi') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKind(kind);
      window.setTimeout(() => setCopiedKind(null), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleWebShareExeLink = async () => {
    const url = updateInfo.exeDownloadUrl || updateInfo.releaseUrl;
    if (!url || !canWebShare()) return;
    try {
      await navigator.share({
        title: `MicroControlSim ${updateInfo.latestTag} (Windows EXE)`,
        text: isMs
          ? `Muat turun pemasang Windows MicroControlSim ${updateInfo.latestTag} untuk laptop:`
          : `Download MicroControlSim ${updateInfo.latestTag} Windows installer for laptop:`,
        url,
      });
    } catch {
      // ignore user-cancelled share sheet
    }
  };

  const handlePrepareUsbMtp = async () => {
    if (!completedResult?.result.localPath) return;
    setInstallFeedback(null);
    setUsbBusy(true);
    try {
      const expectedSha =
        completedResult.kind === 'exe' ? updateInfo.exeSha256 : updateInfo.apkSha256;
      const res = await prepareAndroidUsbMtpCopy({
        localPath: completedResult.result.localPath,
        fileName: completedResult.result.fileName,
        expectedSha256: expectedSha || completedResult.result.sha256 || null,
      });
      if (res.ok) {
        setCompletedResult((prev) => (prev ? { kind: prev.kind, result: res } : prev));
        setInstallFeedback(
          isMs
            ? `Fail disegarkan dalam ${res.publicPath || 'Download/MicroControlSim'}. Sambung kabel USB (mod "File Transfer / MTP"), kemudian salin ke PC atau klik "Salin dari Telefon (USB)" pada aplikasi Windows.`
            : `Refreshed in ${res.publicPath || 'Download/MicroControlSim'}. Connect USB cable in "File Transfer / MTP" mode, then copy to PC or use "Copy from Phone (USB)" in the Windows app.`
        );
      } else {
        setInstallFeedback(res.error || (isMs ? 'Gagal menyediakan fail USB.' : 'Failed to prepare USB copy.'));
      }
    } finally {
      setUsbBusy(false);
    }
  };

  const handleVerifyChromeExeForUsb = async () => {
    const fileName = updateInfo.exeDownloadUrl
      ? extractFileNameFromUrl(updateInfo.exeDownloadUrl, 'MicroControlSim-Setup.exe')
      : 'MicroControlSim-Setup.exe';
    setErrorText(null);
    setErrorCanBrowseLocal(false);
    setInstallFeedback(null);
    setUsbBusy(true);
    try {
      const res = await verifyAndroidChromeExeForUsb({
        expectedSha256: updateInfo.exeSha256 ?? null,
        sha256Url: updateInfo.exeSha256Url ?? null,
        targetFileName: fileName,
      });
      if (res.cancelled) return;
      if (res.ok) {
        setCompletedResult({ kind: 'exe', result: res });
        setInstallFeedback(
          isMs
            ? `Disahkan (NSIS CRC32 + SHA-256 OK) dan disimpan ke ${res.publicPath || 'Download/MicroControlSim'}. Sedia dipindah melalui kabel USB!`
            : `Verified (NSIS CRC32 + SHA-256 OK) and saved to ${res.publicPath || 'Download/MicroControlSim'}. Ready to transfer over USB!`
        );
      } else {
        setErrorText(res.error || (isMs ? 'Pengesahan fail Chrome gagal.' : 'Chrome file verification failed.'));
      }
    } finally {
      setUsbBusy(false);
    }
  };

  const handleImportWindowsFromUsb = async (mode: 'auto' | 'browse' = 'auto') => {
    const fileName = updateInfo.exeDownloadUrl
      ? extractFileNameFromUrl(updateInfo.exeDownloadUrl, 'MicroControlSim-Setup.exe')
      : 'MicroControlSim-Setup.exe';
    setDownloadingKind('exe');
    setCompletedResult(null);
    setErrorText(null);
    setErrorCanBrowseLocal(false);
    setInstallFeedback(null);
    setProgress({
      fileName,
      receivedBytes: 0,
      totalBytes: -1,
      percent: 5,
      attempt: 1,
      status:
        mode === 'browse'
          ? isMs
            ? 'Memilih & mengesahkan fail .exe di PC...'
            : 'Selecting & verifying local .exe...'
          : isMs
          ? 'Mengimbas telefon Android pada kabel USB (MTP)...'
          : 'Scanning Android phone over USB (MTP)...',
    });

    const res = await importWindowsExeFromUsbPhone(
      {
        fileName,
        expectedSha256: updateInfo.exeSha256 ?? null,
        sha256Url: updateInfo.exeSha256Url ?? null,
        mode,
      },
      (ev) => setProgress(ev)
    );

    setDownloadingKind(null);
    if (res.cancelled) {
      setProgress(null);
      return;
    }
    if (res.ok) {
      setCompletedResult({ kind: 'exe', result: res });
      if (res.phoneName) {
        setInstallFeedback(
          isMs
            ? `Berjaya disalin dari ${res.phoneName} melalui USB ke PC & disahkan!`
            : `Copied cleanly from ${res.phoneName} over USB & verified!`
        );
      }
    } else {
      setErrorText(res.error || (isMs ? 'Gagal mengimport dari telefon USB.' : 'USB phone import failed.'));
      setErrorCanBrowseLocal(Boolean(res.canBrowseLocal));
    }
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

        {runtime === 'WEB_BROWSER' && updateInfo.exeDownloadUrl && canWebShare() && (
          <button
            type="button"
            onClick={() => void handleWebShareExeLink()}
            className="h-7 px-2.5 rounded border border-teal-500/40 bg-teal-500/10 text-teal-600 dark:text-teal-300 text-[11px] font-semibold inline-flex items-center gap-1 hover:bg-teal-500/20"
            title={isMs ? 'Hantar pautan EXE ke Laptop (WhatsApp / Telegram / Quick Share)' : 'Share EXE link to Laptop'}
          >
            <Share2 className="w-3 h-3" />
            <span>{isMs ? 'Kongsi ke Laptop' : 'Share to Laptop'}</span>
          </button>
        )}

        {runtime === 'ANDROID_NATIVE' && updateInfo.exeDownloadUrl && (
          <button
            type="button"
            disabled={downloadingKind !== null || usbBusy}
            onClick={() => void handleVerifyChromeExeForUsb()}
            className="h-7 px-2.5 rounded border border-amber-500/45 bg-amber-500/15 text-amber-200 text-[11px] font-semibold inline-flex items-center gap-1 hover:bg-amber-500/25 disabled:opacity-50"
            title={
              isMs
                ? 'Semak fail .exe yang dimuat turun oleh Chrome dan sediakan salinan bersih dalam Download/MicroControlSim untuk kabel USB'
                : 'Verify a Chrome-downloaded .exe and stage a clean copy in Download/MicroControlSim for USB transfer'
            }
          >
            <Usb className="w-3 h-3" />
            <span>{usbBusy ? (isMs ? 'Menyemak...' : 'Checking...') : isMs ? 'Sahkan .EXE Chrome (USB)' : 'Verify Chrome .EXE (USB)'}</span>
          </button>
        )}

        {runtime === 'WINDOWS_ELECTRON' && updateInfo.exeDownloadUrl && (
          <button
            type="button"
            disabled={downloadingKind !== null}
            onClick={() => void handleImportWindowsFromUsb('auto')}
            className="h-7 px-2.5 rounded border border-teal-500/45 bg-teal-500/15 text-teal-200 text-[11px] font-semibold inline-flex items-center gap-1 hover:bg-teal-500/25 disabled:opacity-50"
            title={
              isMs
                ? 'Salin & sahkan MicroControlSim-Setup.exe terus daripada telefon Android yang disambung melalui kabel USB (MTP)'
                : 'Copy & verify MicroControlSim-Setup.exe directly from a connected Android phone via USB (MTP)'
            }
          >
            <Usb className="w-3 h-3" />
            <span>{isMs ? 'Salin dari Telefon (USB)' : 'Copy from Phone (USB)'}</span>
          </button>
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
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-2.5 text-xs text-rose-300 space-y-1.5">
          <div className="font-semibold">{errorText}</div>
          <div className="text-[11px] text-rose-200/80">
            {isMs
              ? 'Fail separa masih disimpan — tekan butang muat turun sekali lagi untuk sambung dari bait terakhir.'
              : 'Partial progress is preserved — click download again to resume from the last byte.'}
          </div>
          {runtime === 'WINDOWS_ELECTRON' && errorCanBrowseLocal && (
            <button
              type="button"
              onClick={() => void handleImportWindowsFromUsb('browse')}
              className="h-7 px-2.5 rounded border border-rose-400/40 bg-rose-500/20 hover:bg-rose-500/30 text-rose-100 text-[11px] font-semibold inline-flex items-center gap-1.5"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              <span>{isMs ? 'Pilih Fail .EXE di PC (Semak Integriti)' : 'Pick .EXE on PC (Verify Integrity)'}</span>
            </button>
          )}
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
            {runtime === 'ANDROID_NATIVE' && (
              <>
                <button
                  type="button"
                  disabled={usbBusy}
                  onClick={() => void handlePrepareUsbMtp()}
                  className="h-7 px-3 rounded bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Usb className="w-3.5 h-3.5" />
                  <span>{usbBusy ? (isMs ? 'Menyediakan...' : 'Preparing...') : isMs ? 'Sedia untuk USB (MTP)' : 'Prepare USB (MTP)'}</span>
                </button>
                <button
                  type="button"
                  disabled={wifiBusy}
                  onClick={() => void handleToggleWifiTransfer()}
                  className={`h-7 px-3 rounded text-white text-xs font-semibold inline-flex items-center gap-1.5 ${
                    wifiShare?.ok
                      ? 'bg-rose-600 hover:bg-rose-500'
                      : 'bg-teal-600 hover:bg-teal-500'
                  }`}
                >
                  <Wifi className="w-3.5 h-3.5" />
                  <span>
                    {wifiShare?.ok
                      ? isMs
                        ? 'Hentikan Wi-Fi / USB Tethering'
                        : 'Stop Wi-Fi / USB Tethering'
                      : isMs
                      ? 'Hantar via Wi-Fi / USB Tethering'
                      : 'Transfer via Wi-Fi / USB Tethering'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleShareNativeFile()}
                  className="h-7 px-3 rounded border border-teal-500/40 bg-teal-500/15 hover:bg-teal-500/25 text-teal-200 text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>{isMs ? 'Kongsi / Quick Share' : 'Share / Quick Share'}</span>
                </button>
              </>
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
          {wifiShare?.ok && wifiShare.urls && wifiShare.urls.length > 0 && (
            <div className="rounded-lg border border-teal-500/40 bg-slate-900/70 p-2.5 space-y-1.5 text-[11px]">
              <div className="font-semibold text-teal-300">
                {isMs
                  ? 'Pelayan Wi-Fi / USB Tethering Aktif — Buka pautan ini di pelayar Chrome/Edge Laptop anda:'
                  : 'Wi-Fi / USB Tethering Active — Open this link in your Laptop browser:'}
              </div>
              {wifiShare.urls.map((u) => (
                <div key={u} className="flex items-center justify-between gap-2 bg-slate-950/80 px-2.5 py-1.5 rounded border border-slate-700">
                  <span className="font-mono text-emerald-300 select-all break-all">{u}</span>
                  <button
                    type="button"
                    onClick={() => void handleCopyText(u, 'wifi')}
                    className="px-2 py-0.5 rounded bg-teal-600/25 hover:bg-teal-600/40 text-teal-200 text-[10px] font-semibold shrink-0 inline-flex items-center gap-1"
                  >
                    <Copy className="w-3 h-3" />
                    <span>{copiedKind === 'wifi' ? (isMs ? 'Disalin' : 'Copied') : isMs ? 'Salin' : 'Copy'}</span>
                  </button>
                </div>
              ))}
              <div className="text-slate-300 leading-relaxed">
                {isMs
                  ? 'Guna Wi-Fi / Hotspot yang sama ATAU hidupkan "USB Tethering" selepas cucuk kabel USB untuk kelajuan kabel penuh. Pautan ini kekal aktif selagi tetingkap ini terbuka.'
                  : 'Use the same Wi-Fi / Hotspot OR enable "USB Tethering" over your USB cable for full cable speed. Keep this dialog open during transfer.'}
              </div>
            </div>
          )}
          {completedResult.kind === 'exe' && runtime === 'ANDROID_NATIVE' && (
            <div className="text-[11px] text-amber-200/90 leading-relaxed">
              {isMs
                ? 'Cara Sambungan USB ke Laptop: (1) Mod MTP — cucuk USB, pilih "File Transfer / MTP", salin fail dari telefon Download/MicroControlSim ke Desktop / C:\\Downloads dahulu sebelum klik dua kali (atau guna butang "Salin dari Telefon (USB)" dalam aplikasi Windows). Jangan klik terus di storan telefon kerana akan muncul "NSIS Error". (2) Mod USB Tethering — hidupkan USB Tethering di telefon, klik "Hantar via Wi-Fi / USB Tethering" & muat turun di Chrome laptop.'
                : 'USB Transfer to Laptop: (1) USB MTP — plug USB cable, choose "File Transfer / MTP", copy from phone Download/MicroControlSim to Desktop / C:\\Downloads before running (or click "Copy from Phone (USB)" in the Windows app). Never double-click inside phone storage ("NSIS Error"). (2) USB Tethering — turn on USB Tethering on phone, click "Transfer via Wi-Fi / USB Tethering" & download in laptop Chrome.'}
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
            ? 'Sokongan VPN aktif: muat turun melalui butang Auto-Resume di atas menyambung automatik (HTTP Range) dan mengesahkan SHA-256 + CRC32 NSIS (lebih selamat daripada muat turun Chrome). Untuk .exe Windows, salin dari Download/MicroControlSim ke PC dan sahkan dengan certutil jika perlu.'
            : 'VPN supported: the Auto-Resume buttons above verify SHA-256 + NSIS CRC32 (safer than Chrome downloads). Copy Windows .exe from Download/MicroControlSim to PC and verify via certutil if needed.'
          : isMs
          ? 'Sokongan VPN aktif: selepas salin .exe ke PC (Desktop / Documents), jika NSIS Error masih muncul walaupun saiz 519 MB dan ikon terpapar, muat turun Chrome/VPN atau salinan USB telah rosak sebahagian baitnya. Gunakan butang Auto-Resume dalam APK/EXE atau semak SHA-256 di Windows (certutil -hashfile MicroControlSim-Setup.exe SHA256) dengan EXE SHA-256.'
          : 'VPN supported: if NSIS Error still appears on PC even with 519 MB size and app icon shown, the browser/VPN download or USB MTP copy had corrupted bytes. Use the in-app Auto-Resume downloader or verify via certutil -hashfile MicroControlSim-Setup.exe SHA256 against EXE SHA-256.'}
      </p>
    </div>
  );
};
