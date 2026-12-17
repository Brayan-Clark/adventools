// ---------------------------------------------------------------------------
// Lecture à voix haute d'une suite de passages (titre, verset, paragraphe…).
//
// • Malagasy : la voix MG-Voca (si elle est téléchargée). La phrase suivante
//   est calculée pendant que la précédente sonne : pas de blanc entre elles.
// • Autres langues : la voix du téléphone (expo-speech).
//
// Une seule lecture à la fois dans toute l'application ; `stopReading()`
// l'arrête net, où qu'elle ait été lancée. `onItem(i)` annonce le passage lu
// (pour le surligner, faire défiler…).
// ---------------------------------------------------------------------------
import * as FileSystem from 'expo-file-system/legacy';
import * as Speech from 'expo-speech';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { isMgVocaInstalled } from './mgvoca';
import { splitForSpeech, wavBytes, toBase64 } from './text';

export interface ReadOptions {
  /** Langue du texte : 'mg' (malagasy), 'fr', 'en'… */
  lang: string;
  /** Voix MG-Voca : 0 = femme, 1 = homme. */
  speaker?: 0 | 1;
  rate?: number;
  /** Malagasy sans la voix MG-Voca : ne pas lire (au lieu de la voix du téléphone). */
  mgOnly?: boolean;
  onItem?: (index: number) => void;
  onDone?: () => void;
  onError?: (message: string) => void;
  /** La voix malgache n'a pas pu servir : la lecture continue avec celle du téléphone. */
  onWarning?: (message: string) => void;
}

let run = 0; // numéro de la lecture en cours ; tout changement l'interrompt
let player: AudioPlayer | null = null;
let finishPlayback: (() => void) | null = null;

const SPEECH_LANG: Record<string, string> = { fr: 'fr-FR', en: 'en-US', mg: 'fr-FR', es: 'es-ES', de: 'de-DE', pt: 'pt-PT', it: 'it-IT' };

export function stopReading(): void {
  run += 1;
  Speech.stop();
  try {
    player?.pause();
    player?.remove();
  } catch {
    /* déjà libéré */
  }
  player = null;
  finishPlayback?.();
  finishPlayback = null;
}

export const isReading = () => finishPlayback !== null;

function playFile(uri: string, me: number): Promise<void> {
  return new Promise((resolve) => {
    if (me !== run) return resolve();
    const p = createAudioPlayer({ uri });
    player = p;
    let done = false;
    const end = () => {
      if (done) return;
      done = true;
      sub.remove();
      try {
        p.remove();
      } catch {
        /* déjà libéré */
      }
      if (player === p) player = null;
      resolve();
    };
    finishPlayback = end;
    const sub = p.addListener('playbackStatusUpdate', (s) => {
      if (s.didJustFinish) end();
    });
    p.play();
  });
}

type Engine = typeof import('./mgvoca-engine');

async function readWithMgVoca(engine: Engine, items: string[], opts: ReadOptions, me: number): Promise<void> {
  const { synthesizeMg } = engine;
  const rate = await engine.mgVocaSampleRate();
  const speaker = opts.speaker ?? 0;
  // File de morceaux : chaque phrase garde le numéro de son passage.
  const queue = items.flatMap((text, item) => splitForSpeech(text).map((sentence) => ({ sentence, item })));
  const dir = `${FileSystem.cacheDirectory}tts/`;
  await FileSystem.makeDirectoryAsync(dir, { intermediates: true }).catch(() => {});
  const render = async (i: number): Promise<string | null> => {
    const pcm = await synthesizeMg(queue[i].sentence, speaker, opts.rate ?? 1);
    if (!pcm || me !== run) return null;
    const uri = `${dir}phrase-${me}-${i}.wav`;
    await FileSystem.writeAsStringAsync(uri, toBase64(wavBytes(pcm, rate, 0.25)), { encoding: FileSystem.EncodingType.Base64 });
    return uri;
  };
  let lastItem = -1;
  let next = queue.length ? render(0) : null;
  for (let i = 0; i < queue.length && me === run; i += 1) {
    const uri = await next;
    // La phrase suivante se calcule pendant que celle-ci sonne.
    next = i + 1 < queue.length ? render(i + 1) : null;
    if (me !== run) break;
    if (queue[i].item !== lastItem) {
      lastItem = queue[i].item;
      opts.onItem?.(lastItem);
    }
    if (uri) {
      await playFile(uri, me);
      FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});
    }
  }
}

function readWithPhone(items: string[], opts: ReadOptions, me: number): Promise<void> {
  return new Promise((resolve) => {
    const speakAt = (i: number) => {
      if (me !== run || i >= items.length) return resolve();
      opts.onItem?.(i);
      Speech.speak(items[i], {
        language: SPEECH_LANG[opts.lang] || opts.lang,
        rate: opts.rate ?? 0.95,
        onDone: () => speakAt(i + 1),
        onStopped: () => resolve(),
        onError: () => resolve(),
      });
    };
    finishPlayback = () => resolve();
    speakAt(0);
  });
}

// Lit les passages `items` dans l'ordre. Une nouvelle lecture coupe la
// précédente. Renvoie quand la lecture est finie ou arrêtée.
export async function readAloud(items: string[], opts: ReadOptions): Promise<void> {
  stopReading();
  const me = run;
  const texts = items.map((t) => String(t || '').trim()).filter(Boolean);
  if (!texts.length) return;
  finishPlayback = () => {};
  try {
    await setAudioModeAsync({ playsInSilentMode: true }).catch(() => {});
    // Le moteur n'est chargé qu'ici : s'il manque ou échoue, la voix du
    // téléphone prend le relais (et l'écran reste en vie).
    let engine: Engine | null = null;
    if (opts.lang === 'mg' && (await isMgVocaInstalled())) {
      try {
        engine = await import('./mgvoca-engine');
        await engine.mgVocaSampleRate();
      } catch (err) {
        engine = null;
        opts.onWarning?.(String((err as Error)?.message || err));
      }
    }
    if (engine) await readWithMgVoca(engine, texts, opts, me);
    else if (opts.lang !== 'mg' || !opts.mgOnly) await readWithPhone(texts, opts, me);
    if (me === run) opts.onDone?.();
  } catch (err) {
    if (me === run) opts.onError?.(String((err as Error)?.message || err));
  } finally {
    if (me === run) finishPlayback = null;
  }
}
