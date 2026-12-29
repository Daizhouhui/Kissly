import { createManualClock } from '../../foundation/clock';
import { AppError, err, ok } from '../../foundation/result';
import { createLogBuffer, createLogger } from '../../foundation/log';
import { createAutoSync, AUTO_SYNC_INTERVAL_MS, AUTO_SYNC_RETRY_INTERVAL_MS } from '../autoSync';
import { createSyncFacade } from '../facade';
import { createProgressThrottle, PROGRESS_MIN_INTERVAL_MS } from '../progressThrottle';
import { createSyncService } from '../service';
import { SYNC_FILES, type SyncStatus } from '../types';
import { createMemorySyncAdapter } from '../../../../test/support/memorySyncAdapter';
import { createMemoryWebDavTransport } from '../../../../test/support/memoryWebdav';

const flushMicrotasks = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

describe('sync/progressThrottle', () => {
  it('defers uploads by the minimum interval and flushes on demand', async () => {
    const clock = createManualClock(0);
    let syncs = 0;
    const throttle = createProgressThrottle({
      clock,
      isEnabled: () => true,
      syncProgress: async () => {
        syncs += 1;
        return ok(undefined);
      },
    });
    expect(throttle.isDirty()).toBe(false);
    throttle.markDirty();
    expect(throttle.isDirty()).toBe(true);
    expect(syncs).toBe(0);
    clock.advance(PROGRESS_MIN_INTERVAL_MS);
    await flushMicrotasks();
    expect(syncs).toBe(1);
    expect(throttle.isDirty()).toBe(false);

    // Second dirty mark within the interval waits for the remaining gap.
    throttle.markDirty();
    clock.advance(1000);
    expect(syncs).toBe(1);
    throttle.markDirty();
    clock.advance(PROGRESS_MIN_INTERVAL_MS - 1000);
    await flushMicrotasks();
    expect(syncs).toBe(2);
  });

  it('keeps dirty on failure and skips when disabled', async () => {
    const clock = createManualClock(0);
    let enabled = false;
    let fail = false;
    let syncs = 0;
    const throttle = createProgressThrottle({
      clock,
      isEnabled: () => enabled,
      syncProgress: async () => {
        syncs += 1;
        return fail ? err(AppError.network('offline')) : ok(undefined);
      },
    });
    throttle.markDirty();
    expect(await throttle.flush()).toEqual({ ok: true, value: undefined });
    expect(syncs).toBe(0);
    expect(throttle.isDirty()).toBe(true);

    enabled = true;
    fail = true;
    const failed = await throttle.flush();
    expect(failed.ok).toBe(false);
    expect(throttle.isDirty()).toBe(true);

    fail = false;
    expect(await throttle.flush()).toEqual({ ok: true, value: undefined });
    expect(throttle.isDirty()).toBe(false);
    expect(syncs).toBe(2);

    throttle.markDirty();
    throttle.dispose();
    clock.advance(PROGRESS_MIN_INTERVAL_MS * 2);
    await Promise.resolve();
    expect(syncs).toBe(2);
  });

  it('returns the in-flight flush for concurrent callers', async () => {
    const clock = createManualClock(0);
    let resolveSync: (() => void) | undefined;
    let syncs = 0;
    const throttle = createProgressThrottle({
      clock,
      isEnabled: () => true,
      syncProgress: () => {
        syncs += 1;
        return new Promise((resolve) => {
          resolveSync = () => resolve(ok(undefined));
        });
      },
    });
    throttle.markDirty();
    const first = throttle.flush();
    const second = throttle.flush();
    await Promise.resolve();
    expect(syncs).toBe(1);
    resolveSync?.();
    expect(await first).toEqual({ ok: true, value: undefined });
    expect(await second).toEqual({ ok: true, value: undefined });
  });
});

