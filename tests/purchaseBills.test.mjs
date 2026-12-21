import assert from "node:assert/strict";
import {
  normName, matchProduct, toPieces, ratePerPiece, expectedAmount, checkRow, sumAmounts, totalMatches, parsePastedRows, billId,
} from "../src/purchaseBills.js";

let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log("  ✓", name); };
const products = [
  { key: "ring-boxes:1", name: "Jazz Ring(Cherry)", folderName: "Ring Boxes" },
  { key: "ring-boxes:2", name: "Crystal Round Box", folderName: "Ring Boxes" },
  { key: "kammal:3", name: "Crystal Round Box", folderName: "Kammal Boxes" },
  { key: "ring-boxes:4", name: "Velvet Pouch Red", folderName: "Pouches" },
  { key: "ring-boxes:5", name: "", folderName: "Pouches" },
];

console.log("\nPurchase bill helpers\n");
test("names match ignoring case, spaces and punctuation", () => {
  assert.equal(normName("  Jazz   Ring (Cherry) "), "jazz ring cherry");
  assert.equal(matchProduct("jazz ring cherry", products).status, "exact");
  assert.equal(matchProduct("JAZZ RING(CHERRY)", products).product.key, "ring-boxes:1");
});
test("the same name in two folders is ambiguous, never guessed", () => {
  const m = matchProduct("Crystal Round Box", products);
  assert.equal(m.status, "ambiguous");
  assert.equal(m.candidates.length, 2);
});
test("a partial name is only 'likely' (needs the admin's OK); unknown is 'none'", () => {
  assert.equal(matchProduct("Velvet Pouch", products).status, "likely");
  assert.equal(matchProduct("Velvet Pouch", products).product.key, "ring-boxes:4");
  assert.equal(matchProduct("Gold Chain", products).status, "none");
  assert.equal(matchProduct("", products).status, "none");
});
test("1 GR = 150 pieces", () => {
  assert.equal(toPieces(2, "gr"), 300);
  assert.equal(toPieces("0.5", "gr"), 75);
  assert.equal(toPieces(40, "pc"), 40);
  assert.equal(toPieces(0, "gr"), 0);
  assert.equal(toPieces("x", "gr"), 0);
});
test("rate per piece or per GR → ₹ per piece", () => {
  assert.equal(ratePerPiece(3.75, "pc"), 3.75);
  assert.equal(ratePerPiece(562.5, "gr"), 3.75);
  assert.equal(ratePerPiece(0, "pc"), null);
});
test("amount = pieces × rate", () => {
  assert.equal(expectedAmount(2, "gr", 3.75, "pc"), 1125);
  assert.equal(expectedAmount(2, "gr", 562.5, "gr"), 1125);
});
test("row checks: missing fields and a wrong amount are errors", () => {
  assert.deepEqual(checkRow({ qty: "", rate: "3.75", amount: "1125" }).errors, ["qty"]);
  assert.deepEqual(checkRow({ qty: "2", rate: "", amount: "" }).errors, ["rate", "amount"]);
  assert.deepEqual(checkRow({ qty: "2", rate: "3.75", amount: "1125" }).errors, []);
  assert.deepEqual(checkRow({ qty: "2", rate: "3.75", amount: "1200" }).errors, ["amount_mismatch"]);
  assert.deepEqual(checkRow({ qty: "2", rate: "3.75", amount: "1125.60" }).errors, []); // within ₹1
});
test("a bill rate different from the saved base price is only a warning", () => {
  const r = checkRow({ qty: "2", rate: "4", amount: "1200" }, { currentBase: 3.75 });
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.warnings, ["base_differs"]);
  assert.deepEqual(checkRow({ qty: "2", rate: "3.75", amount: "1125" }, { currentBase: 3.75 }).warnings, []);
  assert.deepEqual(checkRow({ qty: "2", rate: "3.75", amount: "1125" }, { currentBase: null }).warnings, []);
});
test("the bill total is checked against the rows when it is given", () => {
  const rows = [{ amount: "1125" }, { amount: "1000.50" }];
  assert.equal(sumAmounts(rows), 2125.5);
  assert.equal(totalMatches(rows, "2125.50"), true);
  assert.equal(totalMatches(rows, ""), true);
  assert.equal(totalMatches(rows, "2200"), false);
});
test("pasted rows: tab separated and plain trailing numbers", () => {
  assert.deepEqual(parsePastedRows("Jazz Ring(Cherry)\t2\t3.75\t1,125\nCrystal Round Box  1  4.5  675\n\nOnly Name"), [
    { name: "Jazz Ring(Cherry)", qty: "2", rate: "3.75", amount: "1125" },
    { name: "Crystal Round Box", qty: "1", rate: "4.5", amount: "675" },
    { name: "Only Name", qty: "", rate: "", amount: "" },
  ]);
});
test("a bill is identified by date + bill number", () => {
  assert.equal(billId("2026-12-21", "INV/045"), "2026-12-21_inv-045");
  assert.equal(billId("2026-12-21", "  "), null);
  assert.equal(billId("21-12-2026", "1"), null);
});
console.log(`\n${passed} passed`);
