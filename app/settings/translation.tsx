import { ScreenErrorBoundary } from '@/src/app/root/ScreenErrorBoundary';
import TranslationSettingsScreen from '@/src/app/screens/settings/TranslationSettingsScreen';

export default function Route() {
  return (
    <ScreenErrorBoundary>
      <TranslationSettingsScreen />
    </ScreenErrorBoundary>
  );
}
