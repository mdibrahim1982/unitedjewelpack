// "Approve this order" links (…/#/admin?order=ID) sent in WhatsApp open in a NEW
// browser tab, and staff sign-in lasts only for the tab it happened in. So the new
// tab first asks the site's other open tabs (same browser) whether one of them is
// a signed-in admin. If so that tab jumps to the order and the new tab steps aside;
// if not, the new tab just continues to the admin login as normal.
const NAME = "ujp-admin-link";
const TAB_ID = Math.random().toString(36).slice(2);
const open = () => (typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(NAME));

// → true when another tab took it over
export function announceOrderLink(orderId, waitMs = 400) {
  return new Promise((resolve) => {
    const ch = open();
    if (!ch) return resolve(false);
    const id = Math.random().toString(36).slice(2);
    let timer = null;
    const done = (v) => {
      clearTimeout(timer);
      ch.close();
      resolve(v);
    };
    ch.onmessage = (e) => {
      const m = e.data;
      if (m && m.type === "ack" && m.id === id) done(true);
    };
    timer = setTimeout(() => done(false), waitMs);
    ch.postMessage({ type: "open-order", orderId, id, from: TAB_ID });
  });
}

// handler(orderId) → true when this tab took the link
export function listenOrderLinks(handler) {
  const ch = open();
  if (!ch) return () => {};
  ch.onmessage = (e) => {
    const m = e.data;
    if (m && m.type === "open-order" && m.from !== TAB_ID && handler(m.orderId)) {
      ch.postMessage({ type: "ack", id: m.id, from: TAB_ID });
    }
  };
  return () => ch.close();
}
