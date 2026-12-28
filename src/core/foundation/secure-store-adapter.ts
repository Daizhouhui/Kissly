import * as SecureStore from 'expo-secure-store';

import type { SecretStore } from './secrets';

export function createSecureStoreAdapter(): SecretStore {
  return {
    async get(name) {
      return SecureStore.getItemAsync(name);
    },
    async set(name, value) {
      await SecureStore.setItemAsync(name, value);
    },
    async delete(name) {
      await SecureStore.deleteItemAsync(name);
    },
  };
}
