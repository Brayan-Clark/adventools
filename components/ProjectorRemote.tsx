import React, { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Alert, AppState, NativeModules, ScrollView, TextInput, TouchableOpacity, View } from "react-native";
import { useIsFocused } from "@react-navigation/native";
import { LinearGradient } from "expo-linear-gradient";
import { ChevronLeft, ChevronRight, MonitorPlay, Radio, Send, Wifi } from "lucide-react-native";
import { AppText as Text } from "@/components/ui/AppText";
import { receiveParts, originFor, programText, sessionCode, type Part } from "@/lib/projector";
import {
  begin,
  finish,
  refresh,
  roles,
  snapshot,
  subscribe,
  type Role,
  type Session,
} from "@/lib/projector-session";
import { setSetting } from "@/lib/user-storage";

const Preacher = React.lazy(() => import("./Preacher"));
type Screen = {
  cue?: string;
  shared?: boolean;
  role: Role;
  title?: string;
  live?: boolean;
  base?: boolean;
  current?: string;
  next?: string;
  agendaIndex?: number;
  slide?: number;
  slides?: number;
  agenda?: string[];
};
const request = (s: Session, path: string, body = ""): Promise<{ status: number; data: string }> =>
  NativeModules.ProjectorRemote.request(s.origin, s.code, s.device, path, body);

