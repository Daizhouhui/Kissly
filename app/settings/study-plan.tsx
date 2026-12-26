import { ScreenErrorBoundary } from '@/src/app/root/ScreenErrorBoundary';
import StudyPlanSettingsScreen from '@/src/app/screens/settings/StudyPlanSettingsScreen';

export default function Route() {
  return (
    <ScreenErrorBoundary>
      <StudyPlanSettingsScreen />
    </ScreenErrorBoundary>
  );
}
