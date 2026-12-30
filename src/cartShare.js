import { waLink, waLinkTo, GPAY_NAME, GPAY_NUMBER, payLink } from "./data";
import { roundTotal } from "./money";
import { PCS_PER_UNIT } from "./pricingStore";

// ===================== cart → WhatsApp order =====================
// wa.me links can only pre-fill text (no attachments), so "Place Order"
// opens a WhatsApp chat with the owner's number pre-filled with a message
// listing every cart item, its folder, quantity, rate per piece, and
// line/grand total value (rate × qty × PCS_PER_UNIT). Every item carries
// its own unit price (₹ per pc), captured when it was added to the cart;
// an item with no price yet (0) is sent as "price on request".
//
// `extraAmount` is an optional manual add-on (e.g. a delivery charge)
// entered in the cart; when present it's shown as its own line and folded
// into the grand total.

// Short, human-friendly reference for an order id ("order-1700…-ab12c" → "AB12C"),
// quoted in the WhatsApp message so the admin can find it in the Orders tab.
export function orderRefOf(id) {
  return String(id || "").slice(-5).toUpperCase();
}

// `tr(key, vars)` is the app's translate function, so the message is written
// in the language the shopper is using (English or Tamil). `folderNameOf(item)`
// supplies the folder name in that language too. Product captions are kept
// exactly as they appear in the catalogue.
export function buildCartOrderMessage(
  items,
  extraAmount = 0,
  shopDetails = {},
  orderRef = "",
  tr = (key) => key,
  folderNameOf = (it) => it.folderName,
  approveUrl = ""
) {
  const unitOf = (it) => {
    const own = Number(it.unitPrice);
    return Number.isFinite(own) && own > 0 ? own : 0;
  };
  const multiplierOf = (it) => it.pcsPerUnit ?? PCS_PER_UNIT;
  const qtyUnitOf = (it) => (multiplierOf(it) === 1 ? "PCS" : "GR");
  const piecesOf = (it) => it.qty * multiplierOf(it);
  const lineTotal = (it) => piecesOf(it) * unitOf(it);
  const totalPieces = items.reduce((sum, it) => sum + piecesOf(it), 0);
  const itemsTotal = items.reduce((sum, it) => sum + lineTotal(it), 0);
  const safeExtra = Number(extraAmount) > 0 ? Number(extraAmount) : 0;
  // Same rounding the cart shows: nearest rupee, difference on its own line.
  const { amount, rounded: totalValue, roundOff } = roundTotal(itemsTotal + safeExtra);
  const shopName = (shopDetails.shopName || "").trim();
  const location = (shopDetails.location || "").trim();
  const mobile = (shopDetails.mobile || "").trim();
  const salesRepName = (shopDetails.salesRepName || "").trim();

  const itemLine = (it, i) =>
    `${i + 1}. ${it.caption || tr("wa_untitled")} — ${folderNameOf(it)} — ` +
    tr("wa_qty", { qty: it.qty, unit: qtyUnitOf(it), pcs: piecesOf(it) }) +
    (unitOf(it) === 0
      ? ` — ${tr("wa_priceOnRequest")}`
      : ` — ₹${unitOf(it)}/pc — ₹${lineTotal(it)}`);

  const lines = [
    tr("wa_greeting"),
    ...(orderRef ? [tr("wa_orderRef", { ref: orderRef })] : []),
    ...(shopName ? [tr("wa_shopName", { value: shopName })] : []),
    ...(location ? [tr("wa_location", { value: location })] : []),
    ...(mobile ? [tr("wa_mobile", { value: mobile })] : []),
    ...(salesRepName ? [tr("wa_salesRep", { value: salesRepName })] : []),
    ...(shopDetails.placedBy === "admin" ? [tr("wa_placedByAdmin")] : []),
    "",
    ...items.map(itemLine),
    ...(safeExtra > 0 ? ["", tr("wa_extraCharge", { value: safeExtra })] : []),
    ...(roundOff !== 0
      ? [
          "",
          tr("wa_amount", { value: amount }),
          tr("wa_roundOff", { sign: roundOff > 0 ? "+" : "-", value: Math.abs(roundOff) }),
        ]
      : []),
    "",
    tr(items.length === 1 ? "wa_total_one" : "wa_total_other", {
      count: items.length,
      pcs: totalPieces,
      total: totalValue,
    }),
    ...(approveUrl ? ["", tr("wa_approveLink", { url: approveUrl })] : []),
    "",
    tr("wa_closing"),
  ];
  return lines.join("\n");
}

export function whatsappCartOrderLink(
  items,
  extraAmount = 0,
  shopDetails = {},
  orderRef = "",
  tr,
  folderNameOf,
  approveUrl = ""
) {
  return waLink(
    buildCartOrderMessage(items, extraAmount, shopDetails, orderRef, tr, folderNameOf, approveUrl)
  );
}

