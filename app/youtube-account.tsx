import { ScreenErrorBoundary } from '@/src/app/root/ScreenErrorBoundary';
import YoutubeAccountScreen from '@/src/app/screens/settings/YoutubeAccountScreen';

export default function Route() {
  return (
    <ScreenErrorBoundary>
      <YoutubeAccountScreen />
    </ScreenErrorBoundary>
  );
}
