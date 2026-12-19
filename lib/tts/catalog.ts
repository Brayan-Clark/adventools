// ---------------------------------------------------------------------------
// Catalogue des voix téléchargeables (hors ligne une fois installées).
//
// • MG-Voca : 2 voix malgaches (femme, homme), 21 Mo, déjà gérée par mgvoca.ts.
// • MMS-TTS : voix neuronales Meta (CC BY-NC 4.0, app non commerciale), ~37 Mo
//   chacune, au format ONNX quantifié.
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
  {
    id: 'mms-ar',
    kind: 'mms',
    lang: 'ar',
    labelKey: 'tts_voice_mms_ar',
    bytes: 38361836 + 460 + 1656,
    repo: 'Xenova/mms-tts-ara',
    revision: 'e9dd80f91dcc6fb96b590806bb15421ec6d381c4',
    files: MMS_FILES({ model: 38361836, vocab: 460, config: 1656 }),
    license: 'CC BY-NC 4.0 (Meta MMS)',
  },
  {
    id: 'mms-hi',
    kind: 'mms',
    lang: 'hi',
    labelKey: 'tts_voice_mms_hi',
    bytes: 38368171 + 907 + 1656,
    repo: 'Xenova/mms-tts-hin',
    revision: '3fc18cc9d5ce10023fb0d22e8339e318fdcae9d9',
    files: MMS_FILES({ model: 38368171, vocab: 907, config: 1656 }),
    license: 'CC BY-NC 4.0 (Meta MMS)',
  },
  {
    id: 'mms-ro',
    kind: 'mms',
    lang: 'ro',
    labelKey: 'tts_voice_mms_ro',
    bytes: 38360875 + 374 + 1656,
    repo: 'Xenova/mms-tts-ron',
    revision: 'a7a1fedb0fa386e8e7a8067fd9081c19bb04dcfb',
    files: MMS_FILES({ model: 38360875, vocab: 374, config: 1656 }),
    license: 'CC BY-NC 4.0 (Meta MMS)',
  },
  {
    id: 'mms-ru',
    kind: 'mms',
    lang: 'ru',
    labelKey: 'tts_voice_mms_ru',
    bytes: 38362796 + 511 + 1656,
    repo: 'Xenova/mms-tts-rus',
    revision: '4eae20fc9e3442ec4ad1254d7f703a8cbbbab692',
    files: MMS_FILES({ model: 38362796, vocab: 511, config: 1656 }),
    license: 'CC BY-NC 4.0 (Meta MMS)',
  },
  {
    id: 'mms-vi',
    kind: 'mms',
    lang: 'vi',
    labelKey: 'tts_voice_mms_vi',
    bytes: 38372589 + 1152 + 1656,
    repo: 'Xenova/mms-tts-vie',
    revision: '7f40ca63bb6072ac57026210f2fea55242511214',
    files: MMS_FILES({ model: 38372589, vocab: 1152, config: 1656 }),
    license: 'CC BY-NC 4.0 (Meta MMS)',
  },
  {
    id: 'mms-yo',
    kind: 'mms',
    lang: 'yo',
    labelKey: 'tts_voice_mms_yo',
    bytes: 38362603 + 488 + 1656,
    repo: 'Xenova/mms-tts-yor',
    revision: 'f6e0fa5aa1e68fb3537e1e2cd2dc5a34b64717a8',
    files: MMS_FILES({ model: 38362603, vocab: 488, config: 1656 }),
    license: 'CC BY-NC 4.0 (Meta MMS)',
  },
  {
    id: 'mms-sw',
    kind: 'mms',
    lang: 'sw',
    labelKey: 'tts_voice_mms_sw',
    bytes: 38475490 + 423 + 1654,
    repo: 'bernettorlando/mms-tts-swh-ONNX-q8',
    revision: '855ca1d309616d5c8ab1a71dae82274ef9ecb4f7',
    files: MMS_FILES({ model: 38475490, vocab: 423, config: 1654 }),
    license: 'CC BY-NC 4.0 (Meta MMS)',
  },
  {
    id: 'mms-pl',
    kind: 'mms',
    lang: 'pl',
    labelKey: 'tts_voice_mms_pl',
    bytes: 38298086 + 558 + 1803,
    repo: 'payam1394/traxlate-mms-tts-pol',
    revision: 'ba59a2a4be5913fd1fa5faacedc269f0287ad354',
    files: MMS_FILES({ model: 38298086, vocab: 558, config: 1803 }),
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

const downloads = new Map<string, number>();
const listeners = new Set<(id: string) => void>();

export function watchDownloads(listener: (id: string) => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export const downloadProgress = (id: string) => downloads.get(id);

async function clearParts(id: string) {
  const dir = mmsVoiceDir(id);
  const names = await FileSystem.readDirectoryAsync(dir).catch(() => []);
  await Promise.all(names.filter(name => name.endsWith('.part')).map(name =>
    FileSystem.deleteAsync(dir + name, { idempotent: true }).catch(() => {})));
}

// Les téléchargements interrompus par la fermeture de l'application ne reprennent pas.
const cleanup = FileSystem.readDirectoryAsync(FileSystem.documentDirectory + 'voices/')
  .then(ids => Promise.all(ids.filter(id => getVoice(id)).map(clearParts)))
  .catch(() => {});

export async function downloadVoice(id: string, onProgress?: (fraction: number) => void): Promise<void> {
  const voice = getVoice(id);
  if (!voice) throw new Error('Voix inconnue.');
  if (downloads.has(id)) throw new Error('Téléchargement déjà en cours.');
  const progress = (fraction: number) => {
    downloads.set(id, fraction);
    for (const listener of listeners) listener(id);
    onProgress?.(fraction);
  };
  try {
    progress(0);
    await cleanup;
    if (voice.kind === 'mgvoca') await downloadMgVoca(progress);
    else await downloadVoiceMms(voice, progress);
  } finally {
    await clearParts(id);
    downloads.delete(id);
    for (const listener of listeners) listener(id);
  }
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
