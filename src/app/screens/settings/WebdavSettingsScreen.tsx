import { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useI18n } from '@/src/app/i18n/useI18n';
import {
  http,
  kv,
  logger,
  secrets,
  settingsStore,
  sync,
  useSettings,
  useSyncStatus,
} from '@/src/app/runtime/services';
import { presentError } from '@/src/app/errors/presentError';
import { relativeTime } from '@/src/app/format';
import { openExternalUrl } from '@/src/app/files/openExternal';
import {
  createWebDavTransport,
  createWebdavProfileRepository,
  findMatchingWebdavProfile,
  newWebdavProfileId,
  providerCopy,
  upsertWebdavProfile,
  validateWebdavConfig,
  WEBDAV_PROVIDERS,
  webdavProfileNameFor,
  type WebdavSavedProfile,
} from '@/src/app/facades/syncFacade';
import { SettingsScaffold } from './SettingsScaffold';
import { useTheme } from '@/src/ui/theme/useTheme';
import {
  AppButton,
  Card,
  Chip,
  FormField,
  SettingActionRow,
  SettingSwitchRow,
} from '@/src/ui/components/index';
import { FONT_WEIGHT, SPACING, TYPE_SCALE } from '@/src/core/foundation/tokens';
import type { AppError } from '@/src/core/foundation/result';
import { toast } from '@/src/ui/toast/toast';

const profileRepository = createWebdavProfileRepository({
  kv,
  logger: logger.child('webdav-profiles'),
});

