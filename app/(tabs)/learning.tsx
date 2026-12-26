import { ScreenErrorBoundary } from '@/src/app/root/ScreenErrorBoundary';
import LearningHomeScreen from '@/src/app/screens/learning/LearningHomeScreen';

export default function Route() {
  return (
    <ScreenErrorBoundary>
      <LearningHomeScreen />
    </ScreenErrorBoundary>
  );
}
