import { Image } from 'expo-image';
import { StyleSheet, Text, View } from 'react-native';
import { FONT_WEIGHT } from '@/src/core/foundation/tokens';
import { useTheme } from '@/src/ui/theme/useTheme';
import { normalizeYoutubeAvatarUrl } from '@/src/app/facades/youtubeProbe';

export function ChannelAvatar({
  uri,
  name,
  size = 40,
}: {
  uri?: string;
  name: string;
  size?: number;
}) {
  const theme = useTheme();
  const safeUri = normalizeYoutubeAvatarUrl(uri);
  const initial = (name || '?').trim().charAt(0).toUpperCase() || '?';
  if (safeUri) {
    return (
      <Image
        source={{ uri: safeUri }}
        style={{ width: size, height: size, borderRadius: size / 2 }}
        contentFit="cover"
        accessibilityLabel={name}
      />
    );
  }
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.fallback,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: theme.colors.primarySoft,
        },
      ]}
    >
      <Text style={[styles.initial, { color: theme.colors.primary, fontSize: size * 0.42 }]}>
        {initial}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  fallback: { alignItems: 'center', justifyContent: 'center' },
  initial: { fontWeight: FONT_WEIGHT.heavy },
});
