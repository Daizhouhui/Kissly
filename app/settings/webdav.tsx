import { Ionicons } from '@expo/vector-icons';
import {
  ActivityIndicator,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { KOOFIR_WEBDAV_URL } from '../../src/core/defaults';
import { WEBDAV_PROVIDERS, findWebdavProvider } from '../../src/core/webdavProviders';
import { useWebdavForm } from '../../src/hooks/useWebdavForm';
import { toast } from '../../src/ui/app-toast';

import { useAppStore } from '../../src/core/store';
import { relativeTime } from '../../src/core/utils';

import { CONTINUOUS_CORNER, RADIUS } from '../../src/tokens';
import { AppPressable } from '../../src/ui/app-pressable';
import { Card, NavHeader, SectionTitle, SettingSwitch } from '../../src/ui/components';
import { useShowExplainerCopy } from '../../src/ui/explainer-copy';
import { useAppTheme } from '../../src/ui/theme';
import { FormField } from '@/src/ui/settings/FormField';
import { tr } from '../../src/core/i18n';
import { useI18n } from '../../src/ui/use-i18n';

const Pressable = AppPressable;

export default function WebdavSettingsScreen() {
  useI18n();
  const theme = useAppTheme();
  const showExplainer = useShowExplainerCopy();
  const lastSyncAt = useAppStore((state) => state.lastSyncAt);
  const syncState = useAppStore((state) => state.syncState);
  const syncMessage = useAppStore((state) => state.syncMessage);

  const {
    url,
    setUrl,
    username,
    setUsername,
    password,
    setPassword,
    folder,
    setFolder,
    enabled,
    setEnabled,
    testing,
    syncing,
    passwordLoaded,
    profiles,
    selectedProfileId,
    setSelectedProfileId,
    currentSavedProfile,
    activeProvider,
    markEdited,
    persist,
    switchProfile,
    clearSaved,
    test,
    runSync,
  } = useWebdavForm();

  return (
    <View style={{ flex: 1, backgroundColor: 'transparent' }}>
      <NavHeader
        title={tr("WebDAV 同步")}
        subtitle={tr("订阅、收藏与进度跨设备漫游")}
        right={
          <Pressable
            feedback="ripple"
            disabled={!passwordLoaded}
            style={{
              height: 34,
              paddingHorizontal: 10,
              borderRadius: RADIUS.pill,
              alignItems: 'center',
              justifyContent: 'center',
            }}
            onPress={async () => {
              try {
                await persist();
                toast.success(tr("已保存"));
              } catch (error) {
                toast.error(
                  tr("保存失败：{message}", {
          message: error instanceof Error ? error.message : String(error),
        })
                );
              }
            }}
            hitSlop={8}
          >
            <Text
              style={{
                color: theme.colors.primary,
                fontSize: 14,
                fontWeight: '700',
                opacity: passwordLoaded ? 1 : 0.45,
              }}
            >
              {tr("保存")}</Text>
          </Pressable>
        }
      />
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 36 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <SectionTitle title={tr("新建连接")} />
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            gap: 8,
            marginBottom: activeProvider?.note ? 10 : 16,
          }}
        >
          {WEBDAV_PROVIDERS.map((provider) => {
            const selected = activeProvider?.id === provider.id;
            const savedProfiles = profiles.filter(
              (profile) =>
                profile.providerId === provider.id ||
                findWebdavProvider(profile.url)?.id === provider.id
            );
            const currentIndex = savedProfiles.findIndex(
              (profile) => profile.id === selectedProfileId
            );
            const nextSavedProfile = savedProfiles.length
              ? currentIndex >= 0
                ? savedProfiles[(currentIndex + 1) % savedProfiles.length]
                : savedProfiles[savedProfiles.length - 1]
              : undefined;
            return (
              <Pressable
                key={provider.id}
                feedback="ripple"
                accessibilityRole="button"
                accessibilityLabel={
                  savedProfiles.length
                    ? tr("{name}，已保存 {count} 个配置", {
                        name: tr(provider.name),
                        count: savedProfiles.length,
                      })
                    : tr(provider.name)
                }
                onPress={() => {
                  if (nextSavedProfile) {
                    void switchProfile(nextSavedProfile).catch((error) => {
                      toast.error(
                        tr("切换失败：{message}", {
          message: error instanceof Error ? error.message : String(error),
        })
                      );
                    });
                    return;
                  }
                  markEdited();
                  if (activeProvider?.id !== provider.id) {
                    setSelectedProfileId('');
                    setUsername('');
                    setPassword('');
                  }
                  setUrl(provider.url);
                }}
                style={{
                  height: 36,
                  paddingHorizontal: 13,
                  borderRadius: RADIUS.control,
                  ...CONTINUOUS_CORNER,
                  borderWidth: StyleSheet.hairlineWidth,
                  borderColor: selected
                    ? theme.colors.primary
                    : theme.colors.border,
                  backgroundColor: selected
                    ? theme.colors.primarySoft
                    : theme.colors.surface,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 3,
                  }}
                >
                  <Text
                    style={{
                      color: selected
                        ? theme.colors.primary
                        : theme.colors.textSecondary,
                      fontSize: 12.5,
                      fontWeight: selected ? '700' : '600',
                    }}
                  >
                    {tr(provider.name)}
                  </Text>
                  {savedProfiles.length ? (
                    <Ionicons
                      name="checkmark-circle"
                      size={13}
                      color={theme.colors.primary}
                    />
                  ) : null}
                </View>
              </Pressable>
            );
          })}
        </View>
        {activeProvider?.note && showExplainer ? (
          <Text
            style={{
              color: theme.colors.textTertiary,
              fontSize: 11.5,
              lineHeight: 17,
              marginTop: -4,
              marginBottom: 14,
              paddingHorizontal: 4,
            }}
          >
            {tr(activeProvider.note)}
          </Text>
        ) : null}

        <SectionTitle
          title={tr("连接")}
          action={
            currentSavedProfile ? (
              <Pressable
                feedback="ripple"
                accessibilityRole="button"
                hitSlop={8}
                onPress={clearSaved}
                style={{
                  height: 28,
                  paddingHorizontal: 8,
                  borderRadius: RADIUS.pill,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 4,
                  }}
                >
                  <Ionicons
                    name="trash-outline"
                    size={13}
                    color={theme.colors.textTertiary}
                  />
                  <Text
                    style={{
                      color: theme.colors.textTertiary,
                      fontSize: 11.5,
                      fontWeight: '600',
                    }}
                  >
                    {tr("清空保存")}</Text>
                </View>
              </Pressable>
            ) : undefined
          }
        />
        <Card style={{ gap: 14 }}>
          <FormField
            label={tr("服务器地址")}
            value={url}
            onChangeText={(value) => {
              markEdited();
              setUrl(value);
            }}
            placeholder={KOOFIR_WEBDAV_URL}
            autoCapitalize="none"
          />
          <FormField
            label={tr("用户名")}
            value={username}
            onChangeText={(value) => {
              markEdited();
              setUsername(value);
            }}
            placeholder={activeProvider ? tr(activeProvider.usernamePlaceholder) : tr("WebDAV 用户名")}
            autoCapitalize="none"
          />
          <FormField
            label={activeProvider ? tr(activeProvider.passwordLabel) : tr("密码")}
            value={password}
            onChangeText={setPassword}
            placeholder={activeProvider ? tr(activeProvider.passwordPlaceholder) : tr("WebDAV 密码")}
            secureTextEntry
            autoCapitalize="none"
          />
          <FormField
            label={tr("同步文件夹")}
            value={folder}
            onChangeText={(value) => {
              markEdited();
              setFolder(value);
            }}
            placeholder="Kissly"
            autoCapitalize="none"
          />

          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Pressable
              onPress={test}
              disabled={testing || syncing || !passwordLoaded}
              style={{
                flex: 1,
                height: 44,
                borderRadius: RADIUS.control,
                ...CONTINUOUS_CORNER,
                backgroundColor: theme.colors.surfaceAlt,
                alignItems: 'center',
                justifyContent: 'center',
                flexDirection: 'row',
                gap: 6,
                opacity: testing || syncing || !passwordLoaded ? 0.6 : 1,
              }}
            >
              {testing ? (
                <ActivityIndicator size="small" color={theme.colors.primary} />
              ) : (
                <Ionicons name="pulse" size={16} color={theme.colors.primary} />
              )}
              <Text
                numberOfLines={1}
                style={{ color: theme.colors.text, fontSize: 13, fontWeight: '700' }}
              >
                {testing ? tr("正在连接…") : tr("测试连接")}
              </Text>
            </Pressable>

            <Pressable
              tone="onColor"
              onPress={runSync}
              disabled={syncing || testing || !passwordLoaded}
              style={{
                flex: 1.25,
                height: 44,
                borderRadius: RADIUS.control,
                ...CONTINUOUS_CORNER,
                backgroundColor: theme.colors.primary,
                alignItems: 'center',
                justifyContent: 'center',
                flexDirection: 'row',
                gap: 6,
                opacity: syncing || testing || !passwordLoaded ? 0.7 : 1,
              }}
            >
              {syncing ? (
                <ActivityIndicator size="small" color={theme.colors.onPrimary} />
              ) : (
                <Ionicons name="sync" size={16} color={theme.colors.onPrimary} />
              )}
              <Text
                numberOfLines={1}
                style={{ color: theme.colors.onPrimary, fontSize: 13, fontWeight: '700' }}
              >
                {syncing ? tr("正在同步…") : tr("保存并立即同步")}
              </Text>
            </Pressable>
          </View>
        </Card>

        {activeProvider?.helpUrl ? (
          <Pressable
            feedback="ripple"
            onPress={() => Linking.openURL(activeProvider.helpUrl!)}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 5,
              alignSelf: 'flex-start',
               height: 30,
              marginTop: 10,
              paddingHorizontal: 8,
              borderRadius: RADIUS.pill,
            }}
          >
            <Ionicons name="open-outline" size={14} color={theme.colors.textTertiary} />
            <Text style={{ color: theme.colors.textTertiary, fontSize: 11.5 }}>
              {tr(activeProvider.helpLabel)}
            </Text>
          </Pressable>
        ) : null}

        <SectionTitle title={tr("同步状态")} />
        <Card style={{ paddingVertical: 4 }}>
          <View
            style={{
              paddingVertical: 13,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
            }}
          >
            <View style={{ flex: 1 }}>
              <Text style={{ color: theme.colors.text, fontSize: 13, fontWeight: '600' }}>{tr("上次同步")}</Text>
              <Text style={{ color: theme.colors.textTertiary, fontSize: 11.5, marginTop: 3 }}>
                {lastSyncAt ? relativeTime(lastSyncAt) : tr("从未同步")}
                {syncState === 'error' && syncMessage ? ` · ${syncMessage}` : ''}
              </Text>
            </View>
            {syncing || syncState === 'syncing' ? (
              <ActivityIndicator color={theme.colors.primary} />
            ) : syncState === 'error' ? (
              <AppPressable
                onPress={() => {
                  void runSync();
                }}
                feedback="ripple"
                radius={RADIUS.pill}
                accessibilityRole="button"
                accessibilityLabel={tr("重试")}
                style={{
                  paddingHorizontal: 12,
                  height: 30,
                  borderRadius: RADIUS.pill,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: theme.colors.surfaceAlt,
                  borderWidth: StyleSheet.hairlineWidth,
                  borderColor: theme.colors.border,
                }}
              >
                <Text style={{ color: theme.colors.primary, fontSize: 12, fontWeight: '700' }}>
                  {tr("重试")}
                </Text>
              </AppPressable>
            ) : (
              <Ionicons name="checkmark-circle" size={20} color={theme.colors.success} />
            )}
          </View>
        </Card>

        <SectionTitle title={tr("同步行为")} />
        <Card style={{ paddingVertical: 4 }}>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
              paddingVertical: 13,
            }}
          >
            <View style={{ flex: 1 }}>
              <Text style={{ color: theme.colors.text, fontSize: 14, fontWeight: '600' }}>{tr("启用自动同步")}</Text>
              {showExplainer ? (
                <Text style={{ color: theme.colors.textTertiary, fontSize: 11.5, marginTop: 3 }}>
                  {tr("启动 App 时自动合并，10 分钟内不重复请求；手动同步会自动开启")}</Text>
              ) : null}
            </View>
            <SettingSwitch
              value={enabled}
              onValueChange={(value) => {
                markEdited();
                setEnabled(value);
              }}
            />
          </View>
        </Card>

        {showExplainer ? (
          <Text style={{ color: theme.colors.textTertiary, fontSize: 11.5, lineHeight: 18, marginTop: 16, paddingHorizontal: 4 }}>
            {tr("同步订阅、视频收藏、句子收藏、生词本和播放进度。模型、API Key、字幕样式与主题不上传；进度最多每 3 分钟写入一次。密码保存在系统安全存储里。")}</Text>
        ) : null}
      </ScrollView>
    </View>
  );
}

