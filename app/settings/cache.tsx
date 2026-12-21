import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import {
  clearAllCacheCategories,
  clearCacheCategory,
  formatBytes,
  getCacheStats,
  type CacheCategoryStats,
} from '../../src/core/cacheStats';
import { RADIUS } from '../../src/tokens';
import { appAlert as Alert } from '../../src/ui/app-alert';
import { toast } from '../../src/ui/app-toast';
import { AppPressable } from '../../src/ui/app-pressable';
import { Card, NavHeader } from '../../src/ui/components';
import { useAppTheme } from '../../src/ui/theme';
import { useI18n } from '../../src/ui/use-i18n';

const Pressable = AppPressable;

export default function CacheSettingsScreen() {
  const theme = useAppTheme();
  const { t } = useI18n();
  const categoryLabel = (category: CacheCategoryStats) => t(`cache.cat.${category.id}`, category.label);
  const [stats, setStats] = useState<{
    totalBytes: number;
    cachedCueLines: number;
    estimatedSavedCalls: number;
    categories: CacheCategoryStats[];
  }>({
    totalBytes: 0,
    cachedCueLines: 0,
    estimatedSavedCalls: 0,
    categories: [],
  });
  const [loading, setLoading] = useState(true);
  const [imageClearing, setImageClearing] = useState(false);

  const clearImageCaches = useCallback(async () => {
    try {
      await Image.clearMemoryCache();
    } catch {
      // 某些平台不提供内存缓存清理，继续清理磁盘缓存。
    }
    try {
      await Image.clearDiskCache();
    } catch {
      // 清理失败时由调用方提示，避免中断整个清理流程。
    }
  }, []);

  const refresh = useCallback(async () => {
    const next = await getCacheStats();
    setStats(next);
    setLoading(false);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const clearOne = (category: CacheCategoryStats) => {
    if (category.keys === 0) {
      toast.info(t('cache.emptyCategory'));
      return;
    }
    Alert.alert(
      t('cache.clearOneTitle').replace('{label}', categoryLabel(category)),
      t('cache.clearOneBody'),
      [
        { text: t('cache.cancel'), style: 'cancel' },
        {
          text: t('cache.clear'),
          style: 'destructive',
          onPress: async () => {
            await clearCacheCategory(category.id);
            await refresh();
            toast.success(t('cache.clearedOne').replace('{label}', categoryLabel(category)));
          },
        },
      ]
    );
  };

  const clearImageCacheOnly = () => {
    Alert.alert(
      t('cache.imageClearTitle'),
      t('cache.imageClearBody'),
      [
        { text: t('cache.cancel'), style: 'cancel' },
        {
          text: t('cache.clear'),
          style: 'destructive',
          onPress: async () => {
            setImageClearing(true);
            await clearImageCaches();
            setImageClearing(false);
            toast.success(t('cache.imageCleared'));
          },
        },
      ]
    );
  };

  const clearAll = () => {
    Alert.alert(
      t('cache.clearAllTitle'),
      t('cache.clearAllBody'),
      [
        { text: t('cache.cancel'), style: 'cancel' },
        {
          text: t('cache.clearAllConfirm'),
          style: 'destructive',
          onPress: async () => {
            setImageClearing(true);
            await Promise.all([clearAllCacheCategories(), clearImageCaches()]);
            setImageClearing(false);
            await refresh();
            toast.success(t('cache.clearedAll'));
          },
        },
      ]
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <NavHeader title={t('cache.title')} subtitle={t('cache.subtitle')} />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 60 }}>
        <Card style={{ padding: 18, alignItems: 'center' }}>
          <Text style={{ color: theme.colors.textSecondary, fontSize: 12 }}>{t('cache.total')}</Text>
          <Text style={{ color: theme.colors.text, fontSize: 30, fontWeight: '900', marginTop: 4 }}>
            {loading ? '…' : formatBytes(stats.totalBytes)}
          </Text>
          <Text style={{ color: theme.colors.textTertiary, fontSize: 11.5, marginTop: 4 }}>
            {loading
              ? '…'
              : `${t('cache.cueUsage')
                  .replace('{lines}', String(stats.cachedCueLines))
                  .replace('{calls}', String(stats.estimatedSavedCalls))} · ${t('cache.notCounted')}`}
          </Text>
          <Pressable
            onPress={clearAll}
            style={[styles.clearAllBtn, { borderColor: theme.colors.danger }]}
          >
            <Ionicons name="trash-outline" size={16} color={theme.colors.danger} />
            <Text style={{ color: theme.colors.danger, fontSize: 13.5, fontWeight: '800' }}>{t('cache.clearAll')}</Text>
          </Pressable>
        </Card>

        <View style={{ marginTop: 16, gap: 10 }}>
          <Card style={{ padding: 14 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={[styles.iconBox, { backgroundColor: theme.colors.primarySoft }]}>
                <Ionicons name="images-outline" size={19} color={theme.colors.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ color: theme.colors.text, fontSize: 15, fontWeight: '800' }}>
                  {t('cache.imageTitle')}
                </Text>
                <Text style={{ color: theme.colors.textSecondary, fontSize: 12, marginTop: 2, lineHeight: 16 }}>
                  {t('cache.imageSubtitle')}
                </Text>
              </View>
              <Pressable
                onPress={clearImageCacheOnly}
                disabled={imageClearing}
                style={[
                  styles.clearBtn,
                  { borderColor: theme.colors.border, opacity: imageClearing ? 0.45 : 1 },
                ]}
              >
                <Text style={{ color: theme.colors.text, fontSize: 12.5, fontWeight: '700' }}>
                  {imageClearing ? '…' : t('cache.clear')}
                </Text>
              </Pressable>
            </View>
          </Card>
          {stats.categories.map((category) => (
            <Card key={category.id} style={{ padding: 14 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <View style={[styles.iconBox, { backgroundColor: theme.colors.primarySoft }]}>
                  <Ionicons name="layers-outline" size={19} color={theme.colors.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: theme.colors.text, fontSize: 15, fontWeight: '800' }}>
                    {categoryLabel(category)}
                  </Text>
                  <Text style={{ color: theme.colors.textSecondary, fontSize: 12, marginTop: 2 }}>
                    {t('cache.items').replace('{count}', String(category.keys))} · {formatBytes(category.bytes)}
                  </Text>
                </View>
                <Pressable
                  onPress={() => clearOne(category)}
                  style={[
                    styles.clearBtn,
                    {
                      borderColor: theme.colors.border,
                      opacity: category.keys === 0 ? 0.45 : 1,
                    },
                  ]}
                >
                  <Text style={{ color: theme.colors.text, fontSize: 12.5, fontWeight: '700' }}>{t('cache.clear')}</Text>
                </Pressable>
              </View>
            </Card>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  clearAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 14,
    height: 38,
    paddingHorizontal: 16,
    borderRadius: RADIUS.control,
    borderWidth: StyleSheet.hairlineWidth,
  },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: RADIUS.control,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clearBtn: {
    height: 32,
    paddingHorizontal: 14,
    borderRadius: RADIUS.pill,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
