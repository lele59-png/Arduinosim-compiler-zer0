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
  fileName?: string;
  localPath?: string;
  publicPath?: string;
  sizeBytes?: number;
  sha256?: string;
  sha256Verified?: boolean;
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
