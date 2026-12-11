import { ExportFps, ExportResolution, ExportVideoCodec } from '../types/editor';

export interface DeviceExportResources {
  quotaBytes: number | null;
  usageBytes: number | null;
  availableBytes: number | null;
  deviceMemoryGb: number | null;
  supportsOpfs: boolean;
  estimatedOutputBytes: number;
  hasEnoughStorage: boolean;
  isLowRamDevice: boolean;
}

export interface StreamingMp4Sink {
  mode: 'opfs-worker' | 'opfs-writable' | 'memory-chunks';
  readonly pendingWrites: number;
  readonly bytesWritten: number;
  write: (data: Uint8Array, position: number) => void;
  waitIfBusy: () => Promise<void>;
  finalize: () => Promise<Blob>;
  cleanup: () => Promise<void>;
}

const OPFS_TEMP_PREFIX = 'minicut-export-';

export function getTargetVideoBitrate(
  resolution: ExportResolution,
  fastMode: boolean,
  codec: ExportVideoCodec = 'h264',
  fps: ExportFps = 30,
): number {
  let baseBps: number;
  if (resolution === '2160p') {
    baseBps = fastMode ? 16_000_000 : 26_000_000;
  } else if (resolution === '1440p') {
    baseBps = fastMode ? 9_500_000 : 16_000_000;
  } else if (resolution === '1080p') {
    baseBps = fastMode ? 5_800_000 : 10_000_000;
  } else if (resolution === '720p') {
    baseBps = fastMode ? 3_200_000 : 5_500_000;
  } else {
    baseBps = fastMode ? 1_800_000 : 3_000_000;
  }

  if (fps === 60) {
    baseBps = Math.round(baseBps * 1.28);
  }
  if (codec === 'h265') {
    baseBps = Math.round(baseBps * 0.7);
  }
  return baseBps;
}

export function estimateExportBytes(
  durationSec: number,
  resolution: ExportResolution,
  fastMode: boolean,
  hasAudio = true,
  codec: ExportVideoCodec = 'h264',
  fps: ExportFps = 30,
): number {
  const safeDur = Math.max(0, durationSec);
  const videoBps = getTargetVideoBitrate(resolution, fastMode, codec, fps);
  const audioBps = hasAudio ? (fastMode ? 128_000 : 160_000) : 0;
  // Add ~6% container/keyframe overhead
  return Math.round(((videoBps + audioBps) / 8) * safeDur * 1.06);
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes >= 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  if (bytes >= 1024) {
    return `${Math.round(bytes / 1024)} KB`;
  }
  return `${Math.round(bytes)} B`;
}

export async function cleanupStaleExportTempFiles(): Promise<void> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.storage ||
    typeof navigator.storage.getDirectory !== 'function'
  ) {
    return;
  }
  try {
    const root = await navigator.storage.getDirectory();
    const entriesToDelete: string[] = [];
    const dirAny = root as unknown as {
      entries?: () => AsyncIterable<[string, FileSystemHandle]>;
    };
    if (typeof dirAny.entries === 'function') {
      for await (const [name] of dirAny.entries()) {
        if (name.startsWith(OPFS_TEMP_PREFIX)) {
          entriesToDelete.push(name);
        }
      }
      for (const name of entriesToDelete) {
        await root.removeEntry(name).catch(() => {});
      }
    }
  } catch {
    // Ignore OPFS cleanup errors
  }
}

