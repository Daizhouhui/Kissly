import { ScreenErrorBoundary } from '@/src/app/root/ScreenErrorBoundary';
import AddSubscriptionScreen from '@/src/app/screens/subscriptions/AddSubscriptionScreen';

export default function Route() {
  return (
    <ScreenErrorBoundary>
      <AddSubscriptionScreen />
    </ScreenErrorBoundary>
  );
}
