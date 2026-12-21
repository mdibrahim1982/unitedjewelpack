// Mobile number → { shopName, location } so a returning customer only types the number.
//   Firebase : Firestore `customerDirectory/{10-digit mobile}` — anyone may read ONE document
//              (the number must be known), nobody can list the collection or delete.
//   Demo     : this browser's localStorage.
// Only the shop name and location are kept — never anything about orders or prices.
import { USE_REMOTE } from "./backend.js";
import { normaliseMobile, validateDetails } from "./customerDetails.js";

const LOCAL_KEY = "ujp_customer_dir_v1";
const clean = (s) => String(s ?? "").trim().replace(/\s+/g, " ");

function readLocal() {
  try {
    const obj = JSON.parse(localStorage.getItem(LOCAL_KEY) || "{}");
    return obj && typeof obj === "object" ? obj : {};
  } catch {
    return {};
  }
}

// → { shopName, location } or null. Never throws (a failed lookup just means "type it yourself").
export async function lookupCustomer(rawMobile) {
  const mobile = normaliseMobile(rawMobile);
  if (!/^[6-9]\d{9}$/.test(mobile)) return null;
  try {
    let rec = null;
    if (USE_REMOTE) {
      const { getBackend } = await import("./firebase/backendFactory.js");
      const { store } = await getBackend();
      rec = await store.get(`customerDirectory/${mobile}`);
    } else {
      rec = readLocal()[mobile] || null;
    }
    const shopName = clean(rec?.shopName);
    const location = clean(rec?.location);
    return shopName.length >= 2 && location.length >= 2 ? { shopName, location } : null;
  } catch {
    return null;
  }
}

// Called after a successful login. Fire-and-forget; failures are ignored.
export async function rememberCustomer(details) {
  const checked = validateDetails(details);
  if (!checked.ok) return;
  const { mobile, shopName, location } = checked.values;
  try {
    if (USE_REMOTE) {
      const { ensureUid } = await import("./firebase/session.js");
      const { getBackend } = await import("./firebase/backendFactory.js");
      await ensureUid(); // customers get an anonymous identity
      const { store } = await getBackend();
      await store.set(`customerDirectory/${mobile}`, { shopName, location, updatedAt: new Date().toISOString() });
    } else {
      const all = readLocal();
      all[mobile] = { shopName, location };
      localStorage.setItem(LOCAL_KEY, JSON.stringify(all));
    }
  } catch {
    /* convenience only */
  }
}
