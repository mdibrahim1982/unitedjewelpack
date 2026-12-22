import test from "node:test";
import assert from "node:assert/strict";
import { fittingFor, baseWithFitting, FITTING_DEFAULTS, deriveFromBill, mergeTables } from "../src/fittingCharges.js";

test("1x4 items get 250 ÷ 144 rounded up to 5 paise (1.75) added to the rate", () => {
  assert.equal(fittingFor("N. Inox 1X4 Red", FITTING_DEFAULTS).perPiece, 1.75);
  assert.equal(baseWithFitting(11.5, "N. Inox 1X4 Red", FITTING_DEFAULTS), 13.25);
});
test("items without a fitting word keep the bill rate", () => {
  assert.equal(baseWithFitting(5.3, "R15 Kamal Sandal", FITTING_DEFAULTS), 5.3);
});
test("other types come from the table, matched on letters and digits only", () => {
  const table = [{ match: "1x2", perGr: 150 }, { match: "No.1", perGr: 100 }, { match: "Zero", perGr: 0 }];
  assert.equal(fittingFor("N. Inox No 1 Sandal", table).perPiece, 0.70); // 100/144 = 0.694 → 0.70
  assert.equal(baseWithFitting(2, "N. Inox No.1 Sandal", table), 2.7);
  assert.equal(baseWithFitting(4, "Inox 1X2 Red", table), 5.05); // 150/144 = 1.0417 → 1.05
  assert.equal(fittingFor("Zero Gold", table), null); // 0 means no fitting
});
test("no rate gives no base", () => {
  assert.equal(baseWithFitting(null, "1x4", FITTING_DEFAULTS), null);
});

test("a Fitting line on the bill sets the charge for its type and wins over the saved table", () => {
  const d = deriveFromBill([
    { name: "Zero Fitting", perGr: 40 },
    { name: "N. Inox No.1 fitting", perGr: 50 },
    { name: "Inox 1X4 Fitting", perGr: 260 },
    { name: "Flower Zero Blue", perGr: 320 },
  ]);
  assert.deepEqual(d, [{ match: "Zero", perGr: 40 }, { match: "N. Inox No.1", perGr: 50 }, { match: "Inox 1X4", perGr: 260 }]);
  const t = mergeTables(d, FITTING_DEFAULTS);
  assert.equal(fittingFor("Flower Zero Blue", t).perPiece, 0.3); // 40/144 = 0.2778 → 0.30
  assert.equal(fittingFor("N. Inox No.1 Sandal", t).perPiece, 0.35); // 50/144 = 0.347 → 0.35
  assert.equal(fittingFor("N. Inox 1X4 Red", t).perPiece, 1.85); // 260/144 = 1.806 → 1.85 (bill beats saved 250)
  assert.equal(fittingFor("Zero Fitting", t), null);
});
