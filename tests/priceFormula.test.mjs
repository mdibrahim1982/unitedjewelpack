import assert from "node:assert/strict";
import { computePrices, FORMULA_DEFAULTS } from "../src/priceFormula.js";

let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log("  ✓", name); };

test("the defaults are 144 pieces, 7% tax, 4 × ₹80 printing, 60% retail and 25% wholesale", () => {
  assert.deepEqual(FORMULA_DEFAULTS, { pcsPerSet: 144, taxPct: 7, printQty: 4, printRate: 80, retailMarginPct: 60, wholesaleMarginPct: 25 });
});
test("cost 3.75 → retail 9.9756 (₹10), wholesale 7.7934 (₹8)", () => {
  const r = computePrices({ cost: "3.75" });
  assert.equal(r.ok, true);
  assert.equal(r.retail, 9.9756);
  assert.equal(r.retailRounded, 10);
  assert.equal(r.wholesale, 7.7934);
  assert.equal(r.wholesaleRounded, 8);
});
test("cost 4.75 → retail 11.6876 (₹12), wholesale 9.1309 (₹9)", () => {
  const r = computePrices({ cost: 4.75 });
  assert.equal(r.retail, 11.6876);
  assert.equal(r.retailRounded, 12);
  assert.equal(r.wholesale, 9.1309);
  assert.equal(r.wholesaleRounded, 9);
});
test("the margins and the other numbers can be changed", () => {
  const r = computePrices({ cost: 1, pcsPerSet: 100, taxPct: 0, printQty: 0, printRate: 0, retailMarginPct: 50, wholesaleMarginPct: 10 });
  assert.equal(r.retail, 1.5);
  assert.equal(r.wholesale, 1.1);
});
test("missing or bad inputs are refused with a reason", () => {
  assert.deepEqual(computePrices({ cost: "" }), { ok: false, code: "cost" });
  assert.deepEqual(computePrices({ cost: 0 }), { ok: false, code: "cost" });
  assert.equal(computePrices({ cost: 2, pcsPerSet: 0 }).code, "pieces");
  assert.equal(computePrices({ cost: 2, taxPct: -1 }).code, "tax");
  assert.equal(computePrices({ cost: 2, retailMarginPct: "x" }).code, "retailMargin");
});
console.log(`\n${passed} passed`);
