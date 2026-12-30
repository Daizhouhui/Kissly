import { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { FONT_WEIGHT, TYPE_SCALE } from '@/src/core/foundation/tokens';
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
  FormField,
  IconButton,
  SettingChoiceRow,
  SettingCustomRow,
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
  const providerTriggerRef = useRef<unknown>(null);
  const timeoutTriggerRef = useRef<unknown>(null);
  const profileDeleteTriggerRef = useRef<unknown>(null);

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

  const renderOrderRow = (
    id: AutoFreeProviderId | AutoPaidProviderId,
    index: number,
    total: number,
    onMove: (index: number, delta: -1 | 1) => void,
  ) => (
    <SettingCustomRow
      key={id}
      label={providerLabel(id, t)}
      description={healthLabel(id)}
      last={index === total - 1}
    >
      <View style={styles.orderActions}>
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
    </SettingCustomRow>
  );

  const renderKeyField = (
    saved: boolean,
    value: string,
    onChangeText: (value: string) => void,
    onClear: () => void,
  ) => (
    <View style={styles.keyBlock}>
      <FormField
        label={t('settings.apiKey')}
        value={value}
        onChangeText={onChangeText}
        placeholder={saved ? t('settings.apiKeySaved') : t('settings.apiKeyPlaceholder')}
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
        accessibilityLabel={t('settings.apiKey')}
        hint={t('settings.apiKeyHint')}
      />
      {saved ? (
        <View style={styles.keyFooter}>
          <Text style={[styles.savedBadge, { color: theme.colors.success }]}>
            {t('settings.apiKeySaved')}
          </Text>
          <AppButton
            label={t('settings.apiKeyClear')}
            tone="secondary"
            compact
            onPress={onClear}
            accessibilityLabel={t('a11y.clearSavedKey')}
          />
        </View>
      ) : null}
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
          icon="language-outline"
          iconTone="primary"
          onPress={() => setProviderOpen(true)}
          triggerRef={providerTriggerRef}
        />
        <SettingChoiceRow
          label={t('settings.requestTimeout')}
          description={t('settings.requestTimeoutDesc')}
          valueLabel={t('settings.timeoutSeconds', { seconds: Math.round(vm.timeoutMs / 1000) })}
          icon="timer-outline"
          onPress={() => setTimeoutOpen(true)}
          last
          triggerRef={timeoutTriggerRef}
        />
      </Card>

      <Text
        accessibilityRole="header"
        style={[styles.groupTitle, { color: theme.colors.textSecondary }]}
      >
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

      <Text
        accessibilityRole="header"
        style={[styles.groupTitle, { color: theme.colors.textSecondary }]}
      >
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
      <Text style={[styles.hint, { color: theme.colors.textSecondary }]}>
        {t('settings.engineOrderHint')}
      </Text>

      <Text
        accessibilityRole="header"
        style={[styles.groupTitle, { color: theme.colors.textSecondary }]}
      >
        {t('settings.providerDeepseek')}
      </Text>
      <Card style={styles.engineCard}>
        <FormField
          label={t('settings.model')}
          value={vm.deepseekModel}
          onChangeText={vm.setDeepseekModel}
          placeholder="deepseek-chat"
          autoCapitalize="none"
          autoCorrect={false}
          accessibilityLabel={t('settings.model')}
        />
        <SettingSwitchRow
          label={t('settings.thinkingMode')}
          description={t('settings.thinkingModeDesc')}
          value={vm.deepseekThinking}
          onValueChange={vm.setDeepseekThinking}
          icon="bulb-outline"
        />
        {renderKeyField(
          vm.hasSavedKey('deepseek'),
          vm.inputs.deepseek,
          (value) => vm.setKeyInput('deepseek', value),
          () => void vm.clearSavedKey('deepseek'),
        )}
        {renderTestButton('deepseek')}
      </Card>

      <Text
        accessibilityRole="header"
        style={[styles.groupTitle, { color: theme.colors.textSecondary }]}
      >
        {t('settings.providerSiliconflow')}
      </Text>
      <Card style={styles.engineCard}>
        <FormField
          label={t('settings.model')}
          value={vm.siliconflowModel}
          onChangeText={vm.setSiliconflowModel}
          placeholder="Qwen/Qwen2.5-7B-Instruct"
          autoCapitalize="none"
          autoCorrect={false}
          accessibilityLabel={t('settings.model')}
        />
        {renderKeyField(
          vm.hasSavedKey('siliconflow'),
          vm.inputs.siliconflow,
          (value) => vm.setKeyInput('siliconflow', value),
          () => void vm.clearSavedKey('siliconflow'),
        )}
        {renderTestButton('siliconflow')}
      </Card>

      <Text
        accessibilityRole="header"
        style={[styles.groupTitle, { color: theme.colors.textSecondary }]}
      >
        {t('settings.providerOpenrouter')}
      </Text>
      <Card style={styles.engineCard}>
        <FormField
          label={t('settings.model')}
          value={vm.openrouterModel}
          onChangeText={vm.setOpenrouterModel}
          placeholder="openai/gpt-4o-mini"
          autoCapitalize="none"
          autoCorrect={false}
          accessibilityLabel={t('settings.model')}
        />
        {renderKeyField(
          vm.hasSavedKey('openrouter'),
          vm.inputs.openrouter,
          (value) => vm.setKeyInput('openrouter', value),
          () => void vm.clearSavedKey('openrouter'),
        )}
        {renderTestButton('openrouter')}
      </Card>

      <Text
        accessibilityRole="header"
        style={[styles.groupTitle, { color: theme.colors.textSecondary }]}
      >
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
            <FormField
              label={t('settings.profileName')}
              value={vm.activeProfile.name}
              onChangeText={(value) => vm.updateProfile(vm.activeProfile.id, { name: value })}
              placeholder={t('settings.profileNamePlaceholder')}
              accessibilityLabel={t('settings.profileName')}
            />
            <FormField
              label={t('settings.baseUrl')}
              value={vm.activeProfile.baseUrl}
              onChangeText={(value) => vm.updateProfile(vm.activeProfile.id, { baseUrl: value })}
              placeholder="https://api.openai.com/v1"
              autoCapitalize="none"
              autoCorrect={false}
              accessibilityLabel={t('settings.baseUrl')}
            />
            <FormField
              label={t('settings.model')}
              value={vm.activeProfile.model}
              onChangeText={(value) => vm.updateProfile(vm.activeProfile.id, { model: value })}
              placeholder="gpt-4o-mini"
              autoCapitalize="none"
              autoCorrect={false}
              accessibilityLabel={t('settings.model')}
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
                triggerRef={profileDeleteTriggerRef}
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
        returnFocusRef={providerTriggerRef}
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
        returnFocusRef={timeoutTriggerRef}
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
        returnFocusRef={profileDeleteTriggerRef}
      />
    </SettingsScaffold>
  );
}

const styles = StyleSheet.create({
  card: { paddingVertical: 2, marginBottom: 8 },
  groupTitle: {
    ...TYPE_SCALE.rowDescription,
    fontWeight: FONT_WEIGHT.semibold,
    letterSpacing: 0.2,
    marginTop: 18,
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  orderActions: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  testRow: { paddingVertical: 10 },
  engineCard: { gap: 12, marginBottom: 8, paddingVertical: 14 },
  keyBlock: { gap: 8 },
  keyFooter: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  savedBadge: { ...TYPE_SCALE.fieldHelper, fontWeight: FONT_WEIGHT.bold },
  hint: { ...TYPE_SCALE.fieldHelper, paddingHorizontal: 4 },
  testButton: { alignSelf: 'flex-start' },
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
