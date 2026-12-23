import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Alert, Image, Linking, ScrollView, TextInput, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, useLocalSearchParams, useFocusEffect } from "expo-router";
import { AppText as Text } from "@/components/ui/AppText";
import { getSetting, setSetting } from "@/lib/user-storage";
import { mergeParts, receiveParts, handoff, originFor, takeDraft, type Part } from "@/lib/projector";

import {
  ChevronLeft,
  Ellipsis,
  ListOrdered,
  MonitorPlay,
  Send,
  Plus,
  ArrowUp,
  ArrowDown,
  Trash2,
  FileText,
  Music,
  BookOpen,
} from "lucide-react-native";
import { snapshot, subscribe, finish, roles, type Session } from "@/lib/projector-session";

const Remote = React.lazy(() => import("@/components/ProjectorRemote"));
const KEY = "projector_parts";
export default function Projector() {
  const router = useRouter();
  const { pc } = useLocalSearchParams<{ pc?: string }>();
  const { session, role, offline } = useSyncExternalStore(subscribe, snapshot);
  const [transferring, prepareTransfer] = useState(false);
  const [solo, selectSolo] = useState<Part | null>(null);
  const [remote, toggle] = useState(false);
  const [revision, revise] = useState(-1);
  const [editing, edit] = useState(false);
  const [more, showMore] = useState(false);
  const [expanded, expand] = useState(-1);
  const scroll = useRef<ScrollView>(null);
  const [parts, set] = useState<Part[]>([]),
    [host, address] = useState(""),
    [title, name] = useState(""),
    [body, content] = useState("");
  const [busy, wait] = useState(true),
    [notice, msg] = useState("");
  function disconnect(active: Session) {
    Alert.alert(
      "Déconnecter ce téléphone ?",
      "Pour revenir, il faudra demander un nouvel accès au PC. Le programme restera sur ce téléphone.",
      [
        { text: "Annuler", style: "cancel" },
        { text: "Déconnecter", style: "destructive", onPress: () => finish(active) },
      ],
    );
  }
  function sessionMenu() {
    if (!session) {
      toggle(true);
      return;
    }
    Alert.alert(
      "Séance MyProjector",
      [
        session.origin,
        role ? roles[role] : offline ? "Hors ligne" : "En attente",
        "Identifiant · " + session.device.slice(0, 8),
      ].join("\n"),
      [
        { text: "Fermer", style: "cancel" },
        { text: "Déconnecter", style: "destructive", onPress: () => disconnect(session) },
      ],
    );
  }
  useEffect(() => {
    if (typeof pc !== "string") return;
    try {
      const url = originFor(pc);
      const active = snapshot().session;
      if (active && active.origin !== url) {
        Alert.alert(
          "Changer de régie ?",
          "Vous êtes déjà relié à " +
            active.origin +
            ". Quitter cette séance et saisir un nouveau code pour " +
            url +
            " ?",
          [
            { text: "Rester", style: "cancel" },
            {
              text: "Changer",
              onPress: () => {
                if (snapshot().session === active) {
                  finish(active);
                  address(url);
                  toggle(true);
                }
              },
            },
          ],
        );
      } else {
        address(url);
        toggle(true);
      }
    } catch {
      Alert.alert("Adresse du QR invalide", "Recopiez l’adresse affichée sur le PC.");
    }
  }, [pc]);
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
    if (JSON.stringify(next).length > 900000) throw Error("Programme trop volumineux. Retirez une photo.");
    await setSetting(KEY, next);
    if (revision >= 0) {
      revise(-1);
      edit(false);
      name("");
      content("");
    }
    selectSolo(null);
    expand(-1);
    set(next);
  }
  async function importRows(rows: Part[]) {
    await run(async () => {
      const previous = await getSetting<Part[]>(KEY, []);
      const next = mergeParts(previous, rows);
      await save(next);
      msg(next.length - previous.length + " ajout(s) · Les doublons ont été ignorés.");
    });
    toggle(false);
    prepareTransfer(false);
  }
  async function readFile() {
    const picker = await import("expo-document-picker");
    const files = await import("expo-file-system/legacy");
    const result = await picker.getDocumentAsync({ type: "application/json" });
    if (result.canceled) return;
    const file = result.assets[0];
    const info = await files.getInfoAsync(file.uri);
    if (!info.exists || info.size > 1200000) throw Error("Fichier absent ou trop volumineux.");
    const doc = JSON.parse(await files.readAsStringAsync(file.uri));
    if (doc?.kind !== "myprojector.service" || doc.version !== 1)
      throw Error("Fichier de programme incompatible.");
    const rows = receiveParts(doc.items, true);
    Alert.alert("Importer le programme ?", rows.length + " élément(s) · " + rows[0].title, [
      { text: "Annuler", style: "cancel" },
      { text: "Ajouter", onPress: () => void importRows(rows) },
    ]);
  }
  async function photo() {
    const picker = await import("expo-image-picker");
    const result = await picker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      base64: true,
      quality: 0.4,
      allowsEditing: true,
      aspect: [16, 9],
    });
    if (result.canceled) return;
    const asset = result.assets[0];
    if (
      !asset.base64?.startsWith("/9j/") ||
      asset.base64.length > 300000 ||
      asset.width * asset.height > 12000000
    )
      throw Error("Choisissez une photo JPEG plus petite ou recadrez-la davantage.");
    await save([
      ...parts,
      {
        title: "Photo " + (parts.length + 1),
        lyrics: "Image · transfert par fichier",
        image: "data:image/jpeg;base64," + asset.base64,
      },
    ]);
    msg("Photo ajoutée. Partagez le fichier agenda pour la transférer.");
  }
  // Les notes, le recueil et la Bible peuvent ouvrir une autre instance de
  // cette page. Relire le programme à chaque retour évite une liste périmée.
  useFocusEffect(
    useCallback(() => {
      let active = true;
      void run(async () => {
        const [previous, saved] = await Promise.all([
          getSetting<Part[]>(KEY, []),
          getSetting<string>("projector_host", ""),
        ]);
        if (!active) return;
        const current = takeDraft();
        address((value) => snapshot().session?.origin || value || saved);
        set(previous);
        if (current) {
          prepareTransfer(false);
          await save([...previous, current]);
          toggle(false);
          msg("Ajouté · " + current.title);
        }
      });
      return () => {
        active = false;
      };
    }, []),
  );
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
  function transfer(part: Part | null) {
    selectSolo(part);
    prepareTransfer(true);
    toggle(true);
  }
  const status = !session ? "Connecter" : offline ? "Hors ligne" : role ? roles[role] : "En attente";
  return (
    <SafeAreaView className="flex-1 bg-slate-950">
      <View className="flex-row items-center px-4 pt-2 pb-3 gap-2">
        <TouchableOpacity accessibilityLabel="Retour" onPress={() => router.back()} className="py-3 pr-2">
          <ChevronLeft size={24} color="#e2e8f0" />
        </TouchableOpacity>
        <View className="flex-1">
          <Text className="text-lg font-bold text-white">MyProjector</Text>
          {session && (
            <Text numberOfLines={1} className="text-slate-400 text-xs">
              {session.origin.split("//")[1]}
            </Text>
          )}
        </View>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={session ? "Gérer la séance" : "Connecter au PC"}
          onPress={sessionMenu}
          className="flex-row items-center px-3 py-3 rounded-2xl gap-2 bg-slate-900"
        >
          <View
            className={`w-2 h-2 rounded-full ${role ? "bg-teal-300" : session ? "bg-amber-300" : "bg-slate-500"}`}
          />
          <Text className="text-slate-200 font-bold text-xs">{status}</Text>
          {session && <Ellipsis size={18} color="#cbd5e1" />}
        </TouchableOpacity>
      </View>
      <View className="mx-4 p-1 bg-slate-900 rounded-2xl flex-row">
        {["Programme", "Projection"].map((name, i) => {
          const Icon = i ? MonitorPlay : ListOrdered;
          const active = remote === !!i;
          return (
            <TouchableOpacity
              key={name}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              onPress={() => {
                if (!i) {
                  prepareTransfer(false);
                  selectSolo(null);
                }
                toggle(!!i);
              }}
              className={`flex-1 flex-row justify-center items-center gap-2 px-1 py-3 rounded-xl ${active ? "bg-indigo-600" : ""}`}
            >
              <Icon size={17} color={active ? "white" : "#94a3b8"} />
              <Text className={`text-sm font-bold ${active ? "text-white" : "text-slate-400"}`}>{name}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
      {remote ? (
        <React.Suspense fallback={<Text className="text-white p-5">Ouverture…</Text>}>
          <Remote
            onImport={importRows}
            transferring={transferring}
            host={host}
            address={address}
            parts={solo ? [solo] : parts}
            solo={!!solo}
            resetSolo={() => selectSolo(null)}
          />
        </React.Suspense>
      ) : (
        <>
          <ScrollView
            ref={scroll}
            className="flex-1 px-4"
            contentContainerStyle={{ paddingBottom: 30 }}
            keyboardShouldPersistTaps="handled"
          >
            <View className="flex-row items-center justify-between my-4">
              <View className="flex-1">
                <Text className="text-white text-lg font-bold">Mon programme</Text>
                <Text className="text-slate-400 text-xs">{parts.length} élément(s) · Sur ce téléphone</Text>
              </View>
              <TouchableOpacity
                onPress={() => {
                  (() => {
                    if (editing) {
                      revise(-1);
                      name("");
                      content("");
                    }
                    edit(!editing);
                  })();
                  scroll.current?.scrollTo({ y: 0 });
                }}
                className="bg-indigo-950 px-3 py-3 rounded-xl flex-row gap-1 items-center"
              >
                {!editing && <Plus color="#c7d2fe" size={16} />}
                <Text className="text-indigo-200 font-bold text-sm">{editing ? "Fermer" : "Annonce"}</Text>
              </TouchableOpacity>
            </View>
            <View className="flex-row gap-3 mb-3">
              <TouchableOpacity
                disabled={busy}
                onPress={() => void run(photo)}
                className="p-3 bg-slate-800 rounded-xl"
              >
                <Text className="text-teal-200">+ Photo</Text>
              </TouchableOpacity>
              <TouchableOpacity
                disabled={busy}
                onPress={() => void run(readFile)}
                className="p-3 bg-slate-800 rounded-xl"
              >
                <Text className="text-indigo-200">Importer un programme</Text>
              </TouchableOpacity>
            </View>
            {!!notice && (
              <Text accessibilityLiveRegion="polite" className="text-teal-200 mb-3 text-sm">
                {notice}
              </Text>
            )}
            {editing && (
              <View className="bg-slate-900 p-3 mb-4 gap-2 rounded-2xl">
                <TextInput
                  placeholder="Titre"
                  accessibilityLabel="Titre"
                  value={title}
                  onChangeText={name}
                  maxLength={150}
                  placeholderTextColor="#94a3b8"
                  className="bg-slate-950 text-white rounded-xl p-3"
                />
                <Text className="text-indigo-200 text-xs">
                  Une ligne vide sépare les diapositives. Le texte est public.
                </Text>
                <View className="flex-row gap-3">
                  {["Verset", "Citation"].map((label) => (
                    <TouchableOpacity
                      key={label}
                      className="rounded-lg bg-slate-800 p-2"
                      onPress={() =>
                        content(
                          body.trimEnd() +
                            (body.trim() ? "\n\n" : "") +
                            (label === "Verset" ? "Jean 3:16\n" : "« … »\n— "),
                        )
                      }
                    >
                      <Text className="text-teal-200">+ {label}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <TextInput
                  placeholder="Texte à projeter"
                  accessibilityLabel="Texte à projeter"
                  value={body}
                  onChangeText={content}
                  multiline
                  placeholderTextColor="#94a3b8"
                  className="bg-slate-950 text-white rounded-xl p-3 min-h-[90px]"
                />
                <TouchableOpacity
                  disabled={busy || !title.trim() || !body.trim()}
                  onPress={() =>
                    void run(async () => {
                      const row = { title: title.trim(), lyrics: body.trim() };
                      await save(
                        revision < 0 ? [...parts, row] : parts.map((p, i) => (i === revision ? row : p)),
                      );
                      revise(-1);
                      name("");
                      content("");
                      edit(false);
                      msg(
                        revision < 0 ? "Annonce ajoutée en fin de programme." : "Modifications enregistrées.",
                      );
                    })
                  }
                  className="p-3 bg-indigo-600 rounded-xl"
                >
                  <Text className="text-white text-sm font-bold text-center">
                    {revision < 0 ? "Ajouter cette annonce" : "Enregistrer les modifications"}
                  </Text>
                </TouchableOpacity>
              </View>
            )}
            {!parts.length && !busy && (
              <View className="p-5 rounded-2xl border border-indigo-900 bg-indigo-950 mb-3">
                <Text className="text-white font-bold text-lg">Préparez votre première projection</Text>
                <Text className="text-indigo-100 text-sm mt-2">
                  Ouvrez une note puis ⋯ → MyProjector. Vous pouvez aussi ajouter un chant, un verset ou une
                  annonce.
                </Text>
              </View>
            )}
            {parts.map((p, i) => {
              const sermon = p.title.startsWith("Sermon · ");
              const Icon = sermon ? BookOpen : p.number || p.playback ? Music : FileText;
              const active = expanded === i;
              return (
                <View
                  key={i}
                  className={`mb-3 rounded-2xl border bg-slate-900 ${active ? "border-indigo-400" : "border-slate-800"}`}
                >
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityState={{ expanded: active }}
                    onPress={() => expand(active ? -1 : i)}
                    className="p-4 flex-row items-start gap-3"
                  >
                    <View className="items-center gap-2">
                      <View className="rounded-xl w-9 h-9 bg-indigo-950 items-center justify-center">
                        <Icon size={19} color="#a5b4fc" />
                      </View>
                      <Text className="text-slate-400 font-bold text-xs">
                        {String(i + 1).padStart(2, "0")}
                      </Text>
                    </View>
                    <View className="flex-1">
                      <Text className="font-bold text-white" numberOfLines={active ? undefined : 2}>
                        {p.title}
                      </Text>
                      <Text numberOfLines={active ? undefined : 2} className="text-slate-400 mt-1 text-sm">
                        {p.lyrics}
                      </Text>
                      {sermon && (
                        <Text className="text-teal-200 text-xs mt-2">
                          {p.lyrics.split(/\n\s*\n/).length} diapositives
                        </Text>
                      )}
                    </View>
                    <Ellipsis size={18} color="#94a3b8" />
                  </TouchableOpacity>
                  {active && p.image && (
                    <Image source={{ uri: p.image }} style={{ height: 150 }} resizeMode="contain" />
                  )}
                  {active && !p.image && !p.number && !p.playback && (
                    <TouchableOpacity
                      disabled={busy}
                      className="p-3"
                      onPress={() => {
                        revise(i);
                        edit(true);
                        name(p.title);
                        content(p.lyrics);
                        scroll.current?.scrollTo({ y: 0 });
                      }}
                    >
                      <Text className="text-indigo-200">Modifier le texte</Text>
                    </TouchableOpacity>
                  )}
                  {!p.image && (active || sermon) && (
                    <TouchableOpacity
                      disabled={busy}
                      onPress={() => transfer(p)}
                      className="border-t border-slate-800 px-4 py-3 flex-row items-center gap-2"
                    >
                      <Send color="#99f6e4" size={15} />
                      <Text className="text-teal-200 text-sm font-bold">
                        {sermon ? "Envoyer ce sermon seul" : "Envoyer cet élément seul"}
                      </Text>
                    </TouchableOpacity>
                  )}
                  {active && (
                    <View className="flex-row items-center gap-3 border-t border-slate-800 px-3">
                      {i > 0 && (
                        <TouchableOpacity
                          accessibilityLabel="Monter"
                          className="p-3"
                          disabled={busy}
                          onPress={() => move(i, -1)}
                        >
                          <ArrowUp size={20} color="#c7d2fe" />
                        </TouchableOpacity>
                      )}
                      {i + 1 < parts.length && (
                        <TouchableOpacity
                          accessibilityLabel="Descendre"
                          className="p-3"
                          disabled={busy}
                          onPress={() => move(i, 1)}
                        >
                          <ArrowDown size={20} color="#c7d2fe" />
                        </TouchableOpacity>
                      )}
                      <TouchableOpacity
                        disabled={busy}
                        className="ml-auto flex-row items-center gap-2 py-3"
                        onPress={() =>
                          Alert.alert("Retirer du programme ?", p.title, [
                            { text: "Annuler", style: "cancel" },
                            {
                              text: "Retirer",
                              style: "destructive",
                              onPress: () => void run(() => save(parts.filter((_, j) => i !== j))),
                            },
                          ])
                        }
                      >
                        <Trash2 size={16} color="#fda4af" />
                        <Text className="text-rose-300 text-sm">Retirer</Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </View>
              );
            })}
            <TouchableOpacity
              className="flex-row gap-2 py-3 justify-center items-center"
              onPress={() => router.push("/(tabs)/notes")}
            >
              <BookOpen color="#c7d2fe" size={18} />
              <Text className="text-sm font-bold text-indigo-200">Ouvrir mes notes</Text>
            </TouchableOpacity>
            {!!parts.length && (
              <>
                <TouchableOpacity onPress={() => showMore(!more)} className="py-3">
                  <Text className="text-slate-300 text-center text-sm">
                    Fichier et navigateur {more ? "▴" : "▾"}
                  </Text>
                </TouchableOpacity>
                {more && (
                  <View className="gap-3 mt-2">
                    <TouchableOpacity
                      disabled={busy}
                      className="rounded-xl bg-slate-800 p-4"
                      onPress={() => void run(share)}
                    >
                      <Text className="text-center text-white font-bold text-sm">Partager l’agenda JSON</Text>
                    </TouchableOpacity>
                    <Text className="text-slate-400 text-sm">
                      Le fichier conserve les références des playbacks. Le navigateur demande sa propre
                      autorisation.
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
                      className="rounded-xl bg-slate-800 p-4"
                      onPress={() => {
                        try {
                          send();
                        } catch (e) {
                          Alert.alert("MyProjector", String(e));
                        }
                      }}
                    >
                      <Text className="text-center text-white font-bold text-sm">
                        Ouvrir dans le navigateur
                      </Text>
                    </TouchableOpacity>
                  </View>
                )}
              </>
            )}
          </ScrollView>
          {!!parts.length && (
            <View className="px-4 py-3 border-t border-slate-800">
              <TouchableOpacity
                disabled={busy}
                onPress={() => transfer(null)}
                className="flex-row gap-2 justify-center items-center rounded-2xl bg-indigo-600 p-4"
              >
                <Send size={17} color="white" />
                <Text className="text-white text-sm font-bold">
                  Transférer au PC · {parts.length} élément(s)
                </Text>
              </TouchableOpacity>
            </View>
          )}
        </>
      )}
    </SafeAreaView>
  );
}
