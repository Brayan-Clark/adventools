// node --test scripts/tts.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const ts = require('typescript');

// Exécuter le vrai lecteur avec des modules natifs simulés, sans Expo ni appareil.
function load(name, dependencies = {}) {
  const source = readFileSync(join(__dirname, '../lib/tts', name + '.ts'), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  new Function('require', 'exports', outputText)(id => {
    assert.ok(id in dependencies, id);
    return dependencies[id];
  }, exports);
  return exports;
}

const text = load('text');
const languages = load('languages');
const tick = () => new Promise(resolve => setImmediate(resolve));

function setup(local = false) {
  const files = new Set(['cache/tts/orphan.wav']);
  const state = { files, spoken: [], played: 0, released: 0, peak: 0, stops: 0 };
  const voice = { id: 'mms-fr', kind: 'mms', lang: 'fr' };
  const reader = load('reader', {
    react: {},
    'react-native': { Platform: { OS: 'android' } },
    './text': text,
    './languages': languages,
    '../user-storage': { getSetting: async () => ({}) },
    './catalog': { voicesForLang: () => [voice], isVoiceInstalled: async () => local },
    'expo-file-system/legacy': {
      cacheDirectory: 'cache/',
      makeDirectoryAsync: async () => {},
      deleteAsync: async uri => {
        if (uri === 'cache/tts/') files.clear();
        else files.delete(uri);
      },
    },
    'expo-file-system': {
      File: class {
        constructor(uri) { this.uri = uri; }
        write(bytes) {
          assert.equal(Buffer.from(bytes).toString('ascii', 0, 4), 'RIFF');
          files.add(this.uri);
          state.peak = Math.max(state.peak, files.size);
        }
      },
    },
    'expo-speech': {
      maxSpeechInputLength: 127,
      speak(sentence, options) {
        state.spoken.push({ sentence, options });
        if (!state.hold) queueMicrotask(() => state.error || (state.failFirst && state.spoken.length === 1) ? options.onError(new Error('failure')) : options.onDone());
      },
      stop: async () => { state.stops++; },
    },
    'expo-audio': {
      setAudioModeAsync: async () => {},
      createAudioPlayer({ uri }) {
        assert.ok(files.has(uri));
        let notify;
        return {
          addListener(_, callback) { notify = callback; return { remove() {} }; },
          play() {
            state.played++;
            if (!state.hold) setImmediate(() => notify({ didJustFinish: true }));
          },
          remove() {},
          pause() {},
        };
      },
    },
    './mms-engine': {
      preloadMmsVoice: async () => {},
      synthesizeMms: async (_, sentence) => {
        if (sentence === 'fail.') throw new Error('synthesis');
        return { pcm: new Float32Array([0.5]), sampleRate: 16000 };
      },
      unloadMmsVoice: async () => { state.released++; },
    },
  });
  return { state, reader };
}

test('long passage, forced phone voice and original item indexes', async () => {
  const { reader, state } = setup(true);
  const items = ['été '.repeat(3000).trim(), 'x'.repeat(126) + '😀' + 'y'.repeat(5000)];
  const indexes = [];
  await reader.readAloud(items, { lang: 'fr', voiceId: 'phone:fr-test', onItem: i => indexes.push(i) });
  assert.deepEqual(indexes, [0, 1]);
  for (const { sentence, options } of state.spoken) {
    assert.ok(sentence.length <= 127);
    assert.ok(sentence.isWellFormed());
    assert.equal(options.voice, 'fr-test');
  }
  assert.equal(state.spoken.map(s => s.sentence).join('').replaceAll(' ', ''), items.join('').replaceAll(' ', ''));
  assert.equal(state.files.size, 0);
  assert.equal(state.peak, 0);
});

test('phone pause replays only interrupted sentence and ignores late events', async () => {
  const { reader, state } = setup();
  state.hold = true;
  const result = reader.readAloud(['Un. Deux.'], { lang: 'fr' });
  await tick();
  reader.togglePause();
  await tick();
  assert.equal(state.stops, 1);
  state.hold = false;
  reader.togglePause();
  state.spoken[0].options.onStopped();
  await result;
  assert.deepEqual(state.spoken.map(s => s.sentence), ['Un.', 'Un.', 'Deux.']);
});

test('phone errors do not report completion', async () => {
  const { reader, state } = setup();
  state.error = true;
  const events = [];
  await reader.readAloud(['test'], { lang: 'fr', onError: e => events.push(e), onDone: () => events.push('done') });
  assert.deepEqual(events, ['failure']);
});

test('500 offline sentences, bounded cache, session released', async () => {
  const { reader, state } = setup(true);
  await reader.readAloud(['Bonjour. '.repeat(500)], { lang: 'fr' });
  assert.equal(state.played, 500);
  assert.equal(state.peak, 2);
  assert.equal(state.files.size, 0);
  assert.equal(state.released, 1);
});

test('stop while next WAV is prepared, then start another reading', async () => {
  const { reader, state } = setup(true);
  state.hold = true;
  const first = reader.readAloud(['Un. Deux. Trois.'], { lang: 'fr' });
  await tick();
  assert.equal(state.files.size, 2);
  reader.stopReading();
  state.hold = false;
  await Promise.all([first, reader.readAloud(['Fin.'], { lang: 'fr' })]);
  assert.equal(state.released, 2);
  assert.equal(state.played, 2);
  assert.equal(state.files.size, 0);
});

test('preparation failure is handled and cache cleared', async () => {
  const { reader, state } = setup(true);
  const errors = [];
  await reader.readAloud(['Un. fail.'], { lang: 'fr', onError: e => errors.push(e) });
  assert.deepEqual(errors, ['synthesis']);
  assert.equal(state.files.size, 0);
  assert.equal(state.released, 1);
});

test('one transient error retries the segment and continues', async () => {
  const { reader, state } = setup();
  state.failFirst = true;
  await reader.readAloud(['Un. Deux.'], { lang: 'fr' });
  assert.deepEqual(state.spoken.map(s => s.sentence), ['Un.', 'Un.', 'Deux.']);
});

test('catalogue languages match the reader, interrupted downloads leave no .part files', async () => {
  const deleted = [];
  const catalog = load('catalog', {
    './mgvoca': { MGVOCA_BYTES: 21357317 },
    'expo-file-system/legacy': {
      documentDirectory: 'docs/',
      readDirectoryAsync: async uri => uri === 'docs/voices/' ? ['mms-fr'] : ['model.onnx.part', 'config.json'],
      deleteAsync: async uri => { deleted.push(uri); },
      makeDirectoryAsync: async () => {},
      getInfoAsync: async () => ({ exists: false }),
      downloadAsync: async () => { throw new Error('offline'); },
    },
  });
  const ids = new Set();
  for (const voice of catalog.VOICES) {
    assert.ok(!ids.has(voice.id));
    ids.add(voice.id);
    assert.ok(languages.READ_LANGS.some(lang => lang.id === voice.lang));
    if (voice.kind === 'mms') {
      assert.match(voice.revision, /^[0-9a-f]{40}$/);
      assert.equal(voice.bytes, voice.files.reduce((total, file) => total + file.size, 0));
    }
  }
  for (const lang of languages.READ_LANGS) assert.ok(catalog.voicesForLang(lang.id).length);
  const progress = [];
  const unwatch = catalog.watchDownloads(id => progress.push(catalog.downloadProgress(id)));
  await assert.rejects(catalog.downloadVoice('mms-en'), /offline/);
  unwatch();
  assert.deepEqual(progress, [0, undefined]);
  assert.ok(deleted.includes('docs/voices/mms-fr/model.onnx.part'));
  assert.ok(deleted.includes('docs/voices/mms-en/model.onnx.part'));
  assert.ok(deleted.every(uri => uri.endsWith('.part')));
});

test('a missing offline model never routes the text to the device provider', async () => {
  const { reader, state } = setup();
  const errors = [];
  await reader.readAloud(['private'], { lang: 'fr', voiceId: 'mms-fr', onError: e => errors.push(e) });
  assert.equal(errors.length, 1);
  assert.equal(state.spoken.length, 0);
});
