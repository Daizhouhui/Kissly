/**
 * 播放页顶栏：返回 / 标题（可带骨架） / 作者与译文来源 / 更多。
 *
 * 从 app/player.tsx 里抽出来的原因很具体：播放进度每来一条消息都会
 * `setCurrent`，整个 5700 行的 PlayerScreen 都会重渲染一次，而顶栏根本不关心
 * 当前秒数。抽成 memo 组件后，进度 tick 不会再连带重排标题、作者和骨架。
 * 之后播放页的其它 chrome（底栏、弹层）也走这个目录，逐步把「渲染」和
 * 「播放器状态」分开。
 */

import { Ionicons } from '@expo/vector-icons';
import { memo } from 'react';
import { Text, View } from 'react-native';

import { tr } from '../../core/i18n';
import { RADIUS } from '../../tokens';
import { PlayerHeaderMetaSkeleton } from '../PlayerSkeletons';
import { styles } from '../playerStyles';
import { Pressable, radiusStyle } from '../playerRuntime';
import { useAppTheme } from '../theme';

export type PlayerHeaderProps = {
  /** 状态栏 + 安全区算出来的顶部内边距。 */
  padTop: number;
  /** 精听（逐句）模式：整条顶栏换成「退出 / 3 / 12 / 更多」。 */
  blindMode: boolean;
  precisionLabel: string;
  onExitPrecision: () => void;
  onOpenListeningSettings: () => void;
  onLeave: () => void;
  onOpenMainSettings: () => void;
  hideTitle: boolean;
  showMetaSkeleton: boolean;
  title: string;
  author?: string;
  showTranslationHeader: boolean;
  translationLabel: string;
};

function PlayerHeaderBase({
  padTop,
  blindMode,
  precisionLabel,
  onExitPrecision,
  onOpenListeningSettings,
  onLeave,
  onOpenMainSettings,
  hideTitle,
  showMetaSkeleton,
  title,
  author,
  showTranslationHeader,
  translationLabel,
}: PlayerHeaderProps) {
  const theme = useAppTheme();

  return (
    <View style={[styles.header, { paddingTop: padTop }]}>
      {blindMode ? (
        <>
          <Pressable
            style={[styles.headerPlain, { width: 76, flexDirection: 'row', gap: 3 }]}
            onPress={onExitPrecision}
            hitSlop={10}
          >
            <Ionicons name="arrow-back" size={23} color={theme.colors.text} />
            <Text style={{ color: theme.colors.text, fontSize: 14, fontWeight: '600' }}>
              {tr("退出")}</Text>
          </Pressable>
          <View style={{ flex: 1, alignItems: 'center' }}>
            <View
              style={{
                backgroundColor: theme.colors.surfaceAlt,
                ...radiusStyle(RADIUS.pill),
                paddingHorizontal: 16,
                paddingVertical: 7,
              }}
            >
              <Text style={{ color: theme.colors.text, fontSize: 13, fontWeight: '700' }}>
                {precisionLabel}
              </Text>
            </View>
          </View>
          <Pressable style={styles.headerPlain} onPress={onOpenListeningSettings} hitSlop={10}>
            <Ionicons name="ellipsis-vertical" size={22} color={theme.colors.text} />
          </Pressable>
        </>
      ) : (
        <>
          <Pressable style={styles.headerPlain} onPress={onLeave} hitSlop={10}>
            <Ionicons name="arrow-back" size={23} color={theme.colors.text} />
          </Pressable>
          <View style={{ flex: 1, minWidth: 0, alignItems: 'center', paddingHorizontal: 6 }}>
            {!hideTitle ? (
              showMetaSkeleton ? (
                <PlayerHeaderMetaSkeleton />
              ) : (
                <>
                  <Text
                    style={[styles.headerTitle, { color: theme.colors.text }]}
                    numberOfLines={1}
                  >
                    {title}
                  </Text>
                  {author || showTranslationHeader ? (
                    <View
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        maxWidth: '100%',
                        marginTop: 2,
                      }}
                    >
                      {author ? (
                        <Text
                          style={[
                            styles.headerSubtitle,
                            { color: theme.colors.textTertiary, marginTop: 0, flexShrink: 1 },
                          ]}
                          numberOfLines={1}
                        >
                          {author}
                        </Text>
                      ) : null}
                      {showTranslationHeader ? (
                        <Text
                          numberOfLines={1}
                          style={[
                            styles.headerProvider,
                            { color: theme.colors.textTertiary, flexShrink: 1 },
                            author ? { marginLeft: 5 } : null,
                          ]}
                        >
                          {author ? '· ' : ''}{tr("译 ·")}{translationLabel}
                        </Text>
                      ) : null}
                    </View>
                  ) : null}
                </>
              )
            ) : showTranslationHeader ? (
              <Text
                numberOfLines={1}
                style={[styles.headerProvider, { color: theme.colors.textTertiary }]}
              >
                {tr("译 ·")}{translationLabel}
              </Text>
            ) : null}
          </View>
          <Pressable style={styles.headerPlain} onPress={onOpenMainSettings} hitSlop={10}>
            <Ionicons name="ellipsis-vertical" size={22} color={theme.colors.text} />
          </Pressable>
        </>
      )}
    </View>
  );
}

export const PlayerHeader = memo(PlayerHeaderBase);