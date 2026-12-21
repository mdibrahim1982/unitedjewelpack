import { useEffect, useMemo, useRef, useState } from "react";
import { useLanguage, translateFolderName } from "../i18n";
import { usePhotoStore } from "../photoStore";
import { useWholesale } from "../wholesaleStore";
import { listPurchaseBills } from "../purchaseBillStore";
import {
  matchProduct, checkRow, toPieces, ratePerPiece, sumAmounts, totalMatches,
  parsePastedRows, billId, parseNumber,
} from "../purchaseBills";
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
export default function AdminPurchaseBill() {
  const { t, lang } = useLanguage();
  const { publicFolders, receivePurchaseBill } = usePhotoStore();
  const { baseOf, setWholesaleMany } = useWholesale();

  const [billDate, setBillDate] = useState(todayStr());
  const [billNo, setBillNo] = useState("");
  const [printedTotal, setPrintedTotal] = useState("");
  const [qtyUnit, setQtyUnit] = useState("gr");
  const [rateUnit, setRateUnit] = useState("pc");
  const [saveBase, setSaveBase] = useState(false);
  const nextId = useRef(1);
  const newRow = (r = {}) => ({ id: nextId.current++, name: "", qty: "", rate: "", amount: "", key: "", ...r });
  const [rows, setRows] = useState(() => [newRow()]);
  const [pasteText, setPasteText] = useState("");
  const [file, setFile] = useState(null); // { url, type, name }
  const [confirm, setConfirm] = useState(false);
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
    setFile({ url: URL.createObjectURL(f), type: f.type, name: f.name });
  }

  function setRow(id, patch) {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
    setMessage(null);
  }
  const removeRow = (id) => setRows((prev) => (prev.length > 1 ? prev.filter((r) => r.id !== id) : [newRow()]));

  function addPasted() {
    const parsed = parsePastedRows(pasteText);
    if (parsed.length === 0) return;
    setRows((prev) => {
      const kept = prev.filter((r) => r.name || r.qty || r.rate || r.amount); // drop the empty starter row
      return [...kept, ...parsed.map((p) => newRow(p))];
    });
    setPasteText("");
    setMessage(null);
  }

  // per row: which product it goes to, and whether its figures are right
  const analysed = rows.map((r) => {
    const m = matchProduct(r.name, products);
    const chosen = r.key ? byKey.get(r.key) : m.status === "exact" ? m.product : null;
    const product = chosen || null;
    const check = checkRow(r, {
      qtyUnit,
      rateUnit,
      currentBase: product ? baseOf(product.folderId, product.photoId) : null,
    });
    return { row: r, match: m, product, ...check };
  });
  const filled = analysed.filter(({ row }) => row.name || row.qty || row.rate || row.amount);
  const noNumber = !billId(billDate, billNo);
  const problems = [];
  if (noNumber) problems.push(t("pb_errBillHead"));
  if (filled.length === 0) problems.push(t("pb_errNoRows"));
  if (filled.some((a) => !a.product)) problems.push(t("pb_errUnmatched"));
  if (filled.some((a) => a.errors.length)) problems.push(t("pb_errFigures"));
  if (!totalMatches(filled.map((a) => a.row), printedTotal)) problems.push(t("pb_errTotal", { sum: money(sumAmounts(filled.map((a) => a.row))) }));
  const canApply = problems.length === 0 && !busy;
  const totalPieces = filled.reduce((s, a) => s + toPieces(a.row.qty, qtyUnit), 0);
  const sum = sumAmounts(filled.map((a) => a.row));

  async function apply() {
    setConfirm(false);
    setBusy(true);
    const bill = {
      id: billId(billDate, billNo),
      billNo: billNo.trim(),
      billDate,
      total: sum,
      rows: filled.map((a) => ({
        key: a.product.key,
        name: a.product.name,
        pieces: toPieces(a.row.qty, qtyUnit),
        rate: ratePerPiece(a.row.rate, rateUnit),
        amount: parseNumber(a.row.amount),
      })),
    };
    const result = await receivePurchaseBill(bill);
    setBusy(false);
    if (!result.ok) {
      setMessage({ kind: "error", text: t(`pb_err_${result.code}`) || t("pb_err_error") });
      return;
    }
    if (saveBase) {
      await setWholesaleMany(
        filled.map((a) => ({ folderId: a.product.folderId, photoId: a.product.photoId, base: ratePerPiece(a.row.rate, rateUnit) }))
      );
    }
    setMessage({ kind: "ok", text: t("pb_applied", { n: filled.length, pcs: totalPieces }) });
    setRows([newRow()]);
    setBillNo("");
    setPrintedTotal("");
    refreshHistory();
  }

  const issueText = (code) => t(`pb_issue_${code}`);

  return (
    <div className="admin-purchase" data-testid="purchase-bill">
      <h3 className="serif pb-title">{t("pb_title")}</h3>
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
          <p className="pb-hint">{t("pb_notSaved")}</p>
        </div>

        <div className="pb-form">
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
            <label className="pb-field">
              <span>{t("pb_rateUnit")}</span>
              <select className="field-input" value={rateUnit} data-testid="pb-rateunit" onChange={(e) => setRateUnit(e.target.value)}>
                <option value="pc">{t("pb_ratePc")}</option>
                <option value="gr">{t("pb_rateGr")}</option>
              </select>
            </label>
          </div>

          <details className="pb-paste">
            <summary>{t("pb_pasteTitle")}</summary>
            <p className="pb-hint">{t("pb_pasteHint")}</p>
            <textarea className="field-input" rows={4} value={pasteText} data-testid="pb-paste" onChange={(e) => setPasteText(e.target.value)} />
            <button type="button" className="btn btn-ghost btn-sm" data-testid="pb-paste-add" onClick={addPasted}>
              {t("pb_pasteAdd")}
            </button>
          </details>

          <datalist id="pb-products">
            {products.map((p) => (
              <option key={p.key} value={p.name} />
            ))}
          </datalist>

          <ul className="pb-rows">
            {analysed.map(({ row, match, product, errors, warnings }, i) => (
              <li className="pb-row" key={row.id} data-testid="pb-row">
                <div className="pb-row-top">
                  <span className="pb-row-no">{i + 1}</span>
                  <input
                    className="field-input pb-name"
                    list="pb-products"
                    placeholder={t("pb_particulars")}
                    value={row.name}
                    data-testid="pb-name"
                    onChange={(e) => setRow(row.id, { name: e.target.value, key: "" })}
                  />
                  <button type="button" className="pb-remove" aria-label={t("pb_removeRow")} onClick={() => removeRow(row.id)}>✕</button>
                </div>
                <div className="pb-nums">
                  <label className="pb-field">
                    <span>{t("pb_qty")} ({qtyUnit === "gr" ? "GR" : "pcs"})</span>
                    <input className="field-input" inputMode="decimal" value={row.qty} data-testid="pb-qty" onChange={(e) => setRow(row.id, { qty: e.target.value })} />
                  </label>
                  <label className="pb-field">
                    <span>{t("pb_rate")} (₹/{rateUnit === "gr" ? "GR" : "pc"})</span>
                    <input className="field-input" inputMode="decimal" value={row.rate} data-testid="pb-rate" onChange={(e) => setRow(row.id, { rate: e.target.value })} />
                  </label>
                  <label className="pb-field">
                    <span>{t("pb_amount")} (₹)</span>
                    <input className="field-input" inputMode="decimal" value={row.amount} data-testid="pb-amount" onChange={(e) => setRow(row.id, { amount: e.target.value })} />
                  </label>
                </div>
                <div className="pb-match" data-testid="pb-match">
                  {product ? (
                    <span className="pb-ok">✓ {product.name} <small>({product.folderName})</small> · {t("pb_addsPcs", { n: toPieces(row.qty, qtyUnit) })}</span>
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
                  {!product && row.name.trim() && (
                    <select className="field-input pb-pick" value="" data-testid="pb-pick" onChange={(e) => setRow(row.id, { key: e.target.value })}>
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
          {message && (
            <p className={message.kind === "ok" ? "pb-ok pb-msg" : "pb-bad pb-msg"} role="status" data-testid="pb-message">{message.text}</p>
          )}
          <button type="button" className="btn btn-solid" disabled={!canApply} data-testid="pb-apply" onClick={() => setConfirm(true)}>
            {t("pb_apply")}
          </button>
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
            </li>
          ))}
        </ul>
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
