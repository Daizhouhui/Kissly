import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { PROVIDER_HINTS, PROVIDER_LABELS } from '../../src/core/defaults';
import { resolveTitleTranslationState } from '../../src/core/feedPolicy';
import {
  REQUEST_TIMEOUT_OPTIONS,
  resolveRequestTimeoutMs,
} from '../../src/core/requestTimeout';
import { getSecret, openaiProfileSecretName, setSecret } from '../../src/core/secrets';
import { useAppStore } from '../../src/core/store';
import {
  AutoFreeProviderId,
  AutoPaidProviderId,
  OpenAiProfile,
  ProviderId,
} from '../../src/core/types';
import { testTranslation } from '../../src/core/translate';
import {
  activeOpenAiProfile,
  newOpenAiProfile,
  normalizeOpenAiProfiles,
  openaiBaseUrlError,
} from '../../src/core/translate/openaiProfiles';
import { getOpenAiProfileKey } from '../../src/core/translate/credentials';
import { listProviderHealth } from '../../src/core/translate/requestGate';
import { UnsupportedSystemLanguageError } from '../../src/core/translate/language';
import {
  isSystemTranslationAvailable,
  prepareSystemLanguagePack,
} from '../../src/core/translate/system';
import { CONTINUOUS_CORNER, RADIUS } from '../../src/tokens';
import { appAlert as Alert } from '../../src/ui/app-alert';
import { toast } from '../../src/ui/app-toast';
import { AppPressable } from '../../src/ui/app-pressable';
import { Card, NavHeader, SectionTitle, SettingSwitch } from '../../src/ui/components';
import { useShowExplainerCopy } from '../../src/ui/explainer-copy';
import { useAppTheme } from '../../src/ui/theme';
import { tr } from '../../src/core/i18n';
import { useI18n } from '../../src/ui/use-i18n';


const Pressable = AppPressable;

type Engine = {
  id: ProviderId;
  title: string;
  desc: string;
  icon: any;
  color: string;
  badge?: string;
};

const FREE: Engine[] = [
  {
    id: 'auto',
    title: '自动',
    desc: '已缓存优先 · 免费/付费顺序可调',
    icon: 'flash',
    color: '#7C5CFF',
    badge: '推荐',
  },
  {
    id: 'google',
    title: 'Google',
    desc: '网页免费接口 · 国内需代理',
    icon: 'logo-google',
    color: '#EA4335',
    badge: '免费',
  },
  {
    id: 'system',
    title: '系统内置',
    desc: 'ML Kit 离线翻译 · 首次下载语言包',
    icon: 'phone-portrait-outline',
    color: '#7C5CFF',
    badge: '离线',
  },
  {
    id: 'microsoft',
    title: 'Microsoft',
    desc: 'Edge 免费接口 · 无需 Key',
    icon: 'logo-windows',
    color: '#2563EB',
    badge: '免费',
  },
  {
    id: 'google2',
    title: 'Google 备用',
    desc: '内置公共预设 · 自动链最后兜底，也可手动选择',
    icon: 'logo-google',
    color: '#34A853',
    badge: '备用',
  },
];

const AI: Engine[] = [
  {
    id: 'deepseek',
    title: 'DeepSeek',
    desc: '字幕翻译质量最好，按 token 计费',
    icon: 'sparkles',
    color: '#12B886',
    badge: '推荐',
  },
  {
    id: 'siliconflow',
    title: 'SiliconFlow',
    desc: '国内直连，可选免费模型',
    icon: 'layers',
    color: '#7C5CFF',
    badge: '免费额度',
  },
  {
    id: 'openrouter',
    title: 'OpenRouter',
    desc: '聚合多家模型，需 OpenRouter Key',
    icon: 'git-network',
    color: '#FF7A45',
    badge: '聚合',
  },
  {
    id: 'openai',
    title: 'OpenAI 兼容',
    desc: '可保存多套 Base URL、模型和 Key',
    icon: 'chatbubble-ellipses',
    color: '#111827',
    badge: '多配置',
  },
];

const TITLE_MODE_OPTIONS = [
  { id: 'none' as const, label: '不翻译', desc: '标题只显示原文' },
  { id: 'bilingual' as const, label: '双语对照', desc: '原文在上，译文在下' },
  { id: 'translation' as const, label: '仅显示译文', desc: '优先展示翻译后的标题' },
];

