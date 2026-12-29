/**
 * Cover colour sampling for the dynamic ambient background (design spec §7).
 *
 * Pure JS baseline-JPEG (SOF0) DC sampler: reads only the DC coefficient of each
 * 8×8 block, which yields one average colour per block without IDCT or any
 * native dependency. Progressive / arithmetic / restart-interval encodings are
 * rejected (returns null) so callers fall back to the static ambient gradient.
 */

import { pickDominantTint, type AmbientTint, type RgbColor } from './ambient-color';

type HuffmanTable = {
  maxcode: Int32Array;
  mincode: Int32Array;
  valptr: Int32Array;
  huffval: Uint8Array;
};

type ScanComponent = {
  id: number;
  h: number;
  v: number;
  qid: number;
  dcTable: number;
  acTable: number;
  dcPred: number;
};

type ComponentGrid = { w: number; h: number; data: Float32Array };

const MAX_HUFFMAN_LENGTH = 16;
const BLOCKS_PER_MCU_LIMIT = 10;
const MAX_DC_CATEGORY = 11;
const AC_ZRL = 0xf0;

class EntropyReader {
  private pos: number;
  private bitBuf = 0;
  private bitCount = 0;

  constructor(
    private readonly data: Uint8Array,
    start: number,
  ) {
    this.pos = start;
  }

  private nextByte(): number {
    if (this.pos >= this.data.length) return 0;
    const byte = this.data[this.pos++];
    if (byte !== 0xff) return byte;
    if (this.data[this.pos] === 0x00) {
      this.pos++;
      return 0xff;
    }
    // Hit a marker (EOI / RST): stop feeding real data, pad with zeros.
    return 0;
  }

  private readBit(): number {
    if (this.bitCount === 0) {
      this.bitBuf = this.nextByte();
      this.bitCount = 8;
    }
    this.bitCount--;
    return (this.bitBuf >> this.bitCount) & 1;
  }

  readBits(count: number): number {
    let value = 0;
    for (let i = 0; i < count; i++) value = (value << 1) | this.readBit();
    return value;
  }

  decode(table: HuffmanTable): number {
    let code = 0;
    for (let len = 1; len <= MAX_HUFFMAN_LENGTH; len++) {
      code = (code << 1) | this.readBit();
      if (code <= table.maxcode[len]) {
        return table.huffval[table.valptr[len] + code - table.mincode[len]];
      }
    }
    return -1;
  }

  restart(): boolean {
    this.bitCount = 0;
    this.bitBuf = 0;
    while (this.pos + 1 < this.data.length) {
      if (
        this.data[this.pos] === 0xff &&
        this.data[this.pos + 1] >= 0xd0 &&
        this.data[this.pos + 1] <= 0xd7
      ) {
        this.pos += 2;
        return true;
      }
      this.pos++;
    }
    return false;
  }
}

function buildHuffmanTable(counts: Uint8Array, symbols: Uint8Array): HuffmanTable {
  const maxcode = new Int32Array(MAX_HUFFMAN_LENGTH + 1);
  const mincode = new Int32Array(MAX_HUFFMAN_LENGTH + 1);
  const valptr = new Int32Array(MAX_HUFFMAN_LENGTH + 1);
  let code = 0;
  let k = 0;
  for (let len = 1; len <= MAX_HUFFMAN_LENGTH; len++) {
    const count = counts[len - 1] ?? 0;
    mincode[len] = code;
    valptr[len] = k;
    code += count;
    maxcode[len] = code - 1;
    k += count;
    code <<= 1;
  }
  return { maxcode, mincode, valptr, huffval: symbols };
}

function receiveExtend(reader: EntropyReader, category: number): number {
  if (category === 0) return 0;
  const bits = reader.readBits(category);
  return bits < 1 << (category - 1) ? bits - ((1 << category) - 1) : bits;
}

function skipAcCoefficients(reader: EntropyReader, table: HuffmanTable): boolean {
  for (let k = 1; k < 64;) {
    const rs = reader.decode(table);
    if (rs < 0) return false;
    if (rs === 0) return true; // EOB
    const run = rs >> 4;
    const size = rs & 15;
    if (size === 0) {
      if (rs !== AC_ZRL) return true; // EOB-like terminate
      k += 16;
      continue;
    }
    k += run;
    if (k >= 64) return true;
    reader.readBits(size);
    k++;
  }
  return true;
}

function clampByte(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)));
}

