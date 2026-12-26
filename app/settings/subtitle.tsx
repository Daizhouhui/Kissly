import { ScreenErrorBoundary } from '@/src/app/root/ScreenErrorBoundary';
import SubtitleSettingsScreen from '@/src/app/screens/settings/SubtitleSettingsScreen';

export default function Route() {
  return (
    <ScreenErrorBoundary>
      <SubtitleSettingsScreen />
    </ScreenErrorBoundary>
  );
}
