import {
  asArray,
  asFiniteNumber,
  asOptionalNumber,
  asOptionalString,
  asRecord,
  asString,
  firstString,
  hasOwn,
  isRecord,
} from '../guards';

describe('youtube-data guards', () => {
  describe('isRecord / asRecord', () => {
    it('accepts plain objects and rejects null, arrays and primitives', () => {
      expect(isRecord({})).toBe(true);
      expect(asRecord({ a: 1 })).toEqual({ a: 1 });
      expect(isRecord(null)).toBe(false);
      expect(isRecord([1, 2])).toBe(false);
      expect(isRecord('text')).toBe(false);
      expect(isRecord(42)).toBe(false);
      expect(isRecord(undefined)).toBe(false);
      expect(asRecord(null)).toBeNull();
      expect(asRecord([1])).toBeNull();
    });
  });

  describe('asArray', () => {
    it('returns the array or an empty array for non-arrays', () => {
      expect(asArray([1, 2])).toEqual([1, 2]);
      expect(asArray('text')).toEqual([]);
      expect(asArray(null)).toEqual([]);
      expect(asArray(undefined)).toEqual([]);
    });
  });

  describe('asString', () => {
    it('keeps strings and falls back otherwise', () => {
      expect(asString('text')).toBe('text');
      expect(asString(undefined)).toBe('');
      expect(asString(42)).toBe('');
      expect(asString(undefined, 'fallback')).toBe('fallback');
    });
  });

  describe('asFiniteNumber', () => {
    it('keeps finite numbers and numeric strings, falls back otherwise', () => {
      expect(asFiniteNumber(42)).toBe(42);
      expect(asFiniteNumber('3.5')).toBe(3.5);
      expect(asFiniteNumber(Number.NaN)).toBe(0);
      expect(asFiniteNumber(Number.POSITIVE_INFINITY)).toBe(0);
      expect(asFiniteNumber('not-a-number')).toBe(0);
      expect(asFiniteNumber('   ')).toBe(0);
      expect(asFiniteNumber(null, 7)).toBe(7);
      expect(asFiniteNumber(undefined, 7)).toBe(7);
    });
  });

  describe('asOptionalString', () => {
    it('returns non-empty strings or undefined', () => {
      expect(asOptionalString('text')).toBe('text');
      expect(asOptionalString('')).toBeUndefined();
      expect(asOptionalString(42)).toBeUndefined();
      expect(asOptionalString(null)).toBeUndefined();
    });
  });

  describe('asOptionalNumber', () => {
    it('returns finite numbers or undefined', () => {
      expect(asOptionalNumber(42)).toBe(42);
      expect(asOptionalNumber(Number.NaN)).toBeUndefined();
      expect(asOptionalNumber('3')).toBeUndefined();
      expect(asOptionalNumber(null)).toBeUndefined();
    });
  });

  describe('hasOwn', () => {
    it('detects own properties without walking the prototype chain', () => {
      const record = { own: 1 };
      expect(hasOwn(record, 'own')).toBe(true);
      expect(hasOwn(record, 'toString')).toBe(false);
      expect(hasOwn(record, 'missing')).toBe(false);
    });
  });

  describe('firstString', () => {
    it('returns the first non-empty string and an empty string otherwise', () => {
      expect(firstString(undefined, '', 'third', 42)).toBe('third');
      expect(firstString('first', 'second')).toBe('first');
      expect(firstString(undefined, null, 42)).toBe('');
    });
  });
});
