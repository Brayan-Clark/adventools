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
      getItem: async () => {
        if (state.legacyReadError) throw new Error('legacy unavailable');
        return state.legacy;
      },
      removeItem: async () => {
        if (state.cleanupError) throw new Error('cleanup failed');
        state.legacy = null;
      },
    } },
    'expo-secure-store': {
      getItemAsync: async () => {
        if (state.readError) throw new Error('read failed');
        return state.current;
      },
      setItemAsync: async (_, pin) => {
        if (state.fail) throw new Error('storage unavailable');
        if (!state.ignoreWrite) state.current = pin;
      },
    },
  });
  return { state, ...api };
}

test('PIN migration, eight digits, stale updates and invalid input', async () => {
  const { state, changeNotePin, readNotePin, verifyNotePin } = pinStore();
  assert.equal(await readNotePin(), '1234');
  assert.equal(state.legacy, '1234');
  assert.equal(await verifyNotePin('4321'), 'wrong');
  assert.equal(state.current, null);
  assert.equal(await verifyNotePin('1234'), 'ok');
  assert.equal(state.legacy, null);
  assert.equal(await changeNotePin('1234', '12a4', '12a4'), false);
  assert.deepEqual(await Promise.all([changeNotePin('1234', '12345678', '12345678'), changeNotePin('1234', '1111', '1111')]), [true, false]);
  assert.equal(await readNotePin(), '12345678');
});

test('creation and changes require a separate matching confirmation, including leading zeros', async () => {
  const { state, changeNotePin, verifyNotePin } = pinStore();
  state.legacy = null;
  for (const confirmation of [undefined, '', '1234', '001235']) {
    assert.equal(await changeNotePin('', '001234', confirmation), false);
    assert.equal(state.current, null);
  }
  assert.equal(await changeNotePin('', '001234', '001234'), true);
  assert.equal(await changeNotePin('001234', '9876', '9875'), false);
  assert.equal(await changeNotePin('111111', '9876', '9876'), false);
  assert.equal(await verifyNotePin('001234'), 'ok');
  assert.equal(await changeNotePin('001234', '9876', '9876'), true);
  assert.equal(await verifyNotePin('9876'), 'ok');
  assert.equal(await verifyNotePin('001234'), 'wrong');
});

test('a valid legacy PIN still works if migration fails, without losing the original', async () => {
  for (const failure of ['fail', 'ignoreWrite', 'cleanupError']) {
    const { state, verifyNotePin } = pinStore();
    state[failure] = true;
    assert.equal(await verifyNotePin('1234'), 'ok');
    assert.equal(state.legacy, '1234');
    state[failure] = false;
    assert.equal(await verifyNotePin('1234'), 'ok');
    assert.equal(state.current, '1234');
    assert.equal(state.legacy, null);
  }
});

test('a stale legacy PIN cannot replace a secure PIN or bypass a read error', async () => {
  const { state, verifyNotePin } = pinStore();
  state.current = '00123456';
  assert.equal(await verifyNotePin('1234'), 'wrong');
  state.legacyReadError = true;
  assert.equal(await verifyNotePin('00123456'), 'ok');
  state.readError = true;
  state.legacyReadError = false;
  assert.equal(await verifyNotePin('1234'), 'unavailable');
  assert.equal(state.current, '00123456');
  assert.equal(state.legacy, '1234');
});

test('missing and unreadable PIN records are different from an incorrect code', async () => {
  const { state, verifyNotePin } = pinStore();
  state.legacy = null;
  assert.equal(await verifyNotePin('1234'), 'missing');
  state.legacyReadError = true;
  assert.equal(await verifyNotePin('1234'), 'unavailable');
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
  let unreadable = false;
  const storage = load('user-storage', {
    'expo-sqlite': {},
    './database': { loadDatabase: async () => adapter },
    '@react-native-async-storage/async-storage': {},
    'expo-file-system/legacy': { documentDirectory: 'docs/', deleteAsync: async uri => deleted.push(uri) },
    './security': { encryptData: s => s, decryptData: s => unreadable ? '' : s },
    './utils': { uniqueId: () => String(sequence++) },
  });
  const image = 'docs/adventools_notes/image_1_2.jpg';
  const note = { id: 'one', title: 'A', content: 'text', folder: 'A', attachments: { images: [image, 'docs/other'] } };
  await storage.saveFolders(['A']);
  await Promise.all([storage.saveNote(note), storage.saveNote({ ...note, id: 'two' })]);
  unreadable = true;
  const protectedNote = (await storage.getAllNotes())[0];
  assert.equal(protectedNote.contentUnavailable, true);
  await assert.rejects(storage.saveNote(protectedNote), /unavailable/);
  await assert.rejects(storage.exportAllData(['notes']), /unavailable/);
  await assert.rejects(storage.importData({ data: { notes: [note] } }), /unavailable/);
  unreadable = false;
  assert.equal((await storage.getAllNotes())[0].content, 'text');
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
