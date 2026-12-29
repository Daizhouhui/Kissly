import { useRef } from 'react';
import {
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { WebView } from 'react-native-webview';
import { useReducedMotion } from '@/src/app/a11y/useReducedMotion';
import { useI18n } from '@/src/app/i18n/useI18n';
import { useTheme } from '@/src/ui/theme/useTheme';
import { AppButton, NavHeader } from '@/src/ui/components/index';
import { ChannelAvatar } from '@/src/app/screens/shared/ChannelAvatar';
import {
  ANDROID_UA,
  CHANNEL_BRIDGE,
  IOS_UA,
  LOGIN_EARLY,
  LOGIN_URL,
} from '@/src/app/facades/youtubeFacade';
import { isAllowedYoutubeProbeUrl } from '@/src/app/facades/youtubeProbe';
import { useYoutubeLoginFlow, type YoutubeWebViewHandle } from './useYoutubeLoginFlow';

export default function YoutubeAccountScreen() {
  const router = useRouter();
  const { t } = useI18n();
  const theme = useTheme();
  const reducedMotion = useReducedMotion();
  const insets = useSafeAreaInsets();
  const webRef = useRef<YoutubeWebViewHandle>(null);
  const flow = useYoutubeLoginFlow(webRef);

  const subtitle = !flow.loginChecked
    ? t('youtube.checking')
    : flow.loggedIn
      ? t('youtube.loggedIn')
      : t('youtube.loggedOut');

  const openExternal = (url: string) => {
    void Linking.openURL(url).catch(() => undefined);
  };

  return (
    <View
      style={[styles.root, { backgroundColor: theme.colors.background, paddingTop: insets.top }]}
    >
      <NavHeader
        title={t('youtube.title')}
        subtitle={subtitle}
        onBack={() => router.back()}
        right={
          <View
            style={[
              styles.statusDot,
              { backgroundColor: flow.loggedIn ? theme.colors.success : theme.colors.primarySoft },
            ]}
          >
            <Ionicons
              name={flow.loggedIn ? 'checkmark' : 'person'}
              size={16}
              color={flow.loggedIn ? theme.colors.onPrimary : theme.colors.primary}
            />
          </View>
        }
      />

      <View style={styles.progressSlot} pointerEvents="none">
        {flow.progressVisible ? (
          <View style={[styles.progressTrack, { backgroundColor: theme.colors.surface }]}>
            <View
              style={[
                styles.progressFill,
                {
                  width: `${Math.max(2, Math.min(100, Math.round(flow.progress * 100)))}%`,
                  backgroundColor: theme.colors.primary,
                },
              ]}
            />
          </View>
        ) : null}
      </View>

      <View
        style={[
          styles.webCard,
          { borderColor: theme.colors.border, backgroundColor: theme.colors.card },
        ]}
      >
        <WebView
          ref={(node) => {
            webRef.current = node as unknown as YoutubeWebViewHandle;
          }}
          source={{ uri: LOGIN_URL }}
          style={styles.webview}
          originWhitelist={['*']}
          javaScriptEnabled
          domStorageEnabled
          sharedCookiesEnabled
          thirdPartyCookiesEnabled
          setSupportMultipleWindows={false}
          userAgent={Platform.OS === 'ios' ? IOS_UA : ANDROID_UA}
          injectedJavaScript={LOGIN_EARLY + CHANNEL_BRIDGE}
          cacheEnabled
          javaScriptCanOpenWindowsAutomatically
          onLoadStart={flow.onLoadStart}
          onLoadProgress={({ nativeEvent }) => flow.onLoadProgress(Number(nativeEvent.progress))}
          onLoadEnd={({ nativeEvent }) => flow.onLoadEnd(String(nativeEvent.url || ''))}
          onError={flow.onLoadError}
          onMessage={flow.onMessage}
          onShouldStartLoadWithRequest={(request) => {
            const url = String(request.url || '');
            if (isAllowedYoutubeProbeUrl(url)) return true;
            openExternal(url);
            return false;
          }}
        />
      </View>

      {flow.failed ? (
        <View
          style={[
            styles.banner,
            { backgroundColor: theme.colors.warningSoft, borderColor: theme.colors.border },
          ]}
        >
          <Ionicons name="cloud-offline-outline" size={18} color={theme.colors.warning} />
          <Text style={[styles.bannerText, { color: theme.colors.textSecondary }]}>
            {t('youtube.pageSlow')}
          </Text>
          <AppButton
            label={t('youtube.retry')}
            compact
            onPress={flow.reload}
            accessibilityLabel={t('a11y.retryProbeButton')}
          />
          <AppButton
            label={t('youtube.browser')}
            tone="secondary"
            compact
            onPress={() => openExternal(LOGIN_URL)}
            accessibilityLabel={t('a11y.openLoginButton')}
          />
        </View>
      ) : null}

      <View style={[styles.footer, { paddingBottom: Math.max(14, insets.bottom) }]}>
        <View style={styles.footerTexts}>
          <Text
            style={[styles.statusText, { color: theme.colors.textSecondary }]}
            numberOfLines={2}
          >
            {flow.status}
          </Text>
          {flow.lastCount !== null ? (
            <Text style={[styles.countText, { color: theme.colors.textTertiary }]}>
              {t('youtube.lastRead', { count: flow.lastCount, total: flow.subscriptionCount })}
            </Text>
          ) : null}
        </View>
        <AppButton
          label={flow.extracting ? t('youtube.extracting') : t('youtube.importSubscriptions')}
          busy={flow.extracting}
          onPress={flow.extract}
          accessibilityLabel={t('a11y.importYoutubeButton')}
        />
      </View>

      <Modal
        visible={flow.reviewOpen}
        transparent
        animationType={reducedMotion ? 'none' : 'slide'}
        onRequestClose={() => flow.setReviewOpen(false)}
      >
        <View style={[styles.reviewMask, { backgroundColor: theme.colors.overlay }]}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => flow.setReviewOpen(false)}
            accessibilityRole="button"
            accessibilityLabel={t('a11y.closeSheet')}
          />
          <View
            accessibilityViewIsModal
            style={[
              styles.reviewSheet,
              {
                backgroundColor: theme.colors.cardElevated,
                boxShadow: theme.shadows.floating,
                paddingBottom: Math.max(16, insets.bottom),
              },
            ]}
          >
            <View style={styles.reviewHeader}>
              <View style={styles.flex}>
                <Text
                  accessibilityRole="header"
                  style={[styles.reviewTitle, { color: theme.colors.text }]}
                >
                  {t('youtube.importTitle')}
                </Text>
                <Text style={[styles.reviewSubtitle, { color: theme.colors.textTertiary }]}>
                  {t('youtube.importSummary', {
                    total: flow.reviewItems.length,
                    existing: flow.reviewItems.length - flow.importableItems.length,
                  })}
                </Text>
              </View>
              <Pressable
                onPress={() => flow.setReviewOpen(false)}
                accessibilityRole="button"
                accessibilityLabel={t('youtube.cancel')}
                hitSlop={4}
                style={({ pressed }) => [
                  styles.closeButton,
                  { backgroundColor: theme.colors.surface, opacity: pressed ? 0.7 : 1 },
                ]}
              >
                <Ionicons name="close" size={19} color={theme.colors.text} />
              </Pressable>
            </View>

            <View style={styles.reviewActions}>
              <AppButton
                label={
                  flow.selectedIds.size >= flow.importableItems.length
                    ? t('youtube.deselectAll')
                    : t('youtube.selectAll')
                }
                tone="ghost"
                compact
                onPress={flow.toggleAllReviewItems}
                accessibilityLabel={
                  flow.selectedIds.size >= flow.importableItems.length
                    ? t('a11y.deselectAllButton')
                    : t('a11y.selectAllButton')
                }
              />
              <Text style={[styles.selectedText, { color: theme.colors.textSecondary }]}>
                {t('youtube.importSelected', { count: flow.selectedIds.size })}
              </Text>
            </View>

            <ScrollView style={styles.reviewList} contentContainerStyle={styles.reviewListContent}>
              {flow.reviewItems.length === 0 ? (
                <Text style={[styles.reviewName, { color: theme.colors.textSecondary }]}>
                  {t('youtube.noValidChannels')}
                </Text>
              ) : null}
              {flow.reviewItems.map((item) => {
                const existing = flow.existingIds.has(item.channelId);
                const checked = flow.selectedIds.has(item.channelId);
                return (
                  <Pressable
                    key={item.channelId}
                    onPress={() => flow.toggleReviewItem(item.channelId)}
                    disabled={existing}
                    accessibilityRole="checkbox"
                    accessibilityLabel={t('a11y.selectItem', { label: item.title })}
                    accessibilityState={{ checked: existing ? true : checked, disabled: existing }}
                    style={({ pressed }) => [
                      styles.reviewRow,
                      {
                        backgroundColor: theme.colors.surface,
                        borderColor:
                          checked && !existing ? theme.colors.primary : theme.colors.border,
                        opacity: existing ? 0.55 : pressed ? 0.75 : 1,
                      },
                    ]}
                  >
                    <Ionicons
                      name={existing || checked ? 'checkbox' : 'square-outline'}
                      size={21}
                      color={existing || checked ? theme.colors.primary : theme.colors.textTertiary}
                    />
                    <ChannelAvatar uri={item.avatar} name={item.title} size={34} />
                    <View style={styles.flex}>
                      <Text
                        numberOfLines={1}
                        style={[styles.reviewName, { color: theme.colors.text }]}
                      >
                        {item.title}
                      </Text>
                      <Text
                        numberOfLines={1}
                        style={[styles.reviewMeta, { color: theme.colors.textTertiary }]}
                      >
                        {[item.handle, item.channelId].filter(Boolean).join(' · ')}
                      </Text>
                    </View>
                    {existing ? (
                      <Text style={[styles.existingBadge, { color: theme.colors.success }]}>
                        {t('youtube.alreadySubscribed')}
                      </Text>
                    ) : null}
                  </Pressable>
                );
              })}
            </ScrollView>

            <AppButton
              label={t('youtube.importAction', { count: flow.selectedIds.size })}
              disabled={flow.selectedIds.size === 0}
              busy={flow.importing}
              onPress={() => void flow.importSelectedChannels()}
              accessibilityLabel={t('a11y.importSelectedButton')}
            />
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  statusDot: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
  },
  progressSlot: { height: 4, paddingHorizontal: 16 },
  progressTrack: { height: 4, borderRadius: 999, overflow: 'hidden' },
  progressFill: { height: 4, borderRadius: 999 },
  webCard: {
    flex: 1,
    marginHorizontal: 12,
    marginTop: 8,
    borderRadius: 16,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  webview: { flex: 1, backgroundColor: 'transparent' },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 12,
    marginTop: 8,
    borderRadius: 12,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    padding: 10,
  },
  bannerText: { flex: 1, fontSize: 12.5, lineHeight: 17 },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 10,
  },
  footerTexts: { flex: 1 },
  statusText: { fontSize: 12.5, lineHeight: 18 },
  countText: { fontSize: 11.5, marginTop: 2, fontVariant: ['tabular-nums'] },
  reviewMask: { flex: 1, justifyContent: 'flex-end' },
  reviewSheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderCurve: 'continuous',
    padding: 18,
    maxHeight: '86%',
    gap: 10,
  },
  reviewHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  reviewTitle: { fontSize: 18, fontWeight: '800', letterSpacing: -0.2 },
  reviewSubtitle: { fontSize: 12.5, marginTop: 2 },
  closeButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reviewActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  selectedText: { fontSize: 13, fontWeight: '600', fontVariant: ['tabular-nums'] },
  reviewList: { flexGrow: 0 },
  reviewListContent: { gap: 8 },
  reviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 13,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minHeight: 56,
  },
  reviewName: { fontSize: 14, fontWeight: '700' },
  reviewMeta: { fontSize: 11.5, marginTop: 2 },
  existingBadge: { fontSize: 11.5, fontWeight: '700' },
});