// ===================== dispatch → WhatsApp to the customer =====================
// Sent when the admin confirms a dispatch. `sent` is [{ key, caption,
// folderName, pieces, unitPrice }] — only what was ACTUALLY dispatched (so a
// product that was reduced, removed or added shows the real quantity). The
// total follows the same rule as the cart: rate × pieces, plus any extra
// charge on the order, rounded to the nearest rupee with the round-off shown.
// The GPay block is fixed text (not translated) so the details stay exact.
// Figures shared by the WhatsApp message and the PDF bill, so they always agree.
// `sent` = [{ caption, folderName, pieces, unitPrice }] (only what was dispatched).
export function dispatchTotals(order, sent, oldBalance = 0) {
  const rows = sent
    .filter((s) => s.pieces > 0)
    .map((s) => {
      const unitPrice = Number(s.unitPrice) > 0 ? Number(s.unitPrice) : 0;
      return { ...s, unitPrice, amount: Math.round(s.pieces * unitPrice * 100) / 100 };
    });
  const itemsTotal = rows.reduce((sum, r) => sum + r.amount, 0);
  const extra = Number(order.extraAmount) > 0 ? Number(order.extraAmount) : 0;
  const { amount, rounded: total, roundOff } = roundTotal(itemsTotal + extra);
  const old = Number.isFinite(Number(oldBalance)) ? Number(oldBalance) : 0;
  return {
    rows,
    itemsTotal,
    extra,
    amount,
    roundOff,
    total,
    totalPieces: rows.reduce((sum, r) => sum + r.pieces, 0),
    oldBalance: old,
    totalBalance: total + old, // this order's total + what the customer already owed
  };
}

export function buildDispatchMessage(order, sent, tr = (k) => k, qtyText = (p) => `${p} pc`, oldBalance = 0) {
  const d = dispatchTotals(order, sent, oldBalance);
  const shop = (order.shopName || "").trim();

  const itemLine = (s, i) =>
    `${i + 1}. ${s.caption || tr("wa_untitled")} — ${s.folderName} — ${qtyText(s.pieces, order)}` +
    (s.unitPrice === 0
      ? ` — ${tr("wa_priceOnRequest")}`
      : ` — ₹${s.unitPrice}/pc — ₹${s.amount}`);

  return [
    tr("wd_greeting", { shop }),
    // Who we are and why they are getting this: a first-time buyer may not have our number saved.
    tr("wd_intro"),
    "",
    tr("wd_dispatched", { ref: orderRefOf(order.id) }),
    "",
    ...d.rows.map(itemLine),
    ...(d.extra > 0 ? ["", tr("wa_extraCharge", { value: d.extra })] : []),
    ...(d.roundOff !== 0
      ? [
          "",
          tr("wa_amount", { value: d.amount }),
          tr("wa_roundOff", { sign: d.roundOff > 0 ? "+" : "-", value: Math.abs(d.roundOff) }),
        ]
      : []),
    "",
    tr(d.rows.length === 1 ? "wa_total_one" : "wa_total_other", {
      count: d.rows.length,
      pcs: d.totalPieces,
      total: d.total,
    }),
    "",
    // Fixed English labels, like the GPay block below them.
    `Old Balance: ₹${d.oldBalance}`,
    `Total Balance: ₹${d.totalBalance}`,
    "",
    "Gpay",
    "----",
    `Name: ${GPAY_NAME}`,
    `Gpay Number: ${GPAY_NUMBER}`,
    "",
    tr("wd_save"),
    tr("wd_closing"),
  ].join("\n");
}

// Text for the "Bill Caption" button: pasted as the caption under the PDF bill.
// Always in Tamil with the GPay block, whatever language the admin is using.
export function buildBillCaption(totals) {
  return [
    `பழைய பில் தொகை:  ₹${totals.oldBalance}`,
    `மொத்த தொகை : ₹${totals.totalBalance}`,
    "",
    "Gpay",
    "-----",
    `பெயர்: ${GPAY_NAME}`,
    `நம்பர்:  ${GPAY_NUMBER}`,
    // tap-to-pay link with the total filled in (only when something is due)
    ...(Number(totals.totalBalance) > 0 ? ["", "Gpay ல்  செலுத்த  கீழேயுள்ள லிங்க்கை கிளிக் செய்யவும்: 👇", "", payLink(totals.totalBalance)] : []),
  ].join("\n");
}

export function whatsappDispatchLink(order, sent, tr, qtyText, oldBalance = 0) {
  const msg = buildDispatchMessage(order, sent, tr, qtyText, oldBalance);
  // The customer's saved mobile number opens his chat directly. Without a usable number the link
  // carries only the message, and WhatsApp lets the admin choose who to send it to.
  return hasCustomerMobile(order) ? waLinkTo(order.mobile, msg) : `https://wa.me/?text=${encodeURIComponent(msg)}`;
}

// A usable customer number: 10 digits starting 6–9 (same rule as the order form).
export function hasCustomerMobile(order) {
  return /^[6-9]\d{9}$/.test(String(order?.mobile || "").replace(/\D/g, "").slice(-10));
}
