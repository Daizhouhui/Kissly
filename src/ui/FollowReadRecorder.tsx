import { Ionicons } from '@expo/vector-icons';
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
  useAudioRecorder,
} from 'expo-audio';
import { useEffect, useRef, useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';

import { RADIUS } from '../tokens';
import { AppPressable } from './app-pressable';
import { useAppTheme } from './theme';
import { tr } from '../../src/core/i18n';
import { useI18n } from '../../src/ui/use-i18n';


/** F-20：精听跟读录音与回放（不影响播放器会话，录音前自动暂停视频）。 */
export function FollowReadRecorder({
  onRecordingStart,
  onNotice,
}: {
  onRecordingStart?: () => void;
  onNotice?: (message: string, tone?: 'info' | 'error' | 'success') => void;
}) {
  const theme = useAppTheme();
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const player = useAudioPlayer();
  const playerStatus = useAudioPlayerStatus(player);
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [uri, setUri] = useState<string | null>(null);
  const [permissionDenied, setPermissionDenied] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const startedAtRef = useRef(0);

  useEffect(() => {
    if (!recording) return;
    startedAtRef.current = Date.now();
    setElapsed(0);
    const timer = setInterval(() => {
      setElapsed(Math.floor((Date.now() - startedAtRef.current) / 1000));
    }, 250);
    return () => clearInterval(timer);
  }, [recording]);

  useEffect(() => {
    return () => {
      try {
        if (recorder.isRecording) void recorder.stop();
        player.pause();
      } catch {}
    };
  }, [recorder, player]);

  const startRecording = async () => {
    if (busy || recording) return;
    setBusy(true);
    setError('');
    try {
      const permission = await requestRecordingPermissionsAsync();
      if (!permission.granted) {
        setPermissionDenied(true);
        return;
      }
      setPermissionDenied(false);
      if (playerStatus.playing) player.pause();
      onRecordingStart?.();
      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
        interruptionMode: 'mixWithOthers',
      });
      await recorder.prepareToRecordAsync();
      recorder.record();
      setRecording(true);
      setUri(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : tr("无法开始录音"));
      onNotice?.(tr("无法开始录音，请检查麦克风权限"), 'error');
    } finally {
      setBusy(false);
    }
  };

  const stopRecording = async () => {
    if (busy || !recording) return;
    setBusy(true);
    try {
      await recorder.stop();
      await setAudioModeAsync({
        allowsRecording: false,
        playsInSilentMode: true,
        interruptionMode: 'mixWithOthers',
      });
      const nextUri = recorder.uri;
      setRecording(false);
      if (nextUri) {
        setUri(nextUri);
        onNotice?.(tr("录音完成，可以回放对比"), 'success');
      } else {
        onNotice?.(tr("没有拿到录音文件"), 'error');
      }
    } catch (err) {
      setRecording(false);
      setError(err instanceof Error ? err.message : tr("停止录音失败"));
    } finally {
      setBusy(false);
    }
  };

  const togglePlayback = async () => {
    if (!uri) return;
    try {
      if (playerStatus.playing) {
        player.pause();
        return;
      }
      player.replace({ uri });
      await player.seekTo(0);
      player.play();
    } catch (err) {
      setError(err instanceof Error ? err.message : tr("回放失败"));
    }
  };

  const discardRecording = () => {
    try {
      player.pause();
    } catch {}
    setUri(null);
    setError('');
    onNotice?.(tr("已丢弃这段录音"), 'info');
  };

  return (
    <View>
      <View
        style={{
          backgroundColor: theme.colors.surfaceAlt,
          borderRadius: RADIUS.control,
          padding: 14,
          marginBottom: 12,
        }}
      >
        <Text style={{ color: theme.colors.text, fontSize: 14, fontWeight: '800' }}>
          {recording
            ? tr("正在录音 {seconds}s…", { seconds: elapsed })
            : uri
              ? tr("已录好，可以回放对比")
              : tr("跟读当前字幕句")}
        </Text>
        <Text style={{ color: theme.colors.textSecondary, fontSize: 12, lineHeight: 18, marginTop: 5 }}>
          {permissionDenied
            ? tr("没有麦克风权限。请到系统设置里允许 Kissly 使用麦克风后再试。")
            : tr("录音会自动暂停视频；松手后播放自己的声音，和原音频对比发音。录音只保存在本机缓存。")}
        </Text>
        {error ? (
          <Text style={{ color: theme.colors.danger, fontSize: 12, marginTop: 6 }}>{error}</Text>
        ) : null}
        {permissionDenied ? (
          <AppPressable
            onPress={() => void Linking.openSettings()}
            style={[
              styles.smallBtn,
              { borderColor: theme.colors.border, marginTop: 10 },
            ]}
          >
            <Text style={{ color: theme.colors.text, fontSize: 12.5, fontWeight: '700' }}>{tr("去系统设置")}</Text>
          </AppPressable>
        ) : null}
      </View>

      <View style={{ flexDirection: 'row', gap: 8 }}>
        {recording ? (
          <AppPressable
            onPress={() => void stopRecording()}
            disabled={busy}
            style={[styles.mainBtn, { backgroundColor: theme.colors.danger, opacity: busy ? 0.6 : 1 }]}
          >
            <Ionicons name="stop" size={17} color="#FFFFFF" />
            <Text style={{ color: '#FFFFFF', fontSize: 13.5, fontWeight: '800' }}>{tr("停止录音")}</Text>
          </AppPressable>
        ) : (
          <AppPressable
            onPress={() => void startRecording()}
            disabled={busy}
            style={[styles.mainBtn, { backgroundColor: theme.colors.primary, opacity: busy ? 0.6 : 1 }]}
          >
            <Ionicons name="mic" size={17} color="#FFFFFF" />
            <Text style={{ color: '#FFFFFF', fontSize: 13.5, fontWeight: '800' }}>{tr("开始跟读录音")}</Text>
          </AppPressable>
        )}
        {uri && !recording ? (
          <>
            <AppPressable
              onPress={() => void togglePlayback()}
              style={[styles.secondaryBtn, { backgroundColor: theme.colors.surfaceAlt }]}
            >
              <Ionicons
                name={playerStatus.playing ? 'pause' : 'play'}
                size={16}
                color={theme.colors.text}
              />
              <Text style={{ color: theme.colors.text, fontSize: 12.5, fontWeight: '800' }}>
                {playerStatus.playing ? tr("暂停") : tr("回放")}
              </Text>
            </AppPressable>
            <AppPressable
              onPress={discardRecording}
              style={[styles.secondaryBtn, { backgroundColor: theme.colors.surfaceAlt }]}
            >
              <Ionicons name="trash-outline" size={16} color={theme.colors.textSecondary} />
            </AppPressable>
          </>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  mainBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 44,
    borderRadius: RADIUS.control,
  },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    height: 44,
    paddingHorizontal: 14,
    borderRadius: RADIUS.control,
  },
  smallBtn: {
    height: 34,
    paddingHorizontal: 14,
    borderRadius: RADIUS.pill,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'flex-start',
  },
});