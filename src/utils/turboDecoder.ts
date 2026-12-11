import { MediaSource } from '../types/editor';
import { clamp } from './time';

export interface DemuxedVideoTrack {
  codec: string;
  codedWidth: number;
  codedHeight: number;
  rotationDeg: number; // 0, 90, 180, 270 from tkhd matrix
  description?: Uint8Array;
  timescale: number;
  durationSec: number;
  sampleCount: number;
  dtsSec: Float64Array;
  ptsSec: Float64Array;
  durationsSec: Float32Array;
  offsets: Float64Array;
  sizes: Uint32Array;
  isKeyframe: Uint8Array;
  keyframes: Uint32Array; // sorted 0-based sample indices
  ptsSortedIndices: Uint32Array; // sample indices sorted by PTS ascending
}

interface BoxHeader {
  type: string;
  start: number;
  headerSize: number;
  size: number;
  end: number;
}

function readFourCC(view: DataView, offset: number): string {
  return String.fromCharCode(
    view.getUint8(offset),
    view.getUint8(offset + 1),
    view.getUint8(offset + 2),
    view.getUint8(offset + 3),
  );
}

function readUint64(view: DataView, offset: number): number {
  const hi = view.getUint32(offset, false);
  const lo = view.getUint32(offset + 4, false);
  return hi * 4294967296 + lo;
}

function readInt64(view: DataView, offset: number): number {
  const hi = view.getInt32(offset, false);
  const lo = view.getUint32(offset + 4, false);
  return hi * 4294967296 + lo;
}

function hex2(n: number): string {
  return (n & 0xff).toString(16).padStart(2, '0');
}

function parseBoxHeaderFromBytes(
  bytes: Uint8Array,
  offset: number,
  limit: number,
): BoxHeader | null {
  if (offset + 8 > limit) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let size = view.getUint32(offset, false);
  const type = readFourCC(view, offset + 4);
  let headerSize = 8;
  if (size === 1) {
    if (offset + 16 > limit) return null;
    size = readUint64(view, offset + 8);
    headerSize = 16;
  } else if (size === 0) {
    size = limit - offset;
  }
  if (!Number.isFinite(size) || size < headerSize) return null;
  const end = Math.min(limit, offset + size);
  return { type, start: offset, headerSize, size, end };
}

function findChildBoxes(
  bytes: Uint8Array,
  start: number,
  end: number,
  targetType?: string,
): BoxHeader[] {
  const list: BoxHeader[] = [];
  let pos = start;
  while (pos + 8 <= end) {
    const box = parseBoxHeaderFromBytes(bytes, pos, end);
    if (!box) break;
    if (!targetType || box.type === targetType) {
      list.push(box);
    }
    if (box.end <= pos) break;
    pos = box.end;
  }
  return list;
}

function findFirstChildBox(
  bytes: Uint8Array,
  start: number,
  end: number,
  targetType: string,
): BoxHeader | null {
  let pos = start;
  while (pos + 8 <= end) {
    const box = parseBoxHeaderFromBytes(bytes, pos, end);
    if (!box) break;
    if (box.type === targetType) return box;
    if (box.end <= pos) break;
    pos = box.end;
  }
  return null;
}

async function readMoovBoxFromFile(file: File): Promise<Uint8Array | null> {
  const MAX_MOOV_BYTES = 128 * 1024 * 1024;
  let offset = 0;
  let sawFtyp = false;

  while (offset + 8 <= file.size) {
    const hdrBuf = await file.slice(offset, Math.min(file.size, offset + 16)).arrayBuffer();
    if (hdrBuf.byteLength < 8) break;
    const view = new DataView(hdrBuf);
    let size = view.getUint32(0, false);
    const type = readFourCC(view, 4);
    let headerSize = 8;
    if (size === 1) {
      if (hdrBuf.byteLength < 16) break;
      size = readUint64(view, 8);
      headerSize = 16;
    } else if (size === 0) {
      size = file.size - offset;
    }
    if (!Number.isFinite(size) || size < headerSize) break;
    if (type === 'ftyp') sawFtyp = true;
    if (type === 'moov') {
      if (size > MAX_MOOV_BYTES) return null;
      const moovBuf = await file.slice(offset, offset + size).arrayBuffer();
      return new Uint8Array(moovBuf);
    }
    // If first box isn't a known ISO-BMFF atom, bail quickly
    if (offset === 0 && !['ftyp', 'moov', 'mdat', 'free', 'skip', 'wide', 'uuid'].includes(type)) {
      return null;
    }
    offset += size;
  }

  return sawFtyp ? null : null;
}

