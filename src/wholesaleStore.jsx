import { createContext, useContext, useEffect, useRef, useState } from "react";
import { USE_REMOTE } from "./backend";
import { useAuth } from "./auth";
import { getBackend } from "./firebase/backendFactory";
import { parsePrice } from "./pricingStore";
import { registerWholesale } from "./wholesaleBridge";

// ===================== wholesale prices (admin only) =====================
// The ordinary price of a product (`photo.price`, ₹ per piece) is the RETAIL price: it is
// what customers and sales reps see and order at, and it is unchanged by this file.
// A WHOLESALE price per product is kept here, separately, so customers can never read it:
//   Firebase  : Firestore `wholesalePrices/{folderId:photoId}`  — only an admin may read/write
//   Demo mode : this browser's localStorage
// The admin picks Retail or Wholesale on the Dispatch tab when making the bill.
export const wholesaleKey = (folderId, photoId) => `${folderId}:${photoId}`;

const LOCAL_KEY = "ujp_wholesale_v1";
const Ctx = createContext(null);

function readLocal() {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    const obj = raw ? JSON.parse(raw) : {};
    return obj && typeof obj === "object" ? obj : {};
  } catch {
    return {};
  }
}

export function WholesaleProvider({ children }) {
  const { isAdmin } = useAuth();
  // key → price. In Firebase mode this is the live copy of the admin-only collection.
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
            for (const d of docs) if (parsePrice(d.price) !== null) map[d.id] = parsePrice(d.price);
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
    return parsePrice(prices[wholesaleKey(folderId, photoId)]);
  }

  // entries: [{ folderId, photoId, price }]  (price null clears it)
  async function setWholesaleMany(entries) {
    if (!isAdmin) return { ok: false, code: "not_admin" };
    const clean = [];
    for (const e of entries) {
      const key = wholesaleKey(e.folderId, e.photoId);
      if (e.price === null) {
        clean.push({ key, price: null }); // clear
        continue;
      }
      const price = parsePrice(e.price);
      if (price === null) return { ok: false, code: "invalid_price" };
      clean.push({ key, price });
    }
    // show it straight away, then save
    const apply = (prev) => {
      const next = { ...prev };
      for (const e of clean) {
        if (e.price === null) delete next[e.key];
        else next[e.key] = e.price;
      }
      return next;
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
        clean.map((e) => ({ path: `wholesalePrices/${e.key}`, data: { price: e.price, updatedAt: store.serverTime() } }))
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
          const p = parsePrice(pricesRef.current[from]);
          if (p === null) continue;
          const [folderId, ...rest] = to.split(":");
          entries.push({ folderId, photoId: rest.join(":"), price: p });
        }
        if (entries.length) setWholesaleMany(entries);
      },
    });
    return () => registerWholesale(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin]);

  return <Ctx.Provider value={{ wholesaleOf, setWholesaleMany, error }}>{children}</Ctx.Provider>;
}

export function useWholesale() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useWholesale must be used inside a WholesaleProvider");
  return ctx;
}
