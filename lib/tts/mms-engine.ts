// ---------------------------------------------------------------------------
// Moteur des voix MMS-TTS (Meta, ONNX Runtime), sur le téléphone.
//
// Le modèle est un VITS exporté par Transformers.js : entrées `input_ids` et
// `attention_mask` (int64), sortie `waveform` (Float32, 16 kHz).
// Le tokenizer est simple : minuscules, caractères du vocabulaire seulement,
// puis un jeton « blanc » (id 0) inséré entre chaque caractère.
// ---------------------------------------------------------------------------
import * as FileSystem from 'expo-file-system/legacy';
import { InferenceSession, Tensor } from 'onnxruntime-react-native';
import { mmsVoiceDir } from './catalog';
import { normalizeText } from './mg-text';

const plainPath = (uri: string) => uri.replace(/^file:\/\//, '');

interface LoadedVoice {
  session: InferenceSession;
  vocab: Record<string, number>;
  sampleRate: number;
}

const loaded = new Map<string, LoadedVoice>();

async function load(voiceId: string): Promise<LoadedVoice> {
  const existing = loaded.get(voiceId);
  if (existing) return existing;
  // Un seul modèle en mémoire à la fois (environ 38 Mo chacun).
  if (loaded.size) await unloadMmsVoice();
  const dir = mmsVoiceDir(voiceId);
  const vocab = JSON.parse(await FileSystem.readAsStringAsync(dir + 'vocab.json')) as Record<string, number>;
  const config = JSON.parse(await FileSystem.readAsStringAsync(dir + 'config.json')) as { sampling_rate?: number };
  const session = await InferenceSession.create(plainPath(dir + 'model.onnx'));
  const entry: LoadedVoice = { session, vocab, sampleRate: config.sampling_rate || 16000 };
  loaded.set(voiceId, entry);
  return entry;
}

export async function preloadMmsVoice(voiceId: string): Promise<void> {
  await load(voiceId);
}

export async function unloadMmsVoice(voiceId?: string): Promise<void> {
  if (voiceId) {
    const entry = loaded.get(voiceId);
    loaded.delete(voiceId);
    await entry?.session?.release?.();
    return;
  }
  const all = [...loaded.values()];
  loaded.clear();
  for (const entry of all) await entry.session?.release?.();
}

const i64 = (values: number[]) => new Tensor('int64', BigInt64Array.from(values.map((v) => BigInt(v))), [1, values.length]);

// Texte → ids avec jeton blanc entre chaque caractère (comme VitsTokenizer).
function encode(text: string, vocab: Record<string, number>): number[] {
  const chars: number[] = [];
  for (const ch of text.toLowerCase()) {
    const id = vocab[ch];
    if (id !== undefined) chars.push(id);
  }
  if (!chars.length) return [];
  const out: number[] = [0];
  for (const id of chars) {
    out.push(id, 0);
  }
  return out;
}

function resample(pcm: Float32Array, rate: number): Float32Array {
  if (!rate || Math.abs(rate - 1) < 0.01) return pcm;
  const length = Math.max(1, Math.round(pcm.length / rate));
  const out = new Float32Array(length);
  for (let i = 0; i < length; i += 1) {
    const pos = i * rate;
    const a = Math.floor(pos);
    const b = Math.min(pcm.length - 1, a + 1);
    const f = pos - a;
    out[i] = pcm[a] * (1 - f) + pcm[b] * f;
  }
  return out;
}

const MAX_CHARS = 180;

export async function synthesizeMms(
  voiceId: string,
  sentence: string,
  rate = 1,
): Promise<{ pcm: Float32Array; sampleRate: number } | null> {
  const { session, vocab, sampleRate } = await load(voiceId);
  let text = sentence.trim().normalize('NFC');
  // Variantes orthographiques absentes des vocabulaires de ces modèles.
  if (voiceId === 'mms-ro') text = text.replace(/[Țț]/g, 'ţ').replace(/[Şş]/g, 'ș');
  if (voiceId === 'mms-ru') text = text.replace(/[Ёё]/g, 'е');
  if (!text) return null;
  // Voix malgache MMS : les chiffres, dates et montants sont lus en mots
  // malgaches (comme pour MG-Voca), sinon la voix bute dessus.
  if (voiceId === 'mms-mg') {
    try {
      text = normalizeText(text);
    } catch {
      /* on garde le texte tel quel */
    }
  }

  const ids = encode(text, vocab);
  if (!ids.length) return null;

  // Trop long : on coupe à l'espace le plus proche du milieu, puis on relit.
  if (ids.length > MAX_CHARS * 2 + 1) {
    const mid = text.length / 2;
    let cut = -1;
    for (let i = 1; i < text.length - 1; i += 1) {
      if (/\s/.test(text[i]) && (cut < 0 || Math.abs(i - mid) < Math.abs(cut - mid))) cut = i;
    }
    if (cut < 0) cut = Math.floor(mid);
    const a = await synthesizeMms(voiceId, text.slice(0, cut), rate);
    const b = await synthesizeMms(voiceId, text.slice(cut), rate);
    if (!a) return b;
    if (!b) return a;
    const both = new Float32Array(a.pcm.length + b.pcm.length);
    both.set(a.pcm);
    both.set(b.pcm, a.pcm.length);
    return { pcm: both, sampleRate: a.sampleRate };
  }

  // Certains exports proposent aussi un spectrogramme volumineux.
  const output = session.outputNames.includes('waveform') ? 'waveform' : session.outputNames[0];
  const out = await session.run({
    input_ids: i64(ids),
    attention_mask: i64(ids.map(() => 1)),
  }, [output]);
  let pcm = out[output]?.data as Float32Array | undefined;
  if (!pcm || !pcm.length) return null;

  // Retire un éventuel silence aux bords (léger, pour ne pas couper les mots).
  const threshold = 0.006;
  let first = -1;
  let last = -1;
  for (let i = 0; i < pcm.length; i += 1) {
    if (Math.abs(pcm[i]) > threshold) {
      if (first < 0) first = i;
      last = i;
    }
  }
  const margin = Math.round(0.08 * sampleRate);
  if (first >= 0) pcm = pcm.slice(Math.max(0, first - margin), Math.min(pcm.length, last + margin + 1));

  pcm = resample(pcm, rate);
  let peak = 0;
  for (let i = 0; i < pcm.length; i += 1) peak = Math.max(peak, Math.abs(pcm[i]));
  if (peak > 0.99) {
    const copy = new Float32Array(pcm.length);
    for (let i = 0; i < pcm.length; i += 1) copy[i] = (pcm[i] / peak) * 0.99;
    pcm = copy;
  }
  return { pcm, sampleRate };
}
