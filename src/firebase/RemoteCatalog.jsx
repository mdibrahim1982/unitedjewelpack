import { createContext, useContext, useEffect, useState } from "react";
import { USE_REMOTE } from "../backend";
import { useAuth } from "../auth";
import { getBackend } from "./backendFactory";

// Live copy of the shared catalogue changes (see catalogSync.js):
//   catalog        public folders  — read by everyone
//   catalogBackup  backup folders  — subscribed to ONLY when an admin is signed in
// The last public snapshot is remembered in this browser so the next visit
// shows the right catalogue immediately instead of flashing the unfiltered one.
const CACHE_KEY = "ujp_catalog_cache";
const Ctx = createContext({ docs: {}, known: true, error: null });

function readCache() {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function RemoteCatalogProvider({ children }) {
  const { isAdmin } = useAuth();
  const [pub, setPub] = useState(() => ({ docs: readCache() || {}, ready: !USE_REMOTE, cached: !!readCache(), error: null }));
  const [bak, setBak] = useState({});

  useEffect(() => {
    if (!USE_REMOTE) return undefined;
    let stop = () => {};
    let cancelled = false;
    getBackend()
      .then(({ store }) => {
        if (cancelled) return;
        stop = store.subscribe(
          "catalog",
          {},
          (docs) => {
            const map = {};
            for (const d of docs) map[d.id] = d;
            try { localStorage.setItem(CACHE_KEY, JSON.stringify(map)); } catch { /* ignore */ }
            setPub({ docs: map, ready: true, cached: true, error: null });
          },
          (e) => setPub((s) => ({ ...s, ready: true, error: (e && e.code) || "error" }))
        );
      })
      .catch(() => setPub((s) => ({ ...s, ready: true, error: "unavailable" })));
    return () => { cancelled = true; stop(); };
  }, []);

  useEffect(() => {
    if (!USE_REMOTE || !isAdmin) { setBak({}); return undefined; }
    let stop = () => {};
    let cancelled = false;
    getBackend()
      .then(({ store }) => {
        if (cancelled) return;
        stop = store.subscribe(
          "catalogBackup",
          {},
          (docs) => {
            const map = {};
            for (const d of docs) map[d.id] = d;
            setBak(map);
          },
          () => {}
        );
      })
      .catch(() => {});
    return () => { cancelled = true; stop(); };
  }, [isAdmin]);

  const value = { docs: { ...pub.docs, ...bak }, known: pub.ready || pub.cached, error: pub.error };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useRemoteCatalog = () => useContext(Ctx);
