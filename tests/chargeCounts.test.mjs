import test from "node:test";
import assert from "node:assert/strict";
import { chargeCountsFor, typedCounts, formulaWithCounts, printFitPerPiece } from "../src/chargeCounts.js";

const c = (n, f) => chargeCountsFor(n, f);

test("the sheet decides by product name", () => {
  assert.deepEqual(c("N. Inox 1X4 Red", "set-boxes"), { print: 4, printRate: 80, fit: 4, fittingRate: 80 });
  assert.deepEqual(c("Arya Ring(Beet)", "ring-boxes"), { print: 2, printRate: 80, fit: 2, fittingRate: 80 });
  assert.deepEqual(c("Open Type Ring", "ring-boxes"), { print: 1, printRate: 80, fit: 0, fittingRate: 0 });
  assert.deepEqual(c("12X6 Napa Zip", "zip-calcutta"), { print: 1, printRate: 5, fit: 0, fittingRate: 0 });
  assert.deepEqual(c("S.K.Mini(Cream)", "mini-round-boxes"), { print: 1, printRate: 80, fit: 1, fittingRate: 80 });
});
test("a blank row in the sheet, or a product that is not in it, has NO charges (never guessed from folder or name)", () => {
  assert.equal(c("Crystal Round Box", "ring-boxes"), null);
  assert.equal(c("Aiswarya Big Ring(G.T)", "ring-boxes"), null);
  assert.equal(c("Anything 1x4 New", "set-boxes"), null);
  assert.equal(c("Anything", "zip-calcutta"), null);
});
test("typed charges need all four numbers, 0 or more", () => {
  assert.equal(typedCounts("2", "80", "", "80"), null);
  assert.equal(typedCounts("-1", "80", "1", "80"), null);
  assert.deepEqual(typedCounts("1", "80", "0", "0"), { print: 1, printRate: 80, fit: 0, fittingRate: 0 });
});
test("an item with no charges has NO price until charges are typed; typed charges carry their own ₹ each", () => {
  const f = { pcsPerSet: 144 };
  assert.equal(formulaWithCounts(f, "Aiswarya Big Ring(G.T)", "ring-boxes"), null);
  assert.deepEqual(formulaWithCounts(f, "Aiswarya Big Ring(G.T)", "ring-boxes", typedCounts("1", "80", "0", "0")), { pcsPerSet: 144, printQty: 1, printRate: 80, fittingQty: 0, fittingRate: 0 });
});
test("printing and fitting per piece", () => {
  const f = { pcsPerSet: 144, printRate: 80, fittingRate: 80 };
  assert.equal(printFitPerPiece(f, c("Open Type Ring", "x")), 0.5556); // 80 ÷ 144
  assert.equal(printFitPerPiece(f, c("12X6 Napa Zip", "x")), 0.0347); // 5 ÷ 144
  assert.equal(printFitPerPiece(f, c("N. Inox 1X4 Red", "x")), 4.4444); // 640 ÷ 144
});
