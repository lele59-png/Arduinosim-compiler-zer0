import { Capacitor, registerPlugin } from '@capacitor/core';
import type { PluginListenerHandle } from '@capacitor/core';

export interface ReleaseDownloadProgress {
  fileName: string;
  receivedBytes: number;
  totalBytes: number;
  percent: number;
  speedBps?: number;
  attempt?: number;
  status: string;
}

export interface ReleaseDownloadResult {
  ok: boolean;
  cancelled?: boolean;
  canBrowseLocal?: boolean;
  fileName?: string;
  localPath?: string;
  publicPath?: string;
  sizeBytes?: number;
  sha256?: string;
  sha256Verified?: boolean;
  phoneName?: string;
  error?: string;
}

export interface WifiFileShareInfo {
  ok: boolean;
  port?: number;
  fileName?: string;
  sizeBytes?: number;
  sha256?: string;
  urls?: string[];
  error?: string;
}

export interface CapacitorAppUpdaterPlugin {
  downloadReleaseAsset: (opts: {
    url: string;
    fileName: string;
    expectedSha256?: string | null;
    sha256Url?: string | null;
  }) => Promise<ReleaseDownloadResult>;
  cancelDownload: () => Promise<{ cancelled: boolean }>;
  checkDownloadedAsset: (opts: {
    fileName: string;
    expectedSha256?: string | null;
  }) => Promise<ReleaseDownloadResult & { exists: boolean }>;
  shareDownloadedFile: (opts: {
    localPath: string;
    fileName?: string;
  }) => Promise<{ shared: boolean; fileName?: string }>;
  saveExportedBlobToDownloads: (opts: {
    fileName: string;
    base64: string;
    mimeType?: string;
    alsoShare?: boolean;
  }) => Promise<ReleaseDownloadResult>;
  startWifiFileShare: (opts: {
    localPath: string;
    fileName?: string;
    sha256?: string | null;
  }) => Promise<WifiFileShareInfo>;
  stopWifiFileShare: () => Promise<{ stopped: boolean }>;
  prepareUsbMtpCopy: (opts: {
    localPath?: string;
    fileName?: string;
    expectedSha256?: string | null;
  }) => Promise<ReleaseDownloadResult>;
  verifyPickedExeForUsb: (opts: {
    expectedSha256?: string | null;
    sha256Url?: string | null;
    targetFileName?: string;
  }) => Promise<ReleaseDownloadResult>;
  installApk: (opts: { localPath: string }) => Promise<{
    launched: boolean;
    needsPermission?: boolean;
    message?: string;
  }>;
  fetchUrlText: (opts: { url: string; timeoutMs?: number }) => Promise<{
    text: string;
    bytes: number;
    status: number;
  }>;
  downloadBinaryBase64: (opts: { url: string; timeoutMs?: number }) => Promise<{
    base64: string;
    bytes: number;
    status: number;
    contentType?: string;
  }>;
  addListener: (
    eventName: 'downloadProgress',
    listenerFunc: (data: ReleaseDownloadProgress) => void
  ) => Promise<PluginListenerHandle>;
}

interface ElectronUpdaterBridge {
  isElectron?: boolean;
  downloadAsset: (payload: {
    url: string;
    fileName: string;
    expectedSha256?: string | null;
    sha256Url?: string | null;
  }) => Promise<ReleaseDownloadResult>;
  cancelDownload: () => Promise<{ ok: boolean }>;
  launchInstaller: (filePath: string) => Promise<{ ok: boolean; error?: string }>;
  revealInFolder: (filePath: string) => Promise<{ ok: boolean; error?: string }>;
  importFromUsbPhone?: (payload: {
    fileName?: string;
    expectedSha256?: string | null;
    sha256Url?: string | null;
    mode?: 'auto' | 'browse';
  }) => Promise<ReleaseDownloadResult>;
  onProgress: (cb: (data: ReleaseDownloadProgress) => void) => () => void;
}

export const AppUpdaterNative = Capacitor.isNativePlatform()
  ? registerPlugin<CapacitorAppUpdaterPlugin>('AppUpdater')
  : null;

function getElectronUpdater(): ElectronUpdaterBridge | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { electronUpdater?: ElectronUpdaterBridge };
  return w.electronUpdater?.isElectron ? w.electronUpdater : null;
}

export type ReleaseDownloaderRuntime = 'ANDROID_NATIVE' | 'WINDOWS_ELECTRON' | 'WEB_BROWSER';

export function getReleaseDownloaderRuntime(): ReleaseDownloaderRuntime {
  if (Capacitor.isNativePlatform() && AppUpdaterNative) return 'ANDROID_NATIVE';
  if (getElectronUpdater()) return 'WINDOWS_ELECTRON';
  return 'WEB_BROWSER';
}

