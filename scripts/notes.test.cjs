const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const ts = require('typescript');

function load(name, modules = {}) {
  const source = readFileSync(join(__dirname, '../lib', name + '.ts'), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  new Function('require', 'exports', outputText)(id => {
    assert.ok(id in modules, id);
    return modules[id];
  }, exports);
  return exports;
}

const { journalEntries, canReadTogether, escapePrintText } = load('note-list');

test('search, folders, pinning, trash and grouped reading respect note boundaries', () => {
  const notes = [
    { title: 'Essai', content: '', date: 5, folder: 'A' },
    { title: 'Privé', content: 'secret', date: 4, folder: 'A', isLocked: true },
    { title: 'Épinglé', content: 'essai', date: 3, isPinned: true },
    { title: 'Archive', content: 'essai', date: 2, isTrash: true },
  ];
  assert.deepEqual(journalEntries(notes, 'all', ''), [notes[2], notes[0], notes[1]]);
  assert.deepEqual(journalEntries(notes, 'all', 'secret'), []);
  assert.deepEqual(journalEntries(notes, 'all', 'Privé'), []);
  assert.deepEqual(journalEntries(notes, 'A', ' ESSAI '), [notes[0]]);
  assert.deepEqual(journalEntries(notes, 'trash', ''), [notes[3]]);
  assert.deepEqual(notes.filter(canReadTogether), [notes[0], notes[2]]);
  assert.equal(escapePrintText('A & <B> "C"'), 'A &amp; &lt;B&gt; &quot;C&quot;');
});

function pinStore() {
  const state = { legacy: '1234', current: null, fail: false };
  const api = load('note-pin', {
    'react-native': { Platform: { OS: 'android' } },
    '@react-native-async-storage/async-storage': { default: {
      getItem: async () => state.legacy,
      removeItem: async () => { state.legacy = null; },
    } },
    'expo-secure-store': {
      getItemAsync: async () => state.current,
      setItemAsync: async (_, pin) => {
        if (state.fail) throw new Error('storage unavailable');
        state.current = pin;
      },
    },
  });
  return { state, ...api };
}

test('PIN migration, eight digits, stale updates and invalid input', async () => {
  const { state, changeNotePin, readNotePin } = pinStore();
  assert.equal(await readNotePin(), '1234');
  assert.equal(state.legacy, null);
  assert.equal(await changeNotePin('1234', '12a4'), false);
  assert.deepEqual(await Promise.all([changeNotePin('1234', '12345678'), changeNotePin('1234', '1111')]), [true, false]);
  assert.equal(await readNotePin(), '12345678');
});

test('legacy PIN remains recoverable if secure storage is unavailable', async () => {
  const { state, readNotePin } = pinStore();
  state.fail = true;
  await assert.rejects(readNotePin());
  assert.equal(state.legacy, '1234');
  state.fail = false;
  assert.equal(await readNotePin(), '1234');
});

test('SQLite rollback, shared attachments and folder updates', { skip: Number(process.versions.node.split('.')[0]) < 22 }, async () => {
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(':memory:');
  const adapter = {
    execAsync: async sql => db.exec(sql),
    runAsync: async (sql, args = []) => db.prepare(sql).run(...args),
    getFirstAsync: async (sql, args = []) => db.prepare(sql).get(...args),
    getAllAsync: async (sql, args = []) => db.prepare(sql).all(...args),
    withTransactionAsync: async work => {
      db.exec('BEGIN');
      try { await work(); db.exec('COMMIT'); }
      catch (error) { db.exec('ROLLBACK'); throw error; }
    },
  };
  let sequence = 0;
  const deleted = [];
  const storage = load('user-storage', {
    'expo-sqlite': {},
    './database': { loadDatabase: async () => adapter },
    '@react-native-async-storage/async-storage': {},
    'expo-file-system/legacy': { documentDirectory: 'docs/', deleteAsync: async uri => deleted.push(uri) },
    './security': { encryptData: s => s, decryptData: s => s },
    './utils': { uniqueId: () => String(sequence++) },
  });
  const image = 'docs/adventools_notes/image_1_2.jpg';
  const note = { id: 'one', title: 'A', content: 'text', folder: 'A', attachments: { images: [image, 'docs/other'] } };
  await storage.saveFolders(['A']);
  await Promise.all([storage.saveNote(note), storage.saveNote({ ...note, id: 'two' })]);
  await storage.saveHistory({ type: 'note', title: 'A', subtitle: 'Note', timestamp: 1, params: { id: 'one' } });
  assert.equal((await storage.getHistory()).length, 1);
  await storage.saveNote({ ...note, isLocked: true });
  assert.equal((await storage.getHistory()).length, 0);
  db.exec("CREATE TRIGGER fail BEFORE INSERT ON attachments BEGIN SELECT RAISE(ABORT, 'fail'); END");
  await assert.rejects(storage.saveNote({ ...note, title: 'B' }));
  assert.equal((await storage.getAllNotes())[0].title, 'A');
  await storage.saveFolders(['B'], { from: 'A', to: 'B' });
  assert.equal((await storage.getAllNotes())[0].folder, 'B');
  await storage.saveFolders([], { from: 'B' });
  assert.equal((await storage.getAllNotes())[0].folder, null);
  await storage.deleteNoteFromDb('one');
  assert.deepEqual(deleted, []);
  await storage.deleteNoteFromDb('two');
  assert.deepEqual(deleted, [image]);
  db.close();
});
