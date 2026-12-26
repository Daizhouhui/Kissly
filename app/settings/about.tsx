import { ScreenErrorBoundary } from '@/src/app/root/ScreenErrorBoundary';
import AboutSettingsScreen from '@/src/app/screens/settings/AboutSettingsScreen';

export default function Route() {
  return (
    <ScreenErrorBoundary>
      <AboutSettingsScreen />
    </ScreenErrorBoundary>
  );
}