type FrameInfo = {
  width: number;
  height: number;
  restartInterval: number;
  quantDc: Int32Array;
  dcTables: (HuffmanTable | null)[];
  acTables: (HuffmanTable | null)[];
  comps: ScanComponent[];
};

function parseDqt(bytes: Uint8Array, start: number, end: number, quantDc: Int32Array): boolean {
  let p = start;
  while (p < end) {
    const pq = bytes[p] >> 4;
    const tq = bytes[p] & 15;
    p++;
    if (pq === 0) {
      if (p + 64 > end) return false;
      quantDc[tq] = bytes[p] ?? 1;
      p += 64;
    } else {
      if (p + 128 > end) return false;
      quantDc[tq] = (bytes[p] << 8) | bytes[p + 1] || 1;
      p += 128;
    }
  }
  return true;
}

function parseDht(
  bytes: Uint8Array,
  start: number,
  end: number,
  dcTables: (HuffmanTable | null)[],
  acTables: (HuffmanTable | null)[],
): boolean {
  let p = start;
  while (p < end) {
    const tc = bytes[p] >> 4;
    const th = bytes[p] & 15;
    p++;
    if (p + 16 > end) return false;
    const counts = bytes.subarray(p, p + 16);
    p += 16;
    let total = 0;
    for (let i = 0; i < 16; i++) total += counts[i] ?? 0;
    if (p + total > end) return false;
    const symbols = bytes.subarray(p, p + total);
    p += total;
    const table = buildHuffmanTable(counts, symbols);
    if (tc === 0) dcTables[th] = table;
    else acTables[th] = table;
  }
  return true;
}

function parseSof0(bytes: Uint8Array, start: number, end: number, comps: ScanComponent[]): boolean {
  if (start + 8 > end) return false;
  const precision = bytes[start];
  const height = (bytes[start + 1] << 8) | bytes[start + 2];
  const width = (bytes[start + 3] << 8) | bytes[start + 4];
  const count = bytes[start + 5];
  if (precision !== 8 || count !== 3 || width <= 0 || height <= 0) return false;
  if (start + 6 + count * 3 > end) return false;
  for (let i = 0; i < count; i++) {
    const o = start + 6 + i * 3;
    const sampling = bytes[o + 1];
    comps.push({
      id: bytes[o],
      h: sampling >> 4,
      v: sampling & 15,
      qid: bytes[o + 2],
      dcTable: 0,
      acTable: 0,
      dcPred: 0,
    });
  }
  return true;
}

function parseScanHeader(
  bytes: Uint8Array,
  start: number,
  end: number,
  comps: ScanComponent[],
): number | null {
  if (start + 1 > end) return null;
  const count = bytes[start];
  if (count !== 3 || start + 1 + count * 2 + 3 > end) return null;
  for (let i = 0; i < count; i++) {
    const o = start + 1 + i * 2;
    const component = comps.find((c) => c.id === bytes[o]);
    if (!component) return null;
    const selectors = bytes[o + 1];
    component.dcTable = selectors >> 4;
    component.acTable = selectors & 15;
  }
  return start + 1 + count * 2 + 3;
}

