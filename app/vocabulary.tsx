import { ScreenErrorBoundary } from '@/src/app/root/ScreenErrorBoundary';
import VocabularyScreen from '@/src/app/screens/learning/VocabularyScreen';

export default function Route() {
  return (
    <ScreenErrorBoundary>
      <VocabularyScreen />
    </ScreenErrorBoundary>
  );
}
