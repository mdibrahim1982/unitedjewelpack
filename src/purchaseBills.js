// Supplier purchase bills → stock. Pure helpers (no React, no Firebase) so the rules are
// testable. A bill row is { name, qty, rate, amount }; the bill header has a unit for the
// Qty column (GR = 144 pieces on the supplier's bill, or plain pieces).
// The Rate on the bill is the BASE (cost) price, and it is read like this:
//     rate up to ₹20  → it is already the price of ONE PIECE
//     rate above ₹20  → it is the price of one GR, so piece price = rate ÷ 144

export const PCS_PER_GR = 144; // the supplier's gross (not the 150-piece ordering pack)
export const RATE_PER_GR_ABOVE = 20;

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

// Folders whose bill quantity is already in PIECES (never gross): the small, cheap items.
export const PIECE_COUNTED_FOLDERS = ["zip-calcutta", "d-cut-shopper-bags", "surukku-pouches", "16x10-set", "choker-boxes"];
// the unit a bill line is counted in: pieces for those folders, otherwise the bill's chosen unit
export const unitForFolder = (folderId, billUnit = "gr") => (PIECE_COUNTED_FOLDERS.includes(folderId) ? "pc" : billUnit);

// quantity on the bill → whole pieces to add to stock
export function toPieces(qty, qtyUnit) {
  const q = toNum(qty);
  if (!(q > 0)) return 0;
  return Math.round(qtyUnit === "pc" ? q : q * PCS_PER_GR);
}

// Rate on the bill → { basis: "pc" | "gr", perPiece } (perPiece is exact, not rounded)
// For a line counted in PIECES the rate is always per piece (a ₹92 box is ₹92 each, not ₹92 a gross).
export function rateInfo(rate, qtyUnit = "gr") {
  const r = toNum(rate);
  if (!(r > 0)) return null;
  if (qtyUnit === "pc") return { basis: "pc", perPiece: r };
  return r > RATE_PER_GR_ABOVE ? { basis: "gr", perPiece: r / PCS_PER_GR } : { basis: "pc", perPiece: r };
}

// rupees per piece (the base price), to 4 decimals
export function ratePerPiece(rate, qtyUnit = "gr") {
  const info = rateInfo(rate, qtyUnit);
  return info ? Math.round(info.perPiece * 10000) / 10000 : null;
}

// What qty × rate should come to, in rupees.
export function expectedAmount(qty, qtyUnit, rate) {
  const pieces = toPieces(qty, qtyUnit);
  const info = rateInfo(rate, qtyUnit);
  if (!pieces || !info) return null;
  return Math.round(pieces * info.perPiece * 100) / 100;
}

const tolerance = (amount) => Math.max(1, Math.abs(amount) * 0.005);

