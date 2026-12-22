import { Ionicons } from '@expo/vector-icons';
import * as ScreenOrientation from 'expo-screen-orientation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';

import { tr } from '../../src/core/i18n';
import {
  checkReleaseSource,
  classifyOrientation,
  runSelfCheck,
  runStorageRoundTrip,
  type SelfCheckResult,
} from '../../src/core/selfCheck';
import { loadJson, removeKey, saveJson } from '../../src/core/storage';
import { useAppStore } from '../../src/core/store';
import { getWebdavConfig } from '../../src/core/sync';
import { WebdavClient } from '../../src/core/sync/webdav';
import { RADIUS } from '../../src/tokens';
import { AppPressable } from '../../src/ui/app-pressable';
import { Card, NavHeader } from '../../src/ui/components';
import { SelfCheckListSkeleton } from '../../src/ui/ContentSkeletons';
import { useAppTheme } from '../../src/ui/theme';
import { useI18n } from '../../src/ui/use-i18n';
import {
  isAllowedYoutubeProbeUrl,
  YOUTUBE_LOGIN_PROBE_URL,
} from '../../src/ui/youtube-login-probe-url';

export default function SelfCheckScreen() {
  const theme = useAppTheme();
  const { t } = useI18n();
  const [results, setResults] = useState<SelfCheckResult[]>([]);
  const [running, setRunning] = useState(false);
  const mountedRef = useRef(true);

  useEffect(
    () => () => {
      mountedRef.current = false;
    },
    []
  );

  const runAll = useCallback(async () => {
    if (running) return;
    setRunning(true);
    const next: SelfCheckResult[] = [];

    // 1. Orientation lock (portrait expected on settings pages)
    {
      const startedAt = Date.now();
      if (Platform.OS === 'web') {
        next.push({
          id: 'orientation',
          label: t('自检.方向锁'),
          status: 'skip',
          detail: t('Web 端不检查方向锁'),
          durationMs: 0,
        });
      } else {
        try {
          const value = await ScreenOrientation.getOrientationAsync();
          const classified = classifyOrientation(value);
          next.push({
            id: 'orientation',
            label: t('自检.方向锁'),
            status: classified.status,
            detail: classified.detail,
            durationMs: Date.now() - startedAt,
          });
        } catch (error) {
          next.push({
            id: 'orientation',
            label: t('自检.方向锁'),
            status: 'fail',
            detail: error instanceof Error ? error.message : String(error),
            durationMs: Date.now() - startedAt,
          });
        }
      }
    }

    // 2. Login probe URL allowlist
    next.push(
      await runSelfCheck('login-probe', t('自检.登录探测白名单'), () => {
        if (!isAllowedYoutubeProbeUrl(YOUTUBE_LOGIN_PROBE_URL)) {
          throw new Error(t('探测地址不在白名单内'));
        }
        if (isAllowedYoutubeProbeUrl('https://example.com/youtube.com')) {
          throw new Error(t('白名单错误放行了外部地址'));
        }
        return t('探测地址与外部地址拦截均正常');
      })
    );

    // 3. Local storage round-trip
    next.push(
      await runSelfCheck('storage', t('自检.本地存储读写'), () =>
        runStorageRoundTrip({
          save: (key, value) => saveJson(key, value),
          load: (key) => loadJson<unknown>(key, null),
          remove: (key) => removeKey(key),
        })
      )
    );

    // 4. WebDAV connectivity
    const webdav = useAppStore.getState().settings.webdav;
    next.push(
      await runSelfCheck(
        'webdav',
        t('自检.WebDAV 连通性'),
        async () => {
          const config = await getWebdavConfig();
          const client = new WebdavClient(config);
          await client.test();
          return t('WebDAV 连接正常');
        },
        webdav.enabled ? undefined : { skipDetail: t('未启用 WebDAV 同步') }
      )
    );

    // 5. Update source reachability
    next.push(
      await runSelfCheck('update-source', t('自检.更新源'), async () => {
        const summary = await checkReleaseSource();
        return tr('更新源可访问（{summary}）', { summary });
      })
    );

    if (!mountedRef.current) return;
    setResults(next);
    setRunning(false);
  }, [running, t]);

  useEffect(() => {
    void runAll();
    // Auto-run once on page open; the button reruns on demand.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const passCount = results.filter((item) => item.status === 'pass').length;
  const failCount = results.filter((item) => item.status === 'fail').length;
  const statusColor = (status: SelfCheckResult['status']) => {
    if (status === 'pass') return '#2E7D32';
    if (status === 'fail') return theme.colors.danger;
    if (status === 'warn') return '#B26A00';
    return theme.colors.textTertiary;
  };
  const statusIcon = (status: SelfCheckResult['status']) => {
    if (status === 'pass') return 'checkmark-circle' as const;
    if (status === 'fail') return 'close-circle' as const;
    if (status === 'warn') return 'alert-circle' as const;
    return 'remove-circle-outline' as const;
  };
  const statusLabel = (status: SelfCheckResult['status']) => {
    if (status === 'pass') return t('通过');
    if (status === 'fail') return t('异常');
    if (status === 'warn') return t('需留意');
    return t('跳过');
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <NavHeader
        title={t('应用自检')}
        subtitle={t('方向锁、登录探测、WebDAV 与更新源')}
      />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 36 }}>
        <Card style={{ padding: 18 }}>
          <Text style={{ color: theme.colors.text, fontSize: 15, fontWeight: '800' }}>
            {t('一键检查当前设备的运行环境与连接配置')}
          </Text>
          {results.length > 0 ? (
            <Text style={{ color: theme.colors.textSecondary, fontSize: 12, marginTop: 6 }}>
              {tr('通过 {pass} 项 · 异常 {fail} 项', {
                pass: passCount,
                fail: failCount,
              })}
            </Text>
          ) : null}
          <AppPressable
            disabled={running}
            onPress={() => void runAll()}
            style={[
              styles.runButton,
              {
                backgroundColor: theme.colors.primary,
                opacity: running ? 0.6 : 1,
              },
            ]}
          >
            <Ionicons name="shield-checkmark-outline" size={16} color={theme.colors.onPrimary} />
            <Text style={[styles.runButtonText, { color: theme.colors.onPrimary }]}>
              {running ? t('正在自检…') : t('开始自检')}
            </Text>
          </AppPressable>
        </Card>

        <View style={{ marginTop: 14, gap: 10 }}>
          {running && results.length === 0 ? (
            <SelfCheckListSkeleton count={5} />
          ) : (
            results.map((item) => (
            <Card key={item.id} style={{ padding: 14 }}>
              <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
                <Ionicons
                  name={statusIcon(item.status)}
                  size={22}
                  color={statusColor(item.status)}
                />
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Text style={{ color: theme.colors.text, fontSize: 14, fontWeight: '800' }}>
                      {item.label}
                    </Text>
                    <Text
                      style={{
                        color: statusColor(item.status),
                        fontSize: 11.5,
                        fontWeight: '700',
                      }}
                    >
                      {statusLabel(item.status)}
                    </Text>
                  </View>
                  <Text
                    style={{
                      color: theme.colors.textSecondary,
                      fontSize: 12,
                      marginTop: 4,
                      lineHeight: 17,
                    }}
                  >
                    {item.detail}
                  </Text>
                  {item.durationMs > 0 ? (
                    <Text style={{ color: theme.colors.textTertiary, fontSize: 10.5, marginTop: 4 }}>
                      {item.durationMs} ms
                    </Text>
                  ) : null}
                </View>
              </View>
            </Card>
          ))
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  runButton: {
    marginTop: 14,
    height: 42,
    borderRadius: RADIUS.control,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  runButtonText: {
    fontSize: 14,
    fontWeight: '800',
  },
});