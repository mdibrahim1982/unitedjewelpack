// How many printings and fittings each kind of product needs. They feed the price formula:
//   printing & fitting charge per set = printing count × ₹ + fitting count × ₹
// The kind is worked out from the item's NAME first (1x2, 1x4, No.1), otherwise from its FOLDER.
// Products that match nothing keep the formula box's own counts.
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
  // only printing (5), no fitting
  "zip-calcutta": [5, 0],
  "choker-boxes": [5, 0],
  "surukku-pouches": [5, 0],
};

// folderSlug may be a backup folder ("backup-ring-boxes"). → { print, fit } or null
export function chargeCountsFor(name, folderSlug) {
  const n = plain(name);
  for (const [re, print, fit] of NAME_COUNTS) if (re.test(n)) return { print, fit };
  const slug = String(folderSlug || "").replace(/^backup-/, "");
  const f = FOLDER_COUNTS[slug];
  return f ? { print: f[0], fit: f[1] } : null;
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
  return c ? { ...formula, printQty: c.print, fittingQty: c.fit } : null;
}

// Printing + fitting charge for ONE piece = (printing count × ₹ + fitting count × ₹) ÷ pieces per set.
export function printFitPerPiece(formula, counts) {
  if (!counts) return 0;
  const n = (v, d) => (Number.isFinite(Number(v)) && String(v).trim() !== "" ? Number(v) : d);
  const per = n(formula.pcsPerSet, 144) || 144;
  const x = (counts.print * n(formula.printRate, 80) + counts.fit * n(formula.fittingRate, 80)) / per;
  return Math.round(x * 10000) / 10000;
}
