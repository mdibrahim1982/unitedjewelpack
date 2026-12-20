// One signed-in device per account — the NEWEST sign-in wins.
//
// Every account (an admin, a sales rep, or a customer's mobile number) has one
// small document  sessions/{key} = { key, deviceId, role, uid, lastSeen }  that says
// which device is signed in right now. Signing in writes this device's id there;
// every signed-in device watches the document live, and the moment it names a
// DIFFERENT device, this one signs itself out (the login screen says why).
//
// • No heartbeat and no timeouts: nobody is ever locked out by a device that was
//   simply closed, and the old device is told within a second or two.
// • A page that is merely RESTORED (refresh, phone woken up) never takes the
//   account over — it only checks, and signs itself out if another device has it.
//   Only an explicit sign-in takes the account.
//
// Honest limits: enforced by the app (the browser) with Firestore as the shared
// notice board, not by Firebase Authentication — it stops people using one account
// on two devices, not someone who tampers with the site's code. Customers have no
// password (their mobile number is their identity), so anybody typing that number
// takes the session over, exactly like a normal sign-in would.
import { getBackend } from "./backendFactory.js";

const ms = (v) => (v == null ? 0 : typeof v.toMillis === "function" ? v.toMillis() : Number(v) || 0);
const path = (key) => `sessions/${key}`;
export const staffKey = (uid) => `staff_${uid}`;
export const customerKey = (mobile) => `cust_${String(mobile).replace(/\D/g, "")}`;

// A "device": one browser TAB for staff (their sign-in lives only in that tab),
// one BROWSER for customers (their details are remembered by the browser).
export function deviceId(scope) {
  const store = scope === "tab" ? "sessionStorage" : "localStorage";
  const k = `ujp_device_${scope}`;
  try {
    let id = window[store].getItem(k);
    if (!id) {
      id = Math.random().toString(36).slice(2) + Date.now().toString(36);
      window[store].setItem(k, id);
    }
    return id;
  } catch {
    return "nostorage";
  }
}

// Set by the login code just before a sign-in, so the guard knows this page load
// is a real sign-in of that role (take the account over) and not a restored
// session (only check). Cleared again if the sign-in fails.
let freshLogin = null;
export const markFreshLogin = (role) => { freshLogin = role; };
export const clearFreshLogin = () => { freshLogin = null; };
export const consumeFreshLogin = () => { const v = freshLogin; freshLogin = null; return v; };

let current = null; // { key, scope, stop }

// Is the lock really working on this device? "off" (nobody signed in), "on", or
// "error" (the notice board refused or could not be reached, so a second device
// would NOT be stopped). Shown in the footer so a silent failure is visible.
let status = { state: "off", detail: "" };
const listeners = new Set();
const setStatus = (state, detail = "") => {
  if (status.state === state && status.detail === detail) return;
  status = { state, detail };
  listeners.forEach((f) => f(status));
};
export const getLockStatus = () => status;
export function onLockStatus(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
const why = (e) => String((e && (e.code || e.message)) || "unknown").replace(/^firestore\//, "").slice(0, 60);

// Take the account for this device. Never throws and never refuses: if the
// service can't be reached the sign-in simply goes ahead (ok:true, unchecked:true).
export async function claimLock({ key, role, scope, uid }) {
  try {
    const { store } = await getBackend();
    await store.set(path(key), { key, deviceId: deviceId(scope), role, uid, lastSeen: store.serverTime() });
    setStatus("on");
    return { ok: true };
  } catch (e) {
    setStatus("error", why(e));
    return { ok: true, unchecked: true };
  }
}

// For a restored page: → "mine" | "taken" (another device is signed in) | "free" (nobody is)
export async function checkLock({ key, scope }) {
  try {
    const { store } = await getBackend();
    const cur = await store.get(path(key));
    if (!cur || ms(cur.lastSeen) === 0) return "free";
    return cur.deviceId === deviceId(scope) ? "mine" : "taken";
  } catch {
    return "mine"; // unreachable: don't sign anybody out because of that
  }
}

// Watches the account; onLost() runs when another device has taken it.
export function holdLock({ key, role, scope, uid, onLost }) {
  if (current && current.key === key) return current.stop;
  releaseHold();
  const dev = deviceId(scope);
  let unsub = () => {};
  let stopped = false;
  getBackend()
    .then(({ store }) => {
      if (stopped) return;
      unsub = store.subscribe(
        "sessions",
        { where: ["key", "==", key] },
        (docs) => {
          const d = docs[0];
          if (d && ms(d.lastSeen) !== 0 && d.deviceId !== dev && current && current.key === key) onLost && onLost();
        },
        (e) => setStatus("error", why(e))
      );
    })
    .catch((e) => setStatus("error", why(e)));
  const stop = () => {
    stopped = true;
    unsub();
    if (current && current.key === key) {
      current = null;
      setStatus("off");
    }
  };
  current = { key, scope, dev, stop };
  return stop;
}

function releaseHold() {
  if (current) current.stop();
}

// Sign-out: mark the account free (only if it is ours).
export async function releaseLock(key, scope) {
  const k = key || (current && current.key);
  const sc = scope || (current && current.scope);
  const dev = current && current.dev;
  releaseHold();
  if (!k) return;
  try {
    const { store } = await getBackend();
    await store.runTransaction(async (tx) => {
      const cur = await tx.get(path(k));
      if (cur && cur.deviceId === (dev || deviceId(sc))) tx.set(path(k), { ...cur, lastSeen: 0 });
    });
  } catch {
    /* nothing to release */
  }
}

export const currentLockKey = () => (current ? { key: current.key, scope: current.scope } : null);

// A one-line message for the login screen after being signed out here.
const NOTICE = "ujp_lock_notice";
export const setLockNotice = () => { try { sessionStorage.setItem(NOTICE, "1"); } catch { /* ignore */ } };
export function consumeLockNotice() {
  try {
    const v = sessionStorage.getItem(NOTICE) === "1";
    sessionStorage.removeItem(NOTICE);
    return v;
  } catch {
    return false;
  }
}
