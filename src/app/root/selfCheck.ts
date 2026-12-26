import type { KeyValueStore, Result } from '@/src/core/foundation';
import type { AppKey } from '@/src/app/i18n/i18nFacade';
import type { Translate } from '@/src/app/format';

export type SelfCheckStatus = 'pass' | 'fail' | 'warn' | 'skip';

export type SelfCheckId = 'orientation' | 'loginProbe' | 'storage' | 'webdav' | 'updateSource';

export type SelfCheckItem = {
  id: SelfCheckId;
  labelKey: AppKey;
  status: SelfCheckStatus;
  detail: string;
  durationMs: number;
};

export type SelfCheckDeps = {
  isWeb: boolean;
  getOrientation: () => Promise<number>;
  kv: KeyValueStore;
  webdavEnabled: boolean;
  testWebdav: () => Promise<Result<void>>;
  checkUpdateSource: () => Promise<Result<string>>;
  isAllowedProbe: (url: string) => boolean;
  probeUrl: string;
  now: () => number;
};

const ORIENTATION_KEYS: Record<number, AppKey> = {
  1: 'orientation.portraitUp',
  2: 'orientation.portraitDown',
  3: 'orientation.landscapeLeft',
  4: 'orientation.landscapeRight',
};

const STORAGE_CHECK_KEY = 'appShell.selfCheck.v1';

function orientationName(value: number, t: Translate): string {
  return t(ORIENTATION_KEYS[value] ?? 'orientation.unknown');
}

export async function runSelfCheck(deps: SelfCheckDeps, t: Translate): Promise<SelfCheckItem[]> {
  const items: SelfCheckItem[] = [];

  const measure = async (
    id: SelfCheckId,
    labelKey: AppKey,
    run: () => Promise<{ status: SelfCheckStatus; detail: string }>,
  ) => {
    const startedAt = deps.now();
    try {
      const result = await run();
      items.push({
        id,
        labelKey,
        status: result.status,
        detail: result.detail,
        durationMs: deps.now() - startedAt,
      });
    } catch (error) {
      items.push({
        id,
        labelKey,
        status: 'fail',
        detail: error instanceof Error ? error.message : String(error),
        durationMs: deps.now() - startedAt,
      });
    }
  };

  await measure('orientation', 'settings.selfCheckOrientation', async () => {
    if (deps.isWeb) {
      return { status: 'skip', detail: t('settings.selfCheckOrientationWeb') };
    }
    const value = await deps.getOrientation();
    const name = orientationName(value, t);
    if (value === 1 || value === 2) {
      return { status: 'pass', detail: t('settings.selfCheckOrientationPass', { name }) };
    }
    if (value === 3 || value === 4) {
      return { status: 'fail', detail: t('settings.selfCheckOrientationFail', { name }) };
    }
    return { status: 'warn', detail: t('settings.selfCheckOrientationWarn', { name }) };
  });

  await measure('loginProbe', 'settings.selfCheckLoginProbe', async () => {
    if (!deps.isAllowedProbe(deps.probeUrl)) {
      return { status: 'fail', detail: t('settings.selfCheckProbeFail') };
    }
    if (deps.isAllowedProbe('https://example.com/not-youtube')) {
      return { status: 'fail', detail: t('settings.selfCheckProbeLeak') };
    }
    return { status: 'pass', detail: t('settings.selfCheckProbeOk') };
  });

  await measure('storage', 'settings.selfCheckStorage', async () => {
    const token = `check-${deps.now()}`;
    try {
      await deps.kv.set(STORAGE_CHECK_KEY, { token });
      const loaded = await deps.kv.get<{ token?: unknown }>(STORAGE_CHECK_KEY);
      if (!loaded || loaded.token !== token) {
        return { status: 'fail', detail: t('settings.selfCheckStorageMismatch') };
      }
      return { status: 'pass', detail: t('settings.selfCheckStorageOk') };
    } finally {
      try {
        await deps.kv.delete(STORAGE_CHECK_KEY);
      } catch {
        // Cleanup failure must not mask the round-trip result.
      }
    }
  });

  await measure('webdav', 'settings.selfCheckWebdav', async () => {
    if (!deps.webdavEnabled) {
      return { status: 'skip', detail: t('settings.selfCheckWebdavSkipped') };
    }
    const result = await deps.testWebdav();
    if (result.ok) return { status: 'pass', detail: t('settings.selfCheckWebdavOk') };
    return { status: 'fail', detail: result.error.message };
  });

  await measure('updateSource', 'settings.selfCheckUpdateSource', async () => {
    const result = await deps.checkUpdateSource();
    if (result.ok) {
      return { status: 'pass', detail: t('settings.selfCheckUpdateOk', { summary: result.value }) };
    }
    const status = result.error.details?.status;
    if (typeof status === 'number') {
      return { status: 'fail', detail: t('settings.selfCheckUpdateFail', { status }) };
    }
    if (result.error.code === 'update-no-tag') {
      return { status: 'fail', detail: t('settings.selfCheckUpdateNoTag') };
    }
    return { status: 'fail', detail: result.error.message };
  });

  return items;
}
