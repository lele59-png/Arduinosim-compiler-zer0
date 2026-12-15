import { Capacitor } from '@capacitor/core';
import { saveOrShareExportedBlob } from '../hardware/releaseDownloader';
import type { ArduinoLibrary, SavedSketch } from '../types/models';

export const ANDROID_PARENT_FOLDER = 'Android';
export const ARDUINOSIM_DROID_SUBFOLDER = 'MicroControlSim';
export const ANDROID_STORAGE_PATH = `${ANDROID_PARENT_FOLDER}/${ARDUINOSIM_DROID_SUBFOLDER}`;
export const ANDROID_LIBRARIES_PATH = `${ANDROID_STORAGE_PATH}/libraries`;

const IDB_NAME = 'arduinosim_droid_storage_db';
const IDB_STORE = 'fs_handles';
const ROOT_HANDLE_KEY = 'phone_storage_root';

export interface ElectronFsBridge {
  isElectron?: boolean;
  getStorageInfo?: () => Promise<{ folderPath: string }>;
  openProjectFile?: () => Promise<{
    name: string;
    path: string;
    isBinary: boolean;
    base64?: string;
    text?: string;
  } | null>;
  openFolder?: () => Promise<{ folderPath: string }>;
  listStorageSketches?: () => Promise<SavedSketch[]>;
  writeStorageSketch?: (payload: {
    fileName: string;
    payload: string;
    inoFileName?: string;
    inoCode?: string;
  }) => Promise<{ ok: boolean; fullPath: string }>;
  deleteStorageSketch?: (fileName: string) => Promise<{ ok: boolean }>;
  listLibraries?: () => Promise<ArduinoLibrary[]>;
  writeLibrary?: (payload: {
    folderName: string;
    lib: ArduinoLibrary;
  }) => Promise<{ ok: boolean; folderPath: string }>;
  deleteLibrary?: (folderName: string) => Promise<{ ok: boolean }>;
  exportFile?: (payload: {
    suggestedName: string;
    content: string;
  }) => Promise<{ canceled: boolean; fullPath?: string }>;
}

interface FsDirHandleLike {
  name: string;
  queryPermission?: (desc?: { mode?: 'read' | 'readwrite' }) => Promise<'granted' | 'denied' | 'prompt'>;
  requestPermission?: (desc?: { mode?: 'read' | 'readwrite' }) => Promise<'granted' | 'denied' | 'prompt'>;
  getDirectoryHandle: (name: string, options?: { create?: boolean }) => Promise<FsDirHandleLike>;
  getFileHandle: (name: string, options?: { create?: boolean }) => Promise<FsFileHandleLike>;
  removeEntry?: (name: string) => Promise<void>;
  values?: () => AsyncIterable<FsEntryLike>;
}

interface FsEntryLike {
  kind: 'file' | 'directory';
  name: string;
  getFile?: () => Promise<File>;
}

interface FsFileHandleLike {
  getFile?: () => Promise<File>;
  createWritable: () => Promise<{
    write: (data: string) => Promise<void>;
    close: () => Promise<void>;
  }>;
}

interface AndroidBridgeLike {
  saveToFolder?: (folder: string, fileName: string, content: string) => boolean | void;
  ensureFolder?: (folder: string) => boolean | void;
}

export function getElectronFs(): ElectronFsBridge | undefined {
  if (typeof window === 'undefined') return undefined;
  return (window as unknown as { electronFS?: ElectronFsBridge }).electronFS;
}

function isOpfsAvailable(): boolean {
  if (typeof window !== 'undefined' && window.location?.protocol === 'file:') {
    return false;
  }
  return typeof navigator !== 'undefined' && Boolean(navigator.storage?.getDirectory);
}

export function sanitizeSketchSlug(name: string): string {
  return name.replace(/[^a-zA-Z0-9_-]/g, '_') || 'simulator';
}

