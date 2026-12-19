// ---------------------------------------------------------------------------
// Lecture à voix haute d'une suite de passages (titre, verset, paragraphe…).
//
// • Voix téléchargée (MG-Voca ou MMS-TTS) si elle est installée pour la langue.
//   Tout se passe alors hors ligne. La phrase suivante est calculée pendant que
//   la précédente sonne : pas de blanc entre elles.
// • Sinon : la voix du téléphone (expo-speech), selon le moteur installé.
//
// Une seule lecture à la fois dans toute l'application ; `stopReading()`
// l'arrête net, où qu'elle ait été lancée. `onItem(i)` annonce le passage lu
// (pour le surligner, faire défiler…). L'état (en cours, pause, titre, passage)
// est observable pour la mini-barre de lecture.
// ---------------------------------------------------------------------------
import * as FileSystem from 'expo-file-system/legacy';
import { Platform } from 'react-native';
import { File } from 'expo-file-system';
import { PHONE_PREFIX } from './languages';
import * as Speech from 'expo-speech';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { useEffect, useState } from 'react';
import { getSetting } from '../user-storage';
import { isVoiceInstalled, voicesForLang, type VoiceDef } from './catalog';
import { splitForSpeech, wavBytes } from './text';

export interface ReadOptions {
  /** Langue du texte : 'mg' (malagasy), 'fr', 'en'… */
  lang: string;
  /** Force une voix du catalogue (sinon : voix choisie pour la langue). */
  voiceId?: string;
  /** Voix MG-Voca : 0 = femme, 1 = homme. */
  speaker?: 0 | 1;
  rate?: number;
  /** Titre affiché dans la mini-barre. */
  title?: string;
  /** Malagasy sans voix téléchargée : ne pas lire (au lieu de la voix du téléphone). */
  mgOnly?: boolean;
  onItem?: (index: number) => void;
  onDone?: () => void;
  onError?: (message: string) => void;
}

export interface ReadState {
  active: boolean;
  paused: boolean;
  title: string;
  current: number;
  total: number;
}

const IDLE_STATE: ReadState = { active: false, paused: false, title: '', current: 0, total: 0 };

let state: ReadState = IDLE_STATE;
const listeners = new Set<(s: ReadState) => void>();

function setState(patch: Partial<ReadState>): void {
  state = { ...state, ...patch };
  for (const listener of listeners) listener(state);
}

export const getReadState = (): ReadState => state;

