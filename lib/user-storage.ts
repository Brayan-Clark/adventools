import * as SQLite from 'expo-sqlite';
import { loadDatabase } from './database';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import { encryptData, decryptData } from './security';
import { uniqueId } from './utils';

let db: SQLite.SQLiteDatabase | null = null;

const USER_DB_NAME = 'adventools_user.db';

export async function initUserStorage() {
  if (db) return db;
  
  db = await loadDatabase(USER_DB_NAME);
  
  // Create tables if they don't exist
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT
    );
    
    CREATE TABLE IF NOT EXISTS folders (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL
    );
    
    CREATE TABLE IF NOT EXISTS notes (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL, -- 'text' | 'draw'
      title TEXT,
      content TEXT,
      color TEXT,
      folder_id TEXT,
      date INTEGER,
      FOREIGN KEY(folder_id) REFERENCES folders(id)
    );
    
    CREATE TABLE IF NOT EXISTS attachments (
      id TEXT PRIMARY KEY,
      note_id TEXT,
      type TEXT NOT NULL, -- 'image' | 'video' | 'voice'
      uri TEXT NOT NULL,
      duration INTEGER,
      FOREIGN KEY(note_id) REFERENCES notes(id) ON DELETE CASCADE
    );
    
    CREATE TABLE IF NOT EXISTS history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      type TEXT NOT NULL,
      title TEXT,
      subtitle TEXT,
      timestamp INTEGER,
      params_json TEXT
    );
    
    CREATE TABLE IF NOT EXISTS downloads (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      title TEXT,
      uri TEXT,
      local_uri TEXT,
      size INTEGER,
      date INTEGER
    );

    CREATE TABLE IF NOT EXISTS favorites (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        type TEXT NOT NULL,
        ref_id TEXT,
        title TEXT,
        date INTEGER
    );

    CREATE TABLE IF NOT EXISTS bible_markup (
        key TEXT PRIMARY KEY, -- word_highlights_lang_book_chapter
        type TEXT NOT NULL, -- 'highlight' | 'bookmark' | 'word'
        lang TEXT,
        book_id TEXT,
        chapter INTEGER,
        data TEXT
    );

    -- Performance Indexes
    CREATE INDEX IF NOT EXISTS idx_notes_folder ON notes(folder_id);
    CREATE INDEX IF NOT EXISTS idx_notes_date ON notes(date);
    CREATE INDEX IF NOT EXISTS idx_history_timestamp ON history(timestamp DESC);
    CREATE INDEX IF NOT EXISTS idx_history_type ON history(type);
    CREATE INDEX IF NOT EXISTS idx_favorites_ref ON favorites(type, ref_id);
    CREATE INDEX IF NOT EXISTS idx_bible_markup_query ON bible_markup(type, lang, book_id, chapter);
  `);
  
  try {
    await db.execAsync("ALTER TABLE notes ADD COLUMN is_pinned INTEGER DEFAULT 0;");
  } catch (_) {}
  try {
    await db.execAsync("ALTER TABLE notes ADD COLUMN is_locked INTEGER DEFAULT 0;");
  } catch (_) {}
  try {
    await db.execAsync("ALTER TABLE notes ADD COLUMN is_trash INTEGER DEFAULT 0;");
  } catch (_) {}
  try {
    await db.execAsync("ALTER TABLE notes ADD COLUMN deleted_at INTEGER;");
  } catch (_) {}

  return db;
}

// --- SETTINGS ---
export async function getSetting<T>(key: string, defaultValue: T): Promise<T> {
  const database = await initUserStorage();
  const row: any = await database.getFirstAsync('SELECT value FROM settings WHERE key = ?', [key]);
  if (row) {
    try {
      return JSON.parse(row.value) as T;
    } catch {
      return row.value as unknown as T;
    }
  }
  return defaultValue;
}

export async function setSetting(key: string, value: any) {
  const database = await initUserStorage();
  const stringValue = JSON.stringify(value);
  await database.runAsync(
    'INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)',
    [key, stringValue]
  );
}

// --- NOTES ---
export async function getAllNotes() {
    const database = await initUserStorage();
    // US-02: Performance — 2 queries instead of N+1
    // Exclude 'lesson_note' type — those belong to Sabbath School only (now in AsyncStorage)
    // 1. Load all notes in one query
    const notes: any[] = await database.getAllAsync(
        "SELECT * FROM notes WHERE type != 'lesson_note' ORDER BY date DESC"
    );
    if (notes.length === 0) return [];


    // 2. Load ALL attachments in a single batch query
    const noteIds = notes.map(n => n.id);
    const placeholders = noteIds.map(() => '?').join(',');
    const allAtts: any[] = await database.getAllAsync(
        `SELECT * FROM attachments WHERE note_id IN (${placeholders})`,
        noteIds
    );

    // 3. Group attachments by note_id in memory (O(n) — no extra SQL)
    const attsByNoteId: Record<string, any[]> = {};
    for (const att of allAtts) {
        if (!attsByNoteId[att.note_id]) attsByNoteId[att.note_id] = [];
        attsByNoteId[att.note_id].push(att);
    }

    // 4. Merge into notes
    const mappedNotes = notes.map(note => {
        let content = note.content;
        if (content) content = decryptData(content); // US-21: Decrypt
        
        const atts = attsByNoteId[note.id] || [];
        return {
            ...note,
            title: note.title || '',
            content: content || '',
            contentUnavailable: !!note.content && !content,
            folder: note.folder_id, // US-22: Map DB column to property
            isPinned: !!note.is_pinned,
            isLocked: !!note.is_locked,
            isTrash: !!note.is_trash,
            deletedAt: note.deleted_at || undefined,
            attachments: {
                images: atts.filter((a: any) => a.type === 'image').map((a: any) => a.uri),
                videos: atts.filter((a: any) => a.type === 'video').map((a: any) => a.uri),
                voice: atts.filter((a: any) => a.type === 'voice').map((a: any) => ({ uri: a.uri, duration: a.duration }))
            }
        };
    });
    return mappedNotes;
}

// Une sauvegarde complète (note et pièces jointes) à la fois sur la connexion partagée.
let noteWrite = Promise.resolve();
function queueNoteWrite(work: () => Promise<void>) {
    const task = noteWrite.then(work);
    noteWrite = task.catch(() => {});
    return task;
}

async function removeUnusedFiles(database: SQLite.SQLiteDatabase, files: { uri: string }[]) {
    if (!FileSystem.documentDirectory) return;
    const prefix = FileSystem.documentDirectory + 'adventools_notes/';
    for (const { uri } of files) {
        // Une sauvegarde importée peut contenir des chemins extérieurs à nos pièces jointes.
        if (typeof uri !== 'string' || !uri.startsWith(prefix)
            || !/^(image|video|voice)_\d+_\d+\.[a-z0-9]+$/i.test(uri.slice(prefix.length))) continue;
        try {
            const used = await database.getFirstAsync('SELECT 1 FROM attachments WHERE uri = ? LIMIT 1', [uri]);
            if (!used) await FileSystem.deleteAsync(uri, { idempotent: true });
        } catch { /* La note a déjà été enregistrée. */ }
    }
}

export function saveNote(note: any) {
    return queueNoteWrite(() => persistNote(note));
}

async function persistNote(note: any) {
    if (note.contentUnavailable) throw new Error('Note content unavailable');
    const database = await initUserStorage();
    const noteId = note.id || uniqueId();
    const noteType = note.type || 'text';
    const noteDate = note.date || Date.now();

    const encryptedContent = note.content ? encryptData(note.content) : '';

    const isPinnedVal = note.isPinned ? 1 : 0;
    const isLockedVal = note.isLocked ? 1 : 0;
    const isTrashVal = note.isTrash ? 1 : 0;
    const deletedAtVal = note.deletedAt || null;

    const oldFiles = await database.getAllAsync<{ uri: string }>('SELECT uri FROM attachments WHERE note_id = ?', [noteId]);
    await database.withTransactionAsync(async () => {
        await database.runAsync(
            'INSERT OR REPLACE INTO notes (id, type, title, content, color, folder_id, date, is_pinned, is_locked, is_trash, deleted_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [noteId, noteType, note.title || '', encryptedContent, note.color || null, note.folder || null, noteDate, isPinnedVal, isLockedVal, isTrashVal, deletedAtVal]
        );

        await database.runAsync('DELETE FROM attachments WHERE note_id = ?', [noteId]);

        if (note.attachments) {
            if (note.attachments.images) {
                for (let uri of note.attachments.images) {
                    await database.runAsync('INSERT INTO attachments (id, note_id, type, uri) VALUES (?, ?, ?, ?)', [uniqueId(), noteId, 'image', uri]);
                }
            }
            if (note.attachments.videos) {
                for (let uri of note.attachments.videos) {
                    await database.runAsync('INSERT INTO attachments (id, note_id, type, uri) VALUES (?, ?, ?, ?)', [uniqueId(), noteId, 'video', uri]);
                }
            }
            if (note.attachments.voice) {
                for (let v of note.attachments.voice) {
                    await database.runAsync('INSERT INTO attachments (id, note_id, type, uri, duration) VALUES (?, ?, ?, ?, ?)', [uniqueId(), noteId, 'voice', v.uri, v.duration || null]);
                }
            }
        }
    });
    await removeUnusedFiles(database, oldFiles);
}

export function deleteNoteFromDb(id: string) {
    return queueNoteWrite(async () => {
        const database = await initUserStorage();
        const files = await database.getAllAsync<{ uri: string }>('SELECT uri FROM attachments WHERE note_id = ?', [id]);
        await database.withTransactionAsync(async () => {
            await database.runAsync('DELETE FROM attachments WHERE note_id = ?', [id]);
            await database.runAsync('DELETE FROM notes WHERE id = ?', [id]);
        });
        await removeUnusedFiles(database, files);
    });
}

// --- LESSON NOTES (School of Sabbath - ISOLATED from global Notes) ---
// These are stored in AsyncStorage with a dedicated prefix.
// They are NEVER written to the SQLite 'notes' table.
// Deleting a global note will NEVER affect a lesson note and vice versa.
export async function getLessonNote(lessonId: string, blockId: string): Promise<string | null> {
  try {
    const key = `@lesson_note_${lessonId}_${blockId}`;
    return await AsyncStorage.getItem(key);
  } catch (e) {
    console.error('getLessonNote error', e);
    return null;
  }
}

export async function saveLessonNote(lessonId: string, blockId: string, content: string): Promise<void> {
  try {
    const key = `@lesson_note_${lessonId}_${blockId}`;
    if (!content || content.trim() === '') {
      await AsyncStorage.removeItem(key);
    } else {
      await AsyncStorage.setItem(key, content);
    }
  } catch (e) {
    console.error('saveLessonNote error', e);
  }
}


// --- FOLDERS ---
export async function getFolders() {
    const database = await initUserStorage();
    const rows: any[] = await database.getAllAsync('SELECT name FROM folders');
    return rows.map(r => r.name);
}

export function saveFolders(folders: string[], change?: { from: string; to?: string }) {
    return queueNoteWrite(async () => {
        const database = await initUserStorage();
        await database.withTransactionAsync(async () => {
            for (const f of folders) {
                await database.runAsync('INSERT OR IGNORE INTO folders (id, name) VALUES (?, ?)', [f, f]);
            }
            if (change) {
                await database.runAsync('UPDATE notes SET folder_id = ? WHERE folder_id = ?', [change.to ?? null, change.from]);
                await database.runAsync('DELETE FROM folders WHERE id = ?', [change.from]);
            }
        });
    });
}

// --- BIBLE MARKUP ---
export async function getBibleMarkup(key: string) {
    const database = await initUserStorage();
    const row: any = await database.getFirstAsync('SELECT data FROM bible_markup WHERE key = ?', [key]);
    return row ? JSON.parse(row.data) : null;
}

export async function saveBibleMarkup(key: string, data: any) {
    const database = await initUserStorage();
    const parts = key.split('_');
    const type = parts[0];
    const lang = parts[parts.length - 3] || 'MG';
    const book_id = parts[parts.length - 2] || '1';
    const chapter = parseInt(parts[parts.length - 1]) || 1;
    
    await database.runAsync(
        'INSERT OR REPLACE INTO bible_markup (key, type, lang, book_id, chapter, data) VALUES (?, ?, ?, ?, ?, ?)',
        [key, type, lang, book_id, chapter, JSON.stringify(data)]
    );
}

// --- HISTORY ---
export async function getHistory(limit = 10, options?: { includeTypes?: string[], excludeTypes?: string[] }) {
    const database = await initUserStorage();
    let query = 'SELECT * FROM history';
    let params: any[] = [];

    if (options?.includeTypes && options.includeTypes.length > 0) {
        const placeholders = options.includeTypes.map(() => '?').join(',');
        query += ` WHERE type IN (${placeholders})`;
        params.push(...options.includeTypes);
    } else if (options?.excludeTypes && options.excludeTypes.length > 0) {
        const placeholders = options.excludeTypes.map(() => '?').join(',');
        query += ` WHERE type NOT IN (${placeholders})`;
        params.push(...options.excludeTypes);
    }

    query += ' ORDER BY timestamp DESC LIMIT ?';
    params.push(limit);

    const rows: any[] = await database.getAllAsync(query, params);
    const history = rows.map(r => ({
        ...r,
        params: r.params_json ? JSON.parse(r.params_json) : null
    }));
    // Ne pas réafficher les anciens titres après verrouillage ou suppression.
    const ids = history.filter(r => r.type === 'note').map(r => r.params?.id).filter(Boolean);
    if (!ids.length) return history.filter(r => r.type !== 'note');
    const visible = await database.getAllAsync<{ id: string }>(
        `SELECT id FROM notes WHERE COALESCE(is_locked, 0) = 0 AND COALESCE(is_trash, 0) = 0
          AND id IN (${ids.map(() => '?').join(',')})`, ids);
    const allowed = new Set(visible.map(n => n.id));
    return history.filter(r => r.type !== 'note' || allowed.has(r.params?.id));
}

export async function saveHistory(item: { type: string, title: string, subtitle: string, timestamp: number, params?: any }) {
    const database = await initUserStorage();
    
    // Remove if already exists with same title to avoid duplicates in view
    await database.runAsync('DELETE FROM history WHERE title = ? AND type = ?', [item.title, item.type]);
    
    await database.runAsync(
        'INSERT INTO history (type, title, subtitle, timestamp, params_json) VALUES (?, ?, ?, ?, ?)',
        [item.type, item.title, item.subtitle, item.timestamp, item.params ? JSON.stringify(item.params) : null]
    );

    // Limit to 50 items
    await database.runAsync('DELETE FROM history WHERE id NOT IN (SELECT id FROM history ORDER BY timestamp DESC LIMIT 50)');
}
export async function clearHistory() {
    const database = await initUserStorage();
    await database.runAsync('DELETE FROM history');
}

// --- BACKUP & RESTORE ---
function readableNoteContent(content: string) {
    if (!content) return content;
    const result = decryptData(content);
    if (!result) throw new Error('Note content unavailable');
    return result;
}

export async function exportAllData(categories?: string[]) {
    const database = await initUserStorage();
    const data: any = {};

    const wants = (cat: string) => !categories || categories.includes(cat);

    // Profile & Paramètres
    if (wants('profile')) {
        data.settings = await database.getAllAsync('SELECT * FROM settings');
    }

    // Notes
    if (wants('notes')) {
        data.folders = await database.getAllAsync('SELECT * FROM folders');
        // Note content is stored encrypted with the per-device key. Decrypt it to
        // plaintext here so the backup stays portable across devices (the backup
        // file itself is encrypted by the portable backup envelope). On import the
        // content is re-encrypted with the destination device's key.
        const noteRows: any[] = await database.getAllAsync('SELECT * FROM notes');
        data.notes = noteRows.map((n: any) => ({
            ...n,
            content: readableNoteContent(n.content),
        }));
        data.attachments = await database.getAllAsync('SELECT * FROM attachments');
    }

    // Others
    if (wants('others')) {
        data.history = await database.getAllAsync('SELECT * FROM history');
        data.downloads = await database.getAllAsync('SELECT * FROM downloads');
        data.favorites = await database.getAllAsync('SELECT * FROM favorites');
    }

    // Bible and Hymnes use bible_markup in SQLite.
    if (wants('bible') || wants('hymnes')) {
        let query = 'SELECT * FROM bible_markup';
        if (!wants('bible') && wants('hymnes')) {
            query += " WHERE type = 'hymne'";
        } else if (wants('bible') && !wants('hymnes')) {
            query += " WHERE type != 'hymne'";
        }
        data.bible_markup = await database.getAllAsync(query);
    }

    // Export AsyncStorage items (Lesson notes, highlights, etc.)
    const allKeys = await AsyncStorage.getAllKeys();
    const asyncStorageData: Record<string, string | null> = {};
    for (const key of allKeys) {
        // Exclude system cache or temporary files
        if (key === 'pdf_manifest_cache' || key === 'adventools_note_lock_pin') continue;

        let category = 'others';
        if (key.startsWith('hymne_edit_') || key.startsWith('hymn_favorites_')) {
            category = 'hymnes';
        } else if (
            key.startsWith('highlights_') ||
            key.startsWith('word_highlights_') ||
            key.startsWith('bookmarks_') ||
            key.startsWith('bible_favorites') ||
            key.startsWith('bible_bookmarks')
        ) {
            category = 'bible';
        } else if (
            key === 'adventools_notes' ||
            key === 'adventools_folders' ||
            key === 'utiles_etude_serie' ||
            key === 'utiles_themes_divers' ||
            key.startsWith('pdf_notes_') ||
            key.startsWith('pdf_bookmarks_')
        ) {
            category = 'notes';
        } else if (
            key.startsWith('profile_') ||
            key === 'app_settings' ||
            key === 'app_history'
        ) {
            category = 'profile';
        }

        if (wants(category)) {
            asyncStorageData[key] = await AsyncStorage.getItem(key);
        }
    }
    data.asyncStorage = asyncStorageData;

    return {
        version: "2.1",
        timestamp: Date.now(),
        data
    };
}

export async function importData(backup: any) {
    const database = await initUserStorage();
    if (!backup.data) throw new Error("Invalid backup format");

    const d = backup.data;

    // Transactional import (best effort)
    await database.execAsync('BEGIN TRANSACTION');
    try {
        if (d.settings) {
            for (let s of d.settings) await database.runAsync('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', [s.key, s.value]);
        }
        if (d.folders) {
            for (let f of d.folders) await database.runAsync('INSERT OR REPLACE INTO folders (id, name) VALUES (?, ?)', [f.id, f.name]);
        }
        if (d.notes) {
            for (let n of d.notes) {
                // Normalise content to exactly one layer of device-key encryption:
                // decryptData() yields plaintext whether the backup holds plaintext
                // (new portable backups) or an encrypted blob (older backups), then
                // we encrypt with THIS device's key. Idempotent for both formats.
                const content = n.content ? encryptData(readableNoteContent(n.content)) : n.content;
                await database.runAsync(
                    'INSERT OR REPLACE INTO notes (id, type, title, content, color, folder_id, date, is_pinned, is_locked, is_trash, deleted_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                    [n.id, n.type, n.title, content, n.color, n.folder_id, n.date,
                     n.is_pinned ?? 0, n.is_locked ?? 0, n.is_trash ?? 0, n.deleted_at ?? null]
                );
            }
        }
        if (d.attachments) {
            for (let a of d.attachments) await database.runAsync('INSERT OR REPLACE INTO attachments (id, note_id, type, uri, duration) VALUES (?, ?, ?, ?, ?)', [a.id, a.note_id, a.type, a.uri, a.duration]);
        }
        if (d.history) {
            for (let h of d.history) await database.runAsync('INSERT OR REPLACE INTO history (id, type, title, subtitle, timestamp, params_json) VALUES (?, ?, ?, ?, ?, ?)', [h.id, h.type, h.title, h.subtitle, h.timestamp, h.params_json]);
        }
        if (d.downloads) {
            for (let dw of d.downloads) await database.runAsync('INSERT OR REPLACE INTO downloads (id, type, title, uri, local_uri, size, date) VALUES (?, ?, ?, ?, ?, ?, ?)', [dw.id, dw.type, dw.title, dw.uri, dw.local_uri, dw.size, dw.date]);
        }
        if (d.favorites) {
            for (let f of d.favorites) await database.runAsync('INSERT OR REPLACE INTO favorites (id, type, ref_id, title, date) VALUES (?, ?, ?, ?, ?)', [f.id, f.type, f.ref_id, f.title, f.date]);
        }
        if (d.bible_markup) {
            for (let m of d.bible_markup) await database.runAsync('INSERT OR REPLACE INTO bible_markup (key, type, lang, book_id, chapter, data) VALUES (?, ?, ?, ?, ?, ?)', [m.key, m.type, m.lang, m.book_id, m.chapter, m.data]);
        }
        await database.execAsync('COMMIT');

        // Restore AsyncStorage items
        if (d.asyncStorage) {
            const pairs: [string, string][] = [];
            for (const [key, value] of Object.entries(d.asyncStorage)) {
                if (key === 'adventools_note_lock_pin') continue;
                if (value !== null && value !== undefined) {
                    pairs.push([key, String(value)]);
                }
            }
            if (pairs.length > 0) {
                await AsyncStorage.multiSet(pairs);
            }
        }
    } catch (e) {
        await database.execAsync('ROLLBACK');
        throw e;
    }
}

// --- MIGRATION FROM ASYNC STORAGE ---
export async function migrateFromAsyncStorage() {
    try {
        const migratedKey = 'app_migrated_to_sqlite_v2';
        const isMigrated = await AsyncStorage.getItem(migratedKey);
        if (isMigrated === 'true') {
            // Check if there are new items in AsyncStorage that need merging (from an old backup import)
            const allKeys = await AsyncStorage.getAllKeys();
            const hasLegacyNotes = allKeys.includes('adventools_notes');
            if (!hasLegacyNotes) return;
            
            console.log('--- Legacy items detected in AsyncStorage, merging ---');
        }

        console.log('--- Starting Global Migration to SQLite ---');
        const database = await initUserStorage();
        const allKeys = await AsyncStorage.getAllKeys();

        // 1. Core Settings & Lists
        const settings = await AsyncStorage.getItem('app_global_settings');
        if (settings) await setSetting('app_global_settings', JSON.parse(settings));

        const folders = await AsyncStorage.getItem('adventools_folders');
        if (folders) await saveFolders(JSON.parse(folders));

        const bibles = await AsyncStorage.getItem('adventools_bibles_installed');
        if (bibles) await setSetting('adventools_bibles_installed', JSON.parse(bibles));
        
        // Profile items
        const profileName = await AsyncStorage.getItem('profile_name');
        if (profileName) await setSetting('profile_name', profileName);
        const profileImg = await AsyncStorage.getItem('profile_image');
        if (profileImg) await setSetting('profile_image', profileImg);
        const profileEds = await AsyncStorage.getItem('profile_eds_class');
        if (profileEds) await setSetting('profile_eds_class', profileEds);
        const profileDeps = await AsyncStorage.getItem('profile_departments');
        if (profileDeps) await setSetting('profile_departments', profileDeps);

        // App State & Misc
        const ssLang = await AsyncStorage.getItem('adventools_ss_selected_lang');
        if (ssLang) await setSetting('adventools_ss_selected_lang', ssLang);
        const onboarding = await AsyncStorage.getItem('adventools_onboarding_done');
        if (onboarding) await setSetting('adventools_onboarding_done', onboarding);
        const audioAutoplay = await AsyncStorage.getItem('audio_autoplay');
        if (audioAutoplay) await setSetting('audio_autoplay', audioAutoplay);

        // 2. Notes
        const notesStr = await AsyncStorage.getItem('adventools_notes');
        if (notesStr) {
            const notes = JSON.parse(notesStr);
            for (let note of notes) {
                await saveNote(note);
            }
        }

        // 3. Bible Highlights, Bookmarks, Word Highlights + Hymn Favorites
        const markupKeys = allKeys.filter(k => 
            k.startsWith('highlights_') || 
            k.startsWith('bookmarks_') || 
            k.startsWith('word_highlights_') ||
            k.startsWith('hymn_favorites_') ||
            k.startsWith('hymne_edit_') ||
            k.startsWith('pdf_bookmarks_') ||
            k.startsWith('pdf_notes_')
        );
        for (let key of markupKeys) {
            const data = await AsyncStorage.getItem(key);
            if (data) {
                try {
                    await saveBibleMarkup(key, JSON.parse(data));
                } catch(e) {
                    // If not JSON, save as string setting
                    await setSetting(key, data);
                }
            }
        }

        // 4. History
        const historyStr = await AsyncStorage.getItem('app_history');
        if (historyStr) {
            const history = JSON.parse(historyStr);
            for (let h of history) {
                await saveHistory(h);
            }
        }

        // 5. Cleanup
        const keysToRemove = [
            'app_global_settings', 'adventools_folders', 'adventools_notes', 
            'app_history', 'adventools_bibles_installed', 'profile_name', 'profile_image',
            'profile_eds_class', 'profile_departments', 'adventools_ss_selected_lang',
            'adventools_onboarding_done', 'audio_autoplay',
            ...markupKeys
        ];
        await AsyncStorage.multiRemove(keysToRemove);

        await AsyncStorage.setItem(migratedKey, 'true');
        console.log('--- Global Migration to SQLite COMPLETED ---');
    } catch (e) {
        console.error('Migration failed', e);
    }
}



export async function preachingNotes() {
    const database = await initUserStorage();
    const rows = await database.getAllAsync<{id:string,title:string,date:string,content:string}>(
        "SELECT id,title,date,content FROM notes WHERE type='text' AND COALESCE(is_locked,0)=0 AND COALESCE(is_trash,0)=0 ORDER BY date DESC LIMIT 300"
    );
    return rows.map(row => ({...row,content: row.content ? decryptData(row.content) : ""})).filter(row=>row.content);
}