function parseRotationFromTkhdMatrix(view: DataView, matrixOffset: number): number {
  // 3x3 matrix in 16.16 fixed point (a, b, u, c, d, v, x, y, w)
  const a = view.getInt32(matrixOffset, false) / 65536;
  const b = view.getInt32(matrixOffset + 4, false) / 65536;
  const rad = Math.atan2(b, a);
  let deg = Math.round((rad * 180) / Math.PI);
  deg = ((deg % 360) + 360) % 360;
  if (deg === 90 || deg === 180 || deg === 270) return deg;
  return 0;
}

function parseHevcCodecString(
  entryType: string,
  hvcC: Uint8Array,
): string {
  // ISO/IEC 14496-15 HEVCDecoderConfigurationRecord
  if (hvcC.byteLength < 13) return `${entryType}.1.6.L120.B0`;
  const profileByte = hvcC[1];
  const profileSpace = (profileByte >> 6) & 0x03;
  const tierFlag = (profileByte >> 5) & 0x01;
  const profileIdc = profileByte & 0x1f;
  const spaceStr = profileSpace === 1 ? 'A' : profileSpace === 2 ? 'B' : profileSpace === 3 ? 'C' : '';
  const view = new DataView(hvcC.buffer, hvcC.byteOffset, hvcC.byteLength);
  const compatFlags = view.getUint32(2, false);
  // Reverse 32-bit compatibility mask per RFC 6381 / MP4RA
  let revCompat = 0;
  for (let i = 0; i < 32; i++) {
    if ((compatFlags >>> i) & 1) {
      revCompat |= 1 << (31 - i);
    }
  }
  const compatHex = (revCompat >>> 0).toString(16);
  const levelIdc = hvcC[12];
  const tierChar = tierFlag ? 'H' : 'L';
  return `${entryType}.${spaceStr}${profileIdc}.${compatHex}.${tierChar}${levelIdc}.B0`;
}

function parseStsdVideoEntry(
  bytes: Uint8Array,
  stsd: BoxHeader,
): {
  codec: string;
  codedWidth: number;
  codedHeight: number;
  description?: Uint8Array;
} | null {
  const payloadStart = stsd.start + stsd.headerSize;
  if (payloadStart + 8 > stsd.end) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const entryCount = view.getUint32(payloadStart + 4, false);
  if (entryCount < 1) return null;

  const entryBox = parseBoxHeaderFromBytes(bytes, payloadStart + 8, stsd.end);
  if (!entryBox) return null;
  const entryPayload = entryBox.start + entryBox.headerSize;
  // VisualSampleEntry has 78 bytes before child boxes
  if (entryPayload + 78 > entryBox.end) return null;

  const codedWidth = view.getUint16(entryPayload + 24, false);
  const codedHeight = view.getUint16(entryPayload + 26, false);
  const childStart = entryPayload + 78;

  const t = entryBox.type;
  if (t === 'avc1' || t === 'avc3') {
    const avcC = findFirstChildBox(bytes, childStart, entryBox.end, 'avcC');
    if (!avcC) return null;
    const desc = bytes.slice(avcC.start + avcC.headerSize, avcC.end);
    if (desc.byteLength < 4) return null;
    const codec = `avc1.${hex2(desc[1])}${hex2(desc[2])}${hex2(desc[3])}`;
    return { codec, codedWidth, codedHeight, description: desc };
  }

  if (t === 'hvc1' || t === 'hev1') {
    const hvcC = findFirstChildBox(bytes, childStart, entryBox.end, 'hvcC');
    if (!hvcC) return null;
    const desc = bytes.slice(hvcC.start + hvcC.headerSize, hvcC.end);
    const codec = parseHevcCodecString(t, desc);
    return { codec, codedWidth, codedHeight, description: desc };
  }

  if (t === 'vp09') {
    const vpcC = findFirstChildBox(bytes, childStart, entryBox.end, 'vpcC');
    if (!vpcC) return null;
    const desc = bytes.slice(vpcC.start + vpcC.headerSize, vpcC.end);
    if (desc.byteLength < 8) return null;
    const profile = desc[4] ?? 0;
    const level = desc[5] ?? 10;
    const bitDepth = (desc[6] >> 4) & 0x0f || 8;
    const codec = `vp09.${String(profile).padStart(2, '0')}.${String(level).padStart(2, '0')}.${String(bitDepth).padStart(2, '0')}`;
    return { codec, codedWidth, codedHeight };
  }

  if (t === 'av01') {
    const av1C = findFirstChildBox(bytes, childStart, entryBox.end, 'av1C');
    if (!av1C) return null;
    const desc = bytes.slice(av1C.start + av1C.headerSize, av1C.end);
    if (desc.byteLength < 4) return null;
    const seqProfile = (desc[1] >> 5) & 0x07;
    const seqLevel = desc[1] & 0x1f;
    const tier = (desc[2] >> 7) & 0x01 ? 'H' : 'M';
    const highBit = (desc[2] >> 6) & 0x01;
    const twelveBit = (desc[2] >> 5) & 0x01;
    const bitDepth = highBit ? (twelveBit ? 12 : 10) : 8;
    const codec = `av01.${seqProfile}.${String(seqLevel).padStart(2, '0')}${tier}.${String(bitDepth).padStart(2, '0')}`;
    return { codec, codedWidth, codedHeight, description: desc };
  }

  return null;
}

