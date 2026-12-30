import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { useFocusEffect } from 'expo-router';
import { err, ok, toAppError, type Result } from '@/src/core/foundation';
import { FONT_SIZE, FONT_WEIGHT, TYPE_SCALE } from '@/src/core/foundation/tokens';
import { useI18n } from '@/src/app/i18n/useI18n';
import {
  clearAllCache,
  clearCacheCategory,
  getCacheStats,
  type CacheCategoryStats,
} from '@/src/app/runtime/services';
import { useAsyncResource } from '@/src/app/hooks/useAsyncResource';
import { formatBytes } from '@/src/app/format';
import type { AppKey } from '@/src/app/i18n/i18nFacade';
import { toast } from '@/src/ui/toast/toast';
import { useTheme } from '@/src/ui/theme/useTheme';
import {
  AppButton,
  Card,
  ConfirmDialog,
  ErrorState,
  LoadingState,
  SettingActionRow,
} from '@/src/ui/components/index';
import { SettingsScaffold } from './SettingsScaffold';

type CacheStats = {
  totalBytes: number;
  cachedCueLines: number;
  estimatedSavedCalls: number;
  categories: CacheCategoryStats[];
};

type PendingClear = { kind: 'all' } | { kind: 'category'; category: CacheCategoryStats } | null;

export default function CacheSettingsScreen() {
  const { t } = useI18n();
  const theme = useTheme();
  const [pending, setPending] = useState<PendingClear>(null);
  const [busy, setBusy] = useState(false);
  const [clearingImage, setClearingImage] = useState(false);

  const resource = useAsyncResource(async (): Promise<Result<CacheStats>> => {
    try {
      return ok(await getCacheStats());
    } catch (error) {
      return err(toAppError(error));
    }
  }, []);
  const reload = resource.reload;
  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload]),
  );

  const confirmClear = async () => {
    if (!pending) return;
    setBusy(true);
    try {
      if (pending.kind === 'all') {
        await clearAllCache();
        toast.success(t('settings.cacheClearedAll'));
      } else {
        await clearCacheCategory(pending.category.id);
        toast.success(
          t('settings.cacheClearedOne', { label: t(pending.category.labelKey as AppKey) }),
        );
      }
      setPending(null);
      reload();
    } catch (error) {
      toast.error(
        t('settings.cacheClearFailed', {
          message: error instanceof Error ? error.message : String(error),
        }),
      );
    } finally {
      setBusy(false);
    }
  };

  const clearImageCache = async () => {
    setClearingImage(true);
    try {
      await Image.clearMemoryCache();
      await Image.clearDiskCache();
      toast.success(t('settings.cacheImageCleared'));
    } catch (error) {
      toast.error(
        t('settings.cacheClearFailed', {
          message: error instanceof Error ? error.message : String(error),
        }),
      );
    } finally {
      setClearingImage(false);
    }
  };

  const body = () => {
    if (resource.state.status === 'loading') return <LoadingState />;
    if (resource.state.status === 'error') {
      return <ErrorState error={resource.state.error} onRetry={resource.reload} />;
    }
    const stats = resource.state.value;
    return (
      <>
        <Card style={styles.totalCard}>
          <Text style={[styles.totalLabel, { color: theme.colors.textSecondary }]}>
            {t('settings.cacheTotal')}
          </Text>
          <Text style={[styles.totalValue, { color: theme.colors.text }]}>
            {formatBytes(stats.totalBytes)}
          </Text>
          <Text style={[styles.totalHint, { color: theme.colors.textTertiary }]}>
            {t('settings.cacheCueUsage', {
              lines: stats.cachedCueLines,
              calls: stats.estimatedSavedCalls,
            })}
          </Text>
          <Text style={[styles.totalHint, { color: theme.colors.textTertiary }]}>
            {t('settings.cacheNotCounted')}
          </Text>
          <AppButton
            label={t('settings.cacheClearAll')}
            tone="danger"
            compact
            onPress={() => setPending({ kind: 'all' })}
            accessibilityLabel={t('a11y.clearCacheAll')}
            style={styles.clearAllButton}
          />
        </Card>

        <Card style={styles.card}>
          <SettingActionRow
            label={t('settings.cacheImageTitle')}
            description={t('settings.cacheImageSubtitle')}
            busy={clearingImage}
            onPress={() => void clearImageCache()}
            last
          />
        </Card>

        <Card style={styles.card}>
          {stats.categories.map((category, index) => {
            const label = t(category.labelKey as AppKey);
            const last = index === stats.categories.length - 1;
            return (
              <View
                key={category.id}
                style={[
                  styles.categoryRow,
                  !last && {
                    borderBottomWidth: StyleSheet.hairlineWidth,
                    borderBottomColor: theme.colors.divider,
                  },
                ]}
              >
                <View style={styles.flex}>
                  <Text style={[styles.categoryLabel, { color: theme.colors.text }]}>{label}</Text>
                  <Text style={[styles.categoryMeta, { color: theme.colors.textTertiary }]}>
                    {t('settings.cacheItems', { count: category.keys })} ·{' '}
                    {formatBytes(category.bytes)}
                  </Text>
                </View>
                <AppButton
                  label={
                    category.keys > 0 ? t('settings.cacheClear') : t('settings.cacheEmptyCategory')
                  }
                  tone="secondary"
                  compact
                  disabled={category.keys === 0}
                  onPress={() => setPending({ kind: 'category', category })}
                  accessibilityLabel={t('a11y.clearCacheCategory', { label })}
                />
              </View>
            );
          })}
        </Card>
      </>
    );
  };

  return (
    <SettingsScaffold title={t('settings.cacheTitle')} subtitle={t('settings.cacheSubtitle')}>
      {body()}
      <ConfirmDialog
        visible={pending !== null}
        title={
          pending?.kind === 'all'
            ? t('settings.cacheClearAllTitle')
            : t('settings.cacheClearOneTitle', {
                label: pending?.kind === 'category' ? t(pending.category.labelKey as AppKey) : '',
              })
        }
        message={
          pending?.kind === 'all'
            ? t('settings.cacheClearAllBody')
            : t('settings.cacheClearOneBody')
        }
        confirmLabel={
          pending?.kind === 'all' ? t('settings.cacheClearAllConfirm') : t('settings.cacheClear')
        }
        cancelLabel={t('settings.cacheCancel')}
        destructive
        busy={busy}
        onConfirm={() => void confirmClear()}
        onCancel={() => setPending(null)}
      />
    </SettingsScaffold>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  totalCard: { gap: 4, marginBottom: 10 },
  totalLabel: { ...TYPE_SCALE.fieldLabel },
  totalValue: {
    fontSize: FONT_SIZE.hero,
    fontWeight: FONT_WEIGHT.heavy,
    fontVariant: ['tabular-nums'],
    letterSpacing: -0.4,
  },
  totalHint: { fontSize: FONT_SIZE.small, lineHeight: 17 },
  clearAllButton: { alignSelf: 'flex-start', marginTop: 8 },
  card: { paddingVertical: 2, marginBottom: 10 },
  categoryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    minHeight: 58,
  },
  categoryLabel: { fontSize: 14.5, fontWeight: FONT_WEIGHT.bold },
  categoryMeta: { fontSize: FONT_SIZE.small, marginTop: 2, fontVariant: ['tabular-nums'] },
});
