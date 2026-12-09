import * as SecureStore from 'expo-secure-store'
import type { KeyValueStore } from './session'

/** OS keystore (Android Keystore / iOS Keychain), readable only while unlocked, never synced. */
const OPTS = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY }

export const secureStore: KeyValueStore = {
  get: (k) => SecureStore.getItemAsync(k, OPTS),
  set: (k, v) => SecureStore.setItemAsync(k, v, OPTS),
  remove: (k) => SecureStore.deleteItemAsync(k, OPTS),
}
