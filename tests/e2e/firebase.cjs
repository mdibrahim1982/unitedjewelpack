// Browser test of the FIREBASE code path (sign-in with roles, Firestore-backed
// stock and orders, approve → dispatch, migration). The app is built with
// VITE_BACKEND=memory, so an in-memory Firebase stands in for the real one —
// no network or emulator needed. It exercises the app's own logic end to end;
// the real SDK wrapper and the Security Rules are covered by `npm run test:rules`.
//
//   node tests/e2e/firebase.cjs
const { startApp, OPEN_STUB } = require("./harness.cjs");

let failures = 0, passes = 0;
const check = (name, ok, extra = "") => { if (ok) { passes++; console.log(`  ✓ ${name}`); } else { failures++; console.log(`  ✗ ${name} ${extra}`); } };

const ACCOUNTS = [
  { email: "boss@x.in", password: "Boss#123", uid: "u-admin" },
  { email: "rep1@x.in", password: "Rep#123", uid: "u-rep1" },
  { email: "rep2@x.in", password: "Rep#456", uid: "u-rep2" },
  { email: "gone@x.in", password: "Gone#123", uid: "u-gone" },
  { email: "nobody@x.in", password: "Nobody#1", uid: "u-nobody" },
];
const inv = (physical, reserved = 0, price = 8) => ({ physical, reserved, price });
const BASE_DOCS = {
  "admins/u-admin": { name: "Owner" },
  "salesReps/u-rep1": { name: "Ravi Kumar", email: "rep1@x.in", active: true },
  "salesReps/u-rep2": { name: "Meena S", email: "rep2@x.in", active: true },
  "salesReps/u-gone": { name: "Left Co", email: "gone@x.in", active: false },
  "inventory/ring-boxes:1": inv(1000),
  "inventory/ring-boxes:2": inv(400),
};
const CUST = { shopName: "Test Gold House", location: "Tirunelveli", mobile: "9876543210" };
const order = (id, o = {}) => ({ id, status: "pending", createdAt: "2026-01-0" + (1 + (id.length % 8)) + "T00:00:00.000Z", shopName: "Other Shop", location: "Town", mobile: "9000011111", placedBy: "customer", salesRepName: "", customerUid: "c-x", itemsTotal: 0, totalValue: 0, lines: [{ key: "ring-boxes:1", folderId: "ring-boxes", photoId: 1, caption: "Crystal Round Box", pieces: 300 }], ...o });

