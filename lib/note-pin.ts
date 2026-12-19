import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const key = 'adventools_note_lock_pin';

// Sérialiser la migration et les changements depuis les deux écrans.
let pending = Promise.resolve();
function serialized<T>(work: () => Promise<T>): Promise<T> {
  const result = pending.then(work);
  pending = result.then(() => {}, () => {});
  return result;
}

async function loadPin() {
  if (Platform.OS === 'web') return AsyncStorage.getItem(key);
  const current = await SecureStore.getItemAsync(key);
  const legacy = await AsyncStorage.getItem(key);
  if (legacy) {
    if (!current) await SecureStore.setItemAsync(key, legacy);
    await AsyncStorage.removeItem(key);
  }
  return current || legacy;
}

export const readNotePin = () => serialized(loadPin);

export function changeNotePin(previous: string, next: string) {
  return serialized(async () => {
    const current = await loadPin();
    if ((current || '') !== previous || !/^\d{4,8}$/.test(next)) return false;
    if (Platform.OS === 'web') await AsyncStorage.setItem(key, next);
    else await SecureStore.setItemAsync(key, next);
    return true;
  });
}