export async function demuxMp4VideoTrack(
  file: File,
): Promise<DemuxedVideoTrack | null> {
  try {
    const moovBytes = await readMoovBoxFromFile(file);
    if (!moovBytes) return null;

    const moovBox = parseBoxHeaderFromBytes(moovBytes, 0, moovBytes.byteLength);
    if (!moovBox || moovBox.type !== 'moov') return null;

    const moovPayloadStart = moovBox.start + moovBox.headerSize;
    const view = new DataView(moovBytes.buffer, moovBytes.byteOffset, moovBytes.byteLength);

    // Movie timescale from mvhd
    let movieTimescale = 1000;
    const mvhd = findFirstChildBox(moovBytes, moovPayloadStart, moovBox.end, 'mvhd');
    if (mvhd) {
      const p = mvhd.start + mvhd.headerSize;
      const ver = moovBytes[p];
      movieTimescale =
        ver === 1
          ? view.getUint32(p + 20, false) || 1000
          : view.getUint32(p + 12, false) || 1000;
    }

    const traks = findChildBoxes(moovBytes, moovPayloadStart, moovBox.end, 'trak');
    for (const trak of traks) {
      const trakPayload = trak.start + trak.headerSize;
      const mdia = findFirstChildBox(moovBytes, trakPayload, trak.end, 'mdia');
      if (!mdia) continue;
      const mdiaPayload = mdia.start + mdia.headerSize;

      const hdlr = findFirstChildBox(moovBytes, mdiaPayload, mdia.end, 'hdlr');
      if (!hdlr) continue;
      const hdlrPayload = hdlr.start + hdlr.headerSize;
      if (hdlrPayload + 12 > hdlr.end) continue;
      const handlerType = readFourCC(view, hdlrPayload + 8);
      if (handlerType !== 'vide') continue;

      // tkhd rotation
      let rotationDeg = 0;
      const tkhd = findFirstChildBox(moovBytes, trakPayload, trak.end, 'tkhd');
      if (tkhd) {
        const tp = tkhd.start + tkhd.headerSize;
        const ver = moovBytes[tp];
        const matrixOffset = ver === 1 ? tp + 52 : tp + 40;
        if (matrixOffset + 36 <= tkhd.end) {
          rotationDeg = parseRotationFromTkhdMatrix(view, matrixOffset);
        }
      }

      // mdhd timescale
      const mdhd = findFirstChildBox(moovBytes, mdiaPayload, mdia.end, 'mdhd');
      if (!mdhd) continue;
      const mp = mdhd.start + mdhd.headerSize;
      const mdhdVer = moovBytes[mp];
      const timescale =
        mdhdVer === 1
          ? view.getUint32(mp + 20, false)
          : view.getUint32(mp + 12, false);
      if (!timescale) continue;

      // Optional edit list mediaTime offset
      let editOffsetTicks = 0;
      const edts = findFirstChildBox(moovBytes, trakPayload, trak.end, 'edts');
      if (edts) {
        const elst = findFirstChildBox(moovBytes, edts.start + edts.headerSize, edts.end, 'elst');
        if (elst) {
          const ep = elst.start + elst.headerSize;
          const elstVer = moovBytes[ep];
          const count = view.getUint32(ep + 4, false);
          let cursor = ep + 8;
          let emptyLeadSec = 0;
          for (let i = 0; i < count; i++) {
            const segDur =
              elstVer === 1
                ? readUint64(view, cursor)
                : view.getUint32(cursor, false);
            const mediaTime =
              elstVer === 1
                ? readInt64(view, cursor + 8)
                : view.getInt32(cursor + 4, false);
            cursor += elstVer === 1 ? 20 : 12;
            if (mediaTime === -1) {
              emptyLeadSec += segDur / movieTimescale;
            } else if (mediaTime >= 0) {
              editOffsetTicks = mediaTime - Math.round(emptyLeadSec * timescale);
              break;
            }
          }
        }
      }

      const minf = findFirstChildBox(moovBytes, mdiaPayload, mdia.end, 'minf');
      if (!minf) continue;
      const stbl = findFirstChildBox(moovBytes, minf.start + minf.headerSize, minf.end, 'stbl');
      if (!stbl) continue;
      const stblStart = stbl.start + stbl.headerSize;

      const stsd = findFirstChildBox(moovBytes, stblStart, stbl.end, 'stsd');
      if (!stsd) continue;
      const codecInfo = parseStsdVideoEntry(moovBytes, stsd);
      if (!codecInfo) continue;

      // Sample sizes (stsz / stz2)
      const stsz = findFirstChildBox(moovBytes, stblStart, stbl.end, 'stsz');
      if (!stsz) continue;
      const szp = stsz.start + stsz.headerSize;
      const constantSize = view.getUint32(szp + 4, false);
      const sampleCount = view.getUint32(szp + 8, false);
      if (!sampleCount || sampleCount > 500_000) continue;

      const sizes = new Uint32Array(sampleCount);
      if (constantSize > 0) {
        sizes.fill(constantSize);
      } else {
        for (let i = 0; i < sampleCount; i++) {
          sizes[i] = view.getUint32(szp + 12 + i * 4, false);
        }
      }

      // Chunk offsets (stco / co64)
      const stco = findFirstChildBox(moovBytes, stblStart, stbl.end, 'stco');
      const co64 = !stco ? findFirstChildBox(moovBytes, stblStart, stbl.end, 'co64') : null;
      if (!stco && !co64) continue;
      let chunkOffsets: Float64Array;
      if (stco) {
        const cp = stco.start + stco.headerSize;
        const chunkCount = view.getUint32(cp + 4, false);
        chunkOffsets = new Float64Array(chunkCount);
        for (let i = 0; i < chunkCount; i++) {
          chunkOffsets[i] = view.getUint32(cp + 8 + i * 4, false);
        }
      } else {
        const cp = co64!.start + co64!.headerSize;
        const chunkCount = view.getUint32(cp + 4, false);
        chunkOffsets = new Float64Array(chunkCount);
        for (let i = 0; i < chunkCount; i++) {
          chunkOffsets[i] = readUint64(view, cp + 8 + i * 8);
        }
      }

      // Sample-to-chunk (stsc) -> file byte offsets
      const stsc = findFirstChildBox(moovBytes, stblStart, stbl.end, 'stsc');
      if (!stsc) continue;
      const scp = stsc.start + stsc.headerSize;
      const stscCount = view.getUint32(scp + 4, false);
      const offsets = new Float64Array(sampleCount);

      let sampleIdx = 0;
      for (let e = 0; e < stscCount && sampleIdx < sampleCount; e++) {
        const firstChunk = view.getUint32(scp + 8 + e * 12, false) - 1;
        const samplesPerChunk = view.getUint32(scp + 12 + e * 12, false);
        const nextFirstChunk =
          e + 1 < stscCount
            ? view.getUint32(scp + 8 + (e + 1) * 12, false) - 1
            : chunkOffsets.length;
        for (let c = firstChunk; c < nextFirstChunk && c < chunkOffsets.length && sampleIdx < sampleCount; c++) {
          let bytePos = chunkOffsets[c];
          for (let s = 0; s < samplesPerChunk && sampleIdx < sampleCount; s++) {
            offsets[sampleIdx] = bytePos;
            bytePos += sizes[sampleIdx];
            sampleIdx++;
          }
        }
      }
      if (sampleIdx < sampleCount) continue;

      // Decoding timestamps (stts)
      const stts = findFirstChildBox(moovBytes, stblStart, stbl.end, 'stts');
      if (!stts) continue;
      const ttp = stts.start + stts.headerSize;
      const sttsCount = view.getUint32(ttp + 4, false);
      const dtsTicks = new Float64Array(sampleCount);
      const durationsSec = new Float32Array(sampleCount);
      let curTick = 0;
      let ti = 0;
      for (let e = 0; e < sttsCount && ti < sampleCount; e++) {
        const count = view.getUint32(ttp + 8 + e * 8, false);
        const delta = view.getUint32(ttp + 12 + e * 8, false);
        const deltaSec = delta / timescale;
        for (let k = 0; k < count && ti < sampleCount; k++) {
          dtsTicks[ti] = curTick;
          durationsSec[ti] = deltaSec;
          curTick += delta;
          ti++;
        }
      }

      // Composition offsets (ctts)
      const ctts = findFirstChildBox(moovBytes, stblStart, stbl.end, 'ctts');
      const dtsSec = new Float64Array(sampleCount);
      const ptsSec = new Float64Array(sampleCount);
      for (let i = 0; i < sampleCount; i++) {
        dtsSec[i] = (dtsTicks[i] - editOffsetTicks) / timescale;
        ptsSec[i] = dtsSec[i];
      }
      if (ctts) {
        const ctp = ctts.start + ctts.headerSize;
        const cttsVer = moovBytes[ctp];
        const cttsCount = view.getUint32(ctp + 4, false);
        let ci = 0;
        for (let e = 0; e < cttsCount && ci < sampleCount; e++) {
          const count = view.getUint32(ctp + 8 + e * 8, false);
          const off =
            cttsVer === 1
              ? view.getInt32(ctp + 12 + e * 8, false)
              : view.getUint32(ctp + 12 + e * 8, false);
          const offSec = off / timescale;
          for (let k = 0; k < count && ci < sampleCount; k++) {
            ptsSec[ci] += offSec;
            ci++;
          }
        }
      }

      // Sync samples / keyframes (stss)
      const isKeyframe = new Uint8Array(sampleCount);
      const stss = findFirstChildBox(moovBytes, stblStart, stbl.end, 'stss');
      let keyframes: Uint32Array;
      if (stss) {
        const ssp = stss.start + stss.headerSize;
        const kfCount = view.getUint32(ssp + 4, false);
        const validKf: number[] = [];
        for (let i = 0; i < kfCount; i++) {
          const s1 = view.getUint32(ssp + 8 + i * 4, false) - 1;
          if (s1 >= 0 && s1 < sampleCount) {
            isKeyframe[s1] = 1;
            validKf.push(s1);
          }
        }
        if (validKf.length === 0) {
          isKeyframe[0] = 1;
          validKf.push(0);
        }
        keyframes = new Uint32Array(validKf);
      } else {
        isKeyframe.fill(1);
        keyframes = new Uint32Array(sampleCount);
        for (let i = 0; i < sampleCount; i++) keyframes[i] = i;
      }

      // Build PTS-sorted index table so binary search works reliably even with B-frame reordering
      const ptsSortedIndices = new Uint32Array(sampleCount);
      for (let i = 0; i < sampleCount; i++) ptsSortedIndices[i] = i;
      ptsSortedIndices.sort((a, b) => ptsSec[a] - ptsSec[b]);

      const lastSample = ptsSortedIndices[sampleCount - 1];
      const durationSec = Math.max(
        0.1,
        ptsSec[lastSample] + (durationsSec[lastSample] || 0.033),
      );

      return {
        codec: codecInfo.codec,
        codedWidth: codecInfo.codedWidth,
        codedHeight: codecInfo.codedHeight,
        rotationDeg,
        description: codecInfo.description,
        timescale,
        durationSec,
        sampleCount,
        dtsSec,
        ptsSec,
        durationsSec,
        offsets,
        sizes,
        isKeyframe,
        keyframes,
        ptsSortedIndices,
      };
    }
    return null;
  } catch {
    return null;
  }
}

