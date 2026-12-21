// Supplier purchase bills → stock. Pure helpers (no React, no Firebase) so the rules are
// testable. A bill row is { name, qty, rate, amount }; the bill header has a unit for the
// Qty column (GR = 150 pieces, or plain pieces) and for the Rate column (per piece, or per GR).
// Rate on the bill is the BASE (cost) price.

export const PCS_PER_GR = 150; // same as PCS_PER_UNIT in pricingStore

const toNum = (v) => {
  if (v === null || v === undefined) return NaN;
  const s = String(v).replace(/[₹,\s]/g, "");
  if (s === "") return NaN;
  return Number(s);
};
export const parseNumber = toNum;

// "Jazz Ring (Cherry)" and "jazz ring cherry" are the same name
export function normName(s) {
  return String(s ?? "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

// products: [{ key, name, folderName }]
// → { status: "exact" | "likely" | "ambiguous" | "none", product?, candidates? }
export function matchProduct(name, products) {
  const n = normName(name);
  if (!n) return { status: "none" };
  const named = products.filter((p) => normName(p.name));
  const exact = named.filter((p) => normName(p.name) === n);
  if (exact.length === 1) return { status: "exact", product: exact[0] };
  if (exact.length > 1) return { status: "ambiguous", candidates: exact };
  const tokens = n.split(" ");
  const likely = named.filter((p) => {
    const pn = normName(p.name);
    const ptokens = pn.split(" ");
    return tokens.every((t) => ptokens.includes(t)) || ptokens.every((t) => tokens.includes(t));
  });
  if (likely.length === 1) return { status: "likely", product: likely[0] };
  if (likely.length > 1) return { status: "ambiguous", candidates: likely };
  return { status: "none" };
}

// quantity on the bill → whole pieces to add to stock
export function toPieces(qty, qtyUnit) {
  const q = toNum(qty);
  if (!(q > 0)) return 0;
  return Math.round(qtyUnit === "pc" ? q : q * PCS_PER_GR);
}

// rate on the bill → rupees per piece (the base price)
export function ratePerPiece(rate, rateUnit) {
  const r = toNum(rate);
  if (!(r > 0)) return null;
  return Math.round((rateUnit === "gr" ? r / PCS_PER_GR : r) * 10000) / 10000;
}

// What qty × rate should come to, in rupees.
export function expectedAmount(qty, qtyUnit, rate, rateUnit) {
  const pieces = toPieces(qty, qtyUnit);
  const perPc = ratePerPiece(rate, rateUnit);
  if (!pieces || perPc === null) return null;
  return Math.round(pieces * perPc * 100) / 100;
}

const tolerance = (amount) => Math.max(1, Math.abs(amount) * 0.005);

// Issues for one row. "errors" stop the bill being applied; "warnings" don't.
//   errors  : qty | rate | amount | amount_mismatch
//   warnings: base_differs
export function checkRow({ qty, rate, amount }, { qtyUnit = "gr", rateUnit = "pc", currentBase = null } = {}) {
  const errors = [];
  const warnings = [];
  if (!(toNum(qty) > 0)) errors.push("qty");
  if (!(toNum(rate) > 0)) errors.push("rate");
  const amt = toNum(amount);
  if (!(amt > 0)) errors.push("amount");
  if (errors.length === 0) {
    const exp = expectedAmount(qty, qtyUnit, rate, rateUnit);
    if (exp !== null && Math.abs(exp - amt) > tolerance(amt)) errors.push("amount_mismatch");
    const perPc = ratePerPiece(rate, rateUnit);
    if (currentBase !== null && perPc !== null && Math.abs(perPc - currentBase) > 0.005) warnings.push("base_differs");
  }
  return { errors, warnings };
}

// Sum of the Amount column.
export function sumAmounts(rows) {
  const t = rows.reduce((s, r) => s + (toNum(r.amount) > 0 ? toNum(r.amount) : 0), 0);
  return Math.round(t * 100) / 100;
}

// "Total on the bill" (optional) must match the sum of the rows.
export function totalMatches(rows, printedTotal) {
  const p = toNum(printedTotal);
  if (!(p > 0)) return true; // not given → nothing to compare
  return Math.abs(sumAmounts(rows) - p) <= tolerance(p);
}

// Pasted rows: "Jazz Ring (Cherry)<TAB>12<TAB>3.75<TAB>6750" (tabs from a spreadsheet),
// or "Jazz Ring (Cherry)  12  3.75  6750" (trailing numbers). → [{ name, qty, rate, amount }]
export function parsePastedRows(text) {
  const out = [];
  for (const raw of String(text ?? "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    let name;
    let nums;
    const cells = line.split(/\t|\|/).map((c) => c.trim()).filter((c) => c !== "");
    if (cells.length >= 2) {
      name = cells[0];
      nums = cells.slice(1).map(toNum).filter((x) => Number.isFinite(x));
    } else {
      const parts = line.split(/\s+/);
      nums = [];
      while (parts.length > 1 && nums.length < 3 && Number.isFinite(toNum(parts[parts.length - 1]))) {
        nums.unshift(toNum(parts.pop()));
      }
      name = parts.join(" ");
    }
    if (!name) continue;
    out.push({
      name,
      qty: nums[0] !== undefined ? String(nums[0]) : "",
      rate: nums[1] !== undefined ? String(nums[1]) : "",
      amount: nums[2] !== undefined ? String(nums[2]) : "",
    });
  }
  return out;
}

// One bill is recorded once: id = date + bill number.
export function billId(billDate, billNo) {
  const no = String(billNo ?? "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(billDate ?? "")) || !no) return null;
  return `${billDate}_${no}`.slice(0, 80);
}
