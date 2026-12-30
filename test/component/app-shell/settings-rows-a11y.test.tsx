import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

jest.mock('@/src/ui/theme/useTheme', () => {
  const actual = jest.requireActual<typeof import('@/src/ui/theme/useTheme')>('@/src/ui/theme/useTheme');
  return {
    ...actual,
    useTheme: () => actual.buildAppTheme('light', 'blue', 'subtle'),
  };
});

jest.mock('@/src/app/i18n/useI18n', () => {
  const { translateApp: translate } = jest.requireActual('@/src/app/i18n/i18nFacade');
  return {
    useI18n: () => ({
      lang: 'zh-CN',
      t: (key: string, vars?: Record<string, unknown>) =>
        translate('zh-CN', key as never, vars as never),
    }),
  };
});

import { AppButton } from '@/src/ui/components/AppButton';
import { Chip } from '@/src/ui/components/Chip';
import { IconButton } from '@/src/ui/components/IconButton';
import { NavHeader } from '@/src/ui/components/NavHeader';
import { SectionTitle } from '@/src/ui/components/SectionTitle';
import {
  SettingActionRow,
  SettingChoiceRow,
  SettingSwitchRow,
} from '@/src/ui/components/SettingsRow';
import { A11Y_ROLES } from '@/src/app/a11y/roles';

