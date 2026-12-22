import type { Part } from "./projector";

// A blank line, a heading or a horizontal rule starts a new screen.
// Never copy attachments, speaker cues or other note metadata into the agenda.
function publicLine(line: string) {
  return line.trim()
    .replace(/\[(?:image|video|audio|voice|draw|file):[^\]]*\]/gi, "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/<[^>]*>/g, "")
    .replace(/^(?:#{1,6}|>)\s+/, "")
    .replace(/[*_`~]+/g, "")
    .replace(/\s+/g, " ").trim();
}

export function sermonSlides(text: string): string[] {
  const slides: string[] = [];
  let lines: string[] = [];
  const flush = () => {
    if (lines.length) slides.push(lines.join("\n"));
    lines = [];
  };
  for (const raw of text.split(/\r\n?|\n/)) {
    const line = raw.trim();
    if (!line || /^(-{3,}|\*{3,}|_{3,})$/.test(line)) { flush(); continue; }
    if (line.startsWith("//")) continue;
    if (/^#{1,6}\s/.test(line)) flush();
    const value = publicLine(line);
    if (!value || value.startsWith("//") || /^-{3,}$/.test(value)) continue;
    let row = "";
    const add = () => {
      if (lines.length >= 4) flush();
      lines.push(row);
      row = "";
    };
    for (let word of value.split(" ")) {
      if (row && row.length + word.length + 1 > 38) add();
      while (word.length > 38) {
        const cut = /[\uD800-\uDBFF]/.test(word[37]) ? 37 : 38;
        row = word.slice(0, cut);
        add();
        word = word.slice(cut);
      }
      row += (row ? " " : "") + word;
    }
    if (row) add();
  }
  flush();
  return slides;
}

export function sermonPart(title: string, slides: string[]): Part {
  if (!slides.length) throw Error("Sélectionnez au moins une diapositive.");
  const name = publicLine(title.replace(/[\r\n]+/g, " ")).slice(0, 130);
  return { title: "Sermon · " + (name && !name.startsWith("//") ? name : "Prédication"),
    lyrics: slides.join("\n\n") };
}
