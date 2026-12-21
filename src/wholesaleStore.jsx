import { createContext, useContext, useEffect, useRef, useState } from "react";
import { USE_REMOTE } from "./backend";
import { useAuth } from "./auth";
import { getBackend } from "./firebase/backendFactory";
import { parsePrice } from "./pricingStore";
import { registerWholesale } from "./wholesaleBridge";

// ===================== wholesale prices (admin only) =====================
// The ordinary price of a product (`photo.price`, ₹ per piece) is the RETAIL price: it is
// what customers and sales reps see and order at, and it is unchanged by this file.
// A WHOLESALE price per product — and the BASE (cost) price it was worked out from — is kept
// here, separately, so customers can never read either:
//   Firebase  : Firestore `wholesalePrices/{folderId:photoId}`  — only an admin may read/write
//   Demo mode : this browser's localStorage
// The admin picks Retail or Wholesale on the Dispatch tab when making the bill.
export const wholesaleKey = (folderId, photoId) => `${folderId}:${photoId}`;

const LOCAL_KEY = "ujp_wholesale_v1";
const Ctx = createContext(null);

// key → { price, base }.  (An older save kept just the price as a number.)
const norm = (v) => {
  if (v && typeof v === "object") return { price: parsePrice(v.price), base: parsePrice(v.base) };
  return { price: parsePrice(v), base: null };
};
function readLocal() {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    const obj = raw ? JSON.parse(raw) : {};
    const out = {};
    if (obj && typeof obj === "object") for (const [k, v] of Object.entries(obj)) out[k] = norm(v);
    return out;
  } catch {
    return {};
  }
}

export function WholesaleProvider({ children }) {
  const { isAdmin } = useAuth();
  // key → { price, base }. In Firebase mode this is the live copy of the admin-only collection.
  const [prices, setPrices] = useState(() => (USE_REMOTE ? {} : readLocal()));
  const [error, setError] = useState(null);
  const pricesRef = useRef(prices);
  pricesRef.current = prices;

  useEffect(() => {
    if (!USE_REMOTE) return undefined;
    if (!isAdmin) {
      setPrices({});
      return undefined;
    }
    let stop = () => {};
    let cancelled = false;
    getBackend()
      .then(({ store }) => {
        if (cancelled) return;
        stop = store.subscribe(
          "wholesalePrices",
          {},
          (docs) => {
            const map = {};
            for (const d of docs) {
              const v = norm(d);
              if (v.price !== null || v.base !== null) map[d.id] = v;
            }
            setPrices(map);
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

  // → number (₹ per piece) or null when this product has no wholesale price.
  function wholesaleOf(folderId, photoId) {
    if (!isAdmin) return null;
    return prices[wholesaleKey(folderId, photoId)]?.price ?? null;
  }
  // the base (cost) price per piece the prices were worked out from, or null
  function baseOf(folderId, photoId) {
    if (!isAdmin) return null;
    return prices[wholesaleKey(folderId, photoId)]?.base ?? null;
  }

  // entries: [{ folderId, photoId, price?, base? }] — a field that is left out is kept as it is,
  // a field set to null is cleared.
  async function setWholesaleMany(entries) {
    if (!isAdmin) return { ok: false, code: "not_admin" };
    const current = pricesRef.current;
    const clean = [];
    for (const e of entries) {
      const key = wholesaleKey(e.folderId, e.photoId);
      const old = current[key] || { price: null, base: null };
      const next = { price: old.price, base: old.base };
      for (const f of ["price", "base"]) {
        if (e[f] === undefined) continue;
        if (e[f] === null) {
          next[f] = null;
          continue;
        }
        const n = parsePrice(e[f]);
        if (n === null) return { ok: false, code: "invalid_price" };
        next[f] = n;
      }
      clean.push({ key, ...next });
    }
    // show it straight away, then save
    const apply = (prev) => {
      const out = { ...prev };
      for (const e of clean) {
        if (e.price === null && e.base === null) delete out[e.key];
        else out[e.key] = { price: e.price, base: e.base };
      }
      return out;
    };
    setPrices(apply);
    if (!USE_REMOTE) {
      try {
        localStorage.setItem(LOCAL_KEY, JSON.stringify(apply(readLocal())));
      } catch {
        /* ignore */
      }
      return { ok: true };
    }
    try {
      const { store } = await getBackend();
      await store.batchSet(
        clean.map((e) => ({ path: `wholesalePrices/${e.key}`, data: { price: e.price, base: e.base, updatedAt: store.serverTime() } }))
      );
      return { ok: true };
    } catch (e) {
      setError((e && e.code) || "error");
      return { ok: false, code: (e && e.code) || "error" };
    }
  }

  // Used when a product moves to / from its backup (new id): copy its wholesale price.
  useEffect(() => {
    registerWholesale({
      copy(pairs) {
        const entries = [];
        for (const { from, to } of pairs) {
          const v = pricesRef.current[from];
          if (!v) continue;
          const [folderId, ...rest] = to.split(":");
          entries.push({ folderId, photoId: rest.join(":"), price: v.price, base: v.base });
        }
        if (entries.length) setWholesaleMany(entries);
      },
    });
    return () => registerWholesale(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin]);

  return <Ctx.Provider value={{ wholesaleOf, baseOf, setWholesaleMany, error }}>{children}</Ctx.Provider>;
}

export function useWholesale() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useWholesale must be used inside a WholesaleProvider");
  return ctx;
}
