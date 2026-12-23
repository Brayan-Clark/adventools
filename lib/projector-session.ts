// Une seule séance pour toute la pile de navigation. Les secrets ne vont ni
// dans le stockage du téléphone ni dans les paramètres de navigation.
export type Session = Readonly<{ origin: string; code: string; device: string }>;
export type Role = "reader" | "operator" | "speaker";
export const roles = { reader: "Lecture seule", speaker: "Prédicateur", operator: "Opérateur" };
type State = { session?: Session; role?: Role; offline?: boolean; refused?: boolean };
let state: State = {};
const listeners = new Set<() => void>();
export function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
export function snapshot() {
  return state;
}
function publish(next: State) {
  state = next;
  listeners.forEach((fn) => fn());
}
export function begin(origin: string, code: string) {
  if (state.session) return;
  const device = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
  publish({ session: { origin, code, device } });
}
export function finish(session: Session, refused = false) {
  if (session === state.session) publish({ refused });
}
export function refresh(session: Session, role?: Role, offline = false) {
  if (session !== state.session) return;
  if (state.role !== role || !!state.offline !== offline) publish({ session, role, offline });
}
