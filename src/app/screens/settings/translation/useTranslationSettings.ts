import { useCallback, useMemo, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { openaiProfileSecretName, type Result } from '@/src/core/foundation';
import {
  PROVIDER_IDS,
  type AutoFreeProviderId,
  type AutoPaidProviderId,
  type OpenAiProfile,
  type ProviderId,
  type Settings,
} from '@/src/core/settings';
import {
  createSecretsSnapshot,
  getOpenAiProfileKey,
  moveAutoOrderItem,
  newOpenAiProfile,
  normalizeOpenAiProfileId,
  openaiBaseUrlError,
  readTranslationSecrets,
  type ProviderHealthSnapshot,
  type TranslationSecrets,
} from '@/src/core/translate/translation';
import { useI18n } from '@/src/app/i18n/useI18n';
import { secrets, settingsStore, translation, useSettings } from '@/src/app/runtime/services';
import { presentError } from '@/src/app/errors/presentError';
import { toast } from '@/src/ui/toast/toast';

export type KeyInputs = {
  deepseek: string;
  siliconflow: string;
  openrouter: string;
  openai: Record<string, string>;
};

const EMPTY_INPUTS: KeyInputs = { deepseek: '', siliconflow: '', openrouter: '', openai: {} };

const snapshot = createSecretsSnapshot({
  secrets,
  getProfiles: () => settingsStore.getSnapshot().settings.openaiProfiles,
});

export function useTranslationSettings() {
  const { t } = useI18n();
  const settings = useSettings((value) => value);
  const [savedKeys, setSavedKeys] = useState<TranslationSecrets | null>(snapshot.peek());
  const [inputs, setInputs] = useState<KeyInputs>(EMPTY_INPUTS);
  const [provider, setProvider] = useState<ProviderId>(settings.provider);
  const [autoFallback, setAutoFallback] = useState(settings.autoFallbackDeepSeek);
  const [freeOrder, setFreeOrder] = useState<AutoFreeProviderId[]>([...settings.autoFreeOrder]);
  const [paidOrder, setPaidOrder] = useState<AutoPaidProviderId[]>([...settings.autoPaidOrder]);
  const [deepseekThinking, setDeepseekThinking] = useState(settings.deepseekThinking);
  const [timeoutMs, setTimeoutMs] = useState(settings.requestTimeoutMs);
  const [deepseekModel, setDeepseekModel] = useState(settings.deepseekModel);
  const [siliconflowModel, setSiliconflowModel] = useState(settings.siliconflowModel);
  const [openrouterModel, setOpenrouterModel] = useState(settings.openrouterModel);
  const [profiles, setProfiles] = useState<OpenAiProfile[]>(settings.openaiProfiles);
  const [profileId, setProfileId] = useState(settings.openaiProfileId);
  const [health, setHealth] = useState<ProviderHealthSnapshot[]>([]);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState<ProviderId | ''>('');

  const refreshHealth = useCallback(() => {
    setHealth(translation.gate.listHealth([...PROVIDER_IDS]));
  }, []);

  useFocusEffect(
    useCallback(() => {
      refreshHealth();
      let active = true;
      void snapshot
        .read()
        .then((value) => {
          if (active) setSavedKeys(value);
        })
        .catch(() => undefined);
      return () => {
        active = false;
      };
    }, [refreshHealth]),
  );

  const activeProfile = useMemo(
    () => profiles.find((item) => item.id === profileId) ?? profiles[0],
    [profiles, profileId],
  );

  const hasSavedKey = useCallback(
    (id: 'deepseek' | 'siliconflow' | 'openrouter' | 'openai', profile?: string): boolean => {
      if (!savedKeys) return false;
      if (id === 'openai') return Boolean(savedKeys.openai[profile ?? '']);
      return Boolean(savedKeys[id]);
    },
    [savedKeys],
  );

  const setKeyInput = (id: 'deepseek' | 'siliconflow' | 'openrouter', value: string) => {
    setInputs((prev) => ({ ...prev, [id]: value }));
  };

  const setOpenAiKeyInput = (id: string, value: string) => {
    setInputs((prev) => ({ ...prev, openai: { ...prev.openai, [id]: value } }));
  };

  const clearSavedKey = async (
    id: 'deepseek' | 'siliconflow' | 'openrouter' | 'openai',
    profile?: string,
  ) => {
    if (id === 'openai') {
      if (!profile) return;
      await secrets.deleteSecret(openaiProfileSecretName(profile));
      setSavedKeys((prev) => {
        if (!prev) return prev;
        const nextOpenai = { ...prev.openai };
        delete nextOpenai[profile];
        return { ...prev, openai: nextOpenai };
      });
      return;
    }
    await secrets.deleteSecret(id);
    setSavedKeys((prev) => (prev ? { ...prev, [id]: '' } : prev));
  };

  const moveFree = (index: number, delta: -1 | 1) => {
    setFreeOrder((prev) => moveAutoOrderItem(prev, index, index + delta));
  };

  const movePaid = (index: number, delta: -1 | 1) => {
    setPaidOrder((prev) => moveAutoOrderItem(prev, index, index + delta));
  };

  const updateProfile = (id: string, patch: Partial<OpenAiProfile>) => {
    setProfiles((prev) => prev.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  };

  const addProfile = () => {
    const next = newOpenAiProfile(profiles.length);
    setProfiles((prev) => [...prev, next]);
    setProfileId(next.id);
  };

  const deleteProfile = async (id: string) => {
    if (profiles.length <= 1) {
      toast.info(t('settings.profileDeleteMin'));
      return;
    }
    const next = profiles.filter((item) => item.id !== id);
    setProfiles(next);
    setProfileId((current) => normalizeOpenAiProfileId(current === id ? '' : current, next));
    await secrets.deleteSecret(openaiProfileSecretName(id));
    setSavedKeys((prev) => {
      if (!prev) return prev;
      const nextOpenai = { ...prev.openai };
      delete nextOpenai[id];
      return { ...prev, openai: nextOpenai };
    });
  };

  const save = async (): Promise<boolean> => {
    for (const profile of profiles) {
      const urlError = openaiBaseUrlError(profile.baseUrl);
      if (urlError) {
        toast.error(urlError);
        return false;
      }
      if (!profile.name.trim()) {
        toast.error(t('settings.profileNameRequired'));
        return false;
      }
    }
    setSaving(true);
    try {
      const patch: Partial<Settings> = {
        provider,
        autoFallbackDeepSeek: autoFallback,
        autoFreeOrder: freeOrder,
        autoPaidOrder: paidOrder,
        deepseekThinking,
        requestTimeoutMs: timeoutMs,
        deepseekModel: deepseekModel.trim(),
        siliconflowModel: siliconflowModel.trim(),
        openrouterModel: openrouterModel.trim(),
        openaiProfiles: profiles.map((item) => ({
          ...item,
          name: item.name.trim(),
          baseUrl: item.baseUrl.trim(),
          model: item.model.trim(),
        })),
        openaiProfileId: normalizeOpenAiProfileId(profileId, profiles),
      };
      const result = await settingsStore.patch(patch);
      if (!result.ok) {
        toast.error(t('settings.saveFailed', { message: presentError(result.error, t).message }));
        return false;
      }
      for (const id of ['deepseek', 'siliconflow', 'openrouter'] as const) {
        const value = inputs[id].trim();
        if (value) await secrets.setSecret(id, value);
      }
      for (const [id, value] of Object.entries(inputs.openai)) {
        const trimmed = value.trim();
        if (trimmed) await secrets.setSecret(openaiProfileSecretName(id), trimmed);
      }
      const refreshed = await readTranslationSecrets(secrets, patch.openaiProfiles ?? profiles);
      snapshot.cache(refreshed);
      setSavedKeys(refreshed);
      setInputs(EMPTY_INPUTS);
      toast.success(t('settings.saved'));
      return true;
    } finally {
      setSaving(false);
    }
  };

  const testEngine = async (target: ProviderId): Promise<Result<string>> => {
    setTesting(target);
    const result = await translation.testTranslation(target);
    setTesting('');
    refreshHealth();
    if (result.ok) {
      toast.success(t('settings.testSuccess', { message: result.value }));
    } else {
      toast.error(t('settings.testFailed', { message: presentError(result.error, t).message }));
    }
    return result;
  };

  const healthFor = (id: ProviderId): ProviderHealthSnapshot | undefined =>
    health.find((item) => item.provider === id);

  return {
    settings,
    savedKeys,
    inputs,
    provider,
    setProvider,
    autoFallback,
    setAutoFallback,
    freeOrder,
    paidOrder,
    moveFree,
    movePaid,
    deepseekThinking,
    setDeepseekThinking,
    timeoutMs,
    setTimeoutMs,
    deepseekModel,
    setDeepseekModel,
    siliconflowModel,
    setSiliconflowModel,
    openrouterModel,
    setOpenrouterModel,
    profiles,
    profileId,
    setProfileId,
    activeProfile,
    updateProfile,
    addProfile,
    deleteProfile,
    healthFor,
    saving,
    testing,
    hasSavedKey,
    setKeyInput,
    setOpenAiKeyInput,
    clearSavedKey,
    save,
    testEngine,
    getOpenAiKey: (id: string) => getOpenAiProfileKey(secrets, id),
  };
}
