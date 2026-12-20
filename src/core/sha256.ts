/**
 * 纯 JS 增量 SHA-256（无原生依赖，Android/iOS 共用）。
 * 用于应用内更新 APK 完整性校验：按分片读取安装包后流式更新摘要，
 * 避免把整个 APK 读进 JS 内存，也避免引入新的原生模块。
 */

const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1,
  0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
  0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
  0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
  0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
  0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function rotr(value: number, bits: number): number {
  return (value >>> bits) | (value << (32 - bits));
}

export type Sha256Digest = {
  update(data: Uint8Array): void;
  /** 以 64 位小写十六进制返回摘要；之后不应再 update。 */
  digestHex(): string;
};

export function createSha256(): Sha256Digest {
  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const block = new Uint8Array(64);
  let blockLength = 0;
  let totalBytes = 0;
  const w = new Uint32Array(64);

  const compress = (source: Uint8Array, offset: number) => {
    for (let i = 0; i < 16; i += 1) {
      const j = offset + i * 4;
      w[i] =
        ((source[j] << 24) |
          (source[j + 1] << 16) |
          (source[j + 2] << 8) |
          source[j + 3]) >>>
        0;
    }
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;
    for (let i = 0; i < 64; i += 1) {
      const s1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + s1 + ch + K[i] + w[i]) >>> 0;
      const s0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (s0 + maj) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }
    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  };

  const update = (data: Uint8Array) => {
    totalBytes += data.length;
    let offset = 0;
    if (blockLength > 0) {
      const take = Math.min(64 - blockLength, data.length);
      block.set(data.subarray(0, take), blockLength);
      blockLength += take;
      offset += take;
      if (blockLength === 64) {
        compress(block, 0);
        blockLength = 0;
      }
    }
    while (offset + 64 <= data.length) {
      compress(data, offset);
      offset += 64;
    }
    if (offset < data.length) {
      block.set(data.subarray(offset), 0);
      blockLength = data.length - offset;
    }
  };

  const digestHex = (): string => {
    const bitsHigh = Math.floor(totalBytes / 0x20000000) >>> 0;
    const bitsLow = (totalBytes << 3) >>> 0;
    // 追加 0x80 与 0x00 到 56 mod 64，再补 8 字节大端位长。
    const padded = new Uint8Array(blockLength < 56 ? 64 : 128);
    padded.set(block.subarray(0, blockLength), 0);
    padded[blockLength] = 0x80;
    const lengthOffset = padded.length - 8;
    padded[lengthOffset] = (bitsHigh >>> 24) & 0xff;
    padded[lengthOffset + 1] = (bitsHigh >>> 16) & 0xff;
    padded[lengthOffset + 2] = (bitsHigh >>> 8) & 0xff;
    padded[lengthOffset + 3] = bitsHigh & 0xff;
    padded[lengthOffset + 4] = (bitsLow >>> 24) & 0xff;
    padded[lengthOffset + 5] = (bitsLow >>> 16) & 0xff;
    padded[lengthOffset + 6] = (bitsLow >>> 8) & 0xff;
    padded[lengthOffset + 7] = bitsLow & 0xff;
    compress(padded, 0);
    if (padded.length === 128) compress(padded, 64);
    return [h0, h1, h2, h3, h4, h5, h6, h7]
      .map((value) => value.toString(16).padStart(8, '0'))
      .join('');
  };

  return { update, digestHex };
}

export function sha256Bytes(data: Uint8Array): string {
  const digest = createSha256();
  digest.update(data);
  return digest.digestHex();
}

/** 规范化并校验 64 位十六进制 SHA256；不合法返回 null。 */
export function normalizeSha256(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim().toLowerCase();
  return /^[0-9a-f]{64}$/.test(trimmed) ? trimmed : null;
}

/**
 * 从 GitHub release notes / release 页面 / API 资产字段中提取安卓 APK 的 SHA256。
 * 兼容 CI 输出格式：`- \`kissly-android.apk\`：\`HEX\`` 与资产 digest 字段 `sha256:HEX`。
 */
export function extractApkSha256(value: unknown): string | null {
  if (typeof value !== 'string' || !value) return null;
  const named = /kissly-android\.apk[\s\S]{0,240}?([0-9a-fA-F]{64})/.exec(
    value
  );
  if (named) return named[1].toLowerCase();
  const digest = /sha256:([0-9a-fA-F]{64})/i.exec(value);
  if (digest) return digest[1].toLowerCase();
  return null;
}

const BASE64_CHARS =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const BASE64_LOOKUP = new Int16Array(128).fill(-1);
for (let i = 0; i < BASE64_CHARS.length; i += 1) {
  BASE64_LOOKUP[BASE64_CHARS.charCodeAt(i)] = i;
}

/** 解码 Base64 字符串为字节数组（忽略空白，非法字符抛错）。 */
export function decodeBase64ToBytes(input: string): Uint8Array {
  const cleanLength = input.length;
  const bytes: number[] = [];
  let buffer = 0;
  let bits = 0;
  for (let i = 0; i < cleanLength; i += 1) {
    const code = input.charCodeAt(i);
    if (code === 61) break; // '='
    if (code === 10 || code === 13 || code === 32 || code === 9) continue;
    const value = code < 128 ? BASE64_LOOKUP[code] : -1;
    if (value < 0) throw new Error('Base64 数据包含非法字符');
    buffer = (buffer << 6) | value;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((buffer >>> bits) & 0xff);
    }
  }
  return Uint8Array.from(bytes);
}