export async function probeDeviceExportResources(
  durationSec: number,
  resolution: ExportResolution,
  fastMode: boolean,
  hasAudio = true,
  codec: ExportVideoCodec = 'h264',
  fps: ExportFps = 30,
): Promise<DeviceExportResources> {
  const estimatedOutputBytes = estimateExportBytes(
    durationSec,
    resolution,
    fastMode,
    hasAudio,
    codec,
    fps,
  );

  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  const deviceMemoryRaw = nav
    ? (nav as unknown as { deviceMemory?: number }).deviceMemory
    : undefined;
  const deviceMemoryGb =
    typeof deviceMemoryRaw === 'number' && Number.isFinite(deviceMemoryRaw)
      ? deviceMemoryRaw
      : null;

  const supportsOpfs = Boolean(
    nav?.storage && typeof nav.storage.getDirectory === 'function',
  );

  let quotaBytes: number | null = null;
  let usageBytes: number | null = null;
  let availableBytes: number | null = null;

  if (nav?.storage && typeof nav.storage.estimate === 'function') {
    try {
      const est = await nav.storage.estimate();
      if (typeof est.quota === 'number' && Number.isFinite(est.quota)) {
        quotaBytes = est.quota;
        usageBytes = typeof est.usage === 'number' ? est.usage : 0;
        availableBytes = Math.max(0, quotaBytes - usageBytes);
      }
    } catch {
      // Ignore storage estimate failure
    }
  }

  const hasEnoughStorage =
    availableBytes === null ? true : availableBytes >= estimatedOutputBytes * 1.12;
  const isLowRamDevice = deviceMemoryGb !== null && deviceMemoryGb <= 4;

  return {
    quotaBytes,
    usageBytes,
    availableBytes,
    deviceMemoryGb,
    supportsOpfs,
    estimatedOutputBytes,
    hasEnoughStorage,
    isLowRamDevice,
  };
}

function createOpfsSyncWorker(): {
  worker: Worker;
  workerUrl: string;
  call: (msg: Record<string, unknown>, transfer?: Transferable[]) => Promise<void>;
} {
  const code = `
let accessHandle = null;
self.onmessage = async (ev) => {
  const msg = ev.data;
  try {
    if (msg.type === 'init') {
      const root = await navigator.storage.getDirectory();
      const fh = await root.getFileHandle(msg.fileName, { create: true });
      if (typeof fh.createSyncAccessHandle !== 'function') {
        throw new Error('NO_SYNC_HANDLE');
      }
      accessHandle = await fh.createSyncAccessHandle();
      if (typeof accessHandle.truncate === 'function') {
        accessHandle.truncate(0);
      }
      self.postMessage({ id: msg.id, ok: true });
    } else if (msg.type === 'write') {
      if (!accessHandle) throw new Error('NOT_INITIALIZED');
      const view = new Uint8Array(msg.buffer);
      accessHandle.write(view, { at: msg.position });
      self.postMessage({ id: msg.id, ok: true });
    } else if (msg.type === 'finalize') {
      if (accessHandle) {
        if (typeof accessHandle.flush === 'function') accessHandle.flush();
        accessHandle.close();
        accessHandle = null;
      }
      self.postMessage({ id: msg.id, ok: true });
    } else if (msg.type === 'abort') {
      if (accessHandle) {
        try { accessHandle.close(); } catch {}
        accessHandle = null;
      }
      self.postMessage({ id: msg.id, ok: true });
    }
  } catch (err) {
    self.postMessage({
      id: msg.id,
      ok: false,
      error: err && err.message ? err.message : String(err),
    });
  }
};
`;
  const workerUrl = URL.createObjectURL(
    new Blob([code], { type: 'text/javascript' }),
  );
  const worker = new Worker(workerUrl);
  let nextId = 1;
  const pending = new Map<
    number,
    { resolve: () => void; reject: (err: Error) => void }
  >();

  worker.onmessage = (ev) => {
    const { id, ok, error } = ev.data || {};
    const entry = pending.get(id);
    if (!entry) return;
    pending.delete(id);
    if (ok) entry.resolve();
    else entry.reject(new Error(error || 'OPFS Worker write failed'));
  };

  worker.onerror = (ev) => {
    const err = new Error(ev.message || 'OPFS Worker error');
    for (const entry of pending.values()) {
      entry.reject(err);
    }
    pending.clear();
  };

  const call = (msg: Record<string, unknown>, transfer: Transferable[] = []) =>
    new Promise<void>((resolve, reject) => {
      const id = nextId++;
      pending.set(id, { resolve, reject });
      worker.postMessage({ ...msg, id }, transfer);
    });

  return { worker, workerUrl, call };
}