export function extractFileNameFromUrl(url: string, fallback: string): string {
  try {
    const clean = url.split('?')[0].split('#')[0];
    const last = clean.split('/').pop();
    if (last && /\.(apk|exe)$/i.test(last)) return decodeURIComponent(last);
  } catch {
    // ignore
  }
  return fallback;
}

export async function downloadReleaseAssetResilient(
  opts: {
    url: string;
    fileName: string;
    expectedSha256?: string | null;
    sha256Url?: string | null;
  },
  onProgress?: (progress: ReleaseDownloadProgress) => void
): Promise<ReleaseDownloadResult> {
  const runtime = getReleaseDownloaderRuntime();

  if (runtime === 'ANDROID_NATIVE' && AppUpdaterNative) {
    let handle: PluginListenerHandle | null = null;
    try {
      if (onProgress) {
        handle = await AppUpdaterNative.addListener('downloadProgress', (ev) => {
          onProgress(ev);
        });
      }
      return await AppUpdaterNative.downloadReleaseAsset({
        url: opts.url,
        fileName: opts.fileName,
        expectedSha256: opts.expectedSha256 ?? null,
        sha256Url: opts.sha256Url ?? null,
      });
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      };
    } finally {
      try {
        await handle?.remove();
      } catch {
        // ignore
      }
    }
  }

  const electron = getElectronUpdater();
  if (runtime === 'WINDOWS_ELECTRON' && electron) {
    let unsub: (() => void) | null = null;
    try {
      if (onProgress) {
        unsub = electron.onProgress((ev) => onProgress(ev));
      }
      return await electron.downloadAsset({
        url: opts.url,
        fileName: opts.fileName,
        expectedSha256: opts.expectedSha256 ?? null,
        sha256Url: opts.sha256Url ?? null,
      });
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      };
    } finally {
      try {
        unsub?.();
      } catch {
        // ignore
      }
    }
  }

  return {
    ok: false,
    error: 'Resumable native downloader hanya tersedia dalam APK Android atau aplikasi Windows (.exe).',
  };
}

export async function cancelResilientDownload(): Promise<void> {
  if (Capacitor.isNativePlatform() && AppUpdaterNative) {
    await AppUpdaterNative.cancelDownload().catch(() => undefined);
    return;
  }
  const electron = getElectronUpdater();
  if (electron) {
    await electron.cancelDownload().catch(() => undefined);
  }
}

export async function installAndroidApkFile(localPath: string): Promise<{
  launched: boolean;
  needsPermission?: boolean;
  message?: string;
}> {
  if (!Capacitor.isNativePlatform() || !AppUpdaterNative) {
    return { launched: false, message: 'Hanya disokong dalam APK Android.' };
  }
  return await AppUpdaterNative.installApk({ localPath });
}

export async function launchWindowsInstallerFile(filePath: string): Promise<{ ok: boolean; error?: string }> {
  const electron = getElectronUpdater();
  if (!electron) return { ok: false, error: 'Hanya disokong dalam aplikasi Windows (.exe).' };
  return await electron.launchInstaller(filePath);
}

export async function revealDownloadedFileInFolder(filePath: string): Promise<{ ok: boolean; error?: string }> {
  const electron = getElectronUpdater();
  if (!electron) return { ok: false, error: 'Hanya disokong dalam aplikasi Windows (.exe).' };
  return await electron.revealInFolder(filePath);
}

export function formatDownloadBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  return `${mb.toFixed(1)} MB`;
}

export async function checkDownloadedReleaseAsset(
  fileName: string,
  expectedSha256?: string | null
): Promise<(ReleaseDownloadResult & { exists: boolean }) | null> {
  if (!Capacitor.isNativePlatform() || !AppUpdaterNative?.checkDownloadedAsset) {
    return null;
  }
  try {
    return await AppUpdaterNative.checkDownloadedAsset({
      fileName,
      expectedSha256: expectedSha256 ?? null,
    });
  } catch {
    return null;
  }
}

