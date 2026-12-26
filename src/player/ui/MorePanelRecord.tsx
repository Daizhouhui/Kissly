import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
  useAudioRecorder,
} from 'expo-audio';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { playerT } from '../i18n';
import type { PlayerController } from '../state/controller';
import { usePlayerT } from './hooks';
import { SectionTitle, TextButton } from './primitives';
import { PLAYER_FONT_SIZE, PLAYER_SPACING, type PlayerTheme } from './theme';
import { usePlayerStyles } from './themeContext';

export function MorePanelRecord(props: { controller: PlayerController }) {
  const { styles } = usePlayerStyles(createStyles);
  const { controller } = props;
  usePlayerT();
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const player = useAudioPlayer();
  const status = useAudioPlayerStatus(player);
  const [recording, setRecording] = useState(false);
  const [uri, setUri] = useState<string | null>(null);
  const [message, setMessage] = useState<string>(() => playerT('more.recordHint'));
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    return () => {
      try {
        if (recorder.isRecording) void recorder.stop();
        player.pause();
      } catch {
        setMessage(playerT('more.recordDiscarded'));
      }
    };
  }, [recorder, player]);

  const start = async () => {
    if (busy || recording) return;
    setBusy(true);
    try {
      const permission = await requestRecordingPermissionsAsync();
      if (!permission.granted) {
        setMessage(playerT('more.recordPermissionDenied'));
        return;
      }
      controller.act({ kind: 'pause' });
      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
        interruptionMode: 'mixWithOthers',
      });
      await recorder.prepareToRecordAsync();
      recorder.record();
      setRecording(true);
      setUri(null);
      setMessage(playerT('more.recordStarted'));
    } catch {
      setMessage(playerT('more.recordStartFailedHint'));
    } finally {
      setBusy(false);
    }
  };

  const stop = async () => {
    if (busy || !recording) return;
    setBusy(true);
    try {
      await recorder.stop();
      await setAudioModeAsync({
        allowsRecording: false,
        playsInSilentMode: true,
        interruptionMode: 'mixWithOthers',
      });
      setRecording(false);
      const nextUri = recorder.uri;
      if (nextUri) {
        setUri(nextUri);
        setMessage(playerT('more.recordFinished'));
      } else {
        setMessage(playerT('more.recordNoFile'));
      }
    } catch {
      setRecording(false);
      setMessage(playerT('more.recordStopFailed'));
    } finally {
      setBusy(false);
    }
  };

  const togglePlayback = () => {
    if (!uri) return;
    try {
      if (status.playing) {
        player.pause();
        return;
      }
      player.replace({ uri });
      player.play();
    } catch {
      setMessage(playerT('more.recordPlayFailed'));
    }
  };

  const discard = () => {
    try {
      player.pause();
    } catch {
      setMessage(playerT('more.recordPlayFailed'));
    }
    setUri(null);
    setMessage(playerT('more.recordHint'));
  };

  return (
    <View testID="more-panel-record">
      <SectionTitle title={playerT('more.record')} subtitle={message} />
      <View style={styles.actions}>
        {recording ? (
          <TextButton
            label={playerT('more.recordStop')}
            onPress={() => void stop()}
            disabled={busy}
            testID="record-stop"
          />
        ) : (
          <TextButton
            label={playerT('more.recordStart')}
            onPress={() => void start()}
            disabled={busy}
            testID="record-start"
          />
        )}
        <TextButton
          label={playerT('more.recordPlay')}
          onPress={togglePlayback}
          disabled={!uri}
          testID="record-play"
        />
        <TextButton
          label={playerT('more.recordDelete')}
          onPress={discard}
          disabled={!uri}
          testID="record-delete"
        />
      </View>
      <Text style={styles.hint}>{playerT('more.recordHint')}</Text>
    </View>
  );
}

const createStyles = (theme: PlayerTheme) =>
  StyleSheet.create({
    actions: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: PLAYER_SPACING.xs,
      paddingHorizontal: PLAYER_SPACING.md,
      paddingVertical: PLAYER_SPACING.sm,
    },
    hint: {
      color: theme.colors.textMuted,
      fontSize: PLAYER_FONT_SIZE.small,
      paddingHorizontal: PLAYER_SPACING.md,
    },
  });
