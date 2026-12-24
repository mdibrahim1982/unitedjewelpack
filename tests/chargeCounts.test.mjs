import test from "node:test";
import assert from "node:assert/strict";
import { chargeCountsFor } from "../src/chargeCounts.js";

const c = (n, f) => chargeCountsFor(n, f);
test("the name decides first: 1x2 → 2+2, 1x4 → 4+4, No.1 → 1+1", () => {
  assert.deepEqual(c("N. Inox 1X2 Red", "set-boxes"), { print: 2, fit: 2 });
  assert.deepEqual(c("N. Inox 1X4 Red", "set-boxes"), { print: 4, fit: 4 });
  assert.deepEqual(c("N. Inox No.1 Sandal", "mini-round-boxes"), { print: 1, fit: 1 });
});
test("otherwise the folder decides", () => {
  for (const f of ["ring-boxes", "kammal-boxes", "bangle-boxes", "jimiki-boxes", "chain-boxes"]) assert.deepEqual(c("Anything", f), { print: 2, fit: 2 });
  for (const f of ["mini-round-boxes", "coin-boxes", "no-5-boxes"]) assert.deepEqual(c("Anything", f), { print: 1, fit: 1 });
  for (const f of ["zip-calcutta", "choker-boxes", "surukku-pouches"]) assert.deepEqual(c("Anything", f), { print: 1, fit: 1, printRate: 5, fittingRate: 0 });
});
test("a backup folder counts like its folder, and an unknown kind gives null", () => {
  assert.deepEqual(c("Tulsi Ring Red", "backup-ring-boxes"), { print: 2, fit: 2 });
  assert.equal(c("Plain", "set-boxes"), null);
  assert.equal(c("Plain", "d-cut-shopper-bags"), null);
});

import { formulaWithCounts, typedCounts } from "../src/chargeCounts.js";
test("an unmatched item has NO price until both counts are typed", () => {
  const f = { printQty: 4, fittingQty: 0 };
  assert.equal(formulaWithCounts(f, "Plain", "set-boxes"), null);
  assert.equal(typedCounts("2", ""), null);
  assert.equal(typedCounts("-1", "1"), null);
  assert.deepEqual(formulaWithCounts(f, "Plain", "set-boxes", typedCounts("3", "0")), { printQty: 3, fittingQty: 0 });
  assert.deepEqual(formulaWithCounts(f, "N. Inox 1X4 Red", "set-boxes"), { printQty: 4, fittingQty: 4 });
});

import { printFitPerPiece } from "../src/chargeCounts.js";
test("zip / surukku: 1 printing at ₹5 + 1 fitting at ₹0 = ₹5 per set; the rates come with the counts", () => {
  const f = { printQty: 4, fittingQty: 0, printRate: 80, fittingRate: 80, pcsPerSet: 144 };
  assert.deepEqual(formulaWithCounts(f, "Anything", "zip-calcutta"), { ...f, printQty: 1, fittingQty: 1, printRate: 5, fittingRate: 0 });
  assert.equal(printFitPerPiece(f, chargeCountsFor("Anything", "zip-calcutta")), 0.0347); // 5 ÷ 144
  assert.equal(printFitPerPiece(f, chargeCountsFor("N. Inox 1X4 Red", "set-boxes")), 4.4444); // 640 ÷ 144
});

test("the admin's sheet decides by product name; a blank row means the counts must be typed", () => {
  assert.deepEqual(c("Arya Ring(Beet)", "ring-boxes"), { print: 2, printRate: 80, fit: 2, fittingRate: 80 });
  assert.deepEqual(c("Open Type Ring", "ring-boxes"), { print: 1, printRate: 80, fit: 0, fittingRate: 0 });
  assert.deepEqual(c("12X6 Napa Zip", "zip-calcutta"), { print: 1, printRate: 5, fit: 0, fittingRate: 0 });
  assert.equal(c("Crystal Round Box", "ring-boxes"), null); // blank in the sheet: even the ring folder rule is not used
});
