// Loaded only after an explicit MyProjector action.
export type Part = {
  title: string;
  lyrics: string;
  number?: string;
  playback?: string;
  image?: string;
};
let draft: Part | undefined;
export function propose(part: Part) {
  draft = part;
}
export function takeDraft() {
  const item = draft;
  draft = undefined;
  return item;
}
export function agenda(parts: Part[]) {
  const time = Date.now();
  return {
    kind: "myprojector.service",
    version: 1,
    title: "Adventools",
    savedAt: new Date(time).toISOString(),
    items: parts.map((p, i) => ({
      id: "adventools-" + time + "-" + i,
      title: p.title,
      lyrics: p.image || p.lyrics,
      type: p.image ? "image" : p.playback ? "custom" : "text",
      number: p.number,
      accompaniment: p.playback ? { collection: p.playback, number: p.number } : undefined,
    })),
  };
}
export function originFor(host: string) {
  const match = host
    .trim()
    .match(/^(?:(https?):\/\/)?(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?::11224)?\/?$/);
  if (!match) throw Error("Saisissez l’adresse locale de la télécommande, par exemple 192.168.1.20");
  const ip = match.slice(2).map(Number),
    [a, b] = ip;
  if (
    ip.some((n) => n > 255) ||
    !(
      (a === 100 && b >= 64 && b <= 127) ||
      a === 10 ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    )
  )
    throw Error("Utilisez le Wi-Fi privé de la régie.");
  return (match[1] || "http") + "://" + ip.join(".") + ":11224";
}
export function sessionCode(value: string) {
  const code = value.trim().toLowerCase().replace(/[\s-]/g, "");
  if (!/^(?:[a-z]{4,16}\d{3}|\d{6})$/.test(code))
    throw Error("Entrez le code de session du PC, par exemple ruth-eden-007.");
  return code;
}
export function programText(parts: Part[]) {
  if (parts.some((p) => p.image)) throw Error("Programme avec photo · utilisez le fichier agenda.");
  const text = parts.map((p) => p.title + "\n" + p.lyrics).join("\n---\n");
  if (!text.trim() || text.length > 7500)
    throw Error("Utilisez le fichier agenda pour les programmes longs.");
  return text;
}
export function handoff(host: string, parts: Part[]) {
  if (/^https?:\/\/100\./.test(originFor(host))) throw Error("Utilisez Projection pour le réseau privé.");
  return originFor(host) + "/#adventools=" + encodeURIComponent(programText(parts));
}

export function receiveParts(data: unknown, file = false): Part[] {
  if (!Array.isArray(data) || !data.length || data.length > 200)
    throw Error("Programme vide ou supérieur à 200 éléments.");
  return data.map((row) => {
    if (
      typeof row?.title !== "string" ||
      !row.title.trim() ||
      row.title.length > 150 ||
      /[\r\n]/.test(row.title) ||
      typeof row.lyrics !== "string" ||
      !row.lyrics.trim()
    )
      throw Error("Élément illisible.");
    if (
      file &&
      row.type === "image" &&
      row.lyrics.length <= 300023 &&
      /^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/]+=*$/.test(row.lyrics)
    )
      return { title: row.title, image: row.lyrics, lyrics: "Image · transfert par fichier" };
    if (file && !["text", "custom", "bible", "hymnes"].includes(row.type))
      throw Error("Le fichier contient des médias non compatibles.");
    return { title: row.title, lyrics: row.lyrics };
  });
}
export function mergeParts(previous: Part[], rows: Part[]) {
  const key = (p: Part) => JSON.stringify([p.title, p.image || p.lyrics]);
  const existing = new Set(previous.map(key));
  // Un refrain peut volontairement figurer plusieurs fois dans un même programme.
  return [...previous, ...rows.filter((p) => !existing.has(key(p)))];
}
export function timeLeft(end: number, now: number) {
  return Math.max(0, Math.ceil((end - now) / 1000));
}
