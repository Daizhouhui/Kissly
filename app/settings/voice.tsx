import { ScreenErrorBoundary } from '@/src/app/root/ScreenErrorBoundary';
import VoiceSettingsScreen from '@/src/app/screens/settings/VoiceSettingsScreen';

export default function Route() {
  return (
    <ScreenErrorBoundary>
      <VoiceSettingsScreen />
    </ScreenErrorBoundary>
  );
}