/** 档案行描述只展示协议+域名，完整 URL 在编辑表单中可见，避免长链接折行撑高行高。 */
function webdavHost(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

type TestState =
  | { status: 'idle' }
  | { status: 'testing' }
  | { status: 'success' }
  | { status: 'failed'; message: string };

type ErrorField = 'url' | 'username' | 'password';

export default function WebdavSettingsScreen() {
  const { t, lang } = useI18n();
  const theme = useTheme();
  const settings = useSettings((value) => value);
  const syncStatus = useSyncStatus();
  const [url, setUrl] = useState(settings.webdav.url);
  const [username, setUsername] = useState(settings.webdav.username);
  const [password, setPassword] = useState('');
  const [folder, setFolder] = useState(settings.webdav.folder);
  const [providerId, setProviderId] = useState('');
  const [hasSavedPassword, setHasSavedPassword] = useState(false);
  const [profiles, setProfiles] = useState<WebdavSavedProfile[]>([]);
  const [testState, setTestState] = useState<TestState>({ status: 'idle' });
  const [saving, setSaving] = useState(false);
  const [errorText, setErrorText] = useState('');
  const [errorField, setErrorField] = useState<ErrorField | null>(null);

  const loadProfiles = useCallback(async () => {
    const loaded = await profileRepository.load();
    if (loaded.ok) setProfiles(loaded.value);
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadProfiles();
      void secrets.getSecret('webdavPassword').then((saved) => {
        setHasSavedPassword(Boolean(saved || settings.webdav.password));
      });
    }, [loadProfiles, settings.webdav.password]),
  );

  useEffect(() => {
    setUrl(settings.webdav.url);
    setUsername(settings.webdav.username);
    setFolder(settings.webdav.folder);
  }, [settings.webdav.url, settings.webdav.username, settings.webdav.folder]);

  const provider = WEBDAV_PROVIDERS.find((item) => item.id === providerId);

  const clearFieldError = () => {
    setErrorText('');
    setErrorField(null);
  };

  const selectProvider = (id: string) => {
    const next = WEBDAV_PROVIDERS.find((item) => item.id === id);
    if (!next) return;
    setProviderId(next.id);
    setUrl(next.url);
    setTestState({ status: 'idle' });
    clearFieldError();
  };

  const selectProfile = (profile: WebdavSavedProfile) => {
    setUrl(profile.url);
    setUsername(profile.username);
    setFolder(profile.folder);
    setProviderId(profile.providerId);
    setTestState({ status: 'idle' });
    clearFieldError();
  };

  const fieldForInvalid = (err: AppError): ErrorField => {
    if (err.kind === 'parse' || err.code === 'webdav-url') return 'url';
    if (!username.trim()) return 'username';
    return 'password';
  };

  const effectivePassword = async (): Promise<string> => {
    if (password) return password;
    return secrets.getSecret('webdavPassword');
  };

  const testConnection = async () => {
    clearFieldError();
    const resolvedPassword = await effectivePassword();
    const invalid = validateWebdavConfig({ url, username, password: resolvedPassword });
    if (invalid) {
      const message = presentError(invalid, t).message;
      setErrorText(message);
      setErrorField(fieldForInvalid(invalid));
      setTestState({ status: 'failed', message });
      return;
    }
    setTestState({ status: 'testing' });
    const transport = createWebDavTransport({
      url,
      username,
      password: resolvedPassword,
      folder,
      http,
      logger: logger.child('webdav-test'),
    });
    const result = await transport.test();
    if (result.ok) {
      setTestState({ status: 'success' });
    } else {
      const message = presentError(result.error, t).message;
      setTestState({ status: 'failed', message });
    }
  };

  const saveAndSync = async () => {
    clearFieldError();
    const resolvedPassword = await effectivePassword();
    const invalid = validateWebdavConfig({ url, username, password: resolvedPassword });
    if (invalid) {
      const message = presentError(invalid, t).message;
      setErrorText(message);
      setErrorField(fieldForInvalid(invalid));
      return;
    }
    setSaving(true);
    try {
      if (password) await secrets.setSecret('webdavPassword', password);
      const patched = await settingsStore.patch({
        webdav: {
          url: url.trim(),
          username: username.trim(),
          password: '',
          folder: folder.trim() || 'Kissly',
          enabled: true,
        },
      });
      if (!patched.ok) {
        toast.error(
          t('settings.webdavSaveFailed', { message: presentError(patched.error, t).message }),
        );
        return;
      }
      const existing = findMatchingWebdavProfile(profiles, { url, username, folder });
      const profile: WebdavSavedProfile = {
        id: existing?.id ?? newWebdavProfileId(),
        name: existing?.name ?? webdavProfileNameFor(url),
        providerId: providerId || existing?.providerId || '',
        url: url.trim(),
        username: username.trim(),
        folder: folder.trim() || 'Kissly',
        updatedAt: Date.now(),
      };
      const savedProfiles = await profileRepository.save(upsertWebdavProfile(profiles, profile));
      if (savedProfiles.ok) await loadProfiles();
      setPassword('');
      setHasSavedPassword(true);
      toast.success(t('settings.webdavSaved'));
      const synced = await sync.syncNow();
      if (synced.ok) toast.success(t('settings.syncSuccess'));
      else
        toast.error(t('settings.syncFailed', { message: presentError(synced.error, t).message }));
    } finally {
      setSaving(false);
    }
  };

  const toggleAutoSync = async (value: boolean) => {
    const result = await settingsStore.patch({ webdav: { ...settings.webdav, enabled: value } });
    if (!result.ok) {
      toast.error(
        t('settings.webdavSaveFailed', { message: presentError(result.error, t).message }),
      );
    }
  };

  return (
    <SettingsScaffold title={t('settings.webdavTitle')} subtitle={t('settings.webdavSubtitle')}>
      <Text
        accessibilityRole="header"
        style={[styles.groupTitle, { color: theme.colors.textSecondary }]}
      >
        {t('settings.connection')}
      </Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.providerRow}
      >
        {WEBDAV_PROVIDERS.map((item) => (
          <Chip
            key={item.id}
            label={item.name}
            selected={providerId === item.id}
            accessibilityLabel={t('a11y.webdavProvider', { name: item.name })}
            onPress={() => selectProvider(item.id)}
          />
        ))}
      </ScrollView>
      {provider ? (
        <View style={styles.providerHelp}>
          {provider.note ? (
            <Text style={[styles.helpText, { color: theme.colors.textSecondary }]}>
              {providerCopy(provider.note, lang)}
            </Text>
          ) : null}
          <AppButton
            label={providerCopy(provider.helpLabel, lang)}
            tone="ghost"
            compact
            onPress={() => void openExternalUrl(provider.helpUrl)}
            accessibilityLabel={t('a11y.openProviderHelp')}
          />
        </View>
      ) : null}

      {profiles.length > 0 ? (
        <Card style={styles.profilesCard}>
          <Text style={[styles.cardTitle, { color: theme.colors.textSecondary }]}>
            {t('settings.webdavSavedProfiles')}
          </Text>
          {profiles.map((item, index) => (
            <SettingActionRow
              key={item.id}
              label={item.name}
              description={`${webdavHost(item.url)} · ${item.username}`}
              descNumberOfLines={2}
              accessibilityLabel={[
                item.name,
                `${webdavHost(item.url)} · ${item.username}`,
                item.url,
              ]
                .filter(Boolean)
                .join('，')}
              onPress={() => selectProfile(item)}
              last={index === profiles.length - 1}
            />
          ))}
        </Card>
      ) : null}

      <Card style={styles.formCard}>
        <FormField
          label={t('settings.serverUrl')}
          value={url}
          onChangeText={(value) => {
            setUrl(value);
            clearFieldError();
          }}
          placeholder="https://"
          autoCapitalize="none"
          autoCorrect={false}
          accessibilityLabel={t('a11y.webdavUrl')}
          error={errorField === 'url' ? errorText || undefined : undefined}
        />
        <FormField
          label={t('settings.username')}
          value={username}
          onChangeText={(value) => {
            setUsername(value);
            clearFieldError();
          }}
          placeholder={
            provider ? providerCopy(provider.userPlaceholder, lang) : t('settings.username')
          }
          autoCapitalize="none"
          autoCorrect={false}
          accessibilityLabel={t('a11y.webdavUsername')}
          error={errorField === 'username' ? errorText || undefined : undefined}
        />
        <FormField
          label={t('settings.password')}
          value={password}
          onChangeText={(value) => {
            setPassword(value);
            clearFieldError();
          }}
          placeholder={
            hasSavedPassword
              ? t('settings.passwordSaved')
              : provider
                ? providerCopy(provider.passwordPlaceholder, lang)
                : t('settings.passwordPlaceholder')
          }
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
          accessibilityLabel={t('a11y.webdavPassword')}
          error={errorField === 'password' ? errorText || undefined : undefined}
        />
        <FormField
          label={t('settings.folder')}
          value={folder}
          onChangeText={setFolder}
          placeholder="Kissly"
          autoCapitalize="none"
          autoCorrect={false}
          accessibilityLabel={t('a11y.webdavFolder')}
        />
        <View style={styles.formActions}>
          <AppButton
            label={
              testState.status === 'testing'
                ? t('settings.testingConnection')
                : t('settings.testConnection')
            }
            tone="secondary"
            busy={testState.status === 'testing'}
            onPress={() => void testConnection()}
            accessibilityLabel={t('a11y.testConnection')}
            style={styles.flex}
          />
          <AppButton
            label={saving ? t('settings.syncing') : t('settings.saveAndSync')}
            busy={saving}
            onPress={() => void saveAndSync()}
            accessibilityLabel={t('a11y.saveWebdav')}
            style={styles.flex}
          />
        </View>
        {testState.status === 'success' ? (
          <Text style={[styles.successText, { color: theme.colors.success }]}>
            {t('settings.testConnectionSuccess')}
          </Text>
        ) : null}
        {testState.status === 'failed' ? (
          <Text style={[styles.helperText, { color: theme.colors.danger }]}>
            {t('settings.testConnectionFailed', { message: testState.message })}
          </Text>
        ) : null}
      </Card>

      <Card style={styles.profilesCard}>
        <SettingSwitchRow
          label={t('settings.autoSync')}
          description={t('settings.autoSyncDesc')}
          value={settings.webdav.enabled}
          onValueChange={(value) => void toggleAutoSync(value)}
          last
        />
      </Card>

      <Card style={styles.statusCard}>
        <Text style={[styles.cardTitle, { color: theme.colors.textSecondary }]}>
          {t('settings.syncStatus')}
        </Text>
        <Text style={[styles.statusLine, { color: theme.colors.text }]}>
          {t('settings.lastSync')}：
          {syncStatus.lastSyncAt
            ? relativeTime(syncStatus.lastSyncAt, t)
            : t('settings.neverSynced')}
        </Text>
        {syncStatus.state === 'error' ? (
          <Text style={[styles.helperText, { color: theme.colors.danger }]}>
            {t('settings.syncFailed', { message: syncStatus.message ?? t('common.unknownError') })}
          </Text>
        ) : null}
      </Card>

      <Text style={[styles.explainer, { color: theme.colors.textSecondary }]}>
        {t('settings.webdavExplainer')}
      </Text>
    </SettingsScaffold>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  groupTitle: {
    ...TYPE_SCALE.rowDescription,
    fontWeight: FONT_WEIGHT.semibold,
    letterSpacing: 0.2,
    marginTop: 18,
    marginBottom: SPACING.xs,
    paddingHorizontal: SPACING.xxs,
  },
  providerRow: { gap: SPACING.xs, paddingBottom: SPACING.xxs },
  providerHelp: { gap: SPACING.xxs, paddingBottom: SPACING.xxs },
  helpText: { ...TYPE_SCALE.fieldHelper, paddingHorizontal: SPACING.xxs },
  profilesCard: { paddingVertical: SPACING.xxs, marginBottom: SPACING.xs },
  cardTitle: {
    ...TYPE_SCALE.rowDescription,
    fontWeight: FONT_WEIGHT.semibold,
    paddingHorizontal: SPACING.xxs,
    paddingVertical: SPACING.xxs,
  },
  formCard: { gap: SPACING.sm, marginBottom: SPACING.xs, paddingVertical: SPACING.sm },
  formActions: { flexDirection: 'row', gap: SPACING.xs, marginTop: SPACING.xs },
  helperText: { ...TYPE_SCALE.fieldHelper, marginTop: SPACING.xxs },
  successText: {
    ...TYPE_SCALE.fieldHelper,
    fontWeight: FONT_WEIGHT.bold,
    marginTop: SPACING.xxs,
  },
  statusCard: { paddingVertical: SPACING.sm, marginBottom: SPACING.xs },
  statusLine: { ...TYPE_SCALE.rowDescription, fontWeight: FONT_WEIGHT.semibold },
  explainer: { ...TYPE_SCALE.fieldHelper, paddingHorizontal: SPACING.xxs, paddingTop: SPACING.xxs },
});
