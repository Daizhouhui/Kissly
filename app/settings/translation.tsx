import { Ionicons } from '@expo/vector-icons';
import { useSettingsBack } from '../../src/ui/settings-shell-nav';
import { ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Gesture, GestureDetector, ScrollView } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { PROVIDER_HINTS } from '../../src/core/defaults';
import {
  REQUEST_TIMEOUT_OPTIONS,
  resolveRequestTimeoutMs,
} from '../../src/core/requestTimeout';
import { getSecret, openaiProfileSecretName, setSecret } from '../../src/core/secrets';
import { useAppStore } from '../../src/core/store';
import {
  OpenAiProfile,
  ProviderId,
} from '../../src/core/types';
import { testTranslation } from '../../src/core/translate';
import { moveAutoOrderItem } from '../../src/core/translate/autoOrder';
import {
  computeEngineDomSlots,
  shiftedDragSlot,
} from '../../src/core/translate/dragLayout';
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
import { AppPressable, triggerHaptic } from '../../src/ui/app-pressable';
import { Card, NavHeader, SectionTitle, SettingSwitch } from '../../src/ui/components';
import { useShowExplainerCopy } from '../../src/ui/explainer-copy';
import { useAppTheme } from '../../src/ui/theme';
import { tr } from '../../src/core/i18n';
import { useI18n } from '../../src/ui/use-i18n';


const Pressable = AppPressable;

/**
 * 密钥走系统安全存储，一次读取要 100~300ms。页面挂载后才读，就会出现
 * "先整页 45% 灰、过一会儿全部同时变亮"的跳变，看起来就像内容硬塞进来。
 *
 * 这里做进程内快照：冷启动空闲时预热一次（见 settings-shell 的
 * warmSettingsArea），之后打开本页直接用缓存渲染，不再有灰→亮的抖动。
 */
type TranslationSecrets = {
  deepseek: string;
  siliconflow: string;
  openrouter: string;
  openai: Record<string, string>;
};

let secretsSnapshot: TranslationSecrets | null = null;
let secretsPending: Promise<TranslationSecrets> | null = null;

function readTranslationSecrets(): Promise<TranslationSecrets> {
  if (secretsSnapshot) return Promise.resolve(secretsSnapshot);
  if (secretsPending) return secretsPending;
  const profiles = useAppStore.getState().settings.openaiProfiles;
  secretsPending = Promise.all([
    getSecret('deepseek'),
    getSecret('siliconflow'),
    getSecret('openrouter'),
    Promise.all(
      profiles.map(
        async (profile) => [profile.id, await getOpenAiProfileKey(profile.id)] as const
      )
    ),
  ]).then(([deepseek, siliconflow, openrouter, profileEntries]) => {
    secretsSnapshot = {
      deepseek,
      siliconflow,
      openrouter,
      openai: Object.fromEntries(profileEntries),
    };
    secretsPending = null;
    return secretsSnapshot;
  });
  return secretsPending;
}

/** 冷启动空闲时预热，避免第一次打开"翻译引擎"时的灰→亮跳变。 */
export function warmTranslationSecrets() {
  void readTranslationSecrets().catch(() => {});
}

const ENGINE_ROW_HEIGHT = 56;
const ENGINE_ROW_HEIGHT_EXPLAINER = 64;
const ENGINE_HANDLE_WIDTH = 38;
const ENGINE_REST_DURATION = 170;

const DRAG_IDLE_OWNER = -1;
const ENGINE_DRAG_SPRING = {
  damping: 28,
  stiffness: 420,
  mass: 0.65,
};

const clampValue = (value: number, min: number, max: number) => {
  'worklet';
  return Math.max(min, Math.min(max, value));
};

const triggerReorderTick = () => {
  triggerHaptic('tiny');
};

type EngineListLayout = {
  owner: number;
  from: number;
  to: number;
  slots: number[];
  height: number;
};

type EngineDragShared = {
  layout: SharedValue<EngineListLayout>;
  deltaY: SharedValue<number>;
};

/**
 * 拖动排序容器：固定 DOM 顺序，业务顺序/拖动状态统一放在一个 shared value 快照里。
 * 拖动与提交只发布新快照，避免 JS effect 与 UI 线程各自写行偏移导致残留错位。
 */
