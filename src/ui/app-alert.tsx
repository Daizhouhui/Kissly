import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Animated,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import type { AlertButton, AlertOptions } from 'react-native';

import { AppPressable } from './app-pressable';
import { MOTION } from './motionSystem';
import { RADIUS } from '../tokens';
import { useAppTheme } from './theme';
import { tr } from '../../src/core/i18n';
import { useI18n } from '../../src/ui/use-i18n';


type DialogConfig = {
  title: string;
  message?: string;
  buttons: AlertButton[];
};

type Presenter = (config: DialogConfig) => void;

let presenter: Presenter | null = null;

function normalizeButtons(buttons?: AlertButton[]): AlertButton[] {
  if (buttons?.length) return buttons;
  return [{ text: tr("确定"), style: 'default' }];
}

/**
 * Android's native Alert is visually detached from the rest of Kissly.
 * iOS keeps its native alert; Android/web use the rounded card below.
 */
export const appAlert = {
  alert(title: string, message?: string, buttons?: AlertButton[], options?: AlertOptions) {
    if (Platform.OS === 'ios') {
      Alert.alert(title, message, buttons, options);
      return;
    }
    const config = {
      title,
      message,
      buttons: normalizeButtons(buttons),
    };
    if (presenter) {
      presenter(config);
      return;
    }
    Alert.alert(title, message, buttons, options);
  },
};

export function AppAlertHost() {
  const theme = useAppTheme();
  const { width } = useWindowDimensions();
  const [config, setConfig] = useState<DialogConfig | null>(null);
  /** 0 = 收起，1 = 完全展开。遮罩与卡片共用同一条值，保证同时起落。 */
  const reveal = useRef(new Animated.Value(0)).current;
  const closing = useRef(false);

  useEffect(() => {
    presenter = (next) => {
      closing.current = false;
      reveal.setValue(0);
      setConfig(next);
      Animated.timing(reveal, {
        toValue: 1,
        duration: MOTION.duration.standard,
        easing: MOTION.easing.entrance,
        useNativeDriver: true,
      }).start();
    };
    return () => {
      presenter = null;
    };
  }, [reveal]);

  /** 先播退场再卸载，避免对话框"啪"地消失。 */
  const animateOut = useCallback(
    (done: () => void) => {
      if (closing.current) return;
      closing.current = true;
      Animated.timing(reveal, {
        toValue: 0,
        duration: MOTION.duration.exit,
        easing: MOTION.easing.exit,
        useNativeDriver: true,
      }).start(({ finished }) => {
        closing.current = false;
        if (finished) done();
      });
    },
    [reveal]
  );

  const cancelButton = useMemo(
    () => config?.buttons.find((button) => button.style === 'cancel'),
    [config]
  );

  const close = (button?: AlertButton) => {
    animateOut(() => {
      setConfig(null);
      if (button?.onPress) {
        // Let the modal disappear before a navigation/confirmation side effect.
        setTimeout(button.onPress, 0);
      }
    });
  };

  const dismiss = () => {
    if (!config) return;
    if (cancelButton) {
      close(cancelButton);
      return;
    }
    close();
  };

  if (!config) return null;

  const destructive = config.buttons.some((button) => button.style === 'destructive');
  const isSingle = config.buttons.length === 1;
  const cardWidth = Math.min(348, width - 48);

  return (
    <Modal
      visible
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={dismiss}
    >
      <Pressable style={styles.mask} onPress={dismiss}>
        {/* 遮罩单独动画：卡片缩放时遮罩只做淡入淡出，两者共用一个进度值。 */}
        <Animated.View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: theme.colors.overlay, opacity: reveal },
          ]}
        />
        <Pressable onPress={() => {}}>
          <Animated.View
            style={[
              styles.card,
              {
                width: cardWidth,
                backgroundColor: theme.colors.card,
                borderColor: theme.colors.border,
                opacity: reveal,
                transform: [
                  {
                    scale: reveal.interpolate({
                      inputRange: [0, 1],
                      outputRange: [0.96, 1],
                    }),
                  },
                  {
                    translateY: reveal.interpolate({
                      inputRange: [0, 1],
                      outputRange: [6, 0],
                    }),
                  },
                ],
              },
              theme.shadow.floating,
            ]}
          >
          <View style={styles.copy}>
            <Text style={[styles.title, { color: theme.colors.text }]}>{config.title}</Text>
            {config.message ? (
              <Text style={[styles.message, { color: theme.colors.textSecondary }]}>
                {config.message}
              </Text>
            ) : null}
          </View>

          <View style={[styles.actions, !isSingle && styles.actionsRow]}>
            {config.buttons.map((button, index) => {
              const isCancel = button.style === 'cancel';
              const isDestructive = button.style === 'destructive';
              const background = isDestructive
                ? theme.dark
                  ? 'rgba(255,123,114,0.14)'
                  : '#FCEBEA'
                : isCancel
                  ? theme.colors.surfaceAlt
                  : theme.colors.primary;
              const foreground = isDestructive
                ? theme.colors.danger
                : isCancel
                  ? theme.colors.textSecondary
                  : theme.colors.onPrimary;
              return (
                <AppPressable
                  key={`${button.text ?? 'button'}-${index}`}
                  feedback="ripple"
                  tone={isCancel ? 'surface' : 'onColor'}
                  radius={RADIUS.control}
                  onPress={() => close(button)}
                  style={[
                    styles.button,
                    { backgroundColor: background },
                    !isSingle && styles.buttonInRow,
                  ]}
                  accessibilityLabel={button.text ?? tr("确定")}
                >
                  <Text
                    style={[
                      styles.buttonLabel,
                      { color: foreground },
                      isDestructive && styles.destructiveLabel,
                    ]}
                  >
                    {button.text ?? tr("确定")}
                  </Text>
                </AppPressable>
              );
            })}
          </View>

          {config.buttons.length === 1 && destructive ? (
            <Text
              style={{
                color: theme.colors.textTertiary,
                fontSize: 11,
                textAlign: 'center',
                marginTop: 14,
              }}
            >
              {tr("此操作无法撤销")}</Text>
          ) : null}
          </Animated.View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  mask: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  card: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: RADIUS.modal,
    borderCurve: 'continuous',
    paddingTop: 24,
    paddingBottom: 18,
    paddingHorizontal: 18,
    overflow: 'hidden',
  },
  copy: { paddingHorizontal: 4, paddingBottom: 20 },
  title: { fontSize: 18, fontWeight: '800', letterSpacing: -0.2 },
  message: { fontSize: 14, lineHeight: 21, marginTop: 8 },
  actions: { gap: 8 },
  actionsRow: { flexDirection: 'row' },
  button: {
    height: 48,
    borderRadius: RADIUS.control,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  buttonInRow: { flex: 1 },
  buttonLabel: { fontSize: 14.5, fontWeight: '800' },
  destructiveLabel: { fontWeight: '800' },
});
