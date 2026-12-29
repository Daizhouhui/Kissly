import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { hexToOklch } from '../../src/core/foundation/ambient-color';
import {
  decodeJpegBlockColors,
  deriveAmbientTintFromCoverBytes,
} from '../../src/core/foundation/cover-color';

const FIXTURE_DIR = join(__dirname, '..', 'fixtures', 'covers');

function loadFixture(name: string): Uint8Array {
  return new Uint8Array(readFileSync(join(FIXTURE_DIR, name)));
}

function hueDistance(a: number, b: number): number {
  const diff = Math.abs(a - b) % 360;
  return diff > 180 ? 360 - diff : diff;
}

describe('cover-color（纯 JS 基线 JPEG 取色）', () => {
  const magenta = loadFixture('solid-magenta.jpg');
  const split = loadFixture('split-blue-gray.jpg');
  const gray = loadFixture('solid-gray.jpg');

  it('合法基线 JPEG：按 8×8 块返回平均色', () => {
    const blocks = decodeJpegBlockColors(magenta);
    expect(blocks).not.toBeNull();
    // 64×48 → 8×6 个 8×8 块
    expect(blocks?.length).toBe(48);
    const first = blocks?.[0];
    expect(first).toBeDefined();
    // 源色 #C2185B，JPEG 有损后允许一定误差
    expect(Math.abs((first?.r ?? 0) - 194)).toBeLessThan(12);
    expect(Math.abs((first?.g ?? 0) - 24)).toBeLessThan(12);
    expect(Math.abs((first?.b ?? 0) - 91)).toBeLessThan(12);
  });

  it('纯色封面 → 提炼出对应 hue 的 tint', () => {
    const tint = deriveAmbientTintFromCoverBytes(magenta);
    expect(tint).not.toBeNull();
    const expectedHue = ((hexToOklch('#C2185B').h * 180) / Math.PI + 360) % 360;
    expect(hueDistance(tint?.hueDeg ?? 0, expectedHue)).toBeLessThan(6);
    expect(tint?.chroma).toBeGreaterThan(0.12);
  });

  it('蓝灰分色封面 → 选出高色度蓝色而非灰色', () => {
    const blocks = decodeJpegBlockColors(split);
    expect(blocks?.length).toBe(48);
    const tint = deriveAmbientTintFromCoverBytes(split);
    expect(tint).not.toBeNull();
    const expectedHue = ((hexToOklch('#1E6FFF').h * 180) / Math.PI + 360) % 360;
    expect(hueDistance(tint?.hueDeg ?? 0, expectedHue)).toBeLessThan(8);
    expect(tint?.chroma).toBeGreaterThan(0.1);
  });

  it('灰度封面 → 无彩色，返回 null 触发静态兜底', () => {
    expect(decodeJpegBlockColors(gray)?.length).toBe(48);
    expect(deriveAmbientTintFromCoverBytes(gray)).toBeNull();
  });

  it('非法输入（非 JPEG / 截断 / 空）返回 null，不抛异常', () => {
    expect(decodeJpegBlockColors(new Uint8Array([]))).toBeNull();
    expect(decodeJpegBlockColors(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBeNull();
    expect(decodeJpegBlockColors(magenta.subarray(0, 20))).toBeNull();
    expect(deriveAmbientTintFromCoverBytes(new Uint8Array([]))).toBeNull();
  });

  it('渐进式（SOF2）封面被拒绝 → fallback', () => {
    const progressive = new Uint8Array(magenta);
    const sofIndex = progressive.findIndex(
      (byte, index) =>
        byte === 0xff &&
        progressive[index + 1] === 0xc0 &&
        // 跳过 DHT/ 其它段，只改首个 SOF0 标记
        index > 2,
    );
    expect(sofIndex).toBeGreaterThan(0);
    progressive[sofIndex + 1] = 0xc2;
    expect(decodeJpegBlockColors(progressive)).toBeNull();
  });

  it('缺少 SOS 扫描头时返回 null', () => {
    const noScan = new Uint8Array(magenta.subarray(0, magenta.length - 400));
    expect(decodeJpegBlockColors(noScan)).toBeNull();
  });
});
