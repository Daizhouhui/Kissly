/**
 * 设置页通用的"标题 + 说明 + 开关"行。
 * 只负责展示与回调，不持有状态；说明文案受"显示冗余说明文案"总开关控制。
 */

import { StyleSheet, Text, View } from 'react-native';

import { SettingSwitch } from '../components';
import { useShowExplainerCopy } from '../explainer-copy';
import { useAppTheme } from '../theme';

export type SettingSwitchRowProps = {
  title: string;
  desc: string;
  value: boolean;
  onChange: (value: boolean) => void;
  last?: boolean;
};

export function SettingSwitchRow({ title, desc, value, onChange, last }: SettingSwitchRowProps) {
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