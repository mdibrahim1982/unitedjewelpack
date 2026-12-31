import { useEffect, useMemo, useRef, useState } from "react";
import { useLanguage, translateFolderName } from "../i18n";
import { usePhotoStore } from "../photoStore";
import { useWholesale } from "../wholesaleStore";
import { listPurchaseBills, isBillApplied } from "../purchaseBillStore";
import { readBill } from "../billOcr";
import { computePrices } from "../priceFormula";
import { formulaWithCounts, chargeCountsFor, typedCounts } from "../chargeCounts";
import { useItemCharges } from "../itemChargesStore";
import { readFormula } from "./AdminPricing";
import {
  matchProduct, checkRow, toPieces, unitForFolder, ratePerPiece, rateInfo, sumAmounts, totalMatches,
  parsePastedBill, parseBillText, billId, parseNumber, normName,
} from "../purchaseBills";
import { guessFolder, readFolderMemory, rememberFolder } from "../folderGuess";
import { isFittingName, readFittingTable, saveFittingTable, fittingFor, baseWithFitting, deriveFromBill, mergeTables } from "../fittingCharges";
import { ItemPhotoButton, PhotoKitBar } from "./PhotoTools";
import ConfirmDialog from "./ConfirmDialog";

const todayStr = () => {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};
const money = (n) => (Math.round(n * 100) / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 });

