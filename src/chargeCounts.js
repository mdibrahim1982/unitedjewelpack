// How many printings and fittings each kind of product needs. They feed the price formula:
//   printing & fitting charge per set = printing count × ₹ + fitting count × ₹
// The kind is worked out from the item's NAME first (1x2, 1x4, No.1), otherwise from its FOLDER.
// Products that match nothing have no counts: the admin types them.
import { ITEM_CHARGES } from "./itemCharges.js";
export const chargeKey = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
const squash = chargeKey;

// The admin's saved changes (edited on the Prices tab, kept in Firestore `itemCharges`), key → [pq, pr, fq, fr].
// They win over the built-in sheet in itemCharges.js. Set by ItemChargesProvider.
let overrides = {};
export function setChargeOverrides(map) {
  overrides = map && typeof map === "object" ? map : {};
}
const plain = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

// [pattern, printing count, fitting count] — the first match wins
export const NAME_COUNTS = [
  [/\b1 ?x ?2\b/, 2, 2],
  [/\b1 ?x ?4\b/, 4, 4],
  [/\bno ?1\b/, 1, 1],
];

// folder slug → [printing count, fitting count]
export const FOLDER_COUNTS = {
  "ring-boxes": [2, 2],
  "kammal-boxes": [2, 2],
  "bangle-boxes": [2, 2],
  "jimiki-boxes": [2, 2],
  "chain-boxes": [2, 2],
  "mini-round-boxes": [1, 1],
  "coin-boxes": [1, 1],
  "no-5-boxes": [1, 1],
  // 1 printing at ₹5 and 1 fitting at ₹0 (rates in RATE_OVERRIDES)
  "zip-calcutta": [1, 1],
  "choker-boxes": [1, 1],
  "surukku-pouches": [1, 1],
};

// folders whose printing / fitting ₹ each differ from the formula box's rates
export const RATE_OVERRIDES = {
  "zip-calcutta": { printRate: 5, fittingRate: 0 },
  "choker-boxes": { printRate: 5, fittingRate: 0 },
  "surukku-pouches": { printRate: 5, fittingRate: 0 },
};

// folderSlug may be a backup folder ("backup-ring-boxes"). → { print, fit } or null
export function chargeCountsFor(name, folderSlug) {
  // 1) the admin's saved charges, then the built-in sheet, by product name (a blank row = counts must be typed)
  const k = squash(name);
  const has = (o) => Object.prototype.hasOwnProperty.call(o, k);
  if (has(overrides) || has(ITEM_CHARGES)) {
    const r = has(overrides) ? overrides[k] : ITEM_CHARGES[k];
    return r ? { print: r[0], printRate: r[1], fit: r[2], fittingRate: r[3] } : null;
  }
  // 2) products not in the sheet (new ones): by words in the name, then by folder
  const n = plain(name);
  for (const [re, print, fit] of NAME_COUNTS) if (re.test(n)) return { print, fit };
  const slug = String(folderSlug || "").replace(/^backup-/, "");
  const f = FOLDER_COUNTS[slug];
  return f ? { print: f[0], fit: f[1], ...(RATE_OVERRIDES[slug] || {}) } : null;
}

// Counts typed by the admin for an item that matches nothing: both must be filled (0 or more).
export function typedCounts(printText, fitText) {
  const ok = (v) => String(v ?? "").trim() !== "" && Number.isFinite(Number(v)) && Number(v) >= 0;
  return ok(printText) && ok(fitText) ? { print: Number(printText), fit: Number(fitText) } : null;
}

// The formula with this item's own counts put in. Matched items use the table; an item that
// matches nothing uses the counts typed for it (`typed`), and with none there is NO price (null).
export function formulaWithCounts(formula, name, folderSlug, typed) {
  const c = chargeCountsFor(name, folderSlug) || typed || null;
  return c ? { ...formula, printQty: c.print, fittingQty: c.fit, ...(c.printRate !== undefined ? { printRate: c.printRate, fittingRate: c.fittingRate } : {}) } : null;
}

// Printing + fitting charge for ONE piece = (printing count × ₹ + fitting count × ₹) ÷ pieces per set.
export function printFitPerPiece(formula, counts) {
  if (!counts) return 0;
  const n = (v, d) => (Number.isFinite(Number(v)) && String(v).trim() !== "" ? Number(v) : d);
  const per = n(formula.pcsPerSet, 144) || 144;
  const pr = counts.printRate !== undefined ? counts.printRate : n(formula.printRate, 80);
  const fr = counts.fittingRate !== undefined ? counts.fittingRate : n(formula.fittingRate, 80);
  const x = (counts.print * pr + counts.fit * fr) / per;
  return Math.round(x * 10000) / 10000;
}
