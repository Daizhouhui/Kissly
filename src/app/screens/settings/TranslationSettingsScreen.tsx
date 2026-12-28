import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import {
  REQUEST_TIMEOUT_OPTIONS,
  type AutoFreeProviderId,
  type AutoPaidProviderId,
  type ProviderId,
} from '@/src/core/settings';
import { useI18n } from '@/src/app/i18n/useI18n';
import { useTheme } from '@/src/ui/theme/useTheme';
import {
  AppButton,
  Card,
  Chip,
  ChoiceSheet,
  ConfirmDialog,
  IconButton,
  SettingChoiceRow,
  SettingSwitchRow,
} from '@/src/ui/components/index';
import { SettingsScaffold } from './SettingsScaffold';
import { providerLabel } from './formatSettingValue';
import { useTranslationSettings } from './translation/useTranslationSettings';

const PAID_IDS: AutoPaidProviderId[] = ['deepseek', 'siliconflow', 'openrouter', 'openai'];

export default function TranslationSettingsScreen() {
  const { t } = useI18n();
  const theme = useTheme();
  const vm = useTranslationSettings();
  const [providerOpen, setProviderOpen] = useState(false);
  const [timeoutOpen, setTimeoutOpen] = useState(false);
  const [pendingProfileDelete, setPendingProfileDelete] = useState<string | null>(null);

  const healthLabel = (id: ProviderId): string => {
    const snapshot = vm.healthFor(id);
    if (!snapshot) return t('settings.healthReady');
    if (snapshot.cooling) {
      return t('settings.healthCooling', {
        seconds: Math.max(1, Math.ceil(snapshot.cooldownRemainingMs / 1000)),
      });
    }
    if (snapshot.inFlight > 0) return t('settings.healthInFlight');
    if (PAID_IDS.includes(id as AutoPaidProviderId)) {
      const hasKey =
        id === 'openai'
          ? vm.hasSavedKey('openai', vm.activeProfile?.id)
          : vm.hasSavedKey(id as 'deepseek' | 'siliconflow' | 'openrouter');
      if (!hasKey) return t('settings.healthMissingKey');
    }
    return t('settings.healthReady');
  };

  const inputStyle = [
    styles.input,
    {
      color: theme.colors.text,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surface,
    },
  ];

  const renderOrderRow = (
    id: AutoFreeProviderId | AutoPaidProviderId,
    index: number,
    total: number,
    onMove: (index: number, delta: -1 | 1) => void,
  ) => (
    <View key={id} style={[styles.orderRow, { borderBottomColor: theme.colors.divider }]}>
      <View style={styles.flex}>
        <Text style={[styles.orderName, { color: theme.colors.text }]}>{providerLabel(id, t)}</Text>
        <Text style={[styles.orderHealth, { color: theme.colors.textTertiary }]}>
          {healthLabel(id)}
        </Text>
      </View>
      <IconButton
        icon="chevron-up"
        label={t('a11y.engineMoveUp', { name: providerLabel(id, t) })}
        size={18}
        disabled={index === 0}
        onPress={() => onMove(index, -1)}
      />
      <IconButton
        icon="chevron-down"
        label={t('a11y.engineMoveDown', { name: providerLabel(id, t) })}
        size={18}
        disabled={index === total - 1}
        onPress={() => onMove(index, 1)}
      />
    </View>
  );

  const renderKeyField = (
    saved: boolean,
    value: string,
    onChangeText: (value: string) => void,
    onClear: () => void,
  ) => (
    <View style={styles.keyBlock}>
      <View style={styles.keyHeader}>
        <Text style={[styles.fieldLabel, { color: theme.colors.textSecondary }]}>
          {t('settings.apiKey')}
        </Text>
        {saved ? (
          <Text style={[styles.savedBadge, { color: theme.colors.success }]}>
            {t('settings.apiKeySaved')}
          </Text>
        ) : null}
      </View>
      <View style={styles.keyRow}>
        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder={saved ? t('settings.apiKeySaved') : t('settings.apiKeyPlaceholder')}
          placeholderTextColor={theme.colors.textTertiary}
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
          accessibilityLabel={t('settings.apiKey')}
          style={[...inputStyle, styles.flex]}
        />
        {saved ? (
          <AppButton
            label={t('settings.apiKeyClear')}
            tone="secondary"
            compact
            onPress={onClear}
            accessibilityLabel={t('a11y.clearSavedKey')}
          />
        ) : null}
      </View>
      <Text style={[styles.hint, { color: theme.colors.textTertiary }]}>
        {t('settings.apiKeyHint')}
      </Text>
    </View>
  );

  const renderTestButton = (id: ProviderId) => (
    <AppButton
      label={vm.testing === id ? t('settings.testingFree') : t('settings.testEngine')}
      tone="secondary"
      compact
      busy={vm.testing === id}
      onPress={() => void vm.testEngine(id)}
      accessibilityLabel={t('a11y.testEngine', { name: providerLabel(id, t) })}
      style={styles.testButton}
    />
  );

  return (
    <SettingsScaffold
      title={t('settings.translationTitle')}
      subtitle={t('settings.translationSubtitle')}
    >
      <Card style={styles.card}>
        <SettingChoiceRow
          label={t('settings.provider')}
          valueLabel={providerLabel(vm.provider, t)}
          onPress={() => setProviderOpen(true)}
        />
        <SettingChoiceRow
          label={t('settings.requestTimeout')}
          description={t('settings.requestTimeoutDesc')}
          valueLabel={t('settings.timeoutSeconds', { seconds: Math.round(vm.timeoutMs / 1000) })}
          onPress={() => setTimeoutOpen(true)}
          last
        />
      </Card>

      <Text style={[styles.groupTitle, { color: theme.colors.textSecondary }]}>
        {t('settings.freeEngines')}
      </Text>
      <Card style={styles.card}>
        {vm.freeOrder.map((id, index) =>
          renderOrderRow(id, index, vm.freeOrder.length, vm.moveFree),
        )}
        <View style={styles.testRow}>
          <AppButton
            label={vm.testing === 'auto' ? t('settings.testingFree') : t('settings.testFree')}
            tone="secondary"
            compact
            busy={vm.testing === 'auto'}
            onPress={() => void vm.testEngine('auto')}
            accessibilityLabel={t('a11y.testFreeEngine')}
          />
        </View>
      </Card>

      <Text style={[styles.groupTitle, { color: theme.colors.textSecondary }]}>
        {t('settings.paidEngines')}
      </Text>
      <Card style={styles.card}>
        {vm.paidOrder.map((id, index) =>
          renderOrderRow(id, index, vm.paidOrder.length, vm.movePaid),
        )}
        <SettingSwitchRow
          label={t('settings.autoFallback')}
          description={t('settings.autoFallbackDesc')}
          value={vm.autoFallback}
          onValueChange={vm.setAutoFallback}
          last
        />
      </Card>
      <Text style={[styles.hint, { color: theme.colors.textTertiary }]}>
        {t('settings.engineOrderHint')}
      </Text>

      <Text style={[styles.groupTitle, { color: theme.colors.textSecondary }]}>DeepSeek</Text>
      <Card style={styles.engineCard}>
        <Text style={[styles.fieldLabel, { color: theme.colors.textSecondary }]}>
          {t('settings.model')}
        </Text>
        <TextInput
          value={vm.deepseekModel}
          onChangeText={vm.setDeepseekModel}
          placeholder="deepseek-chat"
          placeholderTextColor={theme.colors.textTertiary}
          autoCapitalize="none"
          autoCorrect={false}
          accessibilityLabel={t('settings.model')}
          style={inputStyle}
        />
        <SettingSwitchRow
          label={t('settings.thinkingMode')}
          description={t('settings.thinkingModeDesc')}
          value={vm.deepseekThinking}
          onValueChange={vm.setDeepseekThinking}
        />
        {renderKeyField(
          vm.hasSavedKey('deepseek'),
          vm.inputs.deepseek,
          (value) => vm.setKeyInput('deepseek', value),
          () => void vm.clearSavedKey('deepseek'),
        )}
        {renderTestButton('deepseek')}
      </Card>

      <Text style={[styles.groupTitle, { color: theme.colors.textSecondary }]}>SiliconFlow</Text>
      <Card style={styles.engineCard}>
        <Text style={[styles.fieldLabel, { color: theme.colors.textSecondary }]}>
          {t('settings.model')}
        </Text>
        <TextInput
          value={vm.siliconflowModel}
          onChangeText={vm.setSiliconflowModel}
          placeholder="Qwen/Qwen2.5-7B-Instruct"
          placeholderTextColor={theme.colors.textTertiary}
          autoCapitalize="none"
          autoCorrect={false}
          accessibilityLabel={t('settings.model')}
          style={inputStyle}
        />
        {renderKeyField(
          vm.hasSavedKey('siliconflow'),
          vm.inputs.siliconflow,
          (value) => vm.setKeyInput('siliconflow', value),
          () => void vm.clearSavedKey('siliconflow'),
        )}
        {renderTestButton('siliconflow')}
      </Card>

      <Text style={[styles.groupTitle, { color: theme.colors.textSecondary }]}>OpenRouter</Text>
      <Card style={styles.engineCard}>
        <Text style={[styles.fieldLabel, { color: theme.colors.textSecondary }]}>
          {t('settings.model')}
        </Text>
        <TextInput
          value={vm.openrouterModel}
          onChangeText={vm.setOpenrouterModel}
          placeholder="openai/gpt-4o-mini"
          placeholderTextColor={theme.colors.textTertiary}
          autoCapitalize="none"
          autoCorrect={false}
          accessibilityLabel={t('settings.model')}
          style={inputStyle}
        />
        {renderKeyField(
          vm.hasSavedKey('openrouter'),
          vm.inputs.openrouter,
          (value) => vm.setKeyInput('openrouter', value),
          () => void vm.clearSavedKey('openrouter'),
        )}
        {renderTestButton('openrouter')}
      </Card>

      <Text style={[styles.groupTitle, { color: theme.colors.textSecondary }]}>
        {t('settings.profiles')}
      </Text>
      <Card style={styles.engineCard}>
        <View style={styles.profileChips}>
          {vm.profiles.map((profile) => (
            <Chip
              key={profile.id}
              label={profile.name}
              selected={profile.id === vm.profileId}
              accessibilityLabel={t('a11y.selectProfile', { name: profile.name })}
              onPress={() => vm.setProfileId(profile.id)}
            />
          ))}
          <AppButton
            label={t('settings.profileAdd')}
            tone="secondary"
            compact
            onPress={vm.addProfile}
            accessibilityLabel={t('a11y.addProfile')}
          />
        </View>
        {vm.activeProfile ? (
          <>
            <Text style={[styles.fieldLabel, { color: theme.colors.textSecondary }]}>
              {t('settings.profileName')}
            </Text>
            <TextInput
              value={vm.activeProfile.name}
              onChangeText={(value) => vm.updateProfile(vm.activeProfile.id, { name: value })}
              placeholder={t('settings.profileNamePlaceholder')}
              placeholderTextColor={theme.colors.textTertiary}
              accessibilityLabel={t('settings.profileName')}
              style={inputStyle}
            />
            <Text style={[styles.fieldLabel, { color: theme.colors.textSecondary }]}>
              {t('settings.baseUrl')}
            </Text>
            <TextInput
              value={vm.activeProfile.baseUrl}
              onChangeText={(value) => vm.updateProfile(vm.activeProfile.id, { baseUrl: value })}
              placeholder="https://api.openai.com/v1"
              placeholderTextColor={theme.colors.textTertiary}
              autoCapitalize="none"
              autoCorrect={false}
              accessibilityLabel={t('settings.baseUrl')}
              style={inputStyle}
            />
            <Text style={[styles.fieldLabel, { color: theme.colors.textSecondary }]}>
              {t('settings.model')}
            </Text>
            <TextInput
              value={vm.activeProfile.model}
              onChangeText={(value) => vm.updateProfile(vm.activeProfile.id, { model: value })}
              placeholder="gpt-4o-mini"
              placeholderTextColor={theme.colors.textTertiary}
              autoCapitalize="none"
              autoCorrect={false}
              accessibilityLabel={t('settings.model')}
              style={inputStyle}
            />
            {renderKeyField(
              vm.hasSavedKey('openai', vm.activeProfile.id),
              vm.inputs.openai[vm.activeProfile.id] ?? '',
              (value) => vm.setOpenAiKeyInput(vm.activeProfile.id, value),
              () => void vm.clearSavedKey('openai', vm.activeProfile.id),
            )}
            <View style={styles.profileActions}>
              {renderTestButton('openai')}
              <AppButton
                label={t('settings.profileDelete')}
                tone="danger"
                compact
                onPress={() => setPendingProfileDelete(vm.activeProfile.id)}
                accessibilityLabel={t('a11y.deleteProfile', { name: vm.activeProfile.name })}
              />
            </View>
          </>
        ) : null}
      </Card>

      <AppButton
        label={vm.saving ? t('settings.saving') : t('settings.save')}
        busy={vm.saving}
        onPress={() => void vm.save()}
        accessibilityLabel={t('a11y.saveTranslation')}
        style={styles.saveButton}
      />

      <ChoiceSheet
        visible={providerOpen}
        title={t('settings.provider')}
        value={vm.provider}
        options={[
          { value: 'auto', label: t('settings.providerAuto') },
          { value: 'system', label: t('settings.providerSystem') },
          { value: 'microsoft', label: t('settings.providerMicrosoft') },
          { value: 'google', label: t('settings.providerGoogle') },
          { value: 'google2', label: t('settings.providerGoogle2') },
          { value: 'deepseek', label: t('settings.providerDeepseek') },
          { value: 'siliconflow', label: t('settings.providerSiliconflow') },
          { value: 'openrouter', label: t('settings.providerOpenrouter') },
          { value: 'openai', label: t('settings.providerOpenai') },
        ]}
        onSelect={(value) => vm.setProvider(value as ProviderId)}
        onClose={() => setProviderOpen(false)}
      />
      <ChoiceSheet
        visible={timeoutOpen}
        title={t('settings.requestTimeout')}
        value={String(vm.timeoutMs)}
        options={REQUEST_TIMEOUT_OPTIONS.map((value) => ({
          value: String(value),
          label: t('settings.timeoutSeconds', { seconds: Math.round(value / 1000) }),
        }))}
        onSelect={(value) => vm.setTimeoutMs(Number(value))}
        onClose={() => setTimeoutOpen(false)}
      />
      <ConfirmDialog
        visible={pendingProfileDelete !== null}
        title={t('settings.profileDeleteTitle')}
        message={t('settings.profileDeleteBody', {
          name: vm.profiles.find((item) => item.id === pendingProfileDelete)?.name ?? '',
        })}
        confirmLabel={t('settings.profileDelete')}
        destructive
        onConfirm={() => {
          if (pendingProfileDelete) void vm.deleteProfile(pendingProfileDelete);
          setPendingProfileDelete(null);
        }}
        onCancel={() => setPendingProfileDelete(null)}
      />
    </SettingsScaffold>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: { paddingVertical: 2, marginBottom: 8 },
  groupTitle: {
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.2,
    marginTop: 18,
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  orderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingVertical: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
    minHeight: 56,
  },
  orderName: { fontSize: 14.5, fontWeight: '700' },
  orderHealth: { fontSize: 12, marginTop: 2 },
  testRow: { paddingVertical: 10 },
  engineCard: { gap: 6, marginBottom: 8 },
  fieldLabel: { fontSize: 12.5, fontWeight: '700', marginTop: 4 },
  input: {
    minHeight: 48,
    borderRadius: 11,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    fontSize: 14,
  },
  keyBlock: { gap: 6, marginTop: 4 },
  keyHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  savedBadge: { fontSize: 12, fontWeight: '700' },
  keyRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  hint: { fontSize: 12, lineHeight: 18, paddingHorizontal: 4 },
  testButton: { alignSelf: 'flex-start', marginTop: 4 },
  profileChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    alignItems: 'center',
    paddingVertical: 4,
  },
  profileActions: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  saveButton: { marginTop: 14 },
});