// Issues for one row. "errors" stop the bill being applied; "warnings" don't.
//   errors  : qty | rate | amount | amount_mismatch
//   warnings: base_differs
export function checkRow({ qty, rate, amount }, { qtyUnit = "gr", currentBase = null } = {}) {
  const errors = [];
  const warnings = [];
  if (!(toNum(qty) > 0)) errors.push("qty");
  if (!(toNum(rate) > 0)) errors.push("rate");
  const amt = toNum(amount);
  if (!(amt > 0)) errors.push("amount");
  if (errors.length === 0) {
    const exp = expectedAmount(qty, qtyUnit, rate);
    if (exp !== null && Math.abs(exp - amt) > tolerance(amt)) errors.push("amount_mismatch");
    const perPc = ratePerPiece(rate, qtyUnit);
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
    let unit = "";
    if (cells.length >= 2) {
      name = cells[0];
      // the quantity may carry its unit: "72 pcs" or "4 gr" (otherwise the folder / bill setting decides)
      const um = cells[1].match(/^([\d.,]+)\s*(pcs?|pieces?|nos?|gr|grs|gross)\.?$/i);
      if (um) { cells[1] = um[1]; unit = /^(gr|grs|gross)$/i.test(um[2]) ? "gr" : "pc"; }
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
      ...(unit ? { unit } : {}),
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

// ---------------------------------------------------------------------------------------------
// Text read from a bill picture (OCR) → header + rows. OCR is never perfect, so this is forgiving
// and the admin always checks the rows against the picture before applying.
const SKIP_LINE = /\b(sub\s*-?\s*total|grand\s*total|total|gst|cgst|sgst|igst|tax|round\s*off|invoice|bill\s*no|phone|mobile|gstin|address|thank|signature|bank|a\/c|ifsc|particulars|description|hsn)\b/i;
const UNIT_WORD = /^(gr|grs|gro|gross|pcs|pc|nos|no|set|sets)\.?$/i;

// "l5O" → 150, "3,75" → 3.75, "1,125" → 1125, "₹6,750.00" → 6750; null if it isn't a number
export function ocrNumber(token) {
  let t = String(token).replace(/[₹]|rs\.?/gi, "").trim();
  if (!/\d/.test(t)) return null;
  if (!/^[\dOolI|.,]+$/.test(t)) return null;
  t = t.replace(/[Oo]/g, "0").replace(/[lI|]/g, "1");
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) t = t.replace(/,/g, "");
  else if (/^\d+,\d{1,2}$/.test(t)) t = t.replace(",", ".");
  else t = t.replace(/,/g, "");
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

function isoDate(d, m, y) {
  d = Number(d); m = Number(m); y = Number(y);
  if (y < 100) y += 2000;
  if (!(d >= 1 && d <= 31 && m >= 1 && m <= 12 && y >= 2000 && y <= 2100)) return null;
  const p = (n) => String(n).padStart(2, "0");
  return `${y}-${p(m)}-${p(d)}`;
}

// → { billDate: "YYYY-MM-DD" | "", billNo: string, rows: [{ name, qty, rate, amount }] }
export function parseBillText(text) {
  const lines = String(text ?? "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  let billDate = "";
  let billNo = "";
  for (const line of lines) {
    if (!billDate) {
      const m = line.match(/\b(\d{1,2})\s*[\/\-.]\s*(\d{1,2})\s*[\/\-.]\s*(\d{2,4})\b/);
      if (m) billDate = isoDate(m[1], m[2], m[3]) || "";
    }
    if (!billNo) {
      const m = line.match(/\b(?:bill|invoice|inv)\s*(?:no|number|num|#)?\s*[.:\-#]*\s*([A-Za-z0-9][A-Za-z0-9\/\-]*)/i);
      if (m && /\d/.test(m[1])) billNo = m[1];
    }
  }
  const rows = [];
  for (const raw of lines) {
    if (SKIP_LINE.test(raw)) continue;
    let tokens = raw.replace(/[|]/g, " ").split(/\s+/).filter(Boolean);
    if (tokens.length > 1 && /^\d{1,3}[.)]?$/.test(tokens[0]) && /[\p{L}]/u.test(tokens[1])) tokens = tokens.slice(1); // serial no.
    const nums = [];
    while (tokens.length > 1 && nums.length < 4) {
      const last = tokens[tokens.length - 1];
      if (UNIT_WORD.test(last)) { tokens.pop(); continue; }
      const n = ocrNumber(last);
      if (n === null) break;
      nums.unshift(n);
      tokens.pop();
    }
    const name = tokens.join(" ").replace(/[^\p{L}\p{N}()./&+\- ]+/gu, " ").replace(/\s+/g, " ").trim();
    if (nums.length < 2 || (name.match(/\p{L}/gu) || []).length < 2) continue;
    const last3 = nums.slice(-3);
    rows.push({
      name,
      qty: String(last3[0]),
      rate: String(last3[1]),
      amount: last3[2] !== undefined ? String(last3[2]) : "",
    });
  }
  return { billDate, billNo, rows };
}

// The text a person pastes (for example the split-up lines Claude gives for a handwritten bill):
//   Bill No: 426            ← optional header lines
//   Date: 19/12/2026
//   N. Inox 1X4 Red | 3 | 11.50 | 4968
//   Total: 66054
// → { billNo, billDate, total, rows }
export function parsePastedBill(text) {
  let billNo = "";
  let billDate = "";
  let total = "";
  const rest = [];
  for (const raw of String(text ?? "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (!/[|\t]/.test(line)) {
      let m = line.match(/^(?:(?:bill|invoice|inv)\s*(?:no|number|#)?|no)\.?\s*[:=\-]?\s*([A-Za-z0-9][A-Za-z0-9\/\-]*)$/i);
      if (m && /\d/.test(m[1])) { billNo = m[1]; continue; }
      m = line.match(/^(?:bill\s*)?date\s*[:=\-]?\s*(\d{1,4})\s*[\/\-.]\s*(\d{1,2})\s*[\/\-.]\s*(\d{1,4})$/i);
      if (m) {
        const iso = Number(m[1]) > 31 ? isoDate(m[3], m[2], m[1]) : isoDate(m[1], m[2], m[3]);
        if (iso) { billDate = iso; continue; }
      }
      m = line.match(/^(?:grand\s*)?total(?:\s*amount)?\s*[:=\-]\s*[₹\s]*([\d.,]+)$/i);
      if (m && toNum(m[1]) > 0) { total = String(toNum(m[1])); continue; }
      if (/^(?:m\/s|supplier|party|customer|bill from)\b/i.test(line)) continue;
    }
    rest.push(line);
  }
  return { billNo, billDate, total, rows: parsePastedRows(rest.join("\n")) };
}
