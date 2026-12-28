import { ScreenErrorBoundary } from '@/src/app/root/ScreenErrorBoundary';
import WatchRedirectScreen from '@/src/app/screens/watch/WatchRedirectScreen';

export default function Route() {
  return (
    <ScreenErrorBoundary>
      <WatchRedirectScreen />
    </ScreenErrorBoundary>
  );
}