function SortableEngineList({
  engines,
  rowHeight,
  onReorder,
  onDragActiveChange,
  renderItem,
}: {
  engines: Engine[];
  rowHeight: number;
  onReorder: (from: number, to: number) => void;
  onDragActiveChange: (dragging: boolean) => void;
  renderItem: (
    engine: Engine,
    options: { index: number; handle: ReactNode }
  ) => ReactNode;
}) {
  const [draggingIndex, setDraggingIndex] = useState<number | null>(null);
  const restTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onReorderRef = useRef(onReorder);
  onReorderRef.current = onReorder;
  const onDragActiveChangeRef = useRef(onDragActiveChange);
  onDragActiveChangeRef.current = onDragActiveChange;

  // 行组件挂载后固定 DOM 顺序，拖动换位只用 translateY 表现，
  // 松手时不再让 React 重排子视图，避免整组引擎行同时闪一帧。
  const domOrderRef = useRef(engines);
  const signatureRef = useRef(engines.map((engine) => engine.id).sort().join('|'));
  const signature = engines.map((engine) => engine.id).sort().join('|');
  if (signature !== signatureRef.current) {
    signatureRef.current = signature;
    domOrderRef.current = engines;
  }
  const domEngines = domOrderRef.current;
  const slotById = useMemo(() => {
    const map = new Map<ProviderId, number>();
    engines.forEach((engine, index) => map.set(engine.id, index));
    return map;
  }, [engines]);
  const committedSlots = useMemo(
    () =>
      computeEngineDomSlots(
        domEngines.map((engine) => engine.id),
        engines.map((engine) => engine.id)
      ),
    [domEngines, engines]
  );
  const slotsSignature = committedSlots.join(',');

  const layout = useSharedValue<EngineListLayout>({
    owner: DRAG_IDLE_OWNER,
    from: -1,
    to: -1,
    slots: committedSlots,
    height: rowHeight,
  });
  const deltaY = useSharedValue(0);
  const drag = useMemo<EngineDragShared>(
    () => ({ layout, deltaY }),
    [layout, deltaY]
  );

  const clearRestTimer = useCallback(() => {
    if (restTimerRef.current) {
      clearTimeout(restTimerRef.current);
      restTimerRef.current = null;
    }
  }, []);

  useEffect(() => clearRestTimer, [clearRestTimer]);

  // 提交新顺序（或取消拖动）后，用一个原子快照同时归位拖动态并发布新槽位，
  // UI 线程据此把每一行的偏移直接对齐到新槽位，不会再留下旧偏移。
  useLayoutEffect(() => {
    if (draggingIndex !== null) return;
    layout.value = {
      owner: DRAG_IDLE_OWNER,
      from: -1,
      to: -1,
      slots: committedSlots,
      height: rowHeight,
    };
    deltaY.value = 0;
  }, [draggingIndex, slotsSignature, rowHeight, layout, deltaY]);

  const startDrag = useCallback((index: number) => {
    clearRestTimer();
    setDraggingIndex(index);
    onDragActiveChangeRef.current(true);
  }, [clearRestTimer]);

  const finishDrag = useCallback((startIndex: number, targetIndex: number) => {
    setDraggingIndex(null);
    onDragActiveChangeRef.current(false);
    if (
      startIndex < 0 ||
      targetIndex < 0 ||
      startIndex === targetIndex
    ) {
      return;
    }
    onReorderRef.current(startIndex, targetIndex);
  }, []);

  // 松手后先把被拖行用 withTiming 落回目标槽位，等它停稳再提交新顺序，
  // 避免「松手瞬间归位 + 数据重排」叠加成闪一下的跳帧。
  const settleDrag = useCallback((startIndex: number, targetIndex: number) => {
    clearRestTimer();
    restTimerRef.current = setTimeout(() => {
      restTimerRef.current = null;
      finishDrag(startIndex, targetIndex);
    }, ENGINE_REST_DURATION);
  }, [clearRestTimer, finishDrag]);

  return (
    <View>
      {domEngines.map((engine, domIndex) => (
        <SortableEngineRow
          key={engine.id}
          domIndex={domIndex}
          slot={slotById.get(engine.id) ?? domIndex}
          rowHeight={rowHeight}
          drag={drag}
          onDragStart={startDrag}
          onDragEnd={settleDrag}
        >
          {(handle) =>
            renderItem(engine, {
              index: slotById.get(engine.id) ?? domIndex,
              handle,
            })
          }
        </SortableEngineRow>
      ))}
    </View>
  );
}

