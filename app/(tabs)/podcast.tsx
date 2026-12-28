import { ScreenErrorBoundary } from '@/src/app/root/ScreenErrorBoundary';
import PodcastScreen from '@/src/app/screens/podcast/PodcastScreen';

export default function Route() {
  return (
    <ScreenErrorBoundary>
      <PodcastScreen />
    </ScreenErrorBoundary>
  );
}
