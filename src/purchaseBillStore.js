// Where applied purchase bills are kept (admin only).
//   Firebase : Firestore `purchaseBills/{date_billno}` — created together with the stock change,
//              never edited (deleting it is how a bill is rolled back).
//   Demo     : this browser's localStorage.
import { USE_REMOTE } from "./backend.js";

const LOCAL_KEY = "ujp_purchase_bills_v1";

export function readLocalBills() {
  try {
    const obj = JSON.parse(localStorage.getItem(LOCAL_KEY) || "{}");
    return obj && typeof obj === "object" ? obj : {};
  } catch {
    return {};
  }
}

export function saveLocalBill(id, record) {
  try {
    const all = readLocalBills();
    all[id] = record;
    localStorage.setItem(LOCAL_KEY, JSON.stringify(all));
  } catch {
    /* ignore */
  }
}

export function deleteLocalBill(id) {
  try {
    const all = readLocalBills();
    delete all[id];
    localStorage.setItem(LOCAL_KEY, JSON.stringify(all));
  } catch {
    /* ignore */
  }
}

// newest first: [{ id, billNo, billDate, total, rows, createdAt }]
export async function listPurchaseBills() {
  try {
    let list;
    if (USE_REMOTE) {
      const { getBackend } = await import("./firebase/backendFactory.js");
      const { store } = await getBackend();
      list = await store.list("purchaseBills", { orderBy: ["createdAt", "desc"], limit: 30 });
    } else {
      list = Object.entries(readLocalBills()).map(([id, r]) => ({ id, ...r }));
    }
    return list.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 30);
  } catch {
    return [];
  }
}

// Has this bill id already been applied? (checked before anything new is created)
export async function isBillApplied(id) {
  try {
    if (USE_REMOTE) {
      const { getBackend } = await import("./firebase/backendFactory.js");
      const { store } = await getBackend();
      return !!(await store.get(`purchaseBills/${id}`));
    }
    return !!readLocalBills()[id];
  } catch {
    return false; // the transaction itself still refuses a duplicate
  }
}
