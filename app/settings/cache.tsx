import { ScreenErrorBoundary } from '@/src/app/root/ScreenErrorBoundary';
import CacheSettingsScreen from '@/src/app/screens/settings/CacheSettingsScreen';

export default function Route() {
  return (
    <ScreenErrorBoundary>
      <CacheSettingsScreen />
    </ScreenErrorBoundary>
  );
}
