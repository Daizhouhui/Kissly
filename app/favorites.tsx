import { ScreenErrorBoundary } from '@/src/app/root/ScreenErrorBoundary';
import FavoritesScreen from '@/src/app/screens/learning/FavoritesScreen';

export default function Route() {
  return (
    <ScreenErrorBoundary>
      <FavoritesScreen />
    </ScreenErrorBoundary>
  );
}
