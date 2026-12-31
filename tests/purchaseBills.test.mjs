import assert from "node:assert/strict";
import {
  normName, matchProduct, toPieces, ratePerPiece, rateInfo, expectedAmount, checkRow, sumAmounts, totalMatches, parsePastedRows, parsePastedBill, parseBillText, ocrNumber, billId, PCS_PER_GR,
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
test("1 GR = 144 pieces on the supplier's bill", () => {
  assert.equal(PCS_PER_GR, 144);
  assert.equal(toPieces(2, "gr"), 288);
  assert.equal(toPieces("0.5", "gr"), 72);
  assert.equal(toPieces(40, "pc"), 40);
  assert.equal(toPieces(0, "gr"), 0);
  assert.equal(toPieces("x", "gr"), 0);
});
test("rate up to ₹20 is per piece; above ₹20 it is per GR (÷ 144)", () => {
  assert.deepEqual(rateInfo(3.75), { basis: "pc", perPiece: 3.75 });
  assert.equal(rateInfo(19.99).basis, "pc");
  assert.equal(rateInfo(20).basis, "pc");
  assert.equal(rateInfo(20.01).basis, "gr");
  assert.equal(ratePerPiece(540), 3.75);
  assert.equal(ratePerPiece(3.75), 3.75);
  assert.equal(ratePerPiece(0), null);
  assert.equal(ratePerPiece("abc"), null);
});
test("amount = pieces × piece rate (either way the rate is written)", () => {
  assert.equal(expectedAmount(2, "gr", 3.75), 1080);   // 288 pcs × 3.75
  assert.equal(expectedAmount(2, "gr", 540), 1080);    // 2 GR × 540
  assert.equal(expectedAmount(100, "pc", 3.75), 375);
});
test("row checks: missing fields and a wrong amount are errors", () => {
  assert.deepEqual(checkRow({ qty: "", rate: "3.75", amount: "1080" }).errors, ["qty"]);
  assert.deepEqual(checkRow({ qty: "2", rate: "", amount: "" }).errors, ["rate", "amount"]);
  assert.deepEqual(checkRow({ qty: "2", rate: "3.75", amount: "1080" }).errors, []);
  assert.deepEqual(checkRow({ qty: "2", rate: "540", amount: "1080" }).errors, []);
  assert.deepEqual(checkRow({ qty: "2", rate: "3.75", amount: "1200" }).errors, ["amount_mismatch"]);
  assert.deepEqual(checkRow({ qty: "2", rate: "3.75", amount: "1080.60" }).errors, []); // within ₹1
});
test("a bill rate different from the saved base price is only a warning", () => {
  const r = checkRow({ qty: "2", rate: "4", amount: "1152" }, { currentBase: 3.75 });
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.warnings, ["base_differs"]);
  assert.deepEqual(checkRow({ qty: "2", rate: "3.75", amount: "1080" }, { currentBase: 3.75 }).warnings, []);
  assert.deepEqual(checkRow({ qty: "2", rate: "540", amount: "1080" }, { currentBase: 3.75 }).warnings, []);
  assert.deepEqual(checkRow({ qty: "2", rate: "3.75", amount: "1080" }, { currentBase: null }).warnings, []);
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
test("OCR numbers: look-alike letters, thousands commas, decimal commas", () => {
  assert.equal(ocrNumber("l5O"), 150);
  assert.equal(ocrNumber("1,080.00"), 1080);
  assert.equal(ocrNumber("3,75"), 3.75);
  assert.equal(ocrNumber("₹6,750"), 6750);
  assert.equal(ocrNumber("Box"), null);
  assert.equal(ocrNumber("gr"), null);
});
test("text read from a bill → date, bill number and rows", () => {
  const r = parseBillText(`ABC TRADERS
Invoice No: INV/045   Date: 21-12-2026
S.No Particulars Qty Rate Amount
1. Jazz Ring (Cherry) 2 gr 3.75 1,080.00
2 Crystal Round Box 1 540 540
Total 1,620.00
GST 7%`);
  assert.equal(r.billDate, "2026-12-21");
  assert.equal(r.billNo, "INV/045");
  assert.deepEqual(r.rows, [
    { name: "Jazz Ring (Cherry)", qty: "2", rate: "3.75", amount: "1080" },
    { name: "Crystal Round Box", qty: "1", rate: "540", amount: "540" },
  ]);
});
test("lines without enough numbers, totals and headings are not rows", () => {
  const r = parseBillText("Bill No 7\nParticulars Qty Rate Amount\nGrand Total 500\nThank you\nSingle 5\n");
  assert.deepEqual(r.rows, []);
  assert.equal(r.billNo, "7");
  assert.deepEqual(parseBillText("").rows, []);
});
test("pasted bill text: header lines fill bill no, date and total; the rest are rows", () => {
  const r = parsePastedBill(`M/s TVL
Bill No: 426
Date: 19/12/2026
N. Inox 1X4 Red | 3 | 11.50 | 4968
Zero Fitting | 43 | 40 | 1720
Total: 66,054`);
  assert.equal(r.billNo, "426");
  assert.equal(r.billDate, "2026-12-19");
  assert.equal(r.total, "66054");
  assert.deepEqual(r.rows, [
    { name: "N. Inox 1X4 Red", qty: "3", rate: "11.5", amount: "4968" },
    { name: "Zero Fitting", qty: "43", rate: "40", amount: "1720" },
  ]);
  assert.equal(parsePastedBill("No. 7\nDate 2026-12-05").billNo, "7");
  assert.equal(parsePastedBill("Date 2026-12-05").billDate, "2026-12-05");
  assert.deepEqual(parsePastedBill("Date Box | 2 | 5 | 1440").rows, [{ name: "Date Box", qty: "2", rate: "5", amount: "1440" }]);
  assert.deepEqual(parsePastedBill("").rows, []);
});
test("a line counted in pieces takes its rate per piece, even above ₹20", () => {
  assert.deepEqual(rateInfo(92, "pc"), { basis: "pc", perPiece: 92 });
  assert.equal(rateInfo(92).basis, "gr");
  assert.equal(ratePerPiece(135, "pc"), 135);
  assert.equal(expectedAmount(125, "pc", 92), 11500);
  assert.deepEqual(checkRow({ qty: "125", rate: "92", amount: "11500" }, { qtyUnit: "pc" }).errors, []);
  assert.deepEqual(checkRow({ qty: "10", rate: "115", amount: "1150" }, { qtyUnit: "gr" }).errors, []); // 10 GR at ₹115 a gross = ₹1,150
});
test("a quantity can carry its own unit: 72 pcs / 4 gr", () => {
  assert.deepEqual(parsePastedBill("N. Inox 1X4 Sandal | 72 pcs | 11 | 792").rows, [{ name: "N. Inox 1X4 Sandal", unit: "pc", qty: "72", rate: "11", amount: "792" }]);
  assert.deepEqual(parsePastedBill("Kia 1X4(H.W) | 2 gr | 15 | 4320").rows, [{ name: "Kia 1X4(H.W)", unit: "gr", qty: "2", rate: "15", amount: "4320" }]);
});
console.log(`\n${passed} passed`);