// Supplier purchase bill → stock. The admin uploads the bill (shown only on screen while the form
// is filled — it is not stored), types or pastes the rows, the app matches each Particulars to a
// product, checks the figures, and "Apply to stock" adds the pieces once.
export default function AdminPurchaseBill({ onClose }) {
  const { t, lang } = useLanguage();
  const { publicFolders, receivePurchaseBill, rollbackPurchaseBill, deletePhotos, addNewItem, updatePrice } = usePhotoStore();
  const [suggestFor, setSuggestFor] = useState(null); // id of the row whose item-name suggestions are showing
  const [rollbackFor, setRollbackFor] = useState(null);
  const [alsoItems, setAlsoItems] = useState(true); // when deleting a bill: also move the items it created to Backup // an applied bill the admin is about to delete
  const [madeItems, setMadeItems] = useState([]); // items created by the last bill, so photos can be added
  const { baseOf, setWholesaleMany } = useWholesale();
  const { saveCharges } = useItemCharges(); // also re-renders this page when the saved charges change

  const [billDate, setBillDate] = useState(todayStr());
  const [billNo, setBillNo] = useState("");
  const [printedTotal, setPrintedTotal] = useState("");
  const [qtyUnit, setQtyUnit] = useState("gr");
  const folderMemory = readFolderMemory();
  const [ocr, setOcr] = useState({ state: "idle", progress: 0 }); // idle | reading | done | failed
  const [ocrText, setOcrText] = useState("");
  const ocrSeq = useRef(0);
  const [saveBase, setSaveBase] = useState(false);
  const [baseUndo, setBaseUndo] = useState({}); // base prices before "Add these rows" changed them
  const [fitting, setFitting] = useState(readFittingTable);
  const changeFitting = (next) => { setFitting(next); saveFittingTable(next); };
  const nextId = useRef(1);
  const nameOnFocus = useRef({}); // row id → the item (name, chosen product) the row had when its name box got the focus
  const newRow = (r = {}) => ({ id: nextId.current++, name: "", qty: "", rate: "", amount: "", key: "", newItem: false, folderId: "", printCount: "", printRate: "", fitCount: "", fitRate: "", fromOcr: false, ...r });
  const [rows, setRows] = useState(() => [newRow()]);
  const [pasteText, setPasteText] = useState("");
  const [file, setFile] = useState(null); // { url, type, name }
  const [confirm, setConfirm] = useState(false);
  const [closeAsk, setCloseAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null); // { kind: "ok" | "error", text }
  const [history, setHistory] = useState([]);

  const products = useMemo(
    () =>
      publicFolders.flatMap((folder) =>
        folder.photos
          .filter((p) => (p.caption || "").trim())
          .map((p) => ({
            key: `${folder.id}:${p.id}`,
            folderId: folder.id,
            photoId: p.id,
            name: p.caption,
            folderName: translateFolderName(lang, folder.slug, folder.name),
          }))
      ),
    [publicFolders, lang]
  );
  const byKey = useMemo(() => new Map(products.map((p) => [p.key, p])), [products]);

  async function refreshHistory() {
    setHistory(await listPurchaseBills());
  }
  useEffect(() => {
    refreshHistory();
  }, []);
  // free the picture's memory when it is replaced or the form closes
  useEffect(() => () => file && URL.revokeObjectURL(file.url), [file]);

  function pickFile(e) {
    const f = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!f) return;
    ocrSeq.current++; // forget any earlier reading
    setOcr({ state: "idle", progress: 0 });
    setOcrText("");
    setFile({ url: URL.createObjectURL(f), type: f.type, name: f.name, blob: f });
  }

  // Reads the bill picture/PDF and adds what it finds as rows. If it can't, the admin types them.
  async function runOcr(f) {
    const seq = ++ocrSeq.current;
    setOcr({ state: "reading", progress: 0 });
    setMessage(null);
    try {
      const { text } = await readBill(f, (p) => seq === ocrSeq.current && setOcr({ state: "reading", progress: p }));
      if (seq !== ocrSeq.current) return;
      setOcrText(text);
      const parsed = parseBillText(text);
      if (parsed.billDate) setBillDate(parsed.billDate);
      if (parsed.billNo) setBillNo((cur) => cur || parsed.billNo);
      if (parsed.rows.length === 0) {
        setOcr({ state: "failed", progress: 1, reason: "none" });
        return;
      }
      setRows((prev) => {
        const kept = prev.filter((r) => r.name || r.qty || r.rate || r.amount);
        return [...kept, ...parsed.rows.map((r) => newRow({ ...r, fromOcr: true }))];
      });
      setOcr({ state: "done", progress: 1, count: parsed.rows.length });
    } catch {
      if (seq === ocrSeq.current) setOcr({ state: "failed", progress: 0, reason: "error" });
    }
  }

  function setRow(id, patch) {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
    setMessage(null);
  }
  const removeRow = (id) => setRows((prev) => (prev.length > 1 ? prev.filter((r) => r.id !== id) : [newRow()]));

  // catalogue items whose name contains every word typed (best matches first), for the name suggestions
  function suggestionsFor(text) {
    const tokens = normName(text).split(" ").filter(Boolean);
    if (tokens.length === 0) return products.slice(0, 8);
    const hits = products.filter((p) => { const n = normName(p.name); return tokens.every((tk) => n.includes(tk)); });
    hits.sort((a, b) => (normName(a.name).startsWith(tokens[0]) ? 0 : 1) - (normName(b.name).startsWith(tokens[0]) ? 0 : 1) || a.name.length - b.name.length);
    return hits.slice(0, 8);
  }

  // true when `now` is empty or just a shorter piece of `orig` (a start of it, or some of its words)
  function isCutDown(now, orig) {
    const a = normName(now);
    const b = normName(orig);
    if (!a) return true;
    if (a === b || a.length >= b.length) return false;
    if (b.startsWith(a)) return true;
    const bw = b.split(" ");
    return a.split(" ").every((w) => bw.includes(w));
  }

  // "Inox 1X4 red" → "N. Inox 1X4 Red" when exactly one catalogue item has the same words
  function fullName(name) {
    const m = matchProduct(name, products);
    if (m.status !== "likely") return name;
    // only when what was typed is a shortened form of the catalogue name ("Inox 1x4 red" → "N. Inox 1X4 Red");
    // never when the typed name is LONGER than a catalogue item ("Arya Kamal Red" must not turn into "Arya Kamal")
    const typed = normName(name).split(" ");
    const full = normName(m.product.name).split(" ");
    return typed.every((t) => full.includes(t)) ? m.product.name : name;
  }

  // text = the pasted split-up bill: optional "Bill No:/Date:/Total:" lines + one item per line
  function addFromText(text) {
    const parsed = parsePastedBill(text);
    parsed.rows = parsed.rows.map((r) => ({ ...r, name: fullName(r.name) })); // item names are filled in from the catalogue
    if (parsed.billNo) setBillNo(parsed.billNo);
    if (parsed.billDate) setBillDate(parsed.billDate);
    if (parsed.total) setPrintedTotal(parsed.total);
    if (parsed.rows.length === 0) return;
    setRows((prev) => {
      const kept = prev.filter((r) => r.name || r.qty || r.rate || r.amount); // drop the empty starter row
      return [...kept, ...parsed.rows.map((p) => newRow(p))];
    });
    setPasteText("");
    // Items already in the catalogue get their new base price (bill rate + fitting) in the Prices tab
    // right away. What they had before is remembered, so Cancel can put it back.
    const table = mergeTables(deriveFromBill(parsed.rows.map((r) => ({ name: r.name, perGr: ratePerPiece(r.rate) === null ? 0 : ratePerPiece(r.rate) * 144 }))), fitting);
    const updates = [];
    for (const r of parsed.rows) {
      const m = matchProduct(r.name, products);
      if (m.status !== "exact") continue;
      const base = baseWithFitting(ratePerPiece(r.rate, r.unit || unitForFolder(m.product.folderId, qtyUnit)), m.product.name, table); // rate (+ velvet & paper)
      if (base !== null) updates.push({ folderId: m.product.folderId, photoId: m.product.photoId, key: m.product.key, base });
    }
    if (updates.length) {
      setBaseUndo((prev) => {
        const next = { ...prev };
        for (const u of updates) if (!(u.key in next)) next[u.key] = { folderId: u.folderId, photoId: u.photoId, before: baseOf(u.folderId, u.photoId) };
        return next;
      });
      setWholesaleMany(updates.map(({ folderId, photoId, base }) => ({ folderId, photoId, base })));
      setMessage({ kind: "ok", text: t("pb_basesUpdated", { n: updates.length }) });
    } else {
      setMessage(null);
    }
  }

  // items this bill created (no photo yet) that nothing else needs: no stock left after the rollback, not on another bill
  function itemsMadeBy(bill) {
    if (!bill) return [];
    const onOtherBills = new Set(history.filter((h) => h.id !== bill.id).flatMap((h) => (h.rows || []).map((r) => r.key)));
    const out = [];
    const seen = new Set();
    for (const r of bill.rows || []) {
      const i = String(r.key).indexOf(":");
      const folderId = String(r.key).slice(0, i);
      const photoId = String(r.key).slice(i + 1);
      if (!photoId.startsWith("new-") || seen.has(r.key) || onOtherBills.has(r.key)) continue;
      seen.add(r.key);
      const photo = publicFolders.find((f) => f.id === folderId)?.photos.find((x) => String(x.id) === photoId);
      if (!photo || !(photo.noPhoto || photo.photoPending)) continue;
      const pieces = (bill.rows || []).filter((x) => x.key === r.key).reduce((n, x) => n + (x.pieces || 0), 0);
      if ((Number(photo.stock) || 0) - pieces > 0) continue;
      out.push({ folderId, photoId });
    }
    return out;
  }

  async function doRollback() {
    const bill = rollbackFor;
    setRollbackFor(null);
    if (!bill) return;
    const toMove = alsoItems ? itemsMadeBy(bill) : [];
    setBusy(true);
    const r = await rollbackPurchaseBill(bill.id);
    setBusy(false);
    if (r.ok) {
      const byFolder = new Map();
      for (const m of toMove) byFolder.set(m.folderId, [...(byFolder.get(m.folderId) || []), m.photoId]);
      for (const [folderId, ids] of byFolder) deletePhotos(folderId, ids);
      setMessage({ kind: "ok", text: t("pb_rolledBack", { no: bill.billNo }) + (toMove.length ? " " + t("pb_rolledBackItems", { n: toMove.length }) : "") });
      setHistory(await listPurchaseBills());
    } else {
      setMessage({ kind: "error", text: r.code === "cannot_rollback" ? t("pb_err_rollback", { name: r.name, n: r.short }) : t("pb_err_rollbackOther") });
    }
  }

  // Cancel: remove what "Add these rows" put on the form and put the base prices back
  function cancelPasted() {
    const undo = Object.values(baseUndo);
    if (undo.length) setWholesaleMany(undo.map((u) => ({ folderId: u.folderId, photoId: u.photoId, base: u.before })));
    setBaseUndo({});
    setRows([newRow()]);
    setPasteText("");
    setPrintedTotal("");
    setBillNo("");
    setMessage({ kind: "ok", text: t("pb_cancelled") });
  }
  // Close: leave the purchase bill without applying it (rows added from pasted text are taken back first)
  const dirty = rows.some((r) => r.name.trim() || String(r.qty).trim() || String(r.rate).trim() || String(r.amount).trim()) || !!billNo.trim() || !!pasteText.trim() || Object.keys(baseUndo).length > 0;
  function closeNow() {
    const undo = Object.values(baseUndo);
    if (undo.length) setWholesaleMany(undo.map((u) => ({ folderId: u.folderId, photoId: u.photoId, base: u.before })));
    setBaseUndo({});
    setCloseAsk(false);
    if (onClose) onClose();
  }
  const closeBill = () => (dirty ? setCloseAsk(true) : closeNow());
  const addPasted = () => addFromText(pasteText);
  async function loadTextFile(e) {
    const f = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!f) return;
    try {
      addFromText(await f.text());
    } catch {
      /* unreadable file: nothing added */
    }
  }

  // New items made from the bill: name + price from the bill rate, using the Prices-tab formula
  const formula = readFormula();
  // fitting charges: the bill's own "… Fitting" lines first, then the saved table
  const billFitting = deriveFromBill(rows.map((r) => ({ name: r.name, perGr: ratePerPiece(r.rate) === null ? 0 : ratePerPiece(r.rate) * 144 })));
  const effFitting = mergeTables(billFitting, fitting);
  // Base price of one piece = bill rate (+ velvet & paper charge ÷ 144 when the item has one).
  // Printing and fitting are NOT in the base: the formula adds them when retail and wholesale are worked out,
  // and for that the item's printing / fitting counts must be known (null counts = not known yet).
  const baseFull = (row, name, folder) => {
    const cost = baseWithFitting(ratePerPiece(row.rate, row.unit || unitForFolder(folder, qtyUnit)), name, effFitting);
    if (cost === null) return null;
    const counts = chargeCountsFor(name, folder) || typedCounts(row.printCount, row.printRate, row.fitCount, row.printRate);
    if (!counts) return { cost, base: cost, counts: null };
    return { cost, counts, base: cost };
  };
  const newItemPrices = (row) => {
    const folder = row.folderId && publicFolders.some((f) => f.id === row.folderId) ? row.folderId : guessFolder(row.name, publicFolders, folderMemory);
    const bf = baseFull(row, row.name, folder);
    if (bf === null) return null;
    if (!bf.counts) return { base: bf.base }; // counts not known yet: no retail / wholesale is worked out
    const f = formulaWithCounts(formula, row.name, folder, bf.counts);
    const c = computePrices({ cost: bf.cost, ...f });
    return c.ok ? { base: bf.base, retail: c.retailRounded, wholesale: c.wholesaleRounded } : { base: bf.base };
  };
  const folderName = (id) => products.find((p) => p.folderId === id)?.folderName || publicFolders.find((f) => f.id === id)?.name || id;

  // lines that are charges, not goods: “… Fitting”, packing, transport, bundle… They count in the bill total but add no stock.
  const isChargeLine = (name) => isFittingName(name) || /\b(packing|transport|freight|courier|bundle|carriage|gst|cgst|sgst|igst|tax)\b/i.test(String(name || ""));

  // per row: which product it goes to, and whether its figures are right
  const analysed = rows.map((r) => {
    const m = matchProduct(r.name, products);
    const chosen = r.key ? byKey.get(r.key) : m.status === "exact" ? m.product : null;
    const product = chosen || null;
    const newFolder = r.folderId && publicFolders.some((f) => f.id === r.folderId) ? r.folderId : guessFolder(r.name, publicFolders, folderMemory); // own choice, else worked out from the name
    const isNew = !product && r.newItem && r.name.trim().length >= 2 && !!newFolder;
    const rowFolder = product ? product.folderId : newFolder;
    const unit = r.unit || unitForFolder(rowFolder, qtyUnit); // own unit written on the line ("72 pcs"), else some folders are counted in pieces, never gross
    const check = checkRow(r, {
      qtyUnit: unit,
      // the saved base includes the fitting, the bill rate does not: compare like with like
      currentBase: product && baseOf(product.folderId, product.photoId) !== null
        ? baseOf(product.folderId, product.photoId) - (fittingFor(product.name, effFitting)?.perPiece || 0)
        : null,
    });
    const needCounts = isNew && !chargeCountsFor(product ? product.name : r.name, rowFolder) && !typedCounts(r.printCount, r.printRate, r.fitCount, r.printRate);
    return { row: r, match: m, product, isNew, newFolder, rowFolder, unit, needCounts, ...check, isFit: isChargeLine(r.name), ...(isChargeLine(r.name) ? { errors: check.errors.filter((e) => e !== "rate" && e !== "qty") } : {}) }; // a charge line needs only its amount
  });
  const filled = analysed.filter(({ row }) => row.name || row.qty || row.rate || row.amount);
  const noNumber = !billId(billDate, billNo);
  const problems = [];
  if (noNumber) problems.push(t("pb_errBillHead"));
  if (filled.length === 0) problems.push(t("pb_errNoRows"));
  if (filled.some((a) => !a.isFit && !a.product && !a.isNew)) problems.push(t("pb_errUnmatched"));
  if (filled.some((a) => a.needCounts)) problems.push(t("pb_errCounts"));
  if (filled.some((a) => a.errors.length)) problems.push(t("pb_errFigures"));
  if (!totalMatches(filled.map((a) => a.row), printedTotal)) problems.push(t("pb_errTotal", { sum: money(sumAmounts(filled.map((a) => a.row))) }));
  const canApply = problems.length === 0 && !busy;
  const stockRows = filled.filter((a) => !a.isFit); // “… Fitting” lines are charges (they count in the total, but add no stock)
  const totalPieces = stockRows.reduce((s, a) => s + toPieces(a.row.qty, a.unit), 0);
  const sum = sumAmounts(filled.map((a) => a.row));

  async function apply() {
    setConfirm(false);
    setBusy(true);
    const id = billId(billDate, billNo);
    // look first, so a repeated bill creates nothing new
    if (await isBillApplied(id)) {
      setBusy(false);
      setMessage({ kind: "error", text: t("pb_err_duplicate") });
      return;
    }
    // 1. products that were not in the catalogue yet → create them (no photo), with their price
    const created = new Map(); // "folderId|normalised name" → "folderId:photoId"
    const createdKey = (a) => `${a.newFolder}|${normName(a.row.name)}`;
    for (const a of filled) {
      if (!a.isNew) continue;
      const nk = createdKey(a);
      if (created.has(nk)) continue;
      const photoId = await addNewItem(a.newFolder, a.row.name.trim());
      rememberFolder(a.row.name, a.newFolder); // next time this name goes to the same folder
      const pr = newItemPrices(a.row);
      if (pr && pr.retail) await updatePrice(a.newFolder, photoId, pr.retail);
      if (pr) await setWholesaleMany([{ folderId: a.newFolder, photoId, price: pr.wholesale ?? undefined, base: pr.base }]);
      created.set(nk, `${a.newFolder}:${photoId}`);
    }
    // 2. add the stock and record the bill, together
    const bill = {
      id,
      billNo: billNo.trim(),
      billDate,
      total: sum,
      rows: stockRows.map((a) => ({
        key: a.product ? a.product.key : created.get(createdKey(a)),
        name: a.product ? a.product.name : a.row.name.trim(),
        pieces: toPieces(a.row.qty, a.unit),
        rate: ratePerPiece(a.row.rate, a.unit),
        amount: parseNumber(a.row.amount),
      })),
    };
    const result = await receivePurchaseBill(bill);
    setBusy(false);
    if (!result.ok) {
      setMessage({
        kind: "error",
        text: t(`pb_err_${result.code}`) + (created.size ? " " + t("pb_createdKept", { n: created.size }) : ""),
      });
      return;
    }
    setBaseUndo({}); // the bill is final now: nothing left to cancel
    // new items made from the bill: keep the printing & fitting charges typed for them, so they are not asked again
    for (const a of filled) {
      const tc = a.isNew ? typedCounts(a.row.printCount, a.row.printRate, a.row.fitCount, a.row.printRate) : null;
      if (tc && !chargeCountsFor(a.row.name, a.newFolder)) saveCharges(a.row.name, { pq: tc.print, pr: tc.printRate, fq: tc.fit, fr: tc.fittingRate });
    }
    if (billFitting.length) changeFitting(mergeTables(billFitting, fitting)); // remember the charges for the next bill
    if (saveBase) {
      await setWholesaleMany(
        filled.filter((a) => a.product).map((a) => ({ folderId: a.product.folderId, photoId: a.product.photoId, base: (baseFull(a.row, a.product.name, a.product.folderId) || {}).base ?? null }))
      );
    }
    setMadeItems([...created.values()].map((k) => { const i = k.indexOf(":"); return { folderId: k.slice(0, i), photoId: k.slice(i + 1) }; }));
    setMessage({ kind: "ok", text: t("pb_applied", { n: stockRows.length, pcs: totalPieces }) + (created.size ? " " + t("pb_appliedNew", { n: created.size }) : "") });
    setRows([newRow()]);
    setBillNo("");
    setPrintedTotal("");
    refreshHistory();
  }

  const issueText = (code) => t(`pb_issue_${code}`);

  return (
    <div className="admin-purchase" data-testid="purchase-bill">
      <div className="pb-titlebar">
        <h3 className="serif pb-title">{t("pb_title")}</h3>
        {onClose && <button type="button" className="btn btn-ghost btn-sm" data-testid="pb-close-top" onClick={closeBill}>✕ {t("pb_close")}</button>}
      </div>
      <p className="admin-note">{t("pb_intro")}</p>

      <div className="pb-layout">
        <div className="pb-preview">
          <label className="btn btn-ghost btn-sm pb-upload">
            📎 {file ? t("pb_changeFile") : t("pb_upload")}
            <input type="file" accept="image/*,application/pdf" onChange={pickFile} data-testid="pb-file" hidden />
          </label>
          {file ? (
            file.type === "application/pdf" ? (
              <object className="pb-pdf" data={file.url} type="application/pdf" aria-label={file.name}>
                <a href={file.url} target="_blank" rel="noreferrer">{t("pb_openFile")}</a>
              </object>
            ) : (
              <img className="pb-image" src={file.url} alt={file.name} data-testid="pb-image" />
            )
          ) : (
            <p className="pb-hint">{t("pb_noFile")}</p>
          )}
          {file && (
            <div className="pb-ocr" data-testid="pb-ocr" data-state={ocr.state}>
              {ocr.state === "reading" && <p className="pb-hint">⏳ {t("pb_ocrReading", { pct: Math.round((ocr.progress || 0) * 100) })}</p>}
              {ocr.state === "done" && <p className="pb-ok">✓ {t("pb_ocrDone", { n: ocr.count })}</p>}
              {ocr.state === "failed" && <p className="pb-bad">{t(ocr.reason === "none" ? "pb_ocrNone" : "pb_ocrFailed")}</p>}
              {ocr.state !== "reading" && (
                <button type="button" className="btn btn-ghost btn-sm" data-testid="pb-ocr-again" onClick={() => file.blob && runOcr(file.blob)}>
                  🔍 {t(ocr.state === "idle" ? "pb_ocrRun" : "pb_ocrAgain")}
                </button>
              )}
              {ocrText && (
                <details>
                  <summary>{t("pb_ocrText")}</summary>
                  <pre className="pb-ocr-text" data-testid="pb-ocr-text">{ocrText}</pre>
                </details>
              )}
            </div>
          )}
          <p className="pb-hint">{t("pb_notSaved")}</p>
        </div>

        <div className="pb-form">
          <section className="pb-paste" data-testid="pb-paste-box">
            <h4 className="serif pb-paste-title">{t("pb_pasteTitle")}</h4>
            <p className="pb-hint">{t("pb_pasteHint")}</p>
            <textarea className="field-input" rows={6} value={pasteText} data-testid="pb-paste" onChange={(e) => setPasteText(e.target.value)} />
            <div className="pb-paste-actions">
              <button type="button" className="btn btn-solid btn-sm" data-testid="pb-paste-add" onClick={addPasted}>
                {t("pb_pasteAdd")}
              </button>
              <button type="button" className="btn btn-ghost btn-sm" data-testid="pb-paste-cancel" onClick={cancelPasted} disabled={!pasteText && !rows.some((r) => r.name || r.qty || r.rate || r.amount)}>
                {t("pb_cancel")}
              </button>
              <label className="btn btn-ghost btn-sm pb-upload">
                📄 {t("pb_textFile")}
                <input type="file" accept=".txt,.csv,text/plain,text/csv" data-testid="pb-textfile" onChange={loadTextFile} hidden />
              </label>
            </div>
          </section>

          <div className="pb-head">
            <label className="pb-field">
              <span>{t("pb_date")}</span>
              <input type="date" className="field-input" value={billDate} data-testid="pb-date" onChange={(e) => setBillDate(e.target.value)} />
            </label>
            <label className="pb-field">
              <span>{t("pb_billNo")}</span>
              <input className="field-input" value={billNo} data-testid="pb-billno" onChange={(e) => setBillNo(e.target.value)} />
            </label>
            <label className="pb-field">
              <span>{t("pb_qtyUnit")}</span>
              <select className="field-input" value={qtyUnit} data-testid="pb-qtyunit" onChange={(e) => setQtyUnit(e.target.value)}>
                <option value="gr">{t("pb_unitGr")}</option>
                <option value="pc">{t("pb_unitPc")}</option>
              </select>
            </label>
            <small className="pb-hint" data-testid="pb-pieces-folders">{t("pb_piecesFolders")}</small>
          </div>


          <datalist id="pb-products">
            {products.map((p) => (
              <option key={p.key} value={p.name} />
            ))}
          </datalist>

          {analysed.filter((a) => !a.product && !a.isNew && a.row.name.trim().length >= 2 && a.match.status !== "ambiguous").length >= 2 && (
            <button
              type="button"
              className="btn btn-ghost btn-sm pb-newbtn"
              data-testid="pb-make-all-new"
              onClick={() =>
                setRows((prev) =>
                  prev.map((r) => {
                    const a = analysed.find((x) => x.row.id === r.id);
                    return a && !a.isFit && !a.product && !a.isNew && r.name.trim().length >= 2 && a.match.status !== "ambiguous" ? { ...r, newItem: true } : r;
                  })
                )
              }
            >
              ➕ {t("pb_makeAllNew", { n: analysed.filter((a) => !a.product && !a.isNew && a.row.name.trim().length >= 2 && a.match.status !== "ambiguous").length })}
            </button>
          )}
          <ul className="pb-rows">
            {analysed.map(({ row, match, product, isNew, newFolder, errors, warnings, isFit, unit }, i) => (
              <li className="pb-row" key={row.id} data-testid="pb-row">
                <div className="pb-row-top">
                  <span className="pb-row-no">{i + 1}</span>
                  <div className="pb-name-wrap">
                    <input
                      className="field-input pb-name"
                      autoComplete="off"
                      placeholder={t("pb_particulars")}
                      value={row.name}
                      data-testid="pb-name"
                      onFocus={() => { nameOnFocus.current[row.id] = { name: row.name, key: row.key }; setSuggestFor(row.id); }}
                      onChange={(e) => { setRow(row.id, { name: e.target.value, key: "" }); setSuggestFor(row.id); }}
                      onBlur={() => {
                        setSuggestFor((cur) => (cur === row.id ? null : cur));
                        const orig = nameOnFocus.current[row.id];
                        // left empty, or only part of the original name left ("N. Inox 1X4" of "N. Inox 1X4 Sandal"): the original item comes back
                        if (orig && orig.name.trim() && isCutDown(row.name, orig.name)) { setRow(row.id, { name: orig.name, key: orig.key }); return; }
                        const full = fullName(row.name);
                        if (full !== row.name) setRow(row.id, { name: full, key: "" });
                      }}
                    />
                    {suggestFor === row.id && (() => {
                      const list = suggestionsFor(row.name).filter((p) => normName(p.name) !== normName(row.name));
                      return list.length > 0 ? (
                        <ul className="pb-suggest" data-testid="pb-suggest">
                          {list.map((p) => (
                            <li key={p.key}>
                              <button
                                type="button"
                                className="pb-suggest-item"
                                data-testid="pb-suggest-item"
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => { setRow(row.id, { name: p.name, key: p.key }); setSuggestFor(null); }}
                              >
                                {p.name} <small>({p.folderName})</small>
                              </button>
                            </li>
                          ))}
                        </ul>
                      ) : null;
                    })()}
                  </div>
                  <button type="button" className="pb-remove" aria-label={t("pb_removeRow")} onClick={() => removeRow(row.id)}>✕</button>
                </div>
                <div className="pb-nums">
                  <label className="pb-field">
                    <span>{t("pb_qty")} ({unit === "gr" ? "GR" : "pcs"})</span>
                    <input className="field-input" inputMode="decimal" value={row.qty} data-testid="pb-qty" onChange={(e) => setRow(row.id, { qty: e.target.value })} />
                  </label>
                  <label className="pb-field">
                    <span>{t("pb_rate")} (₹)</span>
                    <input className="field-input" inputMode="decimal" value={row.rate} data-testid="pb-rate" onChange={(e) => setRow(row.id, { rate: e.target.value })} />
                  </label>
                  <label className="pb-field">
                    <span>{t("pb_amount")} (₹)</span>
                    <input className="field-input" inputMode="decimal" value={row.amount} data-testid="pb-amount" onChange={(e) => setRow(row.id, { amount: e.target.value })} />
                  </label>
                </div>
                {rateInfo(row.rate, unit) && (
                  <p className="pb-hint pb-basis" data-testid="pb-basis">
                    {t(rateInfo(row.rate, unit).basis === "gr" ? "pb_basisGr" : "pb_basisPc", { pc: Math.round(rateInfo(row.rate, unit).perPiece * 10000) / 10000 })}
                  </p>
                )}
                {fittingFor(product ? product.name : row.name, effFitting) && ratePerPiece(row.rate, unit) !== null && (
                  <p className="pb-hint pb-fit" data-testid="pb-fit">
                    {t("pb_fitHint", {
                      word: fittingFor(product ? product.name : row.name, effFitting).match,
                      gr: fittingFor(product ? product.name : row.name, effFitting).perGr,
                      pc: fittingFor(product ? product.name : row.name, effFitting).perPiece.toFixed(2),
                      base: (baseFull(row, product ? product.name : row.name, product ? product.folderId : newFolder)?.base ?? baseWithFitting(ratePerPiece(row.rate, unit), product ? product.name : row.name, effFitting)).toFixed(2),
                    })}
                  </p>
                )}
                {isNew && !chargeCountsFor(row.name, newFolder) && (
                  <div className="pb-match pb-rowfolder" data-testid="pb-counts">
                    <span>{t("pb_countsAsk")}</span>
                    <input className={"field-input" + (String(row.printCount).trim() === "" ? " field-bad" : "")} inputMode="decimal" placeholder={t("pb_printCount")} value={row.printCount} data-testid="pb-printcount" onChange={(e) => setRow(row.id, { printCount: e.target.value })} />
                    <input className={"field-input" + (String(row.printRate).trim() === "" ? " field-bad" : "")} inputMode="decimal" placeholder={t("pb_eachRate")} value={row.printRate} data-testid="pb-printrate" onChange={(e) => setRow(row.id, { printRate: e.target.value })} />
                    <input className="field-input" inputMode="decimal" placeholder={t("pb_fitCount")} value={row.fitCount} data-testid="pb-fitcount" onChange={(e) => setRow(row.id, { fitCount: e.target.value })} />
                  </div>
                )}
                <div className="pb-match" data-testid="pb-match">
                  {isFit ? (
                    <span className="pb-ok" data-testid="pb-fitline">🧵 {t("pb_fitLine")}</span>
                  ) : product ? (
                    <span className="pb-ok">✓ {product.name} <small>({product.folderName})</small> · {t("pb_addsPcs", { n: toPieces(row.qty, unit) })}</span>
                  ) : isNew ? (
                    <span className="pb-ok" data-testid="pb-new">
                      ➕ {t("pb_newItemShort", { name: row.name.trim() })}
                      {newItemPrices(row) && newItemPrices(row).retail ? " · " + t("pb_newPrice", { retail: newItemPrices(row).retail, wholesale: newItemPrices(row).wholesale }) : ""}
                      {" · "}{t("pb_addsPcs", { n: toPieces(row.qty, unit) })}
                      <button type="button" className="link-btn" data-testid="pb-new-undo" onClick={() => setRow(row.id, { newItem: false, folderId: "" })}>{t("pb_undo")}</button>
                      <label className="pb-rowfolder">
                        <span>{t("pb_itemFolder")}</span>
                        <select className="field-input" value={newFolder} data-testid="pb-rowfolder" onChange={(e) => { setRow(row.id, { folderId: e.target.value }); rememberFolder(row.name, e.target.value); }}>
                          {publicFolders.map((f) => (
                            <option key={f.id} value={f.id}>{translateFolderName(lang, f.slug, f.name)}</option>
                          ))}
                        </select>
                      </label>
                    </span>
                  ) : row.name.trim() ? (
                    <span className="pb-bad">
                      {match.status === "likely"
                        ? t("pb_likely", { name: match.product.name })
                        : match.status === "ambiguous"
                        ? t("pb_ambiguous")
                        : t("pb_notFound")}
                      {match.status === "likely" && (
                        <button type="button" className="link-btn" data-testid="pb-use-likely" onClick={() => setRow(row.id, { key: match.product.key })}>
                          {t("pb_useThis")}
                        </button>
                      )}
                    </span>
                  ) : null}
                  {!isFit && !product && !isNew && row.name.trim().length >= 2 && match.status !== "ambiguous" && (
                    <button type="button" className="btn btn-ghost btn-sm pb-newbtn" data-testid="pb-make-new" onClick={() => setRow(row.id, { newItem: true })}>
                      ➕ {t("pb_makeNew")}
                    </button>
                  )}
                  {product && (
                    <>
                      <select className="field-input pb-pick" value={product.key} data-testid="pb-change" aria-label={t("pb_changeProduct")} onChange={(e) => setRow(row.id, { key: e.target.value, newItem: false })}>
                        {products.map((p) => (
                          <option key={p.key} value={p.key}>{p.folderName} — {p.name}</option>
                        ))}
                      </select>
                      {row.key && (
                        <button type="button" className="link-btn" data-testid="pb-auto-match" onClick={() => setRow(row.id, { key: "" })}>{t("pb_autoMatch")}</button>
                      )}
                    </>
                  )}
                  {!isFit && !product && !isNew && (
                    <select className="field-input pb-pick" value="" data-testid="pb-pick" onChange={(e) => { const p = byKey.get(e.target.value); setRow(row.id, { key: e.target.value, ...(p && !row.name.trim() ? { name: p.name } : {}) }); }}>
                      <option value="">{t("pb_choose")}</option>
                      {(match.status === "ambiguous" ? match.candidates : products).map((p) => (
                        <option key={p.key} value={p.key}>{p.folderName} — {p.name}</option>
                      ))}
                    </select>
                  )}
                </div>
                {errors.map((c) => (
                  <p className="pb-bad pb-issue" key={c} data-testid="pb-error">{issueText(c)}</p>
                ))}
                {warnings.map((c) => (
                  <p className="pb-warn pb-issue" key={c} data-testid="pb-warning">{t("pb_issue_base_differs", { base: product ? baseOf(product.folderId, product.photoId) : "" })}</p>
                ))}
              </li>
            ))}
          </ul>
          <button type="button" className="btn btn-ghost btn-sm" data-testid="pb-add-row" onClick={() => setRows((p) => [...p, newRow()])}>
            + {t("pb_addRow")}
          </button>

          <div className="pb-totals">
            <label className="pb-field">
              <span>{t("pb_printedTotal")}</span>
              <input className="field-input" inputMode="decimal" value={printedTotal} data-testid="pb-printed" onChange={(e) => setPrintedTotal(e.target.value)} />
            </label>
            <p className="pb-sum" data-testid="pb-sum">{t("pb_sum", { sum: money(sum), pcs: totalPieces })}</p>
          </div>
          <details className="pb-fitting" data-testid="pb-fitting">
            <summary>{t("pb_fitTitle")}</summary>
            <p className="pb-hint">{t("pb_fitHelp")}</p>
            {fitting.map((r, i) => (
              <div className="pb-fit-row" key={i}>
                <input className="field-input" value={r.match} placeholder="1x4" data-testid="pb-fit-word" onChange={(e) => changeFitting(fitting.map((x, k) => (k === i ? { ...x, match: e.target.value } : x)))} />
                <input className="field-input" inputMode="decimal" value={r.perGr} placeholder="250" data-testid="pb-fit-amt" onChange={(e) => changeFitting(fitting.map((x, k) => (k === i ? { ...x, perGr: e.target.value } : x)))} />
                <span>₹ / GR</span>
                <button type="button" className="link-btn" onClick={() => changeFitting(fitting.filter((_, k) => k !== i))}>{t("ph_discard")}</button>
              </div>
            ))}
            <button type="button" className="btn btn-ghost btn-sm" data-testid="pb-fit-add" onClick={() => changeFitting([...fitting, { match: "", perGr: "" }])}>{t("pb_fitAdd")}</button>
          </details>
          <label className="pb-check">
            <input type="checkbox" checked={saveBase} data-testid="pb-savebase" onChange={(e) => setSaveBase(e.target.checked)} />
            <span>{t("pb_saveBase")}</span>
          </label>

          {problems.length > 0 && (
            <ul className="pb-problems" data-testid="pb-problems">
              {problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          )}
          {madeItems.length > 0 && (
            <div data-testid="pb-made">
              <h4 className="serif">{t("ph_billTitle")}</h4>
              <ul className="ph-created">
                {madeItems.map((m) => {
                  const folder = publicFolders.find((f) => f.id === m.folderId);
                  const photo = folder && folder.photos.find((x) => String(x.id) === String(m.photoId));
                  if (!photo) return null;
                  return (
                    <li key={`${m.folderId}:${m.photoId}`} data-testid="pb-made-item">
                      <img src={photo.img} alt="" />
                      <div className="ph-created-text">
                        <span>{photo.caption}</span>
                        <ItemPhotoButton folderId={m.folderId} photo={photo} testId="pb-photo-add" />
                      </div>
                    </li>
                  );
                })}
              </ul>
              <PhotoKitBar />
            </div>
          )}
          {message && (
            <p className={message.kind === "ok" ? "pb-ok pb-msg" : "pb-bad pb-msg"} role="status" data-testid="pb-message">{message.text}</p>
          )}
          <button type="button" className="btn btn-solid" disabled={!canApply} data-testid="pb-apply" onClick={() => setConfirm(true)}>
            {t("pb_apply")}
          </button>
          {onClose && <button type="button" className="btn btn-ghost" data-testid="pb-close" onClick={closeBill}>{t("pb_close")}</button>}
        </div>
      </div>

      <h4 className="serif pb-history-title">{t("pb_history")}</h4>
      {history.length === 0 ? (
        <p className="empty-note">{t("pb_historyEmpty")}</p>
      ) : (
        <ul className="pb-history" data-testid="pb-history">
          {history.map((h) => (
            <li key={h.id}>
              <strong>{h.billDate}</strong> · {t("pb_billNo")} {h.billNo} · {h.rows.length} {t("pb_items")} · ₹{money(h.total)}
              {" "}
              <button type="button" className="link-btn pb-rollback" data-testid="pb-rollback" onClick={() => setRollbackFor(h)}>{t("pb_rollback")}</button>
            </li>
          ))}
        </ul>
      )}

      {rollbackFor && (
        <ConfirmDialog
          title={t("pb_rollbackTitle")}
          message={
            <>
              {t("pb_rollbackMsg", { no: rollbackFor.billNo, date: rollbackFor.billDate, pcs: rollbackFor.rows.reduce((n, r) => n + (r.pieces || 0), 0) })}
              {itemsMadeBy(rollbackFor).length > 0 && (
                <label className="pb-also" data-testid="pb-also-items">
                  <input type="checkbox" checked={alsoItems} onChange={(e) => setAlsoItems(e.target.checked)} />
                  <span>{t("pb_rbRemoveItems", { n: itemsMadeBy(rollbackFor).length })}</span>
                </label>
              )}
            </>
          }
          cancelLabel={t("cancel")}
          okLabel={t("pb_rollback")}
          onCancel={() => setRollbackFor(null)}
          onConfirm={doRollback}
        />
      )}

      {closeAsk && (
        <ConfirmDialog
          title={t("pb_closeTitle")}
          message={t("pb_closeMsg")}
          cancelLabel={t("pb_keepEditing")}
          okLabel={t("pb_close")}
          onCancel={() => setCloseAsk(false)}
          onConfirm={closeNow}
        />
      )}

      {confirm && (
        <ConfirmDialog
          title={t("pb_confirmTitle")}
          message={t("pb_confirmMsg", { n: filled.length, pcs: totalPieces, no: billNo.trim(), sum: money(sum) })}
          cancelLabel={t("cancel")}
          okLabel={t("pb_apply")}
          onCancel={() => setConfirm(false)}
          onConfirm={apply}
        />
      )}
    </div>
  );
}