describe('sync/autoSync', () => {
  it('runs at most once per interval and retries sooner after failure', async () => {
    const clock = createManualClock(0);
    let enabled = true;
    let fail = false;
    let calls = 0;
    const auto = createAutoSync({
      clock,
      isEnabled: () => enabled,
      syncNow: async () => {
        calls += 1;
        return fail ? err(AppError.network('offline')) : ok(undefined);
      },
    });
    expect(await auto.maybeAutoSync()).toEqual({ ok: true, value: true });
    expect(calls).toBe(1);
    expect(await auto.maybeAutoSync()).toEqual({ ok: true, value: false });
    clock.advance(AUTO_SYNC_INTERVAL_MS);
    expect(await auto.maybeAutoSync()).toEqual({ ok: true, value: true });
    expect(calls).toBe(2);

    fail = true;
    clock.advance(AUTO_SYNC_INTERVAL_MS);
    const failed = await auto.maybeAutoSync();
    expect(failed.ok).toBe(false);
    expect(calls).toBe(3);
    clock.advance(AUTO_SYNC_RETRY_INTERVAL_MS);
    fail = false;
    expect(await auto.maybeAutoSync()).toEqual({ ok: true, value: true });
    expect(calls).toBe(4);

    enabled = false;
    clock.advance(AUTO_SYNC_INTERVAL_MS * 2);
    expect(await auto.maybeAutoSync()).toEqual({ ok: true, value: false });
    expect(calls).toBe(4);
  });

  it('handles a throwing enabled check', async () => {
    const auto = createAutoSync({
      isEnabled: () => {
        throw new Error('settings unavailable');
      },
      syncNow: async () => ok(undefined),
    });
    expect(await auto.maybeAutoSync()).toEqual({ ok: true, value: false });
  });
});