export async function shareDownloadedReleaseFile(
  localPath: string,
  fileName?: string
): Promise<{ shared: boolean; error?: string }> {
  if (!Capacitor.isNativePlatform() || !AppUpdaterNative?.shareDownloadedFile) {
    return { shared: false, error: 'Hanya disokong dalam APK Android.' };
  }
  try {
    const res = await AppUpdaterNative.shareDownloadedFile({ localPath, fileName });
    return { shared: Boolean(res?.shared) };
  } catch (err) {
    return { shared: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function startAndroidWifiFileShare(
  localPath: string,
  fileName?: string,
  sha256?: string | null
): Promise<WifiFileShareInfo> {
  if (!Capacitor.isNativePlatform() || !AppUpdaterNative?.startWifiFileShare) {
    return { ok: false, error: 'Pemindahan Wi-Fi terus hanya disokong dalam APK Android.' };
  }
  try {
    return await AppUpdaterNative.startWifiFileShare({
      localPath,
      fileName,
      sha256: sha256 ?? null,
    });
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function stopAndroidWifiFileShare(): Promise<void> {
  if (!Capacitor.isNativePlatform() || !AppUpdaterNative?.stopWifiFileShare) return;
  await AppUpdaterNative.stopWifiFileShare().catch(() => undefined);
}

export async function prepareAndroidUsbMtpCopy(opts: {
  localPath?: string;
  fileName?: string;
  expectedSha256?: string | null;
}): Promise<ReleaseDownloadResult> {
  if (!Capacitor.isNativePlatform() || !AppUpdaterNative?.prepareUsbMtpCopy) {
    return { ok: false, error: 'Penyediaan USB MTP hanya disokong dalam APK Android.' };
  }
  try {
    return await AppUpdaterNative.prepareUsbMtpCopy({
      localPath: opts.localPath,
      fileName: opts.fileName,
      expectedSha256: opts.expectedSha256 ?? null,
    });
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function verifyAndroidChromeExeForUsb(opts: {
  expectedSha256?: string | null;
  sha256Url?: string | null;
  targetFileName?: string;
}): Promise<ReleaseDownloadResult> {
  if (!Capacitor.isNativePlatform() || !AppUpdaterNative?.verifyPickedExeForUsb) {
    return { ok: false, error: 'Pengesahan .exe Chrome untuk USB hanya disokong dalam APK Android.' };
  }
  try {
    return await AppUpdaterNative.verifyPickedExeForUsb({
      expectedSha256: opts.expectedSha256 ?? null,
      sha256Url: opts.sha256Url ?? null,
      targetFileName: opts.targetFileName || 'MicroControlSim-Setup.exe',
    });
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function importWindowsExeFromUsbPhone(
  opts: {
    fileName?: string;
    expectedSha256?: string | null;
    sha256Url?: string | null;
    mode?: 'auto' | 'browse';
  },
  onProgress?: (progress: ReleaseDownloadProgress) => void
): Promise<ReleaseDownloadResult> {
  const electron = getElectronUpdater();
  if (!electron?.importFromUsbPhone) {
    return { ok: false, error: 'Import terus daripada telefon USB hanya disokong dalam aplikasi Windows (.exe).' };
  }
  let unsub: (() => void) | null = null;
  try {
    if (onProgress) {
      unsub = electron.onProgress((ev) => onProgress(ev));
    }
    return await electron.importFromUsbPhone(opts);
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  } finally {
    try {
      unsub?.();
    } catch {
      // ignore
    }
  }
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      const comma = res.indexOf(',');
      resolve(comma >= 0 ? res.slice(comma + 1) : res);
    };
    reader.onerror = () => reject(reader.error || new Error('Gagal membaca data fail.'));
    reader.readAsDataURL(blob);
  });
}

export async function saveOrShareExportedBlob(opts: {
  fileName: string;
  blob: Blob;
  mimeType?: string;
  alsoShare?: boolean;
}): Promise<{ ok: boolean; publicPath?: string; error?: string }> {
  if (Capacitor.isNativePlatform() && AppUpdaterNative?.saveExportedBlobToDownloads) {
    try {
      const base64 = await blobToBase64(opts.blob);
      const res = await AppUpdaterNative.saveExportedBlobToDownloads({
        fileName: opts.fileName,
        base64,
        mimeType: opts.mimeType || opts.blob.type || 'application/octet-stream',
        alsoShare: Boolean(opts.alsoShare),
      });
      return {
        ok: Boolean(res?.ok),
        publicPath: res?.publicPath || `Download/MicroControlSim/${opts.fileName}`,
      };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  }

  // Web Browser / Electron fallback
  if (opts.alsoShare && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      const file = new File([opts.blob], opts.fileName, {
        type: opts.mimeType || opts.blob.type || 'application/octet-stream',
      });
      const nav = navigator as Navigator & { canShare?: (data: ShareData) => boolean };
      if (!nav.canShare || nav.canShare({ files: [file] })) {
        await nav.share({ files: [file], title: opts.fileName });
        return { ok: true, publicPath: opts.fileName };
      }
    } catch {
      // User cancelled share or browser disallows sharing this file type; fall through to standard download
    }
  }

  const url = URL.createObjectURL(opts.blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = opts.fileName;
  a.click();
  URL.revokeObjectURL(url);
  return { ok: true, publicPath: opts.fileName };
}

export function canWebShare(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.share === 'function';
}
