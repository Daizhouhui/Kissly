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

const DEFAULT_REDACT_KEYS = [
  'password',
  'secret',
  'apiKey',
  'api_key',
  'key',
  'token',
  'authorization',
];

function redactValue(value: unknown, depth: number, keys: readonly string[]): unknown {
  if (depth > 4) return '[depth-limit]';
  if (value === null || value === undefined) return value;
  if (typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value.map((item) => redactValue(item, depth + 1, keys));
  }
  const record = value as Record<string, unknown>;
  const result: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(record)) {
    result[key] = keys.includes(key) ? '[redacted]' : redactValue(item, depth + 1, keys);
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
