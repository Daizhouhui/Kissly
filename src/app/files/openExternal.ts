import { Linking } from 'react-native';
import * as WebBrowser from 'expo-web-browser';

export async function openExternalUrl(url: string): Promise<void> {
  try {
    await WebBrowser.openBrowserAsync(url, { enableBarCollapsing: true });
  } catch {
    await Linking.openURL(url).catch(() => undefined);
  }
}
