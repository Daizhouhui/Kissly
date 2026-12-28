import { ScreenErrorBoundary } from '@/src/app/root/ScreenErrorBoundary';
import LearningStatsScreen from '@/src/app/screens/learning/LearningStatsScreen';

export default function Route() {
  return (
    <ScreenErrorBoundary>
      <LearningStatsScreen />
    </ScreenErrorBoundary>
  );
}