function SortableEngineRow({
  domIndex,
  slot,
  rowHeight,
  drag,
  onDragStart,
  onDragEnd,
  children,
}: {
  domIndex: number;
  slot: number;
  rowHeight: number;
  drag: EngineDragShared;
  onDragStart: (index: number) => void;
  onDragEnd: (from: number, to: number) => void;
  children: (handle: ReactNode) => ReactNode;
}) {
  const theme = useAppTheme();
  const { layout, deltaY } = drag;
  // slot / rowHeight 只作为首次挂载时的初始偏移；之后位置由 layout 快照驱动。
  const offsetY = useSharedValue((slot - domIndex) * rowHeight);
  const startY = useSharedValue(0);

  // 被拖行每帧直接由 deltaY 驱动；其余行只监听 layout 快照变化，
  // 目标槽位改变时启动一次弹簧，不会因手指每帧移动而反复重启动画。
  useAnimatedReaction(
    () => {
      const state = layout.value;
      return state.owner === domIndex && state.from >= 0
        ? deltaY.value
        : null;
    },
    (delta) => {
      if (delta === null) return;
      const state = layout.value;
      if (state.owner !== domIndex || state.from < 0) return;
      offsetY.value = (state.from - domIndex) * state.height + delta;
    }
  );

  useAnimatedReaction(
    () => layout.value,
    (state) => {
      const height = state.height;
      const slot = state.slots[domIndex] ?? domIndex;
      if (state.owner === DRAG_IDLE_OWNER || state.from < 0) {
        const target = (slot - domIndex) * height;
        if (offsetY.value !== target) offsetY.value = target;
        return;
      }
      if (state.owner === domIndex) return;
      const slotNow = shiftedDragSlot(slot, state.from, state.to);
      const target = (slotNow - domIndex) * height;
      if (offsetY.value === target) return;
      offsetY.value = withSpring(target, ENGINE_DRAG_SPRING);
    }
  );

  const rowStyle = useAnimatedStyle(() => {
    const state = layout.value;
    const dragging = state.owner === domIndex && state.from >= 0;
    if (dragging) {
      return {
        transform: [{ translateY: offsetY.value }, { scale: 1.015 }],
        zIndex: 20,
        elevation: 8,
        shadowColor: '#000',
        shadowOpacity: 0.18,
        shadowRadius: 10,
        shadowOffset: { width: 0, height: 5 },
      };
    }
    return {
      transform: [{ translateY: offsetY.value }],
      zIndex: 0,
      elevation: 0,
    };
  });

  const gesture = useMemo(
    () =>
      Gesture.Pan()
        .minDistance(0)
        .maxPointers(1)
        .shouldCancelWhenOutside(false)
        .onBegin((event) => {
          const state = layout.value;
          if (state.owner !== DRAG_IDLE_OWNER || state.from >= 0) return;
          const slot = state.slots[domIndex];
          if (slot === undefined || slot < 0) return;
          startY.value = event.absoluteY;
          deltaY.value = 0;
          layout.value = {
            ...state,
            owner: domIndex,
            from: slot,
            to: slot,
          };
          scheduleOnRN(triggerReorderTick);
          scheduleOnRN(onDragStart, slot);
        })
        .onUpdate((event) => {
          const state = layout.value;
          if (state.owner !== domIndex || state.from < 0) return;
          const from = state.from;
          const count = state.slots.length;
          const height = state.height;
          const min = -from * height;
          const max = (count - 1 - from) * height;
          const delta = clampValue(
            event.absoluteY - startY.value,
            min,
            max
          );
          deltaY.value = delta;
          const target = clampValue(
            from + Math.round(delta / height),
            0,
            count - 1
          );
          if (target !== state.to) {
            layout.value = { ...state, to: target };
            scheduleOnRN(triggerReorderTick);
          }
        })
        .onFinalize((_event, success) => {
          const state = layout.value;
          if (state.owner !== domIndex || state.from < 0) return;
          const from = state.from;
          const height = state.height;
          if (!success) {
            layout.value = { ...state, to: from };
            deltaY.value = withTiming(0, {
              duration: 140,
              easing: Easing.out(Easing.cubic),
            });
            scheduleOnRN(onDragEnd, from, from);
            return;
          }
          const target = state.to;
          deltaY.value = withTiming((target - from) * height, {
            duration: 160,
            easing: Easing.out(Easing.cubic),
          });
          scheduleOnRN(onDragEnd, from, target);
        }),
    [deltaY, domIndex, layout, onDragEnd, onDragStart, startY]
  );

  return (
    <Animated.View style={[{ height: rowHeight }, rowStyle]}>
      {children(
        <GestureDetector gesture={gesture}>
          <View
            collapsable={false}
            accessible
            accessibilityLabel={tr("拖动排序手柄")}
            style={{
              width: ENGINE_HANDLE_WIDTH,
              height: rowHeight,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Ionicons
              name="reorder-three-outline"
              size={22}
              color={theme.colors.textTertiary}
            />
          </View>
        </GestureDetector>
      )}
    </Animated.View>
  );
}

type Engine = {
  id: ProviderId;
  title: string;
  desc: string;
  icon: any;
  color: string;
};

const FREE: Engine[] = [
  {
    id: 'auto',
    title: '自动',
    desc: '已缓存优先 · 免费/付费顺序可调',
    icon: 'flash',
    color: '#7C5CFF',
  },
  {
    id: 'google',
    title: 'Google',
    desc: '网页免费接口 · 国内需代理',
    icon: 'logo-google',
    color: '#EA4335',
  },
  {
    id: 'system',
    title: '系统内置',
    desc: 'ML Kit 离线翻译 · 首次下载语言包',
    icon: 'phone-portrait-outline',
    color: '#7C5CFF',
  },
  {
    id: 'microsoft',
    title: 'Microsoft',
    desc: 'Edge 免费接口 · 无需 Key',
    icon: 'logo-windows',
    color: '#2563EB',
  },
  {
    id: 'google2',
    title: 'Google 备用',
    desc: '内置公共预设 · 自动链最后兜底，也可手动选择',
    icon: 'logo-google',
    color: '#34A853',
  },
];

const AI: Engine[] = [
  {
    id: 'deepseek',
    title: 'DeepSeek',
    desc: '字幕翻译质量最好，按 token 计费',
    icon: 'sparkles',
    color: '#12B886',
  },
  {
    id: 'siliconflow',
    title: 'SiliconFlow',
    desc: '国内直连，可选免费模型',
    icon: 'layers',
    color: '#7C5CFF',
  },
  {
    id: 'openrouter',
    title: 'OpenRouter',
    desc: '聚合多家模型，需 OpenRouter Key',
    icon: 'git-network',
    color: '#FF7A45',
  },
  {
    id: 'openai',
    title: 'OpenAI 兼容',
    desc: '可保存多套 Base URL、模型和 Key',
    icon: 'chatbubble-ellipses',
    color: '#111827',
  },
];


export default function TranslationSettingsScreen() {
  useI18n();
  const theme = useAppTheme();
  const settingsBack = useSettingsBack();
  const settings = useAppStore((state) => state.settings);
  const showExplainer = useShowExplainerCopy();
  const patchSettings = useAppStore((state) => state.patchSettings);
  const [provider, setProvider] = useState<ProviderId>(settings.provider);
  const [deepseekKey, setDeepseekKey] = useState(secretsSnapshot?.deepseek ?? '');
  const [siliconflowKey, setSiliconflowKey] = useState(secretsSnapshot?.siliconflow ?? '');
  const [openrouterKey, setOpenrouterKey] = useState(secretsSnapshot?.openrouter ?? '');
  const [openaiKeys, setOpenaiKeys] = useState<Record<string, string>>(
    secretsSnapshot?.openai ?? {}
  );
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [systemAvailable, setSystemAvailable] = useState(false);
  const [secretsLoaded, setSecretsLoaded] = useState(Boolean(secretsSnapshot));
  const [gateTick, setGateTick] = useState(0);
  const [dragging, setDragging] = useState(false);
  const activeProfile = activeOpenAiProfile(settings);
  const requestTimeoutMs = resolveRequestTimeoutMs(settings);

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
    readTranslationSecrets().then((secrets) => {
      if (!active) return;
      setDeepseekKey(secrets.deepseek);
      setSiliconflowKey(secrets.siliconflow);
      setOpenrouterKey(secrets.openrouter);
      setOpenaiKeys(secrets.openai);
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

  const reorderFree = (from: number, to: number) => {
    const order = useAppStore.getState().settings.autoFreeOrder;
    patchSettings({ autoFreeOrder: moveAutoOrderItem(order, from, to) });
  };

  const reorderPaid = (from: number, to: number) => {
    const order = useAppStore.getState().settings.autoPaidOrder;
    patchSettings({ autoPaidOrder: moveAutoOrderItem(order, from, to) });
  };

  const updateActiveProfile = (patch: Partial<OpenAiProfile>) => {
    const current = useAppStore.getState().settings;
    const active = activeOpenAiProfile(current);
    const profiles = current.openaiProfiles.map((profile) =>
      profile.id === active.id ? { ...profile, ...patch } : profile
    );
    patchSettings({ openaiProfiles: profiles });
  };

  const selectOpenAiProfile = (id: string) => {
    const current = useAppStore.getState().settings;
    const profile = current.openaiProfiles.find((item) => item.id === id);
    if (!profile) return;
    patchSettings({ openaiProfileId: profile.id });
  };

  const addOpenAiProfile = () => {
    const current = useAppStore.getState().settings;
    const profiles = normalizeOpenAiProfiles(current.openaiProfiles);
    const profile = newOpenAiProfile(profiles.length);
    const next = [...profiles, profile];
    patchSettings({
      openaiProfiles: next,
      openaiProfileId: profile.id,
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
      patchSettings({ provider });
      // 保存后同步刷新进程内快照，重新进入本页不会读到旧密钥。
      secretsSnapshot = {
        deepseek: deepseekKey.trim(),
        siliconflow: siliconflowKey.trim(),
        openrouter: openrouterKey.trim(),
        openai: Object.fromEntries(
          settings.openaiProfiles.map((profile) => [
            profile.id,
            (openaiKeys[profile.id] ?? '').trim(),
          ])
        ),
      };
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
    if (await persistKeys()) settingsBack();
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

  const rowHeight = showExplainer ? ENGINE_ROW_HEIGHT_EXPLAINER : ENGINE_ROW_HEIGHT;

  const renderEngineRow = (
    engine: Engine,
    options: { last: boolean; handle: ReactNode | null }
  ) => {
    const active = provider === engine.id;
    const health = healthByProvider.get(engine.id);
    const cooling = Boolean(health?.cooling);
    const showStatus = cooling || (secretsLoaded && !hasKeyForEngine(engine.id));
    return (
      <View
        key={engine.id}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          height: rowHeight,
          backgroundColor: active ? theme.colors.primarySoft : theme.colors.card,
          borderBottomWidth: options.last ? 0 : StyleSheet.hairlineWidth,
          borderBottomColor: theme.colors.border,
        }}
      >
        <Pressable
          feedback="ripple"
          radius={0}
          onPress={() => selectProvider(engine.id)}
          disabled={preparing}
          style={{
            flex: 1,
            height: rowHeight,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 11,
            paddingLeft: 12,
            paddingRight: 8,
            opacity: preparing ? 0.85 : 1,
          }}
        >
          <View
            style={{
              width: 36,
              height: 36,
              borderRadius: RADIUS.control,
              backgroundColor: `${engine.color}14`,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {preparing && engine.id === 'system' ? (
              <ActivityIndicator size="small" color={engine.color} />
            ) : (
              <Ionicons name={engine.icon} size={18} color={engine.color} />
            )}
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Text
                numberOfLines={1}
                style={{
                  flexShrink: 1,
                  color: theme.colors.text,
                  fontSize: 15,
                  lineHeight: 20,
                  fontWeight: '700',
                }}
              >
                {tr(engine.title)}
              </Text>
              {active ? (
                <View
                  style={{
                    paddingHorizontal: 6,
                    paddingVertical: 2,
                    borderRadius: RADIUS.badge,
                    backgroundColor: theme.colors.primary,
                  }}
                >
                  <Text
                    numberOfLines={1}
                    style={{
                      color: theme.colors.onPrimary,
                      fontSize: 10,
                      lineHeight: 13,
                      fontWeight: '700',
                    }}
                  >
                    {tr("当前使用")}</Text>
                </View>
              ) : null}
            </View>
            {showStatus ? (
              <Text
                numberOfLines={1}
                style={{
                  color: cooling ? theme.colors.warning : theme.colors.textTertiary,
                  fontSize: 11,
                  lineHeight: 15,
                  fontWeight: cooling ? '700' : '400',
                  marginTop: 2,
                }}
              >
                {cooling
                  ? `${tr("冷却中 ·")}${Math.ceil((health?.cooldownRemainingMs ?? 0) / 1000)}${tr("s 后恢复")}`
                  : tr("未配置 Key")}
              </Text>
            ) : showExplainer ? (
              <Text
                numberOfLines={1}
                style={{
                  color: theme.colors.textTertiary,
                  fontSize: 11.5,
                  lineHeight: 16,
                  marginTop: 2,
                }}
              >
                {tr(engine.desc)}
              </Text>
            ) : null}
          </View>
        </Pressable>
        {options.handle ?? <View style={{ width: ENGINE_HANDLE_WIDTH }} />}
      </View>
    );
  };

  const engineCardStyle = {
    backgroundColor: theme.colors.card,
    borderRadius: RADIUS.card,
    ...CONTINUOUS_CORNER,
    overflow: 'hidden' as const,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.border,
  };

  const autoEngine = FREE.find((engine) => engine.id === 'auto')!;
  const systemEngine = FREE.find((engine) => engine.id === 'system');
  const showSystemEngine = Boolean(systemEngine && systemAvailable);
  const sortableFreeEngines = settings.autoFreeOrder
    .map((id) => FREE.find((engine) => engine.id === id))
    .filter((engine): engine is Engine => Boolean(engine));
  const sortablePaidEngines = settings.autoPaidOrder
    .map((id) => AI.find((engine) => engine.id === id))
    .filter((engine): engine is Engine => Boolean(engine));

  return (
    <View style={{ flex: 1, backgroundColor: 'transparent' }}>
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
        scrollEnabled={!dragging}
        bounces={!dragging}
      >
        <SectionTitle title={tr("免费引擎")} />
        <View style={engineCardStyle}>
          {renderEngineRow(autoEngine, { last: false, handle: null })}
          <SortableEngineList
            engines={sortableFreeEngines}
            rowHeight={rowHeight}
            onReorder={reorderFree}
            onDragActiveChange={setDragging}
            renderItem={(engine, { index, handle }) =>
              renderEngineRow(engine, {
                last:
                  !showSystemEngine && index === sortableFreeEngines.length - 1,
                handle,
              })
            }
          />
          {showSystemEngine && systemEngine
            ? renderEngineRow(systemEngine, { last: true, handle: null })
            : null}
        </View>

        <SectionTitle title={tr("高级引擎")} />
        <View style={engineCardStyle}>
          <SortableEngineList
            engines={sortablePaidEngines}
            rowHeight={rowHeight}
            onReorder={reorderPaid}
            onDragActiveChange={setDragging}
            renderItem={(engine, { index, handle }) =>
              renderEngineRow(engine, {
                last: index === sortablePaidEngines.length - 1,
                handle,
              })
            }
          />
        </View>

        {showExplainer ? (
          <Text style={{ color: theme.colors.textTertiary, fontSize: 11, lineHeight: 17, marginTop: 8, paddingHorizontal: 4 }}>
            {tr("自动模式先查已缓存字幕，再按上方列表顺序尝试（未填 Key 的自动跳过，拖动右侧手柄调整优先级）；付费引擎仅在开启“免费失败自动用付费引擎”时尝试。")}</Text>
        ) : null}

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
                    <ActivityIndicator size="small" color={theme.colors.onPrimary} />
                  ) : (
                    <Ionicons name="checkmark" size={16} color={theme.colors.onPrimary} />
                  )}
                  <Text style={{ color: theme.colors.onPrimary, fontSize: 13, fontWeight: '700' }}>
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
                        color: active ? theme.colors.onPrimary : theme.colors.textSecondary,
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
            <Ionicons name="checkmark" size={14} color={theme.colors.onPrimary} />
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
