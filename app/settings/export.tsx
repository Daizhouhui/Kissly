import { ScreenErrorBoundary } from '@/src/app/root/ScreenErrorBoundary';
import ExportSettingsScreen from '@/src/app/screens/settings/ExportSettingsScreen';

export default function Route() {
  return (
    <ScreenErrorBoundary>
      <ExportSettingsScreen />
    </ScreenErrorBoundary>
  );
}
