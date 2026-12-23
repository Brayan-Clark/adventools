import React, { useEffect, useState, useMemo } from "react";
import { View, TouchableOpacity, TextInput, Vibration } from "react-native";
import { AppText as Text } from "@/components/ui/AppText";
import { preachingNotes } from "@/lib/user-storage";
import { timeLeft } from "@/lib/projector";

type Note = Awaited<ReturnType<typeof preachingNotes>>[number];
function Countdown() {
  const [seconds, set] = useState(1800);
  const [end, start] = useState(0);
  const [minutes, change] = useState(30);
  useEffect(() => {
    if (!end) return;
    let last = timeLeft(end, Date.now());
    const timer = setInterval(() => {
      const next = timeLeft(end, Date.now());
      if ([300, 60, 0].some((v) => last > v && next <= v)) Vibration.vibrate(next ? 120 : 350);
      last = next;
      set(next);
      if (!next) start(0);
    }, 500);
    return () => clearInterval(timer);
  }, [end]);
  return (
    <View className="gap-2">
      <View className="flex-row items-center gap-4">
        <Text className={seconds <= 60 ? "text-amber-200 text-3xl" : "text-white text-3xl"}>
          {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
        </Text>
        <TouchableOpacity
          disabled={!seconds}
          className="bg-indigo-700 rounded-xl p-3"
          onPress={() => start(end ? 0 : Date.now() + seconds * 1000)}
        >
          <Text className="text-white">{end ? "Pause" : "Démarrer"}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => {
            start(0);
            set(minutes * 60);
          }}
        >
          <Text className="text-indigo-200">Réinitialiser</Text>
        </TouchableOpacity>
      </View>
      {!end && (
        <View className="flex-row gap-2">
          {[10, 20, 30, 45, 60].map((m) => (
            <TouchableOpacity
              key={m}
              className="p-2"
              onPress={() => {
                change(m);
                set(m * 60);
              }}
            >
              <Text className={minutes === m ? "text-teal-200" : "text-slate-300"}>{m} min</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}
      <Text className="text-slate-400 text-xs">
        Vibration à 5 min, 1 min et à la fin. Gardez ce mode ouvert.
      </Text>
    </View>
  );
}
export default function Preacher({ current }: { current: string }) {
  const [notes, load] = useState<Note[]>([]);
  const [selected, select] = useState<Note>();
  const [query, search] = useState("");
  const [status, notify] = useState("Recherche dans les notes…");
  useEffect(() => {
    let active = true;
    preachingNotes()
      .then((rows) => {
        if (active) {
          load(rows);
          notify("Aucune note correspondante.");
        }
      })
      .catch(() => {
        if (active) notify("Notes indisponibles.");
      });
    return () => {
      active = false;
    };
  }, []);
  const results = useMemo(
    () =>
      notes
        .filter((n) =>
          [n.title, n.date, n.content].join(" ").toLowerCase().includes(query.trim().toLowerCase()),
        )
        .slice(0, 12),
    [notes, query],
  );
  const page = current.trim().split("\n")[0];
  const section = selected?.content.split(/\n\s*\n/).find((block) => page && block.includes(page));
  const cues = section
    ?.split("\n")
    .filter((line) => line.trim().startsWith("//"))
    .join("\n");
  return (
    <View className="gap-3 bg-slate-900 rounded-2xl p-4">
      <Countdown />
      <Text className="text-teal-200 font-bold text-xs">NOTES PRIVÉES · SUR CE TÉLÉPHONE</Text>
      {selected ? (
        <View className="gap-3">
          <TouchableOpacity onPress={() => select(undefined)}>
            <Text className="text-indigo-200">‹ Changer de note</Text>
          </TouchableOpacity>
          <Text className="text-white font-bold">{selected.title}</Text>
          {!!cues && <Text className="text-amber-200">{cues}</Text>}
          <Text className="text-slate-200 text-lg">{selected.content}</Text>
        </View>
      ) : (
        <>
          <TextInput
            className="bg-slate-950 text-white p-3 rounded-xl"
            placeholderTextColor="#94a3b8"
            placeholder="Thème, date, verset…"
            value={query}
            onChangeText={search}
          />
          <Text className="text-slate-400 text-xs">
            300 dernières notes texte déverrouillées · 12 premiers résultats
          </Text>
          {!results.length && <Text className="text-slate-300">{status}</Text>}
          {results.map((n) => (
            <TouchableOpacity className="py-2" key={n.id} onPress={() => select(n)}>
              <Text className="text-white">
                {n.title || "Sans titre"} · {n.date}
              </Text>
            </TouchableOpacity>
          ))}
        </>
      )}
    </View>
  );
}