export function buildStorageFilePath(sketchName: string): string {
  return `${ANDROID_STORAGE_PATH}/${sanitizeSketchSlug(sketchName)}.arduinosim.json`;
}

function openHandleDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB open error'));
  });
}

async function getSavedRootHandle(): Promise<FsDirHandleLike | null> {
  try {
    const db = await openHandleDb();
    return await new Promise<FsDirHandleLike | null>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(ROOT_HANDLE_KEY);
      req.onsuccess = () => resolve((req.result as FsDirHandleLike) ?? null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

async function saveRootHandle(handle: FsDirHandleLike): Promise<void> {
  try {
    const db = await openHandleDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(handle, ROOT_HANDLE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore IDB storage errors
  }
}

async function ensureWritePermission(handle: FsDirHandleLike): Promise<boolean> {
  try {
    if (typeof handle.queryPermission === 'function') {
      const state = await handle.queryPermission({ mode: 'readwrite' });
      if (state === 'granted') return true;
    }
    if (typeof handle.requestPermission === 'function') {
      const req = await handle.requestPermission({ mode: 'readwrite' });
      return req === 'granted';
    }
    return true;
  } catch {
    return false;
  }
}

async function resolveTargetFolderHandle(baseHandle: FsDirHandleLike): Promise<FsDirHandleLike> {
  const lower = baseHandle.name.trim().toLowerCase();
  if (lower === ARDUINOSIM_DROID_SUBFOLDER.toLowerCase()) {
    return baseHandle;
  }
  if (lower === ANDROID_PARENT_FOLDER.toLowerCase()) {
    return baseHandle.getDirectoryHandle(ARDUINOSIM_DROID_SUBFOLDER, { create: true });
  }
  const androidDir = await baseHandle.getDirectoryHandle(ANDROID_PARENT_FOLDER, { create: true });
  return androidDir.getDirectoryHandle(ARDUINOSIM_DROID_SUBFOLDER, { create: true });
}

export async function ensureOpfsArduinoSimFolder(): Promise<boolean> {
  const efs = getElectronFs();
  if (efs?.getStorageInfo) {
    try {
      await efs.getStorageInfo();
      return true;
    } catch {
      // fall through
    }
  }
  try {
    if (isOpfsAvailable()) {
      const opfsRoot = (await navigator.storage.getDirectory()) as unknown as FsDirHandleLike;
      await resolveTargetFolderHandle(opfsRoot);
    }

    const win = window as unknown as { AndroidStorageBridge?: AndroidBridgeLike };
    win.AndroidStorageBridge?.ensureFolder?.(ANDROID_STORAGE_PATH);
    return true;
  } catch {
    return false;
  }
}

async function writeSketchToOpfs(fileName: string, payload: string, inoFileName?: string, inoCode?: string): Promise<void> {
  try {
    if (!isOpfsAvailable()) return;
    const opfsRoot = (await navigator.storage.getDirectory()) as unknown as FsDirHandleLike;
    const targetDir = await resolveTargetFolderHandle(opfsRoot);

    const jsonHandle = await targetDir.getFileHandle(fileName, { create: true });
    const writable = await jsonHandle.createWritable();
    await writable.write(payload);
    await writable.close();

    if (inoFileName && inoCode !== undefined) {
      const inoHandle = await targetDir.getFileHandle(inoFileName, { create: true });
      const inoWritable = await inoHandle.createWritable();
      await inoWritable.write(inoCode);
      await inoWritable.close();
    }
  } catch {
    // OPFS optional
  }
}

export async function loadSavedSketchesFromStorageFolders(): Promise<SavedSketch[]> {
  const efs = getElectronFs();
  if (efs?.listStorageSketches) {
    try {
      const list = await efs.listStorageSketches();
      if (Array.isArray(list)) return list;
    } catch {
      // ignore
    }
  }

  const out: SavedSketch[] = [];
  if (isOpfsAvailable()) {
    try {
      const opfsRoot = (await navigator.storage.getDirectory()) as unknown as FsDirHandleLike;
      const targetDir = await resolveTargetFolderHandle(opfsRoot);
      if (typeof targetDir.values === 'function') {
        for await (const entry of targetDir.values()) {
          if (entry.kind === 'file' && entry.name.toLowerCase().endsWith('.arduinosim.json') && entry.getFile) {
            try {
              const f = await entry.getFile();
              const parsed = JSON.parse(await f.text()) as SavedSketch;
              if (parsed && Array.isArray(parsed.files)) {
                out.push({
                  ...parsed,
                  saveLocation: 'STORAGE_ARDUINOSIM',
                  storagePath: `${ANDROID_STORAGE_PATH}/${entry.name}`,
                });
              }
            } catch {
              // ignore corrupt file
            }
          }
        }
      }
    } catch {
      // ignore OPFS read failure
    }
  }
  return out;
}

export async function removeSketchFromStorageFolders(sketchName: string): Promise<void> {
  const slug = sanitizeSketchSlug(sketchName);
  const fileName = `${slug}.arduinosim.json`;

  const efs = getElectronFs();
  if (efs?.deleteStorageSketch) {
    await efs.deleteStorageSketch(fileName).catch(() => undefined);
  }

  try {
    if (isOpfsAvailable()) {
      const opfsRoot = (await navigator.storage.getDirectory()) as unknown as FsDirHandleLike;
      const targetDir = await resolveTargetFolderHandle(opfsRoot);
      await targetDir.removeEntry?.(fileName);
    }
  } catch {
    // Ignore if absent
  }

  try {
    const saved = await getSavedRootHandle();
    if (saved && (await ensureWritePermission(saved))) {
      const targetDir = await resolveTargetFolderHandle(saved);
      await targetDir.removeEntry?.(fileName);
    }
  } catch {
    // Ignore if absent
  }
}

export async function hasConnectedPhoneFolder(): Promise<boolean> {
  const efs = getElectronFs();
  if (efs?.isElectron) return true;
  const handle = await getSavedRootHandle();
  return Boolean(handle);
}

export async function connectAndCreatePhoneStorageFolder(): Promise<{
  connected: boolean;
  folderPath: string;
  error?: string;
}> {
  const efs = getElectronFs();
  if (efs?.openFolder) {
    try {
      const info = await efs.openFolder();
      return {
        connected: true,
        folderPath: info?.folderPath || ANDROID_STORAGE_PATH,
      };
    } catch (err) {
      return {
        connected: false,
        folderPath: ANDROID_STORAGE_PATH,
        error: err instanceof Error ? err.message : 'Folder error',
      };
    }
  }

  await ensureOpfsArduinoSimFolder();
  const win = window as unknown as {
    showDirectoryPicker?: (opts?: { mode?: 'read' | 'readwrite'; id?: string }) => Promise<FsDirHandleLike>;
  };

  if (typeof win.showDirectoryPicker !== 'function') {
    return {
      connected: false,
      folderPath: ANDROID_STORAGE_PATH,
    };
  }

  try {
    const picked = await win.showDirectoryPicker({
      mode: 'readwrite',
      id: 'arduinosim-phone-storage',
    });
    const ok = await ensureWritePermission(picked);
    if (!ok) {
      return {
        connected: false,
        folderPath: ANDROID_STORAGE_PATH,
        error: 'Permission denied',
      };
    }
    await resolveTargetFolderHandle(picked);
    await saveRootHandle(picked);
    return {
      connected: true,
      folderPath: ANDROID_STORAGE_PATH,
    };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return { connected: false, folderPath: ANDROID_STORAGE_PATH };
    }
    return {
      connected: false,
      folderPath: ANDROID_STORAGE_PATH,
      error: err instanceof Error ? err.message : 'Folder error',
    };
  }
}

export async function saveSketchToAndroidFolder(
  sketch: SavedSketch,
  options: { promptIfUnlinked?: boolean; allowDownloadFallback?: boolean } = {}
): Promise<{
  mode: 'DEVICE_FOLDER' | 'ANDROID_BRIDGE' | 'OPFS_ONLY' | 'DOWNLOAD';
  fileName: string;
  fullPath: string;
}> {
  const slug = sanitizeSketchSlug(sketch.name);
  const fileName = `${slug}.arduinosim.json`;
  const inoFile = sketch.files.find((f) => /\.ino$/i.test(f.name)) ?? sketch.files[0];
  const inoFileName = inoFile ? `${slug}.ino` : undefined;
  const payload = JSON.stringify(sketch, null, 2);

  // 0. Native Electron Documents/MicroControlSim storage
  const efs = getElectronFs();
  if (efs?.writeStorageSketch) {
    try {
      const res = await efs.writeStorageSketch({
        fileName,
        payload,
        inoFileName,
        inoCode: inoFile?.content,
      });
      if (res?.ok) {
        return {
          mode: 'DEVICE_FOLDER',
          fileName,
          fullPath: res.fullPath,
        };
      }
    } catch {
      // fall through
    }
  }

  // 1. Always persist in OPFS Android/MicroControlSim folder (when origin supports OPFS)
  await writeSketchToOpfs(fileName, payload, inoFileName, inoFile?.content);

  // 2. Android WebView native bridge if available inside APK wrapper
  const win = window as unknown as {
    AndroidStorageBridge?: AndroidBridgeLike;
    showDirectoryPicker?: (opts?: { mode?: 'read' | 'readwrite'; id?: string }) => Promise<FsDirHandleLike>;
    showSaveFilePicker?: (opts: {
      suggestedName?: string;
      types?: Array<{ description: string; accept: Record<string, string[]> }>;
    }) => Promise<FsFileHandleLike>;
  };

  if (win.AndroidStorageBridge?.saveToFolder) {
    win.AndroidStorageBridge.ensureFolder?.(ANDROID_STORAGE_PATH);
    win.AndroidStorageBridge.saveToFolder(ANDROID_STORAGE_PATH, fileName, payload);
    if (inoFileName && inoFile) {
      win.AndroidStorageBridge.saveToFolder(ANDROID_STORAGE_PATH, inoFileName, inoFile.content);
    }
    return {
      mode: 'ANDROID_BRIDGE',
      fileName,
      fullPath: `${ANDROID_STORAGE_PATH}/${fileName}`,
    };
  }

  // 3. Connected real device storage handle (`Android/MicroControlSim`)
  let rootHandle = await getSavedRootHandle();
  if (!rootHandle && options.promptIfUnlinked && typeof win.showDirectoryPicker === 'function') {
    const res = await connectAndCreatePhoneStorageFolder();
    if (res.connected) {
      rootHandle = await getSavedRootHandle();
    }
  }

  if (rootHandle && (await ensureWritePermission(rootHandle))) {
    try {
      const targetDir = await resolveTargetFolderHandle(rootHandle);
      const fh = await targetDir.getFileHandle(fileName, { create: true });
      const wr = await fh.createWritable();
      await wr.write(payload);
      await wr.close();

      if (inoFileName && inoFile) {
        const inoH = await targetDir.getFileHandle(inoFileName, { create: true });
        const inoWr = await inoH.createWritable();
        await inoWr.write(inoFile.content);
        await inoWr.close();
      }

      return {
        mode: 'DEVICE_FOLDER',
        fileName,
        fullPath: `${ANDROID_STORAGE_PATH}/${fileName}`,
      };
    } catch {
      // Fall through cleanly if handle revoked
    }
  }

  // 4. Explicit file save / download fallback when requested
  if (options.allowDownloadFallback) {
    if (efs?.exportFile) {
      const exp = await efs.exportFile({ suggestedName: fileName, content: payload });
      if (!exp.canceled) {
        return {
          mode: 'DOWNLOAD',
          fileName,
          fullPath: exp.fullPath || `${ANDROID_STORAGE_PATH}/${fileName}`,
        };
      }
    }
    if (Capacitor.isNativePlatform()) {
      const saved = await saveOrShareExportedBlob({
        fileName,
        blob: new Blob([payload], { type: 'application/json' }),
        mimeType: 'application/json',
        alsoShare: false,
      });
      if (inoFileName && inoFile) {
        await saveOrShareExportedBlob({
          fileName: inoFileName,
          blob: new Blob([inoFile.content], { type: 'text/plain;charset=utf-8' }),
          mimeType: 'text/plain',
          alsoShare: false,
        }).catch(() => undefined);
      }
      if (saved.ok) {
        return {
          mode: 'DOWNLOAD',
          fileName,
          fullPath: saved.publicPath || `Download/MicroControlSim/${fileName}`,
        };
      }
    }
    if (typeof win.showSaveFilePicker === 'function') {
      const handle = await win.showSaveFilePicker({
        suggestedName: fileName,
        types: [
          {
            description: 'MicroControlSim Simulator File',
            accept: { 'application/json': ['.arduinosim.json', '.json'] },
          },
        ],
      });
      const writable = await handle.createWritable();
      await writable.write(payload);
      await writable.close();
    } else {
      const blob = new Blob([payload], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      a.click();
      URL.revokeObjectURL(url);
    }
    return {
      mode: 'DOWNLOAD',
      fileName,
      fullPath: `${ANDROID_STORAGE_PATH}/${fileName}`,
    };
  }

  return {
    mode: 'OPFS_ONLY',
    fileName,
    fullPath: `${ANDROID_STORAGE_PATH}/${fileName}`,
  };
}

export function sanitizeLibraryFolderSlug(name: string): string {
  return name.replace(/[^a-zA-Z0-9_-]/g, '_').replace(/^_+|_+$/g, '') || 'CustomLib';
}

export async function saveLibraryToStorageFolder(
  lib: ArduinoLibrary
): Promise<{ folderPath: string }> {
  const folderName = sanitizeLibraryFolderSlug(lib.name);
  const files = lib.files ?? [];
  const metaPayload = JSON.stringify(
    { ...lib, folderPath: `${ANDROID_LIBRARIES_PATH}/${folderName}` },
    null,
    2
  );

  // 0. Native Electron Documents/MicroControlSim/libraries/<folderName>
  const efs = getElectronFs();
  if (efs?.writeLibrary) {
    try {
      const res = await efs.writeLibrary({ folderName, lib });
      if (res?.ok && res.folderPath) {
        return { folderPath: res.folderPath };
      }
    } catch {
      // fall through
    }
  }

  const writeLibToDirHandle = async (baseDir: FsDirHandleLike) => {
    const libsDir = await baseDir.getDirectoryHandle('libraries', { create: true });
    const libDir = await libsDir.getDirectoryHandle(folderName, { create: true });
    for (const f of files) {
      const relParts = String(f.name || 'lib.h')
        .replace(/\\/g, '/')
        .split('/')
        .map((p) => p.trim())
        .filter((p) => p && p !== '.' && p !== '..');
      if (relParts.length === 0) continue;
      let currDir = libDir;
      for (let i = 0; i < relParts.length - 1; i++) {
        currDir = await currDir.getDirectoryHandle(relParts[i], { create: true });
      }
      const fh = await currDir.getFileHandle(relParts[relParts.length - 1], { create: true });
      const wr = await fh.createWritable();
      await wr.write(f.content);
      await wr.close();
    }
    const metaH = await libDir.getFileHandle('.arduinosim.lib.json', { create: true });
    const metaWr = await metaH.createWritable();
    await metaWr.write(metaPayload);
    await metaWr.close();
  };

  // 1. Always mirror into OPFS Android/MicroControlSim/libraries/<folderName>
  if (isOpfsAvailable()) {
    try {
      const opfsRoot = (await navigator.storage.getDirectory()) as unknown as FsDirHandleLike;
      const targetDir = await resolveTargetFolderHandle(opfsRoot);
      await writeLibToDirHandle(targetDir);
    } catch {
      // ignore OPFS errors
    }
  }

  // 2. Android bridge if running in APK WebView
  const win = window as unknown as { AndroidStorageBridge?: AndroidBridgeLike };
  if (win.AndroidStorageBridge?.saveToFolder) {
    const subPath = `${ANDROID_LIBRARIES_PATH}/${folderName}`;
    win.AndroidStorageBridge.ensureFolder?.(subPath);
    for (const f of files) {
      win.AndroidStorageBridge.saveToFolder(subPath, f.name, f.content);
    }
    win.AndroidStorageBridge.saveToFolder(subPath, '.arduinosim.lib.json', metaPayload);
  }

  // 3. Connected real phone folder
  try {
    const rootHandle = await getSavedRootHandle();
    if (rootHandle && (await ensureWritePermission(rootHandle))) {
      const targetDir = await resolveTargetFolderHandle(rootHandle);
      await writeLibToDirHandle(targetDir);
    }
  } catch {
    // ignore revoked handle
  }

  return { folderPath: `${ANDROID_LIBRARIES_PATH}/${folderName}` };
}

export async function loadSavedLibrariesFromStorageFolders(): Promise<ArduinoLibrary[]> {
  const efs = getElectronFs();
  if (efs?.listLibraries) {
    try {
      const list = await efs.listLibraries();
      if (Array.isArray(list)) return list;
    } catch {
      // ignore
    }
  }

  const out: ArduinoLibrary[] = [];
  if (isOpfsAvailable()) {
    try {
      const opfsRoot = (await navigator.storage.getDirectory()) as unknown as FsDirHandleLike;
      const targetDir = await resolveTargetFolderHandle(opfsRoot);
      const libsDir = await targetDir.getDirectoryHandle('libraries', { create: true });
      if (typeof libsDir.values === 'function') {
        for await (const entry of libsDir.values()) {
          if (entry.kind !== 'directory') continue;
          try {
            const subDir = await libsDir.getDirectoryHandle(entry.name);
            const metaHandle = await subDir.getFileHandle('.arduinosim.lib.json');
            const file = await metaHandle.getFile?.();
            if (file) {
              const parsed = JSON.parse(await file.text()) as ArduinoLibrary;
              if (parsed && parsed.name) {
                out.push({
                  ...parsed,
                  folderPath: `${ANDROID_LIBRARIES_PATH}/${entry.name}`,
                });
              }
            }
          } catch {
            // ignore folder without metadata
          }
        }
      }
    } catch {
      // ignore OPFS read errors
    }
  }
  return out;
}

export async function removeLibraryFromStorageFolders(libName: string): Promise<void> {
  const folderName = sanitizeLibraryFolderSlug(libName);
  const efs = getElectronFs();
  if (efs?.deleteLibrary) {
    await efs.deleteLibrary(folderName).catch(() => undefined);
  }
  if (isOpfsAvailable()) {
    try {
      const opfsRoot = (await navigator.storage.getDirectory()) as unknown as FsDirHandleLike;
      const targetDir = await resolveTargetFolderHandle(opfsRoot);
      const libsDir = await targetDir.getDirectoryHandle('libraries', { create: false });
      await libsDir.removeEntry?.(folderName);
    } catch {
      // ignore
    }
  }
  try {
    const rootHandle = await getSavedRootHandle();
    if (rootHandle && (await ensureWritePermission(rootHandle))) {
      const targetDir = await resolveTargetFolderHandle(rootHandle);
      const libsDir = await targetDir.getDirectoryHandle('libraries', { create: false });
      await libsDir.removeEntry?.(folderName);
    }
  } catch {
    // ignore
  }
}

