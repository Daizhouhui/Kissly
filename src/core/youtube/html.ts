function decodeCodePoint(code: number): string | null {
  if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return null;
  if (code >= 0xd800 && code <= 0xdfff) return null;
  try {
    return String.fromCodePoint(code);
  } catch {
    return null;
  }
}

export function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(x[0-9a-f]+|\d+);/gi, (match, body: string) => {
      const isHex = body[0] === 'x' || body[0] === 'X';
      const code = isHex ? parseInt(body.slice(1), 16) : parseInt(body, 10);
      return decodeCodePoint(code) ?? match;
    })
    .replace(/&amp;/g, '&');
}

export function stripHtml(value: string): string {
  return decodeHtmlEntities(value.replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '')).trim();
}

export function stripCaptionMarkers(value: string): string {
  return value.replace(/^\s*(?:>>\s*)+/u, '');
}
