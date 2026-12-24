import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useRef } from 'react';
import {
  ActivityIndicator,
  Linking,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';

import {
  ANDROID_UA,
  CHANNEL_BRIDGE,
  IOS_UA,
  LOGIN_EARLY,
  LOGIN_URL,
} from '@/src/core/youtube/loginProbeScript';
import {
  useYoutubeLoginFlow,
  type YoutubeWebViewHandle,
} from '@/src/hooks/useYoutubeLoginFlow';
import { CONTINUOUS_CORNER, RADIUS } from '@/src/tokens';
import { AppPressable } from '@/src/ui/app-pressable';
import { useAppTheme } from '@/src/ui/theme';
import { YoutubeAvatar } from '@/src/ui/youtube/YoutubeAvatar';

import { isAllowedYoutubeProbeUrl } from '@/src/ui/youtube-login-probe-url';
import { tr } from '../src/core/i18n';
import { useI18n } from '../src/ui/use-i18n';


const Pressable = AppPressable;

const AnyWebView: any = WebView;

export default function YoutubeAccountScreen() {
  useI18n();
  const insets = useSafeAreaInsets();
  const theme = useAppTheme();
  const webRef = useRef<YoutubeWebViewHandle>(null);
  const {
    status,
    progress,
    progressVisible,
    extracting,
    loggedIn,
    loginChecked,
    failed,
    lastCount,
    subscriptionCount,
    reviewOpen,
    setReviewOpen,
    reviewItems,
    selectedIds,
    reviewNote,
    existingIds,
    importableItems,
    reload,
    extract,
    toggleReviewItem,
    toggleAllReviewItems,
    importSelectedChannels,
    onMessage,
    onLoadStart,
    onLoadProgress,
    onLoadEnd,
    onLoadError,
  } = useYoutubeLoginFlow(webRef);

  return (
    <View style={[styles.root, { backgroundColor: 'transparent' }]}>
      <View style={[styles.header, { paddingTop: Math.max(10, insets.top) }]}>
        <Pressable
          style={[styles.iconButton, { backgroundColor: theme.colors.surfaceAlt }]}
          onPress={() => router.back()}
          hitSlop={10}
        >
          <Ionicons name="chevron-back" size={24} color={theme.colors.text} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: theme.colors.text }]}>{tr("YouTube 账户")}</Text>
          <Text style={[styles.subtitle, { color: theme.colors.textSecondary }]} numberOfLines={1}>
            {!loginChecked
              ? tr("正在检测登录状态…")
              : loggedIn
                ? tr("检测到:已登录")
                : tr("检测到:未登录")}
          </Text>
        </View>
        <View
          style={[
            styles.avatar,
            { backgroundColor: loggedIn ? '#2FB980' : theme.colors.primarySoft },
          ]}
        >
          <Ionicons name={loggedIn ? 'checkmark' : 'person'} size={18} color={theme.colors.onPrimary} />
        </View>
      </View>

      <View style={styles.progressSlot} pointerEvents="none">
        {progressVisible ? (
          <View style={[styles.progressTrack, { backgroundColor: theme.colors.surfaceAlt }]}>
            <View
              style={[
                styles.progressFill,
                {
                  width: `${Math.max(2, Math.min(100, Math.round(progress * 100)))}%`,
                  backgroundColor: theme.colors.primary,
                },
              ]}
            />
          </View>
        ) : null}
      </View>

      <View style={[styles.webCard, { borderColor: theme.colors.border }]}>
        <AnyWebView
          ref={webRef}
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
          onLoadStart={onLoadStart}
          onLoadProgress={({ nativeEvent }: any) =>
            onLoadProgress(Number(nativeEvent?.progress))
          }
          onLoadEnd={(event: any) =>
            onLoadEnd(String(event?.nativeEvent?.url || ''))
          }
          onError={onLoadError}
          onMessage={onMessage}
          onShouldStartLoadWithRequest={(request: any) => {
            const url = String(request.url || '');
            if (isAllowedYoutubeProbeUrl(url)) {
              return true;
            }
            Linking.openURL(url).catch(() => {});
            return false;
          }}
        />
      </View>

      {failed ? (
        <View
          style={[
            styles.failBanner,
            { backgroundColor: theme.colors.primarySoft, borderColor: theme.colors.border },
          ]}
        >
          <Ionicons name="cloud-offline-outline" size={18} color={theme.colors.primary} />
          <Text style={{ flex: 1, color: theme.colors.textSecondary, fontSize: 11.5, lineHeight: 17 }}>
            {tr("页面加载较慢或没有出来。网页仍在下方继续加载，不会挡住登录界面。")}</Text>
          <Pressable onPress={reload} tone="onColor" style={[styles.bannerButton, { backgroundColor: theme.colors.primary }]}>
            <Text style={{ color: theme.colors.onPrimary, fontSize: 11.5, fontWeight: '800' }}>{tr("重试")}</Text>
          </Pressable>
          <Pressable
            onPress={() => Linking.openURL(LOGIN_URL).catch(() => {})}
            style={[styles.bannerButton, { backgroundColor: theme.colors.surface }]}
          >
            <Text style={{ color: theme.colors.textSecondary, fontSize: 11.5, fontWeight: '700' }}>{tr("浏览器")}</Text>
          </Pressable>
        </View>
      ) : null}

      <View style={[styles.footer, { paddingBottom: Math.max(14, insets.bottom) }]}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.status, { color: theme.colors.textSecondary }]} numberOfLines={2}>
            {status}
          </Text>
          {lastCount !== null ? (
            <Text style={[styles.count, { color: theme.colors.textTertiary }]}>
              {tr("上次读取")}{lastCount} {tr("个频道 · 当前共")}{subscriptionCount} {tr("个")}</Text>
          ) : null}
        </View>
        <Pressable
          tone="onColor"
          style={[styles.importButton, { backgroundColor: theme.colors.primary }, extracting && { opacity: 0.6 }]}
          disabled={extracting}
          onPress={extract}
        >
          {extracting ? (
            <ActivityIndicator size="small" color={theme.colors.onPrimary} />
          ) : (
            <Ionicons name="download-outline" size={18} color={theme.colors.onPrimary} />
          )}
          <Text style={styles.importText}>{extracting ? tr("读取中…") : tr("导入订阅")}</Text>
        </Pressable>
      </View>

      <Modal
        visible={reviewOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setReviewOpen(false)}
      >
        <View style={styles.reviewMask}>
          <Pressable
            feedback="none"
            style={StyleSheet.absoluteFill}
            onPress={() => setReviewOpen(false)}
          />
          <View
            style={[
              styles.reviewSheet,
              {
                backgroundColor: theme.colors.card,
                paddingBottom: Math.max(16, insets.bottom),
              },
            ]}
          >
            <View style={styles.reviewHeader}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.reviewTitle, { color: theme.colors.text }]}>
                  {tr("选择要导入的频道")}</Text>
                <Text style={[styles.reviewSubtitle, { color: theme.colors.textTertiary }]}>
                  {reviewItems.length} {tr("个 · 已订阅")}{reviewItems.length - importableItems.length} {tr("个")}{reviewNote}
                </Text>
              </View>
              <Pressable
                onPress={() => setReviewOpen(false)}
                hitSlop={8}
                style={[styles.reviewClose, { backgroundColor: theme.colors.surfaceAlt }]}
              >
                <Ionicons name="close" size={19} color={theme.colors.text} />
              </Pressable>
            </View>

            <View style={[styles.reviewToolbar, { borderColor: theme.colors.border }]}>
              <Text style={[styles.reviewSelected, { color: theme.colors.textSecondary }]}>
                {tr("已选")}{selectedIds.size} {tr("个")}</Text>
              {importableItems.length ? (
                <Pressable
                  onPress={toggleAllReviewItems}
                  hitSlop={8}
                  feedback="ripple"
                  radius={RADIUS.pill}
                  style={{
                    height: 28,
                    paddingHorizontal: 8,
                    borderRadius: RADIUS.pill,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Text style={{ color: theme.colors.primary, fontSize: 12, fontWeight: '700' }}>
                    {selectedIds.size >= importableItems.length ? tr("取消全选") : tr("全选")}
                  </Text>
                </Pressable>
              ) : (
                <Text style={{ color: theme.colors.textTertiary, fontSize: 12 }}>
                  {tr("全部已订阅")}</Text>
              )}
            </View>

            <ScrollView
              style={{ flexShrink: 1 }}
              contentContainerStyle={{ paddingBottom: 4 }}
              showsVerticalScrollIndicator={false}
            >
              {reviewItems.map((item, index) => {
                const exists = existingIds.has(item.channelId);
                const selected = selectedIds.has(item.channelId);
                return (
                  <Pressable
                    key={`${item.channelId}-${index}`}
                    disabled={exists}
                    feedback="ripple"
                    radius={0}
                    onPress={() => toggleReviewItem(item.channelId)}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 11,
                      paddingHorizontal: 16,
                      paddingVertical: 11,
                      borderTopWidth: StyleSheet.hairlineWidth,
                      borderTopColor: theme.colors.border,
                      opacity: exists ? 0.55 : 1,
                    }}
                  >
                    <YoutubeAvatar uri={item.avatar} title={item.title} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text
                        numberOfLines={1}
                        style={{ color: theme.colors.text, fontSize: 13.5, fontWeight: '700' }}
                      >
                        {item.title}
                      </Text>
                      <Text
                        numberOfLines={1}
                        style={{ color: theme.colors.textTertiary, fontSize: 11, marginTop: 2 }}
                      >
                        {item.handle || item.channelId}
                      </Text>
                    </View>
                    {exists ? (
                      <Text style={{ color: theme.colors.textTertiary, fontSize: 11 }}>
                        {tr("已订阅")}</Text>
                    ) : (
                      <Ionicons
                        name={selected ? 'checkbox' : 'square-outline'}
                        size={22}
                        color={selected ? theme.colors.primary : theme.colors.textTertiary}
                      />
                    )}
                  </Pressable>
                );
              })}
            </ScrollView>

            <View style={[styles.reviewFooter, { borderColor: theme.colors.border }]}>
              <Pressable
                onPress={() => setReviewOpen(false)}
                style={[styles.reviewCancel, { backgroundColor: theme.colors.surfaceAlt }]}
              >
                <Text style={{ color: theme.colors.textSecondary, fontSize: 13, fontWeight: '700' }}>
                  {tr("取消")}</Text>
              </Pressable>
              <Pressable
                disabled={selectedIds.size === 0}
                tone="onColor"
                onPress={importSelectedChannels}
                style={[
                  styles.reviewImport,
                  { backgroundColor: theme.colors.primary },
                  selectedIds.size === 0 && { opacity: 0.45 },
                ]}
              >
                <Text style={{ color: theme.colors.onPrimary, fontSize: 13, fontWeight: '800' }}>
                  {selectedIds.size ? tr("导入 {count} 个", { count: selectedIds.size }) : tr("导入选中")}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0B0812' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 14, paddingBottom: 10 },
  iconButton: { width: 40, height: 40, borderRadius: RADIUS.pill, backgroundColor: 'rgba(255,255,255,0.06)', alignItems: 'center', justifyContent: 'center' },
  title: { color: '#F5F2FF', fontSize: 18, fontWeight: '800', letterSpacing: -0.3 },
  subtitle: { color: '#8D849D', fontSize: 11, marginTop: 2 },
  avatar: { width: 36, height: 36, borderRadius: RADIUS.pill, backgroundColor: 'rgba(124,92,255,0.25)', alignItems: 'center', justifyContent: 'center' },
  avatarOn: { backgroundColor: '#2FB980' },
  progressSlot: { height: 2, marginTop: 8, marginHorizontal: 16 },
  progressTrack: { flex: 1, height: 2, borderRadius: 1, overflow: 'hidden' },
  progressFill: { height: 2, borderRadius: 1 },
  webCard: { flex: 1, backgroundColor: '#FFFFFF', marginHorizontal: 14, marginTop: 8, borderRadius: RADIUS.card, ...CONTINUOUS_CORNER, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth },
  webview: { flex: 1, backgroundColor: '#FFFFFF' },
  failBanner: {
    marginHorizontal: 14,
    marginTop: 10,
    borderRadius: RADIUS.card,
    ...CONTINUOUS_CORNER,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  bannerButton: {
    minWidth: 50,
    height: 32,
    borderRadius: RADIUS.control,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  webLoading: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: '#0F0B17',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  webLoadingText: { color: '#A99FBA', fontSize: 12 },
  footer: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 12 },
  status: { color: '#C9C0DA', fontSize: 11.5, lineHeight: 16 },
  count: { color: '#7C728D', fontSize: 10, marginTop: 3 },
  importButton: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#7C5CFF', borderRadius: RADIUS.control, height: 44, paddingHorizontal: 16 },
  importText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  reviewMask: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.48)',
  },
  reviewSheet: {
    width: '100%',
    maxHeight: '88%',
    borderTopLeftRadius: RADIUS.modal,
    borderTopRightRadius: RADIUS.modal,
    ...CONTINUOUS_CORNER,
    paddingTop: 14,
  },
  reviewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingBottom: 10,
  },
  reviewTitle: { fontSize: 17, fontWeight: '800' },
  reviewSubtitle: { fontSize: 11, lineHeight: 16, marginTop: 3 },
  reviewClose: {
    width: 34,
    height: 34,
    borderRadius: RADIUS.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reviewToolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  reviewSelected: { fontSize: 12 },
  reviewFooter: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  reviewCancel: {
    width: 88,
    height: 44,
    borderRadius: RADIUS.control,
    ...CONTINUOUS_CORNER,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reviewImport: {
    flex: 1,
    height: 44,
    borderRadius: RADIUS.control,
    ...CONTINUOUS_CORNER,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
