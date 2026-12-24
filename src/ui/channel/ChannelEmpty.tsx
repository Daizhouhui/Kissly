/**
 * 频道页空态：图标 + 一句说明，列表为空时占位。
 * 纯展示组件，不读取任何业务状态。
 */

import { Ionicons } from '@expo/vector-icons';
import { Text, View } from 'react-native';

import { RADIUS } from '../../tokens';
import { useAppTheme } from '../theme';

export type ChannelEmptyProps = {
  icon: any;
  text: string;
  tone?: 'muted' | 'danger';
  compact?: boolean;
};

export function ChannelEmpty({ icon, text, tone = 'muted', compact = false }: ChannelEmptyProps) {
  const theme = useAppTheme();
  const danger = tone === 'danger';
  const iconSize = compact ? 58 : 68;
  return (
    <View
      style={{
        alignItems: 'center',
        justifyContent: 'center',
        flexGrow: 1,
        paddingVertical: compact ? 36 : 46,
        paddingHorizontal: 20,
        width: '100%',
      }}
    >
      <View
        style={{
          width: iconSize,
          height: iconSize,
          borderRadius: RADIUS.pill,
          backgroundColor: danger ? `${theme.colors.danger}14` : theme.colors.primarySoft,
          alignItems: 'center',
          justifyContent: 'center',
          marginBottom: 14,
        }}
      >
        <Ionicons
          name={icon}
          size={compact ? 24 : 28}
          color={danger ? theme.colors.danger : theme.colors.primary}
        />
      </View>
      <Text
        style={{
          color: danger ? theme.colors.danger : theme.colors.textSecondary,
          fontSize: 14,
          fontWeight: '700',
          lineHeight: 20,
          textAlign: 'center',
          maxWidth: 270,
        }}
      >
        {text}
      </Text>
    </View>
  );
}