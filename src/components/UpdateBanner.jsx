import { useEffect, useState } from "react";
import { BUILD_ID } from "../buildInfo";
import { useLanguage } from "../i18n";

// A phone keeps a tab (and its old copy of the site) alive for days. This asks
// the server for dist/version.json whenever the page is opened again, comes
// back online, or every 5 minutes, and offers a reload when a newer build has
// been deployed. It never reloads by itself, so nothing typed is lost.
const CHECK_EVERY_MS = 5 * 60 * 1000;

export default function UpdateBanner() {
  const { t } = useLanguage();
  const [stale, setStale] = useState(false);

  useEffect(() => {
    if (BUILD_ID === "dev") return undefined;
    let alive = true;

    async function check() {
      try {
        const res = await fetch(`/version.json?t=${Date.now()}`, { cache: "no-store" });
        if (!res.ok) return;
        const info = await res.json();
        if (alive && info && info.id && info.id !== BUILD_ID) setStale(true);
      } catch {
        /* offline or blocked: try again later */
      }
    }

    const onVisible = () => document.visibilityState === "visible" && check();
    check();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", check);
    window.addEventListener("focus", check);
    const timer = setInterval(check, CHECK_EVERY_MS);
    return () => {
      alive = false;
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", check);
      window.removeEventListener("focus", check);
      clearInterval(timer);
    };
  }, []);

  if (!stale) return null;
  return (
    <div className="update-banner" role="status">
      <span>{t("updateAvailable")}</span>
      <button type="button" className="btn btn-solid btn-sm" onClick={() => window.location.reload()}>
        {t("updateNow")}
      </button>
    </div>
  );
}
