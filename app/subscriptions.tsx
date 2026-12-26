import { ScreenErrorBoundary } from '@/src/app/root/ScreenErrorBoundary';
import SubscriptionsScreen from '@/src/app/screens/subscriptions/SubscriptionsScreen';

export default function Route() {
  return (
    <ScreenErrorBoundary>
      <SubscriptionsScreen />
    </ScreenErrorBoundary>
  );
}
