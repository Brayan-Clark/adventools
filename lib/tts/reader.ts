// ---------------------------------------------------------------------------
// Lecture à voix haute d'une suite de passages (titre, verset, paragraphe…).
//
// • Voix téléchargée (MG-Voca ou MMS-TTS) si elle est installée pour la langue.
//   Tout se passe alors hors ligne. La phrase suivante est calculée pendant que
//   la précédente sonne : pas de blanc entre elles.
// • Sinon : la voix du téléphone (expo-speech), hors ligne elle aussi.
//
// Une seule lecture à la fois dans toute l'application ; `stopReading()`
// l'arrête net, où qu'elle ait été lancée. `onItem(i)` annonce le passage lu
// (pour le surligner, faire défiler…). L'état (en cours, pause, titre, passage)
// est observable pour la mini-barre de lecture.
// ---------------------------------------------------------------------------
import * as FileSystem from 'expo-file-system/legacy';
import * as Speech from 'expo-speech';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { useEffect, useState } from 'react';
import { getSetting } from '../user-storage';
import { isVoiceInstalled, voicesForLang, type VoiceDef } from './catalog';
import { splitForSpeech, wavBytes, toBase64 } from './text';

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
  /** La voix téléchargée n'a pas pu servir : la lecture continue avec celle du téléphone. */
  onWarning?: (message: string) => void;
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
let paused = false;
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
  releasePauseWaiters();
  setState(IDLE_STATE);
}

/** Met la lecture en pause ou la reprend. */
export function togglePause(): void {
  if (!state.active) return;
  paused = !paused;
  setState({ paused });
  try {
    if (paused) {
      player?.pause();
      Speech.pause();
    } else {
      player?.play();
      Speech.resume();
      releasePauseWaiters();
    }
  } catch {
    /* le lecteur n'est pas prêt */
  }
}

export const isReading = () => finishPlayback !== null;
export const isPaused = () => paused;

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
    if (paused) p.pause();
    p.play();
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

// Choisit la voix à utiliser : voix forcée, puis voix préférée de la langue,
// puis la première voix installée pour cette langue.
async function pickVoice(lang: string, opts: ReadOptions, stored: StoredSettings): Promise<VoiceDef | null> {
  const candidates: string[] = [];
  if (opts.voiceId) candidates.push(opts.voiceId);
  const preferred = stored.ttsVoiceByLang?.[lang];
  if (preferred) candidates.push(preferred);
  if (lang === 'mg') candidates.push('mgvoca', 'mms-mg');
  else candidates.push(`mms-${lang}`);
  for (const voice of voicesForLang(lang)) candidates.push(voice.id);
  const seen = new Set<string>();
  for (const id of candidates) {
    if (seen.has(id)) continue;
    seen.add(id);
    if (await isVoiceInstalled(id)) {
      const voice = voicesForLang(lang).find((v) => v.id === id);
      if (voice) return voice;
    }
  }
  return null;
}

type Synth = (sentence: string, rate: number) => Promise<{ pcm: Float32Array; sampleRate: number } | null>;

async function readWithEngine(engine: Synth, items: string[], opts: ReadOptions, me: number, rate: number): Promise<void> {
  // File de morceaux : chaque phrase garde le numéro de son passage.
  const queue = items.flatMap((text, item) => splitForSpeech(text).map((sentence) => ({ sentence, item })));
  const dir = `${FileSystem.cacheDirectory}tts/`;
  await FileSystem.makeDirectoryAsync(dir, { intermediates: true }).catch(() => {});
  const render = async (i: number): Promise<string | null> => {
    const res = await engine(queue[i].sentence, rate);
    if (!res?.pcm || me !== run) return null;
    const uri = `${dir}phrase-${me}-${i}.wav`;
    await FileSystem.writeAsStringAsync(uri, toBase64(wavBytes(res.pcm, res.sampleRate, 0.25)), { encoding: FileSystem.EncodingType.Base64 });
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
      setState({ current: lastItem });
      opts.onItem?.(lastItem);
    }
    if (uri) {
      await waitWhilePaused(me);
      if (me !== run) break;
      await playFile(uri, me);
      FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});
    }
  }
}

function readWithPhone(items: string[], opts: ReadOptions, me: number, rate: number): Promise<void> {
  return new Promise((resolve) => {
    const speakAt = (i: number) => {
      if (me !== run || i >= items.length) return resolve();
      setState({ current: i });
      opts.onItem?.(i);
      const speak = () => {
        if (me !== run) return resolve();
        Speech.speak(items[i], {
          language: SPEECH_LANG[opts.lang] || opts.lang,
          rate,
          onDone: () => {
            if (paused) waitWhilePaused(me).then(() => speakAt(i + 1));
            else speakAt(i + 1);
          },
          onStopped: () => resolve(),
          onError: () => resolve(),
        });
      };
      if (paused) waitWhilePaused(me).then(speak);
      else speak();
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
  const stored = await loadStoredSettings();
  if (me !== run) return;
  const rate = Math.min(2, Math.max(0.5, opts.rate ?? stored.ttsSpeed ?? 1));
  const speaker = opts.speaker ?? stored.mgVoice ?? 0;
  setState({ active: true, paused: false, title: opts.title || '', current: 0, total: texts.length });
  try {
    await setAudioModeAsync({ playsInSilentMode: true }).catch(() => {});
    const voice = await pickVoice(opts.lang, opts, stored);
    let engine: Synth | null = null;
    if (voice?.kind === 'mgvoca') {
      try {
        const mod = await import('./mgvoca-engine');
        const sampleRate = await mod.mgVocaSampleRate();
        engine = async (sentence, r) => {
          const pcm = await mod.synthesizeMg(sentence, speaker, r);
          return pcm ? { pcm, sampleRate } : null;
        };
      } catch (err) {
        engine = null;
        opts.onWarning?.(String((err as Error)?.message || err));
      }
    } else if (voice?.kind === 'mms') {
      try {
        const mod = await import('./mms-engine');
        // Vérifie que le modèle s'ouvre avant de commencer.
        const voiceId = voice.id;
        await mod.preloadMmsVoice(voiceId);
        engine = (sentence, r) => mod.synthesizeMms(voiceId, sentence, r);
      } catch (err) {
        engine = null;
        opts.onWarning?.(String((err as Error)?.message || err));
      }
    }
    if (engine) await readWithEngine(engine, texts, opts, me, rate);
    else if (opts.lang !== 'mg' || !opts.mgOnly) await readWithPhone(texts, opts, me, rate);
    if (me === run) opts.onDone?.();
  } catch (err) {
    if (me === run) opts.onError?.(String((err as Error)?.message || err));
  } finally {
    if (me === run) {
      finishPlayback = null;
      paused = false;
      releasePauseWaiters();
      setState(IDLE_STATE);
    }
  }
}
