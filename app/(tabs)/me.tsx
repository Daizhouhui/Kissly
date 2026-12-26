import { ScreenErrorBoundary } from '@/src/app/root/ScreenErrorBoundary';
import MeScreen from '@/src/app/screens/me/MeScreen';

export default function Route() {
  return (
    <ScreenErrorBoundary>
      <MeScreen />
    </ScreenErrorBoundary>
  );
}