interface DecodedRingEntry {
  timestampSec: number;
  frame: VideoFrame;
}

export class TurboVideoTrackDecoder {
  readonly track: DemuxedVideoTrack;
  readonly hardwareAccelerated: boolean;
  private readonly file: File;
  private decoder: VideoDecoder;
  private readonly config: VideoDecoderConfig;
  private ring: DecodedRingEntry[] = [];
  private maxRingFrames: number;
  private nextDecodeIdx = 0;
  private lastFedDtsSec = -1;
  private lastTargetPtsSec = -Infinity;
  private decoderError: Error | null = null;
  private disposed = false;
  private outputNotify: (() => void) | null = null;
  private pendingBatch: Promise<void> | null = null;

  private constructor(
    file: File,
    track: DemuxedVideoTrack,
    config: VideoDecoderConfig,
    hardwareAccelerated: boolean,
    maxRingFrames: number,
  ) {
    this.file = file;
    this.track = track;
    this.config = config;
    this.hardwareAccelerated = hardwareAccelerated;
    this.maxRingFrames = maxRingFrames;
    this.decoder = this.createDecoder();
  }

  private createDecoder(): VideoDecoder {
    const dec = new VideoDecoder({
      output: (frame) => {
        if (this.disposed) {
          frame.close();
          return;
        }
        const tsSec = (frame.timestamp ?? 0) / 1_000_000;
        // Insert sorted by timestampSec
        let idx = this.ring.length;
        while (idx > 0 && this.ring[idx - 1].timestampSec > tsSec) {
          idx--;
        }
        this.ring.splice(idx, 0, { timestampSec: tsSec, frame });
        while (this.ring.length > this.maxRingFrames + 6) {
          const evicted = this.ring.shift();
          evicted?.frame.close();
        }
        const cb = this.outputNotify;
        this.outputNotify = null;
        cb?.();
      },
      error: (err) => {
        this.decoderError = err instanceof Error ? err : new Error(String(err));
        const cb = this.outputNotify;
        this.outputNotify = null;
        cb?.();
      },
    });
    dec.configure(this.config);
    return dec;
  }

