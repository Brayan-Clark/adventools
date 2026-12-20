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
  // Une erreur de lecture n'est pas une absence de code. Ne jamais essayer
  // une ancienne valeur quand le stockage sécurisé ne répond pas.
  const current = await SecureStore.getItemAsync(key);
  if (current !== null) {
    if (!current) throw new Error('Invalid PIN record');
    return current;
  }
  return AsyncStorage.getItem(key);
}

async function storeAndCheck(pin: string) {
  await SecureStore.setItemAsync(key, pin);
  if (await SecureStore.getItemAsync(key) !== pin) throw new Error('PIN write not confirmed');
}

export const readNotePin = () => serialized(loadPin);

export type PinResult = 'ok' | 'wrong' | 'missing' | 'unavailable';

export function verifyNotePin(input: string): Promise<PinResult> {
  return serialized<PinResult>(async () => {
    const pin = await loadPin();
    if (!pin) return 'missing';
    if (input !== pin) return 'wrong';
    if (Platform.OS !== 'web') {
      // Ne tenter la migration qu'après vérification. Une erreur d'écriture
      // ne doit pas invalider un PIN déjà vérifié ni effacer l'original.
      try {
        const legacy = await AsyncStorage.getItem(key);
        if (legacy === pin) {
          const current = await SecureStore.getItemAsync(key);
          if (current === null) await storeAndCheck(pin);
          else if (current !== pin) return 'unavailable';
          await AsyncStorage.removeItem(key);
        }
      } catch {
        // On réessaiera à la prochaine ouverture.
      }
    }
    return 'ok';
  }).catch(() => 'unavailable' as const);
}

export function changeNotePin(previous: string, next: string, confirmation: string) {
  if (next !== confirmation || !/^\d{4,8}$/.test(next)) return Promise.resolve(false);
  return serialized(async () => {
    const current = await loadPin();
    if ((current || '') !== previous) return false;
    if (Platform.OS === 'web') await AsyncStorage.setItem(key, next);
    else {
      await storeAndCheck(next);
      await AsyncStorage.removeItem(key).catch(() => {});
    }
    return true;
  });
}
