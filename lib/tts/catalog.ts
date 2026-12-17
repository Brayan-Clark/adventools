// ---------------------------------------------------------------------------
// Catalogue des voix téléchargeables (hors ligne une fois installées).
//
// • MG-Voca : 2 voix malgaches (femme, homme), 21 Mo, déjà gérée par mgvoca.ts.
// • MMS-TTS : voix neuronales Meta (CC BY-NC 4.0, app non commerciale), ~37 Mo
//   chacune, disponibles pour mg, fr, en, es, de, pt.
//
// Internet n'est nécessaire que pour le téléchargement. Une fois le fichier
// sur le téléphone, la lecture marche sans réseau.
// ---------------------------------------------------------------------------
import * as FileSystem from 'expo-file-system/legacy';
import { isMgVocaInstalled, downloadMgVoca, removeMgVoca, MGVOCA_BYTES } from './mgvoca';

export type VoiceKind = 'mgvoca' | 'mms';

export interface VoiceDef {
  id: string;
  kind: VoiceKind;
  /** Langue du texte lu par cette voix. */
  lang: string;
  /** Clé i18n du libellé affiché. */
  labelKey: string;
  /** Taille totale en octets (pour l'affichage et la vérification). */
  bytes: number;
  /** Dépôt Hugging Face (voix MMS seulement). */
  repo?: string;
  revision?: string;
  /** Fichiers à télécharger : chemin distant → nom local + taille attendue. */
  files?: { path: string; local: string; size: number }[];
  license?: string;
}

const MMS_FILES = (sizes: { model: number; vocab: number; config: number }) => [
  { path: 'vocab.json', local: 'vocab.json', size: sizes.vocab },
  { path: 'config.json', local: 'config.json', size: sizes.config },
  { path: 'onnx/model_quantized.onnx', local: 'model.onnx', size: sizes.model },
];

export const VOICES: VoiceDef[] = [
  {
    id: 'mgvoca',
    kind: 'mgvoca',
    lang: 'mg',
    labelKey: 'tts_voice_mgvoca',
    bytes: MGVOCA_BYTES,
    license: 'CC BY 4.0 (voix) / Apache 2.0 (moteur)',
  },
  {
    id: 'mms-mg',
    kind: 'mms',
    lang: 'mg',
    labelKey: 'tts_voice_mms_mg',
    bytes: 38318071 + 329 + 1724,
    repo: 'elloza/mms-tts-mlg-onnx',
    revision: 'd7a0998aec609849544bbd5813db358948f5b0f0',
    files: MMS_FILES({ model: 38318071, vocab: 329, config: 1724 }),
    license: 'CC BY-NC 4.0 (Meta MMS)',
  },
  {
    id: 'mms-fr',
    kind: 'mms',
    lang: 'fr',
    labelKey: 'tts_voice_mms_fr',
    bytes: 38362795 + 493 + 1656,
    repo: 'Xenova/mms-tts-fra',
    revision: 'c7aa283bf5b599d3c804e4accab07f6394a2b4ae',
    files: MMS_FILES({ model: 38362795, vocab: 493, config: 1656 }),
    license: 'CC BY-NC 4.0 (Meta MMS)',
  },
  {
    id: 'mms-en',
    kind: 'mms',
    lang: 'en',
    labelKey: 'tts_voice_mms_en',
    bytes: 38361643 + 413 + 1656,
    repo: 'Xenova/mms-tts-eng',
    revision: '3f8955a2adbd6487ce57420620d4916de22b9dac',
    files: MMS_FILES({ model: 38361643, vocab: 413, config: 1656 }),
    license: 'CC BY-NC 4.0 (Meta MMS)',
  },
  {
    id: 'mms-es',
    kind: 'mms',
    lang: 'es',
    labelKey: 'tts_voice_mms_es',
    bytes: 38362987 + 497 + 1656,
    repo: 'Xenova/mms-tts-spa',
    revision: '03f05a694412894ff930e9418fa05f52d66d6ad3',
    files: MMS_FILES({ model: 38362987, vocab: 497, config: 1656 }),
    license: 'CC BY-NC 4.0 (Meta MMS)',
  },
  {
    id: 'mms-de',
    kind: 'mms',
    lang: 'de',
    labelKey: 'tts_voice_mms_de',
    bytes: 38362988 + 496 + 1656,
    repo: 'Xenova/mms-tts-deu',
    revision: 'b95ad64a0715453237dc47ed873235a0024b4275',
    files: MMS_FILES({ model: 38362988, vocab: 496, config: 1656 }),
    license: 'CC BY-NC 4.0 (Meta MMS)',
  },
  {
    id: 'mms-pt',
    kind: 'mms',
    lang: 'pt',
    labelKey: 'tts_voice_mms_pt',
    bytes: 38362603 + 480 + 1656,
    repo: 'Xenova/mms-tts-por',
    revision: '0b60fe3ec9126a6b6158afac517198d756e55b87',
    files: MMS_FILES({ model: 38362603, vocab: 480, config: 1656 }),
    license: 'CC BY-NC 4.0 (Meta MMS)',
  },
];

