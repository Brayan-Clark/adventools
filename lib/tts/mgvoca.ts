// ---------------------------------------------------------------------------
// MG-Voca : voix malgaches neuronales (femme, homme), sur le téléphone.
//
// Le modèle (21 Mo, ONNX) est téléchargé une fois, à la demande, depuis
// Hugging Face (révision figée), puis tout se passe hors ligne avec
// ONNX Runtime. Voix entraînées sur Afrivoice Malagasy (Digital Umuganda,
// CC BY 4.0) ; moteur tiny-voca / mg-voca (Apache 2.0).
// ---------------------------------------------------------------------------
import * as FileSystem from 'expo-file-system/legacy';
import CryptoJS from 'crypto-js';
import { frontendIdentityJson } from './mg-text';

const REPO = 'darioooooo0o/malagasy-tts-mgvoca';
const REVISION = '9474e447c0a9b63b44fea19e833f2999038738bf';
const BASE = `https://huggingface.co/${REPO}/resolve/${REVISION}/onnx/`;
const MODEL = { name: 'mgvoca.onnx', size: 21356577 };
const CONFIG = { name: 'mgvoca.json', size: 740 };
export const MGVOCA_BYTES = MODEL.size + CONFIG.size;
export const MGVOCA_SPEAKERS = ['female', 'male'] as const;

export const mgVocaDir = () => `${FileSystem.documentDirectory}voices/mgvoca/`;

export interface VocaConfig {
  sample_rate: number;
  max_tokens: number;
  frontend_fingerprint: string;
}

let fingerprint = '';
const expectedFingerprint = () => (fingerprint ||= CryptoJS.SHA256(CryptoJS.enc.Utf8.parse(frontendIdentityJson())).toString());

async function sizeOf(uri: string): Promise<number> {
  const info = await FileSystem.getInfoAsync(uri);
  return info.exists && !info.isDirectory ? (info as { size?: number }).size ?? 0 : 0;
}

export async function isMgVocaInstalled(): Promise<boolean> {
  return (await sizeOf(mgVocaDir() + MODEL.name)) === MODEL.size && (await sizeOf(mgVocaDir() + CONFIG.name)) === CONFIG.size;
}

// Téléchargement : la configuration d'abord (empreinte vérifiée), puis le
// modèle dans un fichier « .part » renommé seulement s'il est complet.
export async function downloadMgVoca(onProgress?: (fraction: number) => void): Promise<void> {
  await FileSystem.makeDirectoryAsync(mgVocaDir(), { intermediates: true });
  const cfgTmp = `${mgVocaDir()}${CONFIG.name}.part`;
  await FileSystem.downloadAsync(BASE + CONFIG.name, cfgTmp);
  const cfg = JSON.parse(await FileSystem.readAsStringAsync(cfgTmp)) as VocaConfig;
  if (cfg.frontend_fingerprint !== expectedFingerprint()) {
    await FileSystem.deleteAsync(cfgTmp, { idempotent: true });
    throw new Error('Version de la voix incompatible avec l’application.');
  }
  const modelTmp = `${mgVocaDir()}${MODEL.name}.part`;
  await FileSystem.deleteAsync(modelTmp, { idempotent: true });
  const task = FileSystem.createDownloadResumable(BASE + MODEL.name, modelTmp, {}, (p) => {
    if (p.totalBytesExpectedToWrite > 0) onProgress?.(p.totalBytesWritten / p.totalBytesExpectedToWrite);
  });
  const res = await task.downloadAsync();
  if (!res || res.status !== 200 || (await sizeOf(modelTmp)) !== MODEL.size) {
    await FileSystem.deleteAsync(modelTmp, { idempotent: true });
    throw new Error('Téléchargement incomplet, réessayez.');
  }
  await FileSystem.moveAsync({ from: cfgTmp, to: mgVocaDir() + CONFIG.name });
  await FileSystem.moveAsync({ from: modelTmp, to: mgVocaDir() + MODEL.name });
}

// Le moteur (ONNX Runtime) n'est jamais chargé ici : seulement à la lecture,
// par ./mgvoca-engine — un moteur absent ne peut pas casser un écran.
export async function removeMgVoca(): Promise<void> {
  try {
    await (await import('./mgvoca-engine')).unloadMgVoca();
  } catch {
    /* moteur jamais chargé */
  }
  await FileSystem.deleteAsync(mgVocaDir(), { idempotent: true });
}