export default function ProjectorRemote({
  host,
  address,
  parts,
  solo,
  resetSolo,
  onImport,
  transferring,
}: {
  host: string;
  address: (value: string) => void;
  parts: Part[];
  transferring: boolean;
  solo: boolean;
  onImport: (parts: Part[]) => Promise<void>;
  resetSolo: () => void;
}) {
  const { session, refused } = useSyncExternalStore(subscribe, snapshot);
  const [preaching, preach] = useState(false);
  const [fetching, fetchStatus] = useState(false);
  async function receive() {
    if (!session || fetching) return;
    fetchStatus(true);
    try {
      const r = await request(session, "/sync");
      if (snapshot().session !== session) return;
      if (r.status !== 200) throw Error("Partage expiré. Demandez un nouvel envoi au PC.");
      const rows = receiveParts(JSON.parse(r.data));
      Alert.alert(
        "Copier le programme du PC ?",
        rows.length + " texte(s) · " + rows[0].title + "… Les éléments existants seront conservés.",
        [
          { text: "Annuler", style: "cancel" },
          {
            text: "Ajouter",
            onPress: () => {
              if (snapshot().session === session) void onImport(rows);
            },
          },
        ],
      );
    } catch (e) {
      notify(String(e));
    } finally {
      fetchStatus(false);
    }
  }
  const focused = useIsFocused();
  const [error, report] = useState("");
  const [phone, setPhone] = useState("");
  const [code, enter] = useState("");
  const [screen, update] = useState<Screen>();
  const [notice, notify] = useState("");
  const [busy, wait] = useState(false);
  const [expanded, expand] = useState(false);
  const [pending, markPending] = useState(false);
  const [visible, show] = useState(AppState.currentState === "active");
  const sending = useRef(false);
  function join() {
    try {
      if (!NativeModules.ProjectorRemote)
        throw Error("Installez la version Android complète pour activer la télécommande.");
      begin(originFor(host), sessionCode(code));
      enter("");
      report("");
      notify("");
    } catch (e) {
      report(String(e));
    }
  }
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => show(state === "active"));
    return () => sub.remove();
  }, []);
  useEffect(() => {
    if (!focused || !visible || (session && !error)) return;
    let live = true;
    import("@react-native-community/netinfo")
      .then(({ default: network }) => network.fetch("wifi"))
      .then(({ details }) => {
        if (live)
          setPhone(
            details && "ipAddress" in details && typeof details.ipAddress === "string"
              ? details.ipAddress
              : "",
          );
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [focused, visible, session, error]);
  useEffect(() => {
    update(undefined);
    markPending(false);
    expand(false);
    notify("");
    report("");
    if (!session || !visible || !focused) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      let delay = 1600;
      try {
        const r = await request(session, "/state");
        if (!active || snapshot().session !== session) return;
        if (r.status === 403) {
          finish(session, true);
          return;
        }
        if (r.status === 202) {
          markPending(true);
          update(undefined);
          refresh(session);
        } else {
          if (r.status !== 200) throw Error();
          const data: Screen = JSON.parse(r.data);
          if (
            !["reader", "speaker", "operator"].includes(data.role) ||
            (data.agenda != null &&
              (!Array.isArray(data.agenda) || data.agenda.some((v) => typeof v !== "string")))
          )
            throw Error();
          if (!snapshot().role) void setSetting("projector_host", session.origin).catch(() => {});
          markPending(false);
          update(data);
          refresh(session, data.role);
        }
        report("");
      } catch {
        if (!active || snapshot().session !== session) return;
        refresh(session, undefined, true);
        report(
          session.origin.includes("://100.")
            ? "Activez Tailscale sur les deux appareils et vérifiez le QR VPN. Reconnexion automatique…"
            : "PC inaccessible. Reconnexion automatique… Vérifiez le Wi-Fi, l’adresse du PC et son pare-feu (TCP 11224).",
        );
        delay = 4000;
      }
      if (active && snapshot().session === session) timer = setTimeout(poll, delay);
    };
    void poll();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [session, visible, focused]);

  async function send(action: string) {
    if (
      !session ||
      sending.current ||
      snapshot().session !== session ||
      !screen ||
      error ||
      !focused ||
      !visible ||
      AppState.currentState !== "active"
    )
      return;
    sending.current = true;
    wait(true);
    notify("");
    try {
      const message = action === "message";
      const r = await request(
        session,
        message ? "/message" : "/cmd/" + action,
        message ? JSON.stringify(programText(parts)) : "",
      );
      if (session !== snapshot().session) return;
      if (r.status === 429) throw Error("Attendez deux secondes avant un nouvel envoi.");
      if (r.status !== 200) throw Error("Commande refusée. Vérifiez le rôle accordé sur le PC.");
      if (message) notify("Envoyé. Dans la régie, cliquez sur Ajouter à l’agenda.");
    } catch (e) {
      if (session === snapshot().session) notify(String(e));
    } finally {
      sending.current = false;
      wait(false);
    }
  }
  const sermon = parts.length === 1 && parts[0].title.startsWith("Sermon · ");
  const control = (action: string, title: string, primary = false) => (
    <TouchableOpacity
      key={action}
      disabled={busy || !!error}
      accessibilityRole="button"
      style={{ minHeight: action === "next" || action === "prev" ? 60 : 46, opacity: busy ? 0.65 : 1 }}
      className={`flex-1 rounded-2xl px-2 py-3 items-center justify-center flex-row gap-1 ${primary ? "bg-indigo-600" : "bg-slate-800"}`}
      onPress={() => {
        if (action === "live" || action === "message" || action.startsWith("item-"))
          Alert.alert(
            action === "message" ? "Envoyer à la régie ?" : title + " ?",
            action === "message"
              ? (solo || sermon ? parts[0].title : parts.length + " élément(s) du programme") +
                  "\n" +
                  session?.origin
              : "Cette action modifie la projection.",
            [
              { text: "Annuler", style: "cancel" },
              { text: "Confirmer", onPress: () => void send(action) },
            ],
          );
        else void send(action);
      }}
    >
      {action === "prev" && <ChevronLeft color="white" size={18} />}
      {action === "message" && <Send color="white" size={16} />}
      <Text className="text-white text-sm font-bold text-center shrink">{title}</Text>
      {action === "next" && <ChevronRight color="white" size={18} />}
    </TouchableOpacity>
  );
  const agenda = screen?.agenda || [];
  const index = screen?.agendaIndex;
  const adjacent =
    typeof index === "number" && Number.isInteger(index) && index >= -1 && index < agenda.length
      ? index
      : undefined;
  const total = Number(screen?.slides || 0);
  const page = Number(screen?.slide || 0) + 1;
  const canControl = !!screen && !error && screen.role !== "reader";
  const transferPanel = canControl && !!parts.length && (
    <View className="p-3 gap-2 rounded-2xl bg-slate-900 border border-slate-800">
      <Text numberOfLines={2} className="text-sm text-indigo-200">
        {parts.length === 1 ? parts[0].title : "Mon programme · " + parts.length + " éléments"}
      </Text>
      <View className="flex-row">
        {control(
          "message",
          sermon ? "Envoyer ce sermon" : solo ? "Envoyer cet élément" : "Envoyer mon programme",
          true,
        )}
      </View>
      {solo && (
        <TouchableOpacity onPress={resetSolo} className="py-2">
          <Text className="text-center text-slate-300 text-sm">Revenir au programme entier</Text>
        </TouchableOpacity>
      )}
    </View>
  );
  return (
    <View className="flex-1">
      <ScrollView
        className="flex-1 px-5"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingVertical: 16, gap: 12 }}
      >
        {transferring &&
          !!parts.length &&
          (canControl
            ? transferPanel
            : !screen && (
                <View className="rounded-2xl bg-indigo-950 p-4">
                  <Text className="text-indigo-200 text-xs font-bold">TRANSFERT À CONFIRMER</Text>
                  <Text className="text-white font-bold text-sm mt-1" numberOfLines={2}>
                    {parts.length === 1 ? parts[0].title : parts.length + " éléments du programme"}
                  </Text>
                </View>
              ))}
        {transferring && !!notice && (
          <Text accessibilityLiveRegion="polite" className="text-teal-200 text-sm">
            {notice}
          </Text>
        )}
        {!session ? (
          <>
            <View className="flex-row gap-2 items-center">
              <Wifi size={19} color="#99f6e4" />
              <Text className="text-white font-bold text-lg">Rejoindre la régie</Text>
            </View>
            <Text className="text-slate-300 text-sm">
              Sur le même Wi-Fi ou via Tailscale, activez Bibliothèque → Télécommande sur le PC. Scannez le QR
              Adventools ou entrez son adresse.
            </Text>
            {refused && (
              <Text className="text-amber-200 text-sm">
                Accès refusé ou séance terminée. Vérifiez le nouveau code sur le PC.
              </Text>
            )}
            <Text className="text-indigo-200 text-sm font-bold">Adresse du PC</Text>
            <TextInput
              accessibilityLabel="Adresse du PC"
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="192.168.1.20:11224"
              placeholderTextColor="#94a3b8"
              value={host}
              onChangeText={address}
              className="bg-slate-900 rounded-2xl p-4 text-white"
            />
            <Text className="text-indigo-200 text-sm font-bold">Code de session</Text>
            <TextInput
              accessibilityLabel="Code de session"
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="ruth-eden-007"
              placeholderTextColor="#94a3b8"
              value={code}
              onChangeText={enter}
              maxLength={40}
              onSubmitEditing={join}
              className="bg-slate-900 rounded-2xl p-4 text-white"
            />
            <TouchableOpacity
              onPress={join}
              className="bg-indigo-600 p-4 rounded-2xl flex-row justify-center items-center gap-2"
            >
              <MonitorPlay color="white" size={20} />
              <Text className="text-white font-bold">Demander l’accès</Text>
            </TouchableOpacity>
            {!host.trim().startsWith("https://") && (
              <Text className="text-xs text-amber-200">
                HTTP · Utilisez un Wi-Fi de confiance ou le VPN Tailscale.
              </Text>
            )}
          </>
        ) : !screen ? (
          <View className="bg-slate-900 rounded-2xl p-5 gap-3">
            <Text className="text-indigo-200 font-bold">
              {error ? "Reconnexion" : pending ? "Validation sur le PC" : "Vérification de la séance…"}
            </Text>
            <Text selectable className="text-slate-300 text-sm">
              {session.origin}
            </Text>
            {pending && !error && (
              <>
                <Text className="text-3xl font-bold text-white tracking-widest">
                  {session.device.slice(0, 8)}
                </Text>
                <Text className="text-slate-200 text-sm">
                  Comparez cet identifiant avec celui du PC et choisissez votre rôle à l’étape 3.
                </Text>
              </>
            )}
          </View>
        ) : (
          <>
            <LinearGradient
              colors={["#312e66", "#17213b"]}
              style={{ padding: 18, borderRadius: 22, gap: 10 }}
            >
              <View className="flex-row gap-2 items-center">
                <Radio size={16} color="#99f6e4" />
                <Text className="text-teal-200 text-xs font-bold flex-1">
                  {error ? "HORS LIGNE" : screen.live ? "EN DIRECT" : "APERÇU DU PC"}
                </Text>
                {total > 0 && !screen.base && (
                  <Text className="text-indigo-100 text-sm font-bold">
                    {page} / {total}
                  </Text>
                )}
              </View>
              <Text numberOfLines={2} className="text-indigo-200 text-sm">
                {String(screen.title || "Accueil")}
              </Text>
              <Text className="text-white text-xl font-bold">
                {String(screen.current || (screen.base ? "Accueil" : "Écran de projection"))}
              </Text>
              {total > 0 && !screen.base && (
                <View className="h-1 bg-slate-700 rounded-full overflow-hidden">
                  <View
                    className="bg-teal-300 h-1"
                    style={{ width: `${Math.min(100, (page / total) * 100)}%` }}
                  />
                </View>
              )}
              {!!screen.next && (
                <View className="border-t border-indigo-400/30 pt-3">
                  <Text className="text-indigo-200 text-xs font-bold mb-1">À SUIVRE</Text>
                  <Text className="text-slate-200 text-sm" numberOfLines={3}>
                    {String(screen.next)}
                  </Text>
                </View>
              )}
            </LinearGradient>
            {!error && typeof screen.cue === "string" && !!screen.cue && (
              <Text className="p-3 rounded-xl bg-amber-950 text-amber-200 font-bold">
                Régie · {screen.cue.slice(0, 160)}
              </Text>
            )}
            {screen.shared === true && canControl && (
              <TouchableOpacity disabled={fetching} onPress={receive} className="p-3 rounded-xl bg-teal-900">
                <Text className="text-teal-100 font-bold">
                  {fetching ? "Réception…" : "Recevoir le programme du PC"}
                </Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity className="p-3 rounded-xl bg-indigo-950" onPress={() => preach(!preaching)}>
              <Text className="text-indigo-100 font-bold">
                {preaching ? "Fermer le mode prédicateur" : "Mode prédicateur · Notes et minuterie"}
              </Text>
            </TouchableOpacity>
            {preaching && visible && focused && (
              <React.Suspense fallback={<Text className="text-white">Ouverture…</Text>}>
                <Preacher current={String(screen.current || "")} />
              </React.Suspense>
            )}
          </>
        )}
        {!!error && (
          <Text accessibilityLiveRegion="polite" className="text-amber-300 text-sm">
            {error}
          </Text>
        )}
        {!!phone && (!session || !!error) && (
          <Text selectable className="text-slate-400 text-sm">
            IP du téléphone · {phone}
          </Text>
        )}
        {screen?.role === "reader" && (
          <Text className="text-slate-300 text-sm">
            {roles.reader} · Pour envoyer un programme, demandez le rôle Prédicateur ou Opérateur.
          </Text>
        )}
        {!transferring && !!notice && (
          <Text accessibilityLiveRegion="polite" className="text-teal-200 text-sm">
            {notice}
          </Text>
        )}
        {screen && !error && (
          <>
            {screen.role === "operator" && (
              <>
                <View className="flex-row gap-2">
                  {control("base", "Accueil")}
                  {control("hide", "Texte")}
                  {control("black", "Écran noir")}
                </View>
                <View className="flex-row gap-2">
                  {control("normal", "Rétablir")}
                  {control("live", screen.live ? "Arrêter le direct" : "Lancer le direct")}
                </View>
              </>
            )}
            {!transferring && transferPanel}
            {!!agenda.length && (
              <>
                <TouchableOpacity onPress={() => expand(!expanded)} className="flex-row items-center py-3">
                  <Text className="flex-1 text-white font-bold">Agenda du PC · {agenda.length}</Text>
                  <Text className="text-indigo-300 text-sm">{expanded ? "Réduire ▴" : "Voir tout ▾"}</Text>
                </TouchableOpacity>
                {expanded
                  ? agenda.map((title, i) => (
                      <View key={i} className="flex-row items-center gap-2">
                        <Text
                          className={i === adjacent ? "text-teal-200 font-bold" : "text-slate-400 text-sm"}
                        >
                          {i === adjacent ? "▶" : i + 1}
                        </Text>
                        {screen.role === "operator" ? (
                          control("item-" + i, title, i === adjacent)
                        ) : (
                          <Text className="text-white flex-1 text-sm">{title}</Text>
                        )}
                      </View>
                    ))
                  : screen.role === "operator" &&
                    adjacent !== undefined && (
                      <>
                        {adjacent > 0 && (
                          <View className="flex-row">
                            {control("item-" + (adjacent - 1), "← " + agenda[adjacent - 1])}
                          </View>
                        )}
                        {adjacent + 1 < agenda.length && (
                          <View className="flex-row">
                            {control(
                              "item-" + (adjacent + 1),
                              (adjacent < 0 ? "Commencer · " : "Suite · ") + agenda[adjacent + 1],
                            )}
                          </View>
                        )}
                      </>
                    )}
              </>
            )}
          </>
        )}
      </ScrollView>
      {canControl && (
        <View className="px-4 pb-3 pt-2 bg-slate-950 border-t border-slate-800">
          <Text className="text-xs text-slate-400 text-center mb-2">
            {!screen.base && total > 0 && page === total
              ? "Dernière diapo · Suivant revient à l’accueil"
              : "DIAPOSITIVES"}
          </Text>
          <View className="flex-row gap-2">
            {control("prev", "Précédent")}
            {control("next", "Suivant", true)}
          </View>
        </View>
      )}
    </View>
  );
}
