import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import type { DiscoverLayout } from '@/src/core/settings';
import type { AppKey } from '@/src/app/i18n/i18nFacade';
import { useI18n } from '@/src/app/i18n/useI18n';
import { FONT_SIZE, FONT_WEIGHT, RADIUS, space } from '@/src/core/foundation/tokens';
import { useTheme } from '@/src/ui/theme/useTheme';
import { A11Y_ROLES } from '@/src/app/a11y/roles';

export type FeedLayoutMenuAnchor = { x: number; y: number; width: number; height: number };

const LAYOUT_OPTIONS: Array<{
  key: DiscoverLayout;
  labelKey: AppKey;
  icon: keyof typeof Ionicons.glyphMap;
}> = [
  { key: 'list', labelKey: 'feed.layoutList', icon: 'list-outline' },
  { key: 'grid', labelKey: 'feed.layoutGrid', icon: 'grid-outline' },
  { key: 'large', labelKey: 'feed.layoutLarge', icon: 'albums-outline' },
];

export type FeedLayoutMenuProps = {
  /** 布局按钮在窗口内的位置；为空时回退到右上角默认锚点。 */
  anchor: FeedLayoutMenuAnchor | null;
  current: DiscoverLayout;
  onSelect: (layout: DiscoverLayout) => void;
  onClose: () => void;
};

/**
 * 首页布局切换浮出小面板：锚定在布局按钮下方，列表/网格/大图三项；
 * 当前项主色 soft 高亮 + ✓，其余普通。点遮罩或返回关闭，不走底部 ActionSheet。
 */
export function FeedLayoutMenu({ anchor, current, onSelect, onClose }: FeedLayoutMenuProps) {
  const theme = useTheme();
  const { t } = useI18n();
  const { width: screenWidth } = useWindowDimensions();

  const top = anchor ? anchor.y + anchor.height + 6 : space(16);
  const right = anchor ? Math.max(space(4), screenWidth - anchor.x - anchor.width) : space(4);

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <Pressable
        testID="feed-layout-menu-backdrop"
        accessibilityRole={A11Y_ROLES.button}
        accessibilityLabel={t('feed.layoutSwitch')}
        onPress={onClose}
        style={styles.backdrop}
      />
      <View
        style={[
          styles.panel,
          {
            top,
            right,
            backgroundColor: theme.colors.card,
            borderColor: theme.colors.border,
            boxShadow: theme.shadows.floating,
          },
        ]}
      >
        {LAYOUT_OPTIONS.map((option) => {
          const selected = option.key === current;
          return (
            <Pressable
              key={option.key}
              accessibilityRole={A11Y_ROLES.button}
              accessibilityLabel={t(option.labelKey)}
              accessibilityState={{ selected }}
              onPress={() => onSelect(option.key)}
              style={({ pressed }) => [
                styles.row,
                {
                  backgroundColor: selected
                    ? theme.colors.primarySoft
                    : pressed
                      ? theme.colors.pressed
                      : 'transparent',
                },
              ]}
            >
              <Ionicons
                name={option.icon}
                size={19}
                color={selected ? theme.colors.primary : theme.colors.textSecondary}
              />
              <Text
                style={[
                  styles.label,
                  { color: selected ? theme.colors.primary : theme.colors.text },
                ]}
              >
                {t(option.labelKey)}
              </Text>
              {selected ? (
                <Ionicons
                  testID="feed-layout-menu-check"
                  name="checkmark"
                  size={19}
                  color={theme.colors.primary}
                />
              ) : (
                <View style={styles.checkPlaceholder} />
              )}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  panel: {
    position: 'absolute',
    width: 184,
    padding: space(1.5),
    borderRadius: RADIUS.card,
    borderWidth: StyleSheet.hairlineWidth,
    gap: space(1),
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(2.5),
    minHeight: 44,
    paddingHorizontal: space(2.5),
    borderRadius: RADIUS.control,
  },
  label: { flex: 1, fontSize: FONT_SIZE.body, fontWeight: FONT_WEIGHT.medium },
  checkPlaceholder: { width: 19, height: 19 },
});
