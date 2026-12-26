import { ScreenErrorBoundary } from '@/src/app/root/ScreenErrorBoundary';
import HistoryScreen from '@/src/app/screens/learning/HistoryScreen';

export default function Route() {
  return (
    <ScreenErrorBoundary>
      <HistoryScreen />
    </ScreenErrorBoundary>
  );
}