export async function createStreamingMp4Sink(
  estimatedBytes: number,
  deviceMemoryGb: number | null,
): Promise<StreamingMp4Sink> {
  await cleanupStaleExportTempFiles();

  const fileName = `${OPFS_TEMP_PREFIX}${Date.now()}_${Math.random().toString(36).slice(2, 6)}.mp4`;

  // Tier A: OPFS SyncAccessHandle via dedicated background Worker (fastest, 0 JS RAM, works on Android Chrome 109+)
  if (
    typeof navigator !== 'undefined' &&
    navigator.storage &&
    typeof navigator.storage.getDirectory === 'function' &&
    typeof Worker !== 'undefined'
  ) {
    try {
      const root = await navigator.storage.getDirectory();
      const { worker, workerUrl, call } = createOpfsSyncWorker();
      try {
        await call({ type: 'init', fileName });

        let pendingWrites = 0;
        let maxEndPos = 0;
        let writeError: Error | null = null;
        let workerClosed = false;
        const inFlight = new Set<Promise<void>>();
        let waiters: Array<() => void> = [];

        const notifyWaiters = () => {
          if (pendingWrites < 3 && waiters.length > 0) {
            const list = waiters;
            waiters = [];
            list.forEach((w) => w());
          }
        };

        return {
          mode: 'opfs-worker',
          get pendingWrites() {
            return pendingWrites;
          },
          get bytesWritten() {
            return maxEndPos;
          },
          write(data, position) {
            if (writeError || workerClosed) return;
            const copy = data.slice();
            maxEndPos = Math.max(maxEndPos, position + copy.byteLength);
            pendingWrites++;
            const p = call(
              { type: 'write', buffer: copy.buffer, position },
              [copy.buffer],
            )
              .catch((err) => {
                if (!writeError) {
                  writeError = err instanceof Error ? err : new Error(String(err));
                }
              })
              .finally(() => {
                pendingWrites--;
                inFlight.delete(p);
                notifyWaiters();
              });
            inFlight.add(p);
          },
          async waitIfBusy() {
            if (writeError) throw writeError;
            if (pendingWrites < 4) return;
            await new Promise<void>((resolve) => {
              waiters.push(resolve);
            });
            if (writeError) throw writeError;
          },
          async finalize() {
            await Promise.all(Array.from(inFlight));
            if (writeError) throw writeError;
            await call({ type: 'finalize' });
            workerClosed = true;
            worker.terminate();
            URL.revokeObjectURL(workerUrl);
            const fh = await root.getFileHandle(fileName);
            return fh.getFile();
          },
          async cleanup() {
            try {
              if (!workerClosed) {
                await Promise.race([
                  call({ type: 'abort' }).catch(() => {}),
                  new Promise<void>((r) => setTimeout(r, 300)),
                ]);
              }
            } finally {
              workerClosed = true;
              worker.terminate();
              URL.revokeObjectURL(workerUrl);
              await root.removeEntry(fileName).catch(() => {});
            }
          },
        };
      } catch {
        worker.terminate();
        URL.revokeObjectURL(workerUrl);
        await root.removeEntry(fileName).catch(() => {});
      }
    } catch {
      // Fall through to Tier B
    }

    // Tier B: OPFS FileSystemWritableFileStream (main thread async disk stream)
    try {
      const root = await navigator.storage.getDirectory();
      const fh = await root.getFileHandle(fileName, { create: true });
      const fhAny = fh as unknown as {
        createWritable?: () => Promise<FileSystemWritableFileStream>;
      };
      if (typeof fhAny.createWritable === 'function') {
        const writable = await fhAny.createWritable();
        let chain = Promise.resolve();
        let pendingWrites = 0;
        let maxEndPos = 0;
        let writeError: Error | null = null;

        return {
          mode: 'opfs-writable',
          get pendingWrites() {
            return pendingWrites;
          },
          get bytesWritten() {
            return maxEndPos;
          },
          write(data, position) {
            if (writeError) return;
            const copy = data.slice();
            maxEndPos = Math.max(maxEndPos, position + copy.byteLength);
            pendingWrites++;
            chain = chain
              .then(() =>
                writable.write({
                  type: 'write',
                  data: copy,
                  position,
                }),
              )
              .catch((err) => {
                if (!writeError) {
                  writeError = err instanceof Error ? err : new Error(String(err));
                }
              })
              .finally(() => {
                pendingWrites--;
              });
          },
          async waitIfBusy() {
            if (writeError) throw writeError;
            if (pendingWrites >= 4) {
              await chain;
              if (writeError) throw writeError;
            }
          },
          async finalize() {
            await chain;
            if (writeError) throw writeError;
            await writable.close();
            return fh.getFile();
          },
          async cleanup() {
            try {
              await writable.abort().catch(() => {});
            } finally {
              await root.removeEntry(fileName).catch(() => {});
            }
          },
        };
      }
    } catch {
      // Fall through to Tier C
    }
  }

  // Tier C: Paged Memory Chunks Fallback (when OPFS is disabled, e.g. Incognito)
  const memLimitBytes =
    deviceMemoryGb !== null && deviceMemoryGb <= 4
      ? 650 * 1024 * 1024
      : 1_500 * 1024 * 1024;
  if (estimatedBytes > memLimitBytes) {
    throw new Error(
      `Browser មិនអនុញ្ញាតឱ្យប្រើ Disk Storage (OPFS) ទេ ហើយវីដេអូត្រូវការទំហំ ${formatBytes(estimatedBytes)} ដែលលើស RAM (${formatBytes(memLimitBytes)})។ សូមប្រើ Browser ធម្មតា (មិនមែន Incognito) ឬជ្រើសរើស 720p។`,
    );
  }

  const PAGE_SIZE = 4 * 1024 * 1024;
  const pages = new Map<number, Uint8Array>();
  let totalLength = 0;

  return {
    mode: 'memory-chunks',
    get pendingWrites() {
      return 0;
    },
    get bytesWritten() {
      return totalLength;
    },
    write(data, position) {
      totalLength = Math.max(totalLength, position + data.byteLength);
      let srcOffset = 0;
      let destPos = position;
      while (srcOffset < data.byteLength) {
        const pageIdx = Math.floor(destPos / PAGE_SIZE);
        const pageOffset = destPos % PAGE_SIZE;
        const copyLen = Math.min(PAGE_SIZE - pageOffset, data.byteLength - srcOffset);
        let page = pages.get(pageIdx);
        if (!page) {
          page = new Uint8Array(PAGE_SIZE);
          pages.set(pageIdx, page);
        }
        page.set(data.subarray(srcOffset, srcOffset + copyLen), pageOffset);
        srcOffset += copyLen;
        destPos += copyLen;
      }
    },
    async waitIfBusy() {
      if (totalLength > memLimitBytes) {
        throw new Error('ទំហំ Export លើសដែនកំណត់ RAM របស់ Browser (OPFS មិនដំណើរការ)។');
      }
    },
    async finalize() {
      const numPages = Math.ceil(totalLength / PAGE_SIZE);
      const parts: BlobPart[] = [];
      for (let i = 0; i < numPages; i++) {
        const page = pages.get(i);
        const validLen =
          i === numPages - 1 ? totalLength - i * PAGE_SIZE : PAGE_SIZE;
        if (page) {
          parts.push(
            validLen === PAGE_SIZE
              ? new Uint8Array(page.buffer as ArrayBuffer)
              : new Uint8Array(page.buffer as ArrayBuffer, 0, validLen).slice(),
          );
        } else {
          parts.push(new Uint8Array(validLen));
        }
        pages.delete(i);
      }
      return new Blob(parts, { type: 'video/mp4' });
    },
    async cleanup() {
      pages.clear();
    },
  };
}
