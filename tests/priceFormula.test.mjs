import assert from "node:assert/strict";
import { computePrices, FORMULA_DEFAULTS, roundUpToFivePaise } from "../src/priceFormula.js";

let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log("  ✓", name); };

test("the defaults are 144 pieces, 7% tax, 4 × ₹80 printing, 60% retail and 25% wholesale", () => {
  assert.deepEqual(FORMULA_DEFAULTS, { pcsPerSet: 144, taxPct: 7, printQty: 4, printRate: 80, fittingQty: 0, fittingRate: 80, retailMarginPct: 60, wholesaleMarginPct: 25 });
});
test("cost 3.75 → retail 9.9756 (₹10.00), wholesale 7.7934 (₹7.80)", () => {
  const r = computePrices({ cost: "3.75" });
  assert.equal(r.ok, true);
  assert.equal(r.retail, 9.9756);
  assert.equal(r.retailRounded, 10);
  assert.equal(r.wholesale, 7.7934);
  assert.equal(r.wholesaleRounded, 7.8);
});
test("cost 4.75 → retail 11.6876 (₹11.70), wholesale 9.1309 (₹9.15)", () => {
  const r = computePrices({ cost: 4.75 });
  assert.equal(r.retail, 11.6876);
  assert.equal(r.retailRounded, 11.7);
  assert.equal(r.wholesale, 9.1309);
  assert.equal(r.wholesaleRounded, 9.15);
});
test("rounding goes UP to the next 5 paise", () => {
  const cases = [[12.97, 13], [10.03, 10.05], [10.13, 10.15], [10.06, 10.1], [10.16, 10.2], [10.05, 10.05], [10.1, 10.1], [10, 10], [9.9756, 10], [10.01, 10.05], [10.9, 10.9], [10.96, 11]];
  for (const [x, want] of cases) assert.equal(roundUpToFivePaise(x), want, `${x} → ${want}`);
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

test("printing and fitting counts are charged separately: 1x4 = 4 + 4 at ₹80 each = ₹640 per set", () => {
  const legacy = computePrices({ cost: 3.75 });
  assert.equal(legacy.retailRounded, 10.0); // unchanged: 4 printings, no fitting = ₹320
  const x4 = computePrices({ cost: 3.75, printQty: 4, fittingQty: 4 });
  // (3.75×144 = 540; +7% = 577.8; +640 = 1217.8; +60% = 1948.48; ÷144 = 13.5311)
  assert.equal(x4.retail, 13.5311);
  assert.equal(x4.retailRounded, 13.55);
  const zip = computePrices({ cost: 3.75, printQty: 5, fittingQty: 0 });
  assert.equal(zip.retail, ((540 * 1.07 + 400) * 1.6) / 144 > 0 ? Math.round((((540 * 1.07 + 400) * 1.6) / 144) * 10000) / 10000 : 0);
});
