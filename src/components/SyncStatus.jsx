import { useEffect, useState } from "react";
import { BACKEND, USE_REMOTE } from "../backend";
import { buildLabel } from "../buildInfo";
import { useLanguage } from "../i18n";
import { useRemoteInventory } from "../firebase/RemoteInventory";
import { getLockStatus, onLockStatus } from "../firebase/sessionLock";

// Small status line in the footer, visible to everyone, so it is obvious when a
// device is not seeing live data: connected to Firebase, offline, cannot reach
// the server, or running a build without Firebase (data only on that device).
export default function SyncStatus() {
  const { t } = useLanguage();
  const { ready, error, updatedAt } = useRemoteInventory();
  const [online, setOnline] = useState(() => (typeof navigator === "undefined" ? true : navigator.onLine !== false));

  const [lock, setLock] = useState(getLockStatus);
  useEffect(() => onLockStatus(setLock), []);

  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
    };
  }, []);

  let tone = "ok";
  let text;
  if (!USE_REMOTE) {
    tone = "warn";
    text = t("syncLocal");
  } else if (!online) {
    tone = "warn";
    text = t("syncOffline");
  } else if (error) {
    tone = "bad";
    text = t("syncError");
  } else if (!ready) {
    tone = "wait";
    text = t("syncConnecting");
  } else {
    const time = updatedAt
      ? new Date(updatedAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })
      : "";
    text = time ? t("syncLiveAt", { time }) : t("syncLive");
  }

  return (
    <div className="wrap sync-status" data-testid="sync-status" data-tone={tone}>
      <span className={`sync-dot sync-${tone}`} aria-hidden="true" />
      <span>{text}</span>
      {USE_REMOTE && lock.state === "on" && <span data-testid="lock-status" data-state="on"> · {t("lockOn")}</span>}
      {USE_REMOTE && lock.state === "error" && (
        <span data-testid="lock-status" data-state="error" className="lock-bad"> · {t("lockError", { why: lock.detail })}</span>
      )}
      <span className="sync-version">
        {BACKEND === "memory" ? "test" : buildLabel()}
      </span>
    </div>
  );
}
