import { agenda, type Part } from "./projector";
export async function shareAgenda(parts: Part[], sermon = false) {
  const files = await import("expo-file-system/legacy");
  const sharing = await import("expo-sharing");
  if (!files.cacheDirectory || !(await sharing.isAvailableAsync()))
    throw Error("Partage indisponible");
  const path = files.cacheDirectory + (sermon ? "sermon-" + Date.now() : "programme") + "-myprojector.json";
  await files.writeAsStringAsync(path, JSON.stringify(agenda(parts)));
  await sharing.shareAsync(path, { mimeType: "application/json", dialogTitle: "Agenda MyProjector" });
}
