// Fitting charge added to a product's base price.
//
// Some products (1x4, 1x2, Zero, No.1 …) are bought without their fitting. The fitting costs a
// fixed amount per GR (144 pieces), so the base price per piece is
//     base = item rate + (fitting charge per GR ÷ 144)
// where the per-piece fitting is rounded UP to the next 5 paise (250 ÷ 144 = 1.736 → 1.75).
// Which charge an item gets is decided by words in its name ("1x4" in "N. Inox 1X4 Red").
import { roundUpToFivePaise } from "./priceFormula.js";

export const FITTING_KEY = "ujp_fitting_charges_v1";
export const FITTING_DEFAULTS = [{ match: "1x4", perGr: 250 }];

// letters and digits only, lower case: "N. Inox 1X4 Red" → "ninox1x4red", "No.1" → "no1"
export const squash = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9\u0B80-\u0BFF]+/g, "");

export function cleanTable(rows) {
  const out = [];
  for (const r of Array.isArray(rows) ? rows : []) {
    const match = String(r && r.match != null ? r.match : "").trim();
    const perGr = Number(r && r.perGr);
    if (squash(match) && Number.isFinite(perGr) && perGr >= 0) out.push({ match, perGr });
  }
  return out;
}

export function readFittingTable() {
  try {
    const raw = localStorage.getItem(FITTING_KEY);
    if (raw === null) return FITTING_DEFAULTS.map((r) => ({ ...r }));
    return cleanTable(JSON.parse(raw));
  } catch {
    return FITTING_DEFAULTS.map((r) => ({ ...r }));
  }
}

export function saveFittingTable(rows) {
  try { localStorage.setItem(FITTING_KEY, JSON.stringify(cleanTable(rows))); } catch { /* ignore */ }
}

// A line like "Zero Fitting" or "Inox 1X4 Fitting" on a bill IS the fitting charge for that type:
// its rate per GR is used for every item whose name contains the words before "Fitting".
export const isFittingName = (name) => squash(name).includes("fitting");
export function deriveFromBill(rows) {
  const out = [];
  for (const r of rows) {
    const word = String(r.name || "").replace(/fitting/gi, "").replace(/[\s.\-–]+$/g, "").trim();
    const perGr = Number(r.perGr);
    if (isFittingName(r.name) && squash(word) && Number.isFinite(perGr) && perGr > 0) out.push({ match: word, perGr: Math.round(perGr * 100) / 100 });
  }
  return out;
}
// the saved table with the bill's own fitting lines added (the bill wins)
export function mergeTables(billRows, saved) {
  const seen = new Set();
  const out = [];
  for (const r of [...billRows, ...cleanTable(saved)]) {
    const k = squash(r.match);
    if (!seen.has(k)) { seen.add(k); out.push(r); }
  }
  return out;
}

// → { match, perGr, perPiece } for the first row whose words appear in the name, else null
export function fittingFor(name, table) {
  const n = squash(name);
  if (!n || isFittingName(name)) return null; // the fitting lines themselves get no fitting added
  for (const r of cleanTable(table)) {
    if (r.perGr > 0 && n.includes(squash(r.match))) {
      return { match: r.match, perGr: r.perGr, perPiece: roundUpToFivePaise(r.perGr / 144) };
    }
  }
  return null;
}

const round4 = (x) => Math.round(x * 10000) / 10000;

// base price per piece = piece rate + fitting per piece (null if the rate is unknown)
export function baseWithFitting(pieceRate, name, table) {
  if (pieceRate === null || pieceRate === undefined || !Number.isFinite(Number(pieceRate))) return null;
  const f = fittingFor(name, table);
  return round4(Number(pieceRate) + (f ? f.perPiece : 0));
}