export function subscribeReadState(listener: (s: ReadState) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Hook React : état courant de la lecture (pour la mini-barre et les boutons). */
export function useReadState(): ReadState {
  const [snap, setSnap] = useState<ReadState>(state);
  useEffect(() => {
    setSnap(state);
    return subscribeReadState(setSnap);
  }, []);
  return snap;
}

let run = 0; // numéro de la lecture en cours ; tout changement l'interrompt
let player: AudioPlayer | null = null;
let finishPlayback: (() => void) | null = null;
let pausePhone: (() => void) | null = null;
let speechStopped = Promise.resolve();
let paused = false;
const dir = FileSystem.cacheDirectory && FileSystem.cacheDirectory + 'tts/';
// Efface aussi les restes d'une fermeture brutale au démarrage du lecteur.
const clearCache = async () => {
  if (dir) await FileSystem.deleteAsync(dir, { idempotent: true }).catch(() => {});
};
let pending = clearCache();

export async function stopAndRelease(): Promise<void> {
  stopReading();
  await pending;
}

let pauseWaiters: (() => void)[] = [];

const SPEECH_LANG: Record<string, string> = { fr: 'fr-FR', en: 'en-US', mg: 'fr-FR', es: 'es-ES', de: 'de-DE', pt: 'pt-PT', it: 'it-IT' };

function releasePauseWaiters(): void {
  const waiters = pauseWaiters;
  pauseWaiters = [];
  for (const resolve of waiters) resolve();
}

function waitWhilePaused(me: number): Promise<void> {
  if (!paused || me !== run) return Promise.resolve();
  return new Promise((resolve) => {
    pauseWaiters.push(resolve);
  });
}

export function stopReading(): void {
  run += 1;
  paused = false;
  if (pausePhone) speechStopped = Speech.stop().catch(() => {});
  finishPlayback?.();
  finishPlayback = null;
  releasePauseWaiters();
  setState(IDLE_STATE);
}

/** Met la lecture en pause ou la reprend. */
export function togglePause(): void {
  if (!state.active) return;
  paused = !paused;
  setState({ paused });
  if (paused) {
    player?.pause();
    // Android ne sait pas suspendre une phrase. On la rejoue à la reprise.
    pausePhone?.();
  } else {
    player?.play();
    releasePauseWaiters();
  }
}

export const isReading = () => state.active;
export const isPaused = () => paused;

function playFile(uri: string, me: number): Promise<void> {
  return new Promise((resolve, reject) => {
    if (me !== run) return resolve();
    const p = createAudioPlayer({ uri });
    player = p;
    let lastTime = -1;
    let lastProgress = Date.now();
    let done = false;
    let sub: { remove(): void } | undefined;
    const timer = setInterval(() => {
      if (paused) lastProgress = Date.now();
      else if (Date.now() - lastProgress > 30000) end(new Error('Audio timeout'));
    }, 5000);
    const end = (error?: unknown) => {
      if (done) return;
      done = true;
      clearInterval(timer);
      if (finishPlayback === end) finishPlayback = null;
      if (player === p) player = null;
      try {
        sub?.remove();
        p.remove();
      } catch {
        /* déjà libéré */
      }
      if (error) reject(error);
      else resolve();
    };
    finishPlayback = end;
    try {
      sub = p.addListener('playbackStatusUpdate', (status) => {
        if (status.currentTime !== lastTime) lastProgress = Date.now();
        lastTime = status.currentTime;
        if (status.didJustFinish || status.playbackState === 'ended') end();
        else if (status.playbackState === 'error') end(new Error('Audio error'));
      });
      if (!paused) p.play();
    } catch (error) {
      end(error);
    }
  });
}

interface StoredSettings {
  mgVoice?: 0 | 1;
  ttsSpeed?: number;
  ttsVoiceByLang?: Record<string, string>;
}

async function loadStoredSettings(): Promise<StoredSettings> {
  try {
    const stored = await getSetting<StoredSettings | null>('app_global_settings', null);
    return stored || {};
  } catch {
    return {};
  }
}

// Une sélection explicite reste locale même si le modèle a disparu.
async function pickVoice(lang: string, preferred?: string): Promise<VoiceDef | null> {
  const voices = voicesForLang(lang);
  if (preferred) {
    const voice = voices.find(v => v.id === preferred);
    if (!voice || !(await isVoiceInstalled(voice.id))) throw new Error('Model unavailable');
    return voice;
  }
  for (const voice of voices) {
    if (await isVoiceInstalled(voice.id)) return voice;
  }
  return null;
}

type Synth = (sentence: string, rate: number) => Promise<{ pcm: Float32Array; sampleRate: number } | null>;

async function readWithEngine(engine: Synth, items: string[], opts: ReadOptions, me: number, rate: number): Promise<void> {
  if (!dir) throw new Error('Cache indisponible');
  await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
  // Garder au plus deux WAV, même pour un livre entier.
  function* passages() {
    for (let item = 0; item < items.length; item++) {
      for (const sentence of splitForSpeech(items[item], 175)) yield { item, sentence };
    }
  }
  let index = 0;
  const iterator = passages();
  const render = async () => {
    if (me !== run) return null;
    const part = iterator.next();
    if (part.done) return null;
    const { item, sentence } = part.value;
    const res = await engine(sentence, rate);
    if (!res?.pcm.length || me !== run) return { item, uri: null };
    const uri = dir + 'phrase-' + me + '-' + index++ + '.wav';
    new File(uri).write(wavBytes(res.pcm, res.sampleRate, 0.25));
    return { item, uri };
  };
  // Une erreur de préchargement peut arriver avant la fin du son en cours.
  const prepare = () => render().catch((error: unknown) => ({ error }));
  let next = prepare();
  let lastItem = -1;
  try {
    while (me === run) {
      const part = await next;
      if (!part || me !== run) break;
      if ('error' in part) throw part.error;
      await waitWhilePaused(me);
      if (me !== run) break;
      if (part.item !== lastItem) {
        lastItem = part.item;
        setState({ current: lastItem });
        opts.onItem?.(lastItem);
      }
      next = prepare();
      if (part.uri) {
        await playFile(part.uri, me);
        await FileSystem.deleteAsync(part.uri, { idempotent: true });
      }
    }
  } finally {
    await next;
    await clearCache();
  }
}

async function readWithPhone(items: string[], opts: ReadOptions, me: number, rate: number, voice?: string) {
  const limit = Math.min(240, Speech.maxSpeechInputLength || 240);
  for (let i = 0; i < items.length && me === run; i++) {
    await waitWhilePaused(me);
    if (me !== run) return;
    setState({ current: i });
    opts.onItem?.(i);
    for (const sentence of splitForSpeech(items[i], limit)) {
      let completed = false;
      let retried = false;
      while (!completed && me === run) {
        await waitWhilePaused(me);
        await speechStopped;
        if (paused || me !== run) continue;
        completed = await new Promise<boolean>((resolve, reject) => {
          const timer = setTimeout(() => {
            speechStopped = Speech.stop().catch(() => {});
            reject(new Error('TTS timeout'));
          }, 120000);
          const finish = (success: boolean, error?: Error) => {
            clearTimeout(timer);
            if (error) reject(error);
            else resolve(success);
          };
          finishPlayback = () => finish(false);
          pausePhone = () => {
            finish(false);
            speechStopped = Speech.stop().catch(() => {});
          };
          try {
            Speech.speak(sentence, {
              // Expo Android construit Locale(language) avec un seul argument.
              language: Platform.OS === 'android' ? opts.lang : SPEECH_LANG[opts.lang] || opts.lang,
              voice,
              rate,
              onDone: () => finish(true),
              onStopped: () => finish(false, new Error('TTS interrupted')),
              onError: (error) => finish(false, error || new Error('TTS error')),
            });
          } catch (error) {
            clearTimeout(timer);
            reject(error);
          }
        }).catch(error => {
          if (retried || me !== run) throw error;
          retried = true;
          return false;
        }).finally(() => {
          pausePhone = null;
          finishPlayback = null;
        });
      }
      if (me !== run) return;
    }
  }
}

// Lit les passages `items` dans l'ordre. Une nouvelle lecture coupe la
// précédente. Renvoie quand la lecture est finie ou arrêtée.
export function readAloud(items: string[], opts: ReadOptions): Promise<void> {
  stopReading();
  const me = run;
  // Attendre la fin du calcul ONNX avant de réutiliser ou libérer une session.
  const task = pending.then(() => readSession(items, opts, me));
  pending = task.catch(() => {});
  return task;
}

async function readSession(items: string[], opts: ReadOptions, me: number) {
  if (me !== run) return;
  const texts = items.map((t) => String(t || '').trim()).filter(Boolean);
  if (!texts.length) return;
  const stored = await loadStoredSettings();
  if (me !== run) return;
  const rate = Math.min(2, Math.max(0.5, opts.rate ?? stored.ttsSpeed ?? 1));
  const speaker = opts.speaker ?? stored.mgVoice ?? 0;
  setState({ active: true, paused: false, title: opts.title || '', current: 0, total: texts.length });
  let unload: (() => Promise<void>) | undefined;
  try {
    await setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true }).catch(() => {});
    const preferred = opts.voiceId ?? stored.ttsVoiceByLang?.[opts.lang];
    const phone = preferred?.startsWith(PHONE_PREFIX);
    const voice = phone ? null : await pickVoice(opts.lang, preferred);
    if (me !== run) return;
    // Ne jamais envoyer le texte à un moteur potentiellement distant en cas
    // d'échec d'une voix présentée à l'utilisateur comme hors ligne.
    if (voice?.kind === 'mgvoca') {
      const mod = await import('./mgvoca-engine');
      unload = mod.unloadMgVoca;
      const sampleRate = await mod.mgVocaSampleRate();
      if (me !== run) return;
      await readWithEngine(async (sentence, r) => {
        const pcm = await mod.synthesizeMg(sentence, speaker, r);
        return pcm ? { pcm, sampleRate } : null;
      }, texts, opts, me, rate);
    } else if (voice?.kind === 'mms') {
      const mod = await import('./mms-engine');
      unload = mod.unloadMmsVoice;
      if (me !== run) return;
      await readWithEngine((sentence, r) => mod.synthesizeMms(voice.id, sentence, r), texts, opts, me, rate);
    } else if (opts.lang !== 'mg' || !opts.mgOnly) {
      await readWithPhone(texts, opts, me, rate, preferred?.slice(PHONE_PREFIX.length) || undefined);
    }
    if (me === run) opts.onDone?.();
  } catch (err) {
    if (me === run) opts.onError?.(String((err as Error)?.message || err));
  } finally {
    await unload?.().catch(() => {});
    if (me === run) {
      finishPlayback = null;
      paused = false;
      releasePauseWaiters();
      setState(IDLE_STATE);
    }
  }
}