export const getVoice = (id: string): VoiceDef | undefined => VOICES.find((v) => v.id === id);

export const voicesForLang = (lang: string): VoiceDef[] => VOICES.filter((v) => v.lang === lang);

export const voiceSizeMb = (voice: VoiceDef): number => Math.ceil(voice.bytes / (1024 * 1024));

export const mmsVoiceDir = (id: string) => `${FileSystem.documentDirectory}voices/${id}/`;

async function sizeOf(uri: string): Promise<number> {
  try {
    const info = await FileSystem.getInfoAsync(uri);
    return info.exists && !info.isDirectory ? (info as { size?: number }).size ?? 0 : 0;
  } catch {
    return 0;
  }
}

async function isMmsInstalled(voice: VoiceDef): Promise<boolean> {
  if (!voice.files?.length) return false;
  const dir = mmsVoiceDir(voice.id);
  for (const f of voice.files) {
    if ((await sizeOf(dir + f.local)) !== f.size) return false;
  }
  return true;
}

export async function isVoiceInstalled(id: string): Promise<boolean> {
  const voice = getVoice(id);
  if (!voice) return false;
  if (voice.kind === 'mgvoca') return isMgVocaInstalled();
  return isMmsInstalled(voice);
}

export async function getInstalledVoiceIds(): Promise<string[]> {
  const out: string[] = [];
  for (const voice of VOICES) {
    if (await isVoiceInstalled(voice.id)) out.push(voice.id);
  }
  return out;
}

const HF = 'https://huggingface.co';

async function downloadSmallFile(url: string, dest: string, expected: number): Promise<void> {
  const tmp = `${dest}.part`;
  await FileSystem.deleteAsync(tmp, { idempotent: true });
  const res = await FileSystem.downloadAsync(url, tmp);
  if (!res || res.status !== 200 || (await sizeOf(tmp)) !== expected) {
    await FileSystem.deleteAsync(tmp, { idempotent: true });
    throw new Error('Téléchargement incomplet, réessayez.');
  }
  await FileSystem.deleteAsync(dest, { idempotent: true });
  await FileSystem.moveAsync({ from: tmp, to: dest });
}

async function downloadVoiceMms(voice: VoiceDef, onProgress?: (fraction: number) => void): Promise<void> {
  if (!voice.repo || !voice.revision || !voice.files?.length) throw new Error('Voix invalide.');
  const dir = mmsVoiceDir(voice.id);
  await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
  let done = 0;
  for (const file of voice.files) {
    const url = `${HF}/${voice.repo}/resolve/${voice.revision}/${file.path}`;
    const dest = dir + file.local;
    if ((await sizeOf(dest)) === file.size) {
      done += file.size;
      onProgress?.((done) / voice.bytes);
      continue;
    }
    if (file.local === 'model.onnx') {
      const tmp = `${dest}.part`;
      await FileSystem.deleteAsync(tmp, { idempotent: true });
      const base = done;
      const task = FileSystem.createDownloadResumable(url, tmp, {}, (p) => {
        if (p.totalBytesExpectedToWrite > 0 && voice.bytes > 0) {
          onProgress?.(Math.min(1, (base + p.totalBytesWritten) / voice.bytes));
        }
      });
      const res = await task.downloadAsync();
      if (!res || res.status !== 200 || (await sizeOf(tmp)) !== file.size) {
        await FileSystem.deleteAsync(tmp, { idempotent: true });
        throw new Error('Téléchargement incomplet, réessayez.');
      }
      await FileSystem.deleteAsync(dest, { idempotent: true });
      await FileSystem.moveAsync({ from: tmp, to: dest });
      done += file.size;
      onProgress?.(done / voice.bytes);
    } else {
      await downloadSmallFile(url, dest, file.size);
      done += file.size;
      onProgress?.(done / voice.bytes);
    }
  }
}

export async function downloadVoice(id: string, onProgress?: (fraction: number) => void): Promise<void> {
  const voice = getVoice(id);
  if (!voice) throw new Error('Voix inconnue.');
  if (voice.kind === 'mgvoca') {
    await downloadMgVoca(onProgress);
    return;
  }
  await downloadVoiceMms(voice, onProgress);
}

export async function removeVoice(id: string): Promise<void> {
  const voice = getVoice(id);
  if (!voice) return;
  if (voice.kind === 'mgvoca') {
    await removeMgVoca();
    return;
  }
  try {
    await (await import('./mms-engine')).unloadMmsVoice(id);
  } catch {
    /* moteur jamais chargé */
  }
  await FileSystem.deleteAsync(mmsVoiceDir(id), { idempotent: true });
}
