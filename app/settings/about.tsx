import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Image, Linking, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { ImageStyle } from 'react-native';

import { getStorageWriteFailureStats } from '../../src/core/storage';
import { CONTINUOUS_CORNER, RADIUS } from '../../src/tokens';
import { Card, NavHeader, Row, SectionTitle } from '../../src/ui/components';
import { AppPressable } from '../../src/ui/app-pressable';
import { useShowExplainerCopy } from '../../src/ui/explainer-copy';
import { useAppTheme } from '../../src/ui/theme';
import { tr } from '../../src/core/i18n';
import { useI18n } from '../../src/ui/use-i18n';


const Pressable = AppPressable;

function cleanVersion(value: string) {
  return value.replace(/^v/i, '').trim();
}

export default function AboutScreen() {
  useI18n();
  const theme = useAppTheme();
  const showExplainer = useShowExplainerCopy();
  const [cacheFailures, setCacheFailures] = useState(() =>
    getStorageWriteFailureStats()
  );
  // 每次进入“关于”页刷新一次本地缓存写入失败统计（仅内存计数，不上传）。
  useFocusEffect(
    useCallback(() => {
      setCacheFailures(getStorageWriteFailureStats());
    }, [])
  );
  const iconTile = {
    width: 92,
    height: 92,
    borderRadius: RADIUS.modal,
    ...CONTINUOUS_CORNER,
    ...theme.shadow.floating,
  } as ImageStyle;
  const currentVersion = cleanVersion(Constants.expoConfig?.version ?? '1.2.11');
  const currentBuild =
    Platform.OS === 'android'
      ? Constants.expoConfig?.android?.versionCode
      : Constants.expoConfig?.ios?.buildNumber;

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <NavHeader title={tr("关于")} subtitle="Kissly" />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 36 }} showsVerticalScrollIndicator={false}>
        <View style={{ alignItems: 'center', marginTop: 14, marginBottom: 26 }}>
          <Image
            source={require('../../assets/images/icon.png')}
            style={iconTile}
          />
          <Text style={{ color: theme.colors.text, fontSize: 22, fontWeight: '800', marginTop: 16, letterSpacing: -0.4 }}>
            Kissly
          </Text>
          <Text style={{ color: theme.colors.textTertiary, fontSize: 12, marginTop: 5 }}>
            v{currentVersion}
            {currentBuild ? ` · ${currentBuild}` : ''}
          </Text>
          {showExplainer ? (
            <Text
              style={{
                color: theme.colors.textSecondary,
                fontSize: 12.5,
                lineHeight: 19,
                textAlign: 'center',
                marginTop: 14,
                maxWidth: 300,
              }}
            >
              {tr("把 YouTube 的双语字幕做成一个安静的阅读器：竖屏逐句跟读，横屏沉浸观看，订阅、收藏与播放进度随 WebDAV 走。")}</Text>
          ) : null}
        </View>

        <SectionTitle title={tr("链接")} />
        <Card style={{ paddingVertical: 2, paddingHorizontal: 16 }}>
          <Row
            icon="logo-github"
            title={tr("GitHub 仓库")}
            subtitle={tr("源码、构建脚本与问题反馈")}
            onPress={() => Linking.openURL('https://github.com/Daizhouhui/Kissly')}
          />
          <Row
            icon="git-branch-outline"
            title={tr("Kiss Translator 上游")}
            subtitle={tr("桌面扩展与网页版的原始项目")}
            onPress={() => Linking.openURL('https://github.com/fishjar/kiss-translator')}
          />
          <Row
            icon="document-text-outline"
            title={tr("GPL-3.0 许可证")}
            onPress={() => Linking.openURL('https://www.gnu.org/licenses/gpl-3.0.html')}
            last
          />
        </Card>

        {showExplainer ? (
          <>
            <SectionTitle title={tr("说明")} />
            <Card>
              <Text style={{ color: theme.colors.textSecondary, fontSize: 12.5, lineHeight: 20 }}>
                {tr("本应用是 Kiss Translator 的移动端独立实现，不是浏览器套壳。视频播放通过应用内加载\n                YouTube 观看页完成，字幕由本应用抓取、翻译并绘制。字幕与翻译内容仅供个人学习使用，请尊重原视频版权。")}</Text>
              <View style={{ height: 12 }} />
              <Text style={{ color: theme.colors.textTertiary, fontSize: 11.5, lineHeight: 18 }}>
                {tr("没有广告、没有账号体系、不上传观看记录。API Key 与 WebDAV 密码保存在系统安全存储中。")}</Text>
            </Card>
          </>
        ) : null}

        {cacheFailures.total > 0 ? (
          <>
            <SectionTitle title={tr("诊断")} />
            <Card>
              <Text style={{ color: theme.colors.textSecondary, fontSize: 12.5, lineHeight: 20 }}>
                {tr("本地缓存写入失败")}{cacheFailures.total} {tr("次（仅本次运行期间统计）")}</Text>
              {cacheFailures.failures.slice(0, 3).map((item) => (
                <Text
                  key={item.key}
                  style={{ color: theme.colors.textTertiary, fontSize: 11.5, lineHeight: 18, marginTop: 8 }}
                  numberOfLines={2}
                >
                  {item.key} × {item.count}：{item.lastError}
                </Text>
              ))}
            </Card>
          </>
        ) : null}

        <Pressable
          onPress={() => Linking.openURL('https://github.com/Daizhouhui/Kissly/releases')}
          style={{
            marginTop: 22,
            height: 48,
            borderRadius: RADIUS.control,
            ...CONTINUOUS_CORNER,
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: theme.colors.border,
            backgroundColor: theme.colors.card,
            alignItems: 'center',
            justifyContent: 'center',
            flexDirection: 'row',
            gap: 7,
          }}
        >
          <Ionicons name="cloud-download-outline" size={17} color={theme.colors.text} />
          <Text style={{ color: theme.colors.text, fontSize: 13, fontWeight: '600' }}>{tr("查看最新构建")}</Text>
        </Pressable>

        <Text
          style={{
            color: theme.colors.textTertiary,
            fontSize: 11.5,
            lineHeight: 18,
            textAlign: 'center',
            marginTop: 18,
            paddingHorizontal: 8,
          }}
        >
          {tr("内置浏览器会复用你的 YouTube 登录态用于播放与字幕抓取；Android 安装权限仅用于安装 Kissly 更新包。")}</Text>
      </ScrollView>
    </View>
  );
}
