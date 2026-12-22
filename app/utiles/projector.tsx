import React, { useEffect, useRef, useState } from "react";
import {
  Alert,
  Linking,
  ScrollView,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, useLocalSearchParams } from "expo-router";
import { AppText as Text } from "@/components/ui/AppText";
import { getSetting, setSetting } from "@/lib/user-storage";
import { handoff, originFor, takeDraft, type Part } from "@/lib/projector";

const Remote = React.lazy(() => import("@/components/ProjectorRemote"));
const KEY = "projector_parts";
export default function Projector() {
  const router = useRouter();
  const { pc } = useLocalSearchParams<{ pc?: string }>();
  const [qr, setQr] = useState("");
  // Only prefill a local address. A QR never grants access or sends a code.
  useEffect(() => {
    if (typeof pc !== "string") return;
    try {
      const url = originFor(pc);
      setQr(url);
      address(url);
      open(true);
      toggle(true);
    } catch { msg("Adresse du QR invalide. Recopiez celle du PC."); }
  }, [pc]);
  const [solo, selectSolo] = useState<Part | null>(null);
  const [remote, toggle] = useState(false);
  const [opened, open] = useState(false);
  const [parts, set] = useState<Part[]>([]),
    [host, address] = useState(""),
    [title, name] = useState(""),
    [body, content] = useState("");
  const [busy, wait] = useState(true),
    [notice, msg] = useState("");
  const init = useRef(false);
  async function run(job: () => Promise<void>) {
    wait(true);
    msg("");
    try {
      await job();
    } catch (e) {
      msg(String(e));
    } finally {
      wait(false);
    }
  }
  async function save(next: Part[]) {
    await setSetting(KEY, next);
    selectSolo(null);
    set(next);
  }
  useEffect(() => {
    if (init.current) return;
    init.current = true;
    void run(async () => {
      const previous = await getSetting<Part[]>(KEY, []);
      const current = takeDraft();
      const saved = await getSetting<string>("projector_host", "");
      address(value => value || saved);
      set(previous);
      if (current) {
        await save([...previous, current]);
        msg("Ajouté · " + current.title);
      }
    });
  }, []);
  function move(i: number, by: number) {
    const copy = [...parts];
    copy.splice(i + by, 0, ...copy.splice(i, 1));
    void run(() => save(copy));
  }
  function send() {
    const url = handoff(host, parts);
    Alert.alert(
      "Ouvrir la télécommande ?",
      "Vérifiez le poste " +
        url.split("#")[0] +
        (url.startsWith("http:") ? ". Connexion Wi-Fi non chiffrée" : "") +
        ". Le texte du programme sera transmis au navigateur. Sur le réseau privé de la régie, entrez le code puis confirmez l’envoi. Évitez les notes confidentielles.",
      [
        { text: "Annuler", style: "cancel" },
        {
          text: "Continuer",
          onPress: () =>
            void run(async () => {
              await setSetting("projector_host", host.trim());
              await Linking.openURL(url);
            }),
        },
      ],
    );
  }
  async function share() {
    await (await import("@/lib/shareAgenda")).shareAgenda(parts);
  }
  return (
    <SafeAreaView className="flex-1 bg-background-dark">
      <View className="flex-row items-center px-5 py-4 border-b border-slate-800">
        <TouchableOpacity
          accessibilityLabel="Retour"
          onPress={() => router.back()}
        >
          <Text className="text-2xl text-blue-300 mr-5">←</Text>
        </TouchableOpacity>
        <Text className="text-xl font-bold text-white">MyProjector</Text>
      </View>
      <View className="mx-5 mt-4 p-1 bg-slate-900 rounded-2xl flex-row">
        {["Programme", "Télécommande"].map((name,i) => (
          <TouchableOpacity key={name} onPress={() => { if (i === 1) open(true); toggle(i === 1); }}
            className={`flex-1 p-3 rounded-xl ${remote === (i === 1) ? "bg-indigo-600" : ""}`}>
            <Text className="text-center font-bold text-white">{name}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {opened && <ScrollView style={{display:remote ? "flex" : "none"}} className="px-5" keyboardShouldPersistTaps="handled">
        <React.Suspense fallback={<Text className="text-white p-5">Ouverture…</Text>}>
          {solo && <View className="mt-4 rounded-xl bg-indigo-950 p-4">
            <Text className="text-white font-bold">Envoi seul · {solo.title}</Text>
            <TouchableOpacity onPress={() => selectSolo(null)}>
              <Text className="mt-2 text-indigo-200">Revenir au programme entier</Text>
            </TouchableOpacity>
          </View>}
          <Remote key={qr} active={remote} host={host} address={address} parts={solo ? [solo] : parts}/>
        </React.Suspense>
      </ScrollView>}
      <ScrollView style={{display:remote ? "none" : "flex"}} className="px-5" keyboardShouldPersistTaps="handled">
        <Text className="text-blue-300 font-bold mt-6">
          MON PROGRAMME · {parts.length}
        </Text>
        <Text className="text-slate-400 my-3">
          Depuis Notes → ⋯ → MyProjector, ajoutez un sermon. Ajoutez aussi un verset, un chant ou une
          annonce ci-dessous. Le programme reste sur ce téléphone.
        </Text>
        {!!notice && (
          <Text
            accessibilityLiveRegion="polite"
            className="text-amber-200 my-2"
          >
            {notice}
          </Text>
        )}
        {!!parts.length && <TouchableOpacity onPress={() => {selectSolo(null);open(true);toggle(true);}}
          className="mb-4 rounded-xl bg-indigo-600 p-4">
          <Text className="text-white font-bold text-center">Transférer au PC · {parts.length} élément(s)</Text>
          <Text className="text-indigo-100 text-center text-xs">Télécommande → Envoyer mon programme</Text>
        </TouchableOpacity>}
        {parts.map((p, i) => (
          <View
            key={i}
            className="bg-slate-900 border border-slate-800 rounded-2xl mb-2 p-4"
          >
            <Text className="font-bold text-white">
              {i + 1} · {p.title}
            </Text>
            <Text numberOfLines={2} className="text-slate-400 mt-1">
              {p.lyrics}
            </Text>
            {p.title.startsWith("Sermon · ") && <TouchableOpacity onPress={() => { selectSolo(p); open(true); toggle(true); }}>
              <Text className="text-teal-200 pt-3 font-bold">Envoyer ce sermon seul · {p.lyrics.split(/\n\s*\n/).length} diapo(s)</Text>
            </TouchableOpacity>}
            <View className="flex-row items-center mt-2">
              {i > 0 && (
                <TouchableOpacity disabled={busy} onPress={() => move(i, -1)}>
                  <Text className="text-blue-300 p-2">Monter</Text>
                </TouchableOpacity>
              )}
              {i < parts.length - 1 && (
                <TouchableOpacity disabled={busy} onPress={() => move(i, 1)}>
                  <Text className="text-blue-300 p-2">Descendre</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity
                disabled={busy}
                onPress={() =>
                  Alert.alert("Retirer du programme ?", p.title, [
                    { text: "Annuler" },
                    {
                      text: "Retirer",
                      onPress: () =>
                        void run(() => save(parts.filter((_, j) => i !== j))),
                    },
                  ])
                }
              >
                <Text className="text-pink-300 p-2">Retirer</Text>
              </TouchableOpacity>
            </View>
          </View>
        ))}
        <TextInput
          placeholder="Titre"
          value={title}
          onChangeText={name}
          maxLength={150}
          placeholderTextColor="#94a3b8"
          className="bg-slate-900 text-white p-4 mt-4 rounded-xl"
        />
        <TextInput
          placeholder="Texte à projeter"
          value={body}
          onChangeText={content}
          multiline
          placeholderTextColor="#94a3b8"
          className="bg-slate-900 text-white p-4 mt-2 rounded-xl"
        />
        <TouchableOpacity
          disabled={busy || !title.trim() || !body.trim()}
          onPress={() =>
            void run(async () => {
              await save([
                ...parts,
                { title: title.trim(), lyrics: body.trim() },
              ]);
              name("");
              content("");
            })
          }
        >
          <Text className="text-blue-300 font-bold p-4">
            + Ajouter cette annonce
          </Text>
        </TouchableOpacity>
        {!!parts.length && (
          <>
            <Text className="mt-5 text-blue-300 font-bold">AUTRES MÉTHODES</Text>
            <Text className="text-slate-400 my-2">
              Pour une commande directe, utilisez l’onglet Télécommande. Pour le navigateur, entrez l’adresse visible dans
              Bibliothèque → Télécommande sur le PC. Pour conserver les liens
              vers les playbacks, partagez le fichier JSON.
            </Text>
            <TextInput
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="192.168.1.20:11224"
              placeholderTextColor="#94a3b8"
              value={host}
              onChangeText={address}
              className="bg-slate-900 rounded-xl p-4 text-white"
            />
            <TouchableOpacity
              disabled={busy}
              className="rounded-xl bg-blue-600 p-4 mt-3"
              onPress={() => {
                try {
                  send();
                } catch (e) {
                  msg(String(e));
                }
              }}
            >
              <Text className="text-center text-white font-bold">
                Ouvrir dans le navigateur
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              disabled={busy}
              className="rounded-xl bg-slate-800 p-4 mt-3"
              onPress={() => void run(share)}
            >
              <Text className="text-center text-white font-bold">
                Partager l’agenda JSON
              </Text>
            </TouchableOpacity>
          </>
        )}
        <View className="h-24" />
      </ScrollView>
    </SafeAreaView>
  );
}
