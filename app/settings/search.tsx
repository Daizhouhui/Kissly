import { ScreenErrorBoundary } from '@/src/app/root/ScreenErrorBoundary';
import SettingsSearchScreen from '@/src/app/screens/settings/SettingsSearchScreen';

export default function Route() {
  return (
    <ScreenErrorBoundary>
      <SettingsSearchScreen />
    </ScreenErrorBoundary>
  );
}
