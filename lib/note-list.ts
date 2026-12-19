type Entry = {
  title: string;
  content: string;
  folder?: string;
  isLocked?: boolean;
  isPinned?: boolean;
  isTrash?: boolean;
  date: number;
};

export function journalEntries<T extends Entry>(notes: T[], folder: string, search: string): T[] {
  const query = search.trim().toLowerCase();
  return notes.filter(note => {
    if (!!note.isTrash !== (folder === 'trash')) return false;
    if (folder !== 'all' && folder !== 'trash' && note.folder !== folder) return false;
    if (!query) return true;
    return !note.isLocked && ((note.title || '').toLowerCase().includes(query)
      || (note.content || '').toLowerCase().includes(query));
  }).sort((a, b) => Number(!!b.isPinned) - Number(!!a.isPinned) || b.date - a.date);
}

export const canReadTogether = (note: Entry) => !note.isLocked && !note.isTrash;
export const escapePrintText = (text: string) => text.replace(/&/g, '&amp;')
  .replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
