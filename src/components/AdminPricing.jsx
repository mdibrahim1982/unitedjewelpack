import { useEffect, useMemo, useState } from "react";
import { useLanguage, translateFolderName } from "../i18n";
import { usePhotoStore } from "../photoStore";
import { usePricing, parsePrice, formatMoney } from "../pricingStore";
import { useWholesale } from "../wholesaleStore";
import { FORMULA_DEFAULTS, computePrices } from "../priceFormula";

// One form to price many products at once. The admin types only the BASE (cost) price per
// piece; the form works out both prices with the margin formula (priceFormula.js):
//   Retail    → the product's normal price (what customers / sales reps see and order at)
//   Wholesale → a private price, picked on the Dispatch tab when the bill is made
// The two worked-out boxes can still be changed by hand before saving. Pick a folder, tick the
// products (the folder's backup copies are listed too) and apply. An empty box means "leave that
// price as it is".
const FORMULA_KEY = "ujp_price_formula_v1";
export function readFormula() {
  try {
    const saved = JSON.parse(localStorage.getItem(FORMULA_KEY) || "null");
    if (saved && typeof saved === "object") return { ...FORMULA_DEFAULTS, ...saved };
  } catch {
    /* ignore */
  }
  return { ...FORMULA_DEFAULTS };
}

