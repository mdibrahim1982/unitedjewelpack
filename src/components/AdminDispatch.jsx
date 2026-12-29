import { isMobileDevice } from "../device";
import { buildBillCaption } from "../cartShare";
import { useEffect, useRef, useState } from "react";
import { useLanguage, translateFolderName } from "../i18n";
import { useWholesale } from "../wholesaleStore";
import { usePricing } from "../pricingStore";
import {
  whatsappDispatchLink,
  buildDispatchMessage,
  dispatchTotals,
  orderRefOf,
} from "../cartShare";
import { buildInvoicePdf, buildInvoiceImages } from "../invoicePdf";
import { useOrders } from "../ordersStore";
import { usePhotoStore } from "../photoStore";
import OrderCard, {
  describeOrderError,
  useStockLookup,
  useQtyText,
} from "./OrderCard";

// Dispatch tab: approved orders. The admin types what was ACTUALLY sent for
// each product — less or more than ordered — and may also REMOVE an ordered
// product or ADD one that wasn't ordered. Only "Confirm dispatch" touches
// physical stock: it deducts exactly what was sent and releases the whole
// reservation, so anything approved-but-not-sent is available again. Added
// products come from free stock only. Cancel releases the reservation
// without deducting anything.
export default function AdminDispatch() {
  const { t, lang } = useLanguage();
  const { unitPriceOf } = usePricing();
  const { wholesaleOf } = useWholesale();
  // which price list each order's bill uses: "retail" (default) or "wholesale"
  const [priceLists, setPriceLists] = useState({});
  const listOf = (order) => priceLists[order.id] || "retail";
  // Rate (₹ per piece) the admin typed for a product on this bill; blank = use the price list.
  const [rateEdits, setRateEdits] = useState({});
  const rateTyped = (order, key) => {
    const raw = (rateEdits[order.id] || {})[key];
    const n = Number(raw);
    return raw !== undefined && raw !== "" && Number.isFinite(n) && n > 0 ? n : null;
  };
  const { orders, approvedOrders, confirmDispatch, cancelOrder } = useOrders();
  const { publicFolders } = usePhotoStore();
  const { physicalOf, reservedOf, availableOf } = useStockLookup();
  const qtyText = useQtyText();
  const [typed, setTyped] = useState({}); // { orderId: { productKey: "text" } }
  const [extras, setExtras] = useState({}); // { orderId: [ added products ] }
  const [search, setSearch] = useState({}); // { orderId: "query" }
  const [balances, setBalances] = useState({}); // { orderId: "old balance text" }
  const [message, setMessage] = useState(null);
  // WhatsApp message for the customer of the order dispatched last: { url, shop, mobile }
  const [notify, setNotify] = useState(null);
  const inFlight = useRef(false); // synchronous guard against double clicks

  const captionOf = (key) => {
    for (const o of orders) {
      const l = o.lines.find((x) => x.key === key);
      if (l?.caption) return l.caption;
    }
    for (const list of Object.values(extras)) {
      const x = list.find((e) => e.key === key);
      if (x) return x.caption;
    }
    return key;
  };

  const extrasOf = (order) => extras[order.id] || [];

  // A box shows what was typed, else the product's own default.
  const valueOf = (order, key, fallback) =>
    typed[order.id]?.[key] !== undefined ? typed[order.id][key] : String(fallback);

  function setValue(orderId, key, value) {
    setTyped((prev) => ({
      ...prev,
      [orderId]: { ...(prev[orderId] || {}), [key]: value },
    }));
  }

  // When a line is limited by stock "reserved for other approved orders", say which orders hold it
  // (and flag any reservation that no approved order accounts for), so the admin can see where the
  // reservation comes from (and spot one that no order accounts for).
  const holdersNote = (order, key) => {
    const holders = approvedOrders
      .filter((o) => o.id !== order.id && !o.stockDeducted)
      .map((o) => ({ o, n: (o.reservedLines || []).filter((r) => r.key === key).reduce((a, r) => a + (Number(r.pieces) || 0), 0) }))
      .filter((h) => h.n > 0);
    const listed = holders.reduce((a, h) => a + h.n, 0);
    const stray = reservedOf(key) - (reservedOf(key) > 0 ? (order.reservedLines || []).filter((r) => r.key === key).reduce((a, r) => a + (Number(r.pieces) || 0), 0) : 0) - listed;
    const parts = holders.map((h) => `${h.o.shopName || orderRefOf(h.o.id)} (${orderRefOf(h.o.id)}) ${h.n} PC`);
    if (stray > 0) parts.push(t("dispatchNoOrderHolds", { n: stray }));
    return parts.length ? " " + t("dispatchHeldBy", { list: parts.join("; ") }) : "";
  };

  // Most an ORDERED line can send: what's on hand minus pieces reserved for
  // OTHER approved orders (this order's own reservation is fair game).
  const maxForLine = (l) =>
    Math.max(0, physicalOf(l.key) - (reservedOf(l.key) - l.pieces));
  // Most an ADDED product can send: only stock nobody has reserved.
  const maxForExtra = (x) => Math.max(0, physicalOf(x.key) - reservedOf(x.key));

  // Whole-pack quantities step by ½ GR (75 pcs); odd / piece quantities by 1.
  // Orders the admin placed are in single pieces, so they step by 1 too.
  const stepFor = (basePieces, order) =>
    order && order.placedBy === "admin" ? 1 : basePieces > 0 && basePieces % 75 === 0 ? 75 : 1;

  function nudge(order, key, current, step, max, direction) {
    const n = Number(current);
    const base = Number.isFinite(n) ? n : 0;
    setValue(order.id, key, String(Math.max(0, Math.min(max, base + direction * step))));
  }

  // Everything typed for one order → what to send, per-product errors, totals.
  function readOrder(order) {
    const dispatched = {};
    const errors = {};
    let returned = 0;
    let more = 0;
    let removed = 0;
    let addedPieces = 0;
    const check = (key, raw, max) => {
      const text = String(raw).trim();
      const n = Number(text);
      if (text === "" || !Number.isInteger(n) || n < 0) {
        errors[key] = t("dispatchErrWhole");
        return null;
      }
      if (n > physicalOf(key)) {
        errors[key] = t("dispatchErrPhysical", { n: physicalOf(key) });
        return null;
      }
      if (n > max) {
        errors[key] = t("dispatchErrAvailable", { n: max }) + holdersNote(order, key);
        return null;
      }
      return n;
    };
    for (const l of order.lines) {
      const n = check(l.key, valueOf(order, l.key, l.pieces), maxForLine(l));
      if (n === null) continue;
      dispatched[l.key] = n;
      returned += Math.max(0, l.pieces - n);
      more += Math.max(0, n - l.pieces);
      if (n === 0) removed += 1;
    }
    for (const x of extrasOf(order)) {
      const n = check(x.key, valueOf(order, x.key, x.defaultQty), maxForExtra(x));
      if (n === null) continue;
      dispatched[x.key] = n;
      addedPieces += n;
    }
    // Old balance (₹ the customer already owed): blank = 0, otherwise a whole number ≥ 0.
    const balText = String(balances[order.id] ?? "").trim();
    const oldBalance = balText === "" ? 0 : Number(balText);
    if (balText !== "" && (!Number.isInteger(oldBalance) || oldBalance < 0)) {
      errors.__balance = t("oldBalanceError");
    }
    const total = Object.values(dispatched).reduce((a, b) => a + b, 0);
    return { dispatched, errors, total, returned, more, removed, addedPieces, oldBalance };
  }

  function finish(result) {
    setMessage(
      result.ok
        ? { type: "ok", text: t("dispatchDone") }
        : { type: "error", text: describeOrderError(t, result, captionOf) }
    );
  }

  function downloadFile(file) {
    const href = URL.createObjectURL(file);
    const a = document.createElement("a");
    a.href = href;
    a.download = file.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(href), 10000);
  }

  const [captionCopied, setCaptionCopied] = useState(null);
  async function copyCaption(text, key = "panel") {
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch {
      try {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand("copy");
        document.body.removeChild(ta);
      } catch {
        ok = false;
      }
    }
    if (ok) {
      setCaptionCopied(key);
      setTimeout(() => setCaptionCopied(null), 2000);
    }
  }

  async function shareBill(n) {
    // The PDF already lists the items, so its caption starts at Old Balance and runs
    // to the end (the Bill Caption). Some phones (iPhone WhatsApp) drop the text when
    // a file is shared, so it is also copied: paste it into the caption if it comes up empty.
    try {
      navigator.clipboard?.writeText(n.caption).catch(() => {});
    } catch {
      /* ignore */
    }
    try {
      await navigator.share({ files: [n.file], text: n.caption, title: n.file.name });
    } catch {
      /* cancelled — nothing to do */
    }
  }

  // The bill as a picture instead of a PDF (shows inside the chat), with the same caption.
  async function sharePicture(n) {
    try {
      navigator.clipboard?.writeText(n.caption).catch(() => {});
    } catch {
      /* ignore */
    }
    try {
      await navigator.share({ files: [n.images[0]], text: n.caption, title: n.images[0].name });
    } catch {
      /* cancelled */
    }
  }

  // the rate from the chosen price list (retail, or wholesale when set), before any typed change
  function listPriceOf(order, key, folderId, photoId) {
    if (listOf(order) === "wholesale") {
      const w = wholesaleOf(folderId, photoId);
      if (w !== null) return w;
      // no wholesale price for this product yet: fall through to its retail rate
    }
    const item = (order.items || []).find((it) => it.key === key);
    const own = Number(item?.unitPrice);
    if (Number.isFinite(own) && own > 0) return own; // the rate quoted when ordered
    const photo = publicFolders.find((f) => f.id === folderId)?.photos.find((p) => String(p.id) === String(photoId));
    return photo ? unitPriceOf(photo) : 0;
  }

  // What the customer is told: exactly what is being sent (not what was ordered).
  function buildSentRows(order, r) {
    const folderOf = (id) => publicFolders.find((f) => f.id === id);
    const priceOf = (key, folderId, photoId) => rateTyped(order, key) ?? listPriceOf(order, key, folderId, photoId);
    return [
      ...order.lines.map((l) => ({ key: l.key, folderId: l.folderId, photoId: l.photoId, caption: l.caption })),
      ...extrasOf(order).map((x) => ({ key: x.key, folderId: x.folderId, photoId: x.photoId, caption: x.caption })),
    ].map((row) => ({
      ...row,
      pieces: r.dispatched[row.key] || 0,
      unitPrice: priceOf(row.key, row.folderId, row.photoId),
      folderName: translateFolderName(lang, row.folderId, folderOf(row.folderId)?.name || row.folderId),
    }));
  }

  // "Rate ₹/pc" box on a dispatch line: the price list's rate is shown; type to change it for this bill.
  function rateBox(order, key, folderId, photoId) {
    const listed = listPriceOf(order, key, folderId, photoId);
    const raw = (rateEdits[order.id] || {})[key] ?? "";
    return (
      <label className="dispatch-rate" data-testid="dispatch-rate">
        <span>{t("dispatchRateLabel")}</span>
        <input
          className="field-input"
          inputMode="decimal"
          value={raw}
          placeholder={String(listed)}
          aria-label={t("dispatchRateLabel")}
          data-testid="dispatch-rate-input"
          onChange={(e) => {
            const v = e.target.value.replace(/[^0-9.]/g, "");
            setRateEdits((prev) => ({ ...prev, [order.id]: { ...(prev[order.id] || {}), [key]: v } }));
          }}
        />
        {raw !== "" && rateTyped(order, key) === null && <small className="dispatch-line-error">{t("dispatchRateBad")}</small>}
      </label>
    );
  }

  // Wholesale chosen, but some products being sent have no wholesale price yet.
  function missingWholesale(order, r) {
    if (listOf(order) !== "wholesale") return [];
    return buildSentRows(order, r)
      .filter((row) => row.pieces > 0 && wholesaleOf(row.folderId, row.photoId) === null)
      .map((row) => row.caption || row.key);
  }

  // The bill's figures (shared by the PDF, the picture and the preview).
  function invoiceFor(order, totals, ref, when = new Date()) {
    return {
      invoiceNo: ref,
      dateText: when.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }),
      shopName: order.shopName,
      mobile: order.mobile,
      location: order.location,
      rows: totals.rows,
      itemsTotal: totals.itemsTotal,
      extra: totals.extra,
      roundOff: totals.roundOff,
      total: totals.total,
      oldBalance: totals.oldBalance,
      totalBalance: totals.totalBalance,
    };
  }

  // Bill preview on screen: { title, urls } (object URLs of the page pictures).
  const [billPreview, setBillPreview] = useState(null);
  const previewUrlsRef = useRef([]);
  function showPreview(title, blobs) {
    previewUrlsRef.current.forEach((u) => URL.revokeObjectURL(u));
    const urls = blobs.map((b) => URL.createObjectURL(b));
    previewUrlsRef.current = urls;
    setBillPreview({ title, urls });
  }
  useEffect(() => () => previewUrlsRef.current.forEach((u) => URL.revokeObjectURL(u)), []);
  useEffect(() => {
    if (!billPreview) return undefined;
    const onKey = (e) => e.key === "Escape" && setBillPreview(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [billPreview]);

  // "Preview bill" on an approved order: draws the bill from the figures typed so far.
  async function previewFor(order) {
    const r = readOrder(order);
    const totals = dispatchTotals(order, buildSentRows(order, r), r.oldBalance);
    try {
      const blobs = await buildInvoiceImages(invoiceFor(order, totals, orderRefOf(order.id)));
      showPreview(orderRefOf(order.id), blobs);
    } catch {
      setMessage({ type: "error", text: t("billPreviewFailed") });
    }
  }

  // "Bill Caption" next to Confirm dispatch: copies the caption for the figures typed so far.
  function captionFor(order) {
    const r = readOrder(order);
    const totals = dispatchTotals(order, buildSentRows(order, r), r.oldBalance);
    return buildBillCaption(totals);
  }

  // Builds everything that goes to the customer: the PDF, the bill picture, the
  // caption and the full message. Started the moment "Confirm dispatch" is tapped,
  // in parallel with saving, so that the phone's share sheet can open the instant the
  // save finishes (a phone only allows it for a few seconds after the tap).
  async function prepareBill(order, r, sentRows) {
    const totals = dispatchTotals(order, sentRows, r.oldBalance);
    const ref = orderRefOf(order.id);
    const inv = invoiceFor(order, totals, ref, new Date());
    const safeShop = String(order.shopName || "customer").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30);
    const baseName = `Invoice-${ref}-${safeShop || "customer"}`;
    const file = new File([buildInvoicePdf(inv)], `${baseName}.pdf`, { type: "application/pdf" });
    let blobs = [];
    try {
      blobs = await buildInvoiceImages(inv);
    } catch {
      blobs = [];
    }
    const images = blobs.map((b, n) => new File([b], blobs.length > 1 ? `${baseName}-p${n + 1}.jpg` : `${baseName}.jpg`, { type: "image/jpeg" }));
    const can = (files) => {
      try {
        return !!(navigator.canShare && navigator.share && navigator.canShare({ files }));
      } catch {
        return false;
      }
    };
    return {
      ref,
      file,
      images,
      blobs,
      totals,
      text: buildDispatchMessage(order, sentRows, t, qtyText, r.oldBalance),
      caption: buildBillCaption(totals),
      canShareFile: can([file]),
      canSharePicture: images.length === 1 && can([images[0]]), // a longer bill goes as the PDF, so no page is left out
    };
  }

  async function handleConfirm(order) {
    if (inFlight.current) return;
    const r = readOrder(order);
    if (Object.keys(r.errors).length || r.total === 0) return;
    // No "are you sure" pop-up: the tap on "Confirm dispatch" is the confirmation
    // (a second box only slowed it down, and on phones made WhatsApp's share
    // sheet harder to open). inFlight already blocks double taps.

    const sentRows = buildSentRows(order, r);
    const notifyCustomer = true; // WhatsApp always opens: on the customer's chat when his number is saved, else the admin picks him

    // Browsers (iOS Safari especially) only open a new tab straight from a tap,
    // and saving may take a network round-trip — so open the WhatsApp tab now
    // (blank) and fill it in once the dispatch is saved. If saving fails, close it.
    // Phones skip the blank tab (it stops the WhatsApp app from opening); there the
    // result panel below offers real buttons: Share (PDF + message) and Open WhatsApp.
    const onPhone = isMobileDevice();
    let popup = null;
    if (notifyCustomer && !onPhone) {
      try {
        popup = window.open("about:blank", "_blank");
        if (popup) popup.opener = null;
      } catch {
        popup = null;
      }
    }

    inFlight.current = true;
    try {
      const preparing = prepareBill(order, r, sentRows).catch(() => null);
      const result = await confirmDispatch(
        order.id,
        r.dispatched,
        extrasOf(order).map(({ key, folderId, photoId, caption }) => ({
          key,
          folderId,
          photoId,
          caption,
        }))
      );
      finish(result);
      setNotify(null);
      if (result.ok) {
        setBalances((prev) => {
          const next = { ...prev };
          delete next[order.id];
          return next;
        });
        // The bill (PDF), the picture, the caption and the message all come from the same figures.
        const bill = await preparing;
        if (!bill) {
          setMessage({ type: "error", text: t("billPreviewFailed") });
          return;
        }
        const { file, text, canShareFile, ref } = bill;
        const url = notifyCustomer ? whatsappDispatchLink(order, sentRows, t, qtyText, r.oldBalance) : null;
        if (notifyCustomer) {
          if (popup) popup.location.href = url;
          else if (!onPhone) window.open(url, "_blank", "noopener,noreferrer");
        } else {
          setMessage({ type: "ok", text: t("dispatchNoMobile") });
        }
        // On a phone the PDF is only saved when the person asks for it (button).
        if (!canShareFile && !onPhone) downloadFile(file);
        const info = { url, shop: order.shopName, mobile: order.mobile, ...bill };
        setNotify(info);
        // On a phone, open the share sheet straight away with ONE file and the caption as its
        // text: the bill PICTURE (WhatsApp shows it as a photo preview and tends to keep the
        // caption; it often drops the text for a PDF or when several files are shared at once).
        // If the picture can't be drawn, the PDF is shared instead. If the phone refuses because
        // too much time passed since the tap, the buttons in the panel do the same.
        if (onPhone && notifyCustomer) {
          if (bill.canSharePicture) sharePicture(info);
          else if (canShareFile) shareBill(info);
        }
      } else if (popup) {
        popup.close();
      }
      if (result.ok) {
        const drop = (prev) => {
          const next = { ...prev };
          delete next[order.id];
          return next;
        };
        setExtras(drop);
        setTyped(drop);
        setSearch(drop);
      }
    } finally {
      inFlight.current = false;
    }
  }

  async function handleCancel(order) {
    if (inFlight.current) return;
    if (!window.confirm(t("cancelApprovedConfirm"))) return;
    inFlight.current = true;
    try {
      const result = await cancelOrder(order.id);
      setMessage(
        result.ok
          ? { type: "ok", text: t("orderCancelledReleased") }
          : { type: "error", text: describeOrderError(t, result, captionOf) }
      );
    } finally {
      inFlight.current = false;
    }
  }

  // ---- add / remove products ----
  function addExtra(order, product) {
    const free = availableOf(product.key);
    if (free <= 0) return;
    setExtras((prev) => ({
      ...prev,
      [order.id]: [
        ...(prev[order.id] || []),
        { ...product, defaultQty: Math.min(150, free) },
      ],
    }));
    setSearch((prev) => ({ ...prev, [order.id]: "" }));
  }

  function removeExtra(order, key) {
    setExtras((prev) => ({
      ...prev,
      [order.id]: (prev[order.id] || []).filter((x) => x.key !== key),
    }));
  }

  // Products that could still be added to this order (not already in it).
  function searchResults(order) {
    const q = (search[order.id] || "").trim().toLowerCase();
    if (!q) return [];
    const taken = new Set([
      ...order.lines.map((l) => l.key),
      ...extrasOf(order).map((x) => x.key),
    ]);
    const out = [];
    for (const f of publicFolders) {
      for (const p of f.photos) {
        const key = `${f.id}:${p.id}`;
        if (taken.has(key)) continue;
        if (`${p.caption || ""} ${f.name}`.toLowerCase().includes(q)) {
          out.push({ key, folderId: f.id, photoId: p.id, caption: p.caption || key, folderName: f.name, img: p.img });
          if (out.length >= 8) return out;
        }
      }
    }
    return out;
  }

  // One quantity row: − [ n ] + , a live "less/more than ordered" chip, and
  // what that quantity is in GR / PC.
  function renderControls(order, { key, ordered, current, max, step, onRemove, removeLabel }) {
    const typedN = Number(current);
    const delta = Number.isFinite(typedN) ? typedN - ordered : 0;
    return (
      <div className="dispatch-line-controls">
        <span className="dispatch-line-label">{t("dispatchQtyLabel")}</span>
        <div className="qty-stepper">
          <button
            type="button"
            className="qty-btn"
            aria-label={t("dispatchDecrease", { n: step })}
            title={t("dispatchDecrease", { n: step })}
            onClick={() => nudge(order, key, current, step, max, -1)}
          >
            −
          </button>
          <input
            type="number"
            min="0"
            step="1"
            inputMode="numeric"
            className="qty-input"
            value={current}
            onChange={(e) => setValue(order.id, key, e.target.value)}
            onFocus={(e) => e.target.select()}
          />
          <button
            type="button"
            className="qty-btn"
            aria-label={t("dispatchIncrease", { n: step })}
            title={t("dispatchIncrease", { n: step })}
            onClick={() => nudge(order, key, current, step, max, 1)}
          >
            +
          </button>
        </div>
        {ordered > 0 && (
          <span
            className={
              "dispatch-delta " +
              (delta < 0 ? "dispatch-delta-less" : delta > 0 ? "dispatch-delta-more" : "dispatch-delta-same")
            }
          >
            {delta === 0
              ? t("dispatchAsOrdered")
              : delta < 0
              ? t("dispatchLess", { n: -delta })
              : t("dispatchMore", { n: delta })}
          </span>
        )}
        {onRemove && (
          <button type="button" className="link-btn dispatch-remove" onClick={onRemove}>
            {removeLabel}
          </button>
        )}
      </div>
    );
  }

  const dispatchedOrders = orders.filter((o) => o.status === "dispatched");

  return (
    <div className="admin-orders">
      <p className="admin-note">{t("dispatchNote")}</p>

      {message && (
        <p
          className={"cart-notice" + (message.type === "error" ? " cart-notice-error" : "")}
          role="status"
        >
          {message.text}
        </p>
      )}
      {billPreview && (
        <div className="bill-preview-overlay" role="dialog" aria-modal="true" aria-label={t("billPreviewTitle", { ref: billPreview.title })} onClick={() => setBillPreview(null)}>
          <div className="bill-preview-box" onClick={(e) => e.stopPropagation()}>
            <div className="bill-preview-head">
              <strong>{t("billPreviewTitle", { ref: billPreview.title })}</strong>
              <button type="button" className="btn btn-sm btn-ghost" data-testid="bill-preview-close" onClick={() => setBillPreview(null)}>
                {t("notifyClose")}
              </button>
            </div>
            <div className="bill-preview-pages">
              {billPreview.urls.map((u, n) => (
                <img key={u} src={u} alt={`${billPreview.title} ${n + 1}`} className="bill-preview-img" data-testid="bill-preview-img" />
              ))}
            </div>
          </div>
        </div>
      )}
      {notify && (
        <div className="dispatch-notify" role="status">
          <button type="button" className="dispatch-notify-close" aria-label={t("notifyClose")} onClick={() => setNotify(null)}>
            ✕
          </button>
          <button type="button" className="btn btn-sm btn-ghost dispatch-caption-btn" onClick={() => copyCaption(notify.caption)}>
            {captionCopied === "panel" ? t("billCaptionCopied") : t("billCaptionBtn")}
          </button>
          {notify.canSharePicture && (
            <button type="button" className="btn btn-sm dispatch-wa-btn" data-testid="share-picture" onClick={() => sharePicture(notify)}>
              {t("dispatchSharePicture")}
            </button>
          )}
          {notify.canShareFile && (
            <button type="button" className={"btn btn-sm " + (notify.canSharePicture ? "btn-ghost" : "dispatch-wa-btn")} data-testid="share-pdf" onClick={() => shareBill(notify)}>
              {t("dispatchShareBill")}
            </button>
          )}
          {notify.url && (
            <a
              className={"btn btn-sm " + (notify.canShareFile ? "btn-ghost" : "dispatch-wa-btn")}
              href={notify.url}
              {...(isMobileDevice() ? {} : { target: "_blank" })}
              rel="noopener noreferrer"
            >
              {t("dispatchNotifyBtn")}
            </a>
          )}
          {notify.blobs && notify.blobs.length > 0 && (
            <button type="button" className="btn btn-sm btn-ghost" data-testid="bill-preview-sent" onClick={() => showPreview(notify.ref, notify.blobs)}>
              {t("billPreviewBtn")}
            </button>
          )}
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => downloadFile(notify.file)}>
            {t("dispatchDownloadBill")}
          </button>
          <small>
            {notify.canShareFile ? t("dispatchShareHint") + " " + t("dispatchCopiedHint") : t("dispatchAttachHint", { name: notify.file.name })}
          </small>
        </div>
      )}

      <h3 className="admin-photos-heading">{t("dispatchHeading")}</h3>
      {approvedOrders.length === 0 ? (
        <p className="empty-note">{t("dispatchNone")}</p>
      ) : (
        <div className="order-list">
          {approvedOrders.map((order) => {
            const r = readOrder(order);
            const hasError = Object.keys(r.errors).length > 0;
            const results = searchResults(order);
            const query = (search[order.id] || "").trim();
            return (
              <OrderCard
                key={order.id}
                order={order}
                lineClass={(l) =>
                  Number(valueOf(order, l.key, l.pieces)) === 0 ? "order-line-removed" : ""
                }
                lineExtra={(l) => {
                  const current = valueOf(order, l.key, l.pieces);
                  const isRemoved = Number(current) === 0 && String(current).trim() !== "";
                  const typedN = Number(current);
                  return (
                    <div className="dispatch-line">
                      {isRemoved ? (
                        <div className="dispatch-line-controls">
                          <span className="dispatch-removed-note">{t("dispatchRemoved")}</span>
                          <button
                            type="button"
                            className="link-btn dispatch-remove"
                            onClick={() => setValue(order.id, l.key, String(l.pieces))}
                          >
                            {t("dispatchUndo")}
                          </button>
                        </div>
                      ) : (
                        renderControls(order, {
                          key: l.key,
                          ordered: l.pieces,
                          current,
                          max: maxForLine(l),
                          step: stepFor(l.pieces, order),
                          onRemove: () => setValue(order.id, l.key, "0"),
                          removeLabel: t("dispatchRemoveProduct"),
                        })
                      )}
                      {!isRemoved && rateBox(order, l.key, l.folderId, l.photoId)}
                      <span className="order-line-avail">
                        {!isRemoved && Number.isFinite(typedN) && typedN >= 0
                          ? `= ${qtyText(typedN, order)} · `
                          : ""}
                        {t("onHandLabel")}: {physicalOf(l.key)} PC(s) · {t("dispatchMaxLabel")}:{" "}
                        {maxForLine(l)} PC(s)
                      </span>
                      {r.errors[l.key] && (
                        <span className="dispatch-line-error">{r.errors[l.key]}</span>
                      )}
                    </div>
                  );
                }}
                beforeLines={
            <div className="dispatch-pricelist" role="radiogroup" aria-label={t("priceListLabel")} data-testid="pricelist">
              <strong>{t("priceListLabel")}:</strong>
              {["retail", "wholesale"].map((kind) => (
                <label key={kind}>
                  <input
                    type="radio"
                    name={`pl-${order.id}`}
                    value={kind}
                    checked={listOf(order) === kind}
                    onChange={() => setPriceLists((prev) => ({ ...prev, [order.id]: kind }))}
                  />
                  {t(kind === "retail" ? "priceListRetail" : "priceListWholesale")}
                </label>
              ))}
              {missingWholesale(order, r).length > 0 && (
                <p className="dispatch-pricelist-warn" data-testid="pricelist-missing">
                  {t("priceListMissing", { names: missingWholesale(order, r).join(", ") })}
                </p>
              )}
            </div>
                }
                afterLines={
                  <div className="dispatch-extras">
                    <div className="dispatch-balance">
                      <label htmlFor={`bal-${order.id}`}>{t("oldBalanceLabel")}</label>
                      <input
                        id={`bal-${order.id}`}
                        type="number"
                        min="0"
                        step="1"
                        inputMode="numeric"
                        className="field-input dispatch-balance-input"
                        placeholder="0"
                        value={balances[order.id] ?? ""}
                        onChange={(e) =>
                          setBalances((prev) => ({ ...prev, [order.id]: e.target.value }))
                        }
                        onKeyDown={(e) => {
                          if (e.key === "Enter") e.preventDefault();
                        }}
                      />
                      {r.errors.__balance && (
                        <span className="dispatch-line-error">{r.errors.__balance}</span>
                      )}
                    </div>
                    {extrasOf(order).length > 0 && (
                      <ul className="order-lines order-extra-lines">
                        {extrasOf(order).map((x) => {
                          const current = valueOf(order, x.key, x.defaultQty);
                          const typedN = Number(current);
                          return (
                            <li key={x.key} className="order-line order-line-added">
                              <div className="order-line-main">
                                <span className="order-line-name">
                                  {x.caption} <span className="order-added-badge">{t("dispatchAddedBadge")}</span>
                                </span>
                                <span className="order-line-qty">{x.folderName}</span>
                              </div>
                              <div className="dispatch-line">
                                {renderControls(order, {
                                  key: x.key,
                                  ordered: 0,
                                  current,
                                  max: maxForExtra(x),
                                  step: stepFor(x.defaultQty, order),
                                  onRemove: () => removeExtra(order, x.key),
                                  removeLabel: t("dispatchRemoveAdded"),
                                })}
                                {rateBox(order, x.key, x.folderId, x.photoId)}
                                <span className="order-line-avail">
                                  {Number.isFinite(typedN) && typedN >= 0 ? `= ${qtyText(typedN, order)} · ` : ""}
                                  {t("onHandLabel")}: {physicalOf(x.key)} PC(s) · {t("dispatchMaxLabel")}:{" "}
                                  {maxForExtra(x)} PC(s)
                                </span>
                                {r.errors[x.key] && (
                                  <span className="dispatch-line-error">{r.errors[x.key]}</span>
                                )}
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    )}

                    <div className="dispatch-add">
                      <label className="dispatch-add-label" htmlFor={`add-${order.id}`}>
                        {t("dispatchAddProduct")}
                      </label>
                      <input
                        id={`add-${order.id}`}
                        type="search"
                        className="field-input dispatch-add-input"
                        placeholder={t("dispatchAddPlaceholder")}
                        value={search[order.id] || ""}
                        onChange={(e) =>
                          setSearch((prev) => ({ ...prev, [order.id]: e.target.value }))
                        }
                        autoComplete="off"
                      />
                      {query && results.length === 0 && (
                        <p className="dispatch-add-none">{t("dispatchAddNone")}</p>
                      )}
                      {results.length > 0 && (
                        <ul className="dispatch-add-results">
                          {results.map((p) => {
                            const free = availableOf(p.key);
                            return (
                              <li key={p.key}>
                                <button
                                  type="button"
                                  className="dispatch-add-result"
                                  disabled={free <= 0}
                                  onClick={() => addExtra(order, p)}
                                >
                                  <span className="dispatch-add-name">{p.caption}</span>
                                  <small>
                                    {p.folderName} ·{" "}
                                    {free > 0
                                      ? t("dispatchAddAvailable", { n: free })
                                      : t("dispatchAddNoStock")}
                                  </small>
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </div>
                  </div>
                }
              >
                <button
                  type="button"
                  className="btn btn-solid btn-sm"
                  disabled={hasError || r.total === 0}
                  onClick={() => handleConfirm(order)}
                >
                  {t("confirmDispatchBtn")}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm dispatch-caption-btn"
                  disabled={hasError}
                  onClick={() => copyCaption(captionFor(order), order.id)}
                >
                  {captionCopied === order.id ? t("billCaptionCopied") : t("billCaptionBtn")}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm bill-preview-btn"
                  disabled={hasError}
                  onClick={() => previewFor(order)}
                >
                  {t("billPreviewBtn")}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => handleCancel(order)}
                >
                  {t("cancelOrderBtn")}
                </button>
                {!hasError && r.total === 0 && (
                  <span className="dispatch-line-error dispatch-nothing">
                    {t("orderErrNothing")}
                  </span>
                )}
              </OrderCard>
            );
          })}
        </div>
      )}

      {dispatchedOrders.length > 0 && (
        <>
          <h3 className="admin-photos-heading order-history-heading">
            {t("dispatchedHeading")}
          </h3>
          <div className="order-list">
            {dispatchedOrders.map((order) => (
              <OrderCard key={order.id} order={order} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
