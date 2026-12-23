const ts = require("typescript"),
  fs = require("fs"),
  assert = require("node:assert/strict");
const React = require("react"),
  { act, create } = require("react-test-renderer");
global.IS_REACT_ACT_ENVIRONMENT = true;
let log = [],
  lastAlert = [],
  mode = 200,
  store = {},
  appState,
  pc;
function load(file) {
  const src = fs.readFileSync(require("node:path").join(__dirname, "..", file), "utf8");
  const { outputText } = ts.transpileModule(src, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
      module: ts.ModuleKind.CommonJS,
      esModuleInterop: true,
    },
  });
  const exports = {};
  new Function("require", "exports", outputText)((id) => {
    if (id === "react" || id === "react/jsx-runtime") return require(id);
    assert(id in stubs, id);
    return stubs[id];
  }, exports);
  return exports;
}
const native = {
  Alert: {
    alert: (...args) => {
      lastAlert = args;
    },
  },
  AppState: {
    currentState: "active",
    addEventListener: (_, fn) => {
      appState = fn;
      return { remove() {} };
    },
  },
  NativeModules: {
    ProjectorRemote: {
      request: async (...args) => {
        log.push(args);
        if (args[3] === "/sync") return {status:200,data:JSON.stringify([{title:"Pause",lyrics:"10 minutes"}])};
        if (mode === 0) throw Error("offline");
        return {
          status: mode,
          data: JSON.stringify({
            role: "operator", cue:"Encore 5 minutes", shared:true,
            title: "Finoana",
            current: "Andininy",
            next: "Antso",
            slides: 2,
            agenda: ["Chant", "Sermon"],
            agendaIndex: 0,
          }),
        };
      },
    },
  },
};
const stubs = {
  "react-native": native,
  "expo-router": {
    useRouter: () => ({}),
    useLocalSearchParams: () => ({ pc }),
    useFocusEffect: (fn) => React.useEffect(fn, [fn]),
  },
  "expo-linear-gradient": { LinearGradient: "Gradient" },
  "lucide-react-native": new Proxy({}, { get: (_, id) => String(id) }),
  "@react-navigation/native": { useIsFocused: () => true },
  "@react-native-community/netinfo": { fetch: async () => ({ details: null }) },
  "react-native-safe-area-context": { SafeAreaView: "Safe" },
  "@/components/ui/AppText": { AppText: "Text" },
  "@/lib/user-storage": {
    setSetting: async (k, v) => (store[k] = v),
    getSetting: async (k, v) => store[k] ?? v,
  },
};
for (const t of ["View", "TouchableOpacity", "ScrollView", "TextInput"]) native[t] = t;
function treeText(n) {
  return typeof n === "string" ? n : n.children.map(treeText).join("");
}
let root;
const mount = async () =>
  act(async () => {
    root = create(React.createElement(App));
  });
const unmount = async () => act(async () => root.unmount());
const press = async (label) =>
  act(async () => {
    const b = root.root
      .findAllByType("TouchableOpacity")
      .find((n) => n.props.accessibilityLabel === label || treeText(n) === label);
    assert(b, label + " / " + treeText(root.root));
    assert(!b.props.disabled);
    b.props.onPress();
  });
stubs["@/lib/projector"] = load("lib/projector.ts");
stubs["@/lib/projector-session"] = load("lib/projector-session.ts");
stubs["@/components/ProjectorRemote"] = load("components/ProjectorRemote.tsx");
const App = load("app/utiles/projector.tsx").default;
require("node:test").test("Retour depuis Notes, transfert, reprise et révocation", async (t) => {
  t.after(async () => {
    if (root) await unmount();
  });
  await mount();
  await press("Projection");
  await act(async () => {
    const fields = root.root.findAllByType("TextInput");
    fields[0].props.onChangeText("192.168.0.104");
    fields[1].props.onChangeText("ruth-eden-007");
  });
  await press("Demander l’accès");
  const identity = log[0].slice(0, 3);
  assert(treeText(root.root).includes("Opérateur"));
  assert(treeText(root.root).includes("Encore 5 minutes"));
  await press("Recevoir le programme du PC");
  assert.equal(lastAlert[0],"Copier le programme du PC ?");
  await act(async()=>lastAlert[2][1].onPress());
  assert(treeText(root.root).includes("Pause"));
  await press("Projection");
  await press("Suivant");
  assert.equal(log.at(-1)[3], "/cmd/next");
  await unmount();
  root = undefined;
  stubs["@/lib/projector"].propose({ title: "Sermon · Finoana", lyrics: "Mino\n\nAntso" });
  await mount();
  await press("Envoyer ce sermon seul");
  assert.deepEqual(log.at(-1).slice(0, 3), identity);
  await press("Envoyer ce sermon");
  await act(async () => lastAlert[2][1].onPress());
  assert.equal(log.at(-1)[3], "/message");
  assert.equal(JSON.parse(log.at(-1)[4]), "Sermon · Finoana\nMino\n\nAntso");
  console.log("OK notes, identité inchangée, commande, envoi individuel");
  pc = "http://192.168.0.45:11224";
  await act(async () => root.update(React.createElement(App)));
  assert.equal(lastAlert[0], "Changer de régie ?");
  assert.equal(stubs["@/lib/projector-session"].snapshot().session.origin, identity[0]);
  await press("Gérer la séance");
  await act(async () => lastAlert[2][1].onPress());
  assert(lastAlert[0].startsWith("Déconnecter"));
  await act(async () => lastAlert[2][0].onPress?.());
  assert(treeText(root.root).includes("Opérateur"));
  await act(async () => appState("background"));
  mode = 0;
  await act(async () => appState("active"));
  assert(treeText(root.root).includes("Reconnexion"));
  await press("Programme");
  mode = 200;
  await press("Projection");
  assert.deepEqual(log.at(-1).slice(0, 3), identity);
  assert(treeText(root.root).includes("Opérateur"));
  console.log("OK confirmation, pause et reprise après une coupure réseau");
  await press("Programme");
  mode = 403;
  await press("Projection");
  assert(treeText(root.root).includes("Accès refusé"));
  assert.equal(stubs["@/lib/projector-session"].snapshot().session, undefined);
  assert(!JSON.stringify(store).includes(identity[1]) && !JSON.stringify(store).includes(identity[2]));
  console.log("OK autorisation révoquée, secrets absents du stockage");
});
