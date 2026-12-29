import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useI18n } from '@/src/app/i18n/useI18n';
import {
  http,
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
import { kv } from '@/src/app/runtime/services';
import { toast } from '@/src/ui/toast/toast';
import { useTheme } from '@/src/ui/theme/useTheme';
import { AppButton, Card, Chip, SettingSwitchRow } from '@/src/ui/components/index';
import { SettingsScaffold } from './SettingsScaffold';

const profileRepository = createWebdavProfileRepository({
  kv,
  logger: logger.child('webdav-profiles'),
});

type TestState =
  | { status: 'idle' }
  | { status: 'testing' }
  | { status: 'success' }
  | { status: 'failed'; message: string };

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

  const selectProvider = (id: string) => {
    const next = WEBDAV_PROVIDERS.find((item) => item.id === id);
    if (!next) return;
    setProviderId(next.id);
    setUrl(next.url);
    setTestState({ status: 'idle' });
    setErrorText('');
  };

  const selectProfile = (profile: WebdavSavedProfile) => {
    setUrl(profile.url);
    setUsername(profile.username);
    setFolder(profile.folder);
    setProviderId(profile.providerId);
    setTestState({ status: 'idle' });
    setErrorText('');
  };

  const effectivePassword = async (): Promise<string> => {
    if (password) return password;
    return secrets.getSecret('webdavPassword');
  };

  const testConnection = async () => {
    setErrorText('');
    const resolvedPassword = await effectivePassword();
    const invalid = validateWebdavConfig({ url, username, password: resolvedPassword });
    if (invalid) {
      setErrorText(presentError(invalid, t).message);
      setTestState({ status: 'failed', message: presentError(invalid, t).message });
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
    setErrorText('');
    const resolvedPassword = await effectivePassword();
    const invalid = validateWebdavConfig({ url, username, password: resolvedPassword });
    if (invalid) {
      setErrorText(presentError(invalid, t).message);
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

  const inputStyle = [
    styles.input,
    {
      color: theme.colors.text,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surface,
    },
  ];

  return (
    <SettingsScaffold title={t('settings.webdavTitle')} subtitle={t('settings.webdavSubtitle')}>
      <Text style={[styles.groupTitle, { color: theme.colors.textSecondary }]}>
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
        <Card style={styles.card}>
          <Text style={[styles.cardTitle, { color: theme.colors.textSecondary }]}>
            {t('settings.webdavSavedProfiles')}
          </Text>
          {profiles.map((item) => (
            <Pressable
              key={item.id}
              onPress={() => selectProfile(item)}
              accessibilityRole="button"
              accessibilityLabel={t('a11y.webdavProfile', { name: item.name })}
              style={({ pressed }) => [
                styles.profileRow,
                { borderBottomColor: theme.colors.divider, opacity: pressed ? 0.7 : 1 },
              ]}
            >
              <View style={styles.flex}>
                <Text style={[styles.profileName, { color: theme.colors.text }]}>{item.name}</Text>
                <Text
                  numberOfLines={1}
                  style={[styles.profileUrl, { color: theme.colors.textTertiary }]}
                >
                  {item.url} · {item.username}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={theme.colors.textTertiary} />
            </Pressable>
          ))}
        </Card>
      ) : null}

      <Card style={styles.formCard}>
        <Text style={[styles.fieldLabel, { color: theme.colors.textSecondary }]}>
          {t('settings.serverUrl')}
        </Text>
        <TextInput
          value={url}
          onChangeText={setUrl}
          placeholder="https://"
          placeholderTextColor={theme.colors.textTertiary}
          keyboardAppearance={theme.dark ? 'dark' : 'light'}
          autoCapitalize="none"
          autoCorrect={false}
          accessibilityLabel={t('a11y.webdavUrl')}
          style={inputStyle}
        />
        <Text style={[styles.fieldLabel, { color: theme.colors.textSecondary }]}>
          {t('settings.username')}
        </Text>
        <TextInput
          value={username}
          onChangeText={setUsername}
          placeholder={
            provider ? providerCopy(provider.userPlaceholder, lang) : t('settings.username')
          }
          placeholderTextColor={theme.colors.textTertiary}
          keyboardAppearance={theme.dark ? 'dark' : 'light'}
          autoCapitalize="none"
          autoCorrect={false}
          accessibilityLabel={t('a11y.webdavUsername')}
          style={inputStyle}
        />
        <Text style={[styles.fieldLabel, { color: theme.colors.textSecondary }]}>
          {t('settings.password')}
        </Text>
        <TextInput
          value={password}
          onChangeText={setPassword}
          placeholder={
            hasSavedPassword
              ? t('settings.passwordSaved')
              : provider
                ? providerCopy(provider.passwordPlaceholder, lang)
                : t('settings.passwordPlaceholder')
          }
          placeholderTextColor={theme.colors.textTertiary}
          keyboardAppearance={theme.dark ? 'dark' : 'light'}
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
          accessibilityLabel={t('a11y.webdavPassword')}
          style={inputStyle}
        />
        <Text style={[styles.fieldLabel, { color: theme.colors.textSecondary }]}>
          {t('settings.folder')}
        </Text>
        <TextInput
          value={folder}
          onChangeText={setFolder}
          placeholder="Kissly"
          placeholderTextColor={theme.colors.textTertiary}
          keyboardAppearance={theme.dark ? 'dark' : 'light'}
          autoCapitalize="none"
          autoCorrect={false}
          accessibilityLabel={t('a11y.webdavFolder')}
          style={inputStyle}
        />
        {errorText ? (
          <Text style={[styles.errorText, { color: theme.colors.danger }]}>{errorText}</Text>
        ) : null}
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
          <Text style={[styles.errorText, { color: theme.colors.danger }]}>
            {t('settings.testConnectionFailed', { message: testState.message })}
          </Text>
        ) : null}
      </Card>

      <Card style={styles.card}>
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
          <Text style={[styles.errorText, { color: theme.colors.danger }]}>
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
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.2,
    marginTop: 10,
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  providerRow: { gap: 8, paddingBottom: 6 },
  providerHelp: { gap: 4, paddingBottom: 6 },
  helpText: { fontSize: 12.5, lineHeight: 18, paddingHorizontal: 4 },
  card: { paddingVertical: 4, marginBottom: 10 },
  cardTitle: { fontSize: 13, fontWeight: '800', letterSpacing: 0.2, paddingVertical: 6 },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    minHeight: 56,
  },
  profileName: { fontSize: 14, fontWeight: '700' },
  profileUrl: { fontSize: 12, marginTop: 2 },
  formCard: { gap: 6, marginBottom: 10 },
  fieldLabel: { fontSize: 12.5, fontWeight: '700', marginTop: 4 },
  input: {
    minHeight: 48,
    borderRadius: 11,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    fontSize: 14,
  },
  formActions: { flexDirection: 'row', gap: 8, marginTop: 8 },
  errorText: { fontSize: 12.5, lineHeight: 18, marginTop: 4 },
  successText: { fontSize: 12.5, fontWeight: '700', marginTop: 4 },
  statusCard: { paddingVertical: 8, marginBottom: 10 },
  statusLine: { fontSize: 13.5, fontWeight: '600' },
  explainer: { fontSize: 12.5, lineHeight: 19, paddingHorizontal: 4, paddingTop: 4 },
});
