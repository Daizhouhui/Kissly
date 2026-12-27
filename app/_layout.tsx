import * as SplashScreen from 'expo-splash-screen';
import { LogBox } from 'react-native';
import { RootLayout } from '@/src/app/root/RootLayout';

SplashScreen.preventAutoHideAsync().catch(() => undefined);
if (__DEV__) LogBox.ignoreLogs(['[KisslyPerf]']);

export default RootLayout;
