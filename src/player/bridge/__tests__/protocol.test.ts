import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import {
  decodeBridgeEvent,
  decodeCommand,
  encodeCommand,
  encodeEvent,
  isQualityPref,
  utf8ByteLength,
} from '../protocol';
import { MAX_BRIDGE_MESSAGE_BYTES, type BridgeCommand, type BridgeEvent } from '../types';

const fixturesDir = resolve(__dirname, '../../../../test/fixtures/bridge');

type EventFixtures = { valid: BridgeEvent[]; invalid: unknown[] };
type CommandFixtures = { valid: BridgeCommand[]; invalid: unknown[] };

const eventFixtures = JSON.parse(
  readFileSync(resolve(fixturesDir, 'events.json'), 'utf8'),
) as EventFixtures;
const commandFixtures = JSON.parse(
  readFileSync(resolve(fixturesDir, 'commands.json'), 'utf8'),
) as CommandFixtures;

describe('bridge protocol: events', () => {
  it.each(eventFixtures.valid.map((event, index) => [index, event] as const))(
    'decodes valid fixture #%i (%s)',
    (_index, event) => {
      const decoded = decodeBridgeEvent(JSON.stringify(event));
      expect(decoded.ok).toBe(true);
      if (decoded.ok) expect(decoded.value).toEqual(event);
    },
  );

  it.each(eventFixtures.invalid.map((raw, index) => [index, raw] as const))(
    'rejects invalid fixture #%i',
    (_index, raw) => {
      const decoded = decodeBridgeEvent(raw);
      expect(decoded.ok).toBe(false);
      if (!decoded.ok) expect(decoded.error.kind).toBe('parse');
    },
  );

  it('covers every event kind with at least one valid fixture', () => {
    const kinds = new Set(eventFixtures.valid.map((event) => event.kind));
    expect(kinds).toEqual(
      new Set([
        'ready',
        'tick',
        'qualities',
        'audio-tracks',
        'audio-track-result',
        'seek-stalled',
        'cue-ended',
        'gesture-seek',
        'caption-payload',
        'caption-error',
        'problem',
        'blocked',
        'error',
      ]),
    );
  });

  it('tolerates unknown extra fields on a valid event', () => {
    const decoded = decodeBridgeEvent({
      v: 1,
      kind: 'ready',
      videoId: 'vid',
      futureField: { nested: [1, 2] },
      anotherUnknown: 'x',
    });
    expect(decoded.ok).toBe(true);
    if (decoded.ok) expect(decoded.value).toEqual({ v: 1, kind: 'ready', videoId: 'vid' });
  });

  it('rejects an unsupported protocol version', () => {
    expect(decodeBridgeEvent({ v: 2, kind: 'ready' }).ok).toBe(false);
    expect(decodeBridgeEvent({ kind: 'ready' }).ok).toBe(false);
  });

  it('rejects messages larger than 8 MiB', () => {
    const huge = JSON.stringify({
      v: 1,
      kind: 'caption-payload',
      videoId: 'x',
      source: 'timedtext',
      text: 'a'.repeat(MAX_BRIDGE_MESSAGE_BYTES + 1),
    });
    const decoded = decodeBridgeEvent(huge);
    expect(decoded.ok).toBe(false);
    if (!decoded.ok) expect(decoded.error.code).toBe('bridge-too-large');
  });

  it('round-trips encodeEvent for valid events', () => {
    for (const event of eventFixtures.valid) {
      const encoded = encodeEvent(event);
      const decoded = decodeBridgeEvent(encoded);
      expect(decoded.ok).toBe(true);
    }
  });

  it('throws when encoding an invalid event', () => {
    expect(() => encodeEvent({ v: 2, kind: 'ready' } as unknown as BridgeEvent)).toThrow();
  });
});

describe('bridge protocol: commands', () => {
  it.each(commandFixtures.valid.map((command, index) => [index, command] as const))(
    'decodes valid command #%i (%s)',
    (_index, command) => {
      const decoded = decodeCommand(command);
      expect(decoded.ok).toBe(true);
      if (decoded.ok) expect(decoded.value).toEqual(command);
    },
  );

  it.each(commandFixtures.invalid.map((raw, index) => [index, raw] as const))(
    'rejects invalid command #%i',
    (_index, raw) => {
      expect(decodeCommand(raw).ok).toBe(false);
    },
  );

  it('tolerates unknown extra fields on a valid command', () => {
    const decoded = decodeCommand({ v: 1, cmd: 'play', futureField: true });
    expect(decoded.ok).toBe(true);
    if (decoded.ok) expect(decoded.value).toEqual({ v: 1, cmd: 'play' });
  });

  it('rejects an unsupported command protocol version', () => {
    expect(decodeCommand({ v: 2, cmd: 'play' }).ok).toBe(false);
    expect(decodeCommand({ cmd: 'play' }).ok).toBe(false);
  });

  it('encodes every command as a guarded IIFE call', () => {
    for (const command of commandFixtures.valid) {
      const script = encodeCommand(command);
      expect(script.startsWith('window.__kiss && window.__kiss.')).toBe(true);
      expect(script.endsWith('; true;')).toBe(true);
      expect(script).not.toContain('eval(');
    }
  });

  it('serializes arguments with JSON.stringify', () => {
    const script = encodeCommand({ v: 1, cmd: 'audioTrack', id: 'a"b;alert(1)' });
    expect(script).toContain('"a\\"b;alert(1)"');
  });

  it('throws when encoding an invalid command', () => {
    expect(() => encodeCommand({ v: 1, cmd: 'seek', toSec: -1 })).toThrow();
  });
});

describe('bridge protocol: helpers', () => {
  it('recognizes quality preferences', () => {
    expect(isQualityPref('auto')).toBe(true);
    expect(isQualityPref('hd1080')).toBe(true);
    expect(isQualityPref('8k')).toBe(false);
    expect(isQualityPref(1080)).toBe(false);
  });

  it('counts UTF-8 bytes', () => {
    expect(utf8ByteLength('abc')).toBe(3);
    expect(utf8ByteLength('é')).toBe(2);
    expect(utf8ByteLength('中')).toBe(3);
    expect(utf8ByteLength('😀')).toBe(4);
  });
});
