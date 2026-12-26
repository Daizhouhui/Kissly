import { ScreenErrorBoundary } from '@/src/app/root/ScreenErrorBoundary';
import FeedScreen from '@/src/app/screens/feed/FeedScreen';

export default function Route() {
  return (
    <ScreenErrorBoundary>
      <FeedScreen />
    </ScreenErrorBoundary>
  );
}
