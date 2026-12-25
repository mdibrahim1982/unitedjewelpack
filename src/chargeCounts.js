// Printing and fitting quantity and ₹ each of every product. They feed the price formula:
//   printing & fitting charge per set = printing quantity × ₹ + fitting quantity × ₹
// Found by the product's NAME in the admin's saved charges, then in the built-in sheet (itemCharges.js).
// A product in neither has no charges: its counts must be typed (or saved in the editor).
import { ITEM_CHARGES } from "./itemCharges.js";
export const chargeKey = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
const squash = chargeKey;

// The admin's saved changes (edited on the Prices tab, kept in Firestore `itemCharges`), key → [pq, pr, fq, fr].
// They win over the built-in sheet in itemCharges.js. Set by ItemChargesProvider.
let overrides = {};
export function setChargeOverrides(map) {
  overrides = map && typeof map === "object" ? map : {};
}
// folderSlug is not used any more (kept so callers need no change). → { print, printRate, fit, fittingRate } or null
export function chargeCountsFor(name, folderSlug) {
  // 1) the admin's saved charges, then the built-in sheet, by product name (a blank row = counts must be typed)
  const k = squash(name);
  const has = (o) => Object.prototype.hasOwnProperty.call(o, k);
  if (has(overrides) || has(ITEM_CHARGES)) {
    const r = has(overrides) ? overrides[k] : ITEM_CHARGES[k];
    return r ? { print: r[0], printRate: r[1], fit: r[2], fittingRate: r[3] } : null;
  }
  // 2) a product that is in neither has NO charges: it is never guessed from its name or folder.
  //    The admin types its counts, or saves its charges in the "Printing & fitting charges per item" editor.
  return null;
}

// Charges typed by the admin for an item that has none: all four must be filled (0 or more).
export function typedCounts(printQty, printRate, fitQty, fitRate) {
  const ok = (v) => String(v ?? "").trim() !== "" && Number.isFinite(Number(v)) && Number(v) >= 0;
  if (String(fitQty ?? "").trim() === "") fitQty = 0; // a blank fitting quantity means none
  return ok(printQty) && ok(printRate) && ok(fitQty) && ok(fitRate)
    ? { print: Number(printQty), printRate: Number(printRate), fit: Number(fitQty), fittingRate: Number(fitRate) }
    : null;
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