describe('sync/service', () => {
  it('reports status transitions and dedupes concurrent syncNow calls', async () => {
    const clock = createManualClock(1000);
    const transport = createMemoryWebDavTransport();
    const device = createMemorySyncAdapter({ clock });
    const statuses: SyncStatus[] = [];
    const service = createSyncService({
      transport,
      adapter: device.adapter,
      clock,
      onStatus: (status) => statuses.push(status),
    });
    const [first, second] = await Promise.all([service.syncNow(), service.syncNow()]);
    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    expect(statuses.map((status) => status.state)).toEqual(['syncing', 'ok']);
    expect(statuses[1].message).toContain('Synced 0 subscriptions');
    expect(await service.testConnection()).toEqual({ ok: true, value: undefined });
  });

  it('fails the sync when a collection read or write fails', async () => {
    const clock = createManualClock(1000);
    const transport = createMemoryWebDavTransport();
    const device = createMemorySyncAdapter({ clock });
    const failingTransport = {
      ...transport,
      async get(path: string) {
        if (path === SYNC_FILES.favorites) return err(AppError.network('offline'));
        return transport.get(path);
      },
    };
    const service = createSyncService({
      transport: failingTransport,
      adapter: device.adapter,
      clock,
    });
    const result = await service.syncNow();
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.kind).toBe('network');

    const failingFolder = {
      ...transport,
      async ensureFolder() {
        return err(AppError.auth('bad credentials'));
      },
    };
    const folderService = createSyncService({
      transport: failingFolder,
      adapter: device.adapter,
      clock,
    });
    const folderResult = await folderService.syncNow();
    expect(folderResult.ok).toBe(false);
    if (!folderResult.ok) expect(folderResult.error.kind).toBe('auth');
  });

  it('rejects a corrupt remote collection file instead of overwriting it', async () => {
    const clock = createManualClock(1000);
    const transport = createMemoryWebDavTransport({ [SYNC_FILES.favorites]: '{broken' });
    const device = createMemorySyncAdapter({ clock });
    const service = createSyncService({ transport, adapter: device.adapter, clock });
    const result = await service.syncNow();
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('webdav-json');
    expect(transport.putCalls.some((call) => call.path === SYNC_FILES.favorites)).toBe(false);
  });

  it('re-merges settings on a 412 conflict', async () => {
    const clock = createManualClock(1000);
    const transport = createMemoryWebDavTransport({
      [SYNC_FILES.settings]: {
        version: 2,
        updatedAt: 100,
        stamps: { sourceLang: 100, targetLang: 100, learningLang: 100 },
        settings: { sourceLang: 'auto', targetLang: 'zh-CN', learningLang: 'en' },
      },
    });
    const device = createMemorySyncAdapter({
      clock,
      settings: { sourceLang: 'fr', targetLang: 'zh-CN', learningLang: 'en' },
      stamps: { sourceLang: 200, targetLang: 100, learningLang: 100 },
      updatedAt: 200,
    });
    let injected = false;
    transport.beforePut = (path, self) => {
      if (injected || path !== SYNC_FILES.settings) return;
      injected = true;
      self.writeRaw(path, {
        version: 2,
        updatedAt: 300,
        stamps: { sourceLang: 100, targetLang: 300, learningLang: 100 },
        settings: { sourceLang: 'auto', targetLang: 'ja', learningLang: 'en' },
      });
    };
    const service = createSyncService({ transport, adapter: device.adapter, clock });
    const result = await service.syncNow();
    expect(result.ok).toBe(true);
    expect(device.getSettings().sourceLang).toBe('fr');
    expect(device.getSettings().targetLang).toBe('ja');
    const remote = transport.readJson<{
      stamps: Record<string, number>;
      settings: Record<string, string>;
    }>(SYNC_FILES.settings);
    expect(remote?.settings).toEqual({ sourceLang: 'fr', targetLang: 'ja', learningLang: 'en' });
    expect(remote?.stamps.targetLang).toBe(300);
  });

  it('re-merges subscriptions on a 412 conflict', async () => {
    const clock = createManualClock(1000);
    const transport = createMemoryWebDavTransport({
      [SYNC_FILES.subscriptions]: {
        version: 2,
        updatedAt: 10,
        orderUpdatedAt: 10,
        items: [{ channelId: 'R1', title: 'Remote 1', addedAt: 10, order: 0 }],
        deleted: {},
      },
    });
    const device = createMemorySyncAdapter({
      clock,
      subscriptions: [{ channelId: 'L1', title: 'Local 1', addedAt: 20, order: 0 }],
      subscriptionOrderUpdatedAt: 5,
    });
    let injected = false;
    transport.beforePut = (path, self) => {
      if (injected || path !== SYNC_FILES.subscriptions) return;
      injected = true;
      self.writeRaw(path, {
        version: 2,
        updatedAt: 20,
        orderUpdatedAt: 20,
        items: [
          { channelId: 'R1', title: 'Remote 1', addedAt: 10, order: 0 },
          { channelId: 'R2', title: 'Remote 2', addedAt: 15, order: 1 },
        ],
        deleted: {},
      });
    };
    const service = createSyncService({ transport, adapter: device.adapter, clock });
    const result = await service.syncNow();
    expect(result.ok).toBe(true);
    const remote = transport.readJson<{ items: Array<{ channelId: string }> }>(
      SYNC_FILES.subscriptions,
    );
    expect(remote?.items.map((item) => item.channelId)).toEqual(['L1', 'R1', 'R2']);
    expect(device.getSubscriptions().items.map((item) => item.channelId)).toEqual([
      'L1',
      'R1',
      'R2',
    ]);
  });

  it('applies remote progress to local history and uploads local progress', async () => {
    const clock = createManualClock(5000);
    const transport = createMemoryWebDavTransport({
      [SYNC_FILES.progress]: {
        version: 1,
        updatedAt: 4000,
        items: [
          {
            videoId: 'v1',
            title: 'Remote 1',
            author: 'A',
            resumeAt: 200,
            duration: 1000,
            progress: 0.2,
            lastWatchedAt: 4000,
          },
        ],
        deleted: {},
      },
    });
    const device = createMemorySyncAdapter({ clock });
    await device.repos.history.record(
      {
        videoId: 'v1',
        title: 'Local 1',
        author: 'A',
        progress: 0.5,
        resumeAt: 500,
        duration: 1000,
      },
      3000,
    );
    const service = createSyncService({ transport, adapter: device.adapter, clock });
    const result = await service.syncNow();
    expect(result.ok).toBe(true);
    const history = await device.repos.history.list();
    expect(history.ok && history.value[0]).toMatchObject({
      videoId: 'v1',
      title: 'Local 1',
      resumeAt: 200,
      progress: 0.5,
      lastWatchedAt: 4000,
    });
    const remote = transport.readJson<{ items: Array<{ videoId: string; resumeAt: number }> }>(
      SYNC_FILES.progress,
    );
    expect(remote?.items[0]).toMatchObject({ videoId: 'v1', resumeAt: 200 });
  });

  it('serializes a progress-only flush behind an in-flight full sync', async () => {
    const clock = createManualClock(1000);
    const transport = createMemoryWebDavTransport();
    const device = createMemorySyncAdapter({ clock });
    let active = 0;
    let maxActive = 0;
    const historySnapshot = device.adapter.history.snapshot.bind(device.adapter.history);
    device.adapter.history.snapshot = async () => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      try {
        return await historySnapshot();
      } finally {
        active -= 1;
      }
    };
    const service = createSyncService({ transport, adapter: device.adapter, clock });
    const [full, progress] = await Promise.all([service.syncNow(), service.syncProgressOnly()]);
    expect(full.ok).toBe(true);
    expect(progress.ok).toBe(true);
    expect(maxActive).toBe(1);
  });

  it('still merges settings when a collection channel fails', async () => {
    const clock = createManualClock(1000);
    const transport = createMemoryWebDavTransport();
    const device = createMemorySyncAdapter({ clock });
    const failingTransport = {
      ...transport,
      async get(path: string) {
        if (path === SYNC_FILES.favorites) return err(AppError.network('offline'));
        return transport.get(path);
      },
    };
    const service = createSyncService({
      transport: failingTransport,
      adapter: device.adapter,
      clock,
    });
    const result = await service.syncNow();
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.kind).toBe('network');
    // The settings channel is independent and still runs and uploads its file.
    expect(transport.readJson(SYNC_FILES.settings)).not.toBeNull();
  });

  it('records only the failed categories in error details and keeps the others', async () => {
    const clock = createManualClock(1000);
    const transport = createMemoryWebDavTransport();
    const device = createMemorySyncAdapter({ clock });
    const failingTransport = {
      ...transport,
      async get(path: string) {
        if (path === SYNC_FILES.favorites || path === SYNC_FILES.sentences) {
          return err(AppError.network('offline'));
        }
        return transport.get(path);
      },
    };
    const service = createSyncService({
      transport: failingTransport,
      adapter: device.adapter,
      clock,
    });
    const result = await service.syncNow();
    expect(result.ok).toBe(false);
    if (!result.ok) {
      const failures = (result.error.details?.failures ?? {}) as Record<string, string>;
      expect(Object.keys(failures).sort()).toEqual(['favorites', 'sentences']);
      expect(failures.favorites).toBeTruthy();
      expect(failures.sentences).toBeTruthy();
    }
    // The other channels and the independent settings merge still run and upload.
    expect(transport.readJson(SYNC_FILES.settings)).not.toBeNull();
    const uploadedPaths = transport.putCalls.map((call) => call.path);
    expect(uploadedPaths).toContain(SYNC_FILES.subscriptions);
    expect(uploadedPaths).toContain(SYNC_FILES.vocabulary);
  });

  it('records the settings channel as its own failure while other channels still run', async () => {
    const clock = createManualClock(1000);
    const transport = createMemoryWebDavTransport();
    const device = createMemorySyncAdapter({ clock });
    const failingAdapter = {
      ...device.adapter,
      settings: {
        ...device.adapter.settings,
        async save(_settings: unknown, _stamps: unknown, _updatedAt: number) {
          return err(AppError.storage('settings disk full'));
        },
      },
    };
    const service = createSyncService({ transport, adapter: failingAdapter, clock });
    const result = await service.syncNow();
    expect(result.ok).toBe(false);
    if (!result.ok) {
      const failures = (result.error.details?.failures ?? {}) as Record<string, string>;
      expect(Object.keys(failures)).toEqual(['settings']);
    }
    const uploadedPaths = transport.putCalls.map((call) => call.path);
    expect(uploadedPaths).toContain(SYNC_FILES.favorites);
    expect(uploadedPaths).toContain(SYNC_FILES.subscriptions);
  });

  it('retries a 412 conflict through three rounds before surfacing it', async () => {
    const clock = createManualClock(1000);
    const transport = createMemoryWebDavTransport({
      [SYNC_FILES.settings]: { version: 2, updatedAt: 100, stamps: {}, settings: {} },
    });
    const device = createMemorySyncAdapter({ clock });
    let conflicts = 0;
    transport.beforePut = (path, self) => {
      if (path !== SYNC_FILES.settings) return;
      conflicts += 1;
      if (conflicts < 3) {
        self.writeRaw(path, { version: 2, updatedAt: 300, stamps: {}, settings: {} });
      }
    };
    const service = createSyncService({ transport, adapter: device.adapter, clock });
    const result = await service.syncNow();
    expect(result.ok).toBe(true);
    const settingsPuts = transport.putCalls.filter((call) => call.path === SYNC_FILES.settings);
    expect(settingsPuts.length).toBe(3);
  });

  it('passes the abort signal to the transport and refuses work after dispose', async () => {
    const clock = createManualClock(1000);
    const transport = createMemoryWebDavTransport();
    const device = createMemorySyncAdapter({ clock });
    const service = createSyncService({ transport, adapter: device.adapter, clock });
    const first = await service.syncNow();
    expect(first.ok).toBe(true);
    expect(transport.lastGetSignal).toBeInstanceOf(AbortSignal);

    service.cancel();
    service.dispose();
    const disposed = await service.syncNow();
    expect(disposed.ok).toBe(false);
    if (!disposed.ok) expect(disposed.error.kind).toBe('cancelled');
  });

  it('logs and continues when progress sync fails', async () => {
    const clock = createManualClock(5000);
    const buffer = createLogBuffer(20);
    const logger = createLogger({ buffer, minLevel: 'debug' });
    const transport = createMemoryWebDavTransport();
    const device = createMemorySyncAdapter({ clock });
    const failingProgress = {
      ...transport,
      async get(path: string) {
        if (path === SYNC_FILES.progress) return err(AppError.network('progress offline'));
        return transport.get(path);
      },
    };
    const service = createSyncService({
      transport: failingProgress,
      adapter: device.adapter,
      clock,
      logger,
    });
    const result = await service.syncNow();
    expect(result.ok).toBe(true);
    expect(buffer.entries().some((entry) => entry.message.includes('progress sync failed'))).toBe(
      true,
    );
  });
});

describe('sync/facade', () => {
  it('wires syncNow, progress throttle and auto sync', async () => {
    const clock = createManualClock(0);
    const transport = createMemoryWebDavTransport();
    const device = createMemorySyncAdapter({ clock });
    let enabled = true;
    const facade = createSyncFacade({
      transport,
      adapter: device.adapter,
      clock,
      isEnabled: () => enabled,
    });
    expect((await facade.syncNow()).ok).toBe(true);
    expect((await facade.testConnection()).ok).toBe(true);
    facade.markProgressDirty();
    expect((await facade.flushProgressNow()).ok).toBe(true);
    expect((await facade.maybeAutoSync()).ok).toBe(true);
    enabled = false;
    expect(await facade.maybeAutoSync()).toEqual({ ok: true, value: false });
    facade.dispose();
  });
});
