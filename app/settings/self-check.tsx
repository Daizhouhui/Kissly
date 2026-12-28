import { ScreenErrorBoundary } from '@/src/app/root/ScreenErrorBoundary';
import SelfCheckScreen from '@/src/app/screens/settings/SelfCheckScreen';

export default function Route() {
  return (
    <ScreenErrorBoundary>
      <SelfCheckScreen />
    </ScreenErrorBoundary>
  );
}