  static async create(
    source: MediaSource,
    isLowRamDevice = false,
  ): Promise<TurboVideoTrackDecoder | null> {
    if (
      source.kind !== 'video' ||
      typeof VideoDecoder === 'undefined' ||
      typeof EncodedVideoChunk === 'undefined'
    ) {
      return null;
    }

    const track = await demuxMp4VideoTrack(source.file);
    if (!track || track.sampleCount === 0) return null;

    const candidates: Array<{ hw: boolean; pref: HardwareAcceleration }> = [
      { hw: true, pref: 'prefer-hardware' },
      { hw: false, pref: 'no-preference' },
    ];

    for (const c of candidates) {
      const cfg: VideoDecoderConfig = {
        codec: track.codec,
        codedWidth: track.codedWidth,
        codedHeight: track.codedHeight,
        hardwareAcceleration: c.pref,
        optimizeForLatency: false,
        ...(track.description ? { description: track.description } : {}),
      };
      try {
        const sup = await VideoDecoder.isConfigSupported(cfg);
        if (sup.supported) {
          return new TurboVideoTrackDecoder(
            source.file,
            track,
            cfg,
            c.hw,
            isLowRamDevice ? 5 : 7,
          );
        }
      } catch {
        // try next
      }
    }
    return null;
  }