function decodeScan(frame: FrameInfo, bytes: Uint8Array, scanStart: number): RgbColor[] | null {
  const { comps } = frame;
  const reader = new EntropyReader(bytes, scanStart);
  const maxH = Math.max(...comps.map((c) => c.h));
  const maxV = Math.max(...comps.map((c) => c.v));
  if (maxH < 1 || maxV < 1) return null;
  const mcuW = Math.ceil(frame.width / (8 * maxH));
  const mcuH = Math.ceil(frame.height / (8 * maxV));
  const grids: ComponentGrid[] = comps.map((c) => ({
    w: mcuW * c.h,
    h: mcuH * c.v,
    data: new Float32Array(mcuW * c.h * mcuH * c.v),
  }));

  let mcuIndex = 0;
  for (let my = 0; my < mcuH; my++) {
    for (let mx = 0; mx < mcuW; mx++) {
      if (frame.restartInterval > 0 && mcuIndex > 0 && mcuIndex % frame.restartInterval === 0) {
        if (!reader.restart()) return null;
        for (const c of comps) c.dcPred = 0;
      }
      for (let ci = 0; ci < comps.length; ci++) {
        const comp = comps[ci];
        const grid = grids[ci];
        const dcTable = frame.dcTables[comp.dcTable];
        const acTable = frame.acTables[comp.acTable];
        if (!dcTable || !acTable) return null;
        if (comp.h * comp.v > BLOCKS_PER_MCU_LIMIT) return null;
        for (let v = 0; v < comp.v; v++) {
          for (let h = 0; h < comp.h; h++) {
            const category = reader.decode(dcTable);
            if (category < 0 || category > MAX_DC_CATEGORY) return null;
            comp.dcPred += receiveExtend(reader, category);
            const quant = frame.quantDc[comp.qid] || 1;
            grid.data[(my * comp.v + v) * grid.w + (mx * comp.h + h)] =
              (comp.dcPred * quant) / 8 + 128;
            if (!skipAcCoefficients(reader, acTable)) return null;
          }
        }
      }
      mcuIndex++;
    }
  }

  const [yGrid, cbGrid, crGrid] = grids;
  const [yComp, cbComp, crComp] = comps;
  const out: RgbColor[] = [];
  for (let by = 0; by < yGrid.h; by++) {
    for (let bx = 0; bx < yGrid.w; bx++) {
      const y = yGrid.data[by * yGrid.w + bx];
      const cbX = Math.min(cbGrid.w - 1, Math.floor((bx * cbComp.h) / yComp.h));
      const cbY = Math.min(cbGrid.h - 1, Math.floor((by * cbComp.v) / yComp.v));
      const crX = Math.min(crGrid.w - 1, Math.floor((bx * crComp.h) / yComp.h));
      const crY = Math.min(crGrid.h - 1, Math.floor((by * crComp.v) / yComp.v));
      const cb = cbGrid.data[cbY * cbGrid.w + cbX] - 128;
      const cr = crGrid.data[crY * crGrid.w + crX] - 128;
      out.push({
        r: clampByte(y + 1.402 * cr),
        g: clampByte(y - 0.344136 * cb - 0.714136 * cr),
        b: clampByte(y + 1.772 * cb),
      });
    }
  }
  return out;
}

/**
 * Decode the average colour of every 8×8 luma block of a baseline JPEG.
 * Returns null for unsupported / malformed input so the caller can fall back.
 */
export function decodeJpegBlockColors(bytes: Uint8Array): RgbColor[] | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;

  const frame: FrameInfo = {
    width: 0,
    height: 0,
    restartInterval: 0,
    quantDc: new Int32Array(4).fill(1),
    dcTables: [null, null, null, null],
    acTables: [null, null, null, null],
    comps: [],
  };
  let scanStart = -1;
  let pos = 2;
  while (pos + 1 < bytes.length) {
    if (bytes[pos] !== 0xff) return null;
    let marker = bytes[pos + 1];
    pos += 2;
    while (marker === 0xff && pos < bytes.length) marker = bytes[pos++];
    if (marker === 0xd9) break; // EOI
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (pos + 2 > bytes.length) return null;
    const length = (bytes[pos] << 8) | bytes[pos + 1];
    const segStart = pos + 2;
    const segEnd = pos + length;
    if (length < 2 || segEnd > bytes.length) return null;

    if (marker === 0xc0) {
      if (!parseSof0(bytes, segStart, segEnd, frame.comps)) return null;
      frame.height = (bytes[segStart + 1] << 8) | bytes[segStart + 2];
      frame.width = (bytes[segStart + 3] << 8) | bytes[segStart + 4];
    } else if (
      marker >= 0xc1 &&
      marker <= 0xcf &&
      marker !== 0xc4 &&
      marker !== 0xc8 &&
      marker !== 0xcc
    ) {
      return null; // progressive / extended / lossless SOF — unsupported
    } else if (marker === 0xdb) {
      if (!parseDqt(bytes, segStart, segEnd, frame.quantDc)) return null;
    } else if (marker === 0xc4) {
      if (!parseDht(bytes, segStart, segEnd, frame.dcTables, frame.acTables)) return null;
    } else if (marker === 0xdd) {
      if (segStart + 2 > segEnd) return null;
      frame.restartInterval = (bytes[segStart] << 8) | bytes[segStart + 1];
    } else if (marker === 0xda) {
      const next = parseScanHeader(bytes, segStart, segEnd, frame.comps);
      if (next === null) return null;
      scanStart = next;
      break;
    }
    pos = segEnd;
  }

  if (scanStart < 0 || frame.comps.length !== 3) return null;
  return decodeScan(frame, bytes, scanStart);
}

/** Decode a baseline JPEG cover and derive its ambient tint (null → use static fallback). */
export function deriveAmbientTintFromCoverBytes(bytes: Uint8Array): AmbientTint | null {
  const blocks = decodeJpegBlockColors(bytes);
  if (!blocks) return null;
  return pickDominantTint(blocks);
}
