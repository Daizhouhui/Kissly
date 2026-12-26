import * as SplashScreen from 'expo-splash-screen';
import { RootLayout } from '@/src/app/root/RootLayout';

SplashScreen.preventAutoHideAsync().catch(() => undefined);

export default RootLayout;