export default function TranslationSettingsScreen() {
  useI18n();
  const theme = useAppTheme();
  const router = useRouter();
  const settings = useAppStore((state) => state.settings);
  const showExplainer = useShowExplainerCopy();
  const patchSettings = useAppStore((state) => state.patchSettings);
  const [provider, setProvider] = useState<ProviderId>(settings.provider);
  const [deepseekKey, setDeepseekKey] = useState('');
  const [siliconflowKey, setSiliconflowKey] = useState('');
  const [openrouterKey, setOpenrouterKey] = useState('');
  const [openaiKeys, setOpenaiKeys] = useState<Record<string, string>>({});
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [systemAvailable, setSystemAvailable] = useState(false);
  const [secretsLoaded, setSecretsLoaded] = useState(false);
  const [gateTick, setGateTick] = useState(0);
  const activeProfile = activeOpenAiProfile(settings);
  const titleState = resolveTitleTranslationState(settings);
  const requestTimeoutMs = resolveRequestTimeoutMs(settings);

  const toggleTranslateTitles = (value: boolean) => {
    if (value && titleState.mode === 'none') {
      patchSettings({ translateTitles: true, titleTranslationMode: 'bilingual' });
      return;
    }
    patchSettings({ translateTitles: value });
  };

  const selectTitleMode = (mode: (typeof TITLE_MODE_OPTIONS)[number]['id']) => {
    if (mode === 'none') {
      patchSettings({ titleTranslationMode: 'none' });
      return;
    }
    patchSettings({ translateTitles: true, titleTranslationMode: mode });
  };

  useEffect(() => {
    const timer = setInterval(() => setGateTick((value) => value + 1), 1000);
    return () => clearInterval(timer);
  }, []);

  const healthByProvider = (() => {
    void gateTick;
    const list = listProviderHealth([
      'google',
      'google2',
      'microsoft',
      'deepseek',
      'siliconflow',
      'openrouter',
      'openai',
      'system',
    ]);
    return new Map(list.map((item) => [item.provider, item]));
  })();

  const hasKeyForEngine = (id: string): boolean => {
    if (id === 'deepseek') return Boolean(deepseekKey);
    if (id === 'siliconflow') return Boolean(siliconflowKey);
    if (id === 'openrouter') return Boolean(openrouterKey);
    if (id === 'openai') return Object.values(openaiKeys).some(Boolean);
    return true;
  };

  useEffect(() => {
    let active = true;
    Promise.all([
      getSecret('deepseek'),
      getSecret('siliconflow'),
      getSecret('openrouter'),
      Promise.all(
        settings.openaiProfiles.map(async (profile) => [
          profile.id,
          await getOpenAiProfileKey(profile.id, true),
        ] as const)
      ),
    ]).then(([deepseek, siliconflow, openrouter, profileEntries]) => {
      if (!active) return;
      setDeepseekKey(deepseek);
      setSiliconflowKey(siliconflow);
      setOpenrouterKey(openrouter);
      setOpenaiKeys(Object.fromEntries(profileEntries));
      setSecretsLoaded(true);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    isSystemTranslationAvailable().then((available) => {
      if (!active) return;
      setSystemAvailable(available);
      if (!available) {
        setProvider((current) => (current === 'system' ? 'auto' : current));
        if (settings.provider === 'system') patchSettings({ provider: 'auto' });
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const selectProvider = (id: ProviderId) => {
    if (id === 'system') {
      Alert.alert(
        tr("下载语言包？"),
        tr("系统内置翻译在手机上离线进行，需先下载语言包（每种约 30 MB），下载完成后自动启用。"),
        [
          { text: tr("取消"), style: 'cancel' },
          {
            text: tr("下载"),
            onPress: async () => {
              setPreparing(true);
              try {
                await prepareSystemLanguagePack(
                  settings.sourceLang,
                  settings.targetLang
                );
                setProvider(id);
                patchSettings({ provider: id });
                toast.success(tr("语言包已就绪，可以离线翻译字幕"));
              } catch (error) {
                toast.error(
                  tr("{stage}：{message}", {
                    stage: tr(
                      error instanceof UnsupportedSystemLanguageError
                        ? "无法启用系统翻译"
                        : "语言包下载失败"
                    ),
                    message: error instanceof Error ? error.message : String(error),
                  })
                );
              } finally {
                setPreparing(false);
              }
            },
          },
        ]
      );
      return;
    }
    setProvider(id);
    patchSettings({ provider: id });
  };

  const moveFree = (id: AutoFreeProviderId, delta: number) => {
    const order = useAppStore.getState().settings.autoFreeOrder;
    const index = order.indexOf(id);
    const target = index + delta;
    if (index < 0 || target < 0 || target >= order.length) return;
    const next = [...order];
    [next[index], next[target]] = [next[target], next[index]];
    patchSettings({ autoFreeOrder: next });
  };

  const movePaid = (id: AutoPaidProviderId, delta: number) => {
    const order = useAppStore.getState().settings.autoPaidOrder;
    const index = order.indexOf(id);
    const target = index + delta;
    if (index < 0 || target < 0 || target >= order.length) return;
    const next = [...order];
    [next[index], next[target]] = [next[target], next[index]];
    patchSettings({ autoPaidOrder: next });
  };

  const updateActiveProfile = (patch: Partial<OpenAiProfile>) => {
    const current = useAppStore.getState().settings;
    const active = activeOpenAiProfile(current);
    const profiles = current.openaiProfiles.map((profile) =>
      profile.id === active.id ? { ...profile, ...patch } : profile
    );
    const updated =
      profiles.find((profile) => profile.id === active.id) ?? profiles[0];
    patchSettings({
      openaiProfiles: profiles,
      openaiBaseUrl: updated.baseUrl,
      openaiModel: updated.model,
    });
  };

  const selectOpenAiProfile = (id: string) => {
    const current = useAppStore.getState().settings;
    const profile = current.openaiProfiles.find((item) => item.id === id);
    if (!profile) return;
    patchSettings({
      openaiProfileId: profile.id,
      openaiBaseUrl: profile.baseUrl,
      openaiModel: profile.model,
    });
  };

  const addOpenAiProfile = () => {
    const current = useAppStore.getState().settings;
    const profiles = normalizeOpenAiProfiles(
      current.openaiProfiles,
      current.openaiBaseUrl,
      current.openaiModel
    );
    const profile = newOpenAiProfile(profiles.length);
    const next = [...profiles, profile];
    patchSettings({
      openaiProfiles: next,
      openaiProfileId: profile.id,
      openaiBaseUrl: profile.baseUrl,
      openaiModel: profile.model,
    });
    setOpenaiKeys((keys) => ({ ...keys, [profile.id]: '' }));
  };

  const deleteOpenAiProfile = (profile: OpenAiProfile) => {
    const current = useAppStore.getState().settings;
    if (current.openaiProfiles.length <= 1) {
      toast.info(tr("无法删除：至少保留一套 OpenAI 兼容配置"));
      return;
    }
    Alert.alert(
      tr("删除这套配置？"),
      tr("“{name}”的 Base URL、模型和 API Key 都会被删除；已翻译的缓存不受影响。", {
        name: tr(profile.name || tr("未命名配置")),
      }),
      [
        { text: tr("取消"), style: 'cancel' },
        {
          text: tr("删除"),
          style: 'destructive',
          onPress: () => {
            const latest = useAppStore.getState().settings;
            const remaining = latest.openaiProfiles.filter(
              (item) => item.id !== profile.id
            );
            if (!remaining.length) return;
            const active =
              remaining.find(
                (item) => item.id === latest.openaiProfileId
              ) ?? remaining[0];
            patchSettings({
              openaiProfiles: remaining,
              openaiProfileId: active.id,
              openaiBaseUrl: active.baseUrl,
              openaiModel: active.model,
            });
            setOpenaiKeys((keys) => {
              const next = { ...keys };
              delete next[profile.id];
              return next;
            });
            void setSecret(openaiProfileSecretName(profile.id), '').catch(() => {});
          },
        },
      ]
    );
  };

  const persistKeys = async (): Promise<boolean> => {
    // Do not write the empty placeholders back over saved keys while the
    // SecureStore reads are still in flight.
    if (!secretsLoaded || saving) return false;
    for (const profile of settings.openaiProfiles) {
      const error = openaiBaseUrlError(profile.baseUrl, tr);
      if (error) {
        toast.error(error);
        return false;
      }
    }
    setSaving(true);
    try {
      await Promise.all([
        setSecret('deepseek', deepseekKey.trim()),
        setSecret('siliconflow', siliconflowKey.trim()),
        setSecret('openrouter', openrouterKey.trim()),
        ...settings.openaiProfiles.map((profile) =>
          setSecret(
            openaiProfileSecretName(profile.id),
            (openaiKeys[profile.id] ?? '').trim()
          )
        ),
      ]);
      // Keep the old single-key slot in sync for installs that downgrade.
      const defaultProfile = settings.openaiProfiles.find(
        (profile) => profile.id === 'default'
      );
      if (defaultProfile) {
        await setSecret(
          'openai',
          (openaiKeys[defaultProfile.id] ?? '').trim()
        );
      }
      patchSettings({ provider });
      return true;
    } catch (error) {
      toast.error(
        tr("保存失败：{message}", {
          message: error instanceof Error ? error.message : String(error),
        })
      );
      return false;
    } finally {
      setSaving(false);
    }
  };

  const saveKeys = async () => {
    if (await persistKeys()) toast.success(tr("翻译引擎与密钥已保存"));
  };

  const saveAndExit = async () => {
    if (await persistKeys()) router.back();
  };

  const test = async () => {
    const target =
      provider === 'auto'
        ? (settings.autoFreeOrder[0] ?? 'microsoft')
        : provider;
    let temporarySecret: {
      name: ReturnType<typeof openaiProfileSecretName> | 'deepseek' | 'siliconflow' | 'openrouter';
      previous: string;
    } | null = null;
    setTesting(true);
    try {
      // The test must use the key currently typed in the field without
      // persisting it. A failed test leaves the saved key untouched.
      if (provider === 'deepseek' || provider === 'siliconflow' || provider === 'openrouter') {
        const name = provider;
        const previous = await getSecret(name);
        temporarySecret = { name, previous };
        await setSecret(name, (provider === 'deepseek' ? deepseekKey : provider === 'siliconflow' ? siliconflowKey : openrouterKey).trim());
      } else if (provider === 'openai') {
        const name = openaiProfileSecretName(activeProfile.id);
        const previous = await getSecret(name);
        temporarySecret = { name, previous };
        await setSecret(name, (openaiKeys[activeProfile.id] ?? '').trim());
      }
      const text = await testTranslation(target);
      toast.success(tr("连接成功：{message}", { message: text }));
    } catch (error) {
      toast.error(
        tr("连接失败：{message}", {
          message: error instanceof Error ? error.message : String(error),
        })
      );
    } finally {
      if (temporarySecret) {
        await setSecret(temporarySecret.name, temporarySecret.previous).catch(() => {});
      }
      setTesting(false);
    }
  };

  const renderEngine = (engine: Engine, last: boolean) => {
    const active = provider === engine.id;
    return (
      <Pressable
        key={engine.id}
        feedback="ripple"
        radius={0}
        onPress={() => selectProvider(engine.id)}
        disabled={preparing}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          paddingVertical: 13,
          paddingHorizontal: 14,
          backgroundColor: active ? theme.colors.primarySoft : theme.colors.card,
          borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth,
          borderBottomColor: theme.colors.border,
          opacity: preparing ? 0.85 : 1,
        }}
      >
        <View
          style={{
            width: 38,
            height: 38,
            borderRadius: RADIUS.control,
            backgroundColor: `${engine.color}14`,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {preparing && engine.id === 'system' ? (
            <ActivityIndicator size="small" color={engine.color} />
          ) : (
            <Ionicons name={engine.icon} size={19} color={engine.color} />
          )}
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
            <Text style={{ color: theme.colors.text, fontSize: 15, fontWeight: '700' }}>{tr(engine.title)}</Text>
            {engine.badge ? (
              <View
                style={{
                  paddingHorizontal: 6,
                  paddingVertical: 2,
                  borderRadius: RADIUS.badge,
                  backgroundColor: active ? theme.colors.primary : theme.colors.surfaceAlt,
                }}
              >
                <Text
                  style={{
                    color: active ? '#FFFFFF' : theme.colors.textTertiary,
                    fontSize: 9,
                    fontWeight: '700',
                  }}
                >
                  {tr(engine.badge)}
                </Text>
              </View>
            ) : null}
          </View>
          {showExplainer ? (
            <Text style={{ color: theme.colors.textTertiary, fontSize: 11.5, marginTop: 3 }} numberOfLines={1}>
              {tr(engine.desc)}
            </Text>
          ) : null}
          {(() => {
            const health = healthByProvider.get(engine.id);
            if (health?.cooling) {
              return (
                <Text style={{ color: theme.colors.warning, fontSize: 11, fontWeight: '700', marginTop: 3 }}>
                  {tr("冷却中 ·")}{Math.ceil(health.cooldownRemainingMs / 1000)}{tr("s 后恢复")}</Text>
              );
            }
            if (secretsLoaded && !hasKeyForEngine(engine.id)) {
              return (
                <Text style={{ color: theme.colors.textTertiary, fontSize: 11, marginTop: 3 }}>
                  {tr("未配置 Key")}</Text>
              );
            }
            return null;
          })()}
        </View>
        <View
          style={{
            width: 24,
            height: 24,
            borderRadius: RADIUS.pill,
            borderWidth: active ? 0 : 1.5,
            borderColor: theme.colors.borderStrong,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: active ? theme.colors.primary : 'transparent',
          }}
        >
          {active ? <Ionicons name="checkmark" size={14} color="#fff" /> : null}
        </View>
      </Pressable>
    );
  };

  const engineGroup = (engines: Engine[]) => (
    <View
      style={{
        backgroundColor: theme.colors.card,
        borderRadius: RADIUS.card,
        ...CONTINUOUS_CORNER,
        overflow: 'hidden',
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: theme.colors.border,
      }}
    >
      {engines.map((engine, index) => renderEngine(engine, index === engines.length - 1))}
    </View>
  );

  const freeEngines = FREE.filter(
    (engine) => engine.id !== 'system' || systemAvailable
  );

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <NavHeader
        title={tr("翻译引擎")}
        subtitle={tr("免费优先，AI 兜底")}
        right={
          <Pressable
            onPress={saveKeys}
            disabled={!secretsLoaded || saving}
            hitSlop={8}
            feedback="ripple"
            style={{
              height: 34,
              paddingHorizontal: 10,
              borderRadius: RADIUS.pill,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text
              style={{
                color: theme.colors.primary,
                fontSize: 14,
                fontWeight: '700',
                opacity: secretsLoaded && !saving ? 1 : 0.45,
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
        <SectionTitle title={tr("免费引擎")} />
        {engineGroup(freeEngines)}

        <SectionTitle title={tr("高级引擎")} />
        {engineGroup(AI)}

        {showExplainer ? (
          <Text style={{ color: theme.colors.textTertiary, fontSize: 11.5, lineHeight: 18, marginTop: 10, paddingHorizontal: 4 }}>
            {tr(PROVIDER_HINTS[provider])}
          </Text>
        ) : null}

        {provider === 'deepseek' || provider === 'siliconflow' || provider === 'openrouter' || provider === 'openai' ? (
          <View style={{ marginTop: 18 }}>
            {provider === 'openai' ? (
              <>
                <SectionTitle
                  title={tr("OpenAI 兼容配置")}
                  action={
                    <Pressable
                      onPress={addOpenAiProfile}
                      hitSlop={8}
                      feedback="ripple"
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 4,
                        height: 28,
                        paddingHorizontal: 8,
                        borderRadius: RADIUS.pill,
                      }}
                    >
                      <Ionicons name="add" size={16} color={theme.colors.primary} />
                      <Text style={{ color: theme.colors.primary, fontSize: 12, fontWeight: '700' }}>
                        {tr("新增")}</Text>
                    </Pressable>
                  }
                />
                <Card style={{ paddingVertical: 4 }}>
                  {settings.openaiProfiles.map((profile, index) => (
                    <OpenAiProfileRow
                      key={profile.id}
                      profile={profile}
                      active={profile.id === activeProfile.id}
                      canDelete={settings.openaiProfiles.length > 1}
                      last={index === settings.openaiProfiles.length - 1}
                      onSelect={() => selectOpenAiProfile(profile.id)}
                      onDelete={() => deleteOpenAiProfile(profile)}
                    />
                  ))}
                </Card>
                <SectionTitle title={tr("当前配置")} />
              </>
            ) : (
              <SectionTitle title={tr("接口配置")} />
            )}
            <Card style={{ gap: 14 }}>
              {provider === 'openai' ? (
                <>
                  <Field
                    label={tr("名称")}
                    value={activeProfile.name}
                    onChangeText={(value) => updateActiveProfile({ name: value })}
                    placeholder={tr("例如：公司代理")}
                    autoCapitalize="none"
                  />
                  <Field
                    label="Base URL"
                    value={activeProfile.baseUrl}
                    onChangeText={(value) => updateActiveProfile({ baseUrl: value })}
                    placeholder="https://api.openai.com/v1"
                    autoCapitalize="none"
                  />
                  <Field
                    label={tr("模型")}
                    value={activeProfile.model}
                    onChangeText={(value) => updateActiveProfile({ model: value })}
                    placeholder="gpt-4o-mini"
                    autoCapitalize="none"
                  />
                </>
              ) : null}
              {provider === 'deepseek' ? (
                <>
                  <Field
                    label={tr("模型")}
                    value={settings.deepseekModel}
                    onChangeText={(value) => patchSettings({ deepseekModel: value })}
                    placeholder="deepseek-flash"
                    autoCapitalize="none"
                  />
                  <SettingRow
                    title={tr("思考模式（深度思考）")}
                    desc={tr("默认关闭。开启后先推理再翻译：速度更慢、费用更高，长句和俚语可能更准")}
                    value={settings.deepseekThinking}
                    onChange={(value) => patchSettings({ deepseekThinking: value })}
                  />
                </>
              ) : null}
              {provider === 'siliconflow' ? (
                <Field
                  label={tr("模型")}
                  value={settings.siliconflowModel}
                  onChangeText={(value) => patchSettings({ siliconflowModel: value })}
                  placeholder="Qwen/Qwen3.5-9B"
                  autoCapitalize="none"
                />
              ) : null}
              {provider === 'openrouter' ? (
                <Field
                  label={tr("模型")}
                  value={settings.openrouterModel}
                  onChangeText={(value) => patchSettings({ openrouterModel: value })}
                  placeholder="openai/gpt-4o-mini"
                  autoCapitalize="none"
                />
              ) : null}
              <Field
                label="API Key"
                value={
                  provider === 'deepseek'
                    ? deepseekKey
                    : provider === 'siliconflow'
                      ? siliconflowKey
                      : provider === 'openrouter'
                        ? openrouterKey
                        : (openaiKeys[activeProfile.id] ?? '')
                }
                onChangeText={
                  provider === 'deepseek'
                    ? setDeepseekKey
                    : provider === 'siliconflow'
                      ? setSiliconflowKey
                      : provider === 'openrouter'
                        ? setOpenrouterKey
                        : (value) =>
                            setOpenaiKeys((keys) => ({
                              ...keys,
                              [activeProfile.id]: value,
                            }))
                }
                placeholder={provider === 'openrouter' ? 'sk-or-…' : 'sk-…'}
                secureTextEntry
                autoCapitalize="none"
              />
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Pressable
                  onPress={test}
                  disabled={testing || saving || !secretsLoaded}
                  style={{
                    flex: 1,
                    height: 44,
                    borderRadius: RADIUS.control,
                    ...CONTINUOUS_CORNER,
                    backgroundColor: theme.colors.surfaceAlt,
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexDirection: 'row',
                    gap: 8,
                    opacity: testing || saving || !secretsLoaded ? 0.6 : 1,
                  }}
                >
                  {testing ? <ActivityIndicator size="small" color={theme.colors.primary} /> : null}
                  <Text style={{ color: theme.colors.text, fontSize: 13, fontWeight: '700' }}>
                    {testing ? tr("正在测试…") : tr("测试连接")}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={saveAndExit}
                  disabled={saving || !secretsLoaded}
                  tone="onColor"
                  style={{
                    flex: 1,
                    height: 44,
                    borderRadius: RADIUS.control,
                    ...CONTINUOUS_CORNER,
                    backgroundColor: theme.colors.primary,
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexDirection: 'row',
                    gap: 8,
                    opacity: saving || !secretsLoaded ? 0.6 : 1,
                  }}
                >
                  {saving ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Ionicons name="checkmark" size={16} color="#FFFFFF" />
                  )}
                  <Text style={{ color: '#FFFFFF', fontSize: 13, fontWeight: '700' }}>
                    {saving ? tr("正在保存…") : tr("保存并退出")}
                  </Text>
                </Pressable>
              </View>
            </Card>
          </View>
        ) : null}

        {provider === 'auto' || provider === 'microsoft' || provider === 'google' || provider === 'google2' || provider === 'system' ? (
          <Pressable
            onPress={test}
            disabled={testing || !secretsLoaded}
            style={{
              marginTop: 18,
              height: 46,
              borderRadius: RADIUS.control,
              ...CONTINUOUS_CORNER,
              borderWidth: StyleSheet.hairlineWidth,
              borderColor: theme.colors.border,
              backgroundColor: theme.colors.card,
              alignItems: 'center',
              justifyContent: 'center',
              flexDirection: 'row',
              gap: 8,
              opacity: testing || !secretsLoaded ? 0.65 : 1,
            }}
          >
            {testing ? <ActivityIndicator size="small" color={theme.colors.primary} /> : <Ionicons name="pulse" size={17} color={theme.colors.primary} />}
            <Text style={{ color: theme.colors.text, fontSize: 13, fontWeight: '700' }}>
              {testing ? tr("正在测试免费接口…") : tr("测试当前免费接口")}
            </Text>
          </Pressable>
        ) : null}

        <SectionTitle title={tr("自动模式顺序")} />
        {showExplainer ? (
          <Text
            style={{
              color: theme.colors.textTertiary,
              fontSize: 11.5,
              lineHeight: 18,
              marginTop: -2,
              marginBottom: 10,
              paddingHorizontal: 4,
            }}
          >
            {tr("自动模式会先查已缓存字幕；没有缓存时按下面顺序尝试，未填 Key 的引擎自动跳过。用箭头调整优先级。")}</Text>
        ) : null}
        <Card style={{ paddingVertical: 6, paddingHorizontal: 10 }}>
          <Text
            style={{
              color: theme.colors.textSecondary,
              fontSize: 12,
              fontWeight: '700',
              paddingVertical: 6,
              paddingHorizontal: 4,
            }}
          >
            {tr("免费引擎")}</Text>
          {settings.autoFreeOrder.map((id, index) => (
            <ProviderOrderRow
              key={id}
              label={tr(PROVIDER_LABELS[id] ?? id)}
              index={index}
              total={settings.autoFreeOrder.length}
              onUp={() => moveFree(id, -1)}
              onDown={() => moveFree(id, 1)}
              last={index === settings.autoFreeOrder.length - 1}
            />
          ))}
        </Card>
        <View style={{ marginTop: 14 }}>
          <Card
            style={{
              paddingVertical: 6,
              paddingHorizontal: 10,
            }}
          >
            <Text
              style={{
                color: theme.colors.textSecondary,
                fontSize: 12,
                fontWeight: '700',
                paddingVertical: 6,
                paddingHorizontal: 4,
              }}
            >
              {tr("付费引擎（仅在“免费失败自动用付费引擎”开启时尝试）")}</Text>
            {settings.autoPaidOrder.map((id, index) => (
              <ProviderOrderRow
                key={id}
                label={tr(PROVIDER_LABELS[id] ?? id)}
                index={index}
                total={settings.autoPaidOrder.length}
                onUp={() => movePaid(id, -1)}
                onDown={() => movePaid(id, 1)}
                last={index === settings.autoPaidOrder.length - 1}
              />
            ))}
          </Card>
        </View>

        <SectionTitle title={tr("翻译策略")} />
        <Card style={{ paddingVertical: 4 }}>
          <SettingRow
            title={tr("免费失败自动用付费引擎")}
            desc={tr("按上面的付费顺序尝试；未填写 Key 的引擎会跳过")}
            value={settings.autoFallbackDeepSeek}
            onChange={(value) => patchSettings({ autoFallbackDeepSeek: value })}
          />
          <View
            style={{
              paddingVertical: 13,
              gap: 10,
              borderBottomWidth: StyleSheet.hairlineWidth,
              borderBottomColor: theme.colors.border,
            }}
          >
            <View>
              <Text style={{ color: theme.colors.text, fontSize: 14, fontWeight: '600' }}>
                {tr("请求超时时间")}
              </Text>
              {showExplainer ? (
                <Text style={{ color: theme.colors.textTertiary, fontSize: 11.5, marginTop: 3 }}>
                  {tr("单次翻译或 AI 请求的最长等待时间")}
                </Text>
              ) : null}
            </View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {REQUEST_TIMEOUT_OPTIONS.map((ms) => {
                const active = requestTimeoutMs === ms;
                return (
                  <Pressable
                    key={ms}
                    tone={active ? 'onColor' : 'surface'}
                    onPress={() => patchSettings({ requestTimeoutMs: ms })}
                    style={{
                      flex: 1,
                      height: 36,
                      borderRadius: RADIUS.control,
                      backgroundColor: active
                        ? theme.colors.primary
                        : theme.colors.surfaceAlt,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Text
                      style={{
                        color: active ? '#FFFFFF' : theme.colors.textSecondary,
                        fontSize: 12,
                        fontWeight: active ? '700' : '500',
                      }}
                    >
                      {tr("{seconds} 秒", { seconds: Math.round(ms / 1000) })}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
          <SettingRow
            title={tr("翻译视频标题")}
            desc={tr("关闭后首页不再翻译标题；开启后按下方模式显示")}
            value={settings.translateTitles}
            onChange={toggleTranslateTitles}
          />
          <View style={{ paddingTop: 13, paddingBottom: 13, gap: 10 }}>
            <View>
              <Text style={{ color: theme.colors.text, fontSize: 14, fontWeight: '600' }}>
                {tr("标题显示方式")}
              </Text>
            </View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {TITLE_MODE_OPTIONS.map((option) => {
                const active = !titleState.effective
                  ? option.id === 'none'
                  : titleState.mode === option.id;
                return (
                  <Pressable
                    key={option.id}
                    tone={active ? 'onColor' : 'surface'}
                    onPress={() => selectTitleMode(option.id)}
                    style={{
                      flex: 1,
                      minHeight: 38,
                      paddingVertical: 6,
                      borderRadius: RADIUS.control,
                      backgroundColor: active
                        ? theme.colors.primary
                        : theme.colors.surfaceAlt,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Text
                      style={{
                        color: active ? '#FFFFFF' : theme.colors.textSecondary,
                        fontSize: 12,
                        fontWeight: active ? '700' : '500',
                      }}
                    >
                      {tr(option.label)}
                    </Text>
                    {showExplainer ? (
                      <Text
                        style={{
                          color: active ? 'rgba(255,255,255,0.82)' : theme.colors.textTertiary,
                          fontSize: 10,
                          marginTop: 2,
                          textAlign: 'center',
                        }}
                      >
                        {tr(option.desc)}
                      </Text>
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          </View>
        </Card>
      </ScrollView>
    </View>
  );
}

function Field({
  label,
  value,
  onChangeText,
  placeholder,
  secureTextEntry,
  autoCapitalize,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  secureTextEntry?: boolean;
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
}) {
  const theme = useAppTheme();
  return (
    <View>
      <Text style={{ color: theme.colors.textSecondary, fontSize: 11.5, fontWeight: '600', marginBottom: 6 }}>
        {label}
      </Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={theme.colors.textTertiary}
        secureTextEntry={secureTextEntry}
        autoCapitalize={autoCapitalize}
        autoCorrect={false}
        style={{
          height: 44,
          borderRadius: RADIUS.control,
          backgroundColor: theme.colors.surfaceAlt,
          paddingHorizontal: 12,
          color: theme.colors.text,
          fontSize: 13,
        }}
      />
    </View>
  );
}

function OpenAiProfileRow({
  profile,
  active,
  canDelete,
  last,
  onSelect,
  onDelete,
}: {
  profile: OpenAiProfile;
  active: boolean;
  canDelete: boolean;
  last?: boolean;
  onSelect: () => void;
  onDelete: () => void;
}) {
  const theme = useAppTheme();
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingVertical: 8,
        borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth,
        borderBottomColor: theme.colors.border,
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={tr("使用 {name}", { name: tr(profile.name || tr("未命名配置")) })}
        feedback="ripple"
        radius={RADIUS.control}
        onPress={onSelect}
        style={{
          flex: 1,
          minWidth: 0,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          paddingVertical: 4,
        }}
      >
        <View
          style={{
            width: 24,
            height: 24,
            borderRadius: RADIUS.pill,
            borderWidth: active ? 0 : 1.5,
            borderColor: theme.colors.borderStrong,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: active ? theme.colors.primary : 'transparent',
          }}
        >
          {active ? (
            <Ionicons name="checkmark" size={14} color="#FFFFFF" />
          ) : null}
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text
            numberOfLines={1}
            style={{
              color: theme.colors.text,
              fontSize: 13,
              fontWeight: active ? '700' : '600',
            }}
          >
            {tr(profile.name || tr("未命名配置"))}
          </Text>
          <Text
            numberOfLines={1}
            style={{
              color: theme.colors.textTertiary,
              fontSize: 10.5,
              marginTop: 2,
            }}
          >
            {profile.model || tr("默认模型")} · {profile.baseUrl || tr("默认端点")}
          </Text>
        </View>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={tr("删除 {name}", { name: tr(profile.name || tr("未命名配置")) })}
        disabled={!canDelete}
        hitSlop={6}
        feedback="ripple"
        onPress={onDelete}
        style={{
          width: 30,
          height: 30,
          borderRadius: RADIUS.pill,
          alignItems: 'center',
          justifyContent: 'center',
          opacity: canDelete ? 1 : 0.3,
        }}
      >
        <Ionicons
          name="trash-outline"
          size={17}
          color={theme.colors.textTertiary}
        />
      </Pressable>
    </View>
  );
}

function ProviderOrderRow({
  label,
  index,
  total,
  onUp,
  onDown,
  last,
}: {
  label: string;
  index: number;
  total: number;
  onUp: () => void;
  onDown: () => void;
  last?: boolean;
}) {
  const theme = useAppTheme();
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingVertical: 8,
        borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth,
        borderBottomColor: theme.colors.border,
      }}
    >
      <View
        style={{
          width: 22,
          height: 22,
          borderRadius: RADIUS.pill,
          backgroundColor: theme.colors.surfaceAlt,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text
          style={{
            color: theme.colors.textSecondary,
            fontSize: 10,
            fontWeight: '700',
          }}
        >
          {index + 1}
        </Text>
      </View>
      <Text
        numberOfLines={1}
        style={{ flex: 1, color: theme.colors.text, fontSize: 13, fontWeight: '600' }}
      >
        {label}
      </Text>
      <OrderArrow
        direction="up"
        label={tr("{label} 上移", { label })}
        disabled={index === 0}
        onPress={onUp}
      />
      <OrderArrow
        direction="down"
        label={tr("{label} 下移", { label })}
        disabled={index === total - 1}
        onPress={onDown}
      />
    </View>
  );
}

function OrderArrow({
  direction,
  label,
  disabled,
  onPress,
}: {
  direction: 'up' | 'down';
  label: string;
  disabled: boolean;
  onPress: () => void;
}) {
  const theme = useAppTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      hitSlop={6}
      feedback="ripple"
      onPress={onPress}
      style={{
        width: 30,
        height: 30,
        borderRadius: RADIUS.pill,
        backgroundColor: theme.colors.surfaceAlt,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: disabled ? 0.35 : 1,
      }}
    >
      <Ionicons
        name={direction === 'up' ? 'chevron-up' : 'chevron-down'}
        size={17}
        color={theme.colors.textSecondary}
      />
    </Pressable>
  );
}

function SettingRow({
  title,
  desc,
  value,
  onChange,
  last,
}: {
  title: string;
  desc: string;
  value: boolean;
  onChange: (value: boolean) => void;
  last?: boolean;
}) {
  const theme = useAppTheme();
  const showExplainer = useShowExplainerCopy();
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 13,
        gap: 12,
        borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth,
        borderBottomColor: theme.colors.border,
      }}
    >
      <View style={{ flex: 1 }}>
        <Text style={{ color: theme.colors.text, fontSize: 14, fontWeight: '600' }}>{title}</Text>
        {showExplainer ? (
          <Text style={{ color: theme.colors.textTertiary, fontSize: 11.5, marginTop: 3 }}>{desc}</Text>
        ) : null}
      </View>
      <SettingSwitch value={value} onValueChange={onChange} />
    </View>
  );
}
