import { systemClock, type Clock } from './clock';
import { describeCauseChain } from './result';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export const LOG_LEVEL_WEIGHT: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

export type LogEntry = {
  at: number;
  level: LogLevel;
  scope: string;
  message: string;
  data?: Record<string, unknown>;
  error?: string;
  causes?: string[];
};

export type LogSink = (entry: LogEntry) => void;

export type LogBuffer = {
  push(entry: LogEntry): void;
  entries(): LogEntry[];
  clear(): void;
  readonly capacity: number;
};

export function createLogBuffer(capacity = 500): LogBuffer {
  const max = Math.max(1, Math.floor(capacity));
  const items: LogEntry[] = [];
  return {
    capacity: max,
    push(entry) {
      items.push(entry);
      if (items.length > max) items.splice(0, items.length - max);
    },
    entries() {
      return items.slice();
    },
    clear() {
      items.length = 0;
    },
  };
}

export type LoggerOptions = {
  scope?: string;
  minLevel?: LogLevel;
  buffer?: LogBuffer;
  clock?: Clock;
  sink?: LogSink;
  redactKeys?: readonly string[];
};

/**
 * 默认脱敏字段名。匹配在小写化 + 去分隔符后进行，覆盖 camelCase /
 * snake_case / kebab 变体（apiKey / api_key / accessToken / access_token 等）。
 */
const DEFAULT_REDACT_KEYS = [
  'password',
  'passwd',
  'secret',
  'apiKey',
  'api_key',
  'accessToken',
  'access_token',
  'token',
  'authorization',
  'credential',
  'credentials',
  'cookie',
  'key',
];

/**
 * 弱语义词（token / key）只按整词匹配，保持旧行为：像 trackKey、storageKey、
 * cacheKey、keyword 这类缓存标识 / 排障字段不会被误伤。
 */
const EXACT_REDACT_PHRASES = new Set(['token', 'key']);

function compactKeyName(key: string): string {
  return key.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function isSensitiveKey(key: string, phrases: readonly string[]): boolean {
  const compact = compactKeyName(key);
  const lowered = key.toLowerCase();
  return phrases.some((phrase) => {
    const phraseCompact = compactKeyName(phrase);
    if (!phraseCompact) return false;
    if (EXACT_REDACT_PHRASES.has(phraseCompact)) {
      return lowered === phrase.toLowerCase() || compact === phraseCompact;
    }
    return compact.includes(phraseCompact);
  });
}

/**
 * 剥离 URL 内嵌的 userinfo（user:pass@host）。只作用于带 scheme 或
 * scheme-relative 的 URL，普通文本、不含凭据的地址保持原样。
 */
const URL_USERINFO_RE = /((?:[a-z][a-z0-9+.-]*:)?\/\/)[^/@\s]+@/gi;

function redactUrlUserinfo(text: string): string {
  return text.replace(URL_USERINFO_RE, '$1[redacted]@');
}

function redactValue(value: unknown, depth: number, keys: readonly string[]): unknown {
  if (depth > 4) return '[depth-limit]';
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return redactUrlUserinfo(value);
  if (typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value.map((item) => redactValue(item, depth + 1, keys));
  }
  const record = value as Record<string, unknown>;
  const result: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(record)) {
    result[key] = isSensitiveKey(key, keys) ? '[redacted]' : redactValue(item, depth + 1, keys);
  }
  return result;
}

export function redactLogData(
  data: Record<string, unknown> | undefined,
  redactKeys: readonly string[] = DEFAULT_REDACT_KEYS,
): Record<string, unknown> | undefined {
  if (!data) return undefined;
  return redactValue(data, 0, redactKeys) as Record<string, unknown>;
}

export type Logger = {
  readonly scope: string;
  readonly minLevel: LogLevel;
  child(scope: string): Logger;
  log(level: LogLevel, message: string, data?: Record<string, unknown>, error?: unknown): void;
  debug(message: string, data?: Record<string, unknown>): void;
  info(message: string, data?: Record<string, unknown>): void;
  warn(message: string, data?: Record<string, unknown>, error?: unknown): void;
  error(message: string, data?: Record<string, unknown>, error?: unknown): void;
};

export function createLogger(options: LoggerOptions = {}): Logger {
  const scope = options.scope ?? 'app';
  const minLevel = options.minLevel ?? 'info';
  const buffer = options.buffer ?? createLogBuffer();
  const clock = options.clock ?? systemClock;
  const redactKeys = options.redactKeys ?? DEFAULT_REDACT_KEYS;

  const make = (nextScope: string): Logger => {
    const emit: Logger['log'] = (level, message, data, error) => {
      if (LOG_LEVEL_WEIGHT[level] < LOG_LEVEL_WEIGHT[minLevel]) return;
      const entry: LogEntry = {
        at: clock.now(),
        level,
        scope: nextScope,
        message,
        data: redactLogData(data, redactKeys),
      };
      if (error !== undefined) {
        entry.causes = describeCauseChain(error);
        entry.error = entry.causes[0];
      }
      buffer.push(entry);
      options.sink?.(entry);
    };

    return {
      scope: nextScope,
      minLevel,
      child(childScope) {
        return make(childScope ? `${nextScope}.${childScope}` : nextScope);
      },
      log: emit,
      debug: (message, data) => emit('debug', message, data),
      info: (message, data) => emit('info', message, data),
      warn: (message, data, error) => emit('warn', message, data, error),
      error: (message, data, error) => emit('error', message, data, error),
    };
  };

  return make(scope);
}

export function formatLogEntry(entry: LogEntry): string {
  const time = new Date(entry.at).toISOString();
  const data = entry.data ? ` ${JSON.stringify(entry.data)}` : '';
  const error = entry.causes?.length ? ` | ${entry.causes.join(' <- ')}` : '';
  return `[${time}] ${entry.level.toUpperCase()} ${entry.scope} ${entry.message}${data}${error}`;
}

export function exportLogText(buffer: LogBuffer, level?: LogLevel): string {
  const threshold = level ? LOG_LEVEL_WEIGHT[level] : 0;
  return buffer
    .entries()
    .filter((entry) => LOG_LEVEL_WEIGHT[entry.level] >= threshold)
    .map(formatLogEntry)
    .join('\n');
}

export type LogSelfCheckReport = {
  total: number;
  byLevel: Record<LogLevel, number>;
  lastError?: LogEntry;
  text: string;
};

export function createSelfCheckReport(buffer: LogBuffer): LogSelfCheckReport {
  const entries = buffer.entries();
  const byLevel: Record<LogLevel, number> = { debug: 0, info: 0, warn: 0, error: 0 };
  for (const entry of entries) byLevel[entry.level] += 1;
  const lastError = [...entries].reverse().find((entry) => entry.level === 'error');
  return {
    total: entries.length,
    byLevel,
    lastError,
    text: exportLogText(buffer),
  };
}
