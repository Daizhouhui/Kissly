import { ScreenErrorBoundary } from '@/src/app/root/ScreenErrorBoundary';
import LanguageSettingsScreen from '@/src/app/screens/settings/LanguageSettingsScreen';

export default function Route() {
  return (
    <ScreenErrorBoundary>
      <LanguageSettingsScreen />
    </ScreenErrorBoundary>
  );
}