export default function AdminPricing() {
  const { t, lang } = useLanguage();
  const { folders, publicFolders, updatePrice } = usePhotoStore();
  const { unitPriceOf, hasOwnPrice } = usePricing();
  const { wholesaleOf, baseOf, setWholesaleMany } = useWholesale();

  const [folderId, setFolderId] = useState(""); // "" = All folders
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState({});
  const [retail, setRetail] = useState("");
  const [wholesale, setWholesale] = useState("");
  const [message, setMessage] = useState(null); // { type, text }
  const [busy, setBusy] = useState(false);

  // base price → both prices, by the formula
  const [base, setBase] = useState("");
  const [formula, setFormula] = useState(readFormula);
  const [roundIt, setRoundIt] = useState(true);
  const result = useMemo(() => computePrices({ ...formula, cost: base }), [formula, base]);

  // whenever the base price (or the formula) changes, the two price boxes are filled in
  useEffect(() => {
    if (!result.ok) return;
    const fmt = (rounded, exact) => String(roundIt ? rounded : Math.round(exact * 100) / 100);
    setRetail(fmt(result.retailRounded, result.retail));
    setWholesale(fmt(result.wholesaleRounded, result.wholesale));
  }, [result, roundIt]);

  // "" = All folders: every product of every folder, otherwise just the chosen folder
  const rows = useMemo(() => {
    const list = [];
    for (const pf of publicFolders) {
      if (folderId && pf.id !== folderId) continue;
      const bk = folders.find((f) => f.id === `backup-${pf.id}`);
      const fname = translateFolderName(lang, pf.slug, pf.name);
      for (const p of pf.photos) list.push({ folderId: pf.id, photo: p, backup: false, folderName: fname });
      if (bk) for (const p of bk.photos) list.push({ folderId: bk.id, photo: p, backup: true, folderName: fname });
    }
    const q = search.trim().toLowerCase();
    return q ? list.filter((r) => String(r.photo.caption || "").toLowerCase().includes(q)) : list;
  }, [folders, publicFolders, folderId, search, lang]);

  const keyOf = (r) => `${r.folderId}:${r.photo.id}`;
  const picked = rows.filter((r) => selected[keyOf(r)]);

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

  function setFormulaField(name, value) {
    setFormula((f) => {
      const next = { ...f, [name]: value };
      try {
        localStorage.setItem(FORMULA_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  }

  const retailText = retail.trim();
  const wholesaleText = wholesale.trim();
  const retailNum = retailText === "" ? null : parsePrice(retailText);
  const wholesaleNum = wholesaleText === "" ? null : parsePrice(wholesaleText);
  const baseText = base.trim();
  const baseNum = baseText === "" ? null : parsePrice(baseText);
  const wholesaleAboveRetail = retailNum !== null && wholesaleNum !== null && wholesaleNum > retailNum;

  async function apply(e) {
    e.preventDefault();
    if (busy) return;
    if (baseText === "" && retailText === "" && wholesaleText === "") return setMessage({ type: "error", text: t("pr_errEmpty") });
    if ((baseText !== "" && baseNum === null) || (retailText !== "" && retailNum === null) || (wholesaleText !== "" && wholesaleNum === null)) {
      return setMessage({ type: "error", text: t("pr_errPrice") });
    }
    if (picked.length === 0) return setMessage({ type: "error", text: t("pr_errNone") });
    setBusy(true);
    try {
      if (retailNum !== null) picked.forEach((r) => updatePrice(r.folderId, r.photo.id, retailNum));
      let ok = true;
      if (wholesaleNum !== null || baseNum !== null) {
        const res = await setWholesaleMany(
          picked.map((r) => ({
            folderId: r.folderId,
            photoId: r.photo.id,
            ...(wholesaleNum !== null ? { price: wholesaleNum } : {}),
            ...(baseNum !== null ? { base: baseNum } : {}),
          }))
        );
        ok = !!(res && res.ok);
      }
      setMessage(
        ok
          ? {
              type: "ok",
              text: t("pr_applied", {
                n: picked.length,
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

  const formulaInput = (name, label) => (
    <label className="pr-calc-field">
      <span>{label}</span>
      <input className="field-input" inputMode="decimal" value={formula[name]} onChange={(e) => setFormulaField(name, e.target.value)} />
    </label>
  );

  return (
    <div className="admin-pricing" data-testid="admin-pricing">
      <h2 className="serif admin-pricing-title">{t("pr_title")}</h2>
      <p className="admin-pricing-intro">{t("pr_intro")}</p>

      <form className="admin-pricing-form" onSubmit={apply}>
        <label className="pr-field">
          <span>{t("pr_folder")}</span>
          <select className="field-input" value={folderId} onChange={(e) => changeFolder(e.target.value)} data-testid="pr-folder">
            <option value="">{t("pr_allFolders")} ({publicFolders.reduce((n, f) => n + f.photos.length + (folders.find((x) => x.id === `backup-${f.id}`)?.photos.length || 0), 0)})</option>
            {publicFolders.map((f) => (
              <option key={f.id} value={f.id}>
                {translateFolderName(lang, f.slug, f.name)} ({f.photos.length + (folders.find((x) => x.id === `backup-${f.id}`)?.photos.length || 0)})
              </option>
            ))}
          </select>
        </label>

        <details className="pr-calc">
          <summary>{t("pr_formulaTitle")}</summary>
          <p className="pr-hint">{t("pr_formulaHint")}</p>
          <div className="pr-calc-grid">
            {formulaInput("pcsPerSet", t("pr_pcs"))}
            {formulaInput("taxPct", t("pr_tax"))}
            {formulaInput("printQty", t("pr_printQty"))}
            {formulaInput("printRate", t("pr_printRate"))}
            {formulaInput("retailMarginPct", t("pr_retailMargin"))}
            {formulaInput("wholesaleMarginPct", t("pr_wholesaleMargin"))}
          </div>
          <label className="pr-check">
            <input type="checkbox" checked={roundIt} onChange={(e) => setRoundIt(e.target.checked)} />
            <span>{t("pr_round")}</span>
          </label>
          {result.ok && (
            <p className="pr-hint" data-testid="pr-calc-exact">
              {t("pr_exact", { retail: result.retail, wholesale: result.wholesale })}
            </p>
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
                <th>{t("pr_colBase")}</th>
                <th>{t("pr_colRetail")}</th>
                <th>{t("pr_colWholesale")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const k = keyOf(r);
                const w = wholesaleOf(r.folderId, r.photo.id);
                const bs = baseOf(r.folderId, r.photo.id);
                return (
                  <tr key={k} className={selected[k] ? "pr-row-on" : ""} data-testid="pr-item">
                    <td>
                      <input type="checkbox" checked={!!selected[k]} onChange={(e) => setSelected((s) => ({ ...s, [k]: e.target.checked }))} aria-label={r.photo.caption || ""} />
                    </td>
                    <td>{r.photo.img && <img className="pr-thumb" src={r.photo.img} alt="" loading="lazy" />}</td>
                    <td>
                      {r.photo.caption || "—"}
                      {!folderId && <small className="pr-folder-tag"> · {r.folderName}</small>}
                    </td>
                    <td data-testid="pr-base-cell">{bs !== null ? formatMoney(bs) : <span className="pr-none">—</span>}</td>
                    <td>{hasOwnPrice(r.photo) ? formatMoney(unitPriceOf(r.photo)) : <span className="pr-none">{t("pr_notSet")}</span>}</td>
                    <td>{w !== null ? formatMoney(w) : <span className="pr-none">{t("pr_notSet")}</span>}</td>
                  </tr>
                );
              })}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={6} className="pr-none">{t("pr_noProducts")}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* stays at the bottom of the screen while the product list is scrolled */}
        <div className="pr-dock" data-testid="pr-dock">
          <div className="pr-dock-inputs">
            <label className="pr-field">
              <span>{t("pr_base")}</span>
              <input className="field-input" inputMode="decimal" value={base} onChange={(e) => setBase(e.target.value)} placeholder="3.75" data-testid="pr-base" />
            </label>
            <label className="pr-field">
              <span>{t("pr_retail")}</span>
              <input className="field-input" inputMode="decimal" value={retail} onChange={(e) => setRetail(e.target.value)} placeholder="0" data-testid="pr-retail" />
            </label>
            <label className="pr-field">
              <span>{t("pr_wholesale")}</span>
              <input className="field-input" inputMode="decimal" value={wholesale} onChange={(e) => setWholesale(e.target.value)} placeholder="0" data-testid="pr-wholesale" />
            </label>
          </div>
          {wholesaleAboveRetail && <p className="pr-warn" data-testid="pr-warn">{t("pr_warnWhole")}</p>}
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
        </div>
      </form>
    </div>
  );
}
