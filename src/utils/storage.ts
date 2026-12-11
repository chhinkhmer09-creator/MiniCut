import {
  CustomFontAsset,
  CustomStickerAsset,
  MediaSource,
  ProjectSnapshot,
} from '../types/editor';
import { registerCustomFontBuffer } from './khmerFonts';
import { loadMediaSource } from './video';

const DB_NAME = 'minicut_studio_db';
const DB_VERSION = 4;
const PROJECT_STORE = 'projects';
const MEDIA_STORE = 'media';
const FONT_STORE = 'fonts';
const STICKER_STORE = 'stickers';
const CURRENT_KEY = 'current_project';

interface StoredMediaMeta {
  id: string;
  name: string;
  kind: 'video' | 'image' | 'audio';
}

interface StoredProjectRecord {
  id: string;
  snapshot: ProjectSnapshot;
  mediaList: StoredMediaMeta[];
  updatedAt: number;
}

interface StoredMediaBlobRecord {
  id: string;
  name: string;
  kind: 'video' | 'image' | 'audio';
  blob: Blob;
}

interface StoredCustomFontRecord extends CustomFontAsset {
  buffer: ArrayBuffer;
}

const persistedMediaIds = new Set<string>();

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(PROJECT_STORE)) {
        db.createObjectStore(PROJECT_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(MEDIA_STORE)) {
        db.createObjectStore(MEDIA_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(FONT_STORE)) {
        db.createObjectStore(FONT_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STICKER_STORE)) {
        db.createObjectStore(STICKER_STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export function collectReferencedSourceIds(
  snapshots: ProjectSnapshot[],
): Set<string> {
  const ids = new Set<string>();
  for (const snap of snapshots) {
    if (!snap) continue;
    for (const clip of snap.clips || []) {
      if (clip.sourceId) ids.add(clip.sourceId);
    }
    for (const ov of snap.overlays || []) {
      if (ov.sourceId) ids.add(ov.sourceId);
    }
    for (const ac of snap.audioClips || []) {
      if (ac.sourceId) ids.add(ac.sourceId);
    }
    for (const sh of snap.shapes || []) {
      if (sh.shapeMaskSourceId) ids.add(sh.shapeMaskSourceId);
    }
  }
  return ids;
}

export async function saveProjectToIndexedDB(
  snapshot: ProjectSnapshot,
  sources: Record<string, MediaSource>,
  keepSourceIds?: Set<string>,
): Promise<void> {
  try {
    const db = await openDatabase();
    const sourceValues = Object.values(sources);

    const newBlobs: StoredMediaBlobRecord[] = sourceValues
      .filter((s) => !persistedMediaIds.has(s.id))
      .map((s) => ({
        id: s.id,
        name: s.name,
        kind: s.kind,
        blob: s.file,
      }));

    if (newBlobs.length > 0) {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(MEDIA_STORE, 'readwrite');
        const store = tx.objectStore(MEDIA_STORE);
        for (const item of newBlobs) {
          store.put(item);
        }
        tx.oncomplete = () => {
          newBlobs.forEach((b) => persistedMediaIds.add(b.id));
          resolve();
        };
        tx.onerror = () => reject(tx.error);
      });
    }

    if (keepSourceIds) {
      await new Promise<void>((resolve) => {
        const tx = db.transaction(MEDIA_STORE, 'readwrite');
        const store = tx.objectStore(MEDIA_STORE);
        const keysReq = store.getAllKeys();
        keysReq.onsuccess = () => {
          const allKeys = (keysReq.result as IDBValidKey[]) || [];
          for (const key of allKeys) {
            const keyStr = String(key);
            if (!keepSourceIds.has(keyStr) && !sources[keyStr]) {
              store.delete(key);
              persistedMediaIds.delete(keyStr);
            }
          }
        };
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    }

    const record: StoredProjectRecord = {
      id: CURRENT_KEY,
      snapshot,
      mediaList: sourceValues.map((s) => ({
        id: s.id,
        name: s.name,
        kind: s.kind,
      })),
      updatedAt: Date.now(),
    };

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(PROJECT_STORE, 'readwrite');
      tx.objectStore(PROJECT_STORE).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });

    db.close();
  } catch {
    // Ignore storage quota issues quietly
  }
}

export async function loadProjectFromIndexedDB(): Promise<{
  snapshot: ProjectSnapshot;
  sources: Record<string, MediaSource>;
} | null> {
  try {
    const db = await openDatabase();
    const record = await new Promise<StoredProjectRecord | undefined>(
      (resolve, reject) => {
        const tx = db.transaction(PROJECT_STORE, 'readonly');
        const req = tx.objectStore(PROJECT_STORE).get(CURRENT_KEY);
        req.onsuccess = () => resolve(req.result as StoredProjectRecord | undefined);
        req.onerror = () => reject(req.error);
      },
    );

    if (!record) {
      db.close();
      return null;
    }

    const sources: Record<string, MediaSource> = {};
    for (const meta of record.mediaList || []) {
      const blobRec = await new Promise<StoredMediaBlobRecord | undefined>(
        (resolve) => {
          const tx = db.transaction(MEDIA_STORE, 'readonly');
          const req = tx.objectStore(MEDIA_STORE).get(meta.id);
          req.onsuccess = () =>
            resolve(req.result as StoredMediaBlobRecord | undefined);
          req.onerror = () => resolve(undefined);
        },
      );
      if (blobRec?.blob) {
        const fallbackMime =
          meta.kind === 'audio'
            ? 'audio/wav'
            : meta.kind === 'image'
              ? 'image/png'
              : 'video/mp4';
        const file = new File([blobRec.blob], meta.name, {
          type: blobRec.blob.type || fallbackMime,
        });
        try {
          const loaded = await loadMediaSource(file, meta.id);
          sources[meta.id] = loaded;
          persistedMediaIds.add(meta.id);
        } catch {
          // Skip unreadable blob
        }
      }
    }

    db.close();
    return { snapshot: record.snapshot, sources };
  } catch {
    return null;
  }
}

export async function clearProjectFromIndexedDB(): Promise<void> {
  try {
    persistedMediaIds.clear();
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([PROJECT_STORE, MEDIA_STORE], 'readwrite');
      tx.objectStore(PROJECT_STORE).clear();
      tx.objectStore(MEDIA_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore
  }
}

export async function saveCustomFontToIndexedDB(
  asset: CustomFontAsset,
  buffer: ArrayBuffer,
): Promise<void> {
  try {
    const db = await openDatabase();
    const rec: StoredCustomFontRecord = { ...asset, buffer };
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(FONT_STORE, 'readwrite');
      tx.objectStore(FONT_STORE).put(rec);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore
  }
}

export async function loadCustomFontsFromIndexedDB(): Promise<CustomFontAsset[]> {
  try {
    const db = await openDatabase();
    const rows = await new Promise<StoredCustomFontRecord[]>((resolve, reject) => {
      const tx = db.transaction(FONT_STORE, 'readonly');
      const req = tx.objectStore(FONT_STORE).getAll();
      req.onsuccess = () => resolve((req.result as StoredCustomFontRecord[]) || []);
      req.onerror = () => reject(req.error);
    });
    db.close();

    const loaded: CustomFontAsset[] = [];
    for (const row of rows) {
      try {
        await registerCustomFontBuffer(row.family, row.buffer);
        loaded.push({
          id: row.id,
          name: row.name,
          family: row.family,
          fileName: row.fileName,
          createdAt: row.createdAt,
        });
      } catch {
        // skip corrupted font
      }
    }
    return loaded.sort((a, b) => b.createdAt - a.createdAt);
  } catch {
    return [];
  }
}

export async function deleteCustomFontFromIndexedDB(id: string): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(FONT_STORE, 'readwrite');
      tx.objectStore(FONT_STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore
  }
}

export async function saveCustomStickerToIndexedDB(
  asset: CustomStickerAsset,
): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STICKER_STORE, 'readwrite');
      tx.objectStore(STICKER_STORE).put(asset);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore
  }
}

export async function loadCustomStickersFromIndexedDB(): Promise<CustomStickerAsset[]> {
  try {
    const db = await openDatabase();
    const rows = await new Promise<CustomStickerAsset[]>((resolve, reject) => {
      const tx = db.transaction(STICKER_STORE, 'readonly');
      const req = tx.objectStore(STICKER_STORE).getAll();
      req.onsuccess = () => resolve((req.result as CustomStickerAsset[]) || []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return rows.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  } catch {
    return [];
  }
}

export async function deleteCustomStickerFromIndexedDB(id: string): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STICKER_STORE, 'readwrite');
      tx.objectStore(STICKER_STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore
  }
}
