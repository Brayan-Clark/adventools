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
import { InferenceSession, Tensor } from 'onnxruntime-react-native';
import { phonemize, frontendIdentityJson, NothingToPronounce } from './mg-text';

const REPO = 'darioooooo0o/malagasy-tts-mgvoca';
const REVISION = '9474e447c0a9b63b44fea19e833f2999038738bf';
const BASE = `https://huggingface.co/${REPO}/resolve/${REVISION}/onnx/`;
const MODEL = { name: 'mgvoca.onnx', size: 21356577 };
const CONFIG = { name: 'mgvoca.json', size: 740 };
export const MGVOCA_BYTES = MODEL.size + CONFIG.size;
export const MGVOCA_SPEAKERS = ['female', 'male'] as const;

const dir = () => `${FileSystem.documentDirectory}voices/mgvoca/`;
const plainPath = (uri: string) => uri.replace(/^file:\/\//, '');

interface VocaConfig {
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
  return (await sizeOf(dir() + MODEL.name)) === MODEL.size && (await sizeOf(dir() + CONFIG.name)) === CONFIG.size;
}

// Téléchargement : la configuration d'abord (empreinte vérifiée), puis le
// modèle dans un fichier « .part » renommé seulement s'il est complet.
export async function downloadMgVoca(onProgress?: (fraction: number) => void): Promise<void> {
  await FileSystem.makeDirectoryAsync(dir(), { intermediates: true });
  const cfgTmp = `${dir()}${CONFIG.name}.part`;
  await FileSystem.downloadAsync(BASE + CONFIG.name, cfgTmp);
  const cfg = JSON.parse(await FileSystem.readAsStringAsync(cfgTmp)) as VocaConfig;
  if (cfg.frontend_fingerprint !== expectedFingerprint()) {
    await FileSystem.deleteAsync(cfgTmp, { idempotent: true });
    throw new Error('Version de la voix incompatible avec l’application.');
  }
  const modelTmp = `${dir()}${MODEL.name}.part`;
  await FileSystem.deleteAsync(modelTmp, { idempotent: true });
  const task = FileSystem.createDownloadResumable(BASE + MODEL.name, modelTmp, {}, (p) => {
    if (p.totalBytesExpectedToWrite > 0) onProgress?.(p.totalBytesWritten / p.totalBytesExpectedToWrite);
  });
  const res = await task.downloadAsync();
  if (!res || res.status !== 200 || (await sizeOf(modelTmp)) !== MODEL.size) {
    await FileSystem.deleteAsync(modelTmp, { idempotent: true });
    throw new Error('Téléchargement incomplet, réessayez.');
  }
  await FileSystem.moveAsync({ from: cfgTmp, to: dir() + CONFIG.name });
  await FileSystem.moveAsync({ from: modelTmp, to: dir() + MODEL.name });
}

export async function removeMgVoca(): Promise<void> {
  await unloadMgVoca();
  await FileSystem.deleteAsync(dir(), { idempotent: true });
}

// ── Synthèse ─────────────────────────────────────────────────────────────────
let session: InferenceSession | null = null;
let config: VocaConfig | null = null;

async function load(): Promise<{ session: InferenceSession; config: VocaConfig }> {
  if (session && config) return { session, config };
  config = JSON.parse(await FileSystem.readAsStringAsync(dir() + CONFIG.name)) as VocaConfig;
  session = await InferenceSession.create(plainPath(dir() + MODEL.name));
  return { session, config };
}

export async function unloadMgVoca(): Promise<void> {
  const s = session;
  session = null;
  config = null;
  await s?.release?.();
}

export const mgVocaSampleRate = async () => (await load()).config.sample_rate || 24000;

const i64 = (values: number[]) => new Tensor('int64', BigInt64Array.from(values.map((v) => BigInt(v))), [1, values.length]);

// Une phrase → échantillons (Float32, `sample_rate` du modèle), ou null si
// rien à prononcer. Trop longue : coupée à l'espace la plus proche du milieu.
export async function synthesizeMg(sentence: string, speaker: 0 | 1 = 0, rate = 1): Promise<Float32Array | null> {
  const { session: s, config: cfg } = await load();
  const maxTokens = Math.min(350, cfg.max_tokens || 350);
  let text = sentence.trim();
  if (!text) return null;
  if (!/[.!?…]$/.test(text)) text += '.';
  let p;
  try {
    p = phonemize(text);
  } catch (err) {
    if (err instanceof NothingToPronounce) return null;
    throw err;
  }
  if (p.ids.length > maxTokens) {
    const mid = sentence.length / 2;
    const spaces: number[] = [];
    for (let i = 1; i < sentence.length - 1; i += 1) if (/\s/.test(sentence[i])) spaces.push(i);
    if (!spaces.length) return null;
    const cut = spaces.reduce((a, b) => (Math.abs(b - mid) < Math.abs(a - mid) ? b : a));
    const a = await synthesizeMg(sentence.slice(0, cut), speaker, rate);
    const b = await synthesizeMg(sentence.slice(cut), speaker, rate);
    if (!a || !b) return a || b;
    const both = new Float32Array(a.length + b.length);
    both.set(a);
    both.set(b, a.length);
    return both;
  }
  const out = await s.run({
    tokens: i64(p.ids),
    stress: i64(p.stress),
    voice: new Tensor('int64', BigInt64Array.from([BigInt(speaker)]), [1]),
    speed: new Tensor('float32', new Float32Array([Math.min(2, Math.max(0.5, rate))]), [1]),
    pitch_shift: new Tensor('float32', new Float32Array([0]), [1]),
    pitch_range: new Tensor('float32', new Float32Array([1]), [1]),
  });
  let pcm = (out.audio ?? out[s.outputNames[0]]).data as Float32Array;
  // Le modèle ajoute parfois près d'une seconde de silence aux bords.
  let first = -1;
  let last = -1;
  for (let i = 0; i < pcm.length; i += 1) {
    if (Math.abs(pcm[i]) > 0.006) {
      if (first < 0) first = i;
      last = i;
    }
  }
  const margin = Math.round(0.1 * (cfg.sample_rate || 24000));
  if (first >= 0) pcm = pcm.slice(Math.max(0, first - margin), last + margin + 1);
  let peak = 0;
  for (let i = 0; i < pcm.length; i += 1) peak = Math.max(peak, Math.abs(pcm[i]));
  if (peak > 0.99) for (let i = 0; i < pcm.length; i += 1) pcm[i] = (pcm[i] / peak) * 0.99;
  return pcm;
}
