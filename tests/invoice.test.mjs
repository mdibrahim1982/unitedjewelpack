// Run with:  npm test
import assert from "node:assert/strict";
import { amountInWords, formatIndian, buildInvoicePdf } from "../src/invoicePdf.js";

let passed = 0;
const test = (name, fn) => {
  try { fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { console.error(`  ✗ ${name}\n    ${e.message}`); process.exitCode = 1; }
};

test("Indian digit grouping", () => {
  assert.equal(formatIndian(6094), "6,094");
  assert.equal(formatIndian(123456), "1,23,456");
  assert.equal(formatIndian(12345678), "1,23,45,678");
  assert.equal(formatIndian(0), "0");
});
test("amount in words matches the reference bill", () => {
  assert.equal(amountInWords(6094), "Six Thousand Ninety Four rupees only");
  assert.equal(amountInWords(0), "Zero rupees only");
  assert.equal(amountInWords(100000), "One Lakh rupees only");
  assert.equal(amountInWords(12345678), "One Crore Twenty Three Lakh Forty Five Thousand Six Hundred Seventy Eight rupees only");
  assert.equal(amountInWords(115), "One Hundred Fifteen rupees only");
});
test("PDF is well-formed, and long bills paginate", () => {
  const base = { invoiceNo: "X", dateText: "1 Jan 2027", shopName: "S", mobile: "9", itemsTotal: 10, extra: 0, roundOff: 0, total: 10, oldBalance: 0, totalBalance: 10 };
  const mk = (n) => Array.from({ length: n }, (_, i) => ({ caption: `P${i}`, unitPrice: 1, pieces: 10, amount: 10 }));
  const small = buildInvoicePdf({ ...base, rows: mk(3) });
  const big = buildInvoicePdf({ ...base, rows: mk(60) });
  const txt = (b) => Buffer.from(b).toString("latin1");
  assert.equal(txt(small).slice(0, 8), "%PDF-1.4");
  assert.ok(txt(small).endsWith("%%EOF"));
  assert.equal((txt(small).match(/\/Type \/Page /g) || []).length, 1);
  assert.ok((txt(big).match(/\/Type \/Page /g) || []).length >= 3);
});
console.log(`\n${passed} passed`);
