import { ScreenErrorBoundary } from '@/src/app/root/ScreenErrorBoundary';
import PlaybackSettingsScreen from '@/src/app/screens/settings/PlaybackSettingsScreen';

export default function Route() {
  return (
    <ScreenErrorBoundary>
      <PlaybackSettingsScreen />
    </ScreenErrorBoundary>
  );
}
