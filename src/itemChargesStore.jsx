import { createContext, useContext, useEffect, useState } from "react";
import { USE_REMOTE } from "./backend";
import { useAuth } from "./auth";
import { getBackend } from "./firebase/backendFactory";
import { chargeKey, setChargeOverrides } from "./chargeCounts";

// ===================== printing & fitting charges per item (admin only) =====================
// Each product has a printing quantity + ₹ each and a fitting quantity + ₹ each, which the price
// formula adds to the cost when retail and wholesale are worked out. The starting list is built into
// the app (src/itemCharges.js); changes made on the Prices tab are kept here and win over it:
//   Firebase  : Firestore `itemCharges/{key}`  — only an admin may read or write (it is cost information)
//   Demo mode : this browser's localStorage
const LOCAL_KEY = "ujp_item_charges_v1";
const Ctx = createContext(null);

const num = (v) => (v === "" || v === null || v === undefined ? NaN : Number(v));
// → { name, pq, pr, fq, fr } or null when a field is not a number ≥ 0
export function cleanCharges(name, c) {
  const pq = num(c.pq), pr = num(c.pr), fq = num(c.fq), fr = num(c.fr);
  const ok = (x, max) => Number.isFinite(x) && x >= 0 && x <= max;
  if (!String(name || "").trim() || !ok(pq, 100) || !ok(fq, 100) || !ok(pr, 100000) || !ok(fr, 100000)) return null;
  return { name: String(name).trim().slice(0, 120), pq, pr, fq, fr };
}
const toRow = (d) => [d.pq, d.pr, d.fq, d.fr];

function readLocal() {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    const obj = raw ? JSON.parse(raw) : {};
    return obj && typeof obj === "object" ? obj : {};
  } catch {
    return {};
  }
}

export function ItemChargesProvider({ children }) {
  const { isAdmin } = useAuth();
  // key → { name, pq, pr, fq, fr } (the admin's saved changes)
  const [saved, setSaved] = useState(() => (USE_REMOTE ? {} : readLocal()));
  const [error, setError] = useState(null);

  // keep the pure lookup in chargeCounts.js in step with the saved changes (before children render)
  const map = {};
  if (isAdmin) for (const [k, v] of Object.entries(saved)) map[k] = toRow(v);
  setChargeOverrides(map);

  useEffect(() => {
    if (!USE_REMOTE) return undefined;
    if (!isAdmin) {
      setSaved({});
      return undefined;
    }
    let stop = () => {};
    let cancelled = false;
    getBackend()
      .then(({ store }) => {
        if (cancelled) return;
        stop = store.subscribe(
          "itemCharges",
          {},
          (docs) => {
            const m = {};
            for (const d of docs) {
              const c = cleanCharges(d.name, d);
              if (c) m[d.id] = c;
            }
            setSaved(m);
            setError(null);
          },
          (e) => setError((e && e.code) || "error")
        );
      })
      .catch(() => setError("unavailable"));
    return () => {
      cancelled = true;
      stop();
    };
  }, [isAdmin]);

  const writeLocal = (m) => {
    try {
      localStorage.setItem(LOCAL_KEY, JSON.stringify(m));
    } catch {
      /* ignore */
    }
  };

  // charges: { pq, pr, fq, fr } → { ok } | { ok:false, code }
  async function saveCharges(name, charges) {
    if (!isAdmin) return { ok: false, code: "not_admin" };
    const c = cleanCharges(name, charges);
    if (!c) return { ok: false, code: "invalid" };
    const key = chargeKey(name);
    if (!key) return { ok: false, code: "invalid" };
    const before = saved;
    const next = { ...saved, [key]: c };
    setSaved(next);
    if (!USE_REMOTE) {
      writeLocal(next);
      return { ok: true };
    }
    try {
      const { store } = await getBackend();
      await store.set(`itemCharges/${key}`, { ...c, updatedAt: store.serverTime() });
      return { ok: true };
    } catch (e) {
      setSaved(before); // it was NOT saved on the server: do not keep showing it as saved
      setError((e && e.code) || "error");
      return { ok: false, code: (e && e.code) || "error" };
    }
  }

  // go back to the built-in sheet for this item
  async function resetCharges(name) {
    if (!isAdmin) return { ok: false, code: "not_admin" };
    const key = chargeKey(name);
    const before = saved;
    const next = { ...saved };
    delete next[key];
    setSaved(next);
    if (!USE_REMOTE) {
      writeLocal(next);
      return { ok: true };
    }
    try {
      const { store } = await getBackend();
      await store.runTransaction(async (tx) => {
        tx.delete(`itemCharges/${key}`);
      });
      return { ok: true };
    } catch (e) {
      setSaved(before);
      setError((e && e.code) || "error");
      return { ok: false, code: (e && e.code) || "error" };
    }
  }

  return <Ctx.Provider value={{ saved, saveCharges, resetCharges, error }}>{children}</Ctx.Provider>;
}

export function useItemCharges() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useItemCharges must be used inside an ItemChargesProvider");
  return ctx;
}
