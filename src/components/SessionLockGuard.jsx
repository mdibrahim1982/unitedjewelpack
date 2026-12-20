import { useEffect } from "react";
import { USE_REMOTE } from "../backend";
import { useCustomer } from "../customerStore";
import { subscribeSession, logoutStaff, ensureUid } from "../firebase/session";
import { claimLock, checkLock, holdLock, consumeFreshLogin, staffKey, customerKey, setLockNotice } from "../firebase/sessionLock";

// One device per account, newest sign-in wins (see firebase/sessionLock.js).
//  • a real sign-in on this device  → takes the account over;
//  • a restored page (refresh, phone woken up) → only checks, and signs itself out
//    if another device has the account;
//  • while signed in → watches live and signs this device out the moment another
//    device signs in to the same account.
// Renders nothing. (Firebase mode only.)
export default function SessionLockGuard() {
  const { customer, logout: customerLogout } = useCustomer();

  // admin / sales rep
  useEffect(() => {
    if (!USE_REMOTE) return undefined;
    let stop = () => {};
    let key = null;
    let alive = true;
    const off = subscribeSession(async (s) => {
      const k = s.ready && s.uid && (s.role === "admin" || s.role === "salesRep") ? staffKey(s.uid) : null;
      if (k === key) return;
      stop();
      stop = () => {};
      key = k;
      if (!k) return;
      const opts = { key: k, role: s.role, scope: "tab", uid: s.uid };
      const lost = () => {
        setLockNotice();
        logoutStaff().catch(() => {});
      };
      const fresh = consumeFreshLogin();
      if (fresh) {
        if (fresh !== s.role) return; // signed in on the wrong form: the form signs it out again
        await claimLock(opts);
      } else {
        const state = await checkLock(opts);
        if (!alive || key !== k) return;
        if (state === "taken") return lost();
        if (state === "free") await claimLock(opts);
      }
      if (!alive || key !== k) return;
      stop = holdLock({ ...opts, onLost: lost });
    });
    return () => {
      alive = false;
      off();
      stop();
    };
  }, []);

  // customer (identified by mobile number)
  const mobile = customer && customer.mobile;
  useEffect(() => {
    if (!USE_REMOTE || !mobile) return undefined;
    let stop = () => {};
    let alive = true;
    (async () => {
      let uid = null;
      try { uid = await ensureUid(); } catch { return; }
      const opts = { key: customerKey(mobile), role: "customer", scope: "browser", uid };
      const lost = () => {
        setLockNotice();
        customerLogout();
      };
      if (consumeFreshLogin() === "customer") {
        await claimLock(opts);
      } else {
        const state = await checkLock(opts);
        if (!alive) return;
        if (state === "taken") return lost();
        if (state === "free") await claimLock(opts);
      }
      if (!alive) return;
      stop = holdLock({ ...opts, onLost: lost });
    })();
    return () => {
      alive = false;
      stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mobile]);

  return null;
}
