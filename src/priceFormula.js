// The price formula used by the Prices form's optional calculator.
//
//   gross cost   = cost per piece × pieces per set (144)
//   + transport & tax        (7 %)
//   + printing & fitting     (4 × ₹80 = ₹320 per set)
//   + profit margin          (retail 60 %, wholesale 25 %)
//   ÷ pieces per set         → price per piece
//
// Example: cost 3.75 → retail 9.9756 (₹10), wholesale 7.7934 (₹8).

export const FORMULA_DEFAULTS = {
  pcsPerSet: 144,
  taxPct: 7,
  printQty: 4,
  printRate: 80,
  retailMarginPct: 60,
  wholesaleMarginPct: 25,
};

const num = (v) => (v === "" || v === null || v === undefined ? NaN : Number(v));

function perPiece(cost, pcs, taxPct, printTotal, marginPct) {
  const set = cost * pcs;
  const withTax = set + (set * taxPct) / 100;
  const withPrint = withTax + printTotal;
  const withMargin = withPrint + (withPrint * marginPct) / 100;
  return withMargin / pcs;
}

// → { ok:true, retail, wholesale, retailRounded, wholesaleRounded }  (exact figures to 4 decimals)
//   or { ok:false, code } when an input is missing / not a sensible number.
export function computePrices(input = {}) {
  const f = { ...FORMULA_DEFAULTS, ...input };
  const cost = num(f.cost);
  const pcs = num(f.pcsPerSet);
  const tax = num(f.taxPct);
  const qty = num(f.printQty);
  const rate = num(f.printRate);
  const rm = num(f.retailMarginPct);
  const wm = num(f.wholesaleMarginPct);
  if (!(cost > 0)) return { ok: false, code: "cost" };
  if (!(pcs > 0)) return { ok: false, code: "pieces" };
  for (const [v, code] of [[tax, "tax"], [qty, "printing"], [rate, "printing"], [rm, "retailMargin"], [wm, "wholesaleMargin"]]) {
    if (!Number.isFinite(v) || v < 0) return { ok: false, code };
  }
  const printTotal = qty * rate;
  const round4 = (x) => Math.round(x * 10000) / 10000;
  const retail = round4(perPiece(cost, pcs, tax, printTotal, rm));
  const wholesale = round4(perPiece(cost, pcs, tax, printTotal, wm));
  return {
    ok: true,
    retail,
    wholesale,
    retailRounded: Math.round(retail),
    wholesaleRounded: Math.round(wholesale),
  };
}
