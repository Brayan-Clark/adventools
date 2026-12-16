// ---------------------------------------------------------------------------
// Moteur de la voix MG-Voca (ONNX Runtime). Chargé UNIQUEMENT au moment de
// lire, par `import()` dans un try : si le moteur natif manque ou échoue,
// la lecture passe à la voix du téléphone, sans casser l'écran.
// ---------------------------------------------------------------------------
import * as FileSystem from 'expo-file-system/legacy';
import { InferenceSession, Tensor } from 'onnxruntime-react-native';
import { phonemize, NothingToPronounce } from './mg-text';
import { mgVocaDir, type VocaConfig } from './mgvoca';

const MODEL = 'mgvoca.onnx';
const CONFIG = 'mgvoca.json';
const plainPath = (uri: string) => uri.replace(/^file:\/\//, '');

// ── Synthèse ─────────────────────────────────────────────────────────────────
let session: InferenceSession | null = null;
let config: VocaConfig | null = null;

async function load(): Promise<{ session: InferenceSession; config: VocaConfig }> {
  if (session && config) return { session, config };
  config = JSON.parse(await FileSystem.readAsStringAsync(mgVocaDir() + CONFIG)) as VocaConfig;
  session = await InferenceSession.create(plainPath(mgVocaDir() + MODEL));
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
