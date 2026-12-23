// The price formula used by the Prices form's optional calculator.
//
//   gross cost   = cost per piece × pieces per set (144)
//   + transport & tax        (7 %)
//   + printing & fitting     (printing count × ₹80 + fitting count × ₹80; the default 4 + 0 = ₹320 per set)
//   + profit margin          (retail 60 %, wholesale 25 %)
//   ÷ pieces per set         → price per piece
//
// Example: cost 3.75 → retail 9.9756 (₹10.00), wholesale 7.7934 (₹7.80).
// "Rounded" figures go UP to the next 5 paise.

export const FORMULA_DEFAULTS = {
  pcsPerSet: 144,
  taxPct: 7,
  printQty: 4, // printing count
  printRate: 80,
  fittingQty: 0, // fitting count
  fittingRate: 80,
  retailMarginPct: 60,
  wholesaleMarginPct: 25,
};

// Round UP to the next 5 paise: 12.97 → 13.00, 10.03 → 10.05, 10.06 → 10.10, 10.13 → 10.15,
// 10.16 → 10.20. A figure already on a 5-paise step (10.05, 10.10…) is left as it is.
export function roundUpToFivePaise(x) {
  const n = Number(x);
  if (!Number.isFinite(n)) return n;
  const paise = Math.round(n * 10000) / 100; // clean float dust, keep 2 decimals of paise
  return Math.round((Math.ceil(paise / 5 - 1e-9) * 5)) / 100;
}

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
  const fqty = num(f.fittingQty);
  const frate = num(f.fittingRate);
  const rm = num(f.retailMarginPct);
  const wm = num(f.wholesaleMarginPct);
  if (!(cost > 0)) return { ok: false, code: "cost" };
  if (!(pcs > 0)) return { ok: false, code: "pieces" };
  for (const [v, code] of [[tax, "tax"], [qty, "printing"], [rate, "printing"], [fqty, "printing"], [frate, "printing"], [rm, "retailMargin"], [wm, "wholesaleMargin"]]) {
    if (!Number.isFinite(v) || v < 0) return { ok: false, code };
  }
  const printTotal = qty * rate + fqty * frate;
  const round4 = (x) => Math.round(x * 10000) / 10000;
  const retail = round4(perPiece(cost, pcs, tax, printTotal, rm));
  const wholesale = round4(perPiece(cost, pcs, tax, printTotal, wm));
  return {
    ok: true,
    retail,
    wholesale,
    retailRounded: roundUpToFivePaise(retail),
    wholesaleRounded: roundUpToFivePaise(wholesale),
  };
}
