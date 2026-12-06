import type { SavedSketch } from '../types/models';

export const ANDROID_PARENT_FOLDER = 'Android';
export const ARDUINOSIM_DROID_SUBFOLDER = 'ArduinoSim Droid';
export const ANDROID_STORAGE_PATH = `${ANDROID_PARENT_FOLDER}/${ARDUINOSIM_DROID_SUBFOLDER}`;

const IDB_NAME = 'arduinosim_droid_storage_db';
const IDB_STORE = 'fs_handles';
const ROOT_HANDLE_KEY = 'phone_storage_root';

interface FsDirHandleLike {
  name: string;
  queryPermission?: (desc?: { mode?: 'read' | 'readwrite' }) => Promise<'granted' | 'denied' | 'prompt'>;
  requestPermission?: (desc?: { mode?: 'read' | 'readwrite' }) => Promise<'granted' | 'denied' | 'prompt'>;
  getDirectoryHandle: (name: string, options?: { create?: boolean }) => Promise<FsDirHandleLike>;
  getFileHandle: (name: string, options?: { create?: boolean }) => Promise<FsFileHandleLike>;
  removeEntry?: (name: string) => Promise<void>;
}

interface FsFileHandleLike {
  createWritable: () => Promise<{
    write: (data: string) => Promise<void>;
    close: () => Promise<void>;
  }>;
}

interface AndroidBridgeLike {
  saveToFolder?: (folder: string, fileName: string, content: string) => boolean | void;
  ensureFolder?: (folder: string) => boolean | void;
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

/**
 * Ensures the nested folder `Android/ArduinoSim Droid` exists inside a directory handle.
 * If user directly picked `Android` or `ArduinoSim Droid`, handles both smartly without duplicating.
 */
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

/**
 * Ensures the app's sandboxed Origin Private File System always creates `Android/ArduinoSim Droid`.
 */
export async function ensureOpfsArduinoSimFolder(): Promise<boolean> {
  try {
    if (typeof navigator === 'undefined' || !navigator.storage?.getDirectory) return false;
    const opfsRoot = (await navigator.storage.getDirectory()) as unknown as FsDirHandleLike;
    await resolveTargetFolderHandle(opfsRoot);

    const win = window as unknown as { AndroidStorageBridge?: AndroidBridgeLike };
    win.AndroidStorageBridge?.ensureFolder?.(ANDROID_STORAGE_PATH);
    return true;
  } catch {
    return false;
  }
}

async function writeSketchToOpfs(fileName: string, payload: string, inoFileName?: string, inoCode?: string): Promise<void> {
  try {
    if (typeof navigator === 'undefined' || !navigator.storage?.getDirectory) return;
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

export async function removeSketchFromStorageFolders(sketchName: string): Promise<void> {
  const slug = sanitizeSketchSlug(sketchName);
  const fileName = `${slug}.arduinosim.json`;
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.getDirectory) {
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
  const handle = await getSavedRootHandle();
  return Boolean(handle);
}

/**
 * Prompts user (when supported) to select their device Internal Storage / root folder,
 * then automatically creates `Android/ArduinoSim Droid/` inside it and saves the handle.
 */
export async function connectAndCreatePhoneStorageFolder(): Promise<{
  connected: boolean;
  folderPath: string;
  error?: string;
}> {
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

/**
 * Writes a simulator project file (.arduinosim.json + .ino) into `Android/ArduinoSim Droid`:
 * 1. Always writes to OPFS `Android/ArduinoSim Droid/`.
 * 2. Calls Android Native WebView bridge if present.
 * 3. Writes directly to connected phone directory handle if granted (or prompts if `promptIfUnlinked`).
 * 4. Falls back to browser download only if `allowDownloadFallback` is true and no directory handle exists.
 */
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

  // 1. Always persist in OPFS Android/ArduinoSim Droid folder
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

  // 3. Connected real device storage handle (`Android/ArduinoSim Droid`)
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
    if (typeof win.showSaveFilePicker === 'function') {
      const handle = await win.showSaveFilePicker({
        suggestedName: fileName,
        types: [
          {
            description: 'ArduinoSim Simulator File',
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
