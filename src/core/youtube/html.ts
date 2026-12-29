/**
 * Named HTML entities commonly emitted by YouTube caption text. `&amp;` is
 * intentionally absent: it must be decoded last to avoid double-decoding
 * (e.g. `&amp;lt;` must stay `&lt;`, not become `<`).
 */
const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  quot: '"',
  apos: "'",
  lt: '<',
  gt: '>',
  nbsp: ' ',
  copy: '©',
  reg: '®',
  deg: '°',
  times: '×',
  divide: '÷',
  bull: '•',
  middot: '·',
  mdash: '—',
  ndash: '–',
  hellip: '…',
  laquo: '«',
  raquo: '»',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  ensp: ' ',
  emsp: ' ',
  thinsp: ' ',
  shy: '',
  cent: '¢',
  pound: '£',
  curren: '¤',
  yen: '¥',
  brvbar: '¦',
  sect: '§',
  macr: '¯',
  micro: 'µ',
  para: '¶',
  cedil: '¸',
  iexcl: '¡',
  iquest: '¿',
  frac12: '½',
  frac14: '¼',
  frac34: '¾',
  agrave: 'à',
  aacute: 'á',
  acirc: 'â',
  atilde: 'ã',
  auml: 'ä',
  aring: 'å',
  egrave: 'è',
  eacute: 'é',
  ecirc: 'ê',
  euml: 'ë',
  igrave: 'ì',
  iacute: 'í',
  icirc: 'î',
  iuml: 'ï',
  ograve: 'ò',
  oacute: 'ó',
  ocirc: 'ô',
  otilde: 'õ',
  ouml: 'ö',
  ugrave: 'ù',
  uacute: 'ú',
  ucirc: 'û',
  uuml: 'ü',
  ntilde: 'ñ',
  yacute: 'ý',
  yuml: 'ÿ',
  Agrave: 'À',
  Aacute: 'Á',
  Acirc: 'Â',
  Atilde: 'Ã',
  Auml: 'Ä',
  Aring: 'Å',
  Egrave: 'È',
  Eacute: 'É',
  Ecirc: 'Ê',
  Euml: 'Ë',
  Igrave: 'Ì',
  Iacute: 'Í',
  Icirc: 'Î',
  Iuml: 'Ï',
  Ograve: 'Ò',
  Oacute: 'Ó',
  Ocirc: 'Ô',
  Otilde: 'Õ',
  Ouml: 'Ö',
  Ugrave: 'Ù',
  Uacute: 'Ú',
  Ucirc: 'Û',
  Uuml: 'Ü',
  Ntilde: 'Ñ',
  Yacute: 'Ý',
};

const NAMED_ENTITY_RE = /&([a-zA-Z][a-zA-Z0-9]*);/g;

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
    .replace(NAMED_ENTITY_RE, (match, name: string) => {
      const decoded = NAMED_ENTITIES[name];
      return decoded !== undefined ? decoded : match;
    })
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
