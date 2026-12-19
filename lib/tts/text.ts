// ---------------------------------------------------------------------------
// Outils purs de la lecture à voix haute : découpage en phrases, fichier WAV.
// ---------------------------------------------------------------------------

// Retire le balisage Markdown / les balises Bible pour obtenir un texte lisible
// à voix haute.
export function plainTextFromMarkdown(text: string): string {
  return String(text || '')
    .replace(/<(\/?)(n|pb|br|J)[^>]*>/gi, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+\.)\s+/gm, '')
    .replace(/\|/g, ' ')
    .replace(/[*_~`]{1,3}/g, '')
    .replace(/\n{2,}/g, '. ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Découpe un texte en morceaux d'au plus `max` caractères, sur les fins de
// phrase puis les virgules et les espaces : la première phrase sonne vite.
export function splitForSpeech(text: string, max = 260): string[] {
  if (!Number.isInteger(max) || max < 2) throw new RangeError('max');
  const sentences = String(text || '').replace(/\s+/g, ' ').trim()
    .replace(/([.!?…;:؟।]) /g, '$1\n').split('\n');
  const out: string[] = [];
  for (const s of sentences) {
    let rest = s;
    while (rest.length > max) {
      let cut = rest.lastIndexOf(', ', max - 1);
      if (cut < max / 3) cut = rest.lastIndexOf(' ', max);
      if (cut < max / 3) {
        cut = max - 1;
        if (cut > 0 && /[\uD800-\uDBFF]/.test(rest[cut])) cut--;
      }
      out.push(rest.slice(0, cut + 1).trim());
      rest = rest.slice(cut + 1).trim();
    }
    if (rest) out.push(rest);
  }
  return out;
}

// Échantillons Float32 mono → fichier WAV 16 bits, avec `silence` secondes
// ajoutées à la fin (respiration entre deux phrases).
export function wavBytes(samples: Float32Array, sampleRate: number, silence = 0): Uint8Array {
  const pad = Math.round(sampleRate * silence);
  const n = samples.length + pad;
  const buf = new ArrayBuffer(44 + n * 2);
  const v = new DataView(buf);
  const str = (o: number, s: string) => { for (let i = 0; i < s.length; i += 1) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF');
  v.setUint32(4, 36 + n * 2, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, 'data');
  v.setUint32(40, n * 2, true);
  for (let i = 0; i < samples.length; i += 1) {
    const x = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true);
  }
  return new Uint8Array(buf);
}
