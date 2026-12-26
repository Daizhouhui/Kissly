import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

import { createLogger, createLogBuffer } from '../../src/core/foundation/log';
import {
  normalizeSettings,
  redactSettingsForExport,
  pickSyncedSettings,
} from '../../src/core/settings';

const root = resolve(__dirname, '../..');

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      if (entry === 'node_modules') continue;
      out.push(...walk(full));
    } else if (/\.(ts|tsx)$/.test(entry) && !entry.endsWith('.test.ts')) {
      out.push(full);
    }
  }
  return out;
}

describe('architecture: secrets stay inside SecureStore', () => {
  const allowedLegacyImporters = new Set(['src/core/secrets.ts']);

  it('only the allowlisted adapters import expo-secure-store', () => {
    const files = [...walk(resolve(root, 'src/core')), ...walk(resolve(root, 'app'))];
    const importers = files
      .filter((file) => readFileSync(file, 'utf8').includes("from 'expo-secure-store'"))
      .map((file) => relative(root, file).replaceAll('\\', '/'))
      .filter((path) => !allowedLegacyImporters.has(path));
    expect(importers).toEqual(['src/core/foundation/secure-store-adapter.ts']);
  });

  it('settings export strips WebDAV passwords', () => {
    const settings = normalizeSettings({
      ...normalizeSettings({}),
      webdav: {
        url: 'https://dav.example',
        username: 'alice',
        password: 'top-secret',
        enabled: true,
      },
    });
    const exported = JSON.stringify(redactSettingsForExport(settings));
    expect(exported).not.toContain('top-secret');
    expect(redactSettingsForExport(settings).webdav.username).toBe('alice');
  });

  it('synced settings payload never includes WebDAV or credentials', () => {
    const settings = normalizeSettings({
      ...normalizeSettings({}),
      webdav: { password: 'top-secret' },
    });
    const payload = JSON.stringify(pickSyncedSettings(settings));
    expect(payload).not.toContain('top-secret');
    expect(payload).not.toContain('webdav');
    expect(payload).not.toContain('password');
  });

  it('logger redacts credential-like fields before buffering', () => {
    const buffer = createLogBuffer(10);
    const logger = createLogger({ buffer, minLevel: 'debug' });
    logger.info('request', {
      apiKey: 'sk-live-secret',
      headers: { Authorization: 'Bearer token' },
    });
    const serialized = JSON.stringify(buffer.entries());
    expect(serialized).not.toContain('sk-live-secret');
    expect(serialized).toContain('[redacted]');
  });
});
