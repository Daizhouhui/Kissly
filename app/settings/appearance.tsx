import { ScreenErrorBoundary } from '@/src/app/root/ScreenErrorBoundary';
import AppearanceSettingsScreen from '@/src/app/screens/settings/AppearanceSettingsScreen';

export default function Route() {
  return (
    <ScreenErrorBoundary>
      <AppearanceSettingsScreen />
    </ScreenErrorBoundary>
  );
}
