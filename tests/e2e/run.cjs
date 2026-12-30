// End-to-end browser test. Bundles the real app, serves it, and drives it in
// headless Chromium.
//
//   node tests/e2e/run.cjs
//
// Needs `playwright` (with a Chromium browser) and `esbuild` (Vite already
// installs it). When they aren't in node_modules it also looks in the global
// install folder; set E2E_NODE_PATH to point somewhere else.
const path = require("node:path");
const fs = require("node:fs");
const { startApp, OPEN_STUB } = require("./harness.cjs");

let failures = 0;
let passes = 0;
const check = (name, ok, extra = "") => {
  if (ok) { passes++; console.log(`  ✓ ${name}`); }
  else { failures++; console.log(`  ✗ ${name} ${extra}`); }
};

(async () => {
  const app = await startApp({ backend: "local" });
  const { ROOT, BASE, browser } = app;
  const ctx = await browser.newContext({ viewport: { width: 1300, height: 1000 } });
  const page = await ctx.newPage();
  const errs = [];
  page.on("pageerror", (e) => errs.push(e.message));
  let dialogs = []; let dialogAnswer = true;
  page.on("dialog", (d) => { dialogs.push(d.message()); (dialogAnswer ? d.accept() : d.dismiss()).catch(() => {}); });
  await page.addInitScript(OPEN_STUB);

  const ls = (k) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) || "null"), k);
  const patches = async () => (await ls("ujp_photo_patches")) || {};
  const physical = async (f, id) => (await patches())?.[f]?.stock?.[String(id)];
  const orders = async () => (await ls("ujp_orders")) || [];
  const waLinks = () => page.evaluate(() => window.__opened.filter((u) => /^https:\/\/wa\.me\//.test(u)));
  const lastMsg = async () => { const u = (await waLinks()).slice(-1)[0]; return u ? decodeURIComponent(new URL(u).searchParams.get("text") || "") : null; };
  const CUST = { shopName: "Test Gold House", location: "Tirunelveli", mobile: "9876543210" };

  async function reset(stock = { "1": 1000, "2": 400, "3": 200 }, extra = {}) {
    await page.goto(BASE);
    await page.evaluate(([stock, extra]) => {
      localStorage.clear(); sessionStorage.clear(); localStorage.setItem("ujp_lang", "en");
      localStorage.setItem("ujp_photo_prices_reset_v1", "1");
      localStorage.setItem("ujp_photo_patches", JSON.stringify({ "ring-boxes": { deletedIds: [], edits: {}, prices: { "1": 8, "2": 8, "3": 8 }, added: [], stock } }));
      for (const [k, v] of Object.entries(extra)) localStorage.setItem(k, JSON.stringify(v));
    }, [stock, extra]);
  }
  async function role(r) {
    await page.evaluate(([r, c]) => {
      sessionStorage.clear(); localStorage.removeItem("ujp_customer");
      if (r === "rep") sessionStorage.setItem("ujp_salesrep_session", "Sales Rep 1");
      if (r === "admin") sessionStorage.setItem("ujp_admin_session", "true");
      if (r === "customer") localStorage.setItem("ujp_customer", JSON.stringify(c));
    }, [r, CUST]);
  }
  async function go(hash) { await page.goto(`${BASE}#/${hash}`); await page.reload(); await page.waitForTimeout(250); }
  async function addToCart(id, packs) {
    const c = page.locator(`#photo-${id}`);
    await c.locator(".qty-input").fill(String(packs)); await c.locator(".qty-input").blur();
    await c.locator(".add-to-cart-btn").click(); await page.waitForTimeout(100);
  }
  const adminTab = async (name) => { await role("admin"); await go("admin"); await page.locator(".admin-view-tab", { hasText: name }).click(); await page.waitForTimeout(200); };
  const seedApproved = (id, shop, lines) => ({ id, status: "approved", createdAt: new Date().toISOString(), shopName: shop, location: "Town", mobile: "9000011111", placedBy: "customer", salesRepName: "",
    lines: lines.map(([k, pieces, caption]) => ({ key: `ring-boxes:${k}`, folderId: "ring-boxes", photoId: k, caption, pieces })),
    reservedLines: lines.map(([k, pieces]) => ({ key: `ring-boxes:${k}`, pieces })) });

  // =====================================================================
  console.log("\n1. Cart: Total Qty shows pieces only");
  await reset(); await role("customer"); await go("ring-boxes"); await addToCart(1, 2);
  await page.locator(".cart-float").click();
  const summary = await page.locator(".cart-summary").innerText();
  check("summary reads 'Total qty: 300 pc' (no GR, no brackets)", /Total qty: 300 pc/.test(summary) && !/GR|\(/.test(summary), summary);

  console.log("\n2. Slogan lives in the footer — customers only, landing page only");
  await reset(); await go("");
  check("not signed in (landing): slogan in the footer", (await page.locator("footer .footer-slogan").count()) === 1);
  check("slogan is no longer under the header", (await page.locator(".slogan-section").count()) === 0);
  await role("customer"); await go("");
  check("customer on the home page: shown", (await page.locator("footer .footer-slogan").count()) === 1);
  await go("ring-boxes");
  check("customer on a folder page: hidden", (await page.locator(".footer-slogan").count()) === 0);
  await role("rep"); await go("");
  check("sales rep on the home page: hidden", (await page.locator(".footer-slogan").count()) === 0);
  await role("admin"); await go("");
  check("admin on the home page: hidden", (await page.locator(".footer-slogan").count()) === 0);

  console.log("\n2b. Default language");
  await reset(); await page.evaluate(() => localStorage.removeItem("ujp_lang")); await go("");
  check("first visit (nothing chosen) opens in Tamil", /வரவேற்கிறோம்/.test(await page.locator(".customer-login-title").innerText()));
  await page.locator(".lang-btn", { hasText: "EN" }).first().click(); await page.waitForTimeout(150); await page.reload(); await page.waitForTimeout(300);
  check("choosing English is remembered", (await page.locator(".customer-login-title").innerText()).trim() === "Welcome");
  await page.evaluate(() => localStorage.setItem("ujp_lang", "en"));

  console.log("\n3. Autofill — customer login");
  await reset(); await go("");
  check("first visit: form is empty, no autofill note", (await page.locator("#cust-shopName").inputValue()) === "" && (await page.locator(".customer-login-prefill").count()) === 0);
  check("fields carry browser-autofill hints", (await page.locator("#cust-shopName").getAttribute("autocomplete")) === "organization" && (await page.locator("#cust-mobile").getAttribute("autocomplete")) === "tel-national");
  await page.locator("#cust-shopName").fill(CUST.shopName); await page.locator("#cust-location").fill(CUST.location); await page.locator("#cust-mobile").fill(CUST.mobile);
  await page.locator(".customer-login-submit").click(); await page.waitForTimeout(250);
  await page.locator(".header-logout-btn").click(); await page.waitForTimeout(250);
  check("after logout the form is pre-filled with the last details", (await page.locator("#cust-shopName").inputValue()) === CUST.shopName && (await page.locator("#cust-location").inputValue()) === CUST.location && (await page.locator("#cust-mobile").inputValue()) === CUST.mobile);
  check("…with an explanatory note", (await page.locator(".customer-login-prefill").count()) === 1);
  check("the session itself is cleared (they are logged out)", (await ls("ujp_customer")) === null);
  await page.locator(".customer-login-prefill .link-btn").click();
  check("'Not you? Clear' empties the form and forgets the details", (await page.locator("#cust-shopName").inputValue()) === "" && (await ls("ujp_last_customer")) === null);
  check("mobile is the first field on the login form", (await page.locator(".customer-login-field input").first().getAttribute("id")) === "cust-mobile");
  await page.locator("#cust-mobile").fill(CUST.mobile); await page.waitForTimeout(300);
  check("typing a known mobile number fills the shop name and location", (await page.locator("#cust-shopName").inputValue()) === CUST.shopName && (await page.locator("#cust-location").inputValue()) === CUST.location);
  check("…and says so", (await page.locator('[data-testid="mobile-found"]').count()) === 1);
  await page.locator("#cust-mobile").fill("98765432"); await page.waitForTimeout(200);
  check("an incomplete number hides the note", (await page.locator('[data-testid="mobile-found"]').count()) === 0);
  await page.locator("#cust-shopName").fill("My Own Shop"); await page.locator("#cust-mobile").fill(CUST.mobile); await page.waitForTimeout(300);
  check("what the customer typed is never overwritten by the lookup", (await page.locator("#cust-shopName").inputValue()) === "My Own Shop");
  await page.locator("#cust-mobile").fill("9000000001"); await page.waitForTimeout(300);
  check("an unknown number fills nothing new", (await page.locator('[data-testid="mobile-found"]').count()) === 0);
  await page.locator("#cust-shopName").fill(""); await page.locator("#cust-mobile").fill("");
  await page.locator("#cust-shopName").fill(CUST.shopName); await page.locator("#cust-location").fill(CUST.location); await page.locator("#cust-mobile").fill(CUST.mobile);
  await page.locator(".customer-login-submit").click(); await page.waitForTimeout(250);
  await page.locator(".header-logout-btn").click(); await page.waitForTimeout(250);
  await page.reload(); await page.waitForTimeout(250);
  check("pre-fill survives a page reload", (await page.locator("#cust-mobile").inputValue()) === CUST.mobile);

  console.log("\n4. Autofill — staff cart form (known shops from past orders)");
  const past = (shop, loc, mob, id) => ({ id, status: "dispatched", createdAt: new Date().toISOString(), shopName: shop, location: loc, mobile: mob, lines: [], dispatchedLines: [] });
  await reset({ "1": 1000, "2": 400, "3": 200 }, { ujp_orders: [past("Sri Murugan Jewellers", "Tirunelveli", "9000010001", "p1"), past("Kaveri Gold Palace", "Madurai", "9000010002", "p2")] });
  await role("rep"); await go("ring-boxes"); await addToCart(1, 1);
  await page.locator(".cart-float").click();
  check("shop-name box offers the known shops", (await page.locator("#cart-known-shops option").count()) === 2 && (await page.locator("#cart-shopName").getAttribute("list")) === "cart-known-shops");
  await page.locator("#cart-shopName").fill("Sri Murugan Jewellers");
  check("typing a known shop fills its location and mobile", (await page.locator("#cart-location").inputValue()) === "Tirunelveli" && (await page.locator("#cart-mobile").inputValue()) === "9000010001");
  await page.locator("#cart-shopName").fill(""); await page.locator("#cart-location").fill("My own town"); await page.locator("#cart-mobile").fill("");
  await page.locator("#cart-shopName").fill("Kaveri Gold Palace");
  check("…but never overwrites something already typed", (await page.locator("#cart-location").inputValue()) === "My own town" && (await page.locator("#cart-mobile").inputValue()) === "9000010002");
  await page.locator("#cart-shopName").fill(""); await page.locator("#cart-location").fill(""); await page.locator("#cart-mobile").fill("");
  await page.locator("#cart-mobile").fill("90000 10001");
  check("typing a known mobile fills the shop name and location", (await page.locator("#cart-shopName").inputValue()) === "Sri Murugan Jewellers" && (await page.locator("#cart-location").inputValue()) === "Tirunelveli");
  await page.locator("#cart-shopName").fill("Brand New Shop");
  check("an unknown shop is left alone", (await page.locator("#cart-shopName").inputValue()) === "Brand New Shop");
  await role("customer"); await go("ring-boxes"); await addToCart(2, 1); await page.locator(".cart-float").click();
  check("customers never see the staff form or its suggestions", (await page.locator("#cart-known-shops").count()) === 0);

  console.log("\n5. WhatsApp messages follow the user's language");
  await reset(); await role("customer"); await go("ring-boxes"); await addToCart(1, 1);
  await page.locator(".cart-float").click(); await page.locator(".cart-order-btn").click(); await page.waitForTimeout(250);
  let msg = await lastMsg();
  check("English: order message is in English", /Shop Name: Test Gold House/.test(msg) && /Qty:/.test(msg) && /Please review and approve/.test(msg), msg);
  await go("ring-boxes"); await page.locator(".lang-btn", { hasText: "தமிழ்" }).click(); await page.waitForTimeout(200);
  await addToCart(2, 1);
  await page.locator(".cart-float").click(); await page.locator(".cart-order-btn").click(); await page.waitForTimeout(250);
  msg = await lastMsg();
  check("Tamil: labels are Tamil (shop, location, mobile, ref, qty, total, closing)", ["கடை பெயர்: Test Gold House", "இடம்: Tirunelveli", "மொபைல்: 9876543210", "ஆர்டர் எண்: #", "அளவு:", "மொத்தம்:", "நன்றி"].every((s) => msg.includes(s)), msg);
  check("Tamil: no English labels leaked in", !/Shop Name:|Location:|Qty:|Total:|Please review/.test(msg), msg);
  check("Tamil: amounts and the order ref are intact", /₹/.test(msg) && /#[A-Z0-9]{5}/.test(msg));
  const waHref = await page.locator(".banner-btn-whatsapp").getAttribute("href");
  check("'WhatsApp Us' opens with a Tamil greeting too", decodeURIComponent(waHref).includes("வணக்கம்"), waHref);
  await page.locator(".cart-close-btn").first().click(); await page.waitForTimeout(150);
  await page.locator(".lang-btn", { hasText: "EN" }).click(); await page.waitForTimeout(200);
  check("switching back gives the English greeting", decodeURIComponent(await page.locator(".banner-btn-whatsapp").getAttribute("href")).includes("Hi!"));

  console.log("\n6. Duplicate uploads are refused");
  const png = (seed) => Buffer.concat([Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64"), Buffer.from(seed)]);
  const realImg = fs.readFileSync(path.join(ROOT, "public/assets/folders/ring-boxes/crystal-round.jpg"));
  await reset(); await adminTab("Folders"); // ring-boxes is the first folder
  const upload = async (files) => { await page.locator('.admin-upload-btn input[type="file"]').setInputFiles(files); await page.waitForTimeout(500); };
  const addedCount = async () => ((await patches())["ring-boxes"]?.added || []).length;

  await upload([{ name: "IMG_2024_0001.jpg", mimeType: "image/jpeg", buffer: realImg }]);
  check("re-uploading an existing catalogue image (renamed) is blocked", (await addedCount()) === 0 && /already in the catalogue as/.test(await page.locator(".upload-notice").innerText()), await page.locator(".upload-notice").innerText().catch(() => ""));
  check("…and the message names the existing product", /Crystal Round Box/.test(await page.locator(".upload-notice").innerText()));
  await upload([{ name: "brand-new-box.png", mimeType: "image/png", buffer: png("one") }]);
  check("a genuinely new image uploads", (await addedCount()) === 1 && /1 photo\(s\) uploaded/.test(await page.locator(".upload-notice").innerText()));
  const saved = (await patches())["ring-boxes"].added[0];
  check("its content hash and file name are kept for next time", /^[0-9a-f]{64}$/.test(saved.hash) && saved.fileName === "brand-new-box.png");
  await upload([{ name: "same-picture-other-name.png", mimeType: "image/png", buffer: png("one") }]);
  check("the same picture under another name is blocked now", (await addedCount()) === 1 && /already in the catalogue/.test(await page.locator(".upload-notice").innerText()));
  await upload([{ name: "twin-a.png", mimeType: "image/png", buffer: png("two") }, { name: "twin-b.png", mimeType: "image/png", buffer: png("two") }]);
  check("two identical files in ONE selection → one added, one skipped", (await addedCount()) === 2 && /1 photo\(s\) uploaded/.test(await page.locator(".upload-notice").innerText()) && /1 duplicate\(s\) skipped/.test(await page.locator(".upload-notice").innerText()));
  await upload([{ name: "one-fresh.png", mimeType: "image/png", buffer: png("three") }, { name: "also-fresh.png", mimeType: "image/png", buffer: png("four") }]);
  check("a multi-file selection of new images uploads them all", (await addedCount()) === 4);

  dialogs = []; dialogAnswer = false;
  await upload([{ name: "crystal-round.jpg", mimeType: "image/jpeg", buffer: Buffer.concat([realImg, Buffer.from("edited")]) }]);
  check("same file NAME but a different picture → asks first", dialogs.length === 1 && /same file name/.test(dialogs[0]) && /Crystal Round Box/.test(dialogs[0]), dialogs.join("|"));
  check("…and declining skips it", (await addedCount()) === 4);
  dialogs = []; dialogAnswer = true;
  await upload([{ name: "crystal-round.jpg", mimeType: "image/jpeg", buffer: Buffer.concat([realImg, Buffer.from("edited2")]) }]);
  check("…accepting uploads it", (await addedCount()) === 5);
  dialogAnswer = true;

  console.log("\n7. Dispatch: remove and add products");
  const ordered = seedApproved("seed-1", "Dispatch Shop", [[1, 300, "Crystal Round Box"], [2, 150, "Magenta Diamond Box"]]);
  await reset({ "1": 1000, "2": 400, "3": 200 }, { ujp_orders: [ordered] });
  await adminTab("Dispatch");
  const card = page.locator(".order-card-approved");
  check("approved order is listed with both products", (await card.count()) === 1 && /Crystal Round Box/.test(await card.innerText()) && /Magenta Diamond Box/.test(await card.innerText()));
  await card.locator(".dispatch-add-input").fill("Crystal Round Box"); await page.waitForTimeout(150);
  const offered = await card.locator(".dispatch-add-name").allInnerTexts();
  check("search never offers a product that is already in the order", !offered.includes("Crystal Round Box"), offered.join("|"));
  await card.locator(".dispatch-add-input").fill("emerald"); await page.waitForTimeout(150);
  check("searching finds a product that wasn't ordered, with its free stock", (await card.locator(".dispatch-add-result").count()) === 1 && /200 PC\(s\) free/.test(await card.innerText()));
  await card.locator(".dispatch-add-result").click(); await page.waitForTimeout(150);
  check("it's added as a new row (badge, default min(150, free))", (await card.locator(".order-added-badge").count()) === 1 && (await card.locator(".order-line-added .qty-input").inputValue()) === "150");
  check("the picker no longer offers it", (await (async () => { await card.locator(".dispatch-add-input").fill("emerald"); await page.waitForTimeout(150); return (await card.locator(".dispatch-add-result").count()) === 0; })()));
  await card.locator(".dispatch-add-input").fill("");
  await card.locator(".order-line-added .qty-btn", { hasText: "+" }).click();
  check("added row steps up but stops at the free stock (150 + ½ GR → capped at 200)", (await card.locator(".order-line-added .qty-input").inputValue()) === "200");
  await card.locator(".order-line-added .qty-input").fill("201");
  check("cannot add more than the free stock (200) → error, confirm disabled", (await card.locator(".dispatch-line-error").count()) === 1 && (await card.locator("button", { hasText: "Confirm dispatch" }).isDisabled()));
  await card.locator(".order-line-added .qty-input").fill("60");
  const magentaLine = card.locator(".order-line", { hasText: "Magenta Diamond Box" }).first();
  await magentaLine.locator(".dispatch-remove", { hasText: "Remove" }).click(); await page.waitForTimeout(150);
  check("removing an ordered product marks it removed (struck through, with Undo)", /Removed from this dispatch/.test(await magentaLine.innerText()) && (await magentaLine.locator(".dispatch-remove", { hasText: "Undo" }).count()) === 1);
  await magentaLine.locator(".dispatch-remove", { hasText: "Undo" }).click(); await page.waitForTimeout(150);
  check("Undo restores the ordered quantity", (await magentaLine.locator(".qty-input").inputValue()) === "150");
  await magentaLine.locator(".dispatch-remove", { hasText: "Remove" }).click(); await page.waitForTimeout(150);
  dialogs = [];
  await card.locator("button", { hasText: "Confirm dispatch" }).click(); await page.waitForTimeout(300);
  check("Confirm dispatch asks no 'are you sure' pop-up — the tap itself confirms", dialogs.length === 0, dialogs.join("|"));
  const done = (await orders())[0];
  check("order dispatched", done.status === "dispatched");
  check("Crystal: 300 deducted (1000 → 700)", (await physical("ring-boxes", 1)) === 700);
  check("Magenta (removed): nothing deducted (stays 400)", (await physical("ring-boxes", 2)) === 400);
  check("Emerald (added): 60 deducted (200 → 140)", (await physical("ring-boxes", 3)) === 140);
  const rec = Object.fromEntries(done.dispatchedLines.map((d) => [d.photoId, d]));
  check("record: Magenta removed=true, returned 150", rec[2].removed === true && rec[2].returned === 150 && rec[2].dispatched === 0);
  check("record: Emerald added=true, ordered 0, dispatched 60", rec[3].added === true && rec[3].ordered === 0 && rec[3].dispatched === 60 && rec[3].caption === "Emerald Diamond Box");
  const hist = await page.locator(".order-card-dispatched").innerText();
  check("history shows it plainly (removed / added)", /Magenta Diamond Box: removed from dispatch/.test(hist) && /Emerald Diamond Box: dispatched 60 PC\(s\) \(added to this dispatch\)/.test(hist), hist);

  console.log("\n8. Dispatch: added products can't touch stock reserved for another order");
  await reset({ "1": 1000, "2": 400, "3": 200 }, { ujp_orders: [seedApproved("a", "Shop A", [[1, 300, "Crystal Round Box"]]), seedApproved("b", "Shop B", [[3, 150, "Emerald Diamond Box"]])] });
  await adminTab("Dispatch");
  const cardA = page.locator(".order-card-approved", { hasText: "Shop A" });
  await cardA.locator(".dispatch-add-input").fill("emerald"); await page.waitForTimeout(150);
  check("picker shows only the FREE stock (200 − 150 reserved = 50)", /50 PC\(s\) free/.test(await cardA.innerText()));
  await cardA.locator(".dispatch-add-result").click(); await page.waitForTimeout(150);
  check("its max is 50", /Max you can send: 50/.test(await cardA.innerText()));
  await cardA.locator(".order-line-added .qty-input").fill("51");
  check("51 is refused", await cardA.locator("button", { hasText: "Confirm dispatch" }).isDisabled());
  await cardA.locator(".order-line-added .qty-input").fill("50");
  await cardA.locator("button", { hasText: "Confirm dispatch" }).click(); await page.waitForTimeout(250);
  check("50 accepted; Shop B's 150 still reserved and covered", (await physical("ring-boxes", 3)) === 150 && (await orders()).find((o) => o.id === "b").status === "approved");

  console.log("\n9. Dispatch: removing everything is refused");
  await reset({ "1": 1000 }, { ujp_orders: [seedApproved("c", "Shop C", [[1, 300, "Crystal Round Box"]])] });
  await adminTab("Dispatch");
  const cardC = page.locator(".order-card-approved");
  await cardC.locator(".dispatch-remove", { hasText: "Remove" }).click(); await page.waitForTimeout(150);
  check("confirm disabled with a hint to cancel instead", (await cardC.locator("button", { hasText: "Confirm dispatch" }).isDisabled()) && /at least one quantity above 0/.test(await cardC.innerText()));

  console.log("\n10. Core flow still works");
  await reset(); await role("customer"); await go("ring-boxes"); await addToCart(1, 2);
  await page.locator(".cart-float").click(); await page.locator(".cart-order-btn").click(); await page.waitForTimeout(250);
  check("customer order → pending, stock untouched, thank-you shown", (await orders())[0].status === "pending" && (await physical("ring-boxes", 1)) === 1000 && (await page.locator(".order-success").count()) === 1);
  await adminTab("Orders");
  await page.locator("button", { hasText: "Approve" }).first().click(); await page.waitForTimeout(200);
  check("approve → reserved, physical untouched", (await orders())[0].status === "approved" && (await physical("ring-boxes", 1)) === 1000);
  await page.locator(".admin-view-tab", { hasText: "Dispatch" }).click(); await page.waitForTimeout(200);
  await page.locator("button", { hasText: "Confirm dispatch" }).click(); await page.waitForTimeout(250);
  check("dispatch → physical deducted", (await physical("ring-boxes", 1)) === 700);

  console.log("\n11. One signed-in user at a time");
  await reset(); await role("customer"); await go("");
  check("customer signed in → Sales Rep + Admin buttons locked", (await page.locator(".banner-btn:disabled").count()) === 2);
  await go("admin");
  check("admin login replaced by a 'log out first' panel naming the customer", (await page.locator(".session-blocked-card").count()) === 1 && /Test Gold House/.test(await page.locator(".session-blocked-card").innerText()) && (await page.locator('.admin-login-card input[type="email"]').count()) === 0);
  await page.locator(".session-blocked-card button").click(); await page.waitForTimeout(250);
  check("after the customer logs out the admin form appears", (await page.locator('.admin-login-card input[type="email"]').count()) === 1 && (await ls("ujp_customer")) === null);
  await role("admin"); await go("sales");
  check("admin signed in → sales-rep login blocked", /Admin/.test(await page.locator(".session-blocked-card").innerText()));
  await role(null); await go("admin");
  await page.evaluate(() => localStorage.setItem("ujp_customer", JSON.stringify({ shopName: "Late Customer", location: "Town", mobile: "9876543210" })));
  await page.locator('.admin-login-card input[type="email"]').fill("unitedjewelpack@gmail.com");
  await page.locator('.admin-login-card input[type="password"]').fill("Ujp123$");
  await page.locator(".admin-login-submit").click(); await page.waitForTimeout(400);
  check("stale form + right password is STILL refused, with an explanation", (await page.evaluate(() => sessionStorage.getItem("ujp_admin_session"))) === null && /Late Customer/.test(await page.locator(".session-blocked-card").innerText().catch(() => "")));

  console.log("\n12. Staff cart: required details, welcome strip, WhatsApp content");
  await reset(); await role("rep"); await go("ring-boxes");
  check("banner says 'Welcome Sales Rep 1'", /Welcome Sales Rep 1/.test(await page.locator(".banner-who-text").innerText()));
  await addToCart(1, 1); await page.locator(".cart-float").click();
  check("rep sees the 3 required fields and the Miscellaneous section", (await page.locator("#cart-shopName, #cart-location, #cart-mobile").count()) === 3 && (await page.locator(".cart-extra-charge").count()) === 1);
  await page.locator(".cart-order-btn").click(); await page.waitForTimeout(150);
  check("empty details → blocked with 3 errors, no order", (await page.locator(".cart-shop-details .field-error-text").count()) === 3 && (await orders()).length === 0);
  await page.locator("#cart-shopName").fill("Kaveri Gold Palace"); await page.locator("#cart-location").fill("Madurai"); await page.locator("#cart-mobile").fill("98765 12345");
  await page.locator(".cart-order-btn").click(); await page.waitForTimeout(250);
  let o2 = (await orders())[0];
  check("order placed by the rep with the typed details; stock untouched", o2.placedBy === "salesRep" && o2.salesRepName === "Sales Rep 1" && o2.mobile === "9876512345" && (await physical("ring-boxes", 1)) === 1000);
  check("message carries details + Sales Rep line", /Shop Name: Kaveri Gold Palace/.test(await lastMsg()) && /Sales Rep: Sales Rep 1/.test(await lastMsg()));
  await role("customer"); await go("");
  check("customer: 'Welcome Test Gold House'", /Welcome Test Gold House/.test(await page.locator(".banner-who-text").innerText()));

  console.log("\n13. Round off + Miscellaneous section");
  await reset();
  await page.evaluate(() => { const p = JSON.parse(localStorage.getItem("ujp_photo_patches")); p["ring-boxes"].prices["1"] = 7.33; localStorage.setItem("ujp_photo_patches", JSON.stringify(p)); });
  await role("customer"); await go("ring-boxes"); await addToCart(1, 1); await page.locator(".cart-float").click();
  const ro = await page.locator(".cart-roundoff").innerText();
  check("Amount ₹1,099.50 · Round off +₹0.50 · Total ₹1,100", /1,?099\.5/.test(ro) && /\+.*0\.5/.test(ro) && /1,?100\b/.test(await page.locator(".cart-total-row").innerText()), ro);
  check("customer does NOT see the Miscellaneous section", (await page.locator(".cart-extra-charge").count()) === 0);
  await page.locator(".cart-order-btn").click(); await page.waitForTimeout(250);
  const rm = await lastMsg();
  check("order stores total 1100 / round-off 0.5 and the message shows them", (await orders())[0].totalValue === 1100 && (await orders())[0].roundOff === 0.5 && /Round off: \+₹0\.5/.test(rm) && /— ₹1100/.test(rm), rm);

  console.log("\n13b. Admin's own orders skip the approval queue");
  await reset({ "1": 1000 }); await role("admin"); await go("ring-boxes"); await addToCart(1, 1); await page.locator(".cart-float").click();
  await page.locator("#cart-shopName").fill("Admin Counter Sale"); await page.locator("#cart-location").fill("Madurai"); await page.locator("#cart-mobile").fill("98765 12345");
  await page.locator(".cart-order-btn").click(); await page.waitForTimeout(300);
  const oa = (await orders())[0];
  check("an order placed by the admin is approved straight away and its stock is reserved", oa && oa.placedBy === "admin" && oa.status === "approved" && oa.reservedLines && oa.reservedLines.length === 1, JSON.stringify(oa && [oa.placedBy, oa.status]));
  check("the confirmation says it is already approved", /already approved/.test(await page.locator('[data-testid="order-admin-note"]').innerText().catch(() => "")));
  await reset({ "1": 1000 }); await role("admin"); await go("ring-boxes"); await addToCart(1, 1); await page.locator(".cart-float").click();
  await page.evaluate((o) => localStorage.setItem("ujp_orders", JSON.stringify([o])), seedApproved("hold", "Holds all stock", [[1, 1000, "Crystal Round Box"]])); // all the stock is reserved by another order
  await page.locator("#cart-shopName").fill("Admin No Stock"); await page.locator("#cart-location").fill("Madurai"); await page.locator("#cart-mobile").fill("98765 12345");
  await page.locator(".cart-order-btn").click(); await page.waitForTimeout(300);
  const ob = (await orders())[0];
  check("with no stock to reserve the admin's order stays pending and the message says why", ob && ob.status === "pending" && /not enough stock/.test(await page.locator('[data-testid="order-admin-note"]').innerText().catch(() => "")), JSON.stringify(ob && ob.status));

  console.log("\n13c. Admin orders are in pieces only; customers keep GR");
  await reset({ "1": 1000 }); await role("admin"); await go("ring-boxes");
  const adminCard = page.locator(".photo-card, .photo-tile").first();
  check("admin: the quantity unit beside the stepper is PCS, never GR", (await page.locator(".qty-unit").first().innerText()).trim() === "PCS" && (await page.locator(".qty-unit", { hasText: "GR" }).count()) === 0);
  const firstCard = page.locator(".photo-card, .photo-tile").first();
  await page.locator(".qty-input").first().fill("7");
  check("typing a quantity (no tap elsewhere) already activates 'Add to cart'", await page.locator(".add-to-cart-btn").first().isEnabled());
  await page.locator(".qty-input").first().fill("0"); await page.locator(".qty-input").first().blur();
  await addToCart(1, 3);
  check("admin: the cart has 3 pieces (not 450)", (await page.evaluate(() => JSON.parse(localStorage.getItem("ujp_cart"))[0])).qty === 3 && (await page.evaluate(() => JSON.parse(localStorage.getItem("ujp_cart"))[0])).pcsPerUnit === 1);
  await page.locator(".cart-float").click();
  check("admin: the cart line says 3 PC(s) with no GR", /3 PC\(s\)/.test(await page.locator(".cart-item-price").first().innerText()) && !/GR/.test(await page.locator(".cart-item-price").first().innerText()));
  await page.locator("#cart-shopName").fill("Admin Pieces"); await page.locator("#cart-location").fill("Madurai"); await page.locator("#cart-mobile").fill("98765 12345");
  await page.locator(".cart-order-btn").click(); await page.waitForTimeout(300);
  const oc = (await orders())[0];
  check("admin: ordering opens no WhatsApp (nothing opened at all)", (await waLinks()).length === 0 && (await page.evaluate(() => window.__opened.filter((u) => /about:blank|wa\.me/.test(u)).length)) === 0, JSON.stringify(await page.evaluate(() => window.__opened)));
  check("admin: the order line is 3 pieces", oc && oc.lines[0].pieces === 3, JSON.stringify(oc && oc.lines));
  await page.waitForTimeout(300);
  check("admin: after ordering the page goes to the Dispatch tab", /tab=dispatch/.test(page.url()) && (await page.locator(".admin-view-tab-active", { hasText: "Dispatch" }).count()) === 1, page.url());
  await adminTab("Dispatch"); await page.waitForTimeout(300);
  check("admin: the dispatch screen shows the order in pieces only (no GR)", /3 PC\(s\)/.test(await page.locator(".order-line-qty").first().innerText()) && !/GR/.test(await page.locator(".order-line-qty").first().innerText()) && /by 1\b/.test((await page.locator(".dispatch-line-controls .qty-btn").last().getAttribute("title")) || ""));
  await reset({ "1": 1000 }); await role("customer"); await go("ring-boxes");
  check("customer: the unit is still GR", (await page.locator(".qty-unit").first().innerText()).trim() === "GR");
  await addToCart(1, 1);
  check("customer: 1 GR is still 150 pieces", (await page.evaluate(() => JSON.parse(localStorage.getItem("ujp_cart"))[0])).qty === 1 && (await page.evaluate(() => JSON.parse(localStorage.getItem("ujp_cart"))[0])).pcsPerUnit === 150);
  await page.locator(".cart-float").click();
  await page.locator(".cart-order-btn").click(); await page.waitForTimeout(500);
  check("customer: after ordering the page goes back to the home screen", /#\/?$/.test(page.url()) && (await page.locator(".folder-grid").count()) === 1, page.url());

  console.log("\n14. Mock data loads and restores");
  await reset({ "1": 77 });
  await adminTab("Folders");
  await page.locator("button", { hasText: "Load mock data" }).click(); await page.waitForLoadState("load"); await page.waitForTimeout(500);
  check("15 sample orders + stock loaded", (await orders()).filter((x) => x.mock).length === 15 && (await physical("ring-boxes", 1)) !== 77);
  await page.locator("button", { hasText: "Remove mock data" }).click(); await page.waitForLoadState("load"); await page.waitForTimeout(500);
  check("remove restores the original stock and clears the samples", (await orders()).length === 0 && (await physical("ring-boxes", 1)) === 77 && (await ls("ujp_mock_meta")) === null);

  console.log("\n15. Inventory guard: can't clear stock that approved orders reserved");
  await reset({ "1": 1000 }, { ujp_orders: [seedApproved("g", "Guard Shop", [[1, 300, "Crystal Round Box"]])] });
  await adminTab("Inventory");
  const row = page.locator("tr", { hasText: "Crystal Round Box" }).first();
  await row.locator("button", { hasText: "Clear" }).click(); await page.waitForTimeout(200);
  check("stock unchanged and the reason is shown", (await physical("ring-boxes", 1)) === 1000 && /reserved for approved orders/.test(await row.innerText()));

  console.log("\n16. Mobile fields accept at most 10 digits");
  await reset(); await page.goto(BASE); await page.waitForTimeout(300);
  const mob = page.locator("#cust-mobile");
  await mob.fill(""); await mob.pressSequentially("98765x43210999", { delay: 5 });
  check("login form: letters dropped, capped at 10 digits", (await mob.inputValue()) === "9876543210");
  await mob.fill("+91 98765 43210");
  check("login form: pasted +91 number becomes 10 digits", (await mob.inputValue()) === "9876543210");
  await reset(); await role("rep"); await go("ring-boxes"); await addToCart(1, 1);
  await page.locator(".cart-float").click();
  const cm = page.locator("#cart-mobile");
  await cm.fill(""); await cm.pressSequentially("123456789012345", { delay: 5 });
  check("cart form: capped at 10 digits", (await cm.inputValue()) === "1234567890");
  check("header shows the logo badge, no 'UJP' text", (await page.locator("header .banner-logo").count()) === 1 && !/^UJP$/m.test(await page.locator("header").innerText()));

  console.log("\n17. Dialogs answer the keyboard (Enter = OK, Escape = Cancel)");
  await reset({ "1": 1000 }); await role("admin"); await go("admin"); await adminTab("Inventory");
  const krow = page.locator("tr", { hasText: "Crystal Round Box" }).first();
  const addIn = krow.locator(".admin-stock-adjust-input").first();
  await krow.locator('input[type="radio"]').first().check();
  await addIn.fill("25"); await addIn.press("Enter"); await page.waitForTimeout(150);
  check("Enter in the stock box opens the confirm dialog (nothing changed yet)", (await page.locator(".confirm-overlay").count()) === 1 && (await physical("ring-boxes", 1)) === 1000);
  await page.keyboard.press("Enter"); await page.waitForTimeout(250);
  check("Enter confirms the dialog: stock 1000 + 25 = 1025", (await page.locator(".confirm-overlay").count()) === 0 && (await physical("ring-boxes", 1)) === 1025);
  await krow.locator('input[type="radio"]').first().check();
  await addIn.fill("5"); await addIn.press("Enter"); await page.waitForTimeout(150);
  await page.keyboard.press("Escape"); await page.waitForTimeout(250);
  check("Escape cancels the dialog: stock stays 1025", (await page.locator(".confirm-overlay").count()) === 0 && (await physical("ring-boxes", 1)) === 1025);
  await role("rep"); await go("ring-boxes"); await addToCart(1, 1);
  await page.locator(".cart-float").click(); await page.waitForTimeout(150);
  check("cart is open", (await page.locator(".cart-panel").count()) === 1);
  await page.keyboard.press("Escape"); await page.waitForTimeout(200);
  check("Escape closes the cart", (await page.locator(".cart-panel").count()) === 0);

  console.log("\n18. Folders tab: Edit name / Edit price answer Enter and Escape");
  await reset({ "1": 1000 }); await role("admin"); await go("admin"); await adminTab("Folders");
  const fcard = page.locator(".admin-photo-card").first();
  check("first card is Crystal Round Box (id 1)", /Crystal Round Box/.test(await fcard.innerText()));
  await fcard.locator("button", { hasText: /^Edit$|Edit name/ }).first().click();
  const nameIn = fcard.locator(".admin-photo-edit input[type=text]");
  await nameIn.fill("Crystal Round Box XL"); await nameIn.press("Enter"); await page.waitForTimeout(200);
  check("Enter saves the new name", (await page.locator(".admin-photo-edit input[type=text]").count()) === 0 && /Crystal Round Box XL/.test(await page.locator(".admin-photo-card").first().innerText()));
  const fcard2 = page.locator(".admin-photo-card").first();
  await fcard2.locator("button", { hasText: /^Edit$|Edit name/ }).first().click();
  await fcard2.locator(".admin-photo-edit input[type=text]").fill("Should Not Save");
  await page.keyboard.press("Escape"); await page.waitForTimeout(200);
  check("Escape cancels the name edit", (await page.locator(".admin-photo-edit input[type=text]").count()) === 0 && !/Should Not Save/.test(await page.locator("body").innerText()));
  await fcard2.locator("button", { hasText: /edit price/i }).first().click();
  const priceIn = page.locator(".admin-photo-price-edit input");
  await priceIn.fill("12.5"); await priceIn.press("Enter"); await page.waitForTimeout(200);
  check("Enter saves the price", (await page.locator(".admin-photo-price-edit input").count()) === 0 && /12\.5/.test(await page.locator(".admin-photo-card").first().innerText()));
  await fcard2.locator("button", { hasText: /edit price/i }).first().click();
  await page.locator(".admin-photo-price-edit input").fill("99"); await page.keyboard.press("Escape"); await page.waitForTimeout(200);
  check("Escape cancels the price edit (price stays 12.5)", (await page.locator(".admin-photo-price-edit input").count()) === 0 && /12\.5/.test(await page.locator(".admin-photo-card").first().innerText()) && !/99/.test(await page.locator(".admin-photo-card").first().innerText()));

  console.log("\n19. Confirm dispatch → WhatsApp message to the customer (with GPay details)");
  await reset({ "1": 1000, "2": 400 }, { ujp_orders: [seedApproved("wd1", "Priya Jewels", [[1, 300, "Crystal Round Box"], [2, 150, "Magenta Diamond Box"]])] });
  await role("admin"); await go("admin"); await adminTab("Dispatch");
  const wcard = page.locator(".order-card, .order-item").first();
  await page.locator("button", { hasText: "Confirm dispatch" }).first().click(); await page.waitForTimeout(400);
  const wl = await waLinks();
  const wmsg = wl.length ? decodeURIComponent(wl[wl.length - 1].split("text=")[1]) : "";
  check("WhatsApp opens straight to the CUSTOMER's chat (+91 9000011111) using the saved number", wl.length === 1 && wl[0].startsWith("https://wa.me/919000011111?text="), wl.join("|"));
  check("message names the shop, order ref and says dispatched", /Hello Priya Jewels/.test(wmsg) && /has been dispatched/.test(wmsg) && /order [A-Z0-9]{3,5}|WD1/.test(wmsg), wmsg);
  check("message lists what was dispatched with pieces and a total", /Crystal Round Box/.test(wmsg) && /Magenta Diamond Box/.test(wmsg) && /300 PC/.test(wmsg) && /Total: 2 items, 450 pc/.test(wmsg), wmsg);
  check("message ends with the GPay block exactly", /Gpay\n----\nName: MOHAMED IBRAHIM\nGpay Number: 9444492852/.test(wmsg), wmsg);
  check("a 'Send dispatch details on WhatsApp' button stays on screen as a fallback", (await page.locator(".dispatch-wa-btn").count()) === 1 && (await page.locator(".dispatch-wa-btn").getAttribute("href")) === wl[0]);
  check("stock deducted once (1000 − 300 = 700)", (await physical("ring-boxes", 1)) === 700);
  await reset({ "1": 1000 }, { ujp_orders: [{ ...seedApproved("wd2", "No Phone Shop", [[1, 150, "Crystal Round Box"]]), mobile: "" }] });
  await role("admin"); await go("admin"); await adminTab("Dispatch");
  await page.locator("button", { hasText: "Confirm dispatch" }).first().click(); await page.waitForTimeout(400);
  check("no mobile on the order → dispatch still succeeds and WhatsApp opens without a number (admin picks the customer)", (await waLinks()).length === 1 && (await waLinks())[0].startsWith("https://wa.me/?text=") && (await physical("ring-boxes", 1)) === 850);

  console.log("\n20. Products with no price (or ₹0) can't be added to the cart");
  await reset({ "1": 1000, "2": 1000, "3": 1000 });
  await page.evaluate(() => { const p = JSON.parse(localStorage.getItem("ujp_photo_patches")); delete p["ring-boxes"].prices["1"]; p["ring-boxes"].prices["2"] = 0; localStorage.setItem("ujp_photo_patches", JSON.stringify(p)); });
  await role("customer"); await page.reload(); await page.waitForTimeout(300); await go("ring-boxes");
  const p1 = page.locator("#photo-1"), p2 = page.locator("#photo-2"), p3 = page.locator("#photo-3");
  check("unpriced and ₹0 products say 'Price not set' (no ₹0 / pc)", /Price not set/.test(await p1.innerText()) && /Price not set/.test(await p2.innerText()) && !/\/ pc/.test(await p1.locator(".price-label").innerText()));
  check("their add button and quantity controls are disabled", (await p1.locator(".add-to-cart-btn").isDisabled()) && (await p2.locator(".add-to-cart-btn").isDisabled()) && (await p1.locator(".qty-btn").last().isDisabled()));
  check("a priced product is still orderable", !(await p3.locator(".add-to-cart-btn").isDisabled()) || (await p3.locator(".qty-btn").last().isEnabled()));
  await addToCart(3, 1);
  check("the priced product goes into the cart; the others never do", (await page.locator(".cart-float").innerText()).includes("1") && (await page.evaluate(() => (localStorage.getItem("ujp_cart") || "").includes("ring-boxes:1"))) === false);

  console.log("\n21. Bill (PDF) + Old Balance / Total Balance on dispatch");
  const { execFileSync } = require("child_process");
  await reset({ "1": 1000, "2": 400 }, { ujp_orders: [seedApproved("wd3", "Priya Jewels", [[1, 300, "Crystal Round Box"], [2, 150, "Magenta Diamond Box"]])] });
  await role("admin"); await go("admin"); await adminTab("Dispatch");
  const bal = page.locator(".dispatch-balance-input").first();
  await bal.fill("-5");
  check("a negative old balance is refused and blocks Confirm", (await page.locator(".dispatch-line-error", { hasText: "whole number" }).count()) === 1 && (await page.locator("button", { hasText: "Confirm dispatch" }).first().isDisabled()));
  await bal.fill("500"); await bal.press("Enter");
  check("Enter inside the balance box doesn't dispatch", (await physical("ring-boxes", 1)) === 1000);
  // "Bill Caption" sits next to Confirm dispatch on the order card, before dispatching
  await page.evaluate(() => { window.__copied = null; Object.defineProperty(navigator, "clipboard", { value: { writeText: async (t) => { window.__copied = t; } }, configurable: true }); });
  const cardBtns = await page.locator(".order-card-approved button").allInnerTexts();
  check("Bill Caption button is on the order card right after Confirm dispatch", cardBtns.map((t) => t.trim()).indexOf("Bill Caption") === cardBtns.map((t) => t.trim()).indexOf("Confirm dispatch") + 1, JSON.stringify(cardBtns));
  await page.locator(".order-card-approved .dispatch-caption-btn").click(); await page.waitForTimeout(150);
  check("…and copies the caption using the old balance typed so far (before dispatching)", (await page.evaluate(() => window.__copied)) === "பழைய பில் தொகை:  ₹500\nமொத்த தொகை : ₹4100\n\nGpay\n-----\nபெயர்: MOHAMED IBRAHIM\nநம்பர்:  9444492852\n\nGpay ல்  செலுத்த  கீழேயுள்ள லிங்க்கை கிளிக் செய்யவும்: 👇\n\nupi://pay?pa=md.ibrahim1982%40oksbi&pn=MOHAMED%20IBRAHIM&am=4100.00&cu=INR&tn=UnitedJewelPackBill", await page.evaluate(() => window.__copied));
  // bill preview before confirming: the bill is drawn from the figures typed so far
  await page.locator(".order-card-approved .bill-preview-btn").click(); await page.waitForTimeout(500);
  const pv = await page.evaluate(() => { const i = document.querySelector('[data-testid="bill-preview-img"]'); return i ? { w: i.naturalWidth, h: i.naturalHeight } : null; });
  check("'Preview bill' shows a picture of the bill (before confirming)", pv && pv.w >= 1300 && pv.h >= 1800, JSON.stringify(pv));
  await page.keyboard.press("Escape"); await page.waitForTimeout(150);
  check("Escape closes the preview", (await page.locator(".bill-preview-overlay").count()) === 0);
  check("the dispatch has not happened by copying", (await physical("ring-boxes", 1)) === 1000);
  const [dl] = await Promise.all([page.waitForEvent("download"), page.locator("button", { hasText: "Confirm dispatch" }).first().click()]);
  await page.waitForTimeout(300);
  const dlPath = await dl.path();
  const pdfBytes = fs.readFileSync(dlPath);
  check("a PDF bill is produced (named Invoice-<ref>-<shop>.pdf)", pdfBytes.slice(0, 5).toString() === "%PDF-" && /^Invoice-WD3-Priya-Jewels\.pdf$/.test(dl.suggestedFilename()), dl.suggestedFilename());
  const pdfText = execFileSync("pdftotext", ["-layout", dlPath, "-"]).toString();
  check("bill shows shop, items, total 3,600, Old Balance 500 and Total Balance 4,100", /Priya Jewels/.test(pdfText) && /Crystal Round Box/.test(pdfText) && /3,600/.test(pdfText) && /Old Balance: 500/.test(pdfText) && /Total Balance: 4,100/.test(pdfText) && /Unpaid/.test(pdfText), pdfText.slice(0, 400));
  const wl3 = await waLinks();
  const wmsg3 = decodeURIComponent(wl3[wl3.length - 1].split("text=")[1]);
  check("WhatsApp message has Old Balance and Total Balance directly above the Gpay block", /Total: 2 items, 450 pc — ₹3600\n\nOld Balance: ₹500\nTotal Balance: ₹4100\n\nGpay\n----\nName: MOHAMED IBRAHIM/.test(wmsg3), wmsg3);
  check("WhatsApp bill introduces United Jewel Pack and the website, and asks to save the number", /Hello Priya Jewels,\nThis is United Jewel Pack \(jewellery packaging\)\. This message is the bill for your order\./.test(wmsg3) && /Please save this number as “United Jewel Pack”/.test(wmsg3) && /Thank you for your order! — United Jewel Pack\s*$/.test(wmsg3), wmsg3);
  check("a 'Download bill PDF' button is offered", (await page.locator(".dispatch-notify button", { hasText: "Download bill PDF" }).count()) === 1);
  await page.evaluate(() => { window.__copied = null; Object.defineProperty(navigator, "clipboard", { value: { writeText: async (t) => { window.__copied = t; } }, configurable: true }); });
  await page.locator(".dispatch-notify button", { hasText: "Bill Caption" }).click(); await page.waitForTimeout(150);
  check("'Bill Caption' copies the Tamil caption with Old Balance, Total Balance and the Gpay block", (await page.evaluate(() => window.__copied)) === "பழைய பில் தொகை:  ₹500\nமொத்த தொகை : ₹4100\n\nGpay\n-----\nபெயர்: MOHAMED IBRAHIM\nநம்பர்:  9444492852\n\nGpay ல்  செலுத்த  கீழேயுள்ள லிங்க்கை கிளிக் செய்யவும்: 👇\n\nupi://pay?pa=md.ibrahim1982%40oksbi&pn=MOHAMED%20IBRAHIM&am=4100.00&cu=INR&tn=UnitedJewelPackBill", await page.evaluate(() => window.__copied));
  check("…and the button confirms with 'Copied'", /Copied/.test(await page.locator(".dispatch-notify .dispatch-caption-btn").innerText()));
  // phone path: the browser can share files → the Share button hands PDF + message to WhatsApp together
  await reset({ "1": 1000 }, { ujp_orders: [seedApproved("wd4", "Mobile Shop", [[1, 150, "Crystal Round Box"]])] });
  await page.addInitScript(() => { window.__shared = null; navigator.canShare = () => true; navigator.share = async (d) => { window.__shared = { n: d.files.map((f) => f.name + ":" + f.type + ":" + f.size), text: d.text }; }; });
  await page.reload(); await page.waitForTimeout(300); await go("admin"); await adminTab("Dispatch");
  await page.locator("button", { hasText: "Confirm dispatch" }).first().click(); await page.waitForTimeout(400);
  await page.locator('[data-testid="share-pdf"]').click(); await page.waitForTimeout(200);
  const shared = await page.evaluate(() => window.__shared);
  check("Share sends the PDF alone (so WhatsApp keeps the caption), with a caption that starts at Old Balance and runs to the end", shared && shared.n.length === 1 && /Invoice-WD4-Mobile-Shop\.pdf:application\/pdf:\d{3,}/.test(shared.n[0]) && /^பழைய பில் தொகை:  ₹0\nமொத்த தொகை : ₹1200\n\nGpay\n-----\nபெயர்: MOHAMED IBRAHIM\nநம்பர்:  9444492852\n\nGpay ல்  செலுத்த  கீழேயுள்ள லிங்க்கை கிளிக் செய்யவும்: 👇\n\nupi:\/\/pay\?pa=md\.ibrahim1982%40oksbi&pn=MOHAMED%20IBRAHIM&am=1200\.00&cu=INR&tn=UnitedJewelPackBill$/.test(shared.text), JSON.stringify(shared));

  // ---- 22. footer status (local build) ----
  await go("");
  const syncLocal = (await page.locator("[data-testid=sync-status]").innerText()).replace(/\s+/g, " ");
  check("footer tells everyone this build keeps data on this device only", /Not connected — data on this device only/.test(syncLocal) && (await page.locator(".update-banner").count()) === 0, syncLocal);

  // ---- 23. backup folders stay hidden from customers and sales reps ----
  console.log("\n23. Backup (admin-only) folders are never shown to customers or sales reps");
  await reset();
  await page.evaluate(() => { const p = JSON.parse(localStorage.getItem("ujp_photo_patches")); p["ring-boxes"].deletedIds = [2]; localStorage.setItem("ujp_photo_patches", JSON.stringify(p)); });
  const hiddenCaption = "Crystal Round Box"; // never mind the exact item: nothing from backup may render outside admin
  await role("admin"); await go("admin"); await page.waitForTimeout(200);
  check("admin sees the Backup folder with the deleted photo", /Backup/.test(await page.locator(".admin-view, .admin-folder-tabs, body").first().innerText()));
  for (const who of ["customer", "rep"]) {
    await role(who); await go("");
    const tiles = (await page.locator(".folder-card, .folder-tile, .folder-grid").allInnerTexts()).join(" ");
    check(`${who}: home page lists no Backup folder`, !/Backup/i.test(tiles) && !/Backup/i.test(await page.locator("main, body").first().innerText().then((t) => t.split("Admin")[0] || t)));
    await go("backup-ring-boxes");
    check(`${who}: typing the backup folder's address shows no photos`, (await page.locator(".photo-card, [id^=photo-]").count()) === 0 && !/Backup/i.test(await page.locator("body").innerText()));
  }

  // ---- 24. approve link, phone layout, WhatsApp on a phone ----
  // ---- 23b. Prices tab: retail + wholesale in one form, wholesale chosen at dispatch ----
  console.log("\n23b. Prices tab: one form for retail + wholesale (folder and backup); wholesale picked at dispatch");
  await reset();
  await page.evaluate(() => { const p = JSON.parse(localStorage.getItem("ujp_photo_patches") || "{}"); p["backup-ring-boxes"] = { deletedIds: [], edits: {}, prices: {}, stock: {}, added: [{ id: "bak-t1", img: "/x.jpg", caption: "Backed Up Ring", price: 5, stock: 0, fromFolderId: "ring-boxes" }] }; localStorage.setItem("ujp_photo_patches", JSON.stringify(p)); });
  await adminTab("Prices");
  check("the Prices tab opens the form", (await page.locator('[data-testid="admin-pricing"]').count()) === 1);
  check("Prices > Folder starts on All and lists products of several folders", (await page.locator('[data-testid="pr-folder"]').inputValue()) === "" && /^All/.test(await page.locator('[data-testid="pr-folder"] option').first().innerText()) && (await page.locator('[data-testid="pr-item"] .pr-folder-tag').evaluateAll((els) => new Set(els.map((e) => e.textContent)).size)) > 1);
  await page.selectOption('[data-testid="pr-folder"]', "ring-boxes"); await page.waitForTimeout(150);
  check("the folder's backup product is in the same list (no separate Backup choice or label)", (await page.locator('[data-testid="pr-item"]', { hasText: "Backed Up Ring" }).count()) === 1 && (await page.locator(".pr-badge").count()) === 0 && !/backup/i.test(await page.locator('[data-testid="admin-pricing"] form').innerText()));
  // base price → both prices are worked out
  const counts22 = async () => { // items with no saved charges (blank in the sheet): save 4 printings at ₹80 + no fitting (₹320 per set) in the bottom panel form
    const base = await page.inputValue('[data-testid="pr-base"]');
    const items = page.locator('[data-testid="pr-item"]'); const n = await items.count();
    const was = []; for (let i = 0; i < n; i++) if (await items.nth(i).locator("input[type=checkbox]").isChecked()) was.push(i);
    await page.locator('[data-testid="pr-clear"]').click(); await page.waitForTimeout(100);
    for (let i = 0; i < n; i++) {
      const cb = items.nth(i).locator("input[type=checkbox]");
      await cb.evaluate((e) => e.click()); await page.waitForTimeout(40);
      if (await page.locator('[data-testid="pr-nocharges"]').count()) {
        for (const [f, v] of [["pq", "4"], ["pr", "80"]]) await page.locator(`[data-testid="pr-in-${f}"]`).fill(v); // fitting quantity left blank = 0
        await page.locator('[data-testid="pr-in-save"]').click(); await page.waitForTimeout(150);
      }
      await cb.evaluate((e) => e.click()); await page.waitForTimeout(40);
    }
    for (const i of was) await items.nth(i).locator("input[type=checkbox]").evaluate((e) => e.click());
    if (base !== "") await page.fill('[data-testid="pr-base"]', base);
    await page.waitForTimeout(150);
  };
  const tickFirst = async () => { // after Apply the bottom panel closes: tick the first product again
    const cb = page.locator('[data-testid="pr-item"]').first().locator("input[type=checkbox]");
    if (!(await cb.isChecked())) await cb.evaluate((e) => e.click());
    await page.waitForTimeout(250);
  };
  const tickTwo = async () => { // the first product and the backup product (the bottom panel closes after every Apply)
    await page.locator('[data-testid="pr-item"]').first().locator("input[type=checkbox]").evaluate((e) => { if (!e.checked) e.click(); });
    await page.locator('[data-testid="pr-item"]', { hasText: "Backed Up Ring" }).locator("input[type=checkbox]").evaluate((e) => { if (!e.checked) e.click(); });
    await page.waitForTimeout(250);
  };
  await page.locator('[data-testid="pr-item"]').first().locator("input[type=checkbox]").check(); // a base only gives a price for ticked products
  await page.fill('[data-testid="pr-base"]', "3.75"); await page.waitForTimeout(150);
  check("a ticked product with no saved printing & fitting charges is flagged, and no price is guessed", (await page.locator('[data-testid="pr-nocharges"]').count()) === 1 && (await page.inputValue('[data-testid="pr-retail"]')) === "", (await page.locator('[data-testid="pr-nocharges"]').count()) + " / retail=" + (await page.inputValue('[data-testid="pr-retail"]')));
  check("products with no base price or no printing & fitting charges have a red outline (and a legend explains it)", (await page.locator('[data-testid="pr-item"][data-missing="true"]').count()) > 0 && (await page.locator('[data-testid="pr-legend"]').count()) === 1);
  const png2 = { name: "n.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64") };
  const firstRow = page.locator('[data-testid="pr-item"]').first();
  const imgBefore = await firstRow.locator("img.pr-thumb").getAttribute("src");
  check("a product that already has a photo offers 'Change photo' in the Prices tab", (await firstRow.locator('[data-testid="pr-photo-add"]').count()) === 1);
  await firstRow.locator('[data-testid="pr-photo-add-input"]').setInputFiles(png2); await page.waitForTimeout(700);
  check("the new picture replaces the old one (and can be discarded)", (await firstRow.locator("img.pr-thumb").getAttribute("src")) !== imgBefore && (await firstRow.locator('[data-testid="photo-discard"]').count()) === 1);
  await firstRow.locator('[data-testid="photo-discard"]').click(); await page.waitForTimeout(200);
  check("discarding brings the old picture back", (await firstRow.locator("img.pr-thumb").getAttribute("src")) === imgBefore);
  check("Base, Retail and Wholesale boxes show a grey 0 as their hint", (await Promise.all(["pr-base", "pr-retail", "pr-wholesale"].map((id) => page.locator(`[data-testid="${id}"]`).getAttribute("placeholder")))).every((x) => x === "0"));
  const bad = (id) => page.locator(`[data-testid="${id}"]`).evaluate((e) => e.classList.contains("field-bad"));
  check("empty mandatory boxes (printing quantity, ₹ each) are highlighted red; the optional fitting quantity is not", (await bad("pr-in-pq")) && (await bad("pr-in-pr")) && !(await bad("pr-in-fq")) && !(await bad("pr-base")));
  await page.fill('[data-testid="pr-base"]', ""); await page.waitForTimeout(100);
  check("the Base box is highlighted red while a ticked product has no base price", await bad("pr-base"));
  await page.fill('[data-testid="pr-base"]', "3.75"); await page.waitForTimeout(100);
  check("the ticked product shows its charges form right in the bottom panel", (await page.locator('[data-testid="pr-inline-ch"]').count()) === 1);
  await page.locator('[data-testid="pr-in-pq"]').fill("7"); await page.locator('[data-testid="pr-in-cancel"]').click(); await page.waitForTimeout(200);
  check("Cancel on an item with no saved charges clears what was typed and un-ticks it (the panel closes)", (await page.locator('[data-testid="pr-dock"]').count()) === 0 && (await page.locator('[data-testid="pr-item"] input[type=checkbox]:checked').count()) === 0);
  await page.locator('[data-testid="pr-item"]').first().locator("input[type=checkbox]").evaluate((e) => e.click()); await page.waitForTimeout(150);
  await page.fill('[data-testid="pr-base"]', "3.75"); await page.waitForTimeout(150);
  check("ticking it again shows an empty charges form", (await page.locator('[data-testid="pr-in-pq"]').inputValue()) === "");
  await page.locator('[data-testid="pr-in-pq"]').fill("7"); await page.locator('[data-testid="pr-in-cancel"]').click(); await page.waitForTimeout(150);
  check("Cancel on a product with no saved charges drops what was typed and un-ticks it (panel closes)", (await page.locator('[data-testid="pr-dock"]').count()) === 0 && (await page.locator('[data-testid="pr-item"] input[type=checkbox]:checked').count()) === 0);
  await page.locator('[data-testid="pr-item"]').first().locator("input[type=checkbox]").evaluate((e) => e.click()); await page.waitForTimeout(150);
  await page.fill('[data-testid="pr-base"]', "3.75"); await page.waitForTimeout(100);
  check("ticking it again shows an empty form (the 7 was dropped)", (await page.locator('[data-testid="pr-in-pq"]').inputValue()) === "");
  for (const [f, v] of [["pq", "4"], ["pr", "80"]]) await page.locator(`[data-testid="pr-in-${f}"]`).fill(v); // fitting quantity left blank = 0
  await page.locator('[data-testid="pr-in-save"]').click(); await page.waitForTimeout(300);
  check("saving there shows a green tick and fills the prices from the base", (await page.locator('[data-testid="pr-in-ok"]').count()) === 1 && (await page.inputValue('[data-testid="pr-retail"]')) === "10", (await page.inputValue('[data-testid="pr-retail"]')));
  await counts22();
  check("typing only the base price 3.75 fills retail ₹10 and wholesale ₹7.80 (rounded up to 5 paise)", (await page.inputValue('[data-testid="pr-retail"]')) === "10" && (await page.inputValue('[data-testid="pr-wholesale"]')) === "7.8", (await page.inputValue('[data-testid="pr-retail"]')) + "/" + (await page.inputValue('[data-testid="pr-wholesale"]')) + " rows=" + (await page.locator('[data-testid="pr-ch-row"]').count()) + " nocharges=" + (await page.locator('[data-testid="pr-nocharges"]').count()) + " ticked=" + (await page.locator('[data-testid="pr-item"] input[type=checkbox]:checked').count()) + " " + (await page.locator('[data-testid="pr-nocharges"]').allInnerTexts()).join("|"));
  await page.locator(".pr-calc summary").evaluate((e) => e.click());
  check("the exact figures are shown under Formula settings", /retail 9\.9756, wholesale 7\.7934/.test(await page.locator('[data-testid="pr-calc-exact"]').innerText()));
  await page.locator(".pr-calc summary").evaluate((e) => e.click());
  await page.fill('[data-testid="pr-base"]', "");
  // something ticked but nothing typed: the message says what is missing for it
  await page.locator('[data-testid="pr-clear"]').click(); await page.waitForTimeout(100);
  await page.locator('[data-testid="pr-item"]').nth(30).locator("input[type=checkbox]").check(); await page.waitForTimeout(150);
  await page.locator('[data-testid="pr-apply"]').click(); await page.waitForTimeout(150);
  check("ticked but nothing typed: the message names the product and asks for its base price", /Nothing to apply for .+Type the base price in the Base box/.test(await page.locator('[data-testid="pr-msg"]').innerText()), await page.locator('[data-testid="pr-msg"]').innerText());
  // the bottom panel only opens when a product is ticked
  await page.locator('[data-testid="pr-clear"]').click().catch(() => {}); await page.waitForTimeout(100);
  check("nothing ticked → the bottom panel (base, retail, wholesale, Apply) is not shown", (await page.locator('[data-testid="pr-dock"]').count()) === 0);
  await page.locator('[data-testid="pr-item"]').first().locator("input[type=checkbox]").evaluate((e) => e.click()); await page.waitForTimeout(150);
  check("ticking a product opens the bottom panel", (await page.locator('[data-testid="pr-dock"]').count()) === 1);
  await page.fill('[data-testid="pr-retail"]', "10"); await page.fill('[data-testid="pr-wholesale"]', "12");
  check("wholesale above retail shows a warning", (await page.locator('[data-testid="pr-warn"]').count()) === 1);
  await page.fill('[data-testid="pr-wholesale"]', "7");
  // tick ONE normal product and the backup product, then apply both prices
  await page.locator('[data-testid="pr-item"]').first().locator("input[type=checkbox]").check();
  await page.locator('[data-testid="pr-item"]', { hasText: "Backed Up Ring" }).locator("input[type=checkbox]").check();
  await page.fill('[data-testid="pr-retail"]', "10"); await page.fill('[data-testid="pr-wholesale"]', "7"); // typed after ticking: ticking a product that has prices fills the boxes with them
  check("the button says how many products it will change", /Apply to 2 products/.test(await page.locator('[data-testid="pr-apply"]').innerText()));
  // the price boxes and the Apply button stay on screen while the long list is scrolled
  await page.locator('[data-testid="pr-item"]').last().scrollIntoViewIfNeeded(); await page.waitForTimeout(150);
  const dockBox = await page.locator('[data-testid="pr-dock"]').boundingBox(); const vp = page.viewportSize();
  check("the base/retail/wholesale boxes and Apply stay visible at the bottom of the screen while scrolling the list", dockBox && dockBox.y >= 0 && dockBox.y + dockBox.height <= vp.height + 1 && (await page.locator('[data-testid="pr-apply"]').isVisible()), JSON.stringify([dockBox, vp]));
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.locator('[data-testid="pr-apply"]').click(); await page.waitForTimeout(300);
  check("after Apply the bottom panel hides itself and the result message stays", (await page.locator('[data-testid="pr-dock"]').count()) === 0 && /set on 2 products/.test(await page.locator('[data-testid="pr-msg"]').innerText()));
  check("a summary says what was set", /retail ₹10 and wholesale ₹7 set on 2 products\./.test(await page.locator('[data-testid="pr-msg"]').innerText()), await page.locator('[data-testid="pr-msg"]').innerText());
  const whMap = await ls("ujp_wholesale_v1");
  const whKeys = Object.keys(whMap || {});
  check("wholesale saved for exactly those two products (folder + backup)", whKeys.length === 2 && whKeys.includes("backup-ring-boxes:bak-t1") && whKeys.every((k) => whMap[k].price === 7), JSON.stringify(whMap));
  const paP = await patches();
  const nKey = whKeys.find((k) => k.startsWith("ring-boxes:"));
  const nId = nKey.split(":")[1];
  check("retail price set on the folder product AND on its backup copy", paP["ring-boxes"].prices[nId] === 10 && paP["backup-ring-boxes"].added[0].price === 10, JSON.stringify([paP["ring-boxes"].prices, paP["backup-ring-boxes"].added[0].price]));
  // base price only: both prices come from the formula and the base is kept (admin only)
  await tickTwo();
  await page.fill('[data-testid="pr-base"]', "4.75"); await page.waitForTimeout(150); await counts22();
  check("base 4.75 → retail ₹11.70 and wholesale ₹9.15", (await page.inputValue('[data-testid="pr-retail"]')) === "11.7" && (await page.inputValue('[data-testid="pr-wholesale"]')) === "9.15");
  await page.locator('[data-testid="pr-apply"]').click(); await page.waitForTimeout(300);
  const whB = await ls("ujp_wholesale_v1"); const pbB = await patches();
  check("the base price is saved with the wholesale price, and retail is on the folder and backup product", whB[nKey].price === 9.15 && whB[nKey].base === 4.75 && whB["backup-ring-boxes:bak-t1"].base === 4.75 && pbB["ring-boxes"].prices[nId] === 11.7 && pbB["backup-ring-boxes"].added[0].price === 11.7, JSON.stringify(whB));
  check("the list shows the base price column", /₹4\.75/.test(await page.locator('[data-testid="pr-item"]').first().innerText()));
  // ---- ticking a product that already has prices fills the boxes at the bottom with them ----
  const firstItem = page.locator('[data-testid="pr-item"]').first();
  await firstItem.locator("input[type=checkbox]").evaluate(e=>e.click()); await page.waitForTimeout(250);
  check("ticking a product with prices fills base 4.75, retail 11.7 and wholesale 9.15 (not recalculated over them)", (await page.inputValue('[data-testid="pr-base"]')) === "4.75" && (await page.inputValue('[data-testid="pr-retail"]')) === "11.7" && (await page.inputValue('[data-testid="pr-wholesale"]')) === "9.15");
  // Clear un-ticks the products and empties the boxes at the bottom
  const cbx = () => firstItem.locator("input[type=checkbox]");
  const tick = async () => { if (!(await cbx().isChecked())) await cbx().evaluate((e) => e.click()); await page.waitForTimeout(250); };
  await page.locator('[data-testid="pr-clear"]').click(); await page.waitForTimeout(200);
  check("Clear un-ticks the product and closes the bottom panel", (await page.locator('[data-testid="pr-dock"]').count()) === 0 && !(await cbx().isChecked()));
  await tick();
  check("ticking again opens the panel with the product's saved prices (nothing stale from before): 4.75 / 11.7 / 9.15", (await page.inputValue('[data-testid="pr-base"]')) === "4.75" && (await page.inputValue('[data-testid="pr-retail"]')) === "11.7" && (await page.inputValue('[data-testid="pr-wholesale"]')) === "9.15");
  await page.fill('[data-testid="pr-base"]', "9"); await page.locator('[data-testid="pr-clear"]').click(); await page.waitForTimeout(150);
  await tick();
  check("a base typed before Clear does not come back after ticking again", (await page.inputValue('[data-testid="pr-base"]')) === "4.75");
  await cbx().evaluate((e) => e.click()); await page.waitForTimeout(150);
  check("un-ticking the only product closes the bottom panel", (await page.locator('[data-testid="pr-dock"]').count()) === 0);
  await tick();
  const vpBefore = page.viewportSize();
  await page.setViewportSize({ width: 360, height: 740 }); await page.waitForTimeout(200);
  await page.evaluate(() => { document.querySelector('[data-testid="pr-apply"]').textContent = "12 பொருட்களுக்குப் பயன்படுத்து"; }); // the longest (Tamil) label
  const ab = await page.locator('[data-testid="pr-apply"]').boundingBox(); const cb = await page.locator('[data-testid="pr-clear"]').boundingBox();
  check("on a 360px phone the Apply and Clear buttons stay fully on screen", ab && cb && ab.x >= 0 && ab.x + ab.width <= 360 && cb.x >= 0 && cb.x + cb.width <= 360, JSON.stringify([ab, cb]));
  await page.setViewportSize(vpBefore || { width: 1280, height: 800 }); await page.waitForTimeout(150);
  // ---- typing a base calculates retail and wholesale for each ticked item with ITS printing & fitting counts (no tick box) ----
  check("there is no fitting tick box any more", (await page.locator('[data-testid="pr-addfit"]').count()) === 0);
  await page.fill('[data-testid="pr-base"]', "5"); await page.waitForTimeout(150); await counts22();
  check("typing base 5 fills retail 12.15 and wholesale 9.5 (ring: 2 printings + 2 fittings)", (await page.inputValue('[data-testid="pr-retail"]')) === "12.15" && (await page.inputValue('[data-testid="pr-wholesale"]')) === "9.5", (await page.inputValue('[data-testid="pr-retail"]')) + "/" + (await page.inputValue('[data-testid="pr-wholesale"]')));
  await page.locator('[data-testid="pr-apply"]').click(); await page.waitForTimeout(300);
  const whF = await ls("ujp_wholesale_v1"); const paF = await patches();
  check("applied: base 5 as typed, wholesale 9.5 and retail 12.15 from the formula", whF[nKey].base === 5 && whF[nKey].price === 9.5 && paF["ring-boxes"].prices[nId] === 12.15, JSON.stringify([whF[nKey], paF["ring-boxes"].prices[nId]]));
  await tickFirst();
  await page.fill('[data-testid="pr-base"]', "4.75"); await page.waitForTimeout(150); await counts22(); await page.locator('[data-testid="pr-apply"]').click(); await page.waitForTimeout(300); // put the 4.75 base back for the next steps
  // retail only: wholesale and base stay
  await tickFirst();
  await page.fill('[data-testid="pr-base"]', ""); await page.fill('[data-testid="pr-retail"]', "12"); await page.fill('[data-testid="pr-wholesale"]', "");
  await page.locator('[data-testid="pr-apply"]').click(); await page.waitForTimeout(300);
  const wh2 = await ls("ujp_wholesale_v1"); const pbp = await patches();
  check("an empty wholesale box leaves the wholesale and base prices alone; retail is updated", wh2[nKey].price === 9.15 && wh2[nKey].base === 4.75 && pbp["ring-boxes"].prices[nId] === 12);
  // recalculate from the saved base, with the item sheet's printing / fitting charges
  const arya = page.locator('[data-testid="pr-item"]', { hasText: "Arya Ring(Beet)" }).first();
  await arya.locator("input[type=checkbox]").check(); await page.waitForTimeout(150);
  await page.fill('[data-testid="pr-base"]', "5"); await page.waitForTimeout(200); // sheet: Arya Ring = 2 printings + 2 fittings at ₹80
  await page.locator('[data-testid="pr-apply"]').click(); await page.waitForTimeout(300);
  await arya.locator("input[type=checkbox]").evaluate((e) => { if (!e.checked) e.click(); }); await page.waitForTimeout(200);
  await page.fill('[data-testid="pr-base"]', ""); await page.fill('[data-testid="pr-retail"]', ""); await page.fill('[data-testid="pr-wholesale"]', "1");
  await page.locator('[data-testid="pr-apply"]').click(); await page.waitForTimeout(300);
  const whR0 = await ls("ujp_wholesale_v1");
  check("setup: Arya Ring(Beet) has base 5 and a wrong wholesale of 1", whR0["ring-boxes:5"] && whR0["ring-boxes:5"].base === 5 && whR0["ring-boxes:5"].price === 1, JSON.stringify(whR0["ring-boxes:5"]));
  await page.locator('[data-testid="pr-recalc"]').click(); await page.waitForTimeout(200);
  check("the recalculate plan counts the products with a saved base and sheet charges", /will get new retail and wholesale/.test(await page.locator('[data-testid="pr-recalc-plan"]').innerText()), await page.locator('[data-testid="pr-recalc-plan"]').innerText());
  await page.locator('[data-testid="pr-recalc-confirm"]').click(); await page.waitForTimeout(400);
  const whR1 = await ls("ujp_wholesale_v1"); const paR = await patches();
  check("recalculated from the saved base 5: wholesale 9.5 and retail 12.15; the base is unchanged", whR1["ring-boxes:5"].price === 9.5 && whR1["ring-boxes:5"].base === 5 && paR["ring-boxes"].prices["5"] === 12.15, JSON.stringify([whR1["ring-boxes:5"], paR["ring-boxes"] && paR["ring-boxes"].prices["5"]]));
  check("a product with no counts in the sheet (Crystal Round Box) was left alone", whR1[nKey].price === whR0[nKey].price, JSON.stringify([whR0[nKey], whR1[nKey]]));
  // edit an item's printing & fitting charges on screen: they are used straight away, and can be reset
  await page.fill('[data-testid="pr-search"]', "Arya Ring(Beet)"); await page.waitForTimeout(200);
  await page.locator('[data-testid="pr-item"]', { hasText: "Arya Ring(Beet)" }).first().locator("input[type=checkbox]").evaluate((e) => e.click()); await page.waitForTimeout(150);
  await page.locator('[data-testid="pr-in-change"]').click(); await page.waitForTimeout(100);
  const chRow = page.locator('[data-testid="pr-inline-ch"]');
  check("the bottom form shows the sheet's values for Arya Ring(Beet): 2, 80, 2, 80", (await chRow.locator('[data-testid="pr-in-pq"]').inputValue()) === "2" && (await chRow.locator('[data-testid="pr-in-pr"]').inputValue()) === "80" && (await chRow.locator('[data-testid="pr-in-fq"]').inputValue()) === "2");
  await chRow.locator('[data-testid="pr-in-pq"]').fill("1"); await chRow.locator('[data-testid="pr-in-pr"]').fill("5");
  await chRow.locator('[data-testid="pr-in-fq"]').fill("0");
  await chRow.locator('[data-testid="pr-in-save"]').click(); await page.waitForTimeout(250);
  check("a green tick \"Saved\" appears next to that item's Save button", (await chRow.locator('[data-testid="pr-in-ok"]').count()) === 1 && /Saved/.test(await chRow.locator('[data-testid="pr-in-ok"]').innerText()));
  check("saving the charges keeps them in this browser", JSON.stringify((await ls("ujp_item_charges_v1")).aryaringbeet) === JSON.stringify({ name: "Arya Ring(Beet)", pq: 1, pr: 5, fq: 0, fr: 5 }), JSON.stringify(await ls("ujp_item_charges_v1")));
  await page.waitForTimeout(100);
  await page.fill('[data-testid="pr-base"]', "5.0"); await page.waitForTimeout(200);
  // base 5: 720 × 1.07 = 770.4 + 5 = 775.4 → retail ×1.6 ÷ 144 = 8.616 → 8.65, wholesale ×1.25 ÷ 144 = 6.73 → 6.75
  check("the edited charges (1 printing at ₹5, no fitting) are used: retail 8.65, wholesale 6.75", (await page.inputValue('[data-testid="pr-retail"]')) === "8.65" && (await page.inputValue('[data-testid="pr-wholesale"]')) === "6.75", (await page.inputValue('[data-testid="pr-retail"]')) + "/" + (await page.inputValue('[data-testid="pr-wholesale"]')));
  // Cancel: typed-but-unsaved values are dropped and the form of an item with charges closes
  await page.locator('[data-testid="pr-in-pq"]').fill("9"); await page.locator('[data-testid="pr-in-cancel"]').click(); await page.waitForTimeout(150);
  check("Cancel closes the form without saving the typed number", (await page.locator('[data-testid="pr-in-pq"]').count()) === 0 && /printing 1, fitting 0/.test(await page.locator('[data-testid="pr-inline-have"]').innerText()), await page.locator('[data-testid="pr-inline-have"]').innerText());
  await page.locator('[data-testid="pr-in-change"]').click(); await page.waitForTimeout(100);
  await chRow.locator('[data-testid="pr-in-reset"]').click(); await page.waitForTimeout(250);
  check("reset goes back to the built-in list (2, 80, 2, 80) and removes the saved copy", (await chRow.locator('[data-testid="pr-in-pq"]').inputValue()) === "2" && !(await ls("ujp_item_charges_v1")).aryaringbeet);
  await page.locator('[data-testid="pr-clear"]').click(); await page.fill('[data-testid="pr-search"]', ""); await page.waitForTimeout(150);
  // the recalculation also refreshed Crystal Round Box (it has charges now): put its retail price of 12 back for the dispatch tests
  await page.fill('[data-testid="pr-search"]', ""); await page.waitForTimeout(150);
  await page.locator('[data-testid="pr-item"]').first().locator("input[type=checkbox]").check(); await page.waitForTimeout(150);
  await page.fill('[data-testid="pr-base"]', ""); await page.fill('[data-testid="pr-retail"]', "12"); await page.fill('[data-testid="pr-wholesale"]', "");
  await page.locator('[data-testid="pr-apply"]').click(); await page.waitForTimeout(300);
  // dispatch: retail by default, wholesale on request
  const oId = nId === "1" ? "2" : "1";
  await page.evaluate(([a, b]) => { const mk = (id, shop, k) => ({ id, status: "approved", createdAt: new Date().toISOString(), shopName: shop, location: "Town", mobile: "9000011111", placedBy: "customer", salesRepName: "", lines: [{ key: `ring-boxes:${k}`, folderId: "ring-boxes", photoId: k, caption: "Item " + k, pieces: 150 }], reservedLines: [{ key: `ring-boxes:${k}`, pieces: 150 }] }); localStorage.setItem("ujp_orders", JSON.stringify([mk("wha", "Shop Priced", a), mk("whb", "Shop Unpriced", b)])); }, [nId, oId]);
  await adminTab("Dispatch");
  await page.evaluate(() => { window.__copied = null; Object.defineProperty(navigator, "clipboard", { value: { writeText: async (t) => { window.__copied = t; } }, configurable: true }); });
  const whCardA = page.locator(".order-card-approved", { hasText: "Shop Priced" });
  const whCardB = page.locator(".order-card-approved", { hasText: "Shop Unpriced" });
  check("every approved order has a Retail / Wholesale choice, Retail selected by default", (await whCardA.locator('[data-testid="pricelist"] input:checked').getAttribute("value")) === "retail");
  await whCardA.locator(".dispatch-caption-btn").click(); await page.waitForTimeout(150);
  const cpA1 = (await page.evaluate(() => window.__copied)) || ("nId=" + nId + " card=" + (await whCardA.innerText()).replace(/\s+/g, " ").slice(0, 400)); check("retail bill: 150 pcs × ₹12 = ₹1800", /மொத்த தொகை : ₹1800\n/.test(cpA1), cpA1);
  await whCardA.locator('[data-testid="pricelist"] input[value="wholesale"]').check(); await page.waitForTimeout(150);
  await whCardA.locator(".dispatch-caption-btn").click(); await page.waitForTimeout(150);
  check("wholesale bill: 150 pcs × ₹9.15 = ₹1372.50, rounded to ₹1373", /மொத்த தொகை : ₹1373\n/.test(await page.evaluate(() => window.__copied)));
  check("no warning when the wholesale price exists", (await whCardA.locator('[data-testid="pricelist-missing"]').count()) === 0);
  await whCardB.locator(".dispatch-caption-btn").click(); await page.waitForTimeout(150);
  const retailB = await page.evaluate(() => window.__copied);
  await whCardB.locator('[data-testid="pricelist"] input[value="wholesale"]').check(); await page.waitForTimeout(150);
  check("a product with no wholesale price → warning, and retail is used for it", (await whCardB.locator('[data-testid="pricelist-missing"]').count()) === 1);
  await whCardB.locator(".dispatch-caption-btn").click(); await page.waitForTimeout(150);
  check("…so that bill is the same as the retail one", (await page.evaluate(() => window.__copied)) === retailB);
  await whCardA.locator('[data-testid="pricelist"] input[value="wholesale"]').check();
  await whCardA.locator(".bill-preview-btn").click(); await page.waitForTimeout(500);
  check("Preview bill works with the wholesale list chosen", (await page.locator('[data-testid="bill-preview-img"]').count()) === 1);
  await page.keyboard.press("Escape");
  check("every dispatch line has a 'Rate ₹ / pc' box showing the price-list rate", (await whCardA.locator('[data-testid="dispatch-rate-input"]').count()) >= 1 && Number(await whCardA.locator('[data-testid="dispatch-rate-input"]').first().getAttribute("placeholder")) > 0);
  await whCardA.locator(".dispatch-caption-btn").click(); await page.waitForTimeout(150);
  const beforeRate = await page.evaluate(() => window.__copied);
  await whCardA.locator('[data-testid="dispatch-rate-input"]').first().fill("7.25"); await page.waitForTimeout(150);
  await whCardA.locator(".dispatch-caption-btn").click(); await page.waitForTimeout(150);
  const afterRate = await page.evaluate(() => window.__copied);
  check("typing a rate changes the bill (wholesale list still chosen)", afterRate !== beforeRate, beforeRate + " ⟶ " + afterRate);
  await whCardA.locator('[data-testid="dispatch-rate-input"]').first().fill(""); await page.waitForTimeout(100);
  await whCardA.locator(".dispatch-caption-btn").click(); await page.waitForTimeout(150);
  check("clearing the rate goes back to the price list", (await page.evaluate(() => window.__copied)) === beforeRate);
  // customers never see the wholesale price or the Prices tab
  await role("customer"); await go("ring-boxes");
  check("customers see no wholesale price anywhere", !/wholesale/i.test(await page.locator("body").innerText()));

  console.log("\n24. Approve link in the order message; phone behaviour");
  await reset(); await role("customer"); await go("ring-boxes"); await addToCart(1, 1);
  await page.locator(".cart-float").click(); await page.locator(".cart-order-btn").click(); await page.waitForTimeout(300);
  const placed = (await orders())[0];
  const mA = await lastMsg();
  check("order message ends with a link that opens this order for the admin", mA.includes(`#/admin?order=${placed.id}`) && /Approve this order: https?:\/\//.test(mA), mA);
  await reset(); await role("customer"); await go("ring-boxes"); await addToCart(1, 1); await page.locator(".cart-float").click();
  check("cart button text is 'Order' (no 'Place')", /^\s*Order\s*$/.test(await page.locator(".cart-order-btn").innerText()), await page.locator(".cart-order-btn").innerText());
  // the admin opens that link
  await reset({ "1": 1000, "2": 400, "3": 200 }, { ujp_orders: [{ id: "link-1", status: "pending", createdAt: new Date().toISOString(), shopName: "Link Shop", location: "Town", mobile: "9000011111", placedBy: "customer", salesRepName: "", lines: [{ key: "ring-boxes:1", folderId: "ring-boxes", photoId: 1, caption: "Crystal Round Box", pieces: 150 }] }, { id: "link-2", status: "dispatched", createdAt: new Date().toISOString(), shopName: "Old Shop", location: "Town", mobile: "9000011111", placedBy: "customer", salesRepName: "", lines: [{ key: "ring-boxes:1", folderId: "ring-boxes", photoId: 1, caption: "Crystal Round Box", pieces: 150 }] }] });
  await role("admin"); await go("admin?order=link-1");
  check("approve link opens the Orders tab with that order highlighted", (await page.locator(".admin-view-tab-active", { hasText: "Orders" }).count()) === 1 && (await page.locator("#order-link-1.order-card-focus").count()) === 1);
  await go("admin?order=link-2");
  check("a link to an order that is no longer pending says so", /isn't waiting for approval/.test(await page.locator(".admin-orders").innerText()));
  // the approve link opens in a NEW tab of the same browser: the signed-in tab takes it over
  await go("admin");
  const pb = await page.context().newPage();
  await pb.goto(`${BASE}#/admin?order=link-1`); await pb.waitForTimeout(900);
  check("approve link in a new tab: that tab steps aside ('Opened in your other tab')", (await pb.locator(".handover").count()) === 1);
  check("…and the signed-in tab jumps to the Orders tab with that order highlighted", (await page.locator(".admin-view-tab-active", { hasText: "Orders" }).count()) === 1 && (await page.locator("#order-link-1.order-card-focus").count()) === 1 && /order=link-1/.test(page.url()));
  await pb.locator(".handover button").click(); await pb.waitForTimeout(200);
  check("'Open here instead' lets the new tab continue (to the admin login)", (await pb.locator(".handover").count()) === 0 && (await pb.locator("input[type=password]").count()) >= 1);
  await pb.close();
  await go("admin");
  check("plain admin address still opens on the Folders tab", (await page.locator(".admin-view-tab-active", { hasText: "Folders" }).count()) === 1);

  // phone
  const mctx = await browser.newContext({
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
  });
  const mp = await mctx.newPage();
  await mp.route("https://wa.me/**", (r) => r.fulfill({ contentType: "text/html", body: "<title>wa</title>whatsapp" }));
  await mp.addInitScript(OPEN_STUB);
  await mp.goto(BASE);
  await mp.evaluate(([c]) => {
    localStorage.clear(); sessionStorage.clear(); localStorage.setItem("ujp_lang", "en");
    localStorage.setItem("ujp_photo_prices_reset_v1", "1");
    localStorage.setItem("ujp_photo_patches", JSON.stringify({ "ring-boxes": { deletedIds: [], edits: {}, prices: { "1": 8 }, added: [], stock: { "1": 1000 } } }));
    localStorage.setItem("ujp_customer", JSON.stringify(c));
  }, [CUST]);
  await mp.goto(`${BASE}#/ring-boxes`); await mp.reload(); await mp.waitForTimeout(300);
  await mp.locator("#photo-1 .qty-input").fill("1"); await mp.locator("#photo-1 .qty-input").blur();
  await mp.locator("#photo-1 .add-to-cart-btn").click(); await mp.waitForTimeout(100);
  await mp.locator(".cart-float").click(); await mp.waitForTimeout(200);
  const clr = await mp.locator(".cart-footer-actions .btn-ghost").boundingBox();
  const ord = await mp.locator(".cart-order-btn").boundingBox();
  check("phone: Clear cart and Order sit on the same line", Math.abs(clr.y - ord.y) < 4 && clr.x + clr.width <= ord.x + 1 && ord.x + ord.width <= 390, JSON.stringify([clr, ord]));
  await mp.locator(".cart-order-btn").click(); await mp.waitForTimeout(250);
  const mOpened = await mp.evaluate(() => window.__opened || []);
  check("phone: no blank pop-up tab is opened (that is what stopped WhatsApp opening)", !mOpened.includes("about:blank"), JSON.stringify(mOpened));
  check("phone: a real 'Open WhatsApp' button is shown", (await mp.locator("a.order-open-wa[href^='https://wa.me/']").count()) === 1);
  const waBtn = mp.locator("a.order-open-wa");
  check("phone: the WhatsApp button is short ('Send on WhatsApp') and fits the screen", (await waBtn.innerText()).trim() === "Send on WhatsApp" && (await waBtn.boundingBox()).width < 300, (await waBtn.innerText()));
  await mp.waitForTimeout(900);
  check("phone: this tab is taken to the WhatsApp link", /^https:\/\/wa\.me\//.test(mp.url()), mp.url());
  // admin tabs on a phone
  await mp.goto(BASE); await mp.evaluate(() => { sessionStorage.setItem("ujp_admin_session", "true"); localStorage.removeItem("ujp_customer"); });
  await mp.goto(`${BASE}#/admin`); await mp.reload(); await mp.waitForTimeout(400);
  const tabs = await mp.locator(".admin-view-tab").evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.y), Math.round(r.right)]; }));
  check("phone: all admin tabs (incl. Dispatch) are on one row inside the screen", tabs.length === 5 && new Set(tabs.map((t) => t[0])).size === 1 && Math.max(...tabs.map((t) => t[1])) <= 390, JSON.stringify(tabs));
  // dispatch on a phone: tap Confirm → in-page OK → the share sheet opens with the PDF and the details as its caption
  await mp.addInitScript(() => { window.__shared = null; navigator.canShare = () => true; navigator.share = async (d) => { window.__shared = { n: d.files.map((f) => f.name + ":" + f.type), text: d.text }; }; });
  await mp.goto(BASE);
  await mp.evaluate((o) => { localStorage.setItem("ujp_orders", JSON.stringify([o])); sessionStorage.setItem("ujp_admin_session", "true"); }, seedApproved("wm1", "Mobile Shop", [[1, 150, "Crystal Round Box"]]));
  await mp.goto(`${BASE}#/admin`); await mp.reload(); await mp.waitForTimeout(400);
  await mp.locator(".admin-view-tab", { hasText: "Dispatch" }).click(); await mp.waitForTimeout(200);
  await mp.locator("button", { hasText: "Confirm dispatch" }).first().click(); await mp.waitForTimeout(250);
  await mp.waitForTimeout(700);
  check("phone: no pop-up or dialog after Confirm dispatch", (await mp.locator(".confirm-overlay").count()) === 0);
  const sh = await mp.evaluate(() => window.__shared);
  check("phone: after Confirm the share sheet opens by itself with ONE file, the bill picture", sh && sh.n.length === 1 && /^Invoice-WM1-Mobile-Shop\.jpg:image\/jpeg$/.test(sh.n[0]), JSON.stringify(sh));
  check("phone: the caption starts at Old Balance and runs to the Gpay details", sh && /^பழைய பில் தொகை:/.test(sh.text) && /மொத்த தொகை/.test(sh.text) && /Gpay/.test(sh.text) && !/Total: 1 item/.test(sh.text), sh && sh.text);
  check("phone: the result bar stays available (Share again / Download)", (await mp.locator('[data-testid="share-pdf"]').count()) === 1);
  await mp.evaluate(() => { window.__shared = null; });
  await mp.locator('[data-testid="share-picture"]').click(); await mp.waitForTimeout(300);
  const shp = await mp.evaluate(() => window.__shared);
  check("phone: 'Send picture' sends the bill picture alone with the same caption", shp && shp.n.length === 1 && /^Invoice-WM1-Mobile-Shop\.jpg:image\/jpeg$/.test(shp.n[0]) && /^பழைய பில் தொகை:/.test(shp.text) && /Gpay/.test(shp.text), JSON.stringify(shp));
  await mp.evaluate(() => { window.__shared = null; });
  await mp.locator('[data-testid="share-pdf"]').click(); await mp.waitForTimeout(300);
  const shf = await mp.evaluate(() => window.__shared);
  check("phone: 'Share bill PDF' sends the PDF alone with the same caption", shf && shf.n.length === 1 && /^Invoice-WM1-Mobile-Shop\.pdf:application\/pdf$/.test(shf.n[0]) && /^பழைய பில் தொகை:/.test(shf.text), JSON.stringify(shf));
  await mctx.close();

  // =====================================================================
  console.log("\n20. Purchase bill → stock");
  await reset({ "1": 1000, "2": 400, "3": 200 }); await adminTab("Inventory");
  await page.locator('[data-testid="inv-bill"]').click(); await page.waitForTimeout(200);
  const pbl = (id) => page.locator(`[data-testid="${id}"]`);
  // Close: leave the purchase bill without applying it
  await pbl("pb-close").click(); await page.waitForTimeout(200);
  check("Close on an empty bill goes straight back to the stock list", (await pbl("purchase-bill").count()) === 0 && (await pbl("inv-stock").count()) === 1);
  await page.locator('[data-testid="inv-bill"]').click(); await page.waitForTimeout(200);
  await pbl("pb-billno").fill("999"); await pbl("pb-close-top").click(); await page.waitForTimeout(150);
  check("Close on a bill with typed data asks first", (await page.locator(".confirm-ok-btn").count()) === 1 && (await pbl("purchase-bill").count()) === 1);
  await page.locator(".confirm-cancel-btn").click(); await page.waitForTimeout(150);
  check("Keep editing leaves the bill as it was", (await pbl("pb-billno").inputValue()) === "999");
  await pbl("pb-close").click(); await page.waitForTimeout(150); await page.locator(".confirm-ok-btn").click(); await page.waitForTimeout(200);
  check("confirming Close leaves the bill and throws away what was typed", (await pbl("purchase-bill").count()) === 0);
  await page.locator('[data-testid="inv-bill"]').click(); await page.waitForTimeout(200);
  check("reopening the purchase bill gives an empty form", (await pbl("pb-billno").inputValue()) === "");
  // no network in tests: the bill reader is switched off here, so uploading falls back to manual entry
  await page.evaluate(() => { window.Tesseract = { createWorker: async () => { throw new Error("offline"); } }; });
  check("the Inventory tab has a Purchase bill section with the form", (await pbl("purchase-bill").count()) === 1 && (await pbl("pb-row").count()) === 1);
  check("Apply is disabled while the form is empty", await pbl("pb-apply").isDisabled());
  const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
  await pbl("pb-file").setInputFiles({ name: "bill.png", mimeType: "image/png", buffer: PNG }); await page.waitForTimeout(200);
  check("the uploaded bill copy is shown next to the form", (await pbl("pb-image").count()) === 1);
  await pbl("pb-billno").fill("INV-1");
  await pbl("pb-name").first().fill("magenta diamond box");
  await pbl("pb-qty").first().fill("2"); await pbl("pb-rate").first().fill("3.75"); await pbl("pb-amount").first().fill("1080");
  check("an exact name (any case) is matched, and shows the pieces it adds (2 GR = 288)", /Magenta Diamond Box/.test(await pbl("pb-match").first().innerText()) && /adds 288 pcs/.test(await pbl("pb-match").first().innerText()));
  await pbl("pb-add-row").click();
  await pbl("pb-name").nth(1).fill("Emerald Diamond");
  await pbl("pb-qty").nth(1).fill("1"); await pbl("pb-rate").nth(1).fill("4"); await pbl("pb-amount").nth(1).fill("576");
  check("a partial name is filled in with the catalogue name when you leave the box, and matched", (await pbl("pb-name").nth(1).inputValue()) === "Emerald Diamond Box" && /Emerald Diamond Box/.test(await pbl("pb-match").nth(1).innerText()));
  await pbl("pb-amount").nth(1).fill("700");
  check("qty × rate ≠ amount is an error and blocks Apply", (await pbl("pb-error").count()) === 1 && await pbl("pb-apply").isDisabled());
  await pbl("pb-amount").nth(1).fill("576");
  check("fixing the amount clears the error", (await pbl("pb-error").count()) === 0 && await pbl("pb-apply").isEnabled());
  await pbl("pb-printed").fill("999");
  check("a wrong total on the bill blocks Apply", /not the total on the bill/.test(await pbl("pb-problems").innerText()) && await pbl("pb-apply").isDisabled());
  await pbl("pb-printed").fill("1656");
  check("the right total is accepted", await pbl("pb-apply").isEnabled() && /1,656/.test(await pbl("pb-sum").innerText()));
  await pbl("pb-apply").click(); await page.waitForTimeout(150);
  await page.locator(".confirm-ok-btn").click(); await page.waitForTimeout(400);
  check("stock went up: 400 + 288 = 688 and 200 + 144 = 344", (await physical("ring-boxes", 2)) === 688 && (await physical("ring-boxes", 3)) === 344);
  check("success message and the applied bill is listed", /added to stock/.test(await pbl("pb-message").innerText()) && /INV-1/.test(await pbl("pb-history").innerText()));
  check("the form is cleared for the next bill", (await pbl("pb-row").count()) === 1 && (await pbl("pb-name").first().inputValue()) === "");
  await pbl("pb-billno").fill("INV-1");
  await pbl("pb-name").first().fill("Magenta Diamond Box");
  await pbl("pb-qty").first().fill("2"); await pbl("pb-rate").first().fill("3.75"); await pbl("pb-amount").first().fill("1080");
  await pbl("pb-apply").click(); await page.waitForTimeout(150); await page.locator(".confirm-ok-btn").click(); await page.waitForTimeout(400);
  check("the same bill (date + number) can't be applied twice — stock unchanged", /already applied/.test(await pbl("pb-message").innerText()) && (await physical("ring-boxes", 2)) === 688);
  await pbl("pb-billno").fill("INV-2"); await pbl("pb-qtyunit").selectOption("pc");
  check("qty in pieces: 2 pcs adds 2, not 300", /adds 2 pcs/.test(await pbl("pb-match").first().innerText()));
  await pbl("pb-qty").first().fill("20"); await pbl("pb-rate").first().fill("3.75"); await pbl("pb-amount").first().fill("75");
  await pbl("pb-name").first().fill("No Such Product");
  check("an unknown item blocks Apply and offers a list to pick from", await pbl("pb-apply").isDisabled() && (await pbl("pb-pick").count()) === 1);
  await pbl("pb-pick").selectOption("ring-boxes:2"); await page.waitForTimeout(100);
  check("choosing the product from the list matches the row", await pbl("pb-apply").isEnabled());
  await pbl("pb-name").first().blur(); await pbl("pb-name").first().focus(); await page.waitForTimeout(100); // a fresh visit to the box
  const nameBefore = await pbl("pb-name").first().inputValue();
  await pbl("pb-name").first().fill(""); await pbl("pb-name").first().blur(); await page.waitForTimeout(150);
  check("leaving the name box empty puts the original item back", (await pbl("pb-name").first().inputValue()) === nameBefore && nameBefore !== "", nameBefore + " => " + await pbl("pb-name").first().inputValue());
  await pbl("pb-name").first().fill("No Such"); await pbl("pb-name").first().blur(); await page.waitForTimeout(150);
  check("deleting part of the name and leaving the box brings the full original name back", (await pbl("pb-name").first().inputValue()) === nameBefore, await pbl("pb-name").first().inputValue());
  await pbl("pb-name").first().focus(); await page.waitForTimeout(100);
  await pbl("pb-name").first().fill(""); await page.waitForTimeout(100);
  check("a line whose name was cleared still offers the product list", (await pbl("pb-pick").count()) >= 1);
  await pbl("pb-pick").first().selectOption("ring-boxes:2"); await page.waitForTimeout(100);
  check("picking from the list fills the empty name and matches the line", (await pbl("pb-name").first().inputValue()) !== "" && (await pbl("pb-change").first().inputValue()) === "ring-boxes:2");
  await pbl("pb-name").first().fill("Magenta Diamond Box Red"); await pbl("pb-name").first().blur(); await page.waitForTimeout(150);
  check("a longer name than a catalogue item keeps its full name (Magenta Diamond Box Red is not cut to Magenta Diamond Box)", (await pbl("pb-name").first().inputValue()) === "Magenta Diamond Box Red", await pbl("pb-name").first().inputValue());
  await pbl("pb-pick").first().selectOption("ring-boxes:2"); await page.waitForTimeout(100);
  await pbl("pb-change").selectOption("ring-boxes:1"); await page.waitForTimeout(100);
  check("a matched line can be switched to another product afterwards", /Crystal Round Box/.test(await pbl("pb-match").first().innerText()) || (await pbl("pb-change").inputValue()) === "ring-boxes:1", await pbl("pb-match").first().innerText());
  await pbl("pb-change").selectOption("ring-boxes:2"); await page.waitForTimeout(100);
  check("…and back again, and the automatic-match link appears for a manual choice", (await pbl("pb-change").inputValue()) === "ring-boxes:2" && (await pbl("pb-auto-match").count()) === 1);
  await pbl("pb-savebase").check();
  await pbl("pb-apply").click(); await page.waitForTimeout(150); await page.locator(".confirm-ok-btn").click(); await page.waitForTimeout(400);
  const wh = await ls("ujp_wholesale_v1");
  check("20 pieces added (688 → 708) and the bill rate saved as the base price", (await physical("ring-boxes", 2)) === 708 && wh && wh["ring-boxes:2"] && wh["ring-boxes:2"].base === 3.75, JSON.stringify(wh));
  // ---- delete the INV-2 bill: its 20 pieces come out of stock again, the bill can be entered again ----
  check("the applied bills list has a delete & roll back button", (await pbl("pb-rollback").count()) >= 1);
  const histBefore = await pbl("pb-history").locator("li").count();
  await pbl("pb-rollback").first().click(); await page.waitForTimeout(200); await page.locator(".confirm-ok-btn").click(); await page.waitForTimeout(500);
  check("rolled back: stock 708 → 688 and the bill is gone from the list", (await physical("ring-boxes", 2)) === 688 && (await pbl("pb-history").locator("li").count()) === histBefore - 1, String(await physical("ring-boxes", 2)));
  await pbl("pb-billno").fill("INV-3"); await pbl("pb-qtyunit").selectOption("gr");
  await pbl("pb-name").first().fill("Magenta Diamond Box"); await pbl("pb-qty").first().fill("1"); await pbl("pb-rate").first().fill("4"); await pbl("pb-amount").first().fill("576");
  check("a rate different from the saved base price shows a warning (not an error)", (await pbl("pb-warning").count()) === 1 && await pbl("pb-apply").isEnabled());
  await pbl("pb-paste").fill("Emerald Diamond Box\t1\t4\t600");
  await pbl("pb-paste-add").click(); await page.waitForTimeout(100);
  check("pasted rows are added", (await pbl("pb-row").count()) === 2 && (await pbl("pb-name").nth(1).inputValue()) === "Emerald Diamond Box");
  const whAfterAdd = await ls("ujp_wholesale_v1");
  const emeraldKey = Object.keys(whAfterAdd || {}).find((k) => whAfterAdd[k].base === 4 && k !== "ring-boxes:2");
  check("Add these rows puts the matched item's base price (4) in the Prices tab data and says so", !!emeraldKey && /Base prices of 1 matched/.test(await pbl("pb-message").innerText()), JSON.stringify(whAfterAdd));
  await pbl("pb-paste-cancel").click(); await page.waitForTimeout(200);
  const whAfterCancel = await ls("ujp_wholesale_v1");
  check("Cancel removes the added rows and puts the old base price back", (await pbl("pb-row").count()) === 1 && (await pbl("pb-name").first().inputValue()) === "" && !(whAfterCancel && whAfterCancel[emeraldKey] && whAfterCancel[emeraldKey].base === 4), JSON.stringify(whAfterCancel));
  // folders counted in pieces (Zip & Calcutta, D-cut, Surukku, 16X10, Choker): the bill quantity is never multiplied by 144
  await pbl("pb-name").first().fill("12X6 Sortin Calcutta"); await pbl("pb-qty").first().fill("165"); await pbl("pb-rate").first().fill("0.9"); await pbl("pb-amount").first().fill("148.50"); await page.waitForTimeout(200);
  check("a Zip & Calcutta item counts 165 on the bill as 165 pieces (not 165 GR = 23,760)", /adds 165 pcs/i.test(await pbl("pb-match").first().innerText()) && /pcs/.test(await pbl("pb-row").first().locator(".pb-nums .pb-field span").first().innerText()), await pbl("pb-match").first().innerText());
  await pbl("pb-name").first().fill(""); await pbl("pb-qty").first().fill(""); await pbl("pb-rate").first().fill(""); await pbl("pb-amount").first().fill("");
  // ---- item name suggestions ----
  await pbl("pb-name").nth(0).fill(""); await pbl("pb-name").nth(0).fill("diamond"); await page.waitForTimeout(150);
  check("typing part of a name shows a list of catalogue items that contain it", (await pbl("pb-suggest-item").count()) >= 2 && /Diamond/i.test(await pbl("pb-suggest-item").first().innerText()));
  await pbl("pb-suggest-item").first().click(); await page.waitForTimeout(150);
  check("tapping a suggestion fills the full name, matches the row and closes the list", /Diamond/.test(await pbl("pb-name").nth(0).inputValue()) && (await pbl("pb-suggest").count()) === 0 && /adds/.test(await pbl("pb-match").nth(0).innerText()));
  await pbl("pb-name").nth(0).fill("Box Emerald Diamond"); await pbl("pb-name").nth(0).blur(); await page.waitForTimeout(100);
  check("an item name typed in other word order is filled in with the catalogue name", (await pbl("pb-name").nth(0).inputValue()) === "Emerald Diamond Box");
  // ---- reading the bill picture (OCR is replaced by a stub that returns fixed text) ----
  console.log("\n21. Purchase bill: automatic reading, new items without a photo");
  const stubOcr = (text) => page.evaluate((text) => {
    window.Tesseract = { createWorker: async () => ({ setParameters: async () => {}, recognize: async () => ({ data: { text } }), terminate: async () => {} }) };
  }, text);
  await stubOcr("MOHAMED TRADERS\nBill No: OCR-77   Date: 05/12/2026\nParticulars Qty Rate Amount\n1 Magenta Diamond Box 1 540 540\n2 Brand New Ring Box 2 3.5 1,008.00\nTotal 1,548.00");
  await page.locator('[data-testid="inv-stock"]').click(); await page.waitForTimeout(100);
  await page.locator('[data-testid="inv-bill"]').click(); await page.waitForTimeout(200);
  await pbl("pb-file").setInputFiles({ name: "bill.png", mimeType: "image/png", buffer: PNG }); await page.waitForTimeout(300);
  check("uploading a bill only shows it (no automatic reading) and offers the read button", (await pbl("pb-ocr").getAttribute("data-state")) === "idle" && (await pbl("pb-row").count()) === 1);
  await pbl("pb-ocr-again").click(); await page.waitForTimeout(800);
  check("reading it adds the rows", (await pbl("pb-ocr").getAttribute("data-state")) === "done" && (await pbl("pb-row").count()) === 2);
  check("the bill number and date are filled from the bill", (await pbl("pb-billno").inputValue()) === "OCR-77" && (await pbl("pb-date").inputValue()) === "2026-12-05");
  check("the rows hold name, qty, rate and amount", (await pbl("pb-name").nth(1).inputValue()) === "Brand New Ring Box" && (await pbl("pb-rate").nth(1).inputValue()) === "3.5" && (await pbl("pb-amount").nth(1).inputValue()) === "1008");
  check("a rate above ₹20 is read as per GR (540 → ₹3.75 per piece), below as per piece", /per GR/.test(await pbl("pb-basis").first().innerText()) && /3\.75/.test(await pbl("pb-basis").first().innerText()) && /per piece: ₹3\.5/.test(await pbl("pb-basis").nth(1).innerText()));
  check("an item that is not in the inventory offers to be added as a new item", (await pbl("pb-make-new").count()) === 1 && await pbl("pb-apply").isDisabled());
  await pbl("pb-make-new").click(); await page.waitForTimeout(100);
  check("a new item with no saved printing & fitting charges asks for its two counts and cannot be applied yet", (await pbl("pb-counts").count()) === 1 && await pbl("pb-apply").isDisabled());
  await pbl("pb-printcount").fill("2"); await pbl("pb-printrate").fill("80"); await pbl("pb-fitcount").fill("2"); await page.waitForTimeout(150);
  check("…and shows its name, folder and the prices it will get", /Brand New Ring Box/.test(await pbl("pb-new").innerText()) && /retail/.test(await pbl("pb-new").innerText()) && await pbl("pb-apply").isEnabled());
  await pbl("pb-apply").click(); await page.waitForTimeout(150); await page.locator(".confirm-ok-btn").click(); await page.waitForTimeout(600);
  const pAfter = await patches();
  const addedNew = Object.values(pAfter).flatMap((f) => f.added || []).find((a) => a.caption === "Brand New Ring Box");
  check("the new item exists with no photo, a price and 288 pieces (2 GR × 144)", addedNew && addedNew.noPhoto === true && addedNew.img === "" && addedNew.price > 0 && addedNew.stock === 288, JSON.stringify(addedNew));
  check("the matched item got 144 more pieces (688 → 832, after INV-2 was rolled back)", (await physical("ring-boxes", 2)) === 832);
  const whNew = await ls("ujp_wholesale_v1");
  check("the new item's base and wholesale price are saved privately", whNew && Object.entries(whNew).some(([k, v]) => k.endsWith(":" + addedNew.id) && v.base === 3.5 && v.price > 0), JSON.stringify(whNew));
  check("the bill is in the applied list and says a new item was created", /OCR-77/.test(await pbl("pb-history").innerText()) && /1 new item/.test(await pbl("pb-message").innerText()));
  check("the new item is listed under the bill with an Add photo button", (await pbl("pb-made-item").count()) === 1 && (await pbl("pb-photo-add").count()) === 1);
  const folderOfNew = Object.entries(pAfter).find(([, f]) => (f.added || []).some((a) => a.id === addedNew.id))[0];
  await role("customer"); await go(folderOfNew); await page.waitForTimeout(300);
  const newCard = page.locator(`#photo-${addedNew.id}`);
  check("customers see the new item as a name card (no photo) that can be ordered", (await newCard.count()) === 1 && /^data:image\/svg/.test(await newCard.locator("img").first().getAttribute("src")) && (await newCard.locator(".add-to-cart-btn").count()) === 1);
  // ---- add a photo to the item that has none (Folders tab), shipped the same way as the old photos ----
  await role("admin"); await go("admin"); await page.locator(".admin-view-tab", { hasText: "Folders" }).click(); await page.waitForTimeout(200);
  check("the new item went to Ring Boxes", folderOfNew === "ring-boxes", folderOfNew);
  await page.locator(".admin-folder-item").first().click(); await page.waitForTimeout(300);
  const noPhotoCard = page.locator(".admin-photo-card", { hasText: "Brand New Ring Box" });
  check("a no-photo item shows an Add photo button in the Folders tab", (await noPhotoCard.locator('[data-testid="photo-add"]').count()) === 1);
  await page.fill('[data-testid="add-folder-input"]', "Test Pouches"); await page.locator('[data-testid="add-folder-btn"]').click(); await page.waitForTimeout(500);
  check("Add folder creates a new folder, opens it, and gives it a Backup folder too", (await page.locator(".admin-folder-item", { hasText: "Test Pouches" }).count()) === 2 && /Test Pouches/.test(await page.locator(".admin-panel-title").innerText()));
  await page.fill('[data-testid="add-folder-input"]', "test pouches"); await page.locator('[data-testid="add-folder-btn"]').click(); await page.waitForTimeout(200);
  check("a folder name that already exists is refused", /already exists/.test(await page.locator('[data-testid="add-folder-msg"]').innerText()));
  await page.fill('[data-testid="add-by-name-input"]', "Pouch One"); await page.locator('[data-testid="add-by-name-btn"]').click(); await page.waitForTimeout(400);
  check("an item can be added to the new folder", (await page.locator(".admin-photo-card", { hasText: "Pouch One" }).count()) === 1);
  await page.locator(".admin-folder-item", { hasText: "Ring Boxes" }).first().click(); await page.waitForTimeout(300);
  await page.fill('[data-testid="add-by-name-input"]', "Walk In Test Box"); await page.locator('[data-testid="add-by-name-btn"]').click(); await page.waitForTimeout(400);
  check("an item can be added by name only in the Folders tab; it shows as a name card with a camera", (await page.locator(".admin-photo-card", { hasText: "Walk In Test Box" }).count()) === 1 && (await page.locator(".admin-photo-card", { hasText: "Walk In Test Box" }).locator('[data-testid="photo-add"]').count()) === 1);
  await page.fill('[data-testid="add-by-name-input"]', "walk in test box"); await page.locator('[data-testid="add-by-name-btn"]').click(); await page.waitForTimeout(200);
  check("the same name again is refused", /already in this folder/.test(await page.locator('[data-testid="add-by-name-msg"]').innerText()) && (await page.locator(".admin-photo-card", { hasText: "Walk In Test Box" }).count()) === 1);
  check("an item that already has a photo has the camera button too, so an old photo can be changed (just a camera picture, no words)", (await page.locator('[data-testid="photo-add"]').count()) > 1 && (await noPhotoCard.locator('[data-testid="photo-add"]').innerText()).trim() === "📷");
  await noPhotoCard.locator('[data-testid="photo-add-input"]').setInputFiles({ name: "my shot.png", mimeType: "image/png", buffer: PNG }); await page.waitForTimeout(600);
  check("the picked photo replaces the name card on this device", /^data:image\/jpeg/.test(await noPhotoCard.locator("img").first().getAttribute("src")));
  check("the button now means Change photo and a download for the photo files appears", /Change photo/.test(await noPhotoCard.locator('[data-testid="photo-add"]').getAttribute("aria-label")) && (await page.locator('[data-testid="photo-kit"]').count()) === 1);
  check("asks for a GitHub token before it can save to GitHub", (await page.locator('[data-testid="photo-token"]').count()) === 1 && (await page.locator('[data-testid="photo-git-save"]').count()) === 0);
  const ghCalls = [];
  await page.route("https://api.github.com/**", async (route) => {
    const req = route.request(); const u = req.url().replace("https://api.github.com/repos/mdibrahim1982/unitedjewelpack", "");
    ghCalls.push(req.method() + " " + u.split("?")[0]);
    const j = (o) => route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(o) });
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" } });
    if (u.startsWith("/git/ref/")) return j({ object: { sha: "h1" } });
    if (u.startsWith("/git/commits/h1")) return j({ tree: { sha: "t1" } });
    if (u.startsWith("/contents/")) return j({ content: Buffer.from("export const PHOTO_FILES = {\n};\n").toString("base64") });
    if (u === "/git/blobs") return j({ sha: "b" + ghCalls.length });
    if (u === "/git/trees") return j({ sha: "t2" });
    if (u === "/git/commits") return j({ sha: "c2" });
    return j({});
  });
  await page.locator('[data-testid="photo-token"]').fill("github_pat_TEST"); await page.locator('[data-testid="photo-token-save"]').click(); await page.waitForTimeout(150);
  check("after the token is kept, a Save to GitHub button shows", (await page.locator('[data-testid="photo-git-save"]').count()) === 1);
  await page.locator('[data-testid="photo-git-save"]').click(); await page.waitForTimeout(800);
  check("Save to GitHub makes one commit with the photo and the list, then says it is saved", ghCalls.filter((c) => c === "PATCH /git/refs/heads/main").length === 1 && ghCalls.includes("POST /git/commits") && /saved to GitHub/.test(await page.locator('[data-testid="photo-git-msg"]').innerText()), ghCalls.join(","));
  await page.evaluate(() => { const k = "ujp_pending_photos_v1"; const v = JSON.parse(localStorage.getItem(k)); for (const x of Object.values(v)) delete x.saved; localStorage.setItem(k, JSON.stringify(v)); });
  await page.reload(); await page.waitForTimeout(500);
  await page.locator(".admin-folder-item", { hasText: "Ring Boxes" }).first().click().catch(() => {}); await page.waitForTimeout(300);
  const [photoZip] = await Promise.all([page.waitForEvent("download"), page.locator('[data-testid="photo-kit-download"]').click()]);
  const zipPath = "/tmp/photo-files-test.zip"; await photoZip.saveAs(zipPath);
  const listing = require("child_process").execFileSync("python3", ["-c", "import zipfile,sys;z=zipfile.ZipFile(sys.argv[1]);print('\\n'.join(z.namelist()));print(z.read('src/photoFiles.js').decode())", zipPath]).toString();
  check("the download holds the picture under public/assets/folders/ and an updated src/photoFiles.js listing it", /public\/assets\/folders\/[a-z0-9-]+\/brand-new-ring-box-[a-z0-9]+\.jpg/.test(listing) && new RegExp('"' + folderOfNew + ':' + addedNew.id + '": "/assets/folders/').test(listing), listing);
  await noPhotoCard.locator('[data-testid="photo-discard"]').click(); await page.waitForTimeout(200);
  check("removing the picked photo brings the name card back", /^data:image\/svg/.test(await noPhotoCard.locator("img").first().getAttribute("src")) && (await page.locator('[data-testid="photo-kit"]').count()) === 0);
  await role("admin"); await go("admin"); await page.locator(".admin-view-tab", { hasText: "Inventory" }).click(); await page.waitForTimeout(200);
  await page.locator('[data-testid="inv-bill"]').click(); await page.waitForTimeout(200);
  await stubOcr("nothing useful here");
  await pbl("pb-file").setInputFiles({ name: "bad.png", mimeType: "image/png", buffer: PNG }); await page.waitForTimeout(200);
  await pbl("pb-ocr-again").click(); await page.waitForTimeout(600);
  check("a bill that can't be read says so and leaves the form for manual entry", (await pbl("pb-ocr").getAttribute("data-state")) === "failed" && (await pbl("pb-row").count()) === 1 && await pbl("pb-name").first().isEditable());
  await page.evaluate(() => { window.Tesseract = { createWorker: async () => { throw new Error("offline"); } }; });
  await pbl("pb-ocr-again").click(); await page.waitForTimeout(400);
  check("a reader error is handled the same way (no crash)", (await pbl("pb-ocr").getAttribute("data-state")) === "failed");
  console.log("\n22. Purchase bill: pasted split-up lines (handwritten bill read by Claude in chat)");
  await role("admin"); await go("admin"); await page.locator(".admin-view-tab", { hasText: "Inventory" }).click(); await page.waitForTimeout(200);
  await page.locator('[data-testid="inv-bill"]').click(); await page.waitForTimeout(200);
  const TVL = "N. Inox 1X4 Red | 3 | 11.50 | 4968\nN. Inox 1X4 Sandal | 3 | 11.50 | 4968\nN. Inox 1X4 Pink | 3 | 12 | 5184\nN. Inox 1X4 Cream | 3 | 18 | 7776\nN. Inox 1X4 Blue | 3 | 12 | 5184\nFlower Nasia Cream | 10 | 200 | 2000\nFlower Zero Blue | 10 | 320 | 3200\nFlower Zero Green | 10 | 320 | 3200\nFlower Zero Cream | 10 | 350 | 3500\nFlower Zero Pink | 10 | 320 | 3200\nFlower Zero Beet | 10 | 250 | 2500\nJazz Kamal Red | 5 | 4.95 | 3564\nZero Fitting | 43 | 40 | 1720\nInox 1X4 Fitting | 15 | 250 | 3750\nJazz Kamal Sandal | 5 | 4.95 | 3564\nArya Kamal Sandal | 5 | 5.40 | 3888\nArya Kamal Red | 5 | 5.40 | 3888";
  await pbl("pb-textfile").setInputFiles({ name: "bill426.txt", mimeType: "text/plain", buffer: Buffer.from("M/s TVL\nBill No: 426\nDate: 19/12/2026\n" + TVL + "\nTotal: 66054\n") }); await page.waitForTimeout(300);
  check("a .txt file with the split-up text fills bill no., date and total too", (await pbl("pb-billno").inputValue()) === "426" && (await pbl("pb-date").inputValue()) === "2026-12-19" && (await pbl("pb-printed").inputValue()) === "66054");
  check("pasting the 17 split-up lines creates 17 rows", (await pbl("pb-row").count()) === 17 && (await pbl("pb-name").first().inputValue()) === "N. Inox 1X4 Red" && (await pbl("pb-qty").first().inputValue()) === "3" && (await pbl("pb-rate").first().inputValue()) === "11.5" && (await pbl("pb-amount").first().inputValue()) === "4968");
  check("nothing is applied until the items are matched", await pbl("pb-apply").isDisabled() && (await pbl("pb-make-all-new").count()) === 1);
  await pbl("pb-make-all-new").click(); await page.waitForTimeout(150);
  // the fitting lines are not in the item sheet: type their counts (1 + 0); the other items come from the sheet
  for (const el of await pbl("pb-printcount").all()) await el.fill("1"); for (const el of await pbl("pb-printrate").all()) await el.fill("80"); for (const el of await pbl("pb-fitcount").all()) await el.fill("0"); await page.waitForTimeout(200);
  check("one tap makes all 15 real items new (the 2 fitting lines are charges, not items); every row's figures check out (144 pcs, ₹20 rule) and the total 66054 matches (fitting lines count in it)", (await pbl("pb-new").count()) === 15 && (await pbl("pb-fitline").count()) === 2 && (await pbl("pb-error").count()) === 0 && await pbl("pb-apply").isEnabled());
  // a packing / bundle line is also a charge: counted in the total, no stock
  await pbl("pb-add-row").click(); await page.waitForTimeout(100);
  await pbl("pb-name").last().fill("Packing & Transport"); await pbl("pb-qty").last().fill("15"); await pbl("pb-rate").last().fill(""); await pbl("pb-amount").last().fill("1800"); await page.waitForTimeout(150);
  check("a Packing & Transport line is a charge line too (shown as such, adds no stock)", (await pbl("pb-fitline").count()) === 3);
  await pbl("pb-printed").fill("67854"); await page.waitForTimeout(150);
  check("charge lines are counted in the total: 66054 + 1800 = 67854 is accepted", !(await pbl("pb-error").count()) && /67,854/.test(await pbl("pb-sum").innerText()), await pbl("pb-sum").innerText());
  await pbl("pb-name").last().fill(""); await pbl("pb-qty").last().fill(""); await pbl("pb-amount").last().fill(""); await page.locator(".pb-remove").last().click(); await pbl("pb-printed").fill("66054"); await page.waitForTimeout(150);
  const folderOpts = await pbl("pb-rowfolder").first().locator("option").evaluateAll((o) => o.map((x) => x.value));
  check("the folder beside each new item is worked out from its name (N. Inox 1X4 Red → Set Boxes)", (await pbl("pb-rowfolder").first().inputValue()) === "set-boxes");
  check("every new item has its own folder choice next to it", (await pbl("pb-rowfolder").count()) === 15 && folderOpts.length >= 2);
  await pbl("pb-rowfolder").nth(3).selectOption(folderOpts[1]); // N. Inox 1X4 Cream → another folder
  await pbl("pb-apply").click(); await page.waitForTimeout(150);
  await page.locator(".confirm-ok-btn").click(); await page.waitForTimeout(2500);
  const pAll = await patches();
  const tvlItems = Object.values(pAll).flatMap((f) => f.added || []).filter((a) => a.noPhoto);
  check("15 products without photos were created with stock: 95 GR × 144 = 13680 pieces in total (the fitting lines add no stock)", tvlItems.filter((a) => a.caption !== "Brand New Ring Box" && a.caption !== "Pouch One" && a.caption !== "Walk In Test Box").length === 15 && tvlItems.filter((a) => a.caption !== "Brand New Ring Box" && a.caption !== "Pouch One" && a.caption !== "Walk In Test Box").reduce((n, a) => n + a.stock, 0) === 13680);
  check("e.g. N. Inox 1X4 Cream has 432 pieces (3 GR) and a price", (() => { const it = tvlItems.find((a) => a.caption === "N. Inox 1X4 Cream"); return it && it.stock === 432 && it.price > 0; })());
  check("each item went to its folder: Cream to the one picked by hand, N. Inox 1X4 Red to Set Boxes (worked out from '1X4')", ((pAll[folderOpts[1]] || {}).added || []).some((a) => a.caption === "N. Inox 1X4 Cream") && ((pAll["set-boxes"] || {}).added || []).some((a) => a.caption === "N. Inox 1X4 Red"));
  check("the bill is listed as applied", /426/.test(await pbl("pb-history").innerText()));
  await page.locator('[data-testid="inv-stock"]').click(); await page.waitForTimeout(150);
  check("the Stock section is still there", (await page.locator(".admin-inventory-table").count()) > 0);
  check("the Stock list shows only camera-icon photo buttons (no text)", (await page.locator('.admin-inventory-table .ph-cam').evaluateAll((b) => b.every((x) => x.innerText.trim() === "📷"))));
  // ---- the Stock list shows one folder at a time ----
  const sections = async () => (await page.locator(".admin-inventory-table").count());
  const rowCount = () => page.locator(".admin-inventory-table tbody tr").count();
  const folderOptsInv = await page.locator('[data-testid="inv-folder"] option').evaluateAll((o) => o.map((x) => x.value));
  await page.selectOption('[data-testid="inv-folder"]', folderOptsInv[1]); await page.waitForTimeout(150);
  const oneFolderRows = await rowCount();
  await page.selectOption('[data-testid="inv-folder"]', "__all"); await page.waitForTimeout(150);
  const allRowsN = await rowCount();
  check("the Stock list has a Folder dropdown: one folder shows fewer rows than All folders", folderOptsInv[0] === "__all" && oneFolderRows > 0 && oneFolderRows < allRowsN, oneFolderRows + " vs " + allRowsN);
  await page.selectOption('[data-testid="inv-folder"]', folderOptsInv[1]); await page.selectOption('[data-testid="inv-state"]', "out"); await page.waitForTimeout(150);
  const outRows = await rowCount();
  await page.selectOption('[data-testid="inv-state"]', "in"); await page.waitForTimeout(150);
  const inRows = await rowCount();
  check("the Show filter splits a folder into in-stock and out-of-stock items", outRows + inRows === oneFolderRows, [outRows, inRows, oneFolderRows].join(","));
  await page.selectOption('[data-testid="inv-state"]', "all"); await page.fill(".admin-inventory-search input", "Brand New"); await page.waitForTimeout(150);
  check("a search looks through every folder, whatever folder is picked", (await rowCount()) >= 1 && (await page.locator('[data-testid="inv-search-note"]').count()) === 1);
  await page.fill(".admin-inventory-search input", ""); await page.selectOption('[data-testid="inv-folder"]', "__all"); await page.waitForTimeout(150);
  // ---- start from zero: set every item's stock to 0 ----
  check("the Stock section says how many items still have stock", /item\(s\) still have stock/.test(await page.locator('[data-testid="inv-zero-summary"]').innerText()));
  await page.locator('[data-testid="inv-zero-btn"]').click(); await page.waitForTimeout(150);
  check("it asks before changing anything", (await page.locator(".confirm-ok-btn").count()) === 1 && (await physical("ring-boxes", 2)) > 0);
  await page.locator(".confirm-ok-btn").click(); await page.waitForTimeout(500);
  const pZero = await patches();
  const nonZero = Object.entries(pZero).flatMap(([f, p]) => [...Object.entries(p.stock || {}).map(([id, n]) => [f + ":" + id, n]), ...(p.added || []).filter((a) => a.stock).map((a) => [f + ":" + a.id, a.stock])]).filter(([, n]) => n > 0);
  check("afterwards every item is at 0 (except pieces approved orders reserve) and prices are untouched", (nonZero.length === 0 ? (await page.locator('[data-testid="inv-zero-ok"]').count()) === 1 : /could not go to 0/.test(await page.locator('[data-testid="inv-zero-msg"]').innerText())) && Object.values(pZero).flatMap((p) => Object.keys(p.prices || {})).length > 0, JSON.stringify(nonZero));

  check("no runtime errors in the browser", errs.length === 0, errs.slice(0, 2).join(" | "));
  await app.close();
  console.log(failures ? `\n${failures} CHECK(S) FAILED (${passes} passed)\n` : `\nALL ${passes} CHECKS PASSED\n`);
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error("E2E crashed:", e); process.exit(2); });
