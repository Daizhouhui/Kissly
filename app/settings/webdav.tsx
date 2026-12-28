import { ScreenErrorBoundary } from '@/src/app/root/ScreenErrorBoundary';
import WebdavSettingsScreen from '@/src/app/screens/settings/WebdavSettingsScreen';

export default function Route() {
  return (
    <ScreenErrorBoundary>
      <WebdavSettingsScreen />
    </ScreenErrorBoundary>
  );
}
