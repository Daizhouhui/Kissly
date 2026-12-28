import { MemorySubtitleFileSystem, decodeUtf8, encodeUtf8 } from '../fileSystem';

describe('UTF-8 helpers', () => {
  it('round-trips ascii, cjk, accented and astral text', () => {
    const samples = ['hello', '你好，世界', 'café', '😀 emoji 🎉', 'mixed 你好 😀 ok'];
    for (const sample of samples) {
      expect(decodeUtf8(encodeUtf8(sample))).toBe(sample);
    }
  });

  it('encodes known UTF-8 byte sequences', () => {
    expect(Array.from(encodeUtf8('A'))).toEqual([0x41]);
    expect(Array.from(encodeUtf8('é'))).toEqual([0xc3, 0xa9]);
    expect(Array.from(encodeUtf8('中'))).toEqual([0xe4, 0xb8, 0xad]);
    expect(Array.from(encodeUtf8('😀'))).toEqual([0xf0, 0x9f, 0x98, 0x80]);
  });

  it('replaces invalid bytes and lone surrogates with U+FFFD', () => {
    expect(decodeUtf8(Uint8Array.from([0xff]))).toBe('\uFFFD');
    expect(decodeUtf8(Uint8Array.from([0xc3]))).toBe('\uFFFD');
    expect(encodeUtf8('\uD800')).toEqual(Uint8Array.from([0xef, 0xbf, 0xbd]));
    expect(decodeUtf8(Uint8Array.from([0xf0, 0x9f, 0x98]))).toBe('\uFFFD');
  });
});

describe('MemorySubtitleFileSystem', () => {
  it('creates, appends, reads ranges and deletes files', async () => {
    const fs = new MemorySubtitleFileSystem();
    expect(await fs.exists('a')).toBe(false);
    expect(await fs.open('a')).toBeNull();
    const handle = await fs.create('a');
    await handle.append(encodeUtf8('hello '));
    await handle.append(encodeUtf8('world'));
    expect(await handle.size()).toBe(11);
    expect(decodeUtf8(await handle.readRange(0, 5))).toBe('hello');
    expect(decodeUtf8(await handle.readRange(6, 100))).toBe('world');
    expect(await handle.readRange(50, 10)).toHaveLength(0);
    expect(await fs.exists('a')).toBe(true);
    expect(fs.snapshotText('a')).toBe('hello world');
    const reopened = await fs.open('a');
    expect(reopened).not.toBeNull();
    if (reopened) {
      expect(decodeUtf8(await reopened.readRange(0, 11))).toBe('hello world');
      await reopened.close();
    }
    await fs.delete('a');
    expect(await fs.exists('a')).toBe(false);
    expect(fs.snapshotBytes('a')).toBeNull();
  });

  it('create truncates an existing file', async () => {
    const fs = new MemorySubtitleFileSystem();
    const first = await fs.create('k');
    await first.append(encodeUtf8('old content'));
    await first.close();
    const second = await fs.create('k');
    await second.append(encodeUtf8('new'));
    expect(fs.snapshotText('k')).toBe('new');
    expect(fs.keys()).toEqual(['k']);
  });

  it('rejects operations on a closed handle', async () => {
    const fs = new MemorySubtitleFileSystem();
    const handle = await fs.create('k');
    await handle.close();
    await expect(handle.append(encodeUtf8('x'))).rejects.toThrow(/closed/);
    await expect(handle.readRange(0, 1)).rejects.toThrow(/closed/);
  });
});
