import { ScreenErrorBoundary } from '@/src/app/root/ScreenErrorBoundary';
import NotFoundScreen from '@/src/app/screens/not-found/NotFoundScreen';

export default function Route() {
  return (
    <ScreenErrorBoundary>
      <NotFoundScreen />
    </ScreenErrorBoundary>
  );
}
