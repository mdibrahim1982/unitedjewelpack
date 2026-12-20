// One device per account — newest sign-in wins. Two "devices" share one fake Firestore.
import assert from "node:assert/strict";
import { createMemoryStore } from "../src/firebase/memoryStore.js";
import { _setBackendForTests } from "../src/firebase/backendFactory.js";
import { claimLock, checkLock, holdLock, releaseLock, staffKey, customerKey, getLockStatus } from "../src/firebase/sessionLock.js";

let passes = 0;
async function test(name, fn) { await fn(); passes++; console.log(`  ✓ ${name}`); }
const wait = (ms = 20) => new Promise((r) => setTimeout(r, ms));

const store = createMemoryStore();
_setBackendForTests({ store });

// each "device" has its own storage (tab = sessionStorage, browser = localStorage)
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const devices = { phone: { sessionStorage: mem(), localStorage: mem() }, pc: { sessionStorage: mem(), localStorage: mem() } };
const as = (name) => { globalThis.window = devices[name]; };

const KEY = staffKey("admin-uid");
const opts = (extra = {}) => ({ key: KEY, role: "admin", scope: "tab", uid: "admin-uid", ...extra });

await test("signing in on a second device takes the account and tells the first device to sign out", async () => {
  as("phone");
  await claimLock(opts());
  const lostPhone = []; as("phone");
  const stopPhone = holdLock(opts({ onLost: () => lostPhone.push(1) }));
  await wait();
  assert.equal(lostPhone.length, 0);
  assert.equal(await checkLock(opts()), "mine");
  as("pc");
  assert.equal(await checkLock(opts()), "taken");
  await claimLock(opts());
  await wait();
  assert.equal(lostPhone.length, 1, "the phone was told");
  assert.equal(await checkLock(opts()), "mine");
  as("phone");
  assert.equal(await checkLock(opts()), "taken");
  stopPhone();
});

await test("the device that is signed in is NOT told off by its own sign-in", async () => {
  as("pc");
  const lost = [];
  const stop = holdLock(opts({ onLost: () => lost.push(1) }));
  await claimLock(opts());
  await wait();
  assert.equal(lost.length, 0);
  stop();
});

await test("after logout the account is free for anyone, and a restored page may re-take it", async () => {
  as("pc");
  const stop = holdLock(opts({ onLost() {} }));
  await releaseLock(KEY, "tab");
  stop();
  as("phone");
  assert.equal(await checkLock(opts()), "free");
});

await test("a second login does not disturb a different account", async () => {
  as("phone");
  const other = staffKey("rep-uid");
  await claimLock({ key: other, role: "salesRep", scope: "tab", uid: "rep-uid" });
  const lost = [];
  const stop = holdLock({ key: other, role: "salesRep", scope: "tab", uid: "rep-uid", onLost: () => lost.push(1) });
  as("pc");
  await claimLock(opts());
  await wait();
  assert.equal(lost.length, 0);
  stop();
});

await test("customers are identified by mobile number, one browser = one device", async () => {
  assert.equal(customerKey("+91 98765 43210"), "cust_919876543210"); // digits only
  const key = customerKey("9876543210");
  as("phone"); await claimLock({ key, role: "customer", scope: "browser", uid: "anon-1" });
  const lost = [];
  const stop = holdLock({ key, role: "customer", scope: "browser", uid: "anon-1", onLost: () => lost.push(1) });
  await wait();
  // a second TAB of the same browser is the same device
  assert.equal(await checkLock({ key, scope: "browser" }), "mine");
  as("pc"); await claimLock({ key, role: "customer", scope: "browser", uid: "anon-2" });
  await wait();
  assert.equal(lost.length, 1);
  stop();
});

await test("if the service can't be reached, sign-in still goes ahead", async () => {
  _setBackendForTests({ store: { set: async () => { throw new Error("offline"); }, get: async () => { throw new Error("offline"); }, serverTime: () => 1 } });
  assert.equal((await claimLock(opts())).ok, true);
  assert.equal(await checkLock(opts()), "mine");
  _setBackendForTests({ store });
});

await test("the lock reports 'on' when the account is taken, and 'error' when Firestore refuses the write", async () => {
  as("pc");
  await claimLock(opts());
  assert.equal(getLockStatus().state, "on");
  const broken = { ...store, set: async () => { const e = new Error("denied"); e.code = "permission-denied"; throw e; } };
  _setBackendForTests({ store: broken });
  const r = await claimLock(opts());
  assert.equal(r.ok, true, "sign-in still goes ahead");
  assert.equal(getLockStatus().state, "error");
  assert.match(getLockStatus().detail, /permission-denied/);
  _setBackendForTests({ store });
});

console.log(`${passes} passed`);