(async () => {
  const app = await startApp({ backend: "memory" });
  const { BASE, browser } = app;
  const ctx = await browser.newContext({ viewport: { width: 1300, height: 1000 } });
  const page = await ctx.newPage();
  const errs = [];
  page.on("pageerror", (e) => errs.push(e.message));
  page.on("dialog", (d) => d.accept().catch(() => {}));
  await page.addInitScript(OPEN_STUB);

  const dump = () => page.evaluate(() => JSON.parse(localStorage.getItem("ujp_memory_firestore") || "{}"));
  const doc = async (p) => (await dump())[p]?.data;
  const ordersInDb = async () => Object.entries(await dump()).filter(([p]) => p.startsWith("orders/")).map(([, e]) => e.data);
  const waMsg = () => page.evaluate(() => { const u = window.__opened.filter((x) => /^https:\/\/wa\.me\//.test(x)).slice(-1)[0]; return u ? decodeURIComponent(new URL(u).searchParams.get("text") || "") : null; });

  async function seed(docs = BASE_DOCS, extraLocal = {}) {
    await page.goto(BASE);
    await page.evaluate(([accounts, docs, extra]) => {
      localStorage.clear(); sessionStorage.clear(); localStorage.setItem("ujp_lang", "en");
      localStorage.setItem("ujp_photo_prices_reset_v1", "1");
      localStorage.setItem("ujp_memory_accounts", JSON.stringify(accounts));
      const db = {}; for (const [p, d] of Object.entries(docs)) db[p] = { data: d, version: 1 };
      localStorage.setItem("ujp_memory_firestore", JSON.stringify(db));
      for (const [k, v] of Object.entries(extra)) localStorage.setItem(k, JSON.stringify(v));
    }, [ACCOUNTS, docs, extraLocal]);
  }
  const go = async (hash) => { await page.goto(`${BASE}#/${hash}`); await page.reload(); await page.waitForTimeout(350); };
  const asCustomer = async () => { await page.evaluate((c) => { localStorage.setItem("ujp_customer", JSON.stringify(c)); }, CUST); };
  async function signIn(path, email, password) {
    await go(path);
    await page.locator('.admin-login-card input[type="email"]').fill(email);
    await page.locator('.admin-login-card input[type="password"]').fill(password);
    await page.locator(".admin-login-submit").click();
    await page.waitForTimeout(500);
  }
  const user = () => page.evaluate(() => JSON.parse(sessionStorage.getItem("ujp_memory_user") || "null"));
  const addToCart = async (id, packs) => {
    const c = page.locator(`#photo-${id}`);
    await c.locator(".qty-input").fill(String(packs)); await c.locator(".qty-input").blur();
    await c.locator(".add-to-cart-btn").click(); await page.waitForTimeout(120);
  };
  const adminTab = async (name) => { await page.locator(".admin-view-tab", { hasText: name }).click(); await page.waitForTimeout(250); };
  const logout = async () => { await page.locator(".header-logout-btn").click(); await page.waitForTimeout(400); };

  // ===================================================================
  console.log("\n1. Admin sign-in (Firebase Authentication + admins/{uid})");
  await seed();
  await signIn("admin", "boss@x.in", "wrong");
  check("wrong password → clear message, nobody signed in", /Incorrect email or password/.test(await page.locator(".field-error").innerText()) && (await user()) === null);
  await signIn("admin", "rep1@x.in", "Rep#123");
  check("a sales rep's login on the ADMIN form is refused and signed back out", /different role/.test(await page.locator(".field-error").innerText()) && (await user()) === null);
  await signIn("admin", "nobody@x.in", "Nobody#1");
  check("a Firebase account with no role document is refused ('not set up')", /isn't set up/.test(await page.locator(".field-error").innerText()) && (await user()) === null);
  await signIn("admin", "boss@x.in", "Boss#123");
  check("the admin signs in and reaches the dashboard", (await page.locator(".admin-view-tabs").count()) === 1 && /Welcome Admin/.test(await page.locator(".banner-who-text").innerText()));
  await page.reload(); await page.waitForTimeout(500);
  check("the session survives a reload (Firebase restores the user)", (await page.locator(".admin-view-tabs").count()) === 1);
  check("the browser-only 'Test data' bar is replaced by the Firebase panel", (await page.locator(".firebase-panel").count()) === 1 && (await page.locator("button", { hasText: "Load mock data" }).count()) === 0);
  await logout();
  check("logout signs out of Firebase too", (await user()) === null && (await page.locator('.admin-login-card input[type="email"]').count()) === 1);

  console.log("\n2. Sales rep sign-in (salesReps/{uid})");
  await signIn("sales", "rep1@x.in", "Rep#123");
  check("rep signs in; name comes from Firestore: 'Welcome Ravi Kumar'", /Welcome Ravi Kumar/.test(await page.locator(".banner-who-text").innerText()));
  await logout();
  await signIn("sales", "gone@x.in", "Gone#123");
  check("a deactivated rep (active:false) cannot sign in", /isn't set up/.test(await page.locator(".field-error").innerText()) && (await user()) === null);
  await signIn("sales", "boss@x.in", "Boss#123");
  check("the admin's login on the SALES REP form is refused", /different role/.test(await page.locator(".field-error").innerText()) && (await user()) === null);

  console.log("\n3. Stock and prices come from Firestore (not from this browser)");
  await seed({ ...BASE_DOCS, "inventory/ring-boxes:2": inv(400, 100, 8) }, { ujp_photo_patches: { "ring-boxes": { stock: { "1": 5 }, prices: { "1": 99 }, added: [], edits: {}, deletedIds: [] } } });
  await asCustomer(); await go("ring-boxes");
  check("shows Firestore stock 1000 — the stale local value (5) is ignored", /1000/.test(await page.locator("#photo-1 .stock-label").innerText()));
  check("shows available = physical − reserved (400 − 100 = 300)", /300/.test(await page.locator("#photo-2 .stock-label").innerText()));
  check("shows the Firestore price ₹8 (not the stale local ₹99)", /₹8(\.00)?\b/.test(await page.locator("#photo-1 .price-label").innerText()) && !/Rate|\/ pc/.test(await page.locator("#photo-1 .price-label").innerText()));

  console.log("\n4. Customer order → pending in Firestore, NO stock change");
  await seed(); await asCustomer(); await go("ring-boxes"); await addToCart(1, 2);
  await page.locator(".cart-float").click(); await page.locator(".cart-order-btn").click(); await page.waitForTimeout(700);
  let orders = await ordersInDb();
  check("one pending order was written to Firestore", orders.length === 1 && orders[0].status === "pending" && orders[0].placedBy === "customer");
  check("it carries the shop details and an anonymous customer uid", orders[0].shopName === CUST.shopName && orders[0].mobile === CUST.mobile && /^anon-/.test(orders[0].customerUid));
  check("inventory is untouched (physical 1000, reserved 0)", (await doc("inventory/ring-boxes:1")).physical === 1000 && (await doc("inventory/ring-boxes:1")).reserved === 0);
  const msg = await waMsg();
  check("WhatsApp opened (blank tab first, filled after saving) with the order ref + details", /Shop Name: Test Gold House/.test(msg) && new RegExp("#" + orders[0].id.slice(-5).toUpperCase()).test(msg), msg);
  check("thank-you card shown and the cart emptied", (await page.locator(".order-success").count()) === 1);

  console.log("\n5. Sales rep order + each rep sees only their own");
  await seed({ ...BASE_DOCS, "orders/theirs": order("theirs", { placedBy: "salesRep", salesRepUid: "u-rep2", salesRepName: "Meena S", customerUid: undefined }) });
  await signIn("sales", "rep1@x.in", "Rep#123");
  await go("ring-boxes"); await addToCart(1, 1);
  await page.locator(".cart-float").click();
  await page.locator("#cart-shopName").fill("Kaveri Gold Palace"); await page.locator("#cart-location").fill("Madurai"); await page.locator("#cart-mobile").fill("9876512345");
  await page.locator(".cart-order-btn").click(); await page.waitForTimeout(700);
  const mine = (await ordersInDb()).find((o) => o.shopName === "Kaveri Gold Palace");
  check("rep order stored with salesRepUid and the rep's name", mine && mine.salesRepUid === "u-rep1" && mine.salesRepName === "Ravi Kumar" && mine.placedBy === "salesRep");
  await go("sales"); await page.waitForTimeout(300);
  const dash = await page.locator("body").innerText();
  check("'My orders' lists their order", /Kaveri Gold Palace/.test(dash));
  check("…and NOT another rep's order", !/Other Shop/.test(dash));
  await logout();

  console.log("\n6. Admin: approve → reserve, dispatch → deduct once");
  await seed({ ...BASE_DOCS, "orders/o-cust": order("o-cust", { shopName: "Cust Shop" }) });
  await signIn("admin", "boss@x.in", "Boss#123");
  await adminTab("Orders");
  check("admin sees the pending order", (await page.locator(".order-card-pending", { hasText: "Cust Shop" }).count()) === 1);
  await page.locator("button", { hasText: "Approve" }).first().click(); await page.waitForTimeout(600);
  let o = await doc("orders/o-cust");
  check("approve: order approved, reserved 300, physical unchanged", o.status === "approved" && (await doc("inventory/ring-boxes:1")).reserved === 300 && (await doc("inventory/ring-boxes:1")).physical === 1000);
  await adminTab("Inventory");
  const cells = await page.locator("tr", { hasText: "Crystal Round Box" }).first().locator("td.admin-inventory-current-cell").allInnerTexts();
  check("Inventory tab shows physical/reserved/available = 1000/300/700", cells.join("/") === "1000/300/700", cells.join("/"));
  await adminTab("Dispatch");
  await page.locator(".order-card-approved .qty-input").first().fill("200");
  await page.locator("button", { hasText: "Confirm dispatch" }).dblclick({ force: true }).catch(() => {});
  await page.waitForTimeout(800);
  o = await doc("orders/o-cust");
  check("dispatch: status dispatched, stockDeducted true", o.status === "dispatched" && o.stockDeducted === true);
  check("physical 1000 → 800 (deducted ONCE, despite the double click), reservation released", (await doc("inventory/ring-boxes:1")).physical === 800 && (await doc("inventory/ring-boxes:1")).reserved === 0);
  check("record: ordered 300 / dispatched 200 / returned 100", o.dispatchedLines[0].dispatched === 200 && o.dispatchedLines[0].returned === 100);

  console.log("\n6c. One device per account — the newest sign-in wins");
  await seed(BASE_DOCS);
  await signIn("admin", "boss@x.in", "Boss#123"); // device A
  check("device A is signed in as admin", (await page.locator(".admin-view-tab").count()) > 0);
  await page.waitForTimeout(300);
  check("the footer says the one-device sign-in is on", (await page.locator('[data-testid="lock-status"][data-state="on"]').count()) === 1);
  const pb = await page.context().newPage(); // device B: a staff sign-in lives in one tab, so another tab is another device
  await pb.goto(`${BASE}#/admin`); await pb.reload(); await pb.waitForTimeout(400);
  check("device B starts signed out (so the same login is attempted from a second device)", (await pb.locator('.admin-login-card input[type="email"]').count()) === 1);
  await pb.locator('.admin-login-card input[type="email"]').fill("boss@x.in");
  await pb.locator('.admin-login-card input[type="password"]').fill("Boss#123");
  await pb.locator(".admin-login-submit").click(); await pb.waitForTimeout(900);
  check("device B signs in (newest wins)", (await pb.locator(".admin-view-tab").count()) > 0);
  await page.waitForTimeout(500);
  check("device A is signed out by itself, and the login screen says why", (await page.locator('.admin-login-card input[type="email"]').count()) === 1 && /signed in on another device/.test(await page.locator(".admin-login-card").innerText()));
  const sess = await doc("sessions/staff_u-admin");
  check("the account is recorded against device B", sess && sess.deviceId === (await pb.evaluate(() => sessionStorage.getItem("ujp_device_tab"))));
  // a restored (stale) tab never takes the account back: it only checks, and signs itself out
  await page.evaluate(() => { sessionStorage.setItem("ujp_memory_user", JSON.stringify({ uid: "u-admin", email: "boss@x.in", isAnonymous: false })); sessionStorage.setItem("ujp_admin_session", "true"); });
  await page.reload(); await page.waitForTimeout(700);
  check("a restored old tab is signed out instead of kicking the active device", (await page.locator('.admin-login-card input[type="email"]').count()) === 1);
  await pb.reload(); await pb.waitForTimeout(600);
  check("device B is still signed in after all that", (await pb.locator(".admin-view-tab").count()) > 0);
  await pb.locator(".header-logout-btn").click(); await pb.waitForTimeout(500);
  await page.locator('.admin-login-card input[type="email"]').fill("boss@x.in");
  await page.locator('.admin-login-card input[type="password"]').fill("Boss#123");
  await page.locator(".admin-login-submit").click(); await page.waitForTimeout(700);
  check("after B logs out, A can sign in again", (await page.locator(".admin-view-tab").count()) > 0);
  await pb.close();
  // a customer whose number is already active on another device is signed out when the page opens
  await seed({ ...BASE_DOCS, "sessions/cust_9876543210": { key: "cust_9876543210", deviceId: "some-other-phone", role: "customer", uid: "anon-x", lastSeen: Date.now() } });
  await asCustomer(); await go("");
  check("a customer number active on another device: this device is signed out with a message", (await page.locator(".customer-login-card, .customer-login").count()) >= 1 && /signed in on another device/.test(await page.locator("body").innerText()), (await page.locator("body").innerText()).slice(0, 120));

  console.log("\n7. Competing approvals can't over-reserve (stock 500, two orders of 300)");
  await seed({ ...BASE_DOCS, "inventory/ring-boxes:1": inv(500), "orders/a1": order("a1", { shopName: "Shop A1" }), "orders/a2": order("a2", { shopName: "Shop A2" }) });
  await signIn("admin", "boss@x.in", "Boss#123"); await adminTab("Orders");
  await page.locator(".order-card-pending", { hasText: "Shop A1" }).locator("button", { hasText: "Approve" }).click(); await page.waitForTimeout(500);
  await page.locator(".order-card-pending", { hasText: "Shop A2" }).locator("button", { hasText: "Approve" }).click(); await page.waitForTimeout(500);
  check("the second approval is refused with a clear message", (await page.locator(".cart-notice-error").count()) === 1 && (await doc("orders/a2")).status === "pending");
  check("reserved stays 300 (never above physical)", (await doc("inventory/ring-boxes:1")).reserved === 300);

  console.log("\n8. Manual stock edit goes to Firestore; reserved stock is protected");
  await seed({ ...BASE_DOCS, "inventory/ring-boxes:1": inv(1000, 300), "inventory/ring-boxes:2": inv(400, 0), "orders/ap": order("ap", { status: "approved", reservedLines: [{ key: "ring-boxes:1", pieces: 300 }], approvedAt: "t" }) });
  await signIn("admin", "boss@x.in", "Boss#123"); await adminTab("Inventory");
  const row1 = page.locator("tr", { hasText: "Crystal Round Box" }).first();
  await row1.locator("button", { hasText: "Clear" }).click(); await page.waitForTimeout(400);
  check("clearing stock that approved orders reserved is refused (unchanged)", (await doc("inventory/ring-boxes:1")).physical === 1000 && /reserved for approved orders/.test(await row1.innerText()));
  const row2 = page.locator("tr", { hasText: "Magenta Diamond Box" }).first();
  await row2.locator("button", { hasText: "Clear" }).click(); await page.waitForTimeout(600);
  check("clearing unreserved stock writes physical 0 to Firestore", (await doc("inventory/ring-boxes:2")).physical === 0);

  console.log("\n8a. 'Fix reserved stock' clears a reservation left behind by a cancelled order");
  await seed({ ...BASE_DOCS, "inventory/ring-boxes:1": inv(1000, 300), "inventory/ring-boxes:2": inv(400, 150), "orders/ap": order("ap", { status: "approved", reservedLines: [{ key: "ring-boxes:1", pieces: 300 }], approvedAt: "t" }), "orders/gone": order("gone", { status: "cancelled", reservedLines: [{ key: "ring-boxes:2", pieces: 150 }] }) });
  await signIn("admin", "boss@x.in", "Boss#123"); await adminTab("Inventory");
  await page.locator('[data-testid="inv-fix-reserved"]').click(); await page.waitForTimeout(800);
  check("the stuck 150 reserved on the cancelled order's product is released", (await doc("inventory/ring-boxes:2")).reserved === 0, JSON.stringify(await doc("inventory/ring-boxes:2")));
  check("a real reservation (approved order) is kept", (await doc("inventory/ring-boxes:1")).reserved === 300);
  check("the message names the fixed product", /Fixed 1 product/.test(await page.locator('[data-testid="inv-fix-msg"]').innerText()));
  await page.locator('[data-testid="inv-fix-reserved"]').click(); await page.waitForTimeout(500);
  check("pressing it again says nothing to fix", /Nothing to fix/.test(await page.locator('[data-testid="inv-fix-msg"]').innerText()));

  console.log("\n8c. Dispatch limit message names the orders holding the stock (and any stray reservation)");
  const ln = (n) => [{ key: "ring-boxes:1", folderId: "ring-boxes", photoId: 1, caption: "Crystal Round Box", pieces: n }];
  await seed({ ...BASE_DOCS, "inventory/ring-boxes:1": inv(1000, 1000), "orders/hx": order("hx", { status: "approved", shopName: "Holder Shop", lines: ln(600), reservedLines: [{ key: "ring-boxes:1", pieces: 600 }], approvedAt: "t" }), "orders/hy": order("hy", { status: "approved", shopName: "Mine Shop", lines: ln(300), reservedLines: [{ key: "ring-boxes:1", pieces: 300 }], approvedAt: "t" }) });
  await signIn("admin", "boss@x.in", "Boss#123"); await adminTab("Dispatch");
  const myCard = page.locator(".order-card-approved", { hasText: "Mine Shop" });
  await myCard.locator(".qty-input").first().fill("400");
  await page.waitForTimeout(400); // the limit message appears as soon as the number is typed
  const errTxt = await myCard.innerText();
  check("the limit message names the order holding the rest", /Only 300 PC/.test(errTxt) && /Held by: Holder Shop/.test(errTxt) && /600 PC/.test(errTxt), errTxt.slice(0, 400));
  check("and flags the 100 PC no approved order holds", /100 PC held by no approved order/.test(errTxt));

  console.log("\n8d. Dispatching an order that reserves almost all the stock");
  await seed({ ...BASE_DOCS, "inventory/ring-boxes:1": inv(500, 472), "orders/big": order("big", { status: "approved", shopName: "Big Shop", lines: ln(472), reservedLines: [{ key: "ring-boxes:1", pieces: 472 }], approvedAt: "t" }) });
  await signIn("admin", "boss@x.in", "Boss#123"); await adminTab("Dispatch");
  await page.locator(".order-card-approved", { hasText: "Big Shop" }).locator("button", { hasText: "Confirm dispatch" }).click(); await page.waitForTimeout(900);
  const big = await doc("orders/big");
  check("all 472 reserved pieces can be dispatched (no 'only 28 can be sent')", big.status === "dispatched" && (await doc("inventory/ring-boxes:1")).physical === 28 && (await doc("inventory/ring-boxes:1")).reserved === 0, JSON.stringify([big.status, await doc("inventory/ring-boxes:1")]));

  console.log("\n8b. Prices tab: retail goes to inventory, wholesale to the admin-only wholesalePrices collection");
  await seed({ ...BASE_DOCS, "inventory/ring-boxes:1": inv(1000, 0), "inventory/ring-boxes:2": inv(400, 0) });
  await signIn("admin", "boss@x.in", "Boss#123"); await adminTab("Prices");
  await page.selectOption('[data-testid="pr-folder"]', "ring-boxes"); await page.waitForTimeout(150);
  await page.locator('[data-testid="pr-item"]', { hasText: "Crystal Round Box" }).first().locator("input[type=checkbox]").check();
  const counts22 = async () => { // items with no saved charges (blank in the sheet): save 4 printings at ₹80 + no fitting (₹320 per set) in the bottom panel form
    const base = await page.inputValue('[data-testid="pr-base"]');
    const items = page.locator('[data-testid="pr-item"]'); const n = await items.count();
    const was = []; for (let i = 0; i < n; i++) if (await items.nth(i).locator("input[type=checkbox]").isChecked()) was.push(i);
    await page.locator('[data-testid="pr-clear"]').click(); await page.waitForTimeout(100);
    for (let i = 0; i < n; i++) {
      const cb = items.nth(i).locator("input[type=checkbox]");
      await cb.evaluate((e) => e.click()); await page.waitForTimeout(40);
      if (await page.locator('[data-testid="pr-nocharges"]').count()) {
        for (const [f, v] of [["pq", "4"], ["pr", "80"], ["fq", "0"]]) await page.locator(`[data-testid="pr-in-${f}"]`).fill(v);
        await page.locator('[data-testid="pr-in-save"]').click(); await page.waitForTimeout(150);
      }
      await cb.evaluate((e) => e.click()); await page.waitForTimeout(40);
    }
    for (const i of was) await items.nth(i).locator("input[type=checkbox]").evaluate((e) => e.click());
    if (base !== "") await page.fill('[data-testid="pr-base"]', base);
    await page.waitForTimeout(150);
  };
  await page.fill('[data-testid="pr-base"]', "3.75"); await page.waitForTimeout(150); await counts22();
  await page.locator('[data-testid="pr-apply"]').click(); await page.waitForTimeout(700);
  check("retail price (from the base price) is written to the product's inventory document", (await doc("inventory/ring-boxes:1")).price === 10, JSON.stringify(await doc("inventory/ring-boxes:1")));
  const whDoc = await doc("wholesalePrices/ring-boxes:1");
  check("wholesale price and base price go to wholesalePrices/<folder:photo>, not to inventory", whDoc && whDoc.price === 7.8 && whDoc.base === 3.75 && (await doc("inventory/ring-boxes:1")).wholesale === undefined && (await doc("inventory/ring-boxes:1")).base === undefined, JSON.stringify(whDoc));
  check("the other product is untouched", (await doc("wholesalePrices/ring-boxes:2")) === undefined && (await doc("inventory/ring-boxes:2")).price !== 10);
  await page.reload(); await page.waitForTimeout(700);
  await adminTab("Prices"); await page.selectOption('[data-testid="pr-folder"]', "ring-boxes"); await page.waitForTimeout(300);
  check("after a reload the saved wholesale price is shown again (live from Firestore)", /₹7\.8/.test(await page.locator('[data-testid="pr-item"]', { hasText: "Crystal Round Box" }).first().innerText()));
  // printing & fitting charges edited on screen are saved in the admin-only itemCharges collection
  const crb = () => page.locator('[data-testid="pr-item"]', { hasText: "Crystal Round Box" }).first().locator("input[type=checkbox]");
  if (await page.locator('[data-testid="pr-clear"]').count()) { await page.locator('[data-testid="pr-clear"]').click(); await page.waitForTimeout(100); }
  await crb().evaluate((e) => e.click()); await page.waitForTimeout(150);
  check("Crystal Round Box (blank in the sheet) shows the summary of the charges saved a moment ago (printing 4, fitting 0, ₹80)", /printing 4, fitting 0, ₹80/.test(await page.locator('[data-testid="pr-inline-have"]').innerText()) && !!(await doc("itemCharges/crystalroundbox")));
  await page.locator('[data-testid="pr-in-change"]').click(); await page.waitForTimeout(100);
  for (const [f, v] of [["pq", "3"], ["pr", "80"], ["fq", "2"]]) await page.locator(`[data-testid="pr-in-${f}"]`).fill(v);
  await page.locator('[data-testid="pr-in-save"]').click(); await page.waitForTimeout(700);
  check("a green tick \"Saved\" appears next to the Save button", (await page.locator('[data-testid="pr-in-ok"]').count()) === 1);
  const chDoc = await doc("itemCharges/crystalroundbox");
  check("saving writes itemCharges/<name key> with the four numbers", chDoc && chDoc.name === "Crystal Round Box" && chDoc.pq === 3 && chDoc.pr === 80 && chDoc.fq === 2 && chDoc.fr === 80, JSON.stringify(chDoc));
  await page.reload(); await page.waitForTimeout(700);
  await adminTab("Prices"); await page.selectOption('[data-testid="pr-folder"]', "ring-boxes"); await page.waitForTimeout(300);
  await crb().evaluate((e) => e.click()); await page.waitForTimeout(200);
  await page.locator('[data-testid="pr-in-change"]').click(); await page.waitForTimeout(100);
  check("after a reload the saved charges are shown again (live from Firestore)", (await page.locator('[data-testid="pr-in-pq"]').inputValue()) === "3" && (await page.locator('[data-testid="pr-in-pr"]').inputValue()) === "80");
  await page.locator('[data-testid="pr-in-reset"]').click(); await page.waitForTimeout(700);
  check("reset deletes the saved document", (await doc("itemCharges/crystalroundbox")) === undefined);
  await page.evaluate(() => { sessionStorage.clear(); });

  console.log("\n9. Migration: this browser's old data → Firestore, once");
  const localPatches = { "ring-boxes": { deletedIds: [], edits: {}, prices: { "1": 8, "2": 7.5 }, stock: { "1": 1000, "2": 400 }, added: [] } };
  const localOrders = [
    { id: "old-approved", status: "approved", createdAt: "2026-01-01T00:00:00Z", shopName: "Old Shop", location: "Town", mobile: "9000011111", lines: [{ key: "ring-boxes:1", folderId: "ring-boxes", photoId: 1, caption: "x", pieces: 300 }], reservedLines: [{ key: "ring-boxes:1", pieces: 300 }], placedBy: "customer", salesRepName: "", totalValue: 0, itemsTotal: 0 },
    { id: "old-pending", status: "pending", createdAt: "2026-01-02T00:00:00Z", shopName: "Old Shop 2", location: "Town", mobile: "9000011112", lines: [{ key: "ring-boxes:2", folderId: "ring-boxes", photoId: 2, caption: "y", pieces: 100 }], placedBy: "customer", salesRepName: "", totalValue: 0, itemsTotal: 0 },
    { id: "mock-X", mock: true, status: "dispatched", createdAt: "2026-01-03T00:00:00Z", lines: [] },
  ];
  const docsNoInv = Object.fromEntries(Object.entries(BASE_DOCS).filter(([p]) => !p.startsWith("inventory/")));
  await seed(docsNoInv, { ujp_photo_patches: localPatches, ujp_orders: localOrders });
  await signIn("admin", "boss@x.in", "Boss#123");
  check("the panel offers to copy the local data", /still holds 2 products.*2 orders/.test(await page.locator(".firebase-panel").innerText()) && (await page.locator("button", { hasText: "Copy to Firebase" }).count()) === 1);
  await page.locator("button", { hasText: "Copy to Firebase" }).click(); await page.waitForTimeout(900);
  check("inventory copied (stock, price, reserved from the approved order)", (await doc("inventory/ring-boxes:1")).physical === 1000 && (await doc("inventory/ring-boxes:1")).reserved === 300 && (await doc("inventory/ring-boxes:1")).price === 8 && (await doc("inventory/ring-boxes:2")).price === 7.5);
  check("real orders copied, the sample (mock) order is not", (await doc("orders/old-approved")).status === "approved" && (await doc("orders/old-pending")) && !(await doc("orders/mock-X")));
  check("local data is untouched (kept as a backup)", (await page.evaluate(() => JSON.parse(localStorage.getItem("ujp_orders")).length)) === 3 && (await page.evaluate(() => JSON.parse(localStorage.getItem("ujp_photo_patches"))["ring-boxes"].stock["1"])) === 1000);
  check("marked done, and the copy button is gone", (await doc("meta/migration")).status === "done" && (await page.locator("button", { hasText: "Copy to Firebase" }).count()) === 0);

  console.log("\n10. One signed-in user at a time still holds in Firebase mode");
  await seed(); await asCustomer(); await go("admin");
  check("a signed-in customer blocks the admin sign-in form", (await page.locator(".session-blocked-card").count()) === 1);

  // ---- catalogue (hidden / backed-up photos) is shared between devices ----
  console.log("\nCatalogue sync: backing up photos on one device hides them on every device");
  const photoCount = () => page.locator("[id^=photo-]").count();
  const adminCards = () => page.locator(".admin-photo-card").count();
  // this browser holds a change made BEFORE it was shared (the situation that left phones out of date)
  await seed(BASE_DOCS, { ujp_photo_patches: { "ring-boxes": { deletedIds: [1], edits: {}, prices: {}, stock: {}, added: [] } } });
  await asCustomer(); await go("ring-boxes");
  const nAll = await photoCount();
  check("a customer's phone ignores unshared local changes (shows the full catalogue)", nAll > 3, String(nAll));
  await page.evaluate(() => localStorage.removeItem("ujp_customer"));
  await signIn("admin", "boss@x.in", "Boss#123");
  check("the admin's own screen still shows the photo as removed", (await adminCards()) === nAll - 1, `${await adminCards()} vs ${nAll - 1}`);
  check("admin is offered 'Publish catalogue'", (await page.locator(".catalog-publish button").count()) === 1);
  check("nothing is shared before pressing Publish", (await doc("catalog/ring-boxes")) === undefined);
  await page.locator(".catalog-publish button").click(); await page.waitForTimeout(500);
  const pub = await doc("catalog/ring-boxes");
  check("Publish shares the removal through Firestore", pub && pub.deletedIds.length === 1 && pub.deletedIds[0] === 1, JSON.stringify(pub));
  check("the Publish button goes away afterwards", (await page.locator(".catalog-publish button").count()) === 0);
  // now back up a photo from the admin screen
  await page.locator(".admin-photo-card .admin-delete-icon-btn").first().click(); await page.waitForTimeout(600);
  check("admin screen: one more photo removed", (await adminCards()) === nAll - 2);
  await page.fill('[data-testid="add-folder-input"]', "Test Pouches"); await page.locator('[data-testid="add-folder-btn"]').click(); await page.waitForTimeout(800);
  const cf = await doc("catalog/cf-test-pouches");
  check("a new folder is saved to the shared catalogue with its name", cf && cf.folderDef && cf.folderDef.name === "Test Pouches", JSON.stringify(cf));
  check("the new folder appears in the admin list", (await page.locator(".admin-folder-item", { hasText: "Test Pouches" }).count()) === 2);
  await page.locator(".admin-folder-item", { hasText: "Ring Boxes" }).first().click(); await page.waitForTimeout(300);
  const cat1 = await doc("catalog/ring-boxes");
  const bak1 = await doc("catalogBackup/backup-ring-boxes");
  check("removal saved to the public catalogue document", cat1 && cat1.deletedIds.length === 2);
  check("the backup copy is saved in the ADMIN-ONLY collection (never the public one)", bak1 && bak1.added.length === 1 && bak1.added[0].fromFolderId === "ring-boxes" && (await doc("catalog/backup-ring-boxes")) === undefined);
  // "another device": nothing local, a customer (the admin signs out first, which frees the account)
  await logout();
  await page.evaluate(() => { localStorage.removeItem("ujp_photo_patches"); localStorage.removeItem("ujp_catalog_cache"); sessionStorage.clear(); });
  await asCustomer(); await go("ring-boxes");
  check("another device (customer) no longer sees either photo", (await photoCount()) === nAll - 2, `${await photoCount()} vs ${nAll - 2}`);
  check("…and sees no Backup folder anywhere", !/Backup/i.test(await page.locator("body").innerText()));
  await go("backup-ring-boxes");
  check("…even when typing the backup folder's address", (await photoCount()) === 0 && !/Backup/i.test(await page.locator("body").innerText()));
  // another admin device sees the backup folder with the photo in it
  await page.evaluate(() => { localStorage.removeItem("ujp_customer"); sessionStorage.clear(); });
  await signIn("admin", "boss@x.in", "Boss#123");
  await page.locator(".admin-folder-item-backup").first().click(); await page.waitForTimeout(400);
  check("a fresh admin device sees the backed-up photo in the Backup folder", (await adminCards()) === 1, String(await adminCards()));
  // restoring from there brings it back for everyone
  await page.locator(".admin-photo-actions .btn-solid").first().click(); await page.waitForTimeout(600);
  const bak2 = await doc("catalogBackup/backup-ring-boxes");
  const cat2 = await doc("catalog/ring-boxes");
  check("restore empties the backup copy and adds the photo back to the public folder", bak2.added.length === 0 && cat2.added.length === 1 && /^restored-/.test(String(cat2.added[0].id)), JSON.stringify(cat2.added));
  await logout();
  await page.evaluate(() => { localStorage.removeItem("ujp_photo_patches"); sessionStorage.clear(); localStorage.removeItem("ujp_catalog_cache"); });
  await asCustomer(); await go("ring-boxes");
  check("another device now shows the restored photo again", (await photoCount()) === nAll - 1, `${await photoCount()} vs ${nAll - 1}`);

  // ---- footer live status (Firebase path) ----
  await go("");
  const syncLive = (await page.locator("[data-testid=sync-status]").innerText()).replace(/\s+/g, " ");
  check("footer shows the live connection status", /Live — /.test(syncLive), syncLive);
  await page.evaluate(() => window.dispatchEvent(new Event("offline")));
  await page.waitForTimeout(100);
  check("footer warns when the device goes offline", /Offline/.test(await page.locator("[data-testid=sync-status]").innerText()));
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await page.waitForTimeout(100);
  check("footer recovers when the device is back online", /Live — /.test(await page.locator("[data-testid=sync-status]").innerText()));

  // ---- "new version available" banner ----
  await page.route("**/version.json*", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ id: "test.1" }) }));
  await go("");
  check("no update banner while the site is the latest build", (await page.locator(".update-banner").count()) === 0);
  await page.unroute("**/version.json*");
  await page.route("**/version.json*", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ id: "test.2" }) }));
  await go("");
  await page.waitForTimeout(300);
  check("an older open copy is told a new version is available", /new version of the site is available/.test(await page.locator(".update-banner").innerText()));
  await page.unroute("**/version.json*");

  // customer directory: a number logged in once fills the form on any device
  await seed(); await go("");
  await page.locator("#cust-mobile").fill(CUST.mobile);
  await page.locator("#cust-shopName").fill(CUST.shopName); await page.locator("#cust-location").fill(CUST.location);
  await page.locator(".customer-login-submit").click(); await page.waitForTimeout(600);
  check("login saves shop name + location under the mobile number in the directory", (await doc(`customerDirectory/${CUST.mobile}`))?.shopName === CUST.shopName && (await doc(`customerDirectory/${CUST.mobile}`))?.location === CUST.location);
  await logout();
  await page.evaluate(() => { localStorage.removeItem("ujp_last_customer"); localStorage.removeItem("ujp_customer"); });
  await go("");
  await page.locator("#cust-mobile").fill(CUST.mobile); await page.waitForTimeout(500);
  check("a fresh device: typing the number fills the shop name and location from Firestore", (await page.locator("#cust-shopName").inputValue()) === CUST.shopName && (await page.locator("#cust-location").inputValue()) === CUST.location);

  // supplier purchase bill → stock, in one transaction (Firebase path)
  await seed({ ...BASE_DOCS, "inventory/ring-boxes:3": inv(200) });
  await signIn("admin", "boss@x.in", "Boss#123"); await go("admin");
  await adminTab("Inventory");
  await page.locator('[data-testid="inv-bill"]').click(); await page.waitForTimeout(300);
  const pbf = (id) => page.locator(`[data-testid="${id}"]`);
  async function fillBill(no) {
    await pbf("pb-billno").fill(no);
    await pbf("pb-name").first().fill("Magenta Diamond Box");
    await pbf("pb-qty").first().fill("2"); await pbf("pb-rate").first().fill("3.75"); await pbf("pb-amount").first().fill("1080");
    await pbf("pb-apply").click(); await page.waitForTimeout(150);
    await page.locator(".confirm-ok-btn").click(); await page.waitForTimeout(600);
  }
  const billDay = await pbf("pb-date").inputValue();
  await fillBill("A-1");
  const invAfter = await doc("inventory/ring-boxes:2");
  const billRec = await doc(`purchaseBills/${billDay}_a-1`);
  check("the bill adds 2 GR = 288 pieces to Firestore stock (400 → 688), reserved untouched", invAfter && invAfter.physical === 688 && invAfter.reserved === 0, JSON.stringify(invAfter));
  check("the bill is recorded with its rows and total in purchaseBills", billRec && billRec.billNo === "A-1" && billRec.total === 1080 && billRec.rows.length === 1 && billRec.rows[0].pieces === 288 && billRec.rows[0].key === "ring-boxes:2", JSON.stringify(billRec));
  await fillBill("A-1");
  check("applying the same bill again is refused and stock does not change", /already applied/.test(await pbf("pb-message").innerText()) && (await doc("inventory/ring-boxes:2")).physical === 688);
  // an item that is not in the catalogue is created (no photo) together with the bill
  await pbf("pb-billno").fill("A-2");
  await pbf("pb-name").first().fill("Brand New Box");
  await pbf("pb-qty").first().fill("1"); await pbf("pb-rate").first().fill("540"); await pbf("pb-amount").first().fill("540");
  await pbf("pb-make-new").click(); await page.waitForTimeout(100);
  await pbf("pb-printcount").fill("2"); await pbf("pb-printrate").fill("80"); await pbf("pb-fitcount").fill("2"); await page.waitForTimeout(150); // not in the sheet: type its counts
  await pbf("pb-apply").click(); await page.waitForTimeout(150);
  await page.locator(".confirm-ok-btn").click(); await page.waitForTimeout(900);
  const all = await dump();
  const newInvPath = Object.keys(all).find((k) => k.startsWith("inventory/") && all[k].data.physical === 144 && k !== "inventory/ring-boxes:2");
  const catDoc = all["catalog/ring-boxes"]?.data;
  const newPhoto = catDoc && (catDoc.added || []).find((a) => a.caption === "Brand New Box");
  check("a new item (no photo) is saved to the shared catalogue", newPhoto && newPhoto.noPhoto === true && newPhoto.img === "", JSON.stringify(catDoc));
  check("…its Firestore stock is 144 pieces (1 GR) and it has a retail price", newInvPath && newInvPath === `inventory/ring-boxes:${newPhoto && newPhoto.id}` && all[newInvPath].data.price > 0, JSON.stringify(newInvPath));
  check("…and its base 3.75 and wholesale price are in the admin-only collection", newPhoto && all[`wholesalePrices/ring-boxes:${newPhoto.id}`] && all[`wholesalePrices/ring-boxes:${newPhoto.id}`].data.base === 3.75 && all[`wholesalePrices/ring-boxes:${newPhoto.id}`].data.price > 0);
  const TVL = "N. Inox 1X4 Red | 3 | 11.50 | 4968\nN. Inox 1X4 Sandal | 3 | 11.50 | 4968\nN. Inox 1X4 Pink | 3 | 12 | 5184\nN. Inox 1X4 Cream | 3 | 18 | 7776\nN. Inox 1X4 Blue | 3 | 12 | 5184\nFlower Nasia Cream | 10 | 200 | 2000\nFlower Zero Blue | 10 | 320 | 3200\nFlower Zero Green | 10 | 320 | 3200\nFlower Zero Cream | 10 | 350 | 3500\nFlower Zero Pink | 10 | 320 | 3200\nFlower Zero Beet | 10 | 250 | 2500\nJazz Kamal Red | 5 | 4.95 | 3564\nZero Fitting | 43 | 40 | 1720\nInox 1X4 Fitting | 15 | 250 | 3750\nJazz Kamal Sandal | 5 | 4.95 | 3564\nArya Kamal Sandal | 5 | 5.40 | 3888\nArya Kamal Red | 5 | 5.40 | 3888";
  await pbf("pb-paste").fill("Bill No: 426\nDate: 19/12/2026\n" + TVL + "\nTotal: 66054"); await pbf("pb-paste-add").click(); await page.waitForTimeout(200);
  check("pasted header lines fill bill no., date and total", (await pbf("pb-billno").inputValue()) === "426" && (await pbf("pb-date").inputValue()) === "2026-12-19" && (await pbf("pb-printed").inputValue()) === "66054");
  check("pasting the 17 split-up lines creates 17 rows", (await pbf("pb-row").count()) === 17 && (await pbf("pb-name").first().inputValue()) === "N. Inox 1X4 Red" && (await pbf("pb-qty").first().inputValue()) === "3" && (await pbf("pb-rate").first().inputValue()) === "11.5" && (await pbf("pb-amount").first().inputValue()) === "4968");
  check("nothing is applied until the items are matched", await pbf("pb-apply").isDisabled() && (await pbf("pb-make-all-new").count()) === 1);
  await pbf("pb-make-all-new").click(); await page.waitForTimeout(150);
  // the fitting lines are not in the item sheet: type their counts (1 + 0); the other items come from the sheet
  for (const el of await pbf("pb-printcount").all()) await el.fill("1"); for (const el of await pbf("pb-printrate").all()) await el.fill("80"); for (const el of await pbf("pb-fitcount").all()) await el.fill("0"); await page.waitForTimeout(200);
  check("one tap makes all 15 real items new (the 2 fitting lines are charges); every row's figures check out (144 pcs, ₹20 rule) and the total 66054 matches", (await pbf("pb-new").count()) === 15 && (await pbf("pb-error").count()) === 0 && await pbf("pb-apply").isEnabled());
  await pbf("pb-apply").click(); await page.waitForTimeout(150);
  await page.locator(".confirm-ok-btn").click(); await page.locator(".pb-ok", { hasText: "Done" }).first().waitFor({ timeout: 15000 }).catch(() => {}); await page.waitForTimeout(300);
  const all2 = await dump();
  const bill426 = all2["purchaseBills/2026-12-19_426"]?.data;
  check("bill 426 is recorded: 15 rows (fitting lines are charges), total ₹66054, 95 GR = 13680 pieces", bill426 && bill426.rows.length === 15 && bill426.total === 66054 && bill426.rows.reduce((n, r) => n + r.pieces, 0) === 13680, JSON.stringify(bill426 && bill426.total));
  const newItems = Object.entries(all2).filter(([k]) => k.startsWith("catalog/")).flatMap(([k, v]) => ((v.data || {}).added || []).filter((x) => x.noPhoto).map((x) => ({ ...x, _f: k.slice(8) }))); // new items sit in the folder worked out from their names
  check("15 more products exist without photos, each with stock in Firestore", newItems.length === 16 && newItems.every((x) => all2[`inventory/${x._f}:${x.id}`] && all2[`inventory/${x._f}:${x.id}`].data.physical > 0));
  check("e.g. N. Inox 1X4 Cream got 432 pcs (3 GR) and base ₹19.75 per piece (18 bill rate + 1.75 fitting: the bill's own Inox 1X4 Fitting line is 250 per GR)", (() => { const it = newItems.find((x) => x.caption === "N. Inox 1X4 Cream"); return it && all2[`inventory/${it._f}:${it.id}`].data.physical === 432 && all2[`wholesalePrices/${it._f}:${it.id}`].data.base === 19.75; })());
  check("Flower Zero Blue: 320 per GR = 2.22 + Zero fitting 40 per GR (0.30) = base 2.52; the Fitting lines are charges and no item is made from them; Jazz Kamal Red keeps 4.95", (() => { const g = (c) => { const it = newItems.find((x) => x.caption === c); return it && all2[`wholesalePrices/${it._f}:${it.id}`].data.base; }; return g("Flower Zero Blue") === 2.52 && g("Zero Fitting") === undefined && g("Jazz Kamal Red") === 4.95; })());
  // ---- delete the bill and roll the stock back (one transaction) ----
  await page.locator('[data-testid="pb-rollback"]').first().click(); await page.waitForTimeout(200);
  check("the delete dialog offers to also move the 15 items the bill created to Backup (ticked)", /15 item/.test(await page.locator('[data-testid="pb-also-items"]').innerText()) && await page.locator('[data-testid="pb-also-items"] input').isChecked());
  await page.locator(".confirm-ok-btn").click(); await page.waitForTimeout(2500);
  const all3 = await dump();
  const madeIds = bill426.rows.map((r) => r.key.split(":")[1]).filter((id) => id.startsWith("new-"));
  const inPublic = Object.entries(all3).filter(([k]) => k.startsWith("catalog/")).flatMap(([, v]) => (v.data.added || []).map((x) => x.id));
  const inBackup = Object.entries(all3).filter(([k]) => k.startsWith("catalogBackup/")).flatMap(([, v]) => v.data.added || []);
  check("the 15 items created by the bill are no longer in the folders and sit in Backup instead, still as no-photo items", madeIds.length === 15 && madeIds.every((id) => !inPublic.includes(id)) && inBackup.filter((x) => x.noPhoto === true && x.img === "").length === 15, JSON.stringify([inPublic.length, inBackup.length]));
  check("rolling bill 426 back deletes the bill document and takes all 13680 pieces out again", !all3["purchaseBills/2026-12-19_426"] && bill426.rows.every((r) => all3[`inventory/${r.key}`].data.physical === 0), Object.keys(all3).filter((k) => k.startsWith("purchaseBills")).join(","));
  // ---- start from zero: every item's physical stock goes to what approved orders reserve (0 if none) ----
  await page.locator('[data-testid="inv-stock"]').click(); await page.waitForTimeout(500);
  const stockBefore = Object.entries(await dump()).filter(([k, v]) => k.startsWith("inventory/") && !k.startsWith("inventory/backup-") && v.data.physical > 0).length;
  check("the Inventory tab shows how many items still have stock", stockBefore > 0 && /item\(s\) still have stock/.test(await page.locator('[data-testid="inv-zero-summary"]').innerText()), String(stockBefore));
  await page.locator('[data-testid="inv-zero-btn"]').click(); await page.waitForTimeout(150);
  await page.locator(".confirm-ok-btn").click(); await page.waitForTimeout(2500);
  const all4 = await dump();
  const inv4 = Object.entries(all4).filter(([k]) => k.startsWith("inventory/"));
  check("after 'Set all stock to 0' every item holds only what approved orders reserve, and prices are unchanged", inv4.every(([, v]) => v.data.physical === v.data.reserved) && inv4.some(([, v]) => v.data.price > 0), JSON.stringify(inv4.filter(([, v]) => v.data.physical !== v.data.reserved).slice(0, 3)));
  await logout();

  check("no runtime errors in the browser", errs.length === 0, errs.slice(0, 2).join(" | "));
  await app.close();
  console.log(failures ? `\n${failures} CHECK(S) FAILED (${passes} passed)\n` : `\nALL ${passes} CHECKS PASSED\n`);
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error("E2E crashed:", e); process.exit(2); });
