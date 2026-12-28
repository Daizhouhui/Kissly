/**
 * Stable 64-bit-ish string hash used for title cache keys. Kept byte-for-byte
 * compatible with the legacy `hashString` so title cache entries written by
 * the previous app version remain addressable.
 */
export function hashString(value: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x811c9dc5;
  for (let i = 0; i < value.length; i += 1) {
    const ch = value.charCodeAt(i);
    h1 ^= ch;
    h1 = (h1 * 0x01000193) >>> 0;
    h2 ^= ch + i;
    h2 = (h2 * 0x01000193) >>> 0;
  }
  return `${h1.toString(36)}${h2.toString(36)}`;
}
