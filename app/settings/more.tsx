import { ScreenErrorBoundary } from '@/src/app/root/ScreenErrorBoundary';
import MoreSettingsScreen from '@/src/app/screens/settings/MoreSettingsScreen';

export default function Route() {
  return (
    <ScreenErrorBoundary>
      <MoreSettingsScreen />
    </ScreenErrorBoundary>
  );
}