  private findSampleIndexForPts(targetSec: number): number {
    const { ptsSortedIndices, ptsSec, sampleCount } = this.track;
    let lo = 0;
    let hi = sampleCount - 1;
    let best = 0;
    while (lo <= hi) {
      const mid = (lo + hi) >>> 1;
      const sampleIdx = ptsSortedIndices[mid];
      if (ptsSec[sampleIdx] <= targetSec + 0.002) {
        best = sampleIdx;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    return best;
  }

  private findKeyframeAtOrBefore(sampleIdx: number): number {
    const { keyframes } = this.track;
    let lo = 0;
    let hi = keyframes.length - 1;
    let best = 0;
    while (lo <= hi) {
      const mid = (lo + hi) >>> 1;
      if (keyframes[mid] <= sampleIdx) {
        best = keyframes[mid];
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    return best;
  }

  private clearRing() {
    for (const entry of this.ring) {
      entry.frame.close();
    }
    this.ring.length = 0;
  }

  private pruneBefore(targetSec: number) {
    // Keep the frame just at/before targetSec plus newer frames
    while (this.ring.length >= 2 && this.ring[1].timestampSec <= targetSec + 0.002) {
      const evicted = this.ring.shift();
      evicted?.frame.close();
    }
  }

  private async feedBatch(count: number): Promise<void> {
    if (this.pendingBatch) {
      await this.pendingBatch;
      return;
    }
    const run = async () => {
      const endIdx = Math.min(this.track.sampleCount, this.nextDecodeIdx + count);
      if (this.nextDecodeIdx >= endIdx) return;

      // Coalesce contiguous file reads to minimize Blob.slice I/O overhead
      let sliceStartIdx = this.nextDecodeIdx;
      while (sliceStartIdx < endIdx) {
        let sliceEndIdx = sliceStartIdx + 1;
        let spanStart = this.track.offsets[sliceStartIdx];
        let spanEnd = spanStart + this.track.sizes[sliceStartIdx];
        while (sliceEndIdx < endIdx) {
          const nextOff = this.track.offsets[sliceEndIdx];
          const nextEnd = nextOff + this.track.sizes[sliceEndIdx];
          // Allow merging small gaps up to 64KB if total slice stays <= 2MB
          if (nextOff >= spanStart && nextOff - spanEnd <= 65536 && nextEnd - spanStart <= 2 * 1024 * 1024) {
            spanEnd = Math.max(spanEnd, nextEnd);
            sliceEndIdx++;
          } else {
            break;
          }
        }

        const buf = new Uint8Array(await this.file.slice(spanStart, spanEnd).arrayBuffer());
        for (let i = sliceStartIdx; i < sliceEndIdx; i++) {
          if (this.disposed || this.decoderError) return;
          if (this.decoder.state !== 'configured') return;
          const relStart = this.track.offsets[i] - spanStart;
          const size = this.track.sizes[i];
          if (relStart < 0 || size <= 0 || relStart + size > buf.byteLength) {
            this.decoderError = new Error('Out-of-bounds MP4 sample offset');
            return;
          }
          const chunkData = buf.subarray(relStart, relStart + size);
          const ptsUs = Math.round(this.track.ptsSec[i] * 1_000_000);
          const durUs = Math.max(1000, Math.round((this.track.durationsSec[i] || 0.033) * 1_000_000));
          const chunk = new EncodedVideoChunk({
            type: this.track.isKeyframe[i] ? 'key' : 'delta',
            timestamp: ptsUs,
            duration: durUs,
            data: chunkData,
          });
          this.decoder.decode(chunk);
          this.lastFedDtsSec = this.track.dtsSec[i];
        }
        sliceStartIdx = sliceEndIdx;
      }
      this.nextDecodeIdx = endIdx;
    };

    this.pendingBatch = run().finally(() => {
      this.pendingBatch = null;
    });
    await this.pendingBatch;
  }

  private waitForOutput(timeoutMs = 800): Promise<void> {
    if (this.decoderError || this.disposed) return Promise.resolve();
    return new Promise((resolve) => {
      const timer = window.setTimeout(() => {
        if (this.outputNotify === done) this.outputNotify = null;
        resolve();
      }, timeoutMs);
      const done = () => {
        window.clearTimeout(timer);
        resolve();
      };
      this.outputNotify = done;
    });
  }

  /**
   * Returns a decoded VideoFrame covering `targetTimeSec` (owned by decoder ring — do NOT close it!).
   */
  async getFrameAtTime(targetTimeSec: number): Promise<VideoFrame | null> {
    if (this.disposed || this.decoderError) return null;

    const safeTarget = clamp(targetTimeSec, 0, Math.max(0, this.track.durationSec - 0.004));

    // Check if current ring already has a covering frame without seeking
    if (this.ring.length > 0) {
      const firstTs = this.ring[0].timestampSec;
      const lastTs = this.ring[this.ring.length - 1].timestampSec;

      // Backward seek outside current ring OR huge forward jump > 2.5s
      const isBackwardSeek =
        safeTarget < this.lastTargetPtsSec - 0.02 && safeTarget < firstTs - 0.04;
      const isLargeForwardJump =
        safeTarget > Math.max(lastTs, this.lastFedDtsSec) + 2.5;
      if (isBackwardSeek || isLargeForwardJump) {
        this.clearRing();
        if (this.decoder.state === 'configured') {
          try {
            this.decoder.reset();
            this.decoder.configure(this.config);
          } catch {
            return null;
          }
        }
        const targetSample = this.findSampleIndexForPts(safeTarget);
        this.nextDecodeIdx = this.findKeyframeAtOrBefore(targetSample);
        this.lastFedDtsSec = -1;
      }
    } else if (safeTarget < this.lastTargetPtsSec - 0.06 || this.lastFedDtsSec < 0) {
      const targetSample = this.findSampleIndexForPts(safeTarget);
      this.nextDecodeIdx = this.findKeyframeAtOrBefore(targetSample);
      this.lastFedDtsSec = -1;
    }

    this.lastTargetPtsSec = safeTarget;

    // Decode sequentially until ring covers safeTarget or EOF
    let safetySpin = 0;
    while (!this.disposed && !this.decoderError && safetySpin < 400) {
      safetySpin++;
      const lastRingTs =
        this.ring.length > 0 ? this.ring[this.ring.length - 1].timestampSec : -Infinity;
      const hasFutureFrame = lastRingTs > safeTarget + 0.002;
      const atEof = this.nextDecodeIdx >= this.track.sampleCount;

      if (hasFutureFrame || (atEof && this.ring.length > 0 && lastRingTs >= safeTarget - 0.04)) {
        break;
      }

      if (!atEof && this.decoder.decodeQueueSize < 8) {
        await this.feedBatch(5);
      } else if (atEof && this.decoder.decodeQueueSize > 0) {
        try {
          await this.decoder.flush();
          break;
        } catch {
          break;
        }
      }

      if (this.ring.length === 0 || this.ring[this.ring.length - 1].timestampSec <= safeTarget + 0.002) {
        if (this.nextDecodeIdx >= this.track.sampleCount && this.decoder.decodeQueueSize === 0) {
          break;
        }
        await this.waitForOutput(250);
      }
    }

    if (this.decoderError || this.ring.length === 0) {
      return null;
    }

    this.pruneBefore(safeTarget);

    // Pick closest frame at or just before safeTarget
    let chosen = this.ring[0];
    for (let i = 1; i < this.ring.length; i++) {
      if (this.ring[i].timestampSec <= safeTarget + 0.004) {
        chosen = this.ring[i];
      } else {
        break;
      }
    }
    return chosen.frame;
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    const cb = this.outputNotify;
    this.outputNotify = null;
    cb?.();
    this.clearRing();
    try {
      if (this.decoder.state !== 'closed') {
        this.decoder.close();
      }
    } catch {
      // ignore
    }
  }
}

export class TurboVideoDecoderPool {
  private decoders = new Map<string, TurboVideoTrackDecoder | null>();
  private pending = new Map<string, Promise<TurboVideoTrackDecoder | null>>();
  private readonly sources: Record<string, MediaSource>;
  private readonly isLowRamDevice: boolean;
  private readonly maxActive: number;

  constructor(sources: Record<string, MediaSource>, isLowRamDevice = false) {
    this.sources = sources;
    this.isLowRamDevice = isLowRamDevice;
    this.maxActive = isLowRamDevice ? 2 : 3;
  }

  async getDecoder(sourceId: string): Promise<TurboVideoTrackDecoder | null> {
    if (this.decoders.has(sourceId)) {
      const existing = this.decoders.get(sourceId) || null;
      this.decoders.delete(sourceId);
      this.decoders.set(sourceId, existing);
      return existing;
    }
    const inflight = this.pending.get(sourceId);
    if (inflight) return inflight;

    const src = this.sources[sourceId];
    if (!src || src.kind !== 'video') {
      this.decoders.set(sourceId, null);
      return null;
    }

    const p = TurboVideoTrackDecoder.create(src, this.isLowRamDevice)
      .then((dec) => {
        if (dec) {
          let activeCount = 0;
          this.decoders.forEach((v) => {
            if (v) activeCount++;
          });
          while (activeCount >= this.maxActive) {
            let evictedKey: string | null = null;
            for (const [k, v] of this.decoders.entries()) {
              if (v) {
                evictedKey = k;
                break;
              }
            }
            if (!evictedKey) break;
            this.decoders.get(evictedKey)?.dispose();
            this.decoders.delete(evictedKey);
            activeCount--;
          }
        }
        this.decoders.set(sourceId, dec);
        this.pending.delete(sourceId);
        return dec;
      })
      .catch(() => {
        this.decoders.set(sourceId, null);
        this.pending.delete(sourceId);
        return null;
      });

    this.pending.set(sourceId, p);
    return p;
  }

  dispose() {
    this.decoders.forEach((dec) => dec?.dispose());
    this.decoders.clear();
    this.pending.clear();
  }
}
