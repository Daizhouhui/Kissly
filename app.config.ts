import type { ConfigContext, ExpoConfig } from 'expo/config';
import pkg from './package.json';

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: config.name ?? 'Kissly',
  slug: config.slug ?? 'kissly',
  version: pkg.version,
});