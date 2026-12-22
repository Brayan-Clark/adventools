import React, { useEffect, useRef, useState } from "react";
import { Alert, AppState, NativeModules, TextInput, TouchableOpacity, View } from "react-native";
import { useIsFocused } from "@react-navigation/native";
import { LinearGradient } from "expo-linear-gradient";
import { ChevronLeft, ChevronRight, MonitorPlay, Radio, Wifi } from "lucide-react-native";
import { AppText as Text } from "@/components/ui/AppText";
import { originFor, programText, sessionCode, type Part } from "@/lib/projector";
import { setSetting } from "@/lib/user-storage";

type Session = { origin: string; device: string; code: string };
type Screen = {
  role: "reader" | "speaker" | "operator";
  title?: string; live?: boolean; base?: boolean; current?: string; next?: string;
  agendaIndex?: number; slide?: number; slides?: number; agenda?: string[];
};
const roles = { reader: "Lecture seule", speaker: "Prédicateur", operator: "Opérateur" };
const request = (s: Session, path: string, body = ""): Promise<{status:number; data:string}> =>
  NativeModules.ProjectorRemote.request(s.origin, s.code, s.device, path, body);

export default function ProjectorRemote({active: selected, host, address, parts}: {
  active: boolean;
  host: string; address: (value: string) => void; parts: Part[];
}) {
  const focused = useIsFocused();
  const [error, report] = useState("");
  const [phone, setPhone] = useState("");
  useEffect(() => {
    if (!selected || !focused) return;
    let live = true;
    import("@react-native-community/netinfo").then(({ default: network }) => network.fetch("wifi"))
      .then(net => {
        if (live) setPhone(net.details && "ipAddress" in net.details && typeof net.details.ipAddress === "string" ? net.details.ipAddress : "");
      }).catch(() => {});
    return () => { live = false; };
  }, [selected, focused, error]);
  const [code, enter] = useState("");
  const [session, connect] = useState<Session>();
  const [screen, update] = useState<Screen>();
  const [notice, notify] = useState("");
  const [busy, wait] = useState(false);
  const [expanded, expand] = useState(false);
  const [visible, show] = useState(AppState.currentState === "active");
  const current = useRef<Session | undefined>(undefined);
  const sending = useRef(false);
  function leave() {
    current.current = undefined;
    connect(undefined); update(undefined); enter(""); report(""); notify(""); expand(false);
  }
  function join() {
    try {
      if (!NativeModules.ProjectorRemote) throw Error("Installez la version Android complète pour activer la télécommande.");
      const origin = originFor(host);
      const device = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2,"0")).join("");
      const s = {origin, device, code:sessionCode(code)};
      report(""); notify(""); current.current = s; connect(s);

    } catch (e) {report(String(e));}
  }
  useEffect(() => {
    const sub = AppState.addEventListener("change", state => show(state === "active"));
    return () => { sub.remove(); current.current = undefined; };
  }, []);
  useEffect(() => {
    if (!session || !visible || !selected || !focused) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    let remembered = false;
    const poll = async () => {
      let delay = 1600;
      try {
        const r = await request(session, "/state");
        if (!active || current.current !== session) return;
        if (r.status === 403) {
          leave(); report("Accès refusé. Vérifiez le code sur le PC et l’autorisation du téléphone."); return;
        }
        if (r.status === 202) update(undefined);
        else {
          if (r.status !== 200) throw Error();
          const data: Screen = JSON.parse(r.data);
          if (!["reader","speaker","operator"].includes(data.role)
              || (data.agenda != null && (!Array.isArray(data.agenda) || data.agenda.some(v => typeof v !== "string")))) throw Error();
          update(data);
        }
        if (!remembered) {
          remembered = true;
          void setSetting("projector_host", session.origin).catch(() => {});
        }
        report("");
      } catch {
        if (!active || current.current !== session) return;
        report("PC inaccessible. Comparez son adresse avec celle affichée dans MyProjector. Sur Linux, vérifiez le pare-feu du PC pour ce téléphone (TCP 11224). Nouvelle tentative automatique.");
        delay = 4000;
      }
      if (active && current.current === session) timer = setTimeout(poll, delay);
    };
    void poll();
    return () => { active = false; clearTimeout(timer); };
  }, [session, visible, selected, focused]);

  async function send(action: string) {
    if (!session || sending.current || current.current !== session || !screen || error) return;
    sending.current = true; wait(true); notify("");
    try {
      const message = action === "message";
      const r = await request(session, message ? "/message" : "/cmd/" + action,
        message ? JSON.stringify(programText(parts)) : "");
      if (session !== current.current) return;
      if (r.status !== 200) throw Error("Commande refusée. Vérifiez le rôle accordé sur le PC.");
      if (message) notify("Envoyé. Sur le PC, cliquez sur Retour à la régie puis Ajouter à l’agenda.");
    } catch (e) { if (session === current.current) notify(String(e)); }
    finally { sending.current = false; wait(false); }
  }
  const control = (action: string, title: string, primary = false) =>
    <TouchableOpacity key={action} disabled={busy || !!error} accessibilityRole="button"
      className={`flex-1 rounded-2xl p-4 items-center justify-center flex-row gap-1 ${primary ? "bg-indigo-500" : "bg-slate-800"}`}
      onPress={() => {
        if (action === "live" || action === "message" || action.startsWith("item-"))
          Alert.alert(action === "message" ? "Envoyer les textes à la régie ?" : title + " ?",
            action === "message" ? (sermon ? parts[0].title + " sera transmis au PC." : "Les textes du programme seront transmis au PC.") : "Cette action modifie la projection.",
            [{ text:"Annuler", style:"cancel" }, { text:"Confirmer", onPress:() => void send(action) }]);
        else void send(action);
      }}>
      {action === "prev" && <ChevronLeft color="white" size={18}/>}
      <Text className="text-white font-bold text-center shrink">{title}</Text>
      {action === "next" && <ChevronRight color="white" size={18}/>}
    </TouchableOpacity>;
  const sermon = parts.length === 1 && parts[0].title.startsWith("Sermon · ");
  const index = screen?.agendaIndex;
  const adjacent = typeof index === "number" && Number.isInteger(index) ? index : undefined;
  return <View className="gap-3 mt-5 mb-8">
    {!!phone && (!screen || !!error) && <Text selectable className="text-teal-200">Adresse Wi-Fi de ce téléphone · {phone}</Text>}
    {!session ? <>
      <View className="flex-row items-center gap-2"><Wifi size={20} color="#a5b4fc"/><Text className="font-bold text-indigo-200">CONNEXION À LA RÉGIE</Text></View>
      <Text className="text-slate-300">1. Rejoignez le même Wi-Fi que le PC. Aucun partage supplémentaire n’est nécessaire. Sur le PC, activez Bibliothèque → Télécommande.</Text>
      <Text className="text-slate-300">2. Adresse actuelle du PC · vérifiez-la à chaque séance</Text>
      <TextInput autoCapitalize="none" autoCorrect={false} placeholder="192.168.1.20:11224" placeholderTextColor="#94a3b8"
        value={host} onChangeText={address} className="bg-slate-900 rounded-2xl p-4 text-white"/>
      <Text className="text-slate-300">3. Code de session affiché sur le PC</Text>
      <TextInput autoCapitalize="none" autoCorrect={false} placeholder="ruth-eden-007" placeholderTextColor="#94a3b8"
        value={code} onChangeText={enter} maxLength={40} onSubmitEditing={join} className="bg-slate-900 rounded-2xl p-4 text-white"/>
      {!host.trim().startsWith("https://") && <Text className="text-xs text-amber-200">HTTP sans chiffrement · utilisez un Wi-Fi privé de confiance.</Text>}
      <TouchableOpacity onPress={join} className="bg-indigo-500 p-4 rounded-2xl flex-row justify-center items-center gap-2">
        <MonitorPlay color="white" size={20}/><Text className="text-white font-bold">Demander l’accès</Text>
      </TouchableOpacity>
    </> : <>
      <LinearGradient colors={["#373573","#17203b"]} style={{padding:20,borderRadius:22,gap:12}}>
        <View className="flex-row gap-2 items-center"><Radio size={18} color="#99f6e4"/>
          <Text className="text-teal-200 text-xs font-bold">{error ? "HORS LIGNE" : !screen ? "DEMANDE D’ACCÈS" : screen.live ? "EN DIRECT" : "PROJECTION COUPÉE"}</Text>
        </View>
        {screen ? <>
          <Text className="text-indigo-200">{roles[screen.role]} · {String(screen.title || "Accueil")}</Text>
          <Text className="text-white text-2xl font-bold">{String(screen.current || (screen.base ? "Accueil" : "Écran de projection"))}</Text>
          {!!screen.slides && !screen.base && <Text className="text-sm text-indigo-200">Diapo {Number(screen.slide || 0)+1} / {Number(screen.slides)}</Text>}
          {!!screen.next && <Text className="text-slate-300" numberOfLines={4}>Ensuite · {String(screen.next)}</Text>}
        </> : <>
          <Text className="text-3xl font-bold text-white tracking-widest">{session.device.slice(0,8)}</Text>
          <Text className="text-slate-200">Comparez cet identifiant sur le PC et choisissez le rôle du téléphone à l’étape 3.</Text>
        </>}
      </LinearGradient>
      <TouchableOpacity onPress={leave} className="py-2"><Text className="text-center text-indigo-200">{screen ? "Déconnecter" : "Annuler"} · {session.origin}</Text></TouchableOpacity>
    </>}
    {!!error && <Text accessibilityLiveRegion="polite" className="text-amber-300">{error}</Text>}
    {screen?.role === "reader" && <Text className="text-amber-200">Demandez le rôle Prédicateur ou Opérateur sur le PC pour envoyer votre programme.</Text>}
    {!!notice && <Text accessibilityLiveRegion="polite" className="text-teal-200">{notice}</Text>}
    {screen && !error && screen.role !== "reader" && <>
      {!!parts.length && <View className="flex-row">{control("message",sermon ? "Envoyer ce sermon" : "Envoyer mon programme · " + parts.length, true)}</View>}
      {screen.role === "operator" && adjacent !== undefined && !!screen.agenda?.length && (
        <View className="gap-2">
          <Text className="text-indigo-200 font-bold">PROGRAMME DU PC</Text>
          {adjacent > 0 && <View className="flex-row">{control("item-"+(adjacent-1),"← " + screen.agenda[adjacent-1])}</View>}
          {adjacent + 1 < screen.agenda.length && <View className="flex-row">{control("item-"+(adjacent+1),(adjacent < 0 ? "Commencer · " : "Suite · ") + screen.agenda[adjacent+1],true)}</View>}
        </View>
      )}
      <Text className="text-slate-300 text-xs">DIAPOSITIVES · à la fin, Suivant revient à l’accueil</Text>
      <View className="flex-row gap-2">{control("prev","Précédent")}{control("next","Suivant",true)}</View>
      {screen.role === "operator" && <>
        <View className="flex-row gap-2">{control("base","Accueil")}{control("hide","Texte")}</View>
        <View className="flex-row gap-2">{control("black","Écran noir")}{control("normal","Rétablir")}</View>
        <View className="flex-row">{control("live",screen.live ? "Arrêter la projection" : "Lancer la projection")}</View>
        {!!screen.agenda?.length && <TouchableOpacity onPress={() => expand(!expanded)} className="py-3">
          <Text className="text-indigo-200 font-bold">Choisir dans l’agenda du PC · {screen.agenda.length} {expanded ? "▴" : "▾"}</Text>
        </TouchableOpacity>}
        {expanded && screen.agenda?.map((name,i) => <View className="flex-row" key={i}>{control("item-"+i,(i+1)+" · "+name)}</View>)}
      </>}

    </>}
  </View>;
}