describe('共享设置行与标题组件无障碍（W7-08 卡 W7-04-A）', () => {
  describe('SettingSwitchRow', () => {
    it('可读 label 包含 label、说明与开关状态，checked 挂在 accessibilityState', async () => {
      await render(
        <SettingSwitchRow
          label="保持常亮"
          description="播放期间屏幕不进入息屏"
          value
          onValueChange={() => {}}
        />,
      );
      const row = screen.getByRole(A11Y_ROLES.switch);
      expect(row.props.accessibilityLabel).toContain('保持常亮');
      expect(row.props.accessibilityLabel).toContain('播放期间屏幕不进入息屏');
      expect(row.props.accessibilityLabel).toContain('已开启');
      expect(row.props.accessibilityState).toMatchObject({ checked: true });
    });

    it('无说明时 label 只播报 label 与状态，不残留占位符', async () => {
      await render(<SettingSwitchRow label="自动播放" value={false} onValueChange={() => {}} />);
      const row = screen.getByRole(A11Y_ROLES.switch);
      expect(row.props.accessibilityLabel).toBe('自动播放，已关闭');
    });
  });

  describe('SettingChoiceRow', () => {
    it('可读 label 包含 label、说明与当前值', async () => {
      await render(
        <SettingChoiceRow
          label="翻译语言"
          description="字幕译文使用的语言"
          valueLabel="英语"
          onPress={() => {}}
        />,
      );
      const row = screen.getByRole(A11Y_ROLES.button);
      expect(row.props.accessibilityLabel).toContain('翻译语言');
      expect(row.props.accessibilityLabel).toContain('字幕译文使用的语言');
      expect(row.props.accessibilityLabel).toContain('英语');
    });

    it('无说明时 label 只播报 label 与当前值', async () => {
      await render(
        <SettingChoiceRow label="播放画质" valueLabel="自动" onPress={() => {}} />,
      );
      const row = screen.getByRole(A11Y_ROLES.button);
      expect(row.props.accessibilityLabel).toBe('播放画质，当前 自动');
    });

    it('P2-1 disabled 行保留 0.45 低透明度 cue，不挂按压 scale', async () => {
      await render(
        <SettingChoiceRow label="不可用" valueLabel="—" onPress={() => {}} disabled />,
      );
      const row = screen.getByRole(A11Y_ROLES.button);
      const style = StyleSheet.flatten(row.props.style);
      expect(style.opacity).toBe(0.45);
      expect(style.transform).toBeUndefined();
    });
  });

  describe('SettingActionRow', () => {
    it('可读 label 包含 label 与说明，busy/disabled 挂在 state', async () => {
      await render(
        <SettingActionRow label="清理缓存" description="删除全部离线缓存" onPress={() => {}} />,
      );
      const row = screen.getByRole(A11Y_ROLES.button);
      expect(row.props.accessibilityLabel).toContain('清理缓存');
      expect(row.props.accessibilityLabel).toContain('删除全部离线缓存');
      expect(row.props.accessibilityState).toMatchObject({ disabled: false, busy: false });
    });

    it('descNumberOfLines 默认沿用 2 行，显式覆盖时透传到描述文本', async () => {
      await render(
        <SettingActionRow
          label="WebDAV 档案"
          description="https://dav.example.com/remote.php/dav/files/me · user"
          onPress={() => {}}
        />,
      );
      const defaultDesc = screen.getByText('https://dav.example.com/remote.php/dav/files/me · user');
      expect(defaultDesc.props.numberOfLines).toBe(2);

      await render(
        <SettingActionRow
          label="更新日志"
          description="https://github.com/Daizhouhui/Kissly/releases"
          descNumberOfLines={1}
          onPress={() => {}}
        />,
      );
      const overrideDesc = screen.getByText('https://github.com/Daizhouhui/Kissly/releases');
      expect(overrideDesc.props.numberOfLines).toBe(1);
    });

    it('accessibilityLabel 传入后覆盖默认 label+desc 拼接，纳入完整 URL 播报', async () => {
      await render(
        <SettingActionRow
          label="更新日志"
          description="最新版本"
          accessibilityLabel="更新日志，最新版本，https://github.com/Daizhouhui/Kissly/releases"
          onPress={() => {}}
        />,
      );
      const row = screen.getByRole(A11Y_ROLES.button);
      expect(row.props.accessibilityLabel).toBe(
        '更新日志，最新版本，https://github.com/Daizhouhui/Kissly/releases',
      );
    });
  });

  describe('NavHeader', () => {
    it('标题暴露 header 角色，副标题并入标题播报', async () => {
      await render(<NavHeader title="我的收藏" subtitle="123 句已收藏" onBack={() => {}} />);
      const header = screen.getByRole(A11Y_ROLES.header);
      expect(header.props.accessibilityLabel).toContain('我的收藏');
      expect(header.props.accessibilityLabel).toContain('123 句已收藏');
    });

    it('无副标题时 header label 仅为标题', async () => {
      await render(<NavHeader title="历史记录" onBack={() => {}} />);
      expect(screen.getByRole(A11Y_ROLES.header, { name: '历史记录' })).toBeTruthy();
    });
  });

  describe('SectionTitle', () => {
    it('标题暴露 header 角色并使用标题文本作为可读标签', async () => {
      await render(<SectionTitle title="通用" />);
      expect(screen.getByRole(A11Y_ROLES.header, { name: '通用' })).toBeTruthy();
    });
  });

  describe('共享按钮复核', () => {
    it('IconButton 暴露 button/label，disabled 进入 state', async () => {
      await render(<IconButton icon="close" label="关闭" onPress={() => {}} disabled />);
      const btn = screen.getByRole(A11Y_ROLES.button, { name: '关闭' });
      expect(btn.props.accessibilityState).toMatchObject({ disabled: true, busy: false });
    });

    it('AppButton busy 状态进入 state', async () => {
      await render(<AppButton label="保存" busy onPress={() => {}} />);
      const btn = screen.getByRole(A11Y_ROLES.button, { name: '保存' });
      expect(btn.props.accessibilityState).toMatchObject({ busy: true, disabled: true });
    });

    it('Chip 选中态挂在 state，label 取文案', async () => {
      await render(<Chip label="全部" selected onPress={() => {}} />);
      const chip = screen.getByRole(A11Y_ROLES.button, { name: '全部' });
      expect(chip.props.accessibilityState).toMatchObject({ selected: true });
    });
  });

  describe('roles 常量收口', () => {
    it('补齐 adjustable 与 checkbox 角色常量', () => {
      expect(A11Y_ROLES.adjustable).toBe('adjustable');
      expect(A11Y_ROLES.checkbox).toBe('checkbox');
    });
  });
});
