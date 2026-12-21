import { useMemo, useState } from "react";
import { useLanguage, translateFolderName } from "../i18n";
import { usePhotoStore } from "../photoStore";
import { usePricing, parsePrice, formatMoney } from "../pricingStore";
import { useWholesale } from "../wholesaleStore";
import { FORMULA_DEFAULTS, computePrices } from "../priceFormula";

// One form to set BOTH prices (₹ per piece) for many products at once.
//   Retail    → the product's normal price (what customers / sales reps see and order at)
//   Wholesale → a private price, picked on the Dispatch tab when the bill is made
// Pick a folder, tick the products (the folder's backup copies are listed too) and apply.
// An empty box means "leave that price as it is", so retail can be set without touching wholesale.
export default function AdminPricing() {
  const { t, lang } = useLanguage();
  const { folders, publicFolders, updatePrice } = usePhotoStore();
  const { unitPriceOf, hasOwnPrice } = usePricing();
  const { wholesaleOf, setWholesaleMany } = useWholesale();

  const [folderId, setFolderId] = useState(publicFolders[0]?.id || "");
  const [includeBackup, setIncludeBackup] = useState(true);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState({});
  const [retail, setRetail] = useState("");
  const [wholesale, setWholesale] = useState("");
  const [message, setMessage] = useState(null); // { type, text }
  const [busy, setBusy] = useState(false);

  // calculator
  const [calc, setCalc] = useState({ cost: "", ...FORMULA_DEFAULTS });
  const [roundIt, setRoundIt] = useState(true);
  const result = useMemo(() => computePrices(calc), [calc]);

  const folder = folders.find((f) => f.id === folderId);
  const backup = folders.find((f) => f.id === `backup-${folderId}`);

  const rows = useMemo(() => {
    const list = [];
    for (const p of folder?.photos || []) list.push({ folderId, photo: p, backup: false });
    if (includeBackup && backup) for (const p of backup.photos) list.push({ folderId: backup.id, photo: p, backup: true });
    const q = search.trim().toLowerCase();
    return q ? list.filter((r) => String(r.photo.caption || "").toLowerCase().includes(q)) : list;
  }, [folder, backup, includeBackup, search, folderId]);

  const keyOf = (r) => `${r.folderId}:${r.photo.id}`;
  const picked = rows.filter((r) => selected[keyOf(r)]);
  const pickedBackup = picked.filter((r) => r.backup).length;

  function changeFolder(id) {
    setFolderId(id);
    setSelected({});
    setSearch("");
    setMessage(null);
  }
  function selectAllShown() {
    setSelected((prev) => {
      const next = { ...prev };
      rows.forEach((r) => (next[keyOf(r)] = true));
      return next;
    });
  }
  const clearSelection = () => setSelected({});

  function setCalcField(name, value) {
    setCalc((c) => ({ ...c, [name]: value }));
  }
  function useCalculated() {
    if (!result.ok) return;
    const fmt = (rounded, exact) => String(roundIt ? rounded : Math.round(exact * 100) / 100);
    setRetail(fmt(result.retailRounded, result.retail));
    setWholesale(fmt(result.wholesaleRounded, result.wholesale));
    setMessage(null);
  }

  const retailText = retail.trim();
  const wholesaleText = wholesale.trim();
  const retailNum = retailText === "" ? null : parsePrice(retailText);
  const wholesaleNum = wholesaleText === "" ? null : parsePrice(wholesaleText);
  const wholesaleAboveRetail = retailNum !== null && wholesaleNum !== null && wholesaleNum > retailNum;

  async function apply(e) {
    e.preventDefault();
    if (busy) return;
    if (retailText === "" && wholesaleText === "") return setMessage({ type: "error", text: t("pr_errEmpty") });
    if ((retailText !== "" && retailNum === null) || (wholesaleText !== "" && wholesaleNum === null)) {
      return setMessage({ type: "error", text: t("pr_errPrice") });
    }
    if (picked.length === 0) return setMessage({ type: "error", text: t("pr_errNone") });
    setBusy(true);
    try {
      if (retailNum !== null) picked.forEach((r) => updatePrice(r.folderId, r.photo.id, retailNum));
      let ok = true;
      if (wholesaleNum !== null) {
        const res = await setWholesaleMany(picked.map((r) => ({ folderId: r.folderId, photoId: r.photo.id, price: wholesaleNum })));
        ok = !!(res && res.ok);
      }
      setMessage(
        ok
          ? {
              type: "ok",
              text: t("pr_applied", {
                n: picked.length,
                b: pickedBackup,
                retail: retailNum !== null ? formatMoney(retailNum) : "—",
                wholesale: wholesaleNum !== null ? formatMoney(wholesaleNum) : "—",
              }),
            }
          : { type: "error", text: t("pr_errSave") }
      );
    } finally {
      setBusy(false);
    }
  }

  const calcInput = (name, label, props = {}) => (
    <label className="pr-calc-field">
      <span>{label}</span>
      <input
        className="field-input"
        inputMode="decimal"
        value={calc[name]}
        onChange={(e) => setCalcField(name, e.target.value)}
        {...props}
      />
    </label>
  );

  return (
    <div className="admin-pricing" data-testid="admin-pricing">
      <h2 className="serif admin-pricing-title">{t("pr_title")}</h2>
      <p className="admin-pricing-intro">{t("pr_intro")}</p>

      <form className="admin-pricing-form" onSubmit={apply}>
        <div className="pr-row">
          <label className="pr-field pr-grow">
            <span>{t("pr_folder")}</span>
            <select className="field-input" value={folderId} onChange={(e) => changeFolder(e.target.value)} data-testid="pr-folder">
              {publicFolders.map((f) => (
                <option key={f.id} value={f.id}>
                  {translateFolderName(lang, f.slug, f.name)} ({f.photos.length})
                </option>
              ))}
            </select>
          </label>
          <label className="pr-check">
            <input type="checkbox" checked={includeBackup} onChange={(e) => setIncludeBackup(e.target.checked)} />
            <span>{t("pr_includeBackup", { n: backup ? backup.photos.length : 0 })}</span>
          </label>
        </div>

        <div className="pr-row">
          <label className="pr-field">
            <span>{t("pr_retail")}</span>
            <input className="field-input" inputMode="decimal" value={retail} onChange={(e) => setRetail(e.target.value)} placeholder="0" data-testid="pr-retail" />
          </label>
          <label className="pr-field">
            <span>{t("pr_wholesale")}</span>
            <input className="field-input" inputMode="decimal" value={wholesale} onChange={(e) => setWholesale(e.target.value)} placeholder="0" data-testid="pr-wholesale" />
          </label>
        </div>
        <p className="pr-hint">{t("pr_blankHint")}</p>
        {wholesaleAboveRetail && <p className="pr-warn" data-testid="pr-warn">{t("pr_warnWhole")}</p>}

        <details className="pr-calc">
          <summary>{t("pr_calcTitle")}</summary>
          <div className="pr-calc-grid">
            {calcInput("cost", t("pr_cost"), { placeholder: "3.75", "data-testid": "pr-cost" })}
            {calcInput("pcsPerSet", t("pr_pcs"))}
            {calcInput("taxPct", t("pr_tax"))}
            {calcInput("printQty", t("pr_printQty"))}
            {calcInput("printRate", t("pr_printRate"))}
            {calcInput("retailMarginPct", t("pr_retailMargin"))}
            {calcInput("wholesaleMarginPct", t("pr_wholesaleMargin"))}
          </div>
          <label className="pr-check">
            <input type="checkbox" checked={roundIt} onChange={(e) => setRoundIt(e.target.checked)} />
            <span>{t("pr_round")}</span>
          </label>
          {result.ok ? (
            <div className="pr-calc-result" data-testid="pr-calc-result">
              <div>
                {t("pr_resultRetail")}: <strong>{roundIt ? formatMoney(result.retailRounded) : formatMoney(Math.round(result.retail * 100) / 100)}</strong>{" "}
                <small>({result.retail})</small>
              </div>
              <div>
                {t("pr_resultWholesale")}: <strong>{roundIt ? formatMoney(result.wholesaleRounded) : formatMoney(Math.round(result.wholesale * 100) / 100)}</strong>{" "}
                <small>({result.wholesale})</small>
              </div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={useCalculated} data-testid="pr-use-calc">
                {t("pr_useThese")}
              </button>
            </div>
          ) : (
            <p className="pr-hint">{t("pr_calcNeedCost")}</p>
          )}
        </details>

        <div className="pr-row pr-tools">
          <input className="field-input pr-search" type="search" placeholder={t("pr_search")} value={search} onChange={(e) => setSearch(e.target.value)} />
          <button type="button" className="btn btn-ghost btn-sm" onClick={selectAllShown} data-testid="pr-select-all">
            {t("pr_selectAll", { n: rows.length })}
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={clearSelection}>
            {t("pr_clearSel")}
          </button>
        </div>

        <div className="pr-table-wrap">
          <table className="pr-table">
            <thead>
              <tr>
                <th />
                <th />
                <th>{t("pr_colProduct")}</th>
                <th>{t("pr_colRetail")}</th>
                <th>{t("pr_colWholesale")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const k = keyOf(r);
                const w = wholesaleOf(r.folderId, r.photo.id);
                return (
                  <tr key={k} className={selected[k] ? "pr-row-on" : ""} data-testid="pr-item">
                    <td>
                      <input type="checkbox" checked={!!selected[k]} onChange={(e) => setSelected((s) => ({ ...s, [k]: e.target.checked }))} aria-label={r.photo.caption || ""} />
                    </td>
                    <td>{r.photo.img && <img className="pr-thumb" src={r.photo.img} alt="" loading="lazy" />}</td>
                    <td>
                      {r.photo.caption || "—"} {r.backup && <span className="pr-badge">{t("pr_backup")}</span>}
                    </td>
                    <td>{hasOwnPrice(r.photo) ? formatMoney(unitPriceOf(r.photo)) : <span className="pr-none">{t("pr_notSet")}</span>}</td>
                    <td>{w !== null ? formatMoney(w) : <span className="pr-none">{t("pr_notSet")}</span>}</td>
                  </tr>
                );
              })}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={5} className="pr-none">{t("pr_noProducts")}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {message && (
          <p className={"pr-msg " + (message.type === "ok" ? "pr-msg-ok" : "pr-msg-err")} role="status" data-testid="pr-msg">
            {message.text}
          </p>
        )}
        <div className="pr-actions">
          <span className="pr-count">{t("pr_selected", { n: picked.length })}</span>
          <button type="submit" className="btn btn-solid" disabled={busy} data-testid="pr-apply">
            {t("pr_apply", { n: picked.length })}
          </button>
        </div>
      </form>
    </div>
  );
}
