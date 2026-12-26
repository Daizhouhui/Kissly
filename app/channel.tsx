import { ScreenErrorBoundary } from '@/src/app/root/ScreenErrorBoundary';
import ChannelScreen from '@/src/app/screens/channel/ChannelScreen';

export default function Route() {
  return (
    <ScreenErrorBoundary>
      <ChannelScreen />
    </ScreenErrorBoundary>
  );
}
